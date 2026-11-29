<template>
  <div
    class="absolute inset-0 overflow-hidden"
    :class="liveNative ? 'bg-transparent' : 'bg-black'"
    @pointermove.passive="pokeHud"
    @pointerdown.passive="onPointerDown"
  >
    <BrandLoading v-if="isLoading && !media" class="h-full" />

    <div v-else-if="error && !notFound && !media" class="grid h-full place-items-center p-6">
      <ErrorState title="Não foi possível carregar a mídia" :message="error.message" :on-retry="refresh" />
    </div>

    <div v-else-if="!media" class="grid h-full place-items-center p-6">
      <EmptyState title="Mídia não encontrada" description="O item solicitado não existe ou foi removido." />
    </div>

    <template v-else>
      <div
        ref="stageEl"
        class="stage absolute inset-0"
        :class="{ 'stage--fill': fillScreen, 'stage--native': liveNative, 'bg-black': !liveNative }"
      >
        <!-- Sem crossorigin: o CDN do stream não envia CORS e bloquearia o vídeo. -->
        <video
          ref="videoEl"
          :poster="BLANK_POSTER"
          playsinline
          class="h-full w-full"
          @click="onVideoClick"
          @loadedmetadata="onLoadedMetadata"
          @ended="onEnded"
          @error="onVideoError"
          @loadeddata="onFirstData"
          @playing="onPlaying"
          @timeupdate="onTimeUpdate"
          @seeking="onSeeking"
        />
        <!-- Último quadro enquanto a conexão está solta (pausa longa) ou religando. -->
        <canvas v-show="recovery.frameVisible.value" ref="frameCanvas" class="pointer-events-none" aria-hidden="true" />
      </div>

      <!-- Abrindo o conteúdo (sessão + primeiro quadro): tela da marca por cima de
           tudo, inclusive do card de pausa. Travadas depois disso usam o spinner. -->
      <Transition name="fade">
        <BrandLoading
          v-if="openingContent"
          class="pointer-events-none absolute inset-0 z-40"
        />
      </Transition>

      <div
        v-if="playbackError || streamError || liveFailover.exhausted.value"
        class="absolute inset-0 z-30 grid place-items-center bg-black/75 p-6"
      >
        <ErrorState
          :title="liveFailover.exhausted.value ? 'Canal fora do ar' : 'Não foi possível iniciar a reprodução'"
          :message="
            playbackError?.message ??
            streamError ??
            'Nenhuma fonte deste canal respondeu. Tente de novo em instantes.'
          "
          :on-retry="reloadPlayback"
        />
      </div>

      <div
        v-if="(playerStore.isBuffering || recovery.recovering.value) && !openingContent && !liveFailover.exhausted.value"
        class="pointer-events-none absolute inset-0 z-20 grid place-items-center"
      >
        <span class="h-10 w-10 animate-spin rounded-full border-2 border-white/25 border-t-blue" />
      </div>

      <!-- Failover ao vivo: reconectando / trocando de fonte / conectado. -->
      <Transition name="fade">
        <div
          v-if="liveFailover.notice.value"
          class="pointer-events-none absolute left-1/2 top-20 z-30 -translate-x-1/2"
          role="status"
          aria-live="polite"
        >
          <div class="flex items-center gap-2.5 rounded-full border border-white/20 bg-black/80 px-5 py-2.5 text-sm font-semibold text-white shadow-card">
            <span
              v-if="liveFailover.notice.value !== 'Conectado'"
              class="h-4 w-4 animate-spin rounded-full border-2 border-white/25 border-t-blue"
              aria-hidden="true"
            />
            <span v-else class="h-2 w-2 rounded-full bg-[#3ddc84]" aria-hidden="true" />
            {{ liveFailover.notice.value }}
          </div>
        </div>
      </Transition>

      <!-- Salto acumulado (±10s seguidos somam): lado do sentido, como nos apps de streaming. -->
      <Transition name="fade">
        <div
          v-if="skip.badgeVisible.value"
          class="pointer-events-none absolute top-1/2 z-30 -translate-y-1/2"
          :class="skip.total.value < 0 ? 'left-[18%]' : 'right-[18%]'"
          role="status"
        >
          <div class="flex items-center gap-2.5 rounded-full border border-white/20 bg-black/75 px-5 py-3 text-white shadow-card">
            <HudIcon v-if="skip.total.value < 0" name="rewindBurst" class="h-7 w-7" />
            <span class="text-2xl font-bold tabular-nums">{{ skip.label.value }}</span>
            <HudIcon v-if="skip.total.value >= 0" name="forwardBurst" class="h-7 w-7" />
          </div>
        </div>
      </Transition>

      <Transition name="fade">
        <PlayerPauseOverlay
          v-if="showInfo && !isLive && !pip.active.value"
          :media="media"
          :primary-label="primaryLabel"
          :is-favorite="isFavorite"
          :next-episode="nextEpisode"
          :still-watching="stillWatching"
          @play="playOrResume"
          @toggle-list="toggleList"
          @open-next="openNext"
        />
      </Transition>

      <!-- 3 min antes do fim: aviso do próximo episódio (passa sozinho quando este acabar). -->
      <PlayerUpNext
        v-if="upNextVisible && nextEpisode && isPlaying && !isLive && !pip.active.value"
        :episode="nextEpisode"
        @play="openNext"
        @cancel="onCancelUpNext"
      />

      <Transition name="fade">
        <PlayerHud
          v-if="hudVisible && !pip.active.value"
          :playing="isPlaying"
          :current-time="skip.displayTime.value"
          :duration="shownDuration"
          :buffered-ratio="bufferedRatio"
          :volume="playerStore.volume"
          :muted="playerStore.isMuted"
          :is-fullscreen="fillScreen"
          :pip-supported="pip.supported.value"
          :speed="speed"
          :has-captions="hasCaptions"
          :captions-on="captionsOn"
          :quality="media.quality"
          :quality-options="qualityOptions"
          :live="isLive"
          :title="media.title"
          :subtitle="episodeLabel"
          @back="goBack"
          @toggle-play="resumeOrToggle"
          @skip="skipBy($event)"
          @seek-ratio="seekToRatio($event)"
          @set-volume="controls.setVolume($event)"
          @toggle-mute="controls.toggleMute()"
          @set-speed="setSpeed($event)"
          @toggle-captions="toggleCaptions"
          @toggle-fullscreen="toggleFill"
          @toggle-pip="pip.enter()"
          @select-quality="openQualityVariant"
        />
      </Transition>
    </template>
  </div>
