import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Ref } from 'vue';

/** Pausado por mais que isso: solta a conexão com o provedor e religa no play. */
const PARK_AFTER_MS = 30_000;
/** Querendo tocar sem o tempo andar por isso = travado. */
const STUCK_MS = 8_000;
/** Buscando um ponto longe no arquivo: o provedor demora mais para responder. */
const STUCK_SEEKING_MS = 15_000;
/** Parado, mas o arquivo ainda chegando (rede lenta): espera até isso antes de religar. */
const STUCK_LOADING_MS = 30_000;
/**
 * Parado com o vídeo já baixado à frente: o player da TV empacou, não é a rede. No Fire
 * Stick isso aconteceu com 3, 15 e 71 s no buffer (diagnóstico `vod=`), e o app religava
 * a conexão do zero. Um pulo minúsculo para frente destrava o decoder sem reconectar
 * (o hls.js faz o mesmo). Pulos crescentes, um a cada NUDGE_EVERY_MS.
 */
const NUDGE_AFTER_MS = 2_000;
const NUDGE_EVERY_MS = 2_500;
const NUDGE_STEPS_SEC = [0.1, 0.5, 1.5];
const NUDGE_MIN_AHEAD_SEC = 1;
/** Com menos que isso à frente do ponto atual, chegar dado é o vídeo enchendo o buffer.
 *  Com mais, o dado está lá e o vídeo não anda: decoder travado, religar resolve. */
const LOADING_AHEAD_SEC = 3;
/**
 * Espera antes de cada religada, com a conexão anterior já fechada. O provedor aceita
 * uma conexão por conta e ainda conta a que caiu por alguns segundos: religar na hora
 * (era 0/2/4/8 s) abria a nova antes de ele soltar a velha, e as 4 tentativas eram
 * recusadas em ~40 s — o erro aparecia e o "tentar de novo", um minuto depois, abria.
 */
const RETRY_DELAYS_MS = [3_000, 6_000, 12_000, 20_000];
/** Tocando direito por esse tempo depois de religar: zera as tentativas. */
const HEALTHY_MS = 30_000;

export interface UseVodRecoveryOptions {
  videoEl: Ref<HTMLVideoElement | null>;
  /** Filme/episódio já aberto (o 1º quadro chegou). Ao vivo tem o próprio failover. */
  enabled: () => boolean;
  /** Sessão nova + liga o stream de novo, tocando a partir de `position`. false = não deu. */
  reattach: (position: number) => Promise<boolean>;
  /** Fecha a conexão com o provedor e solta o decoder. */
  release: () => void;
  /** Esgotou as tentativas: a tela mostra o erro com "tentar de novo". */
  onGiveUp: (message: string) => void;
  /** Diagnóstico para o log da API (`vod=` em `/health`): esperas longas e religadas. */
  report?: (fields: Record<string, string>) => void;
}

/** No máximo isso de relatos por filme/episódio aberto. */
const MAX_REPORTS = 12;
/** Espera de buffer mais curta que isso não vira relato. */
const REPORT_WAIT_MS = 2_000;

export interface VodRecovery {
  /** Religando: a tela mostra o spinner. */
  recovering: Ref<boolean>;
  /** Pausa longa com a conexão solta: o play religa no ponto guardado. */
  parked: Ref<boolean>;
  /**
   * Ponto que a barra mostra enquanto o vídeo está solto ou religando (null = o do `<video>`).
   * Solto, o `<video>` volta a 0; religando, passa por 0 antes de chegar ao ponto.
   */
  heldTime: Ref<number | null>;
  /** Último quadro, mostrado enquanto o vídeo está solto ou religando. */
  frameCanvas: Ref<HTMLCanvasElement | null>;
  frameVisible: Ref<boolean>;
  /** Erro do `<video>` depois de aberto. */
  onError: () => void;
  /** Play/OK com o vídeo solto: religa já. true = tratou. */
  resumeParked: () => boolean;
  /** Busca com o vídeo solto: só move o ponto guardado. true = tratou. */
  seekParked: (seconds: number) => boolean;
  /** Botão "tentar de novo": zera as tentativas e religa no último ponto. */
  retryNow: () => void;
  /** Saindo da tela: para o vigia e as religadas pendentes. */
  stop: () => void;
}

