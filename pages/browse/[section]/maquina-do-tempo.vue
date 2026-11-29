<template>
  <div class="tv-safe pb-28 pt-24">
    <BrowseListHeader
      :back-to="`/browse/${section}`"
      :section-label="sectionDef.label"
      heading="Máquina do tempo"
      :count="resultLabel"
    >
      <!-- Painel de letreiro: só cor e sombra de texto, sem filtro nem animação (TV fraca). -->
      <div
        v-if="decades.length"
        class="time-dial !mt-4 flex flex-wrap gap-2 rounded-lg p-2"
        role="group"
        aria-label="Década"
      >
        <button
          v-for="item in decades"
          :key="item.decade"
          type="button"
          class="time-dial__year h-11 rounded-md px-4 text-[1.1rem] font-bold tabular-nums focus:outline-none focus-visible:shadow-focus"
          :class="{ 'time-dial__year--active': item.decade === decade }"
          :aria-pressed="item.decade === decade"
          :aria-label="`Anos ${item.decade}, ${item.count} títulos`"
          :data-decade="item.decade"
          @click="selectDecade(item.decade)"
        >
          {{ decadeLabel(item.decade) }}
        </button>
      </div>
    </BrowseListHeader>

    <LoadingState v-if="decadesLoading || (decade !== null && list.isPending.value)" message="Ajustando a máquina…" />

    <ErrorState
      v-else-if="decadesError || list.error.value"
      title="Não foi possível carregar esta época"
      :message="decadesError?.message ?? list.error.value?.message ?? ''"
      :on-retry="retry"
    />

    <EmptyState
      v-else-if="!list.items.value.length"
      title="Nada desta época"
      description="Escolha outra década."
    />

    <template v-else>
      <div
        class="grid grid-cols-3 gap-3 sm:grid-cols-4 sm:gap-4 md:grid-cols-5 lg:grid-cols-6"
        data-media-grid
        @keydown="onGridKeydown"
      >
        <MediaCard v-for="media in list.items.value" :key="media.id" :media="media" />
      </div>
      <div ref="sentinel" class="h-px" aria-hidden="true" />
      <div v-if="list.isLoading.value" class="flex justify-center pt-4" role="status">
        <Icon name="svg-spinners:ring-resize" class="h-8 w-8 text-ink-muted" aria-hidden="true" />
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { DEFAULT_PAGE_SIZE } from '~/constants';
import { getRepositories } from '~/repositories';
import type { MediaSummary } from '~/types';

const { onGridKeydown } = useGridNav();
const { section, sectionDef } = useBrowseSection();
const route = useRoute();
const router = useRouter();

const type = sectionDef.type === 'series' ? 'series' : 'vod';
const repository = getRepositories().media;

const { data: decadesData, status, error: decadesError, refresh: refreshDecades } = useAsyncData(
  `decades:${type}`,
  () => repository.listDecades(type),
  { server: false },
);
const decades = computed(() => decadesData.value ?? []);
const decadesLoading = computed(() => status.value === 'pending' || status.value === 'idle');

/** A década vive na URL: o Voltar do filme aberto volta para a mesma época. */
const decade = computed<number | null>(() => {
  const fromUrl = Number(route.query.decada);
  if (decades.value.some((item) => item.decade === fromUrl)) return fromUrl;
  // Primeira visita: a mais antiga com acervo de verdade é mais divertida que 1910.
  const start = decades.value.find((item) => item.count >= 100) ?? decades.value[0];
  return start?.decade ?? null;
});

function selectDecade(value: number): void {
  void router.replace({ query: { ...route.query, decada: String(value) } });
}

function decadeLabel(value: number): string {
  return value >= 2000 ? String(value) : `Anos ${String(value).slice(2)}`;
}

const list = usePaginatedQuery<MediaSummary>(
  (cursor, signal) => {
    // Sem década ainda (a lista delas está chegando): não pede o catálogo inteiro.
    if (decade.value === null) return Promise.resolve({ items: [], nextCursor: null, total: 0 });
    return repository.listMedia(
      { type, decade: decade.value, sort: 'year', limit: DEFAULT_PAGE_SIZE, cursor },
      { signal },
    );
  },
  { resetOn: [decade] },
);

function retry(): void {
  if (decadesError.value) void refreshDecades();
  else void list.refresh();
}

const resultLabel = computed(() => {
  if (decade.value === null) return '';
  const total = list.total.value;
  return `${total} ${total === 1 ? 'título' : 'títulos'}`;
});

const sentinel = ref<HTMLElement | null>(null);
useIntersectionObserver(sentinel, (isIntersecting) => {
  if (isIntersecting) void list.loadMore();
});

// Foco começa na década escolhida: é o primeiro controle da tela.
function focusDial(): void {
  if (document.activeElement && document.activeElement !== document.body) return;
  document.querySelector<HTMLElement>(`[data-decade="${decade.value}"]`)?.focus({ preventScroll: true });
}
onMounted(focusDial);
watch(decades, () => void nextTick(focusDial));

useHead({ title: 'Pryma — Máquina do tempo' });
</script>

<style scoped>
.time-dial {
  background: #120b05;
  border: 0.1rem solid rgba(255, 157, 92, 0.35);
}

.time-dial__year {
  background: transparent;
  color: rgba(255, 183, 120, 0.7);
}

.time-dial__year--active {
  background: #2a1608;
  color: #ffb778;
  text-shadow: 0 0 0.5rem rgba(255, 157, 92, 0.75);
}
</style>
