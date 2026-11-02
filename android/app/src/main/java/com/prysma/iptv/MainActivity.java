package com.prysma.iptv;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugins locais registram antes do super.onCreate (o bridge é criado nele).
        registerPlugin(UpdaterPlugin.class);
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

    /** Teclado, diálogo e volta de outro app trazem as barras de volta. */
    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }
}
