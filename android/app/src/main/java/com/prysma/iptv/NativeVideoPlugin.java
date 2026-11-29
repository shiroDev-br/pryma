package com.prysma.iptv;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.media.MediaFormat;
import android.os.Build;
import android.view.LayoutInflater;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.PixelCopy;
import android.view.SurfaceView;
import android.view.TextureView;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import androidx.annotation.NonNull;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.VideoSize;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.common.Format;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.Renderer;
import androidx.media3.exoplayer.mediacodec.MediaCodecRenderer;
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector;
import androidx.media3.exoplayer.video.MediaCodecVideoRenderer;
import androidx.media3.exoplayer.video.VideoRendererEventListener;
import androidx.media3.exoplayer.DecoderCounters;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.analytics.AnalyticsListener;
import androidx.media3.exoplayer.hls.HlsMediaSource;
import androidx.media3.exoplayer.source.MediaSource;
import androidx.media3.exoplayer.source.ProgressiveMediaSource;
import androidx.media3.extractor.DefaultExtractorsFactory;
import androidx.media3.extractor.ts.DefaultTsPayloadReaderFactory;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;

/**
 * TV ao vivo no player nativo (ExoPlayer). No WebView o canal passava pelo mpegts.js,
 * que remonta o .ts em JavaScript antes do decodificador: pesado no Fire Stick, na
 * abertura e em horas de canal. Aqui o .ts/HLS vai direto ao decodificador.
 *
 * O vídeo fica ATRÁS do WebView (que fica transparente): o HUD, os avisos e a
 * navegação continuam em HTML por cima. O JS informa onde fica o quadro do vídeo
 * (`setRect`, em pixels físicos do WebView) e abre um buraco no fundo do app ali.
 *
 * Um player só, reaproveitado entre canais. Cada `open` tem um `id`; os eventos o
 * repetem, e o JS ignora os de um canal anterior.
 */
@UnstableApi
@CapacitorPlugin(name = "NativeVideo")
public class NativeVideoPlugin extends Plugin {

    /**
     * Quanto vídeo guardado antes de começar a tocar. Apps de IPTV nativos começam quase
     * no 1º quadro-chave; 800 ms aqui somavam ~0,5 s à abertura de todo canal.
     */
    private static final int START_BUFFER_MS = 300;
    private static final int REBUFFER_MS = 2000;
    private static final int MIN_BUFFER_MS = 15000;
    private static final int MAX_BUFFER_MS = 30000;
    /** Fire Stick tem pouca memória: limita o buffer em bytes, não só em tempo. */
    private static final int TARGET_BUFFER_BYTES = 24 * 1024 * 1024;
    private static final long STATE_EVERY_MS = 500;
    /**
     * Prévia → tela cheia: a prévia fecha e o player abre o mesmo canal logo depois. O canal
     * fica tocando (mudo) por esse tempo e, se o mesmo link voltar, só muda de lugar na tela,
     * sem reconectar (é o que faz a tela cheia abrir na hora nos apps nativos).
     */
    private static final long LINGER_MS = 3000;