</template>

<script setup lang="ts">
import { loadWatchPosition } from '~/utils/watchProgress';
import { BLANK_POSTER, SKIP_SECONDS } from '~/constants';
import { directionOf, isEditableTarget, isOkKey, mediaKeyOf } from '~/utils/remoteKeys';
import { releaseVideo } from '~/utils/video';
import { useNativeLive } from '~/utils/nativeVideo';
import type { LiveSource } from '~/composables/useLiveFailover';

const route = useRoute();
const router = useRouter();

const slugParam = Array.isArray(route.params.slug) ? route.params.slug.join('/') : String(route.params.slug ?? '');
// Slug do catálogo é `${titulo-slug}-${id}` — o id é o trecho após o último hífen.
const lastSegment = slugParam.split('/').filter(Boolean).at(-1) ?? '';
const mediaId = lastSegment.split('-').at(-1) ?? '';

if (!/^m[0-9a-z]+$/.test(mediaId)) {
  throw createError({ statusCode: 404, message: 'Mídia não encontrada' });
}

// Pre-fetch playback URL imediatamente (paralelo com media detail)
const playback = usePlayback();
playback.prefetch(mediaId);

// Remonta a tela ao trocar de mídia (próximo episódio, card, etc).
definePageMeta({ layout: 'player', key: (route) => route.fullPath });

const { media, isLoading, notFound, error, refresh } = useMediaDetail(() => mediaId);

watch(
  notFound,
  (value) => {
    if (value) {
      throw createError({ statusCode: 404, message: 'Mídia não encontrada', fatal: true });
    }
  },
  { immediate: true },
);

useHead({ title: computed(() => (media.value ? `Pryma — ${media.value.title}` : 'Pryma — Player')) });

const { playback: playbackSession, status: playbackStatus, error: playbackError } = playback;

const videoEl = ref<HTMLVideoElement | null>(null);
const controls = usePlayer(videoEl, { mediaId: () => mediaId });
const { isPlaying, currentTime, duration } = controls;

