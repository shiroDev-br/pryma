<template>
  <div class="tv-safe pb-28 pt-24">
    <LoadingState v-if="isLoading" message="Carregando saga…" />

    <ErrorState
      v-else-if="error || !saga"
      title="Não foi possível carregar esta saga"
      :message="error?.message ?? ''"
      :on-retry="refresh"
    />

    <template v-else>
      <BrowseListHeader
        back-to="/sagas"
        section-label="Sagas"
        :heading="saga.name"
        :count="`${saga.items.length} filmes`"
      >
        <NuxtLink
          v-if="next"
          ref="continueEl"
          :to="detailHref(next)"
          class="!mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-blue-dark px-6 text-[0.9rem] font-semibold text-ink focus:outline-none focus-visible:shadow-focus"
        >
          <Icon name="material-symbols:play-arrow-rounded" class="h-5 w-5" aria-hidden="true" />
          {{ actionLabel }}: {{ next.title }}
        </NuxtLink>
      </BrowseListHeader>

      <ol
        class="grid grid-cols-3 gap-3 sm:grid-cols-4 sm:gap-4 md:grid-cols-5 lg:grid-cols-6"
        data-media-grid
        @keydown="onGridKeydown"
      >
        <li v-for="(media, index) in saga.items" :key="media.id" class="relative min-w-0">
          <MediaCard :media="media" />
          <span class="saga-order absolute left-1.5 top-1.5 grid h-7 min-w-[1.75rem] place-items-center rounded-full px-1.5 text-[0.75rem] font-bold tabular-nums text-ink" aria-hidden="true">
            {{ index + 1 }}
          </span>
        </li>
      </ol>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue';
import { getRepositories } from '~/repositories';
import { detailHref } from '~/utils/media';
import { loadWatchPositions } from '~/utils/watchProgress';

const { onGridKeydown } = useGridNav();

definePageMeta({ key: (route) => route.path });

const route = useRoute();
const sagaId = String(route.params.id ?? '');

const { data: saga, status, error, refresh } = useAsyncData(
  `saga:${sagaId}`,
  () => getRepositories().media.getSaga(sagaId),
  { server: false },
);
const isLoading = computed(() => status.value === 'pending' || status.value === 'idle');

/** Depois do último filme com progresso neste aparelho; do começo se nenhum tiver. */
const lastWatchedIndex = computed(() => {
  const items = saga.value?.items ?? [];
  const positions = import.meta.client ? loadWatchPositions() : {};
  return items.reduce((last, item, index) => (positions[item.id] ? index : last), -1);
});
const actionLabel = computed(() => {
  const last = lastWatchedIndex.value;
  if (last < 0) return 'Começar';
  return last + 1 < (saga.value?.items.length ?? 0) ? 'Continuar' : 'Ver de novo';
});
const next = computed(() => {
  const items = saga.value?.items ?? [];
  return items[lastWatchedIndex.value + 1] ?? items[0] ?? null;
});

const continueEl = ref<ComponentPublicInstance | null>(null);
watch(continueEl, async (link) => {
  if (!link) return;
  await nextTick();
  (link.$el as HTMLElement | undefined)?.focus({ preventScroll: true });
});

useHead({ title: computed(() => `Pryma — ${saga.value?.name ?? 'Saga'}`) });
</script>

<style scoped>
.saga-order {
  background: rgba(0, 0, 0, 0.8);
  pointer-events: none;
}
</style>
