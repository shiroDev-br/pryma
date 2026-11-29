<template>
  <GameShell title="Tetris" :score="score" :best="best" :hint="hint">
    <div ref="boardEl" class="tetris-board relative mx-auto overflow-hidden rounded-md" :style="boardStyle">
      <canvas ref="canvasEl" width="16" height="20" class="block h-full w-full" aria-label="Tabuleiro do Tetris" @click="onTap" />
      <GameOverlay v-if="over" title="Fim de jogo" :detail="`${lines} linhas, fase ${level}`" @again="restart" />
    </div>
  </GameShell>
</template>

<script setup lang="ts">
import { loadBestScore, saveBestScore } from '~/utils/games/bestScore';
import { playSound, type GameSound } from '~/utils/games/sound';
import {
  BOARD_COLS,
  BOARD_ROWS,
  createTetris,
  fallDelayMs,
  ghostRow,
  hardDrop,
  moveSideways,
  pieceCells,
  rotate,
  stepDown,
  type PieceKind,
  type TetrisGame,
  type TetrisSound,
} from '~/utils/games/tetris';
import { isOkKey } from '~/utils/remoteKeys';
import type { SpatialDirection } from '~/utils/spatial';

definePageMeta({ layout: 'arcade' });

const GAME = 'tetris';
/** Colunas do painel ao lado do tabuleiro, com a próxima peça. */
const PANEL_COLS = 6;
const COLORS: Record<PieceKind, string> = {
  I: '#22d3ee',
  O: '#facc15',
  T: '#a855f7',
  S: '#22c55e',
  Z: '#ef4444',
  J: '#3b82f6',
  L: '#f97316',
};
const SOUNDS: Record<TetrisSound, GameSound> = {
  move: 'slide',
  rotate: 'flip',
  lock: 'slide',
  line: 'merge',
  tetris: 'win',
  level: 'bonus',
  over: 'death',
};

const boardEl = ref<HTMLElement | null>(null);
const canvasEl = ref<HTMLCanvasElement | null>(null);
const score = ref(0);
const best = ref(0);
const lines = ref(0);
const level = ref(1);
const over = ref(false);
const boardSize = ref({ width: 0, height: 0 });
const portrait = usePortraitPhone();

const boardStyle = computed(() =>
  boardSize.value.width ? { width: `${boardSize.value.width}px`, height: `${boardSize.value.height}px` } : undefined,
);
const hint = computed(() => {
  const status = `Fase ${level.value} · ${lines.value} linhas`;
  return portrait.value
    ? `${status} · Deslize para mover, para baixo derruba, toque gira.`
    : `${status} · ← → movem, ↑ ou OK gira, ↓ acelera. Dois ↓ rápidos derrubam.`;
});

let game: TetrisGame | null = null;
let context: CanvasRenderingContext2D | null = null;
let cell = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let lastDownAt = 0;
const DOUBLE_DOWN_MS = 220;

function fillCell(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
  // Brilho no topo: dá o relevo das peças sem gradiente.
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(x * cell + 1, y * cell + 1, cell - 2, Math.max(1, cell >> 3));
}

/** Só redesenha quando algo muda: parado entre uma queda e outra, não gasta nada. */
function draw(): void {
  const ctx = context;
  const current = game;
  if (!ctx || !current || !cell) return;
  ctx.fillStyle = '#05070f';
  ctx.fillRect(0, 0, (BOARD_COLS + PANEL_COLS) * cell, BOARD_ROWS * cell);

  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let x = 1; x < BOARD_COLS; x += 1) ctx.fillRect(x * cell, 0, 1, BOARD_ROWS * cell);
  for (let y = 1; y < BOARD_ROWS; y += 1) ctx.fillRect(0, y * cell, BOARD_COLS * cell, 1);

  current.board.forEach((row, y) => {
    row.forEach((kind, x) => {
      if (kind) fillCell(ctx, x, y, COLORS[kind]);
    });
  });

  if (!current.over) {
    const shadow = ghostRow(current);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    for (const [x, y] of pieceCells({ ...current.piece, y: shadow })) {
      if (y >= 0) ctx.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
    }
    for (const [x, y] of pieceCells(current.piece)) {
      if (y >= 0) fillCell(ctx, x, y, COLORS[current.piece.kind]);
    }
  }

  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(BOARD_COLS * cell, 0, 1, BOARD_ROWS * cell);
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${Math.round(cell * 0.75)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Próxima', (BOARD_COLS + PANEL_COLS / 2) * cell, cell);
  for (const [x, y] of pieceCells({ kind: current.next, rotation: 0, x: BOARD_COLS + 1, y: 2 })) {
    fillCell(ctx, x, y, COLORS[current.next]);
  }
}

