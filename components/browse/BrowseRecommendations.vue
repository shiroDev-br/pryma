<template>
  <section v-if="rows.length" data-recommendations class="mt-5 space-y-5" aria-label="Recomendados para você">
    <div v-for="row in rows" :key="row.seedId" data-reco-row>
      <h2 class="mb-2 truncate text-[1rem] font-semibold text-ink">Porque você assistiu {{ row.seedTitle }}</h2>
      <ul class="reco-row" role="list">
        <li v-for="media in row.items" :key="media.id" class="reco-row__item">
          <MediaCard :media="media" />
        </li>
      </ul>
    </div>
  </section>
</template>

<script setup lang="ts">
import { getRepositories } from '~/repositories';
import { getRecentMediaIds } from '~/utils/recentlyWatched';
import { watchedIds } from '~/utils/watchHistory';
import { withListArt } from '~/utils/imageSize';
import type { RecommendationRow } from '~/types';

const props = defineProps<{ type: 'vod' | 'series' }>();

const rows = shallowRef<RecommendationRow[]>([]);
const controller = import.meta.client ? new AbortController() : null;

/** O histórico é do aparelho: sem histórico, nenhuma requisição. */
onMounted(async () => {
  // Quem viu antes do histórico existir só tem o progresso: vale também.
  const seeds = [...new Set([...watchedIds(props.type), ...getRecentMediaIds(props.type)])].slice(0, 12);
  if (!seeds.length) return;
  try {
    const found = await getRepositories().media.recommendations(props.type, seeds, { signal: controller?.signal });
    rows.value = found.map((row) => ({ ...row, items: row.items.map(withListArt) }));
  } catch {
    // Opcional: sem recomendações, a tela segue igual.
  }
});

onBeforeUnmount(() => controller?.abort());
</script>

<style scoped>
.reco-row {
  display: flex;
  overflow-x: auto;
  /* Espaço para o anel de foco não ser cortado pela rolagem. */
  margin: -0.6rem;
  padding: 0.6rem;
  scrollbar-width: none;
}

.reco-row::-webkit-scrollbar {
  display: none;
}

.reco-row__item {
  flex: 0 0 8.6rem;
  min-width: 0;
}

/* Margem, não `gap`: WebView antiga não tem gap em flex. */
.reco-row__item + .reco-row__item {
  margin-left: 0.75rem;
}
</style>