    private ExoPlayer player;
    private PlayerView view;
    private String userAgent;
    private String openId = "";
    private boolean firstFrameSent = false;
    /** Abertura do canal: quando foi pedido e quando ficou pronto para tocar (diagnóstico). */
    private long openedAt = 0;
    /** Relógio de parede do open (o JS compara com o dele: quanto a ponte JS↔Android demora). */
    private long openedWall = 0;
    /** Quando o pedido de open chegou ao Android (antes da fila da thread principal). */
    private long openReceivedWall = 0;
    private long readyMs = -1;
    private String openUrl = "";
    /** Canal que segue tocando depois do `stop`, à espera de ser reaproveitado. */
    private String lingerUrl = "";
    /** O canal guardado já desenhou um quadro: ao reaproveitar, a imagem já está pronta. */
    private boolean lingerFramed = false;
    private final Runnable lingerStop = () -> {
        lingerUrl = "";
        lingerFramed = false;
        if (openId.isEmpty()) stopPlayback();
    };
    /**
     * Decodificador em modo simples (sem tamanho máximo, prioridade e taxa de operação no
     * MediaFormat). A TV Realtek (RTK2843R) recusava o decodificador do ExoPlayer em todo
     * canal, e o do WebView abria: o ExoPlayer pede essas chaves, o Chromium não. Liga
     * sozinho na 1ª recusa e fica ligado até fechar o app.
     */
    private boolean safeDecoder = false;
    /** Conferências da imagem já mandadas nesta abertura do app (poucas: é diagnóstico). */
    private int picturesChecked = 0;
    private static final int MAX_PICTURE_CHECKS = 3;
    private static final long PICTURE_CHECK_MS = 2500;
    private String decoderName = "";
    /** Quanto o último decodificador levou para abrir (0 = reaproveitou o do canal anterior). */
    private long decoderInitMs = 0;
    /**
     * Entre um canal e outro o decodificador fica aberto (`setForegroundMode`): o próximo canal não
     * paga a criação dele. Parado por mais que isso, solta (filme e fundo animado precisam dele:
     * Fire Stick e TV box têm um só).
     */
    private static final long DECODER_KEEP_MS = 2500;
    private final Runnable releaseDecoder = () -> {
        if (player != null && openId.isEmpty() && lingerUrl.isEmpty()) player.setForegroundMode(false);
    };
    private final Runnable pictureCheck = this::checkPicture;
    /** Canal cuja imagem a conferência vai ler (outro canal aberto antes dela: não confere). */
    private String pictureCheckId = "";
    /** Quadros já desenhados quando saiu o 1º (a conferência mede quantos vieram depois). */
    private long framesAtFirst = 0;
    private boolean pictureStalled = false;
    /** Em 2,5 s um canal normal desenha ~60 quadros; abaixo disso o vídeo está travado. */
    private static final long MIN_FRAMES_IN_CHECK = 10;
    /**
     * TV: o .ts começa a ser decodificado no 1º quadro que chega, sem esperar o quadro-chave
     * (que vem a cada 1–2 s). É o que faz a prévia dos apps nativos aparecer na hora; a imagem
     * pode borrar por um instante. Se o decodificador do aparelho falhar com isso (o do
     * emulador falha em ~10 s), desliga para sempre nesse aparelho e reabre o canal.
     */
    private boolean fastStart = false;
    private static final String PREFS = "native_video";
    private static final String FAST_START_OFF = "fast_start_off";
    /** Aparelho que desenha o vídeo numa camada de hardware à parte: usa TextureView (ver `useTexture`). */
    private static final String TEXTURE_VIEW = "texture_view";
    /**
     * Vídeo numa TextureView (desenhado junto com o app) em vez da SurfaceView. Fire TV sempre; outros
     * aparelhos quando a conferência lê o quadro todo preto com o vídeo andando: a SurfaceView foi
     * para uma camada de hardware da TV, que a TV posiciona sozinha (na TV Amlogic "Smart TV Pro" a tela
     * cheia às vezes voltava ao tamanho da prévia, com o resto preto, 2026-11-23).
     */
    private boolean useTexture = false;
    /** Quadros desenhados entre o 1º e a conferência (o `new=` do diagnóstico). */
    private long lastNewFrames = -1;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            sendState();
            if (player != null && view != null && view.getVisibility() == View.VISIBLE) {
                handler.postDelayed(this, STATE_EVERY_MS);
            }
        }
    };

    @Override
    public void load() {
        WebView webView = getBridge().getWebView();
        // Transparente sempre: o HTML pinta o próprio fundo, e quando o vídeo nativo
        // está na tela o app abre um buraco nesse fundo para ele aparecer.
        webView.setBackgroundColor(Color.TRANSPARENT);
        userAgent = webView.getSettings().getUserAgentString();
        boolean tv = getContext().getPackageManager().hasSystemFeature("android.software.leanback");
        boolean disabled = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(FAST_START_OFF, false);
        // Fire TV (decodificador MediaTek): começando fora do quadro-chave, o vídeo travava em 2–4
        // quadros sem erro (o som seguia). Lá o canal sempre começa no quadro-chave.
        fastStart = tv && !disabled && !fireTv();
        useTexture = fireTv()
            || getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(TEXTURE_VIEW, false);
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject result = new JSObject();
        result.put("available", true);
        call.resolve(result);
    }

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("sem url");
            return;
        }
        String id = call.getString("id", "");
        boolean muted = Boolean.TRUE.equals(call.getBoolean("muted", true));
        String fit = call.getString("fit", "contain");
        int x = call.getInt("x", 0);
        int y = call.getInt("y", 0);
        int w = call.getInt("w", 0);
        int h = call.getInt("h", 0);
        long received = System.currentTimeMillis();
        handler.post(() -> {
            openReceivedWall = received;
            handler.removeCallbacks(lingerStop);
            if (reuseLingering(id, url, muted, fit, x, y, w, h)) {
                call.resolve();
                return;
            }
            lingerUrl = "";
            lingerFramed = false;
            try {
                ensurePlayer();
                openId = id;
                openUrl = url;
                firstFrameSent = false;
                openedAt = android.os.SystemClock.elapsedRealtime();
                openedWall = System.currentTimeMillis();
                readyMs = -1;
                decoderInitMs = 0;
                handler.removeCallbacks(releaseDecoder);
                player.setForegroundMode(true);
                player.stop();
                player.clearMediaItems();
                applyRect(x, y, w, h);
                applyFit(fit);
                player.setVolume(muted ? 0f : 1f);
                player.setMediaSource(sourceFor(url));
                player.prepare();
                player.setPlayWhenReady(true);
                view.setVisibility(View.VISIBLE);
                view.setKeepScreenOn(true);
                handler.removeCallbacks(ticker);
                handler.postDelayed(ticker, STATE_EVERY_MS);
                call.resolve();
            } catch (Exception error) {
                call.reject(String.valueOf(error.getMessage()));
            }
        });
    }

    /**
     * Canal em foco na lista: resolve o DNS do servidor já, em segundo plano. O OK
     * seguinte não paga essa consulta (o sistema guarda a resposta). Não abre conexão:
     * o provedor aceita uma por conta e derrubaria o canal que está tocando.
     */
    @PluginMethod
    public void warm(PluginCall call) {
        String url = call.getString("url");
        call.resolve();
        // O player (ExoPlayer + quadro) já fica pronto: o OK não paga essa montagem.
        handler.post(() -> {
            try {
                ensurePlayer();
            } catch (Exception ignored) {
                // O open tenta de novo.
            }
        });
        if (url == null) return;
        String host = Uri.parse(url).getHost();
        if (host == null || host.isEmpty()) return;
        new Thread(() -> {
            try {
                java.net.InetAddress.getAllByName(host);
            } catch (Exception ignored) {
                // Sem rede agora: o OK resolve de novo.
            }
        }, "pryma-dns-warm").start();
    }

    @PluginMethod
    public void setRect(PluginCall call) {
        int x = call.getInt("x", 0);
        int y = call.getInt("y", 0);
        int w = call.getInt("w", 0);
        int h = call.getInt("h", 0);
        handler.post(() -> {
            if (view != null) applyRect(x, y, w, h);
            call.resolve();
        });
    }

    @PluginMethod
    public void setFit(PluginCall call) {
        String fit = call.getString("fit", "contain");
        handler.post(() -> {
            if (view != null) applyFit(fit);
            call.resolve();
        });
    }

    @PluginMethod
    public void setMuted(PluginCall call) {
        boolean muted = Boolean.TRUE.equals(call.getBoolean("muted", true));
        handler.post(() -> {
            if (player != null) player.setVolume(muted ? 0f : 1f);
            call.resolve();
        });
    }

    @PluginMethod
    public void setPaused(PluginCall call) {
        boolean paused = Boolean.TRUE.equals(call.getBoolean("paused", false));
        handler.post(() -> {
            if (player != null) player.setPlayWhenReady(!paused);
            sendState();
            call.resolve();
        });
    }

    /** Fecha a conexão com o provedor (uma por conta) e esconde o vídeo. */
    @PluginMethod
    public void stop(PluginCall call) {
        boolean linger = Boolean.TRUE.equals(call.getBoolean("linger", false));
        String id = call.getString("id", null);
        handler.post(() -> {
            if (id != null && !id.equals(openId)) {
                // Esse vídeo já não é o aberto (outro tomou o lugar): nada a fechar.
                call.resolve();
                return;
            }
            handler.removeCallbacks(lingerStop);
            boolean showing = linger && player != null && firstFrameSent && !openUrl.isEmpty()
                && player.getPlaybackState() == Player.STATE_READY;
            if (showing) {
                // Segue tocando, mudo, caso o mesmo canal seja aberto em seguida.
                lingerUrl = openUrl;
                lingerFramed = true;
                openId = "";
                player.setVolume(0f);
                handler.postDelayed(lingerStop, LINGER_MS);
            } else {
                lingerUrl = "";
                stopPlayback();
            }
            call.resolve();
        });
    }

    /** O canal pedido é o que ainda está tocando: muda de lugar, sem reconectar. */
    private boolean reuseLingering(String id, String url, boolean muted, String fit, int x, int y, int w, int h) {
        if (lingerUrl.isEmpty() || !lingerUrl.equals(url) || player == null) return false;
        int playbackState = player.getPlaybackState();
        if (playbackState != Player.STATE_READY && playbackState != Player.STATE_BUFFERING) return false;
        boolean framed = lingerFramed;
        lingerUrl = "";
        lingerFramed = false;
        handler.removeCallbacks(lingerStop);
        openId = id;
        openUrl = url;
        firstFrameSent = framed;
        openedAt = android.os.SystemClock.elapsedRealtime();
        openedWall = System.currentTimeMillis();
        readyMs = playbackState == Player.STATE_READY ? 0 : -1;
        decoderInitMs = 0;
        applyRect(x, y, w, h);
        applyFit(fit);
        player.setVolume(muted ? 0f : 1f);
        player.setPlayWhenReady(true);
        view.setVisibility(View.VISIBLE);
        view.setKeepScreenOn(true);
        handler.removeCallbacks(ticker);
        handler.postDelayed(ticker, STATE_EVERY_MS);
        if (!framed) {
            // Guardado mas sem imagem ainda: o 1º quadro avisa o JS quando sair.
            android.util.Log.i("NativeVideo", "reaproveitou o canal guardado (ainda carregando)");
            return true;
        }
        // A imagem já está pronta: avisa o JS agora, sem outra volta na fila da thread principal.
        JSObject data = new JSObject();
        data.put("id", id);
        data.put("readyMs", 0);
        data.put("frameMs", 0);
        data.put("openWall", openedWall);
        data.put("receivedWall", openReceivedWall);
        data.put("decoderInitMs", 0);
        data.put("frameWall", System.currentTimeMillis());
        notifyListeners("firstFrame", data);
        sendState();
        android.util.Log.i("NativeVideo", "reaproveitou o canal que já tocava");
        return true;
    }

    @Override
    protected void handleOnDestroy() {
        handler.removeCallbacksAndMessages(null);
        lingerUrl = "";
        if (player != null) {
            player.release();
            player = null;
        }
        if (view != null) {
            ViewGroup parent = (ViewGroup) view.getParent();
            if (parent != null) parent.removeView(view);
            view = null;
        }
    }

    private void stopPlayback() {
        handler.removeCallbacks(ticker);
        openId = "";
        if (player != null) {
            player.stop();
            player.clearMediaItems();
            handler.removeCallbacks(releaseDecoder);
            handler.postDelayed(releaseDecoder, DECODER_KEEP_MS);
        }
        if (view != null) {
            view.setVisibility(View.GONE);
            view.setKeepScreenOn(false);
        }
    }

    private void ensurePlayer() {
        if (player != null) return;
        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
            .setBufferDurationsMs(MIN_BUFFER_MS, MAX_BUFFER_MS, START_BUFFER_MS, REBUFFER_MS)
            .setTargetBufferBytes(TARGET_BUFFER_BYTES)
            .setPrioritizeTimeOverSizeThresholds(false)
            .build();
        player = new ExoPlayer.Builder(getContext(), new Renderers(getContext(), safeDecoder))
            .setLoadControl(loadControl)
            .build();
        player.addListener(new Listener());
        player.addAnalyticsListener(new AnalyticsListener() {
            @Override
            public void onVideoDecoderInitialized(@NonNull EventTime eventTime, @NonNull String name, long initializedTimestampMs, long initializationDurationMs) {
                decoderName = name;
                decoderInitMs = initializationDurationMs;
            }
        });
        if (view != null) {
            // Player refeito (modo simples): o mesmo quadro na tela recebe o novo.
            view.setPlayer(player);
            return;
        }
        createView();
    }

    private void createView() {
        view = useTexture
            ? (PlayerView) LayoutInflater.from(getContext()).inflate(R.layout.native_video_texture, null, false)
            : new PlayerView(getContext());
        view.setUseController(false);
        view.setFocusable(false);
        view.setFocusableInTouchMode(false);
        view.setDescendantFocusability(ViewGroup.FOCUS_BLOCK_DESCENDANTS);
        view.setShutterBackgroundColor(Color.BLACK);
        view.setKeepContentOnPlayerReset(false);
        view.setPlayer(player);
        view.setVisibility(View.GONE);

        // Atrás do WebView, no mesmo pai: a superfície do vídeo fica embaixo da página.
        WebView webView = getBridge().getWebView();
        ViewGroup parent = (ViewGroup) webView.getParent();
        parent.addView(view, 0, new ViewGroup.LayoutParams(1, 1));
    }

    /** Troca a SurfaceView pela TextureView no mesmo lugar, com o canal tocando (o player segue o mesmo). */
    private void switchToTexture() {
        if (view == null || player == null) return;
        PlayerView old = view;
        ViewGroup.LayoutParams params = old.getLayoutParams();
        int width = params.width;
        int height = params.height;
        float tx = old.getTranslationX();
        float ty = old.getTranslationY();
        int visibility = old.getVisibility();
        boolean keepOn = old.getKeepScreenOn();
        int mode = old.getResizeMode();
        old.setPlayer(null);
        ViewGroup parent = (ViewGroup) old.getParent();
        if (parent != null) parent.removeView(old);
        createView();
        ViewGroup.LayoutParams next = view.getLayoutParams();
        next.width = width;
        next.height = height;
        view.setLayoutParams(next);
        view.setTranslationX(tx);
        view.setTranslationY(ty);
        view.setResizeMode(mode);
        view.setKeepScreenOn(keepOn);
        view.setVisibility(visibility);
    }

    /**
     * Fire TV (Fire Stick): o vídeo vai numa TextureView. Na SurfaceView padrão o som tocava e a
     * tela ficava preta: no Fire OS a superfície atrás da janela não aparece pelo WebView.
     */
    private boolean fireTv() {
        return getContext().getPackageManager().hasSystemFeature("amazon.hardware.fire_tv")
            || ("Amazon".equalsIgnoreCase(Build.MANUFACTURER) && Build.MODEL != null && Build.MODEL.startsWith("AFT"));
    }

    private MediaSource sourceFor(String url) {
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory()
            .setUserAgent(userAgent)
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(10000)
            .setReadTimeoutMs(15000);
        // Pela URL, como no app: a sessão diz "hls" até para o .ts do painel.
        boolean hls = url.toLowerCase().contains("m3u8");
        if (hls) {
            MediaItem item = new MediaItem.Builder().setUri(Uri.parse(url)).setMimeType(MimeTypes.APPLICATION_M3U8).build();
            return new HlsMediaSource.Factory(http).setAllowChunklessPreparation(true).createMediaSource(item);
        }
        // .ts contínuo. Com `fastStart` (TV), começa sem esperar o quadro-chave.
        DefaultExtractorsFactory extractors = new DefaultExtractorsFactory();
        if (fastStart) {
            extractors.setTsExtractorFlags(DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES
                | DefaultTsPayloadReaderFactory.FLAG_DETECT_ACCESS_UNITS);
        }
        return new ProgressiveMediaSource.Factory(http, extractors)
            .createMediaSource(MediaItem.fromUri(Uri.parse(url)));
    }

    /**
     * O vídeo está mesmo na tela? Lê alguns pixels do quadro (TextureView/PixelCopy) e a cor que
     * a página desenha no meio dele, e manda ao JS (que leva ao log da API, `nvdiag=`).
     * Quadro todo preto com o início rápido ligado: desliga o início rápido e reabre o canal.
     */
    private void checkPicture() {
        if (player == null || view == null || openId.isEmpty() || !openId.equals(pictureCheckId)
            || !firstFrameSent || view.getVisibility() != View.VISIBLE) return;
        String id = openId;
        StringBuilder out = new StringBuilder();
        View surface = view.getVideoSurfaceView();
        out.append(surface instanceof TextureView ? "tex" : surface instanceof SurfaceView ? "sur" : "none");
        Format format = player.getVideoFormat();
        if (format != null) {
            out.append(",fmt=").append(format.width).append('x').append(format.height).append(':').append(format.sampleMimeType);
        }
        out.append(",dec=").append(decoderName).append(",fs=").append(fastStart ? 1 : 0).append(",safe=").append(safeDecoder ? 1 : 0);
        DecoderCounters counters = player.getVideoDecoderCounters();
        if (counters != null) {
            counters.ensureUpdated();
            out.append(",out=").append(counters.renderedOutputBufferCount).append(",drop=").append(counters.droppedBufferCount)
                .append(",skip=").append(counters.skippedOutputBufferCount);
        }
        long framesSince = counters != null ? counters.renderedOutputBufferCount - framesAtFirst : -1;
        boolean stalled = player.isPlaying() && framesSince >= 0 && framesSince < MIN_FRAMES_IN_CHECK;
        out.append(",new=").append(framesSince);
        lastNewFrames = framesSince;
        pictureStalled = stalled;
        out.append(",play=").append(player.isPlaying() ? 1 : 0);
        WebView web = getBridge().getWebView();
        int left = Math.round(view.getLeft() + view.getTranslationX());
        int top = Math.round(view.getTop() + view.getTranslationY());
        out.append(",box=").append(view.getWidth()).append('x').append(view.getHeight()).append('@').append(left).append(',').append(top);
        if (surface != null) out.append(",sv=").append(surface.getWidth()).append('x').append(surface.getHeight());
        ViewGroup parent = (ViewGroup) web.getParent();
        out.append(",idx=").append(parent.indexOfChild(view)).append('/').append(parent.indexOfChild(web)).append('/').append(parent.getChildCount());
        out.append(",web=").append(web.getWidth()).append('x').append(web.getHeight()).append(",wl=").append(web.getLayerType());
        out.append(",hw=").append(web.isHardwareAccelerated() ? 1 : 0);
        if (surface instanceof TextureView) {
            Bitmap frame = null;
            try {
                frame = ((TextureView) surface).getBitmap(32, 18);
            } catch (Throwable ignored) {
                // Sem leitura: manda o resto.
            }
            finishPictureCheck(id, out, frame);
        } else if (surface instanceof SurfaceView && Build.VERSION.SDK_INT >= 24
            && surface.getWidth() > 0 && surface.getHeight() > 0) {
            Bitmap frame = Bitmap.createBitmap(32, 18, Bitmap.Config.ARGB_8888);
            try {
                PixelCopy.request((SurfaceView) surface, frame, (result) -> {
                    out.append(",copy=").append(result);
                    finishPictureCheck(id, out, result == PixelCopy.SUCCESS ? frame : null);
                }, handler);
            } catch (Throwable error) {
                finishPictureCheck(id, out, null);
            }
        } else {
            finishPictureCheck(id, out, null);
        }
    }

    private void finishPictureCheck(String id, StringBuilder out, Bitmap frame) {
        int max = -1;
        long sum = 0;
        if (frame != null) {
            int width = frame.getWidth();
            int height = frame.getHeight();
            for (int py = 0; py < height; py++) {
                for (int px = 0; px < width; px++) {
                    int color = frame.getPixel(px, py);
                    int luma = (Color.red(color) * 3 + Color.green(color) * 6 + Color.blue(color)) / 10;
                    sum += luma;
                    if (luma > max) max = luma;
                }
            }
            out.append(",lum=").append(sum / (width * height)).append('/').append(max);
            frame.recycle();
        } else {
            out.append(",lum=?");
        }
        boolean black = frame != null && max >= 0 && max < 12;
        boolean heal = (black || pictureStalled) && fastStart && id.equals(openId)
            && !openUrl.toLowerCase().contains("m3u8");
        if (heal) out.append(black ? ",heal=fs-black" : ",heal=fs-stall");
        // Preto absoluto lido da SurfaceView com o vídeo andando: o vídeo está numa camada de hardware.
        boolean hwPlane = !heal && !useTexture && frame != null && max == 0
            && lastNewFrames >= MIN_FRAMES_IN_CHECK && id.equals(openId);
        if (hwPlane) out.append(",heal=hw-plane");
        // Ao log só as primeiras (e toda correção): a conferência segue em todo canal enquanto o
        // início rápido estiver ligado, para pegar o travamento.
        if (picturesChecked < MAX_PICTURE_CHECKS || heal || hwPlane) {
            picturesChecked++;
            JSObject data = new JSObject();
            data.put("text", out.toString());
            notifyListeners("diag", data);
        }
        android.util.Log.i("NativeVideo", "imagem: " + out);
        if (hwPlane) {
            useTexture = true;
            getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putBoolean(TEXTURE_VIEW, true).apply();
            switchToTexture();
            return;
        }
        if (heal) {
            // Quadro preto com o vídeo andando: o decodificador não aceitou começar fora do
            // quadro-chave (sem erro). Daqui em diante, modo normal neste aparelho.
            fastStart = false;
            getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putBoolean(FAST_START_OFF, true).apply();
            // O 1º quadro do canal reaberto agenda outra conferência (o JS ignora o 2º aviso).
            firstFrameSent = false;
            reopenWithSafeDecoder();
        }
    }

    /** Coordenadas em pixels físicos, relativas ao WebView. */
    private void applyRect(int x, int y, int w, int h) {
        WebView webView = getBridge().getWebView();
        ViewGroup.LayoutParams params = view.getLayoutParams();
        int width = Math.max(1, w);
        int height = Math.max(1, h);
        if (params.width != width || params.height != height) {
            params.width = width;
            params.height = height;
            view.setLayoutParams(params);
        }
        view.setTranslationX(webView.getLeft() + x - view.getLeft());
        view.setTranslationY(webView.getTop() + y - view.getTop());
    }

    private void applyFit(String fit) {
        int mode;
        if ("cover".equals(fit)) mode = AspectRatioFrameLayout.RESIZE_MODE_ZOOM;
        else if ("fill".equals(fit)) mode = AspectRatioFrameLayout.RESIZE_MODE_FILL;
        else mode = AspectRatioFrameLayout.RESIZE_MODE_FIT;
        view.setResizeMode(mode);
    }

    private void sendState() {
        if (player == null || openId.isEmpty()) return;
        JSObject data = new JSObject();
        data.put("id", openId);
        data.put("t", player.getCurrentPosition() / 1000.0);
        data.put("playing", player.isPlaying());
        data.put("buffering", player.getPlaybackState() == Player.STATE_BUFFERING);
        data.put("paused", !player.getPlayWhenReady());
        VideoSize size = player.getVideoSize();
        data.put("w", size.width);
        data.put("h", size.height);
        DecoderCounters counters = player.getVideoDecoderCounters();
        int frames = -1;
        if (counters != null) {
            counters.ensureUpdated();
            frames = counters.renderedOutputBufferCount;
        }
        data.put("frames", frames);
        notifyListeners("state", data);
    }

    private class Listener implements Player.Listener {
        @Override
        public void onRenderedFirstFrame() {
            if (openId.isEmpty()) {
                if (!lingerUrl.isEmpty()) lingerFramed = true;
                return;
            }
            if (firstFrameSent) return;
            firstFrameSent = true;
            JSObject data = new JSObject();
            data.put("id", openId);
            data.put("readyMs", readyMs);
            data.put("frameMs", android.os.SystemClock.elapsedRealtime() - openedAt);
            data.put("fast", fastStart);
            data.put("openWall", openedWall);
            data.put("receivedWall", openReceivedWall);
            data.put("decoderInitMs", decoderInitMs);
            data.put("frameWall", System.currentTimeMillis());
            notifyListeners("firstFrame", data);
            sendState();
            DecoderCounters firstCounters = player != null ? player.getVideoDecoderCounters() : null;
            framesAtFirst = firstCounters != null ? firstCounters.renderedOutputBufferCount : 0;
            if (picturesChecked < MAX_PICTURE_CHECKS || fastStart) {
                pictureCheckId = openId;
                handler.removeCallbacks(pictureCheck);
                handler.postDelayed(pictureCheck, PICTURE_CHECK_MS);
            }
        }

        @Override
        public void onIsPlayingChanged(boolean isPlaying) {
            sendState();
        }

        @Override
        public void onPlaybackStateChanged(int state) {
            if (state == Player.STATE_READY && readyMs < 0 && openedAt > 0) {
                readyMs = android.os.SystemClock.elapsedRealtime() - openedAt;
            }
            sendState();
            if (state == Player.STATE_ENDED && !openId.isEmpty()) {
                // Canal ao vivo não termina: fim = o provedor fechou a conexão.
                JSObject data = new JSObject();
                data.put("id", openId);
                data.put("code", "ENDED");
                data.put("message", "o provedor fechou a transmissão");
                notifyListeners("error", data);
            }
        }

        @Override
        public void onPlayerError(@NonNull PlaybackException error) {
            if (openId.isEmpty()) return;
            boolean decoderInit = error.errorCode == PlaybackException.ERROR_CODE_DECODER_INIT_FAILED;
            boolean decoding = error.errorCode == PlaybackException.ERROR_CODE_DECODING_FAILED
                || error.errorCode == PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED;
            if (decoding && fastStart && !openUrl.toLowerCase().contains("m3u8")) {
                // O decodificador não aguentou começar sem quadro-chave: modo normal daqui em diante.
                fastStart = false;
                getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                    .putBoolean(FAST_START_OFF, true).apply();
                android.util.Log.i("NativeVideo", "início rápido desligado: " + error.getErrorCodeName());
                handler.post(NativeVideoPlugin.this::reopenWithSafeDecoder);
                return;
            }
            if (decoderInit && !safeDecoder) {
                // 1ª recusa do decodificador: refaz o player em modo simples e abre o mesmo
                // canal, sem avisar o JS (o canal só demora um pouco mais desta vez).
                safeDecoder = true;
                handler.post(NativeVideoPlugin.this::reopenWithSafeDecoder);
                return;
            }
            JSObject data = new JSObject();
            data.put("id", openId);
            data.put("code", error.getErrorCodeName());
            data.put("message", describe(error) + (decoderInit ? " [simples]" : ""));
            notifyListeners("error", data);
        }
    }

    private void reopenWithSafeDecoder() {
        if (openId.isEmpty() || openUrl.isEmpty()) return;
        boolean muted = player != null && player.getVolume() == 0f;
        if (player != null) {
            player.release();
            player = null;
        }
        // O PlayerView fica; só ganha o player novo.
        ensurePlayer();
        player.setVolume(muted ? 0f : 1f);
        player.setMediaSource(sourceFor(openUrl));
        player.prepare();
        player.setPlayWhenReady(true);
    }

    /** O erro com as causas e, se for o decodificador, quantos ele aceita ao mesmo tempo. */
    private static String describe(PlaybackException error) {
        StringBuilder out = new StringBuilder();
        Throwable cause = error.getCause() != null ? error.getCause() : error;
        int depth = 0;
        while (cause != null && depth < 4) {
            if (depth > 0) out.append(" <- ");
            out.append(cause.getClass().getSimpleName()).append(": ").append(cause.getMessage());
            if (cause instanceof MediaCodecRenderer.DecoderInitializationException) {
                MediaCodecRenderer.DecoderInitializationException init =
                    (MediaCodecRenderer.DecoderInitializationException) cause;
                if (init.diagnosticInfo != null) out.append(" diag=").append(init.diagnosticInfo);
                if (init.codecInfo != null) {
                    out.append(" inst=").append(maxInstances(init.codecInfo.name, init.mimeType));
                }
            }
            if (cause instanceof MediaCodec.CodecException) {
                MediaCodec.CodecException codec = (MediaCodec.CodecException) cause;
                out.append(" err=").append(codec.getErrorCode());
            }
            cause = cause.getCause();
            depth += 1;
        }
        return out.toString();
    }

    private static int maxInstances(String codecName, String mime) {
        try {
            for (MediaCodecInfo info : new MediaCodecList(MediaCodecList.ALL_CODECS).getCodecInfos()) {
                if (info.getName().equals(codecName) && mime != null) {
                    return info.getCapabilitiesForType(mime).getMaxSupportedInstances();
                }
            }
        } catch (Exception ignored) {
            // Só diagnóstico.
        }
        return -1;
    }

    /** Renderizadores padrão; no modo simples, o de vídeo pede só o básico ao decodificador. */
    private static class Renderers extends DefaultRenderersFactory {
        private final boolean safe;

        Renderers(Context context, boolean safe) {
            super(context);
            this.safe = safe;
            // Modo simples: se o decodificador do aparelho recusar, tenta o próximo da lista.
            setEnableDecoderFallback(safe);
        }

        @Override
        protected void buildVideoRenderers(
            @NonNull Context context,
            int extensionRendererMode,
            @NonNull MediaCodecSelector selector,
            boolean enableDecoderFallback,
            @NonNull Handler eventHandler,
            @NonNull VideoRendererEventListener eventListener,
            long allowedVideoJoiningTimeMs,
            @NonNull ArrayList<Renderer> out
        ) {
            if (!safe) {
                super.buildVideoRenderers(context, extensionRendererMode, selector, enableDecoderFallback,
                    eventHandler, eventListener, allowedVideoJoiningTimeMs, out);
                return;
            }
            out.add(new SafeVideoRenderer(context, selector, allowedVideoJoiningTimeMs, enableDecoderFallback,
                eventHandler, eventListener));
        }
    }

    private static class SafeVideoRenderer extends MediaCodecVideoRenderer {
        SafeVideoRenderer(Context context, MediaCodecSelector selector, long joiningMs, boolean fallback,
                          Handler handler, VideoRendererEventListener listener) {
            super(context, selector, joiningMs, fallback, handler, listener, 50);
        }

        @Override
        protected float getCodecOperatingRateV23(float targetPlaybackSpeed, @NonNull Format format,
                                                 @NonNull Format[] streamFormats) {
            return CODEC_OPERATING_RATE_UNSET;
        }

        @NonNull
        @Override
        protected MediaFormat getMediaFormat(@NonNull Format format, @NonNull String codecMimeType,
                                             @NonNull CodecMaxValues codecMaxValues, float codecOperatingRate,
                                             boolean deviceNeedsNoPostProcessWorkaround,
                                             int tunnelingAudioSessionId) {
            MediaFormat media = super.getMediaFormat(format, codecMimeType, codecMaxValues, codecOperatingRate,
                deviceNeedsNoPostProcessWorkaround, tunnelingAudioSessionId);
            if (Build.VERSION.SDK_INT >= 29) {
                media.removeKey(MediaFormat.KEY_MAX_WIDTH);
                media.removeKey(MediaFormat.KEY_MAX_HEIGHT);
                media.removeKey(MediaFormat.KEY_PRIORITY);
                media.removeKey(MediaFormat.KEY_OPERATING_RATE);
            }
            return media;
        }
    }
}
