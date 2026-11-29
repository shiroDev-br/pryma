import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Ref } from 'vue';
// Só tipos — hls.js/mpegts.js entram por import dinâmico (mesmo chunk do player).
import type Hls from 'hls.js';
import type mpegts from 'mpegts.js';
import { canPlayNativeHls, loadHls, loadMpegts, prefersNativeHls, streamKindOf } from '~/utils/stream';
import type { HlsCtor } from '~/utils/stream';
import { hasPicture, releaseVideo, videoPicture } from '~/utils/video';
import { usePlayback } from '~/composables/usePlayback';
import { useLiveFailover } from '~/composables/useLiveFailover';
import type { LiveSource } from '~/composables/useLiveFailover';
import { DECODER_INIT_FAILED, useNativeVideo } from '~/composables/useNativeVideo';
import { useNativeLive } from '~/utils/nativeVideo';
import type { NativeFit } from '~/utils/nativeVideo';
import type { MediaSummary } from '~/types';

/** Espera curta antes de abrir o stream. O canal só muda com OK (a seta não
 *  troca a prévia); a espera absorve trocas rápidas de versão (FHD/HD…) e dá
 *  tempo do fundo animado soltar o decodificador (Fire Stick/TV box têm um só). */
const DWELL_MS = 400;
/**
 * No player nativo não há fundo animado a soltar nem decoder do WebView a liberar:
 * a espera só absorve trocas rápidas de versão (FHD/HD…).
 */
const NATIVE_DWELL_MS = 120;

let reportedPlaying = false;
/** Relatos de tempo de abertura (`lvt=`) por abertura do app. */
const MAX_OPEN_REPORTS = 30;
let openReports = 0;

/** Prévia em aparelho fraco (Fire Stick): o 1º quadro e as travadas demoram mais
 *  que no player — com o prazo do player ela trocava de fonte à toa até "Sem sinal". */
const PREVIEW_STALL_MS = 12_000;
const PREVIEW_START_MS = 25_000;

export interface UseLivePreviewOptions {
  /** <video> da prévia — um só, reaproveitado entre canais. */
  videoEl: Ref<HTMLVideoElement | null>;
  /** Canal em foco (null = nada tocando). */
  media: () => MediaSummary | null;
  /** Todas as entradas do mesmo canal (melhor → pior) — fontes do failover. */
  alternatives: Ref<MediaSummary[]>;
  /** false = versão escolhida à mão (chips FHD/HD/SD): não troca pela fonte lembrada. */
  useRemembered?: () => boolean;
  /** false pausa e derruba o stream (ex.: saindo pro player). */
  enabled: () => boolean;
  /** false = com som (prévia expandida em tela cheia). Padrão: mudo. */
  muted?: () => boolean;
  /**
   * Quadro do vídeo. Informado, o APK toca no player nativo (ExoPlayer) atrás da
   * página, nesse lugar; o `<video>` fica vazio. Sem ele (ou no navegador), WebView.
   */
  surface?: Ref<HTMLElement | null>;
  /** Como o vídeo nativo ocupa o quadro (o `object-fit` do `<video>`). */
  fit?: () => NativeFit;
}

export type LivePreviewState = 'idle' | 'waiting' | 'loading' | 'playing' | 'failed';

export interface UseLivePreviewReturn {
  /** true quando já tem imagem rodando — a prévia faz o fade da arte pro vídeo. */
  playing: Ref<boolean>;
  /** Estado detalhado (diagnóstico) e o motivo da última falha. */
  state: Ref<LivePreviewState>;
  reason: Ref<string>;
  /** Handlers do <video> — ligados no template pra sobreviver a v-if/troca de elemento. */
  onPlaying: () => void;
  onTimeUpdate: () => void;
  onVideoError: () => void;
  /** Derruba o stream agora (ex.: clique em "Assistir", pra não ter 2 conexões abertas). */
  stop: () => void;
  /** Recomeça o canal atual do zero (versão pedida primeiro). */
  restart: () => void;
  /** Aviso do failover ("Reconectando…", "Trocando de fonte…"). */
  notice: Ref<string | null>;
  /** Versão que está tocando de fato (o failover pode ter trocado). */
  current: Ref<LiveSource | null>;
  /** Tocando no player nativo: o quadro precisa ser transparente. */
  native: Ref<boolean>;
}

