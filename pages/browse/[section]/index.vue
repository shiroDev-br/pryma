<template>
  <!-- TV ao Vivo: tela única de canais (abas + lista + prévia). Filmes/Séries seguem com o trilho de categorias. -->
  <LiveChannelsScreen v-if="section === 'tv'" />

  <div v-else ref="root" class="tv-safe pb-10 pt-24" @keydown="onKeydown">
    <h1 class="sr-only">{{ sectionDef.label }} — escolha uma categoria</h1>

    <LoadingState v-if="categories.isLoading.value" message="Carregando categorias…" />

    <ErrorState
      v-else-if="categories.error.value"
      title="Não foi possível carregar as categorias"
      :message="categories.error.value.message"
      :on-retry="categories.refresh"
    />

    <EmptyState
      v-else-if="sectionDef.type === 'live' && sectionCategories.length === 0"
      title="Nenhuma categoria disponível"
      description="Assim que o catálogo for atualizado, as categorias aparecem aqui."
    />

    <!-- Trilho horizontal: 2 fileiras lado a lado, rolagem lateral / setas do teclado e do controle. -->
    <div v-else class="relative">
      <ul
        ref="rail"
        class="category-rail -mx-3 px-3 py-3"
        role="list"
        aria-label="Categorias"
        @scroll.passive="updateEdges"
        @wheel="onWheel"
      >
        <li v-if="sectionDef.type !== 'live'" class="min-w-0">
          <CategorySearchCard
            data-category-card
            :type="sectionDef.type === 'series' ? 'series' : 'vod'"
            :label="sectionDef.type === 'series' ? 'Séries' : 'Filmes'"
          />
        </li>

        <!-- Card "Todos" — a seção inteira numa lista só, sem dividir por categoria. -->
        <li v-if="sectionDef.type !== 'live'" class="min-w-0">
          <CategoryCard
            data-category-card
            :category="allCategory"
            :to="`/browse/${section}/${ALL_CATEGORY_SLUG}`"
          />
        </li>

        <!-- Card "Favoritos" — só filmes/séries; sempre visível (vazio explica como favoritar). -->
        <li v-if="sectionDef.type !== 'live'" class="min-w-0">
          <CategoryShortcut
            :to="`/browse/${section}/favoritos`"
            title="Favoritos"
            :hint="sectionDef.type === 'series' ? 'Suas séries marcadas' : 'Seus filmes marcados'"
            icon="material-symbols:star-rounded"
            icon-class="text-[#ffc94d]"
            tint="from-[#ffc94d]/20 to-blue/10"
          />
        </li>

        <!-- Card "Continuar assistindo" — só filmes/séries, só se houver progresso local. -->
        <li v-if="sectionDef.type !== 'live' && hasRecents" class="min-w-0">
          <CategoryShortcut
            :to="`/browse/${section}/${RECENTS_SLUG}`"
            title="Continuar assistindo"
            hint="Filmes e séries recentes"
            icon="material-symbols:history-rounded"
            icon-class="text-blue-light"
            tint="from-blue-dark/40 to-blue/10"
          />
        </li>

        <li v-if="sectionDef.type === 'vod'" class="min-w-0">
          <CategoryShortcut
            to="/sagas"
            title="Sagas"
            hint="Franquias na ordem"
            icon="material-symbols:video-library-rounded"
            icon-class="text-accent-light"
            tint="from-accent-light/20 to-blue/10"
          />
        </li>

        <li v-if="sectionDef.type !== 'live'" class="min-w-0">
          <CategoryShortcut
            :to="`/browse/${section}/maquina-do-tempo`"
            title="Máquina do tempo"
            hint="Viaje por década"
            icon="material-symbols:history-toggle-off-rounded"
            icon-class="text-[#ff9d5c]"
            tint="from-[#ff9d5c]/20 to-blue/10"
          />
        </li>

        <li
          v-for="category in sectionCategories"
          :key="category.id"
          class="min-w-0"
          @click.capture="onCategoryClick($event, category)"
        >
          <CategoryCard
            data-category-card
            :category="category"
            :to="`/browse/${section}/${category.slug}`"
          />
        </li>
      </ul>

      <button
        v-show="canScrollLeft"
        type="button"
        class="rail-arrow left-0"
        aria-label="Categorias anteriores"
        @click="scrollByPage(-1)"
      >
        <Icon name="material-symbols:chevron-left-rounded" class="h-7 w-7" aria-hidden="true" />
      </button>
      <button
        v-show="canScrollRight"
        type="button"
        class="rail-arrow right-0"
        aria-label="Próximas categorias"
        @click="scrollByPage(1)"
      >
        <Icon name="material-symbols:chevron-right-rounded" class="h-7 w-7" aria-hidden="true" />
      </button>
    </div>

    <BrowseRecommendations v-if="sectionDef.type !== 'live'" :type="sectionDef.type === 'series' ? 'series' : 'vod'" />

    <BrowseHighlights data-highlights :section="section" class="mt-5 lg:mt-6" />
  </div>
