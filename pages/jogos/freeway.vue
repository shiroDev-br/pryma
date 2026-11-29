<template>
  <GameShell title="Freeway" score-label="Travessias" :score="score" :best="best" :hint="hint">
    <div ref="boardEl" class="freeway-board relative mx-auto overflow-hidden rounded-md" :style="boardStyle">
      <canvas
        ref="canvasEl"
        width="20"
        height="12"
        class="block h-full w-full touch-none"
        aria-label="Estrada do Freeway"
        @pointerdown="onPointerDown"
        @pointerup="stopWalking"
        @pointercancel="stopWalking"
        @pointerleave="stopWalking"
      />
      <GameOverlay
        v-if="over"
        title="Acabou o tempo"
        :detail="`${score} ${score === 1 ? 'travessia' : 'travessias'}`"
        @again="restart"
      />
    </div>
  </GameShell>
</template>

<script setup lang="ts">
import { loadBestScore, saveBestScore } from '~/utils/games/bestScore';
import { createFreeway, LANES, ROWS, stepFreeway, type FreewayGame, type FreewaySound } from '~/utils/games/freeway';
import { playSound, type GameSound } from '~/utils/games/sound';
import { directionOf, isOkKey } from '~/utils/remoteKeys';

definePageMeta({ layout: 'arcade' });

const GAME = 'freeway';
const COLUMNS_LANDSCAPE = 20;
const COLUMNS_PORTRAIT = 12;
/** Quadro longo (TV fraca, volta do segundo plano) não pode teleportar o trânsito. */
const MAX_STEP_SECONDS = 0.05;
/** Controle que não manda a tecla solta: para de andar se as repetições pararem. */
const KEY_SILENCE_MS = 900;
const SOUNDS: Record<FreewaySound, GameSound> = {
  step: 'cluck',
  honk: 'honk',
  crossed: 'bonus',
  over: 'win',
};

const boardEl = ref<HTMLElement | null>(null);
const canvasEl = ref<HTMLCanvasElement | null>(null);
const score = ref(0);
const best = ref(0);
const seconds = ref(0);
const over = ref(false);
const boardSize = ref({ width: 0, height: 0 });
const portrait = usePortraitPhone();

const boardStyle = computed(() =>
  boardSize.value.width ? { width: `${boardSize.value.width}px`, height: `${boardSize.value.height}px` } : undefined,
);
const hint = computed(() => {
  const minutes = Math.floor(seconds.value / 60);
  const clock = `${minutes}:${String(seconds.value % 60).padStart(2, '0')}`;
  return portrait.value
    ? `${clock} · Segure na metade de cima para andar, na de baixo para voltar.`
    : `${clock} · Segure ↑ para atravessar. ↓ volta.`;
});

let game: FreewayGame | null = null;
let context: CanvasRenderingContext2D | null = null;
/** A estrada só muda ao redimensionar: pintada uma vez, copiada a cada quadro. */
let road: HTMLCanvasElement | null = null;
let cell = 0;
let frame = 0;
let lastAt = 0;
let lastKeyAt = 0;

function buildRoad(width: number, height: number): void {
  road = document.createElement('canvas');
  road.width = width;
  road.height = height;
  const ctx = road.getContext('2d', { alpha: false });
  if (!ctx) return;
  ctx.fillStyle = '#34373d';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#4c8f3f';
  ctx.fillRect(0, 0, width, cell);
  ctx.fillRect(0, height - cell, width, cell);
  ctx.fillStyle = '#d8d8d0';
  ctx.fillRect(0, cell - 2, width, 2);
  ctx.fillRect(0, height - cell, width, 2);

  // Faixas tracejadas entre as pistas; o canteiro central é a linha amarela dupla.
  const dash = cell;
  for (let lane = 1; lane < LANES; lane += 1) {
    const y = (lane + 1) * cell;
    if (lane === LANES / 2) {
      ctx.fillStyle = '#e8c33a';
      ctx.fillRect(0, y - 3, width, 2);
      ctx.fillRect(0, y + 1, width, 2);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      for (let x = 0; x < width; x += dash * 2) ctx.fillRect(x, y - 1, dash, 2);
    }
  }
}

function drawCar(ctx: CanvasRenderingContext2D, x: number, y: number, length: number, direction: number, color: string): void {
  const inset = Math.round(cell * 0.16);
  const height = cell - inset * 2;
  ctx.fillStyle = color;
  ctx.fillRect(x, y + inset, length, height);
  // Rodas.
  ctx.fillStyle = '#101114';
  const wheel = Math.max(3, Math.round(cell * 0.22));
  ctx.fillRect(x + wheel, y + inset - 2, wheel, 2);
  ctx.fillRect(x + length - wheel * 2, y + inset - 2, wheel, 2);
  ctx.fillRect(x + wheel, y + inset + height, wheel, 2);
  ctx.fillRect(x + length - wheel * 2, y + inset + height, wheel, 2);
  // Para-brisa, sempre do lado para onde o carro vai.
  ctx.fillStyle = 'rgba(10,20,35,0.75)';
  const glass = Math.round(cell * 0.3);
  const glassX = direction > 0 ? x + length - glass * 2 : x + glass;
  ctx.fillRect(glassX, y + inset + 2, glass, height - 4);
}