const playerStore = usePlayerStore();
const preferences = usePreferencesStore();

/* ---------- Motor de stream (HLS / MPEG-TS / arquivo direto) ---------- */

/** O motor desistiu do stream depois da sessão ter vindo ok (codec, rede caída). */
const streamError = ref<string | null>(null);

const { attachStream: engineAttach, destroyStreams, isAttached } = useStreamEngine({
  onFatal: (message) => {
    // Ao vivo: o motor desistir é só mais um travamento — o failover troca de fonte.
    if (isLive.value) liveFailover.fail(message);
    else streamError.value = message;
  },
});

function attachStream(video: HTMLVideoElement, url: string, protocol: string): Promise<void> {
  streamError.value = null;
  return engineAttach(video, url, protocol);
}

/* ---------- HUD: some durante a reprodução, volta com interação ---------- */

const { hudVisible, pokeHud } = useAutoHideHud(() => isPlaying.value);

/** Transmissão ao vivo: sem pausa/avançar/voltar/progresso nem card de "continuar". */
const isLive = computed(() => media.value?.type === 'live' || media.value?.isLive === true);

/* ---------- Ao vivo: versões do canal + failover de fonte ---------- */

const {
  qualityOptions: variantOptions,
  groupItems,
  openQualityVariant,
} = useLiveQualityVariants(() => media.value);

/* ---------- Preencher a tela ---------- */

const { fillScreen, toggleFill } = usePlayerFill();

/* ---------- Ao vivo no player nativo do APK (ExoPlayer, atrás da página) ---------- */

const stageEl = ref<HTMLElement | null>(null);
/** A fonte atual está no player nativo: a tela fica vazada onde está o vídeo. */
const liveNative = ref(false);
/** O nativo esgotou as fontes: a 2ª volta usa o WebView. */
let liveWebFallback = false;

const exo = useNativeVideo({
  surface: stageEl,
  fit: () => (fillScreen.value ? 'fill' : 'contain'),
  onError: (error) => {
    if (liveNative.value) liveFailover.fail(`exo: ${error.code}${error.message ? ` ${error.message.slice(0, 60)}` : ''}`);
  },
  onFirstFrame: () => {
    playingStarted = true;
    markContentReady();
  },
});

// O HUD e o spinner leem o store, que o `<video>` vazio não atualiza.
watch(
  () => [exo.state.playing, exo.state.buffering] as const,
  ([playing, buffering]) => {
    if (!liveNative.value) return;
    playerStore.setPlaying(playing);
    playerStore.setBuffering(buffering && exo.state.firstFrame);
  },
);
// Mudo e volume do HUD mexem no `<video>` vazio (que guarda a escolha): o nativo segue.
watch(
  () => playerStore.isMuted || playerStore.volume === 0,
  (muted) => {
    if (liveNative.value) exo.setMuted(muted);
  },
);

function attachLive(source: LiveSource): Promise<void> | undefined {
  if (useNativeLive() && !liveWebFallback) {
    liveNative.value = true;
    streamError.value = null;
    return exo.open(source.url, playerStore.isMuted || playerStore.volume === 0);
  }
  return videoEl.value ? attachStream(videoEl.value, source.url, source.protocol) : undefined;
}

function detachLive(): void {
  if (liveNative.value) {
    exo.stop();
    liveNative.value = false;
    playerStore.setPlaying(false);
    playerStore.setBuffering(false);
  }
  destroyStreams();
}

const liveFailover = useLiveFailover({
  videoEl,
  media: () => (isLive.value ? media.value : null),
  alternatives: groupItems,
  attach: (source) => attachLive(source)?.catch((error: unknown) => liveFailover.fail(`motor: ${String(error)}`)),
  detach: detachLive,
  probe: () => (liveNative.value ? exo.probe() : null),
  // Qualidade escolhida no botão (?pick=1) vale mais que a fonte lembrada.
  useRemembered: () => route.query.pick !== '1',
});

// Nenhuma fonte abriu no nativo: tenta todas de novo no WebView antes de "Canal fora do ar".
watch(liveFailover.exhausted, (value) => {
  if (!value || liveWebFallback || !useNativeLive()) return;
  liveWebFallback = true;
  liveFailover.retry();
});

