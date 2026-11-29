import { onBeforeUnmount, onMounted, reactive, watch } from 'vue';
import type { Ref } from 'vue';
import type { PluginListenerHandle } from '@capacitor/core';
import {
  loadNativeDecoderState,
  markNativeDecoderBroken,
  NativeVideo,
  nativeVideoSupported,
  physicalRect,
  reportNativeDiagnostics,
} from '~/utils/nativeVideo';
import type { NativeError, NativeFit, NativeRect } from '~/utils/nativeVideo';

/** Confere a posição do quadro mesmo sem evento (layout que mudou por outro motivo). */
const RECT_POLL_MS = 400;

export interface NativeVideoState {
  /** Tempo do vídeo (s). Ao vivo só serve para saber que está andando. */
  currentTime: number;
  playing: boolean;
  buffering: boolean;
  paused: boolean;
  width: number;
  height: number;
  /** Quadros desenhados (-1 = o aparelho não informa). */
  frames: number;
  /** Já apareceu imagem nesta abertura. */
  firstFrame: boolean;
  /** Do `open` no Android até pronto para tocar e até a 1ª imagem (ms, diagnóstico). */
  readyMs: number;
  frameMs: number;
  /** O .ts começou sem esperar o quadro-chave (TV). */
  fastStart: boolean;
  /** Ponte JS→Android no open e Android→JS no 1º quadro (ms, diagnóstico; -1 = sem dado). */
  bridgeIn: number;
  bridgeOut: number;
  /** Parte do `bridgeIn` esperando a thread principal do Android. */
  bridgeQueue: number;
  /** Abertura do decodificador (ms; 0 = reaproveitou o do canal anterior; -1 = sem dado). */
  decoderInitMs: number;
}

/** Erro que diz que o aparelho não decodifica no ExoPlayer (o Java já tentou o modo simples). */
export const DECODER_INIT_FAILED = 'ERROR_CODE_DECODER_INIT_FAILED';
let decoderStateLoaded = false;

/** Quem abriu o vídeo nativo por último: o buraco no fundo e os eventos são dele. */
let owner = 0;
let owners = 0;

/** Buraco no fundo do app onde o vídeo nativo (atrás do WebView) aparece. */
function setHole(box: DOMRect | null): void {
  const root = document.documentElement;
  if (!box) {
    root.classList.remove('native-video');
    return;
  }
  root.style.setProperty('--nv-x', `${box.left}px`);
  root.style.setProperty('--nv-y', `${box.top}px`);
  root.style.setProperty('--nv-r', `${box.right}px`);
  root.style.setProperty('--nv-b', `${box.bottom}px`);
  root.classList.add('native-video');
}

/**
 * Um vídeo no player nativo do APK (ExoPlayer, `NativeVideoPlugin`), desenhado atrás
 * da página, no lugar de `surface`. A página por cima precisa ser transparente ali
 * (classe `native-video` no `<html>`; o fundo do app ganha o buraco em `main.css`).
 *
 * O estado espelha o que o failover lê de um `<video>`: tempo andando, pausa e
 * imagem (largura e quadros).
 */
