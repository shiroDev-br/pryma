<template>
  <GameShell title="Cobrinha" score-label="Tamanho" :score="score" :best="best" :hint="hint">
    <div ref="boardEl" class="snake-board relative w-full overflow-hidden rounded-lg">
      <!-- Os atributos dão a proporção do canvas, sem depender de aspect-ratio (WebView antiga). -->
      <canvas ref="canvasEl" :width="COLS" :height="ROWS" class="block h-auto w-full" aria-label="Mapa da cobrinha" />
      <GameOverlay
        v-if="!alive"
        :title="endTitle"
        :detail="`Você chegou a ${score} de tamanho e derrubou ${kills} ${kills === 1 ? 'rival' : 'rivais'}`"
        @again="restart"
      />
    </div>
  </GameShell>
</template>

<script setup lang="ts">
import { loadBestScore, saveBestScore } from '~/utils/games/bestScore';
import { playSound } from '~/utils/games/sound';
import { canTurn, createWorld, hasFood, stepWorld, type DeathCause, type SnakeWorld } from '~/utils/games/snakeWorld';
import type { SpatialDirection } from '~/utils/spatial';

definePageMeta({ layout: 'arcade' });

const GAME = 'cobrinha-mundo';
/** Janela sobre o mapa infinito; a cabeça fica sempre no centro. */
const COLS = 29;
const ROWS = 15;
const STEP_MS = 130;
const END_TITLES: Record<DeathCause, string> = {
  self: 'Você bateu em si mesma',
  'crashed-into-rival': 'Você bateu em uma cobra maior',
  'head-on': 'Bateu de frente com outra cobra',
  bitten: 'Uma cobra maior te comeu',
};

const boardEl = ref<HTMLElement | null>(null);
const canvasEl = ref<HTMLCanvasElement | null>(null);
const score = ref(0);
const best = ref(0);
const kills = ref(0);
const alive = ref(true);
const endTitle = ref('');
const portrait = usePortraitPhone();
const hint = computed(() =>
  `${portrait.value ? 'Deslize para virar.' : 'Use as setas para virar.'} Você tem a cabeça branca. Borda vermelha na cabeça: é maior e te caça. Sem borda: você pode comer.`,
);

let world: SnakeWorld | null = null;
/** Duas setas rápidas viram em dois passos seguidos, em vez de a 2ª apagar a 1ª. */
let queue: SpatialDirection[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let context: CanvasRenderingContext2D | null = null;
let cell = 0;
let observer: ResizeObserver | null = null;

/** O canvas não entende `var()`: lê as cores do tema atual, uma vez por tamanho. */
const palette = { board: '#06142d', grid: 'rgba(255,255,255,0.1)', head: '#ffffff', body: '#4d9dff' };
const FOOD = '#ffc94d';
const DROP = '#ffffff';
const THREAT = '#ff2020';
/** Sem azul (o jogador costuma ser azul) e sem amarelo (a comida). */
const BOT_COLORS = [
  { head: '#ffb3dd', body: '#ff5fb0' },
  { head: '#ffc69a', body: '#ff8c33' },
  { head: '#a8f2f2', body: '#22c7c7' },
  { head: '#d9b8ff', body: '#a45cff' },
  { head: '#c8f59a', body: '#7fd42b' },
  { head: '#ffb0a0', body: '#f0603f' },
  { head: '#9df0c9', body: '#20c07f' },
  { head: '#e0e0a0', body: '#a8a83a' },
];

function readPalette(): void {
  const styles = getComputedStyle(document.documentElement);
  palette.board = styles.getPropertyValue('--color-surface').trim() || palette.board;
  palette.body = styles.getPropertyValue('--color-blue-light').trim() || palette.body;
}

function drawSnake(
  ctx: CanvasRenderingContext2D,
  body: { x: number; y: number }[],
  originX: number,
  originY: number,
  colors: { head: string; body: string },
): void {
  ctx.fillStyle = colors.body;
  for (let index = body.length - 1; index > 0; index -= 1) {
    const part = body[index]!;
    const x = part.x - originX;
    const y = part.y - originY;
    if (x >= 0 && y >= 0 && x < COLS && y < ROWS) ctx.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
  }
  const head = body[0]!;
  ctx.fillStyle = colors.head;
  ctx.fillRect((head.x - originX) * cell, (head.y - originY) * cell, cell, cell);
}

/** Quem é maior que o jogador: é por aqui que se vê o perigo, já que cada cobra tem sua cor. */
function drawThreatRing(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const width = Math.max(2, cell >> 2);
  ctx.strokeStyle = THREAT;
  ctx.lineWidth = width;
  ctx.strokeRect(x * cell + width / 2, y * cell + width / 2, cell - width, cell - width);
}

/** Caçador fora da tela: marca na borda, na direção de onde ele vem. */
function drawThreatMarkers(ctx: CanvasRenderingContext2D, current: SnakeWorld, originX: number, originY: number): void {
  const length = current.player.body.length;
  ctx.fillStyle = THREAT;
  for (const bot of current.bots) {
    if (bot.body.length <= length) continue;
    const head = bot.body[0]!;
    const x = head.x - originX;
    const y = head.y - originY;
    const offscreen = x < 0 || y < 0 || x >= COLS || y >= ROWS;
    if (!offscreen || Math.abs(x - (COLS >> 1)) + Math.abs(y - (ROWS >> 1)) > 26) continue;
    const edgeX = Math.min(COLS - 1, Math.max(0, x));
    const edgeY = Math.min(ROWS - 1, Math.max(0, y));
    ctx.fillRect(edgeX * cell + cell * 0.2, edgeY * cell + cell * 0.2, cell * 0.6, cell * 0.6);
  }
}

/** Um desenho por passo (7–8 por segundo), só com o que está na janela. */
function draw(): void {
  if (!context || !cell || !world) return;
  const ctx = context;
  const head = world.player.body[0]!;
  const originX = head.x - (COLS >> 1);
  const originY = head.y - (ROWS >> 1);

  ctx.fillStyle = palette.board;
  ctx.fillRect(0, 0, COLS * cell, ROWS * cell);

  // Pontos presos ao mapa: é o que mostra que a cobra está andando.
  ctx.fillStyle = palette.grid;
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      const mapX = originX + x;
      const mapY = originY + y;
      if (mapX % 4 === 0 && mapY % 4 === 0) ctx.fillRect(x * cell + (cell >> 1) - 1, y * cell + (cell >> 1) - 1, 2, 2);
    }
  }

  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      const mapX = originX + x;
      const mapY = originY + y;
      if (!hasFood(world, mapX, mapY)) continue;
      ctx.fillStyle = FOOD;
      const inset = Math.max(2, cell >> 2);
      ctx.fillRect(x * cell + inset, y * cell + inset, cell - inset * 2, cell - inset * 2);
    }
  }
  ctx.fillStyle = DROP;
  for (const drop of world.drops.values()) {
    const x = drop.x - originX;
    const y = drop.y - originY;
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
    const inset = Math.max(2, cell >> 2);
    ctx.fillRect(x * cell + inset, y * cell + inset, cell - inset * 2, cell - inset * 2);
  }

  const length = world.player.body.length;
  for (const bot of world.bots) {
    drawSnake(ctx, bot.body, originX, originY, BOT_COLORS[bot.color % BOT_COLORS.length]!);
    const botHead = bot.body[0]!;
    const x = botHead.x - originX;
    const y = botHead.y - originY;
    if (bot.body.length > length && x >= 0 && y >= 0 && x < COLS && y < ROWS) drawThreatRing(ctx, x, y);
  }
  drawSnake(ctx, world.player.body, originX, originY, palette);
  drawThreatMarkers(ctx, world, originX, originY);
}

