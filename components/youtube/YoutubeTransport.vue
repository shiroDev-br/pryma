<template>
  <div class="yt-transport">
    <button type="button" class="yt-transport__btn" aria-label="Voltar 10 segundos" data-nav="yt-rewind" :disabled="!seekable" @click="skipBy(-10)">
      <Icon name="material-symbols:replay-10-rounded" class="h-6 w-6" aria-hidden="true" />
    </button>
    <button type="button" class="yt-transport__btn" aria-label="Avançar 10 segundos" data-nav="yt-forward" :disabled="!seekable" @click="skipBy(10)">
      <Icon name="material-symbols:forward-10-rounded" class="h-6 w-6" aria-hidden="true" />
    </button>

    <span class="yt-transport__time tabular-nums">{{ formatClock(displayTime) }}</span>
    <div class="yt-transport__track" aria-hidden="true" @pointerdown="seekFromPointer">
      <div class="yt-transport__fill" :style="{ width: `${progress}%` }" />
    </div>
    <span class="yt-transport__time tabular-nums">{{ formatClock(duration) }}</span>

    <span v-if="badgeVisible" class="yt-transport__badge tabular-nums" role="status">{{ label }}</span>
    <span v-else-if="captionsMissing" class="yt-transport__note" role="status">Sem legenda neste vídeo</span>

    <button
      type="button"
      class="yt-transport__quality tabular-nums"
      :aria-label="`Qualidade do vídeo: ${qualityLabel}. Toque para trocar`"
      data-nav="yt-quality"
      @click="player.cycleQuality()"
    >
      <Icon name="material-symbols:high-quality-rounded" class="h-5 w-5" aria-hidden="true" />
      {{ qualityLabel }}
    </button>

    <button
      type="button"
      class="yt-transport__btn"
      :class="{ 'yt-transport__btn--on': captionsOn }"
      :aria-label="captionsOn ? 'Desligar legendas' : 'Ligar legendas'"
      :aria-pressed="captionsOn"
      data-nav="yt-captions"
      @click="player.toggleCaptions()"
    >
      <Icon
        :name="captionsOn ? 'material-symbols:closed-caption-rounded' : 'material-symbols:closed-caption-disabled-rounded'"
        class="h-6 w-6"
        aria-hidden="true"
      />
    </button>
  </div>
</template>

<script setup lang="ts">
import { useSkipBurst } from '~/composables/useSkipBurst';
import type { YoutubePlayerHandle } from '~/composables/useYoutubePlayer';
import { directionOf } from '~/utils/remoteKeys';

/**
 * Avançar/voltar e legendas dos players do YouTube (YouTube, Infantis, Música, MTV).
 * Os controles nativos ficam dentro do iframe, onde o D-pad não chega.
 */
const props = defineProps<{ player: YoutubePlayerHandle }>();

const currentTime = ref(0);
const duration = ref(0);
const { captionsOn, captionsAvailable } = props.player;
const { quality, actualQuality } = props.player;

const ACTUAL_LABELS: Record<string, string> = {
  hd2160: '4K',
  hd1440: '1440p',
  hd1080: '1080p',
  hd720: '720p',
  large: '480p',
  medium: '360p',
  small: '240p',
  tiny: '144p',
};
/** Pedido à esquerda, entregue entre parênteses: o YouTube pode dar menos, se a rede não aguentar. */
const qualityLabel = computed(() => {
  const actual = ACTUAL_LABELS[actualQuality.value];
  if (quality.value === 'auto') return actual ? `Auto (${actual})` : 'Auto';
  const wanted = `${quality.value}p`;
  return actual && actual !== wanted ? `${wanted} (${actual})` : wanted;
});

const seekable = computed(() => duration.value > 0);
const captionsMissing = computed(() => captionsOn.value && captionsAvailable.value === false);

const { skipBy, displayTime, label, badgeVisible } = useSkipBurst({
  currentTime,
  duration,
  seek: (seconds) => props.player.seekTo(seconds),
});

const progress = computed(() => (duration.value > 0 ? Math.min(100, (displayTime.value / duration.value) * 100) : 0));

function formatClock(seconds: number): string {
  const total = Math.max(0, Math.trunc(seconds || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

function seekFromPointer(event: PointerEvent): void {
  if (!seekable.value) return;
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  props.player.seekTo(((event.clientX - rect.left) / rect.width) * duration.value);
}

/** Em tela cheia a barra some: ←/→ do controle avançam direto. */
function onFullscreenKey(event: KeyboardEvent): void {
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  if (!(doc.fullscreenElement ?? doc.webkitFullscreenElement)) return;
  const direction = directionOf(event);
  if (direction !== 'left' && direction !== 'right') return;
  event.preventDefault();
  event.stopImmediatePropagation();
  skipBy(direction === 'left' ? -10 : 10);
}

let timer: ReturnType<typeof setInterval> | undefined;

function sync(): void {
  currentTime.value = props.player.currentTime();
  duration.value = props.player.duration();
}

onMounted(() => {
  timer = setInterval(sync, 500);
  window.addEventListener('keydown', onFullscreenKey, true);
});

onBeforeUnmount(() => {
  clearInterval(timer);
  window.removeEventListener('keydown', onFullscreenKey, true);
});
</script>

<style scoped>
.yt-transport__quality {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  gap: 0.3rem;
  height: 2.5rem;
  padding: 0 0.75rem;
  border: none;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  font-size: 0.8rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.yt-transport__quality:hover {
  background: rgba(255, 255, 255, 0.22);
}

.yt-transport__quality:focus-visible {
  outline: 3px solid #ff0033;
  outline-offset: 2px;
}

.yt-transport {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-shrink: 0;
}

.yt-transport__btn {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  border: none;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  cursor: pointer;
}

.yt-transport__btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.yt-transport__btn--on {
  background: #fff;
  color: #000;
}

.yt-transport__btn:focus {
  outline: 3px solid #fff;
  outline-offset: 2px;
}

.yt-transport__time {
  flex-shrink: 0;
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.7);
}

.yt-transport__track {
  flex: 1;
  min-width: 3rem;
  height: 0.4rem;
  overflow: hidden;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.18);
  cursor: pointer;
  touch-action: none;
}

.yt-transport__fill {
  height: 100%;
  background: #ff0033;
}

.yt-transport__badge,
.yt-transport__note {
  flex-shrink: 0;
  font-size: 0.8rem;
  font-weight: 600;
  color: #fff;
}

.yt-transport__note {
  font-weight: 500;
  color: rgba(255, 255, 255, 0.7);
}

/* Celular em pé: qualidade e legenda descem para outra linha em vez de sair da tela. */
@media (orientation: portrait) {
  .yt-transport {
    flex-wrap: wrap;
    row-gap: 0.5rem;
  }

  .yt-transport__track {
    flex-basis: 4rem;
  }
}
</style>