/** HUD marca a versão que está tocando de fato (o failover pode ter trocado). */
const qualityOptions = computed(() => {
  const activeId = liveFailover.current.value?.mediaId;
  const activeSlug = groupItems.value.find((item) => item.id === activeId)?.slug;
  if (!activeSlug) return variantOptions.value;
  return variantOptions.value.map((option) => ({ ...option, current: option.slug === activeSlug }));
});

/** Cards de info só aparecem pausado (estilo reference). */
const showInfo = computed(
  () => !isPlaying.value && !playbackError.value && playbackStatus.value !== 'pending',
);

/**
 * O vídeo já está andando no ponto certo (ou parado de vez: autoplay bloqueado
 * mostra o card de pausa). Até lá fica a tela da marca.
 *
 * Não basta o 1º quadro (`loadeddata`) nem o `playing`: na TV os dois chegam antes
 * de o pulo para o ponto salvo e o buffer terminarem, e a marca saía para uma tela
 * preta com spinner. Agora sai quando o tempo anda sem `seeking`.
 */
const contentReady = ref(false);

/** Tocando (`playing` já veio) e o tempo de onde conta o avanço (zera a cada pulo). */
let playingStarted = false;
let baseline: number | null = null;
let openingTimer: number | undefined;

function clearOpeningTimer(): void {
  if (openingTimer !== undefined) window.clearTimeout(openingTimer);
  openingTimer = undefined;
}

function markContentReady(): void {
  clearOpeningTimer();
  applyResume();
  contentReady.value = true;
}

function resetOpening(): void {
  clearOpeningTimer();
  playingStarted = false;
  baseline = null;
  contentReady.value = false;
}

function onFirstData(): void {
  applyResume();
  if (contentReady.value || playingStarted) return;
  // Autoplay bloqueado: nunca vai andar — mostra o card de pausa.
  clearOpeningTimer();
  openingTimer = window.setTimeout(() => {
    const video = videoEl.value;
    if (video && video.paused && !video.seeking) markContentReady();
  }, 1500);
}

function onPlaying(): void {
  stillWatching.value = false;
  if (contentReady.value) return;
  // Abriu sozinho depois de episódios sem ninguém mexer: para aqui ("Ainda está assistindo?").
  const current = media.value;
  if (current && takeHold(current.id)) {
    controls.pause();
    stillWatching.value = true;
    markContentReady();
    return;
  }
  playingStarted = true;
  // Rede ruim: 8 s tocando sem andar e quem cuida é a religada (useVodRecovery).
  clearOpeningTimer();
  openingTimer = window.setTimeout(markContentReady, 8000);
}

/** Pulo (ponto salvo): o avanço conta de novo a partir do ponto novo. */
function onSeeking(): void {
  baseline = null;
  if (contentReady.value || !playingStarted) return;
  clearOpeningTimer();
  openingTimer = window.setTimeout(markContentReady, 8000);
}

function onTimeUpdate(): void {
  const video = videoEl.value;
  if (!video || contentReady.value || !playingStarted) return;
  applyResume();
  if (video.seeking || video.paused || video.readyState < 3) return;
  if (baseline == null) baseline = video.currentTime;
  else if (video.currentTime - baseline >= 0.25) markContentReady();
}

onBeforeUnmount(clearOpeningTimer);

const openingContent = computed(
  () =>
    !contentReady.value &&
    !playbackError.value &&
    !streamError.value &&
    !liveFailover.exhausted.value,
);

/** "Temporada 1 · Episódio 3" no topo do HUD — só episódio de série. */
const episodeLabel = computed(() => {
  const value = media.value;
  if (!value || value.season == null || value.episode == null) return null;
  return `Temporada ${value.season} · Episódio ${value.episode}`;
});

/** Toca uma vez nesta sessão → pausa vira "continuar", não "assistir agora". */
const hasStarted = ref(false);

watch(isPlaying, (playing) => {
  if (playing) hasStarted.value = true;
});

const primaryLabel = computed(() =>
  hasStarted.value || currentTime.value > 0 ? 'Continuar assistindo' : 'Assistir agora',
);

/* ---------- ±10s acumulado ---------- */

/**
 * Pausa longa e religada esvaziam o `<video>` (tempo 0, sem duração): a barra segue no
 * ponto guardado e com a duração conhecida, senão parecia que o player perdeu o minuto.
 */
