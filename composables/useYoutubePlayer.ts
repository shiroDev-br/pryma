/* eslint-disable @typescript-eslint/no-explicit-any */
// A IFrame API do YouTube não tem tipos oficiais — usamos `any` controlado.
import { ref, type Ref } from 'vue';
import { STORAGE_KEYS } from '~/constants';

/**
 * Qualidade do vídeo. `setPlaybackQuality` e o parâmetro `vq` não fazem efeito (medido em
 * 2026-11): o YouTube escolhe pelo tamanho do player. Então o iframe recebe o tamanho da
 * qualidade pedida e o CSS o escala para preencher a tela; a escala não custa nada.
 */
export type YoutubeQuality = 'auto' | '1080' | '720' | '480';
export const YOUTUBE_QUALITIES: YoutubeQuality[] = ['auto', '1080', '720', '480'];
const QUALITY_SIZES: Record<Exclude<YoutubeQuality, 'auto'>, [number, number]> = {
  '1080': [1920, 1080],
  '720': [1280, 720],
  // 640, não 854: o YouTube arredonda para cima, e 854 já dá 720p (medido).
  '480': [640, 360],
};

/** Onde continuar ao recriar o player. */
interface YoutubeResume {
  seconds: number;
  index: number;
  videoId: string;
}

export interface YoutubePlayerOptions {
  /** Player com o botão de qualidade: aplica a escolha salva. Os outros ficam no automático. */
  qualityControl?: boolean;
  /** Disparado quando o vídeo atual termina (ENDED). */
  onEnded?: () => void;
  /** Disparado quando o player está pronto pra tocar. */
  onReady?: () => void;
  /** Disparado quando o player muda de estado (1=playing, 2=paused, 0=ended). */
  onStateChange?: (state: number) => void;
  /** Disparado quando o vídeo dá erro (id inválido, embed bloqueado etc). */
  onError?: (code: number) => void;
  /** Disparado quando a API do YouTube falha ao carregar. */
  onApiError?: (error: Error) => void;
}

export type YoutubeSource = string | { playlistId: string } | { videoIds: string[] };

export interface YoutubePlayerHandle {
  /** Monta o player dentro do elemento alvo (client-only, uma vez).
   *  `source` = id de vídeo, `{ playlistId }` (playlist inteira do YouTube) ou
   *  `{ videoIds }` (fila própria — o primeiro toca, os outros seguem). */
  mount(target: HTMLElement, source: YoutubeSource): Promise<void>;
  /** Troca o vídeo atual (autoplay). */
  load(videoId: string): void;
  pause(): void;
  play(): void;
  /** Playlist: próximo / anterior / pula para um índice. */
  next(): void;
  previous(): void;
  playAt(index: number): void;
  /** Toca um vídeo da playlist pelo id; fora dela, carrega só ele. */
  playVideoId(videoId: string): void;
  /** Id do vídeo atual (vazio até o player carregar o vídeo). */
  currentVideoId(): string;
  /** Posição e duração em segundos (0 até o vídeo carregar). */
  currentTime(): number;
  duration(): number;
  seekTo(seconds: number): void;
  /** Legendas ligadas (preferência salva, vale para os próximos vídeos). */
  captionsOn: Ref<boolean>;
  /** Vídeo atual tem legenda? null = ainda não se sabe. */
  captionsAvailable: Ref<boolean | null>;
  toggleCaptions(): void;
  /** Escolha da pessoa (`auto` = o YouTube decide). */
  quality: Ref<YoutubeQuality>;
  /** O que o YouTube está entregando agora (`hd720`…). */
  actualQuality: Ref<string>;
  cycleQuality(): void;
  /** Título do vídeo atual (vazio até o player carregar o vídeo). */
  currentTitle(): string;
  /** Playlist: posição atual (0-based) e total de vídeos (0 se não for playlist). */
  playlistPosition(): { index: number; total: number };
  /** Destrói o player e limpa o script da API. */
  destroy(): void;
  /** Indica se a API do YouTube carregou com sucesso. */
  isApiReady: () => boolean;
}

let apiPromise: Promise<any> | null = null;
let apiLoadError: Error | null = null;

/** WebView de TV às vezes nunca dispara onload/onerror nem onReady — sem
 *  limite, a tela da MTV fica carregando pra sempre, sem erro nem retry. */
