import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { ref } from 'vue';
import { STORAGE_KEYS } from '~/constants';

export type NativeFit = 'contain' | 'cover' | 'fill';

export interface NativeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface NativeState {
  id: string;
  t: number;
  playing: boolean;
  buffering: boolean;
  paused: boolean;
  w: number;
  h: number;
  frames: number;
}

export interface NativeError {
  id: string;
  code: string;
  message: string;
}

interface NativeVideoPlugin {
  open(options: { id: string; url: string; muted: boolean; fit: NativeFit } & NativeRect): Promise<void>;
  setRect(options: NativeRect): Promise<void>;
  setFit(options: { fit: NativeFit }): Promise<void>;
  setMuted(options: { muted: boolean }): Promise<void>;
  setPaused(options: { paused: boolean }): Promise<void>;
  /** `linger`: o canal segue tocando mudo por 3 s; abrir o mesmo link nesse tempo não reconecta. */
  stop(options?: { linger?: boolean; id?: string }): Promise<void>;
  warm(options: { url: string }): Promise<void>;
  addListener(event: 'state', handler: (data: NativeState) => void): Promise<PluginListenerHandle>;
  addListener(
    event: 'firstFrame',
    handler: (data: {
      id: string;
      readyMs: number;
      frameMs: number;
      fast?: boolean;
      /** Relógio de parede no Android: quando o open chegou e quando o 1º quadro saiu. */
      openWall?: number;
      /** Quando o pedido chegou ao Android (antes da fila da thread principal). */
      receivedWall?: number;
      /** Abertura do decodificador (ms; 0 = reaproveitou o do canal anterior). */
      decoderInitMs?: number;
      frameWall?: number;
    }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(event: 'error', handler: (data: NativeError) => void): Promise<PluginListenerHandle>;
  /** Conferência da imagem 2,5 s depois do 1º quadro (o vídeo saiu preto ou a página cobre?). */
  addListener(event: 'diag', handler: (data: { text: string }) => void): Promise<PluginListenerHandle>;
}

/** Plugin nativo (android/.../NativeVideoPlugin.java, ExoPlayer) — só existe no APK. */
export const NativeVideo = registerPlugin<NativeVideoPlugin>('NativeVideo');

function readEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.nativeLivePlayer) !== '0';
  } catch {
    return true;
  }
}

/** Chave em "Sobre": a pessoa volta ao player do WebView sem precisar de outro APK. */
export const nativeLiveEnabled = ref(typeof window !== 'undefined' ? readEnabled() : true);

export function setNativeLiveEnabled(enabled: boolean): void {
  nativeLiveEnabled.value = enabled;
  try {
    localStorage.setItem(STORAGE_KEYS.nativeLivePlayer, enabled ? '1' : '0');
  } catch {
    // Sem storage: vale até fechar o app.
  }
}

/**
 * O decodificador do aparelho recusou o ExoPlayer até no modo simples (`[simples]` no erro):
 * essa versão do APK não tenta mais o nativo ali, e cada canal vai direto ao WebView em vez
 * de perder 3–5 s tentando. APK novo tenta de novo (a chave guarda o build).
 */
let decoderBroken = false;
const BROKEN_KEY = `${STORAGE_KEYS.nativeLivePlayer}.broken`;

function readBroken(build: string): boolean {
  try {
    return localStorage.getItem(BROKEN_KEY) === build;
  } catch {
    return false;
  }
}

export function markNativeDecoderBroken(build: string): void {
  decoderBroken = true;
  try {
    localStorage.setItem(BROKEN_KEY, build);
  } catch {
    // Vale até fechar o app.
  }
}

/**
 * Manda ao log da API o que o Android viu na tela (`docker logs api-pryma-api | grep nvdiag=`):
 * brilho do vídeo, a cor da página no meio do quadro e a ordem das camadas. Uma vez por app aberto.
 */
export function reportNativeDiagnostics(apiBase: string): void {
  if (!nativeVideoSupported()) return;
  void NativeVideo.addListener('diag', ({ text }) => {
    try {
      const params = new URLSearchParams({ nvdiag: text.slice(0, 400), ua: navigator.userAgent.slice(0, 120) });
      void fetch(`${apiBase}/api/v1/health?${params}`, { mode: 'no-cors', keepalive: true }).catch(() => undefined);
    } catch {
      // Diagnóstico é descartável.
    }
  }).catch(() => undefined);
}

/** Chamado uma vez na abertura do app, com o build atual. */
export function loadNativeDecoderState(build: string): void {
  decoderBroken = readBroken(build);
}

/** O APK tem o player nativo (APK antigo não tem o plugin). */
export function nativeVideoSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === 'android' &&
    Capacitor.isPluginAvailable('NativeVideo')
  );
}

/** TV ao vivo deve tocar no player nativo agora. */
export function useNativeLive(): boolean {
  return nativeVideoSupported() && nativeLiveEnabled.value && !decoderBroken;
}

/** Canal em foco: o Android já resolve o DNS do servidor do vídeo. */
export function warmNativeVideo(url: string): void {
  if (useNativeLive()) void NativeVideo.warm({ url }).catch(() => undefined);
}

/** Retângulo do elemento em pixels físicos do WebView (o que o Android usa). */
export function physicalRect(element: HTMLElement): NativeRect {
  const box = element.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  return {
    x: Math.round(box.left * ratio),
    y: Math.round(box.top * ratio),
    w: Math.round(box.width * ratio),
    h: Math.round(box.height * ratio),
  };
}
