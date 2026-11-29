<template>
  <div class="tv-safe pb-28 pt-24">
    <BrowseListHeader back-to="/browse/filmes" section-label="Filmes" heading="Sagas" :count="resultLabel" />

    <LoadingState v-if="sagas.isPending.value" message="Carregando sagas…" />

    <ErrorState
      v-else-if="sagas.error.value && !sagas.items.value.length"
      title="Não foi possível carregar as sagas"
      :message="sagas.error.value.message"
      :on-retry="sagas.refresh"
    />

    <EmptyState
      v-else-if="!sagas.items.value.length"
      title="Nenhuma saga encontrada"
      description="Quando o catálogo tiver filmes de uma mesma franquia, eles aparecem aqui."
    />

    <template v-else>
      <div
        class="grid grid-cols-3 gap-3 sm:grid-cols-4 sm:gap-4 md:grid-cols-5 lg:grid-cols-6"
        data-media-grid
        @keydown="onGridKeydown"
      >
        <!-- Mesma estrutura do MediaCard, com o nome sobre a arte: a regra global de proporção
             dos cards transforma altura extra em largura, e a grade estoura a tela. -->
        <NuxtLink
          v-for="saga in sagas.items.value"
          :key="saga.id"
          :to="`/sagas/${saga.id}`"
          class="media-card group relative block w-full overflow-hidden rounded-md border border-line/70 bg-surface transition-[transform,border-color] duration-normal focus-visible:shadow-focus"
          :aria-label="`${saga.name}, ${saga.movieCount} filmes`"
          data-media-card
        >
          <div class="ratio-2x3 relative aspect-[2/3] w-full overflow-hidden bg-elevated">
            <img
              v-if="saga.thumbnailUrl"
              :src="saga.thumbnailUrl"
              alt=""
              loading="lazy"
              decoding="async"
              class="absolute inset-0 h-full w-full object-cover"
            />
            <div class="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/10" />
            <span class="saga-card__count absolute right-2 top-2 rounded-sm px-1.5 py-0.5 text-[0.7rem] font-semibold tabular-nums text-ink">
              {{ saga.movieCount }} filmes
            </span>
            <span class="absolute inset-x-0 bottom-0 truncate p-2.5 text-[0.85rem] font-semibold text-ink">{{ saga.name }}</span>
          </div>
        </NuxtLink>
      </div>

      <div ref="sentinel" class="h-px" aria-hidden="true" />
      <div v-if="sagas.isLoading.value" class="flex justify-center pt-4" role="status">
        <Icon name="svg-spinners:ring-resize" class="h-8 w-8 text-ink-muted" aria-hidden="true" />
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { getRepositories } from '~/repositories';
import type { SagaSummary } from '~/types';

const { onGridKeydown } = useGridNav();

const repository = getRepositories().media;
const sagas = usePaginatedQuery<SagaSummary>((cursor, signal) =>
  repository.listSagas({ cursor, limit: 48 }, { signal }),
);

const resultLabel = computed(() => {
  const total = sagas.total.value;
  return `${total} ${total === 1 ? 'saga' : 'sagas'}`;
});

const sentinel = ref<HTMLElement | null>(null);
useIntersectionObserver(sentinel, (isIntersecting) => {
  if (isIntersecting) void sagas.loadMore();
});

function focusFirstCard(): void {
  if (document.activeElement && document.activeElement !== document.body) return;
  document.querySelector<HTMLElement>('[data-media-grid] [data-media-card]')?.focus({ preventScroll: true });
}
onMounted(focusFirstCard);
watch(() => sagas.items.value.length, () => void nextTick(focusFirstCard));

useHead({ title: 'Pryma — Sagas' });
</script>

<style scoped>
/* Fundo sólido: sem backdrop-filter em TV fraca. */
.saga-card__count {
  background: rgba(0, 0, 0, 0.8);
}
</style>