/** Autoplay com som recusado pelo navegador (sem gesto ainda): toca mudo. */
function retryMuted(video: HTMLVideoElement, error: unknown): void {
  if ((error as { name?: string } | null)?.name !== 'NotAllowedError' || video.muted) return;
  video.muted = true;
  void video.play().catch(() => undefined);
}

function playWithSound(video: HTMLVideoElement): void {
  video.play().catch((error: unknown) => retryMuted(video, error));
}

/**
 * Prévia ao vivo, leve, da coluna da direita da TV ao vivo.
 *
 * Diferenças do player de verdade (useStreamEngine), de propósito:
 *  - com som, sem controles e sem PiP; um único decoder por vez;
 *  - só abre o canal escolhido com OK e cancela tudo ao trocar;
 *  - HLS começa na menor qualidade, buffer curto (~12s) e sem back-buffer;
 *  - mpegts sem stash buffer e com limpeza agressiva do buffer;
 *  - travou 5 s ou deu erro: o failover reconecta e troca de fonte (outro
 *    formato, outra versão do canal); esgotou, fica a arte do canal;
 *  - derruba o stream ao esconder a aba, ao sair da tela e ao ir pro player
 *    (provedores IPTV costumam limitar conexões simultâneas).
 */
export function useLivePreview(options: UseLivePreviewOptions): UseLivePreviewReturn {
  const { videoEl, enabled } = options;
  const mediaId = (): string | null => options.media()?.id ?? null;

  const playing = ref(false);
  const state = ref<LivePreviewState>('idle');
  const reason = ref('');
  const playback = usePlayback();

  function dbg(message: string, extra?: unknown): void {
    if (import.meta.dev) console.info('[LivePreview]', message, extra ?? '');
  }

  let hls: Hls | null = null;
  let ts: mpegts.Player | null = null;
  /** Muda a cada teardown — descarta attach/await obsoleto. */
  let generation = 0;
  let dwellTimer: ReturnType<typeof setTimeout> | undefined;
  /** Codec informado pelo mpegts.js: é o que explica uma tela preta. */
  let videoCodec = '';
  const apiBase = String(useRuntimeConfig().public.apiBaseUrl || '').replace(/\/+$/, '');

  /** A fonte atual está no player nativo. */
  const native = ref(false);
  /** O nativo esgotou as fontes deste canal: a 2ª volta usa o WebView. */
  let webFallback = false;
  /** Quando o canal foi pedido (OK), para medir o tempo até a imagem. */
  let requestedAt = 0;
  let sourcesTried = 0;
  /** Etapas da abertura (ms desde o OK): link pronto e vídeo pedido ao motor. */
  let sessionMs = 0;
  let attachMs = 0;

  const exo = options.surface
    ? useNativeVideo({
        surface: options.surface,
        fit: options.fit ?? (() => 'cover'),
        onError: (error) => {
          if (error.code === DECODER_INIT_FAILED) report({ pvfail: 'exo-decoder', why: error.message.slice(0, 400) });
          if (state.value === 'loading' || state.value === 'playing') {
            fail(`exo: ${error.code}${error.message ? ` ${error.message.slice(0, 60)}` : ''}`);
          }
        },
        onFirstFrame: () => onPlaying(),
      })
    : null;

  const failover = useLiveFailover({
    videoEl,
    media: options.media,
    alternatives: options.alternatives,
    // Motor que nem carregou (chunk, rede) também é falha da fonte: sem isto o
    // erro sumia na promise e a tela seguia em "Carregando…" até o vigia vencer.
    attach: (source) => attachSource(source).catch((error: unknown) => fail(`motor: ${String(error)}`)),
    detach: teardownEngine,
    useRemembered: options.useRemembered,
    stallMs: PREVIEW_STALL_MS,
    startMs: PREVIEW_START_MS,
    hasPicture: () => {
      if (native.value) return exo!.hasPicture();
      const video = videoEl.value;
      return !!video && hasPicture(video);
    },
    onNoPicture: reportNoPicture,
    probe: () => (native.value ? exo!.probe() : null),
  });

  /** Derruba só o stream (conexão + decoder) — o failover chama entre uma fonte e outra. */
  function teardownEngine(): void {
    generation += 1;
    if (native.value) {
      exo!.stop();
      native.value = false;
    }
    if (hls) {
      hls.destroy();
      hls = null;
    }
    if (ts) {
      try {
        ts.pause();
        ts.unload();
        ts.detachMediaElement();
      } catch {
        /* já desmontado */
      }
      ts.destroy();
      ts = null;
    }

    releaseVideo(videoEl.value);
    playing.value = false;
  }

  function teardown(): void {
    clearTimeout(dwellTimer);
    playback.reset(); // aborta o request de sessão em voo
    failover.stop();
    teardownEngine();
    state.value = 'idle';
  }

  /**
   * Sem aparelho na mão, o que explica a tela preta é isto: aparece na própria TV e
   * chega ao log da API, como o diagnóstico do fundo animado. Nunca leva a URL do
   * stream, que tem usuário e senha do provedor.
   */
  function reportNoPicture(): void {
    if (native.value) {
      reason.value = `sem imagem no player nativo (${exo!.state.width}x${exo!.state.height})`;
      report({ pvfail: 'no-picture', eng: 'exo', w: String(exo!.state.width), h: String(exo!.state.height) });
      return;
    }
    const video = videoEl.value;
    if (!video) return;
    const { width, height, frames } = videoPicture(video);
    const format = /m3u8/i.test(failover.current.value?.url ?? '') ? 'hls' : 'ts';
    reason.value = `sem imagem: ${format}, ${width}x${height}, ${frames ?? '?'} quadros${videoCodec ? `, ${videoCodec}` : ''}`;
    report({
      pvfail: 'no-picture',
      fmt: format,
      w: String(width),
      h: String(height),
      frames: String(frames ?? -1),
      codec: videoCodec,
    });
  }

  function report(fields: Record<string, string>): void {
    try {
      const params = new URLSearchParams({ ...fields, ua: navigator.userAgent.slice(0, 160) });
      void fetch(`${apiBase}/api/v1/health?${params}`, { mode: 'no-cors', keepalive: true }).catch(() => undefined);
    } catch {
      // Diagnóstico é descartável.
    }
  }

  /** Um `pvok` por abertura do app: se a TV diz que toca e a tela segue vazia, o problema é de desenho. */
  function reportPlaying(video: HTMLVideoElement): void {
    if (reportedPlaying) return;
    reportedPlaying = true;
    const { width, height, frames } = videoPicture(video);
    report({ pvok: '1', w: String(width), h: String(height), frames: String(frames ?? -1), codec: videoCodec });
    // 3 s depois: quadros subindo + elemento com tamanho e opaco = a TV decodifica
    // e não desenha (composição); quadros parados = o stream travou.
    window.setTimeout(() => {
      const later = videoPicture(video);
      const box = video.getBoundingClientRect();
      report({
        pvok: '2',
        frames: String(later.frames ?? -1),
        t: video.currentTime.toFixed(1),
        box: `${Math.round(box.width)}x${Math.round(box.height)}`,
        op: getComputedStyle(video).opacity,
        paused: String(video.paused),
      });
    }, 3000);
  }

  /** Fonte falhou: o failover decide (reconectar / outra fonte / desistir). */
  function fail(why: string, extra?: unknown): void {
    dbg(`falhou: ${why}`, extra);
    reason.value = why;
    failover.fail(why);
  }

  // Esgotou todas as fontes: fica só a arte do canal.
  watch(failover.exhausted, (value) => {
    if (!value) return;
    // Nenhuma fonte abriu no player nativo: tenta tudo de novo no WebView antes do "Sem sinal".
    if (exo && !webFallback && useNativeLive()) {
      webFallback = true;
      report({ pvfail: 'exo-exhausted', why: reason.value.slice(0, 120) });
      failover.retry();
      return;
    }
    state.value = 'failed';
    if (!reason.value) reason.value = 'sem imagem no tempo limite';
    report({ pvfail: 'exhausted', why: reason.value.slice(0, 120) });
  });

  function saveDataOn(): boolean {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    return connection?.saveData === true;
  }

  function schedule(): void {
    teardown();
    reason.value = '';
    const id = mediaId();
    if (!id || !enabled() || saveDataOn()) return;
    if (typeof document !== 'undefined' && document.hidden) return;

    const gen = generation;
    state.value = 'waiting';
    webFallback = false;
    requestedAt = performance.now();
    sourcesTried = 0;
    sessionMs = 0;
    attachMs = 0;
    dwellTimer = setTimeout(() => void start(id, gen), exo && useNativeLive() ? NATIVE_DWELL_MS : DWELL_MS);
  }

  async function start(id: string, gen: number): Promise<void> {
    state.value = 'loading';
    const session = await playback.load(id);
    if (gen !== generation) return;
    if (requestedAt) sessionMs = performance.now() - requestedAt;
    if (!session) {
      dbg('sem sessão de playback', playback.error.value);
      state.value = 'failed';
      reason.value = 'sem sessão de playback';
      report({ pvfail: 'no-session' });
      return;
    }
    await failover.start(session);
  }

  /** Liga uma fonte (chamado pelo failover, já com o stream anterior derrubado). */
  async function attachSource(source: LiveSource): Promise<void> {
    const gen = generation;
    const video = videoEl.value;
    if (!video) return;
    state.value = 'loading';
    // Com som: o OK que escolheu o canal é o gesto que o navegador exige (no APK nem isso).
    // Navegador que recusar toca mudo (`playWithSound`).
    const muted = options.muted?.() ?? true;
    video.defaultMuted = muted;
    video.muted = muted;

    const { url, protocol } = source;
    dbg('abrindo', { id: source.mediaId, protocol, url });
    sourcesTried += 1;
    if (requestedAt && !attachMs) attachMs = performance.now() - requestedAt;

    if (exo && useNativeLive() && !webFallback) {
      native.value = true;
      videoCodec = '';
      await exo.open(url, muted);
      return;
    }
    const kind = streamKindOf(url, protocol);

    if (kind === 'file') {
      video.src = url;
      playWithSound(video);
      return;
    }

    if (kind === 'hls') {
      const Ctor = await loadHls();
      if (gen !== generation) return;

      if (!prefersNativeHls(video) && Ctor.isSupported()) {
        attachHls(video, url, Ctor, gen);
      } else if (canPlayNativeHls(video)) {
        video.src = url;
        playWithSound(video);
      } else {
        await attachMpegTs(video, url, gen);
      }
      return;
    }

    await attachMpegTs(video, url, gen);
  }

  function attachHls(video: HTMLVideoElement, url: string, Ctor: HlsCtor, gen: number): void {
    const instance = new Ctor({
      enableWorker: true,
      lowLatencyMode: false,
      startLevel: 0, // menor qualidade primeiro — a prévia é pequena
      capLevelToPlayerSize: true,
      // Buffer curto mas não apertado: com 6 s, rede/CPU lentas (Fire Stick)
      // esvaziavam o buffer e o failover trocava de fonte sem motivo.
      maxBufferLength: 12,
      maxMaxBufferLength: 20,
      maxBufferSize: 20 * 1000 * 1000,
      backBufferLength: 0,
      liveSyncDurationCount: 3,
      manifestLoadingMaxRetry: 2,
      levelLoadingMaxRetry: 2,
      fragLoadingMaxRetry: 3,
    });
    hls = instance;

    instance.loadSource(url);
    instance.attachMedia(video);
    instance.on(Ctor.Events.MANIFEST_PARSED, () => {
      playWithSound(video);
    });
    instance.on(Ctor.Events.ERROR, (_event, data) => {
      if (gen !== generation) return;
      // Lista que não é HLS de verdade → tenta MPEG-TS uma única vez.
      if (data.details === 'manifestParsingError' || data.details === 'manifestLoadError') {
        teardownEngineOnly();
        void attachMpegTs(video, url, gen);
        return;
      }
      if (data.fatal) fail(`hls fatal: ${data.details}`, data);
    });
  }

  /** Troca de motor sem invalidar a geração (o teardown completo cancelaria o fallback). */
  function teardownEngineOnly(): void {
    if (hls) {
      hls.destroy();
      hls = null;
    }
  }

  async function attachMpegTs(video: HTMLVideoElement, url: string, gen: number): Promise<void> {
    const mpegtsLib = await loadMpegts();
    if (gen !== generation) return;
    if (!mpegtsLib.isSupported()) {
      fail('mpegts.js sem suporte neste navegador');
      return;
    }

    const player = mpegtsLib.createPlayer(
      { type: 'mse', isLive: true, url },
      {
        enableWorker: true,
        // Stash ligado: sem ele, CPU fraca recebia pedaços pequenos demais e engasgava.
        enableStashBuffer: true,
        stashInitialSize: 384 * 1024,
        liveBufferLatencyChasing: false,
        autoCleanupSourceBuffer: true,
        autoCleanupMaxBackwardDuration: 12,
        autoCleanupMinBackwardDuration: 8,
      },
    );
    ts = player;

    videoCodec = '';
    player.on(mpegtsLib.Events.ERROR, (type, detail) => {
      if (gen === generation) fail(`mpegts erro: ${type}/${detail}`);
    });
    // Canal só com áudio ou em codec que este aparelho não abre tocaria mudo e preto:
    // melhor tentar a próxima fonte já, em vez de esperar o vigia.
    player.on(mpegtsLib.Events.MEDIA_INFO, (info: { hasVideo?: boolean; videoCodec?: string }) => {
      if (gen !== generation) return;
      videoCodec = info.videoCodec ?? '';
      if (info.hasVideo === false) {
        fail('sem imagem: fluxo só com áudio ou vídeo em formato não suportado');
      } else if (
        videoCodec &&
        typeof MediaSource !== 'undefined' &&
        !MediaSource.isTypeSupported(`video/mp4; codecs="${videoCodec}"`)
      ) {
        fail(`sem imagem: aparelho não decodifica ${videoCodec}`);
      }
    });
    player.attachMediaElement(video);
    player.load();
    const result = player.play();
    if (result instanceof Promise) result.catch((error: unknown) => retryMuted(video, error));
  }

  function onPlaying(): void {
    if (native.value) {
      if (!exo!.hasPicture() || playing.value) return;
      playing.value = true;
      state.value = 'playing';
      reportOpenTime();
      return;
    }
    // Sem quadro ainda: segue o "Carregando…" em vez de mostrar um retângulo preto.
    const video = videoEl.value;
    if (video && !hasPicture(video)) return;
    if (!playing.value) reportOpenTime();
    playing.value = true;
    state.value = 'playing';
    if (video) reportPlaying(video);
    dbg('tocando');
  }

  /**
   * Do OK até a 1ª imagem, com o motor (`exo` = nativo, `web` = WebView) e quantas
   * fontes foram tentadas: `docker logs api-pryma-api | grep lvt=`.
   */
  function reportOpenTime(): void {
    if (!requestedAt || openReports >= MAX_OPEN_REPORTS) return;
    openReports += 1;
    report({
      lvt: String(Math.round(performance.now() - requestedAt)),
      eng: native.value ? 'exo' : 'web',
      fmt: /m3u8/i.test(failover.current.value?.url ?? '') ? 'hls' : 'ts',
      src: String(sourcesTried),
      ses: String(Math.round(sessionMs)),
      att: String(Math.round(attachMs)),
      // No nativo: do pedido ao Android até pronto (rede + 1º quadro-chave) e até a imagem.
      ...(native.value
        ? {
            rdy: String(exo!.state.readyMs),
            ff: String(exo!.state.frameMs),
            fs: exo!.state.fastStart ? '1' : '0',
            bi: String(exo!.state.bridgeIn),
            bo: String(exo!.state.bridgeOut),
            bq: String(exo!.state.bridgeQueue),
            di: String(exo!.state.decoderInitMs),
          }
        : {}),
    });
    requestedAt = 0;
  }

  /** Algumas WebViews de TV não disparam `playing` com MSE — currentTime andando basta. */
  function onTimeUpdate(): void {
    if (playing.value) return;
    const video = videoEl.value;
    if (video && video.currentTime > 0) onPlaying();
  }

  function onVideoError(): void {
    // `video.load()` do próprio teardown (inclusive entre fontes do failover) pode
    // gerar erro residual — só conta se há stream ligado agora.
    // O evento chega depois: se a fonte nova já foi ligada, `video.error` voltou a
    // null — o erro era do canal anterior e não pode derrubar este.
    const code = videoEl.value?.error?.code;
    if (!code) return;
    const attached = hls !== null || ts !== null || !!videoEl.value?.getAttribute('src');
    if (attached && (state.value === 'loading' || state.value === 'playing')) {
      fail(`erro do <video> (code ${code})`);
    }
  }

  function onVisibility(): void {
    if (document.hidden) teardown();
    else schedule();
  }

  // Trocou o canal (ou pausou/liberou): recomeça do zero com a espera.
  watch([mediaId, enabled], schedule);

  // Prévia muda; expandida, com som.
  watch(
    () => options.muted?.() ?? true,
    (muted) => {
      if (native.value) exo!.setMuted(muted);
    },
  );

  onMounted(() => {
    document.addEventListener('visibilitychange', onVisibility);
    schedule();
  });

  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibility);
    teardown();
  });

  return {
    playing,
    state,
    reason,
    onPlaying,
    onTimeUpdate,
    onVideoError,
    stop: teardown,
    restart: schedule,
    notice: failover.notice,
    current: failover.current,
    native,
  };
}