const heldTime = ref<number | null>(null);
const knownDuration = ref(0);
watch(duration, (value) => {
  if (value > 0) knownDuration.value = value;
});
const shownTime = computed(() => heldTime.value ?? currentTime.value);
const shownDuration = computed(() => duration.value || knownDuration.value);

const skip = useSkipBurst({ currentTime: shownTime, duration: shownDuration, seek: (seconds) => seekTo(seconds) });

function skipBy(delta: number): void {
  if (!isLive.value) skip.skipBy(delta);
}

/* ---------- Buffering ---------- */

const bufferedRatio = ref(0);
watch(currentTime, () => {
  bufferedRatio.value = controls.getBufferedRatio();
});

/* ---------- Sessão de playback (retry do overlay de erro) ---------- */

async function reloadPlayback(): Promise<void> {
  const current = media.value;
  if (!current) return;
  if (isLive.value) {
    liveFailover.retry();
    return;
  }
  // Caiu no meio: volta no ponto onde estava, não do começo.
  if (contentReady.value) {
    streamError.value = null;
    recovery.retryNow();
    return;
  }
  // Sessão nova: a guardada pode ser a própria que falhou (URL vencida).
  const session = await playback.load(current.id, { fresh: true });
  if (session && videoEl.value) {
    await attachStream(videoEl.value, session.url, session.protocol);
  }
}

/* ---------- Resume local (continuar assistindo) ---------- */

const resumeTarget = ref<number | null>(null);
let resumeApplied = false;

/* ---------- Legendas (só existem se o stream tiver tracks) ---------- */

const hasCaptions = ref(false);
const captionsOn = ref(false);

function checkCaptions(): void {
  const tracks = videoEl.value?.textTracks;
  hasCaptions.value = !!tracks && tracks.length > 0;
}

function toggleCaptions(): void {
  const tracks = videoEl.value?.textTracks;
  if (!tracks || tracks.length === 0) return;

  const enable = !captionsOn.value;
  for (let i = 0; i < tracks.length; i += 1) {
    tracks[i].mode = enable && i === 0 ? 'showing' : 'disabled';
  }
  captionsOn.value = enable;
}

function onLoadedMetadata(): void {
  checkCaptions();
  applyResume();
}

/**
 * Leva o vídeo ao ponto salvo. Tenta no `loadedmetadata` e de novo no 1º quadro:
 * em arquivo cuja duração só chega depois, o metadata vinha sem ela e o vídeo
 * começava do zero (e gravava esse zero por cima do ponto salvo).
 */
function applyResume(): void {
  const video = videoEl.value;
  if (!video || resumeApplied || resumeTarget.value == null) return;
  if (!video.duration) return;
  resumeApplied = true;
  if (Math.abs(video.currentTime - resumeTarget.value) < 1) return;
  video.currentTime = resumeTarget.value;
}

/* ---------- Sessão + attach do stream ---------- */

// Pelo id, não pelo objeto: o detalhe chega duas vezes (payload + refetch) e cada
// disparo pedia outra sessão de playback e religava o stream (2 conexões no provedor).
watch(
  () => media.value?.id,
  async (id) => {
    const value = media.value;
    if (!id || !value) return;

    resetOpening();
    knownDuration.value = 0;
    liveWebFallback = false;
    resumeTarget.value = value.isLive ? null : loadWatchPosition(value.id, value.durationSec);
    resumeApplied = false;
    hasCaptions.value = false;
    captionsOn.value = false;

    const session = await playback.load(value.id);
    if (!session) return;

    await nextTick();
    if (!videoEl.value) return;
    if (isLive.value) await liveFailover.start(session);
    else await attachStream(videoEl.value, session.url, session.protocol);
  },
  { immediate: true },
);

// O <video> só existe depois que a mídia carrega — completa o src se faltar.
watch(
  videoEl,
  (element) => {
    if (!element) return;
    if (!element.src && !isAttached() && playbackSession.value) {
      if (isLive.value) {
        if (!liveFailover.current.value) void liveFailover.start(playbackSession.value);
      } else {
        void attachStream(element, playbackSession.value.url, playbackSession.value.protocol);
      }
    }
  },
  { flush: 'post' },
);

/* ---------- Pausa longa e quedas (filme/série) ---------- */