export function useNativeVideo(options: {
  surface: Ref<HTMLElement | null>;
  fit: () => NativeFit;
  onError: (error: NativeError) => void;
  onFirstFrame?: () => void;
}) {
  const me = ++owners;
  const build = String(useRuntimeConfig().public.buildId || 'dev');
  const router = useRouter();
  if (!decoderStateLoaded) {
    decoderStateLoaded = true;
    loadNativeDecoderState(build);
    reportNativeDiagnostics(String(useRuntimeConfig().public.apiBaseUrl || '').replace(/\/+$/, ''));
  }
  const state = reactive<NativeVideoState>({
    currentTime: 0,
    playing: false,
    buffering: false,
    paused: false,
    width: 0,
    height: 0,
    frames: -1,
    firstFrame: false,
    readyMs: -1,
    frameMs: -1,
    fastStart: false,
    bridgeIn: -1,
    bridgeOut: -1,
    bridgeQueue: -1,
    decoderInitMs: -1,
  });
  /** Relógio de parede quando o JS pediu o open (compara com o do Android). */
  let openCalledWall = 0;

  let openId = '';
  let seq = 0;
  let lastRect = '';
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let observer: ResizeObserver | null = null;
  const handles: Promise<PluginListenerHandle>[] = [];

  function reset(): void {
    state.currentTime = 0;
    state.playing = false;
    state.buffering = false;
    state.paused = false;
    state.width = 0;
    state.height = 0;
    state.frames = -1;
    state.firstFrame = false;
    state.readyMs = -1;
    state.frameMs = -1;
    state.fastStart = false;
    state.bridgeIn = -1;
    state.bridgeOut = -1;
    state.bridgeQueue = -1;
    state.decoderInitMs = -1;
  }

  function currentRect(): NativeRect | null {
    const element = options.surface.value;
    if (!element) return null;
    return physicalRect(element);
  }

  /** Manda a posição ao Android só quando mudou. */
  function syncRect(): void {
    if (!openId || owner !== me) return;
    const element = options.surface.value;
    if (!element) return;
    const rect = physicalRect(element);
    const key = `${rect.x},${rect.y},${rect.w},${rect.h}`;
    if (key === lastRect) return;
    lastRect = key;
    setHole(element.getBoundingClientRect());
    void NativeVideo.setRect(rect).catch(() => undefined);
  }

  function follow(): void {
    unfollow();
    pollTimer = setInterval(syncRect, RECT_POLL_MS);
    window.addEventListener('resize', syncRect, { passive: true });
    window.addEventListener('scroll', syncRect, { passive: true, capture: true });
    if (typeof ResizeObserver !== 'undefined' && options.surface.value) {
      observer = new ResizeObserver(syncRect);
      observer.observe(options.surface.value);
    }
  }

  function unfollow(): void {
    clearInterval(pollTimer);
    window.removeEventListener('resize', syncRect);
    window.removeEventListener('scroll', syncRect, { capture: true });
    observer?.disconnect();
    observer = null;
  }

  async function open(url: string, muted: boolean): Promise<void> {
    const rect = currentRect();
    if (!rect) throw new Error('sem lugar para o vídeo');
    owner = me;
    seq += 1;
    openId = `${me}-${seq}`;
    reset();
    lastRect = `${rect.x},${rect.y},${rect.w},${rect.h}`;
    setHole(options.surface.value!.getBoundingClientRect());
    follow();
    openCalledWall = Date.now();
    await NativeVideo.open({ id: openId, url, muted, fit: options.fit(), ...rect });
  }

  /**
   * Fecha a conexão com o provedor e tira o vídeo da tela. Indo para o player (`/medias/`),
   * o Android segura o canal uns segundos: se o player pedir o mesmo link, a tela cheia
   * aparece na hora, sem reconectar. Em qualquer outra saída fecha já (uma conexão por conta).
   */
  function stop(): void {
    const wasOpen = openId !== '';
    const closing = openId;
    openId = '';
    reset();
    unfollow();
    if (owner !== me) return;
    setHole(null);
    const linger = router.currentRoute.value.path.startsWith('/medias/');
    // Com o id: se um pré-carregamento já tomou o player, o Android não o derruba.
    if (wasOpen) void NativeVideo.stop({ linger, id: closing }).catch(() => undefined);
  }

  function setMuted(muted: boolean): void {
    if (openId) void NativeVideo.setMuted({ muted }).catch(() => undefined);
  }

  function setPaused(paused: boolean): void {
    if (!openId) return;
    state.paused = paused;
    void NativeVideo.setPaused({ paused }).catch(() => undefined);
  }

  watch(options.fit, (fit) => {
    if (openId) void NativeVideo.setFit({ fit }).catch(() => undefined);
  });

  onMounted(() => {
    // Navegador/PWA não tem o plugin: o addListener rejeitava (erro na página, sem efeito).
    if (!nativeVideoSupported()) return;
    handles.push(
      NativeVideo.addListener('state', (data) => {
        if (data.id !== openId) return;
        state.currentTime = data.t;
        state.playing = data.playing;
        state.buffering = data.buffering;
        state.paused = data.paused;
        state.width = data.w;
        state.height = data.h;
        state.frames = data.frames;
      }),
      NativeVideo.addListener('firstFrame', (data) => {
        if (data.id !== openId || state.firstFrame) return;
        state.readyMs = data.readyMs;
        state.frameMs = data.frameMs;
        state.fastStart = data.fast === true;
        state.decoderInitMs = data.decoderInitMs ?? -1;
        if (data.openWall && data.frameWall && data.openWall > 0) {
          state.bridgeIn = data.openWall - openCalledWall;
          state.bridgeQueue = data.receivedWall ? data.openWall - data.receivedWall : -1;
          state.bridgeOut = Date.now() - data.frameWall;
        }
        state.firstFrame = true;
        options.onFirstFrame?.();
      }),
      NativeVideo.addListener('error', (data) => {
        if (data.id !== openId) return;
        // Antes do failover religar: a próxima tentativa já vai para o WebView.
        if (data.code === DECODER_INIT_FAILED) markNativeDecoderBroken(build);
        options.onError(data);
      }),
    );
  });

  onBeforeUnmount(() => {
    stop();
    for (const handle of handles) void handle.then((h) => h.remove()).catch(() => undefined);
  });

  /** Imagem de verdade: o Android desenhou um quadro (o tamanho chega no estado seguinte). */
  function hasPicture(): boolean {
    return state.firstFrame;
  }

  /** O que o failover lê de um `<video>`. */
  function probe(): { currentTime: number; paused: boolean; readyState: number } {
    return {
      currentTime: state.currentTime,
      paused: state.paused,
      readyState: state.firstFrame ? 4 : 0,
    };
  }

  return { state, open, stop, setMuted, setPaused, hasPicture, probe, isOpen: () => openId !== '' };
}