function afterChange(): void {
  const current = game;
  if (!current) return;
  for (const sound of current.sounds) playSound(SOUNDS[sound]);
  current.sounds = [];
  if (current.score !== score.value) score.value = current.score;
  lines.value = current.lines;
  level.value = current.level;
  draw();
  if (current.over && !over.value) {
    over.value = true;
    stopTimer();
    if (current.score > best.value) {
      best.value = current.score;
      saveBestScore(GAME, current.score);
    }
  }
}

function stopTimer(): void {
  if (timer) clearTimeout(timer);
  timer = null;
}

function schedule(): void {
  stopTimer();
  if (game && !game.over && !document.hidden) timer = setTimeout(tick, fallDelayMs(game.level));
}

function tick(): void {
  timer = null;
  if (!game) return;
  stepDown(game);
  afterChange();
  schedule();
}

function restart(): void {
  stopTimer();
  game = createTetris();
  over.value = false;
  score.value = 0;
  lines.value = 0;
  level.value = 1;
  draw();
  schedule();
}

function onDirection(direction: SpatialDirection): void {
  const current = game;
  if (!current) return;
  if (direction === 'left') moveSideways(current, -1);
  else if (direction === 'right') moveSideways(current, 1);
  else if (direction === 'up') rotate(current);
  else {
    const now = performance.now();
    if (now - lastDownAt < DOUBLE_DOWN_MS) {
      hardDrop(current);
      lastDownAt = 0;
      schedule();
    } else {
      lastDownAt = now;
      stepDown(current, true);
    }
  }
  afterChange();
}

/** OK gira. Na captura: o controle remoto não pode acionar nada por trás do jogo. */
function onKeydown(event: KeyboardEvent): void {
  if (over.value || !game || !isOkKey(event)) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.repeat) return;
  rotate(game);
  afterChange();
}

function onTap(): void {
  if (!game || over.value) return;
  rotate(game);
  afterChange();
}

/** Casa inteira em pixels, calculada no JS, como no PacMan. */
function resize(): void {
  const canvas = canvasEl.value;
  const parent = boardEl.value?.parentElement;
  if (!canvas || !parent || !boardEl.value) return;
  const top = boardEl.value.getBoundingClientRect().top;
  const reserved = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) * 2.6;
  const available = window.innerHeight - top - reserved;
  cell = Math.max(10, Math.floor(Math.min(parent.clientWidth / (BOARD_COLS + PANEL_COLS), available / BOARD_ROWS)));
  canvas.width = cell * (BOARD_COLS + PANEL_COLS);
  canvas.height = cell * BOARD_ROWS;
  boardSize.value = { width: canvas.width, height: canvas.height };
  context = canvas.getContext('2d', { alpha: false });
  draw();
}

function onVisibility(): void {
  if (document.hidden) stopTimer();
  else schedule();
}

useGameControls(() => boardEl.value, onDirection, () => !over.value, { repeatKeys: true });

onMounted(() => {
  best.value = loadBestScore(GAME);
  game = createTetris();
  resize();
  window.addEventListener('keydown', onKeydown, true);
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  schedule();
});

onBeforeUnmount(() => {
  stopTimer();
  window.removeEventListener('keydown', onKeydown, true);
  window.removeEventListener('resize', resize);
  document.removeEventListener('visibilitychange', onVisibility);
});

useHead({ title: 'Pryma — Tetris' });
</script>

<style scoped>
.tetris-board {
  background: #05070f;
}
</style>