/** Sessão nova (a URL com token pode ter vencido) e o mesmo ponto do vídeo. */
async function reattachAt(position: number): Promise<boolean> {
  const current = media.value;
  if (!current) return false;
  const session = await playback.load(current.id, { fresh: true });
  if (!session || !videoEl.value || media.value?.id !== current.id) return false;
  streamError.value = null;
  resumeTarget.value = position > 1 ? position : null;
  resumeApplied = false;
  await attachStream(videoEl.value, session.url, session.protocol);
  return true;
}

const recovery = useVodRecovery({
  videoEl,
  enabled: () => !isLive.value && contentReady.value,
  reattach: reattachAt,
  release: () => {
    destroyStreams();
    releaseVideo(videoEl.value);
  },
  onGiveUp: (message) => {
    streamError.value = message;
  },
  report: reportVod,
});
const { frameCanvas } = recovery;
watch(recovery.heldTime, (value) => (heldTime.value = value), { flush: 'sync' });

/** Diagnóstico do player no log da API: `docker logs api-pryma-api | grep vod=`. */
const diagBase = String(useRuntimeConfig().public.apiBaseUrl || '').replace(/\/+$/, '');
function reportVod(fields: Record<string, string>): void {
  const params = new URLSearchParams({ ...fields, m: mediaId, ua: navigator.userAgent.slice(0, 120) });
  void fetch(`${diagBase}/api/v1/health?${params}`, { mode: 'no-cors', keepalive: true }).catch(() => undefined);
}

/** Filme/episódio que nem abriu: uma nova tentativa com sessão nova. */
let startRetried = false;

/**
 * Antes do 1º quadro: o provedor costuma aceitar uma conexão por conta e ainda contar
 * a anterior por uns segundos — a 1ª abertura logo depois de outro vídeo pode ser
 * recusada. Depois de aberto, quem cuida é `useVodRecovery`.
 */
function onVideoError(): void {
  const video = videoEl.value;
  if (!video?.error || isLive.value) return;
  if (contentReady.value) {
    recovery.onError();
    return;
  }
  // Falhou de novo com sessão nova: mostra o erro (senão a marca ficava para sempre).
  if (startRetried) {
    streamError.value = 'Não foi possível abrir este vídeo.';
    return;
  }
  startRetried = true;
  window.setTimeout(() => void reattachAt(resumeTarget.value ?? 0), 2500);
}

/** Com a conexão solta (pausa longa) a busca só move o ponto onde o play religa. */
function seekTo(seconds: number): void {
  if (!recovery.seekParked(seconds)) controls.seek(seconds);
  else playerStore.setProgress(seconds, shownDuration.value);
}

function seekToRatio(ratio: number): void {
  const total = shownDuration.value;
  if (recovery.parked.value && total) seekTo(Math.min(Math.max(ratio, 0), 1) * total);
  else controls.seekToRatio(ratio);
}

/* ---------- Progresso local ---------- */

useProgressPersistence({
  mediaId,
  media: () => media.value,
  videoEl,
  currentTime: () => currentTime.value,
  isPlaying: () => isPlaying.value,
  // Religando, o <video> passa por 0 antes de voltar ao ponto: não grava isso.
  // Antes de chegar ao ponto salvo, o tempo do <video> é o começo: gravar apagaria o ponto.
  skip: () =>
    recovery.recovering.value || recovery.parked.value || (resumeTarget.value != null && !resumeApplied),
});

/* ---------- Velocidade ---------- */

const speed = ref(1);

function setSpeed(rate: number): void {
  speed.value = rate;
  controls.setSpeed(rate);
}


/* ---------- Picture-in-picture (celular) ---------- */

// Tocando: o Home do celular leva o vídeo para a janela flutuante.
const pip = usePictureInPicture({ videoEl, autoEnter: () => isPlaying.value });

/* ---------- Navegação ---------- */

function goBack(): void {
  // Canal live → sempre volta pro TV ao vivo. Veio de lá: desempilha (o
  // `returning` da lista restaura grupo/foco); senão troca no lugar — push
  // deixava o player no histórico e o Voltar seguinte reabria a transmissão.
  if (isLive.value) {
    const back = window.history.state?.back;
    if (typeof back === 'string' && back.startsWith('/browse/tv')) router.back();
    else navigateTo('/browse/tv', { replace: true });
    return;
  }
  if (window.history.state?.back) router.back();
  else navigateTo('/');
}

