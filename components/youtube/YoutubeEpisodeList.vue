<template>
  <aside ref="rootEl" class="yt-episodes" :aria-label="`Episódios de ${title}`">
    <header class="yt-episodes__header">
      <h3 class="yt-episodes__title">Episódios</h3>
      <span v-if="items.length" class="yt-episodes__count tabular-nums">{{ items.length }}{{ hasNext ? '+' : '' }}</span>
    </header>

    <div v-if="isPending" class="yt-episodes__status" role="status">
      <Icon name="svg-spinners:ring-resize" class="h-8 w-8" aria-hidden="true" />
    </div>

    <div v-else-if="error && !items.length" class="yt-episodes__status" role="alert">
      <p>{{ error.message }}</p>
      <button type="button" class="yt-episodes__retry" data-nav="yt-episodes-retry" @click="refresh">Tentar novamente</button>
    </div>

    <ul v-else ref="listEl" class="yt-episodes__list rail-scroll" role="list">
      <li v-for="(video, index) in items" :key="video.videoId">
        <button
          type="button"
          class="yt-episode"
          :class="{ 'yt-episode--active': video.videoId === activeId }"
          :aria-current="video.videoId === activeId ? 'true' : undefined"
          :data-nav="`yt-episode-${video.videoId}`"
          :data-episode="video.videoId"
          @click="emit('pick', video.videoId)"
        >
          <span class="yt-episode__thumb">
            <img :src="thumbOf(video.videoId)" alt="" loading="lazy" decoding="async" />
            <span v-if="video.durationSec" class="yt-episode__duration tabular-nums">{{ formatDuration(video.durationSec) }}</span>
          </span>
          <span class="yt-episode__title">
            <span class="yt-episode__number tabular-nums">{{ index + 1 }}.</span>
            {{ video.title }}
          </span>
        </button>
      </li>
      <li v-if="hasNext && !error" ref="sentinelEl" class="yt-episodes__sentinel" aria-hidden="true" />
    </ul>
  </aside>
</template>

<script setup lang="ts">
import { getRepositories } from '~/repositories';
import { usePaginatedQuery } from '~/composables/usePaginatedQuery';
import { formatDuration } from '~/utils/format';
import type { YoutubeVideo } from '~/types';

const props = defineProps<{
  playlistId: string;
  title: string;
  /** Vídeo tocando agora. */
  activeId: string;
}>();

const emit = defineEmits<{ pick: [videoId: string] }>();

const repository = getRepositories().youtube;
const { items, error, hasNext, isPending, refresh, loadMore } = usePaginatedQuery<YoutubeVideo>(
  (cursor, signal) => repository.playlist({ playlistId: props.playlistId, cursor }, { signal }),
  { immediate: true },
);

function thumbOf(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
}

const rootEl = ref<HTMLElement | null>(null);
const listEl = ref<HTMLElement | null>(null);
const sentinelEl = ref<HTMLElement | null>(null);

/** Episódio que começou (próximo automático, por exemplo) aparece na lista, sem roubar o foco. */
function revealActive(): void {
  const list = listEl.value;
  const row = list?.querySelector<HTMLElement>(`[data-episode="${CSS.escape(props.activeId)}"]`);
  if (!list || !row) return;
  const listRect = list.getBoundingClientRect();
  const rowRect = row.getBoundingClientRect();
  if (rowRect.top < listRect.top) list.scrollTop -= listRect.top - rowRect.top;
  else if (rowRect.bottom > listRect.bottom) list.scrollTop += rowRect.bottom - listRect.bottom;
}

watch([() => props.activeId, () => items.value.length], () => void nextTick(revealActive));

let observer: IntersectionObserver | null = null;

watch(sentinelEl, (el) => {
  observer?.disconnect();
  observer = null;
  if (!el || typeof IntersectionObserver === 'undefined') return;
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadMore();
    },
    { root: listEl.value, rootMargin: '300px 0px' },
  );
  observer.observe(el);
});

onBeforeUnmount(() => observer?.disconnect());
</script>

<style scoped>
.yt-episodes {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 22rem;
  min-height: 0;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 0.75rem;
  background: rgba(255, 255, 255, 0.03);
}

.yt-episodes__header {
  display: flex;
  flex-shrink: 0;
  align-items: baseline;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.yt-episodes__title {
  font-size: 1rem;
  font-weight: 700;
}

.yt-episodes__count {
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.6);
}

.yt-episodes__status {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  text-align: center;
  font-size: 0.85rem;
  color: rgba(255, 255, 255, 0.7);
}

.yt-episodes__retry {
  margin-top: 0.75rem;
  padding: 0.5rem 1rem;
  border: none;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  font-weight: 600;
}

.yt-episodes__list {
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 0.4rem;
  overflow-y: auto;
  list-style: none;
}

.yt-episode {
  display: flex;
  align-items: flex-start;
  width: 100%;
  padding: 0.4rem;
  border: none;
  border-radius: 0.5rem;
  background: none;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.yt-episode--active {
  background: rgba(255, 0, 51, 0.2);
}

.yt-episode:focus {
  outline: 3px solid #ff0033;
  outline-offset: -3px;
}

.yt-episode__thumb {
  position: relative;
  display: block;
  flex-shrink: 0;
  width: 7rem;
  height: 3.94rem;
  overflow: hidden;
  border-radius: 0.35rem;
  background: #222;
}

.yt-episode__thumb img {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.yt-episode__duration {
  position: absolute;
  right: 0.2rem;
  bottom: 0.2rem;
  padding: 0 0.25rem;
  border-radius: 0.2rem;
  background: rgba(0, 0, 0, 0.8);
  font-size: 0.68rem;
}

.yt-episode__title {
  display: -webkit-box;
  min-width: 0;
  margin-left: 0.6rem;
  overflow: hidden;
  font-size: 0.85rem;
  line-height: 1.3;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.yt-episode__number {
  color: rgba(255, 255, 255, 0.55);
}

.yt-episodes__sentinel {
  height: 1px;
}

@media (max-width: 640px) and (orientation: portrait) {
  .yt-episodes {
    flex: 1;
    width: auto;
    min-height: 12rem;
  }
}
</style>