function resize(): void {
  const canvas = canvasEl.value;
  const width = boardEl.value?.clientWidth;
  if (!canvas || !width) return;
  // Sem multiplicar pela densidade da tela: quadrados não pedem mais pixels, e a TV fraca desenha menos.
  cell = Math.floor(width / COLS);
  canvas.width = cell * COLS;
  canvas.height = cell * ROWS;
  context = canvas.getContext('2d', { alpha: false });
  readPalette();
  draw();
}

function stop(): void {
  if (timer) clearTimeout(timer);
  timer = null;
}

function finish(current: SnakeWorld): void {
  alive.value = false;
  endTitle.value = current.cause ? END_TITLES[current.cause] : 'Fim de jogo';
  kills.value = current.kills;
  score.value = current.peak;
  if (current.peak > best.value) {
    best.value = current.peak;
    saveBestScore(GAME, current.peak);
  }
}

function tick(): void {
  timer = null;
  const current = world;
  if (!current) return;
  stepWorld(current, queue.shift() ?? current.player.direction);
  for (const event of current.events) playSound(event);
  current.events = [];
  score.value = current.player.body.length;
  draw();
  if (current.over) finish(current);
  else schedule();
}

function schedule(): void {
  if (timer === null && alive.value && !document.hidden) timer = setTimeout(tick, STEP_MS);
}

function restart(): void {
  stop();
  world = createWorld();
  queue = [];
  score.value = world.player.body.length;
  alive.value = true;
  draw();
  schedule();
}

function onVisibility(): void {
  if (document.hidden) stop();
  else schedule();
}

useGameControls(
  () => boardEl.value,
  (direction) => {
    if (!world) return;
    const last = queue[queue.length - 1] ?? world.player.direction;
    if (queue.length < 2 && canTurn(last, direction)) queue.push(direction);
  },
  () => alive.value,
);

onMounted(() => {
  best.value = loadBestScore(GAME);
  world = createWorld();
  score.value = world.player.body.length;
  resize();
  if (typeof ResizeObserver !== 'undefined' && boardEl.value) {
    observer = new ResizeObserver(resize);
    observer.observe(boardEl.value);
  }
  document.addEventListener('visibilitychange', onVisibility);
  schedule();
});

onBeforeUnmount(() => {
  stop();
  observer?.disconnect();
  document.removeEventListener('visibilitychange', onVisibility);
});

useHead({ title: 'Pryma — Cobrinha' });
</script>

<style scoped>
.snake-board {
  background: var(--color-surface);
  /* Em rem: cabe no canvas de 810 px de altura com o cabeçalho e a dica. */
  max-width: 52rem;
}
</style>