const API_TIMEOUT_MS = 15000;
const READY_TIMEOUT_MS = 20000;

function ensureApi(): Promise<any> {
  if (import.meta.server) {
    return Promise.reject(new Error('YouTube IFrame API indisponível no servidor.'));
  }
  const w = window as any;
  if (w.YT?.Player) return Promise.resolve(w.YT);

  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      const previous = w.onYouTubeIframeAPIReady;
      w.onYouTubeIframeAPIReady = () => {
        clearTimeout(timer);
        apiLoadError = null;
        if (typeof previous === 'function') previous();
        resolve(w.YT);
      };
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      const fail = (message: string): void => {
        clearTimeout(timer);
        apiPromise = null;
        script.remove(); // o retry injeta um script novo
        apiLoadError = new Error(message);
        reject(apiLoadError);
      };
      const timer = setTimeout(() => fail('A IFrame API do YouTube não respondeu.'), API_TIMEOUT_MS);
      script.onerror = () => fail('Falha ao carregar a IFrame API do YouTube.');
      document.head.appendChild(script);
    });
  }
  return apiPromise.catch((err) => {
    apiLoadError = err;
    throw err;
  });
}

/**
 * Player YouTube via IFrame API — lazy load, singleton promise.
 * Necessário p/ ENDED→próximo, loadVideoById e shuffle (não dá p/ iframe simples).
 */
