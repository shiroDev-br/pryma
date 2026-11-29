<template>
  <GameShell title="Memória" :score="moves" :best="best" score-label="Jogadas" hint="Vire duas cartas iguais. Menos jogadas é melhor.">
    <div class="board relative">
      <div class="board__grid">
        <button
          v-for="card in deck"
          :key="card.id"
          type="button"
          class="memory-card rounded-lg text-[2rem] focus:outline-none focus-visible:shadow-focus"
          :class="{ 'memory-card--open': isOpen(card), 'memory-card--matched': card.matched }"
          :aria-label="isOpen(card) ? card.symbol : 'Carta virada'"
          :data-memory-card="card.id"
          @click="flip(card)"
        >
          <span v-if="isOpen(card)" aria-hidden="true">{{ card.symbol }}</span>
        </button>
      </div>
      <GameOverlay v-if="finished" title="Você achou todos!" :detail="`Em ${moves} jogadas`" @again="restart" />
    </div>
  </GameShell>
</template>

<script setup lang="ts">
import { loadBestScore, saveBestScore } from '~/utils/games/bestScore';
import { playSound } from '~/utils/games/sound';
import { createDeck, type MemoryCard } from '~/utils/games/memory';

definePageMeta({ layout: 'arcade' });

const GAME = 'memoria';
const MISMATCH_MS = 800;

const deck = ref<MemoryCard[]>([]);
const open = ref<number[]>([]);
const moves = ref(0);
const best = ref(0);
const finished = computed(() => deck.value.length > 0 && deck.value.every((card) => card.matched));

let timer: ReturnType<typeof setTimeout> | null = null;

function isOpen(card: MemoryCard): boolean {
  return card.matched || open.value.includes(card.id);
}

function closeOpen(): void {
  timer = null;
  open.value = [];
}

function flip(card: MemoryCard): void {
  if (card.matched || open.value.includes(card.id)) return;
  // Tocou outra carta com o par errado à mostra: fecha já e não faz esperar.
  if (timer) {
    clearTimeout(timer);
    closeOpen();
  }
  open.value = [...open.value, card.id];
  if (open.value.length < 2) {
    playSound('flip');
    return;
  }

  moves.value += 1;
  const [first, second] = open.value.map((id) => deck.value.find((item) => item.id === id)!);
  if (first!.symbol !== second!.symbol) {
    playSound('miss');
    timer = setTimeout(closeOpen, MISMATCH_MS);
    return;
  }
  first!.matched = true;
  second!.matched = true;
  open.value = [];
  playSound(finished.value ? 'win' : 'match');
  if (finished.value && (!best.value || moves.value < best.value)) {
    best.value = moves.value;
    saveBestScore(GAME, moves.value);
  }
}

async function restart(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  open.value = [];
  moves.value = 0;
  deck.value = createDeck();
  await nextTick();
  document.querySelector<HTMLElement>('[data-memory-card]')?.focus({ preventScroll: true });
}

onMounted(() => {
  best.value = loadBestScore(GAME);
  void restart();
});

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
});

useHead({ title: 'Pryma — Memória' });
</script>

<style scoped>
.board {
  width: 30rem;
  max-width: 100%;
}

.board__grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  grid-template-rows: repeat(4, 5.2rem);
  grid-gap: 0.5rem;
}

.memory-card {
  background: var(--color-blue-dark);
  color: #fff;
}

.memory-card--open {
  background: var(--color-blue);
}

.memory-card--matched {
  background: var(--color-surface-elevated);
}
</style>
