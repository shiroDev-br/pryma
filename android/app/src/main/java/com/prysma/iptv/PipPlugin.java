package com.prysma.iptv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.PictureInPictureParams;
import android.app.UiModeManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Build;
import android.util.Rational;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Picture-in-picture no celular. O WebView do Android não tem PiP de {@code <video>}:
 * a janela flutuante é a própria Activity (o app inteiro, em miniatura). A tela de
 * vídeo esconde o HUD quando recebe {@code pipChange} e o vídeo ocupa a janela.
 *
 * TV (Fire Stick, Android TV) fica de fora: lá PiP não serve e alguns aparelhos
 * declaram o recurso sem suportar.
 */
// APIs do Android 8+: todo caminho passa por isSupported(), que exige SDK >= O.
@SuppressLint("NewApi")
@CapacitorPlugin(name = "Pip")
public class PipPlugin extends Plugin {

    /** A tela de vídeo está tocando: sair do app (Home) entra em PiP sozinho. */
    private boolean autoEnter = false;
    private Rational aspect = new Rational(16, 9);

    boolean isSupported() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false;
        Context context = getContext();
        UiModeManager uiMode = (UiModeManager) context.getSystemService(Context.UI_MODE_SERVICE);
        if (uiMode != null && uiMode.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION) return false;
        PackageManager pm = context.getPackageManager();
        if (pm.hasSystemFeature(PackageManager.FEATURE_LEANBACK)) return false;
        return pm.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
    }

    /** O Android só aceita proporção entre 1:2,39 e 2,39:1. */
    private static Rational clampAspect(int width, int height) {
        if (width <= 0 || height <= 0) return new Rational(16, 9);
        double ratio = (double) width / height;
        if (ratio > 2.39) return new Rational(239, 100);
        if (ratio < 1 / 2.39) return new Rational(100, 239);
        return new Rational(width, height);
    }

    private PictureInPictureParams params() {
        PictureInPictureParams.Builder builder = new PictureInPictureParams.Builder().setAspectRatio(aspect);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            builder.setAutoEnterEnabled(autoEnter);
            builder.setSeamlessResizeEnabled(true);
        }
        return builder.build();
    }

    private void applyParams() {
        if (!isSupported()) return;
        Activity activity = getActivity();
        if (activity == null) return;
        activity.runOnUiThread(() -> {
            try {
                activity.setPictureInPictureParams(params());
            } catch (IllegalStateException | IllegalArgumentException ignored) {
                // Activity sem PiP no manifest ou proporção recusada: só não entra sozinho.
            }
        });
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject result = new JSObject();
        result.put("supported", isSupported());
        Activity activity = getActivity();
        result.put("active", activity != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && activity.isInPictureInPictureMode());
        call.resolve(result);
    }

    /** { enabled, width, height } — liga/desliga a entrada automática ao sair do app. */
    @PluginMethod
    public void setAutoEnter(PluginCall call) {
        autoEnter = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        aspect = clampAspect(call.getInt("width", 16), call.getInt("height", 9));
        applyParams();
        call.resolve();
    }

    /** { width, height } — entra agora (botão do HUD). */
    @PluginMethod
    public void enter(PluginCall call) {
        if (!isSupported()) {
            call.reject("PiP indisponível neste aparelho");
            return;
        }
        aspect = clampAspect(call.getInt("width", 16), call.getInt("height", 9));
        Activity activity = getActivity();
        activity.runOnUiThread(() -> {
            try {
                boolean entered = activity.enterPictureInPictureMode(params());
                if (entered) call.resolve();
                else call.reject("O sistema recusou o PiP");
            } catch (IllegalStateException | IllegalArgumentException error) {
                call.reject(error.getMessage());
            }
        });
    }

    /** Android 8–11 não tem auto-enter: a Activity chama isto no onUserLeaveHint. */
    void onUserLeaveHint() {
        if (!autoEnter || Build.VERSION.SDK_INT >= Build.VERSION_CODES.S || !isSupported()) return;
        Activity activity = getActivity();
        if (activity == null) return;
        try {
            activity.enterPictureInPictureMode(params());
        } catch (IllegalStateException | IllegalArgumentException ignored) {
            // Sem PiP: o app só vai para o fundo.
        }
    }

    void onModeChanged(boolean active) {
        JSObject data = new JSObject();
        data.put("active", active);
        notifyListeners("pipChange", data);
    }
}