/** Galinha em blocos, como o sprite do Atari. As patas alternam ao andar. */
function drawChicken(ctx: CanvasRenderingContext2D, current: FreewayGame, now: number): void {
  // Pisca enquanto está atordoada.
  if (current.stunned > 0 && Math.floor(now / 90) % 2 === 0) return;
  const unit = Math.max(2, Math.round(cell / 8));
  const centerX = Math.round(current.chickenX * cell);
  const centerY = Math.round((ROWS - 0.5 - current.chickenY) * cell);
  const left = centerX - unit * 3;
  const top = centerY - unit * 4;
  const box = (x: number, y: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(left + x * unit, top + y * unit, w * unit, h * unit);
  };
  box(2, 0, 2, 1, '#e23b3b'); // crista
  box(2, 1, 3, 2, '#f7f7f2'); // cabeça
  box(5, 2, 1, 1, '#f2b632'); // bico
  box(3, 1, 1, 1, '#17181b'); // olho
  box(0, 3, 5, 3, '#f7f7f2'); // corpo
  const step = current.walking !== 0 && Math.floor(now / 110) % 2 === 0;
  box(1, 6, 1, step ? 2 : 1, '#f2b632');
  box(3, 6, 1, step ? 1 : 2, '#f2b632');
}

function draw(now: number): void {
  const ctx = context;
  const current = game;
  if (!ctx || !current || !cell || !road) return;
  ctx.drawImage(road, 0, 0);
  current.lanes.forEach((lane, index) => {
    // Pista 0 é a de baixo; no canvas, y cresce para baixo.
    const y = (ROWS - 2 - index) * cell;
    const length = Math.round(lane.length * cell);
    for (const car of lane.cars) drawCar(ctx, Math.round(car.x * cell), y, length, lane.speed, lane.color);
  });
  drawChicken(ctx, current, now);
}

function afterStep(current: FreewayGame): void {
  for (const sound of current.sounds) playSound(SOUNDS[sound]);
  current.sounds = [];
  if (current.score !== score.value) score.value = current.score;
  const whole = Math.ceil(current.secondsLeft);
  if (whole !== seconds.value) seconds.value = whole;
  if (current.over && !over.value) {
    over.value = true;
    if (current.score > best.value) {
      best.value = current.score;
      saveBestScore(GAME, current.score);
    }
  }
}

function loop(now: number): void {
  frame = 0;
  const current = game;
  if (!current) return;
  if (current.walking && lastKeyAt && now - lastKeyAt > KEY_SILENCE_MS) stopWalking();
  stepFreeway(current, Math.min(MAX_STEP_SECONDS, (now - lastAt) / 1000));
  lastAt = now;
  afterStep(current);
  draw(now);
  if (!current.over && !document.hidden) frame = requestAnimationFrame(loop);
}

function start(): void {
  if (frame || !game || game.over) return;
  lastAt = performance.now();
  frame = requestAnimationFrame(loop);
}

function stop(): void {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
}

function restart(): void {
  stop();
  game = createFreeway(game?.width ?? COLUMNS_LANDSCAPE);
  over.value = false;
  score.value = 0;
  seconds.value = Math.ceil(game.secondsLeft);
  start();
}

function stopWalking(): void {
  lastKeyAt = 0;
  if (game) game.walking = 0;
}

function onPointerDown(event: PointerEvent): void {
  if (!game || game.over) return;
  const box = canvasEl.value?.getBoundingClientRect();
  if (!box) return;
  game.walking = event.clientY < box.top + box.height / 2 ? 1 : -1;
}

/** Na captura: as setas e o OK são da galinha, não do motor espacial por trás. */
function onKeydown(event: KeyboardEvent): void {
  if (over.value || !game) return;
  const direction = directionOf(event);
  if (!direction && !isOkKey(event)) return;
  event.preventDefault();
  event.stopPropagation();
  if (direction === 'up') {
    game.walking = 1;
    lastKeyAt = performance.now();
  } else if (direction === 'down') {
    game.walking = -1;
    lastKeyAt = performance.now();
  }
}

function onKeyup(event: KeyboardEvent): void {
  const direction = directionOf(event);
  if (direction === 'up' || direction === 'down') stopWalking();
}

/** Casa inteira em pixels: mantém a estrada nítida e sem linhas tremendo. */
function resize(): void {
  const canvas = canvasEl.value;
  const parent = boardEl.value?.parentElement;
  if (!canvas || !parent || !boardEl.value || !game) return;
  const top = boardEl.value.getBoundingClientRect().top;
  const reserved = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) * 2.6;
  const available = window.innerHeight - top - reserved;
  cell = Math.max(12, Math.floor(Math.min(parent.clientWidth / game.width, available / ROWS)));
  canvas.width = cell * game.width;
  canvas.height = cell * ROWS;
  boardSize.value = { width: canvas.width, height: canvas.height };
  context = canvas.getContext('2d', { alpha: false });
  buildRoad(canvas.width, canvas.height);
  draw(performance.now());
}

function onVisibility(): void {
  if (document.hidden) {
    stop();
    stopWalking();
  } else {
    start();
  }
}

onMounted(() => {
  best.value = loadBestScore(GAME);
  game = createFreeway(portrait.value ? COLUMNS_PORTRAIT : COLUMNS_LANDSCAPE);
  seconds.value = Math.ceil(game.secondsLeft);
  resize();
  window.addEventListener('keydown', onKeydown, true);
  window.addEventListener('keyup', onKeyup, true);
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  start();
});

onBeforeUnmount(() => {
  stop();
  window.removeEventListener('keydown', onKeydown, true);
  window.removeEventListener('keyup', onKeyup, true);
  window.removeEventListener('resize', resize);
  document.removeEventListener('visibilitychange', onVisibility);
});

useHead({ title: 'Pryma — Freeway' });
</script>

<style scoped>
.freeway-board {
  background: #34373d;
}
</style>
