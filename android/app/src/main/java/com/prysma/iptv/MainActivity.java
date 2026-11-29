package com.prysma.iptv;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    /** Tela onde o WebView caiu: a Activity nova reabre nela, não na home. */
    private static String restoreUrl = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugins locais registram antes do super.onCreate (o bridge é criado nele).
        registerPlugin(UpdaterPlugin.class);
        registerPlugin(PipPlugin.class);
        registerPlugin(NativeVideoPlugin.class);
        registerPlugin(DeviceCatalogPlugin.class);
        super.onCreate(savedInstanceState);
        setupFullscreen();
        // O WebView (scheme http://localhost) cacheava o index.html e servia
        // bundles ANTIGOS mesmo depois de instalar APK novo — o app "não
        // mudava". clearCache no boot resolve (1x por sessão); LOAD_DEFAULT
        // mantém as imagens em cache DURANTE a sessão (LOAD_NO_CACHE rebaixava
        // todo thumbnail a cada troca de tela — morte em chip fraco/TV).
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.getSettings().setCacheMode(WebSettings.LOAD_DEFAULT);
            webView.clearCache(true);
            // Vinheta de abertura com som: sem isto o WebView exige toque antes de tocar áudio.
            webView.getSettings().setMediaPlaybackRequiresUserGesture(false);
            if (restoreUrl != null) {
                webView.loadUrl(restoreUrl);
                restoreUrl = null;
            }
        }
        if (getBridge() != null) getBridge().addWebViewListener(new RendererGuard());
    }

    /**
     * Fire Stick com pouca memória: o sistema mata o processo do WebView depois de
     * horas de vídeo. Sem tratar, o app inteiro caía (ou reabria do zero, na home).
     * Agora a Activity é recriada e volta à mesma tela (ex.: o canal ao vivo).
     */
    private class RendererGuard extends WebViewListener {
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            String url = view.getUrl();
            if (url != null && url.startsWith("http://localhost")) restoreUrl = url;
            recreate();
            return true;
        }
    }

    /**
     * Android 15+ desenha o app por baixo das barras do sistema: relógio e bateria
     * ficavam em cima da tela. Esconde as barras (deslizar da borda mostra de
     * novo) e afasta o conteúdo do que não dá para esconder (notch, barra em
     * janela dividida). Sem efeito em TV, que não tem essas barras.
     */
    private void setupFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        View content = findViewById(android.R.id.content);
        content.setBackgroundColor(Color.BLACK);
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
            Insets safe = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return windowInsets;
        });
        hideSystemBars();
    }

    private void hideSystemBars() {
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        controller.hide(WindowInsetsCompat.Type.systemBars());
    }

    private PipPlugin pipPlugin() {
        if (getBridge() == null) return null;
        PluginHandle handle = getBridge().getPlugin("Pip");
        return handle != null ? (PipPlugin) handle.getInstance() : null;
    }

    /** Home com vídeo tocando (Android 8–11): entra em PiP. No 12+ o próprio sistema faz. */
    @Override
    public void onUserLeaveHint() {
        super.onUserLeaveHint();
        PipPlugin pip = pipPlugin();
        if (pip != null) pip.onUserLeaveHint();
    }

    @Override
    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode, Configuration newConfig) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        PipPlugin pip = pipPlugin();
        if (pip != null) pip.onModeChanged(isInPictureInPictureMode);
    }

    /** Teclado, diálogo e volta de outro app trazem as barras de volta. */
    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }
}
