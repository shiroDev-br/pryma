<template>
  <GameShell title="2048" :score="score" :best="best" :hint="hint">
    <div ref="boardEl" class="board relative rounded-lg p-1.5">
      <div class="board__grid" aria-live="off">
        <div v-for="(value, index) in board" :key="index" class="tile" :class="tileClass(value)">
          {{ value || '' }}
        </div>
      </div>
      <GameOverlay
        v-if="over"
        :title="won ? 'Você chegou lá!' : 'Sem jogadas'"
        :detail="`Você fez ${score} pontos`"
        @again="restart"
      />
    </div>
  </GameShell>
</template>

<script setup lang="ts">
import { canMove, create2048, move, spawn } from '~/utils/games/game2048';
import { loadBestScore, saveBestScore } from '~/utils/games/bestScore';
import { playSound } from '~/utils/games/sound';
import type { SpatialDirection } from '~/utils/spatial';

definePageMeta({ layout: 'arcade' });

const GAME = '2048';

const boardEl = ref<HTMLElement | null>(null);
// Começa vazio: o sorteio no servidor não bateria com o do cliente na hidratação.
const board = shallowRef<number[]>(new Array<number>(16).fill(0));
const score = ref(0);
const best = ref(0);
const over = ref(false);
const won = ref(false);
const portrait = usePortraitPhone();
const hint = computed(() => (portrait.value ? 'Deslize para juntar as peças.' : 'Use as setas para juntar as peças.'));

function finish(): void {
  over.value = true;
  playSound(won.value ? 'win' : 'death');
  if (score.value > best.value) {
    best.value = score.value;
    saveBestScore(GAME, score.value);
  }
}

function play(direction: SpatialDirection): void {
  const result = move(board.value, direction);
  if (!result.moved) return;
  playSound(result.gained ? 'merge' : 'slide');
  board.value = spawn(result.board);
  score.value += result.gained;
  if (score.value > best.value) {
    best.value = score.value;
    saveBestScore(GAME, score.value);
  }
  if (!won.value && board.value.includes(2048)) {
    won.value = true;
    finish();
    return;
  }
  if (!canMove(board.value)) finish();
}

function restart(): void {
  board.value = create2048();
  score.value = 0;
  over.value = false;
  won.value = false;
}

function tileClass(value: number): string {
  return value ? `tile--${Math.min(value, 4096)}` : '';
}

useGameControls(() => boardEl.value, play, () => !over.value);

onMounted(() => {
  best.value = loadBestScore(GAME);
  restart();
});

useHead({ title: 'Pryma — 2048' });
</script>

<style scoped>
.board {
  width: 26rem;
  max-width: 100%;
  background: #06142d;
}

.board__grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  grid-template-rows: repeat(4, 6rem);
  grid-gap: 0.4rem;
}

@media (orientation: portrait) {
  .board__grid {
    grid-template-rows: repeat(4, 5rem);
  }
}

.tile {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 0.4rem;
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  font-size: 1.6rem;
  font-weight: 700;
}

.tile--2 { background: #12305f; }
.tile--4 { background: #173c78; }
.tile--8 { background: #1a4c9c; }
.tile--16 { background: #1a5cc4; }
.tile--32 { background: #1688ff; }
.tile--64 { background: #4d9dff; }
.tile--128 { background: #7c5cff; font-size: 1.4rem; }
.tile--256 { background: #9169ff; font-size: 1.4rem; }
.tile--512 { background: #b05cff; font-size: 1.4rem; }
.tile--1024 { background: #ff9d5c; color: #020817; font-size: 1.2rem; }
.tile--2048, .tile--4096 { background: #ffc94d; color: #020817; font-size: 1.2rem; }
</style>
