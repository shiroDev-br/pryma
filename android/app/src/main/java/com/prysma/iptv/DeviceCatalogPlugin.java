package com.prysma.iptv;

import android.net.Uri;
import android.os.SystemClock;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.zip.GZIPInputStream;
import org.json.JSONObject;

/**
 * Catálogo baixado no próprio aparelho (servidor "aparelho baixa", ex.: Spark, que bloqueia
 * o IP da VPS). Igual aos apps nativos de IPTV: o aparelho entra no painel com a conta do
 * cliente, lê o `player_api` e guarda a lista em arquivo.
 *
 * Aqui só baixa e guarda; quem lê é o WebView (`JSON.parse` é bem mais rápido que ler o JSON
 * no Java). O JS monta o catálogo uma vez por download e devolve o resultado pronto
 * (`saveBuilt`): nas aberturas seguintes ele só lê esse arquivo. Os arquivos chegam ao JS pelo
 * servidor local do Capacitor (`convertFileSrc`), sem passar o texto pela ponte.
 */
@CapacitorPlugin(name = "DeviceCatalog")
public class DeviceCatalogPlugin extends Plugin {

    private static final String TAG = "DeviceCatalog";
    /** O mesmo da API (`playlist_user_agent`): o Spark recusa pedido sem cara de player. */
    private static final String USER_AGENT = "VLC/3.0.20 LibVLC/3.0.20";
    private static final int CONNECT_MS = 10_000;
    private static final int READ_MS = 60_000;
    private static final int MAX_REDIRECTS = 5;
    private static final String DIR = "device_catalog";
    /** Respostas do painel juntas: {"categories":{…},"items":{…}}. */
    private static final String RAW = "catalog.json";
    /** Catálogo já montado pelo JS (formato dele). */
    private static final String BUILT = "built.json";
    private static final String META = "meta.json";

    private static final String[] TYPES = { "live", "vod", "series" };
    private static final String[] CATEGORY_ACTIONS = {
        "get_live_categories", "get_vod_categories", "get_series_categories",
    };
    private static final String[] LIST_ACTIONS = { "get_live_streams", "get_vod_streams", "get_series" };

    /** Pedidos avulsos (episódios, guia) não esperam a lista grande baixar. */
    private final ExecutorService io = Executors.newCachedThreadPool();
    private final ExecutorService downloads = Executors.newFixedThreadPool(3);
    /** Uma atualização por vez (login e o refresh de 24 h podem se cruzar). */
    private final Object downloadLock = new Object();

    private File dir() {
        File dir = new File(getContext().getFilesDir(), DIR);
        if (!dir.exists() && !dir.mkdirs()) Log.w(TAG, "não criou " + dir);
        return dir;
    }

