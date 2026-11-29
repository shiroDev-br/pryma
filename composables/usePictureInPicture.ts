import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Ref } from 'vue';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

interface PipPlugin {
  status(): Promise<{ supported: boolean; active: boolean }>;
  setAutoEnter(options: { enabled: boolean; width: number; height: number }): Promise<void>;
  enter(options: { width: number; height: number }): Promise<void>;
  addListener(event: 'pipChange', handler: (data: { active: boolean }) => void): Promise<PluginListenerHandle>;
}

/** Plugin nativo (android/.../PipPlugin.java) — só existe no APK. */
const Pip = registerPlugin<PipPlugin>('Pip');

/** A janela flutuante está aberta (no APK é o app inteiro em miniatura). */
const pipActive = ref(false);

type WebkitVideo = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: string) => void;
  webkitPresentationMode?: string;
};

function isPhone(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
}

function webPipSupported(video: HTMLVideoElement | null): boolean {
  if (!video || !isPhone()) return false;
  if (typeof document !== 'undefined' && document.pictureInPictureEnabled) return true;
  return (video as WebkitVideo).webkitSupportsPresentationMode?.('picture-in-picture') === true;
}

/**
 * Picture-in-picture só no celular (na TV não serve).
 *  - APK: PiP nativo da Activity. A janela mostra o app inteiro, então a tela
 *    esconde o HUD com `active` e o vídeo ocupa a miniatura. Com `autoEnter`, o
 *    Home do celular com o vídeo tocando já entra em PiP.
 *  - Navegador/PWA (iPhone): PiP do próprio `<video>`.
 */
export function usePictureInPicture(options: {
  videoEl: Ref<HTMLVideoElement | null>;
  /** Tela de vídeo tocando agora: sair do app entra em PiP sozinho. */
  autoEnter: () => boolean;
}) {
  const native = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  const supported = ref(false);
  let listener: PluginListenerHandle | null = null;

  function size(): { width: number; height: number } {
    const video = options.videoEl.value;
    return { width: video?.videoWidth || 16, height: video?.videoHeight || 9 };
  }

  async function enter(): Promise<void> {
    const video = options.videoEl.value;
    if (native) {
      await Pip.enter(size()).catch(() => undefined);
      return;
    }
    if (!video) return;
    try {
      if (document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function') {
        if (document.pictureInPictureElement === video) await document.exitPictureInPicture();
        else await video.requestPictureInPicture();
        return;
      }
      const webkit = video as WebkitVideo;
      const inPip = webkit.webkitPresentationMode === 'picture-in-picture';
      webkit.webkitSetPresentationMode?.(inPip ? 'inline' : 'picture-in-picture');
    } catch {
      // Recusado (sem gesto, vídeo sem imagem): o botão só não faz nada.
    }
  }

  onMounted(async () => {
    if (!native) {
      watch(options.videoEl, (video) => (supported.value = webPipSupported(video)), { immediate: true });
      return;
    }
    try {
      const status = await Pip.status();
      supported.value = status.supported;
      pipActive.value = status.active;
      if (!status.supported) return;
      listener = await Pip.addListener('pipChange', ({ active }) => (pipActive.value = active));
    } catch {
      supported.value = false;
    }
  });

  if (native) {
    watch(
      () => supported.value && options.autoEnter(),
      (enabled) => void Pip.setAutoEnter({ enabled, ...size() }).catch(() => undefined),
    );
  }

  onBeforeUnmount(() => {
    if (native && supported.value) void Pip.setAutoEnter({ enabled: false, ...size() }).catch(() => undefined);
    void listener?.remove();
  });

  return { supported, active: pipActive, enter };
}