</template>

<script setup lang="ts">
import { isAdultCategory } from '~/utils/adult';
import { ALL_CATEGORY_SLUG } from '~/utils/categorySections';
import type { Category } from '~/types';
import { RECENTS_SLUG, hasRecentProgress } from '~/utils/recentlyWatched';
import { directionOf } from '~/utils/remoteKeys';

/** Troca de seção (/browse/filmes → /browse/series) remonta a página com a seção nova.
 *  Só o caminho: `?full=1` (prévia da TV em tela cheia) não pode remontar a tela. */
definePageMeta({ key: (route) => route.path });

const { section, sectionDef } = useBrowseSection();
const { categories, sectionCategories, regularCount } = useSectionCategories(section);
const adultLock = useAdultLock();

/** Categoria adulta: a captura segura o link até a senha ser aceita. */
async function onCategoryClick(event: MouseEvent, category: Category): Promise<void> {
  if (!isAdultCategory(category.slug)) return;
  event.preventDefault();
  if (await adultLock.requestUnlock()) await navigateTo(`/browse/${section}/${category.slug}`);
}

/** Card "Todos": soma das categorias da seção, sem a adulta. */
const allCategory = computed<Category>(() => ({
  id: '__todos__',
  name: section === 'series' ? 'Todas as séries' : 'Todos os filmes',
  slug: ALL_CATEGORY_SLUG,
  itemCount: regularCount.value,
  type: sectionDef.type,
}));

/** Mostra o card "Continuar assistindo" só se houver progresso local (client-side). */
const hasRecents = ref(false);
onMounted(() => {
  hasRecents.value = hasRecentProgress();
});

useHead({ title: computed(() => `Pryma — ${sectionDef.label}`) });

/* ── Trilho horizontal ─────────────────────────────────────────────────── */

/** Fileiras do trilho (precisa bater com `grid-template-rows` no CSS abaixo). */
const ROWS = 2;

const root = ref<HTMLElement | null>(null);
const rail = ref<HTMLElement | null>(null);
const canScrollLeft = ref(false);
const canScrollRight = ref(false);
let lastIndex = 0;
let focusedOnce = false;

function cards(): HTMLElement[] {
  return Array.from(rail.value?.querySelectorAll<HTMLElement>('[data-category-card]') ?? []);
}

function updateEdges(): void {
  const element = rail.value;
  if (!element) return;
  const max = element.scrollWidth - element.clientWidth;
  canScrollLeft.value = element.scrollLeft > 4;
  canScrollRight.value = element.scrollLeft < max - 4;
}

function scrollByPage(direction: 1 | -1): void {
  const element = rail.value;
  if (!element) return;
  element.scrollBy({ left: direction * element.clientWidth * 0.9, behavior: 'smooth' });
}