export function useYoutubePlayer(options: YoutubePlayerOptions): YoutubePlayerHandle {
  let player: any = null;
  let destroyed = false;
  const captionsOn = ref(false);
  const captionsAvailable = ref<boolean | null>(null);

  /** A lista de legendas só existe com o módulo carregado e o vídeo aberto, e o
   *  YouTube esquece a escolha a cada vídeo: reaplica no play e no onApiChange. */
  function applyCaptions(): void {
    if (!player?.loadModule) return;
    if (!captionsOn.value) {
      player.setOption?.('captions', 'track', {});
      player.unloadModule?.('captions');
      return;
    }
    player.loadModule('captions');
    const tracks: { languageCode?: string }[] = player.getOption?.('captions', 'tracklist') ?? [];
    captionsAvailable.value = tracks.length > 0;
    const track = tracks.find((item) => /^pt/i.test(item.languageCode ?? '')) ?? tracks[0];
    if (track?.languageCode) player.setOption('captions', 'track', { languageCode: track.languageCode });
  }

  const quality = ref<YoutubeQuality>('auto');
  const actualQuality = ref('');
  let qualityObserver: ResizeObserver | null = null;
  let lastSource: YoutubeSource | null = null;
  /** Montagem atual. Troca rápida de qualidade sobrepõe montagens: a anterior, que não
   *  abriu a tempo, caía no `catch` e destruía o player da nova (o vídeo não carregava). */
  let mountSeq = 0;
  /**
   * Ponto a retomar no player recriado (troca de qualidade). O `start`/`index` do embed
   * é ignorado no Fire Stick e em WebView de TV — o vídeo voltava do 0. Conferido no
   * 1º PLAYING: fora do ponto, pula para ele (no item certo da playlist).
   */
  let pendingResume: (YoutubeResume & { checkIndex: boolean; seeks: number; needsStart: boolean }) | null = null;

  /** Último vídeo que tocou de fato. `getVideoData` falha em algumas TVs na hora da troca. */
  let playingVideoId = '';

  /** Só some quando o vídeo toca no ponto: até lá, outra troca usa este ponto (não o 0). */
  function applyPendingResume(): void {
    const target = pendingResume;
    if (!target || !player) return;
    // Playlist: pelo id do vídeo, não pelo índice. Episódio escolhido na lista lateral
    // pode tocar fora da fila do YouTube (índice -1/0) e a troca voltava ao 1º vídeo.
    const now = currentVideoId();
    if (target.checkIndex && target.videoId && now && now !== target.videoId) {
      target.checkIndex = false;
      const list = player.getPlaylist?.();
      const index = Array.isArray(list) ? list.indexOf(target.videoId) : -1;
      if (index >= 0) player.playVideoAt?.(index);
      else player.loadVideoById?.({ videoId: target.videoId, startSeconds: Math.floor(target.seconds) });
      return; // volta aqui no PLAYING do vídeo certo
    }
    if (target.checkIndex && !target.videoId && target.index >= 0 && numberOr0(player.getPlaylistIndex?.()) !== target.index) {
      player.playVideoAt?.(target.index); // volta aqui no PLAYING do item certo
      target.checkIndex = false;
      return;
    }
    const off = Math.abs(numberOr0(player.getCurrentTime?.()) - target.seconds) > 2;
    if (target.seconds <= 2 || !off || target.seeks >= 2) {
      pendingResume = null;
      return;
    }
    target.seeks += 1;
    player.seekTo?.(target.seconds, true); // volta aqui no PLAYING depois do pulo
  }
  /**
   * Playlist recriada (troca de qualidade) com o vídeo conhecido: abre parada e vai direto
   * a ele. Com `autoplay` + `index` o embed tocava o vídeo anterior antes (índice deslocado)
   * e só então o app corrigia. Chamado no onReady e no CUED (a lista pode chegar depois).
   */
  let startTimer: ReturnType<typeof setTimeout> | undefined;

  function startPendingVideo(final: boolean): void {
    const target = pendingResume;
    if (!target?.needsStart || !player) return;
    const list = player.getPlaylist?.();
    const index = Array.isArray(list) ? list.indexOf(target.videoId) : -1;
    if (index < 0 && !final) return; // espera a lista (CUED) ou o tempo-limite
    target.needsStart = false;
    clearTimeout(startTimer);
    if (index >= 0) {
      player.playVideoAt?.(index); // o pulo para o ponto vem no PLAYING
    } else {
      target.checkIndex = false;
      player.loadVideoById?.({ videoId: target.videoId, startSeconds: Math.floor(target.seconds) });
    }
  }

  let frame: HTMLElement | null = null;

  /** O YouTube conta pixels físicos: em tela de densidade 2, metade do tamanho já pede o mesmo. */
  function requestedSize(): [number, number] | null {
    if (!options.qualityControl || quality.value === 'auto') return null;
    const [width, height] = QUALITY_SIZES[quality.value];
    const density = window.devicePixelRatio || 1;
    return [width / density, height / density];
  }

  /** Tamanho do iframe conforme a qualidade, escalado para caber em `frame`. */
  function applyQuality(): void {
    if (!options.qualityControl) return;
    const iframe: HTMLIFrameElement | undefined = player?.getIframe?.();
    if (!iframe || !frame) return;
    if (quality.value === 'auto') {
      iframe.style.cssText = '';
      return;
    }
    const [cssWidth, cssHeight] = requestedSize()!;
    const scale = Math.min(frame.clientWidth / cssWidth, frame.clientHeight / cssHeight);
    const left = (frame.clientWidth - cssWidth * scale) / 2;
    const top = (frame.clientHeight - cssHeight * scale) / 2;
    // !important: o CSS da tela força o iframe a 100% do quadro.
    iframe.style.cssText =
      `position:absolute!important;left:${left}px!important;top:${top}px!important;` +
      `width:${cssWidth}px!important;height:${cssHeight}px!important;max-width:none!important;` +
      `transform:scale(${scale});transform-origin:0 0;`;
  }

  /**
   * O YouTube só decide a qualidade ao abrir o player: mudar o tamanho com o vídeo tocando
   * não muda nada, e recarregar no mesmo player sobe mas não desce (medido em 2026-11).
   * Então recria o player no tamanho novo, no mesmo ponto e no mesmo episódio.
   */
  function cycleQuality(): void {
    const next = YOUTUBE_QUALITIES[(YOUTUBE_QUALITIES.indexOf(quality.value) + 1) % YOUTUBE_QUALITIES.length]!;
    quality.value = next;
    try {
      localStorage.setItem(STORAGE_KEYS.youtubeQuality, next);
    } catch {
      /* sem storage: vale só nesta sessão */
    }
    if (!frame || !lastSource) {
      applyQuality();
      return;
    }
    // Trocas seguidas: o player recriado ainda não chegou ao ponto (está no 0 ou nem
    // abriu) — vale o ponto que ele ia retomar, não o tempo dele.
    const resume: YoutubeResume = pendingResume
      ? { seconds: pendingResume.seconds, index: pendingResume.index, videoId: pendingResume.videoId }
      : {
          seconds: numberOr0(player?.getCurrentTime?.()),
          index: numberOr0(player?.getPlaylistIndex?.()),
          videoId: currentVideoId() || playingVideoId,
        };
    void mount(frame, lastSource, resume).catch(() => undefined);
  }

  function toggleCaptions(): void {
    captionsOn.value = !captionsOn.value;
    captionsAvailable.value = null;
    try {
      localStorage.setItem(STORAGE_KEYS.youtubeCaptions, captionsOn.value ? '1' : '0');
    } catch {
      /* sem storage: vale só nesta sessão */
    }
    applyCaptions();
  }

  async function mount(target: HTMLElement, source: YoutubeSource, resume?: YoutubeResume): Promise<void> {
    const seq = ++mountSeq;
    clearTimeout(startTimer);
    if (!resume) playingVideoId = '';
    lastSource = source;
    actualQuality.value = '';
    pendingResume = resume
      ? {
          ...resume,
          checkIndex: typeof source === 'object' && 'playlistId' in source,
          seeks: 0,
          needsStart: typeof source === 'object' && 'playlistId' in source && !!resume.videoId,
        }
      : null;
    // Playlist: a chave `videoId` não pode existir (nem undefined) — o YouTube
    // a lê e recusa com "Invalid video id" em vez de carregar a lista.
    let videoVars: Record<string, string> = {};
    let playlistVars: Record<string, string> = {};
    let resumeVars: Record<string, number> = {};
    if (typeof source === 'string') {
      videoVars = { videoId: source };
      if (resume?.seconds) resumeVars = { start: Math.floor(resume.seconds) };
    } else if ('playlistId' in source) {
      playlistVars = { listType: 'playlist', list: source.playlistId };
      // Índice -1: o vídeo tocava fora da fila (escolhido na lista) — vai pelo id no PLAYING.
      // Com o vídeo conhecido, `startPendingVideo` escolhe o item (o `index` do embed saía deslocado).
      if (resume && !resume.videoId) resumeVars = { ...(resume.index >= 0 ? { index: resume.index } : {}), start: Math.floor(resume.seconds) };
    } else {
      // Com `playlist`, o YouTube começa pelo 1º item dela e ignora o `videoId`
      // — então a fila inteira vai ali, com o vídeo escolhido na frente.
      // (A URL do embed tem limite: corta em 150.)
      // Ao retomar, a fila gira para o vídeo atual ser o primeiro, sem perder os outros.
      const position = resume?.videoId ? source.videoIds.indexOf(resume.videoId) : -1;
      const ordered = position > 0 ? [...source.videoIds.slice(position), ...source.videoIds.slice(0, position)] : source.videoIds;
      if (resume?.seconds) resumeVars = { start: Math.floor(resume.seconds) };
      const ids = ordered.slice(0, 150);
      videoVars = { videoId: ids[0] };
      if (ids.length > 1) playlistVars = { playlist: ids.join(',') };
    }
    try {
      captionsOn.value = localStorage.getItem(STORAGE_KEYS.youtubeCaptions) === '1';
      const savedQuality = localStorage.getItem(STORAGE_KEYS.youtubeQuality) as YoutubeQuality | null;
      if (options.qualityControl && savedQuality && YOUTUBE_QUALITIES.includes(savedQuality)) quality.value = savedQuality;
    } catch {
      /* sem storage: começa desligada */
    }
    try {
      const YT = await ensureApi();
      if (destroyed || seq !== mountSeq) return;

      // Retry: derruba o player anterior. O YT.Player substitui o nó alvo pelo
      // iframe — por isso monta num filho novo, e `target` continua no DOM.
      player?.destroy();
      player = null;
      target.innerHTML = '';
      const host = document.createElement('div');
      target.appendChild(host);
      frame = target;
      // Só se ainda não for referência: `absolute` do CSS da tela não pode virar `relative`,
      // ou o quadro da MTV perde a altura e o vídeo toca invisível.
      if (getComputedStyle(target).position === 'static') target.style.position = 'relative';
      qualityObserver?.disconnect();
      if (options.qualityControl && typeof ResizeObserver !== 'undefined') {
        qualityObserver = new ResizeObserver(applyQuality);
        qualityObserver.observe(target);
      }

      await new Promise<void>((resolve, reject) => {
        const readyTimer = setTimeout(
          () => reject(new Error('O player do YouTube não iniciou.')),
          READY_TIMEOUT_MS,
        );
        // O tamanho precisa estar certo já na criação: é aí que o YouTube escolhe a qualidade.
        const size = requestedSize();
        player = new YT.Player(host, {
          ...videoVars,
          ...(size ? { width: size[0], height: size[1] } : {}),
          playerVars: {
            autoplay: pendingResume?.needsStart ? 0 : 1,
            rel: 0,
            playsinline: 1,
            modestbranding: 1,
            hl: 'pt',
            cc_lang_pref: 'pt',
            cc_load_policy: captionsOn.value ? 1 : 0,
            ...playlistVars,
            ...resumeVars,
            // Identifica o embed (WebView do APK) — sem origem o YouTube pode recusar.
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              clearTimeout(readyTimer);
              if (pendingResume?.needsStart) {
                startPendingVideo(false);
                clearTimeout(startTimer);
                if (pendingResume?.needsStart) startTimer = setTimeout(() => startPendingVideo(true), 2500);
              }
              applyQuality();
              options.onReady?.();
              resolve();
            },
            onStateChange: (event: any) => {
              if (event.data === YT.PlayerState.PLAYING) {
                applyPendingResume();
                if (!pendingResume) playingVideoId = currentVideoId() || playingVideoId;
                applyCaptions();
                // Player novo nem sempre avisa a qualidade inicial: pergunta direto.
                actualQuality.value = String(player?.getPlaybackQuality?.() ?? actualQuality.value);
              }
              else if (event.data === YT.PlayerState.UNSTARTED) captionsAvailable.value = null;
              else if (event.data === YT.PlayerState.CUED) startPendingVideo(false);
              options.onStateChange?.(event.data as number);
              if (event.data === YT.PlayerState.ENDED) options.onEnded?.();
            },
            onApiChange: () => applyCaptions(),
            onPlaybackQualityChange: (event: any) => {
              actualQuality.value = String(event.data ?? '');
            },
            onError: (event: any) => options.onError?.(event.data as number),
          },
        });
        applyQuality();
      });
    } catch (err) {
      if (seq !== mountSeq) return; // já substituída: o player atual é de outra montagem
      player?.destroy();
      player = null;
      if (!destroyed) {
        options.onApiError?.(err as Error);
      }
      throw err;
    }
  }

  function load(videoId: string): void {
    player?.loadVideoById(videoId);
  }

  function pause(): void {
    player?.pauseVideo();
  }

  function play(): void {
    player?.playVideo();
  }

  function next(): void {
    player?.nextVideo?.();
  }

  function previous(): void {
    player?.previousVideo?.();
  }

  function playAt(index: number): void {
    player?.playVideoAt?.(index);
  }

  function playVideoId(videoId: string): void {
    const list = player?.getPlaylist?.();
    const index = Array.isArray(list) ? list.indexOf(videoId) : -1;
    if (index >= 0) player.playVideoAt(index);
    else player?.loadVideoById?.(videoId);
  }

  function currentVideoId(): string {
    const id = player?.getVideoData?.()?.video_id;
    return typeof id === 'string' ? id : '';
  }

  function numberOr0(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : 0;
  }

  function currentTime(): number {
    return numberOr0(player?.getCurrentTime?.());
  }

  function duration(): number {
    return numberOr0(player?.getDuration?.());
  }

  function seekTo(seconds: number): void {
    player?.seekTo?.(seconds, true);
  }

  function currentTitle(): string {
    const data = player?.getVideoData?.();
    return typeof data?.title === 'string' ? data.title : '';
  }

  function playlistPosition(): { index: number; total: number } {
    const list = player?.getPlaylist?.();
    const index = player?.getPlaylistIndex?.();
    return {
      index: typeof index === 'number' && index >= 0 ? index : 0,
      total: Array.isArray(list) ? list.length : 0,
    };
  }

  function destroy(): void {
    qualityObserver?.disconnect();
    qualityObserver = null;
    destroyed = true;
    clearTimeout(startTimer);
    player?.destroy();
    player = null;
  }

  function isApiReady(): boolean {
    return apiLoadError === null && (window as any).YT?.Player != null;
  }

  return {
    mount,
    load,
    pause,
    play,
    next,
    previous,
    playAt,
    playVideoId,
    currentVideoId,
    currentTime,
    duration,
    seekTo,
    captionsOn,
    captionsAvailable,
    toggleCaptions,
    quality,
    actualQuality,
    cycleQuality,
    currentTitle,
    playlistPosition,
    destroy,
    isApiReady,
  };
}