function toggleList(): void {
  preferences.toggleFavorite(mediaId, media.value ?? undefined);
}

const isFavorite = computed(() => preferences.isFavorite(mediaId));

/* ---------- Próximo episódio (séries) ---------- */

/** Pausado pela pausa automática de episódios: o card de pausa explica o motivo. */
const stillWatching = ref(false);

const { nextEpisode, openNext, upNextVisible, cancelUpNext, onEnded, takeHold } = useNextEpisode(() => media.value, {
  currentTime: () => currentTime.value,
  duration: () => duration.value,
  beforeLeave: () => {
    recovery.stop();
    destroyStreams();
    releaseVideo(videoEl.value);
  },
});

/** Cancelou o card: devolve o foco ao vídeo (←/→ voltam a avançar/voltar 10 s). */
function onCancelUpNext(): void {
  cancelUpNext();
  (document.activeElement as HTMLElement | null)?.blur();
}

/* ---------- Teclado global ---------- */

/** Foco "solto" (nenhum controle do HUD/overlay): o vídeo é o alvo das teclas. */
function focusOnVideo(): boolean {
  const active = document.activeElement;
  return !active || active === document.body || active.tagName === 'VIDEO';
}

/**
 * Controle remoto no player:
 *  - foco solto (HUD escondido ou recém-aberto): ←/→ voltam/avançam 10s e
 *    OK pausa/retoma — ↑/↓ seguem pro motor espacial e entram no HUD;
 *  - foco num botão do HUD: as setas só navegam entre os botões.
 * Registrado no `document` (antes do motor espacial, que escuta no `window`):
 * o preventDefault impede o foco de pular pro HUD junto com o avanço.
 */
function onKeydown(event: KeyboardEvent): void {
  pokeHud();
  if (isEditableTarget(event.target)) return;

  if (event.key === 'f' || event.key === 'F') {
    toggleFill();
    return;
  }

  // Teclas de mídia do controle valem com qualquer foco.
  const mediaKey = mediaKeyOf(event);
  if (mediaKey === 'playPause') {
    event.preventDefault();
    resumeOrToggle();
    return;
  }
  if (mediaKey && !isLive.value) {
    event.preventDefault();
    skipBy(mediaKey === 'fastForward' ? SKIP_SECONDS : -SKIP_SECONDS);
    return;
  }

  if (!focusOnVideo()) return;

  const direction = directionOf(event);
  if (direction === 'left' || direction === 'right') {
    event.preventDefault();
    skipBy(direction === 'right' ? SKIP_SECONDS : -SKIP_SECONDS);
    return;
  }

  if (isOkKey(event)) {
    event.preventDefault();
    resumeOrToggle();
  }
}

/** Ao vivo não pausa — só retoma uma transmissão parada. */
function resumeOrToggle(): void {
  if (recovery.resumeParked()) return;
  if (liveNative.value) {
    if (!isPlaying.value) exo.setPaused(false);
    return;
  }
  if (!isLive.value || !isPlaying.value) controls.toggle();
}

/** Card de pausa: com a conexão solta (pausa longa), religa no ponto guardado. */
function playOrResume(): void {
  if (!recovery.resumeParked()) controls.play();
}

let lastPointerType = '';

function onPointerDown(event: PointerEvent): void {
  lastPointerType = event.pointerType;
  pokeHud();
}

/** Mouse: clique no vídeo pausa/retoma. Toque: só traz o HUD de volta (no pointerdown). */
function onVideoClick(): void {
  if (lastPointerType !== 'touch') resumeOrToggle();
}

onMounted(() => {
  document.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown);
  exo.stop();
  destroyStreams();
  // Solta o decoder antes da tela seguinte pintar: em TV box fraca o decoder
  // preso ao <video> recém-desmontado deixava a home sem memória de vídeo
  // (fundo/cards sem desenhar) até o GC passar.
  releaseVideo(videoEl.value);
});
</script>

<style scoped>
.stage video,
.stage canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  background: #000;
}

.stage--fill video,
.stage--fill canvas {
  object-fit: fill;
}

/* Player nativo: o vídeo está atrás da página; o <video> vazio não pode tapar. */
.stage--native video {
  background: transparent;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