    private static String apiUrl(String base, String username, String password, String action, JSObject params) {
        Uri.Builder builder = Uri.parse(base + "/player_api.php").buildUpon()
            .appendQueryParameter("username", username)
            .appendQueryParameter("password", password);
        if (action != null) builder.appendQueryParameter("action", action);
        if (params != null) {
            Iterator<String> keys = params.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                builder.appendQueryParameter(key, params.optString(key));
            }
        }
        return builder.build().toString();
    }

    /** Abre a resposta já descompactada, seguindo redirecionamento até de http para https. */
    private static InputStream open(String address) throws IOException {
        String current = address;
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            HttpURLConnection connection = (HttpURLConnection) new URL(current).openConnection();
            connection.setConnectTimeout(CONNECT_MS);
            connection.setReadTimeout(READ_MS);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("User-Agent", USER_AGENT);
            connection.setRequestProperty("Accept-Encoding", "gzip");
            int code = connection.getResponseCode();
            if (code >= 300 && code < 400) {
                String location = connection.getHeaderField("Location");
                connection.disconnect();
                if (location == null) throw new IOException("redirecionamento sem destino");
                current = new URL(new URL(current), location).toString();
                continue;
            }
            if (code != 200) {
                connection.disconnect();
                throw new IOException("HTTP " + code);
            }
            InputStream body = new BufferedInputStream(connection.getInputStream(), 64 * 1024);
            if ("gzip".equalsIgnoreCase(connection.getContentEncoding())) {
                body = new GZIPInputStream(body, 64 * 1024);
            }
            return body;
        }
        throw new IOException("redirecionamentos demais");
    }

    private static String readAll(InputStream input) throws IOException {
        try (InputStream in = input) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[16 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
            return out.toString("UTF-8");
        }
    }

    private static boolean blank(byte b) {
        // Espaços e o BOM do UTF-8 antes do JSON.
        return b == ' ' || b == '\n' || b == '\r' || b == '\t' || b == (byte) 0xEF || b == (byte) 0xBB || b == (byte) 0xBF;
    }

    /**
     * Grava a resposta inteira. Precisa ser uma lista: quando recusa a conta o painel manda
     * um objeto, e aí o catálogo antigo continua valendo.
     */
    private static long saveList(InputStream input, File target) throws IOException {
        long total = 0;
        boolean checked = false;
        try (InputStream in = input; OutputStream out = new FileOutputStream(target)) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) {
                for (int i = 0; i < read && !checked; i++) {
                    if (blank(buffer[i])) continue;
                    if (buffer[i] != '[') throw new IOException("o painel não mandou uma lista");
                    checked = true;
                }
                out.write(buffer, 0, read);
                total += read;
            }
        }
        if (!checked) throw new IOException("o painel mandou uma resposta vazia");
        return total;
    }

    private static void append(OutputStream out, String text) throws IOException {
        out.write(text.getBytes(StandardCharsets.UTF_8));
    }

    private static void appendFile(OutputStream out, File file) throws IOException {
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
        }
    }

    /** {"categories":{"live":[…],…},"items":{"live":[…],…}} — o formato que o JS lê. */
    private static void combine(File dir, File target) throws IOException {
        try (OutputStream out = new FileOutputStream(target)) {
            append(out, "{\"categories\":{");
            for (int i = 0; i < TYPES.length; i++) {
                append(out, (i > 0 ? "," : "") + "\"" + TYPES[i] + "\":");
                appendFile(out, new File(dir, CATEGORY_ACTIONS[i] + ".part"));
            }
            append(out, "},\"items\":{");
            for (int i = 0; i < TYPES.length; i++) {
                append(out, (i > 0 ? "," : "") + "\"" + TYPES[i] + "\":");
                appendFile(out, new File(dir, LIST_ACTIONS[i] + ".part"));
            }
            append(out, "}}");
        }
    }

    private static String accountKey(String base, String username) {
        return base + "|" + username;
    }

    private JSONObject readMeta() {
        File meta = new File(dir(), META);
        if (!meta.isFile()) return null;
        try {
            return new JSONObject(readAll(new FileInputStream(meta)));
        } catch (Exception error) {
            return null;
        }
    }

    private void writeMeta(JSONObject meta) throws IOException {
        File tmp = new File(dir(), META + ".tmp");
        try (OutputStream out = new FileOutputStream(tmp)) {
            append(out, meta.toString());
        }
        if (!tmp.renameTo(new File(dir(), META))) throw new IOException("não gravou o meta");
    }

    private static boolean missing(String... values) {
        for (String value : values) if (value == null || value.isEmpty()) return true;
        return false;
    }

    /** Conta no painel: { body } com o que o painel mandou (user_info, server_info). */
    @PluginMethod
    public void account(PluginCall call) {
        String base = call.getString("base");
        String username = call.getString("username");
        String password = call.getString("password");
        if (missing(base, username, password)) {
            call.reject("base, username e password");
            return;
        }
        io.execute(() -> {
            try {
                JSObject result = new JSObject();
                result.put("body", readAll(open(apiUrl(base, username, password, null, null))));
                call.resolve(result);
            } catch (Exception error) {
                call.reject(error.getMessage() != null ? error.getMessage() : "falha", "network");
            }
        });
    }

    /** Pedido avulso ao painel (episódios, detalhe do filme, guia curto) — devolve o texto. */
    @PluginMethod
    public void request(PluginCall call) {
        String base = call.getString("base");
        String username = call.getString("username");
        String password = call.getString("password");
        String action = call.getString("action");
        if (missing(base, username, password, action)) {
            call.reject("base, username, password e action");
            return;
        }
        JSObject params = call.getObject("params", new JSObject());
        io.execute(() -> {
            try {
                JSObject result = new JSObject();
                result.put("body", readAll(open(apiUrl(base, username, password, action, params))));
                call.resolve(result);
            } catch (Exception error) {
                call.reject(error.getMessage() != null ? error.getMessage() : "falha", "network");
            }
        });
    }

    /**
     * Baixa as seis respostas (três de cada vez) e só troca o arquivo quando todas chegaram.
     * Resolve { path, fetchedAt, bytes, ms }.
     */
    @PluginMethod
    public void download(PluginCall call) {
        String base = call.getString("base");
        String username = call.getString("username");
        String password = call.getString("password");
        if (missing(base, username, password)) {
            call.reject("base, username e password");
            return;
        }
        new Thread(() -> {
            synchronized (downloadLock) {
                long started = SystemClock.elapsedRealtime();
                File dir = dir();
                String[] actions = new String[CATEGORY_ACTIONS.length + LIST_ACTIONS.length];
                System.arraycopy(CATEGORY_ACTIONS, 0, actions, 0, CATEGORY_ACTIONS.length);
                System.arraycopy(LIST_ACTIONS, 0, actions, CATEGORY_ACTIONS.length, LIST_ACTIONS.length);
                try {
                    @SuppressWarnings("unchecked")
                    Future<Long>[] jobs = new Future[actions.length];
                    for (int i = 0; i < actions.length; i++) {
                        String action = actions[i];
                        jobs[i] = downloads.submit(() -> {
                            long t = SystemClock.elapsedRealtime();
                            long bytes = saveList(
                                open(apiUrl(base, username, password, action, null)),
                                new File(dir, action + ".part")
                            );
                            Log.i(TAG, action + ": " + bytes / 1024 + " KB em " + (SystemClock.elapsedRealtime() - t) + " ms");
                            return bytes;
                        });
                    }
                    long bytes = 0;
                    for (Future<Long> job : jobs) bytes += job.get();

                    File tmp = new File(dir, RAW + ".tmp");
                    combine(dir, tmp);
                    if (!tmp.renameTo(new File(dir, RAW))) throw new IOException("não trocou o arquivo do catálogo");
                    // O montado era da lista anterior.
                    File built = new File(dir, BUILT);
                    if (built.exists() && !built.delete()) Log.w(TAG, "não apagou " + built);
                    long fetchedAt = System.currentTimeMillis();
                    JSONObject meta = new JSONObject();
                    meta.put("account", accountKey(base, username));
                    meta.put("fetchedAt", fetchedAt);
                    writeMeta(meta);

                    JSObject result = new JSObject();
                    result.put("path", new File(dir, RAW).getAbsolutePath());
                    result.put("fetchedAt", fetchedAt);
                    result.put("bytes", bytes);
                    result.put("ms", SystemClock.elapsedRealtime() - started);
                    call.resolve(result);
                } catch (Exception error) {
                    Throwable cause = error.getCause() != null ? error.getCause() : error;
                    Log.w(TAG, "download falhou", cause);
                    call.reject(cause.getMessage() != null ? cause.getMessage() : "falha", "download");
                } finally {
                    for (String action : actions) {
                        File part = new File(dir, action + ".part");
                        if (part.exists() && !part.delete()) Log.w(TAG, "sobrou " + part);
                    }
                }
            }
        }, "device-catalog").start();
    }

    /**
     * Guarda o catálogo que o JS montou da lista baixada em `fetchedAt`. A lista crua sai:
     * ocupa ~20 MB e só serve para montar de novo.
     */
    @PluginMethod
    public void saveBuilt(PluginCall call) {
        String text = call.getString("text");
        Long fetchedAt = call.getLong("fetchedAt");
        if (text == null || fetchedAt == null) {
            call.reject("text e fetchedAt");
            return;
        }
        io.execute(() -> {
            synchronized (downloadLock) {
                try {
                    JSONObject meta = readMeta();
                    if (meta == null || meta.optLong("fetchedAt") != fetchedAt) {
                        call.reject("a lista mudou enquanto montava", "stale");
                        return;
                    }
                    File dir = dir();
                    File tmp = new File(dir, BUILT + ".tmp");
                    try (OutputStream out = new FileOutputStream(tmp)) {
                        append(out, text);
                    }
                    if (!tmp.renameTo(new File(dir, BUILT))) throw new IOException("não gravou o catálogo montado");
                    File raw = new File(dir, RAW);
                    if (raw.exists() && !raw.delete()) Log.w(TAG, "não apagou " + raw);
                    call.resolve();
                } catch (Exception error) {
                    call.reject(error.getMessage() != null ? error.getMessage() : "falha", "write");
                }
            }
        });
    }

    /**
     * O que há salvo desta conta: { fetchedAt, built?, raw? } (caminhos), ou {} — nada salvo
     * ou de outra conta.
     */
    @PluginMethod
    public void saved(PluginCall call) {
        String base = call.getString("base");
        String username = call.getString("username");
        JSONObject meta = readMeta();
        JSObject result = new JSObject();
        if (meta != null && accountKey(base, username).equals(meta.optString("account"))) {
            File built = new File(dir(), BUILT);
            File raw = new File(dir(), RAW);
            if (built.isFile()) result.put("built", built.getAbsolutePath());
            if (raw.isFile()) result.put("raw", raw.getAbsolutePath());
            if (built.isFile() || raw.isFile()) result.put("fetchedAt", meta.optLong("fetchedAt"));
        }
        call.resolve(result);
    }

    /** Saiu da conta: a lista dela não fica no aparelho. */
    @PluginMethod
    public void clear(PluginCall call) {
        File[] files = dir().listFiles();
        if (files != null) for (File file : files) if (!file.delete()) Log.w(TAG, "não apagou " + file);
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        io.shutdownNow();
        downloads.shutdownNow();
        super.handleOnDestroy();
    }
}