/**
 * Filme e série tocam o arquivo direto do provedor no `<video>`. Duas coisas
 * deixavam o player preso até sair e entrar de novo:
 *
 * - **pausa longa:** o provedor fecha a conexão parada e a URL redirecionada
 *   (com token) vence; no despause o `<video>` some com o card e não chega dado.
 *   Agora, pausado por 30 s, a conexão é solta (libera a vaga da conta) e o play
 *   religa com sessão nova no mesmo ponto;
 * - **queda no meio:** erro de rede ou tempo parado por 8 s religa no último ponto
 *   bom, com espera crescente (o provedor ainda conta a conexão anterior por uns
 *   segundos). Só depois de 4 tentativas a tela mostra o erro.
 */
export function useVodRecovery(options: UseVodRecoveryOptions): VodRecovery {
  const recovering = ref(false);
  const parked = ref(false);
  const frameCanvas = ref<HTMLCanvasElement | null>(null);
  const frameVisible = ref(false);
  const heldTime = ref<number | null>(null);

  /** Último ponto que tocou de verdade (durante a religada o `<video>` volta a 0). */
  let lastGood = 0;
  /** Ponto onde a religada deve chegar: antes dele o `<video>` ainda está no começo do arquivo. */
  let reattachTarget = 0;
  /** Religando: quando o vídeo começou a andar fora do ponto (0 = ainda não). */
  let reattachedAt = 0;
  let lastPlayhead = -1;
  let lastAdvanceAt = 0;
  /** Desde quando o tempo não anda (o `lastAdvanceAt` é adiado enquanto chega dado). */
  let stalledSince = 0;
  let lastBufferedEnd = -1;
  /** Empurrões dados nesta parada e quando foi o último. */
  let nudges = 0;
  let lastNudgeAt = 0;
  let pausedSince = 0;
  let attempts = 0;
  /** Desde quando toca sem parar depois da última religada. */
  let healthySince = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  /** Religada marcada e ainda esperando: o vigia não marca outra. */
  let pending = false;
  let tickTimer: ReturnType<typeof setInterval> | undefined;
  let stopped = false;
  let reports = 0;
  /** Desde quando o `<video>` espera dado (`waiting`), 0 = tocando. */
  let waitingSince = 0;

  function state(video: HTMLVideoElement | null | undefined): Record<string, string> {
    if (!video) return {};
    const frames = typeof video.getVideoPlaybackQuality === 'function' ? video.getVideoPlaybackQuality() : null;
    let ahead = 0;
    for (let i = 0; i < video.buffered.length; i += 1) {
      if (video.buffered.start(i) <= video.currentTime + 0.5 && video.currentTime <= video.buffered.end(i)) {
        ahead = video.buffered.end(i) - video.currentTime;
      }
    }
    return {
      t: video.currentTime.toFixed(0),
      rs: String(video.readyState),
      ns: String(video.networkState),
      ahead: ahead.toFixed(1),
      size: `${video.videoWidth}x${video.videoHeight}`,
      fr: frames ? `${frames.totalVideoFrames}/${frames.droppedVideoFrames}` : '?',
      err: String(video.error?.code ?? ''),
    };
  }

  function report(kind: string, extra: Record<string, string> = {}): void {
    if (!options.report || reports >= MAX_REPORTS) return;
    reports += 1;
    try {
      options.report({ vod: kind, ...state(options.videoEl.value), ...extra });
    } catch {
      // Diagnóstico é descartável.
    }
  }

  function onWaiting(): void {
    if (!waitingSince && options.enabled()) waitingSince = performance.now();
  }

  function onPlayingAgain(): void {
    if (!waitingSince) return;
    const waited = performance.now() - waitingSince;
    waitingSince = 0;
    if (waited >= REPORT_WAIT_MS && !recovering.value) report('wait', { ms: waited.toFixed(0) });
  }

  function snapshotFrame(video: HTMLVideoElement): void {
    const canvas = frameCanvas.value;
    if (!canvas || !video.videoWidth) return;
    try {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d')?.drawImage(video, 0, 0);
      frameVisible.value = true;
    } catch {
      // Sem quadro: fica o fundo preto atrás do card de pausa.
    }
  }

  function park(video: HTMLVideoElement): void {
    lastGood = video.currentTime || lastGood;
    heldTime.value = lastGood;
    snapshotFrame(video);
    options.release();
    parked.value = true;
  }

  /** Play com a conexão solta: religa já, sem esperar o vigia. true = tratou. */
  function resumeParked(): boolean {
    if (!parked.value) return false;
    onPlayIntent();
    return true;
  }

  async function runReattach(): Promise<void> {
    pending = false;
    if (stopped) return;
    recovering.value = true;
    heldTime.value = lastGood;
    reattachTarget = lastGood;
    reattachedAt = 0;
    lastAdvanceAt = performance.now();
    lastPlayhead = -1;
    stalledSince = 0;
    lastBufferedEnd = -1;
    const ok = await options.reattach(lastGood).catch(() => false);
    if (stopped) return;
    lastAdvanceAt = performance.now();
    // Sem sessão (API fora, rede caída): conta como tentativa e segue a escada.
    if (!ok) schedule();
  }

  /** Fim do trecho baixado que contém o ponto atual (0 se o ponto está fora). */
  function bufferedEnd(video: HTMLVideoElement): number {
    const ranges = video.buffered;
    const at = video.currentTime;
    for (let i = 0; i < ranges.length; i += 1) {
      if (ranges.start(i) <= at + 0.5 && at <= ranges.end(i)) return ranges.end(i);
    }
    return 0;
  }

  function schedule(): void {
    if (stopped) return;
    // A religada troca o `src` e a tela ficava preta: o último quadro fica por cima.
    const video = options.videoEl.value;
    if (!recovering.value) {
      if (video && !frameVisible.value) snapshotFrame(video);
      report('reattach', { snap: frameVisible.value ? '1' : '0', att: String(attempts) });
    }
    waitingSince = 0;
    // Fecha a conexão travada já: a espera abaixo é para o provedor soltá-la.
    options.release();
    clearTimeout(retryTimer);
    if (attempts >= RETRY_DELAYS_MS.length) {
      report('giveup');
      recovering.value = false;
      heldTime.value = lastGood;
      options.release();
      options.onGiveUp('A conexão com o vídeo caiu. Tente de novo.');
      return;
    }
    const delay = RETRY_DELAYS_MS[attempts];
    attempts += 1;
    healthySince = 0;
    recovering.value = true;
    heldTime.value = lastGood;
    pending = true;
    retryTimer = setTimeout(() => void runReattach(), delay);
  }

  function onPlayIntent(): void {
    if (!parked.value) return;
    parked.value = false;
    attempts = 0;
    clearTimeout(retryTimer);
    pending = false;
    void runReattach();
  }

  function onTimeUpdate(): void {
    const video = options.videoEl.value;
    if (!video || recovering.value || parked.value) return;
    if (video.currentTime > 0 && video.readyState >= 2) lastGood = video.currentTime;
  }

  /** Avançou/voltou: se cair durante a busca, religa no ponto pedido, não no anterior. */
  function onSeeking(): void {
    const video = options.videoEl.value;
    if (!video || recovering.value || parked.value) return;
    lastGood = video.currentTime;
  }

  function tick(): void {
    const video = options.videoEl.value;
    const now = performance.now();
    // A WebView do Android às vezes não manda o evento `play`: o `paused` falso basta.
    if (video && parked.value && !video.paused) {
      onPlayIntent();
      return;
    }
    if (!video || !options.enabled() || parked.value || video.ended) {
      lastAdvanceAt = now;
      pausedSince = 0;
      stalledSince = 0;
      return;
    }

    if (video.paused && !recovering.value) {
      lastAdvanceAt = now;
      stalledSince = 0;
      nudges = 0;
      if (!pausedSince) pausedSince = now;
      else if (now - pausedSince >= PARK_AFTER_MS) {
        pausedSince = 0;
        park(video);
      }
      return;
    }
    pausedSince = 0;

    if (video.currentTime !== lastPlayhead) {
      const advanced = lastPlayhead >= 0;
      lastPlayhead = video.currentTime;
      lastAdvanceAt = now;
      stalledSince = 0;
      if (nudges > 0 && advanced && video.readyState >= 3) {
        report('unstuck', { n: String(nudges) });
        nudges = 0;
      }
      // Religando, o vídeo toca um instante do começo antes de pular ao ponto: tirar o
      // quadro aí deixava a tela preta durante o pulo (e a barra em 0).
      // Se o pulo não vier (arquivo sem duração), tocando há 10 s fora dele conta como religado.
      if (recovering.value && advanced && !reattachedAt) reattachedAt = now;
      const atTarget =
        reattachTarget <= 1 ||
        video.currentTime >= reattachTarget - 2 ||
        (reattachedAt > 0 && now - reattachedAt >= 10_000);
      if (advanced && video.readyState >= 3 && (!recovering.value || atTarget)) {
        if (recovering.value) {
          recovering.value = false;
          heldTime.value = null;
          frameVisible.value = false;
          healthySince = now;
        } else if (frameVisible.value) {
          frameVisible.value = false;
        }
        if (attempts > 0 && healthySince && now - healthySince >= HEALTHY_MS) attempts = 0;
      }
      return;
    }

    // App em segundo plano: o WebView segura o vídeo, não é travada.
    if (document.hidden) {
      lastAdvanceAt = now;
      return;
    }
    if (pending) {
      lastAdvanceAt = now;
      return;
    }
    if (!stalledSince) stalledSince = now;

    // Empacou com dado à frente: empurrão antes de religar.
    const ahead = bufferedEnd(video) - video.currentTime;
    if (
      !video.seeking &&
      !recovering.value &&
      ahead >= NUDGE_MIN_AHEAD_SEC &&
      nudges < NUDGE_STEPS_SEC.length &&
      now - stalledSince >= NUDGE_AFTER_MS &&
      now - lastNudgeAt >= NUDGE_EVERY_MS
    ) {
      const step = Math.min(NUDGE_STEPS_SEC[nudges]!, ahead - 0.2);
      nudges += 1;
      lastNudgeAt = now;
      lastAdvanceAt = now; // o prazo da religada conta de novo depois do empurrão
      report('nudge', { n: String(nudges), step: step.toFixed(1) });
      try {
        video.currentTime = video.currentTime + step;
      } catch {
        // sem efeito: a religada segue como antes
      }
      if (video.paused) void video.play().catch(() => undefined);
      return;
    }

    // Rede lenta: o arquivo ainda chega e falta pouco à frente — religar só recomeçava
    // a conexão (e a imagem sumia). Espera, até STUCK_LOADING_MS parado no total.
    const end = bufferedEnd(video);
    const arriving = end > lastBufferedEnd && lastBufferedEnd >= 0;
    lastBufferedEnd = end;
    if (arriving && end - video.currentTime < LOADING_AHEAD_SEC && now - stalledSince < STUCK_LOADING_MS) {
      lastAdvanceAt = now;
      return;
    }

    // Religando: abrir no meio do arquivo demora mais que seguir tocando.
    const limit = video.seeking || recovering.value ? STUCK_SEEKING_MS : STUCK_MS;
    if (now - lastAdvanceAt < limit) return;
    lastAdvanceAt = now;
    stalledSince = 0;
    lastBufferedEnd = -1;
    nudges = 0;
    schedule();
  }

  function onError(): void {
    if (!options.enabled() || parked.value) return;
    const video = options.videoEl.value;
    if (video && !recovering.value) lastGood = video.currentTime || lastGood;
    if (video && !frameVisible.value) snapshotFrame(video);
    schedule();
  }

  function seekParked(seconds: number): boolean {
    if (!parked.value) return false;
    lastGood = Math.max(0, seconds);
    heldTime.value = lastGood;
    return true;
  }

  function retryNow(): void {
    stopped = false;
    attempts = 0;
    parked.value = false;
    clearTimeout(retryTimer);
    pending = false;
    void runReattach();
  }

  function stop(): void {
    stopped = true;
    clearTimeout(retryTimer);
    clearInterval(tickTimer);
  }

  let boundVideo: HTMLVideoElement | null = null;

  function bind(video: HTMLVideoElement | null): void {
    boundVideo?.removeEventListener('play', onPlayIntent);
    boundVideo?.removeEventListener('timeupdate', onTimeUpdate);
    boundVideo?.removeEventListener('seeking', onSeeking);
    boundVideo?.removeEventListener('waiting', onWaiting);
    boundVideo?.removeEventListener('playing', onPlayingAgain);
    boundVideo = video;
    video?.addEventListener('play', onPlayIntent);
    video?.addEventListener('timeupdate', onTimeUpdate);
    video?.addEventListener('seeking', onSeeking);
    video?.addEventListener('waiting', onWaiting);
    video?.addEventListener('playing', onPlayingAgain);
  }

  watch(options.videoEl, bind, { immediate: true, flush: 'post' });

  onMounted(() => {
    tickTimer = setInterval(tick, 1000);
  });

  onBeforeUnmount(() => {
    stop();
    bind(null);
  });

  return { recovering, parked, heldTime, frameCanvas, frameVisible, onError, resumeParked, seekParked, retryNow, stop };
}