/** Roda do mouse vira rolagem lateral (o trilho é horizontal). */
function onWheel(event: WheelEvent): void {
  const element = rail.value;
  if (!element || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;

  const max = element.scrollWidth - element.clientWidth;
  if (max <= 0) return;
  const atStart = element.scrollLeft <= 0 && event.deltaY < 0;
  const atEnd = element.scrollLeft >= max - 1 && event.deltaY > 0;
  if (atStart || atEnd) return;

  event.preventDefault();
  element.scrollLeft += event.deltaY;
}

/** Colunas visíveis do trilho (`--cols` no CSS: 2 em retrato, 5 em landscape). */
function visibleColumns(): number {
  const element = rail.value;
  if (!element) return 1;
  return Math.max(1, Number.parseInt(getComputedStyle(element).getPropertyValue('--cols'), 10) || 1);
}

/**
 * Trilho em páginas fixas (como a home): o foco anda pelos cards sem mexer na
 * tela e, ao passar da borda, o trilho salta uma página inteira de uma vez.
 * Antes cada seta rolava suave uma coluna — na TV a rolagem constante engasgava.
 */
function showPageOf(index: number): void {
  const element = rail.value;
  const list = cards();
  const card = list[index]?.closest('li');
  if (!element || !card) return;
  const box = element.getBoundingClientRect();
  const rect = card.getBoundingClientRect();
  if (rect.left >= box.left - 1 && rect.right <= box.right + 1) return;
  const cols = visibleColumns();
  const pageStart = Math.floor(Math.floor(index / ROWS) / cols) * cols * ROWS;
  const anchor = list[pageStart]?.closest('li');
  if (!anchor) return;
  const padding = Number.parseFloat(getComputedStyle(element).paddingLeft) || 0;
  const delta = anchor.getBoundingClientRect().left - element.getBoundingClientRect().left - padding;
  if (Math.abs(delta) > 1) element.scrollLeft += delta;
}

function focusCard(index: number): void {
  const target = cards()[index];
  if (!target) return;
  lastIndex = index;
  target.focus({ preventScroll: true });
  showPageOf(index);
  // Card no fim da página pode estar abaixo da dobra: só a rolagem vertical, sem animação.
  target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
}

/** Abaixo dos cards vêm as recomendações, quando existem; senão, a faixa inferior. */
function focusBelowRail(): void {
  root.value
    ?.querySelector<HTMLElement>('[data-recommendations] a, [data-highlights] a, [data-highlights] button')
    ?.focus();
}

function focusLastRecommendationRow(): boolean {
  const rows = root.value?.querySelectorAll<HTMLElement>('[data-reco-row]');
  const link = rows?.[rows.length - 1]?.querySelector<HTMLElement>('a');
  link?.focus();
  return !!link;
}

/** Navegação 2D por setas (teclado / controle remoto): ←→ colunas, ↑↓ fileiras e faixa inferior. */
function onKeydown(event: KeyboardEvent): void {
  const direction = directionOf(event);
  if (!direction) return;

  const target = event.target as HTMLElement | null;
  if (!target) return;

  // Vindo da faixa inferior: ↑ volta para o último card focado.
  if (target.closest('[data-highlights]')) {
    if (direction === 'up') {
      event.preventDefault();
      if (!focusLastRecommendationRow()) focusCard(lastIndex);
    }
    return;
  }

  // ↑ na 1ª fileira de recomendações volta aos cards; o resto fica com o motor global.
  const recoRow = target.closest('[data-reco-row]');
  if (recoRow) {
    if (direction === 'up' && recoRow === root.value?.querySelector('[data-reco-row]')) {
      event.preventDefault();
      focusCard(lastIndex);
    }
    return;
  }

  const list = cards();
  const current = target.closest<HTMLElement>('[data-category-card]');
  const index = current ? list.indexOf(current) : -1;
  if (index < 0) return;

  let next = index;
  if (direction === 'right') next = Math.min(index + ROWS, list.length - 1);
  else if (direction === 'left') next = index - ROWS;
  else if (direction === 'up') next = index % ROWS > 0 ? index - 1 : -1;
  else if (index % ROWS < ROWS - 1 && index + 1 < list.length) next = index + 1;
  else {
    event.preventDefault();
    lastIndex = index;
    focusBelowRail();
    return;
  }

  // ↑ na fileira de cima: o motor global sobe pro header (sino, menu, logo).
  if (direction === 'up' && next < 0) return;
  event.preventDefault();
  if (next < 0 || next === index) return;
  focusCard(next);
}

function focusFirstCard(): void {
  if (focusedOnce || cards().length === 0) return;
  focusedOnce = true;
  cards()[0]?.focus({ preventScroll: true });
}

// Pelo fim do carregamento também: seção sem categoria nenhuma ainda tem os atalhos para focar.
watch(
  [() => sectionCategories.value.length, categories.isLoading],
  async () => {
    await nextTick();
    updateEdges();
    focusFirstCard();
  },
);

onMounted(() => {
  updateEdges();
  focusFirstCard();
  window.addEventListener('resize', updateEdges);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', updateEdges);
});
</script>

<style scoped>
/* 2 fileiras × N colunas; as colunas visíveis dependem da largura (cards grandes). */
.category-rail {
  --cols: 2;
  --gap: 0.875rem;
  display: grid;
  grid-template-rows: repeat(2, auto);
  grid-auto-flow: column;
  grid-auto-columns: calc((100% - (var(--cols) - 1) * var(--gap)) / var(--cols));
  gap: var(--gap);
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-snap-type: x proximity;
  scroll-padding-inline: 0.75rem;
  /* Salto de página instantâneo (a rolagem suave é só das setas do mouse). */
  scroll-behavior: auto;
  scrollbar-width: none;
}

.category-rail::-webkit-scrollbar {
  display: none;
}

.category-rail > li {
  scroll-snap-align: start;
}

/* Landscape = canvas 1440×810 escalado: 5 colunas (o estado do notebook). */
@media (orientation: landscape) {
  .category-rail {
    --cols: 5;
    --gap: 1.5rem;
  }
}

.rail-arrow {
  position: absolute;
  top: 50%;
  z-index: 10;
  display: flex;
  height: 3rem;
  width: 3rem;
  transform: translateY(-50%);
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(var(--color-bg-rgb), 0.92);
  color: #fff;
  transition: background-color 160ms ease, border-color 160ms ease;
}

.rail-arrow:hover {
  border-color: var(--color-accent);
  background: rgba(10, 31, 69, 0.95);
}
</style>
