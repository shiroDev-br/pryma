<template>
  <GameShell title="Frostbite" :score="score" :best="best" :hint="hint">
    <div ref="boardEl" class="frostbite-board relative mx-auto overflow-hidden" :style="boardStyle">
      <canvas
        ref="canvasEl"
        :width="WIDTH"
        :height="HEIGHT"
        class="frostbite-canvas block h-full w-full touch-none"
        aria-label="Blocos de gelo do Frostbite"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerEnd"
        @pointercancel="onPointerEnd"
        @pointerleave="onPointerEnd"
      />
      <!-- Dentro do tabuleiro: no celular deitado, abaixo dele já é fora da tela. -->
      <button
        v-if="touch"
        type="button"
        class="absolute right-2 top-1.5 inline-flex h-8 items-center gap-1 rounded-full border border-line bg-surface/90 px-3 text-[0.8rem] font-semibold text-ink focus:outline-none focus-visible:shadow-focus"
        @click="reverse"
      >
        <Icon name="material-symbols:swap-horiz-rounded" class="h-4 w-4" aria-hidden="true" />
        Inverter
      </button>
      <GameOverlay v-if="over" title="Congelou de vez" :detail="`${score} pontos, fase ${level}`" @again="restart" />
    </div>
  </GameShell>
</template>

<script setup lang="ts">
import { loadBestScore, saveBestScore } from '~/utils/games/bestScore';
import {
  createFrostbite,
  DOOR_X,
  ENEMY_PITCH,
  FEET_Y,
  FLOE_WIDTH,
  floePositions,
  HEIGHT,
  isEnemyMoving,
  isIglooDone,
  isNight,
  jumpFrostbite,
  reverseFrostbite,
  setFrostbiteWalking,
  stepFrostbite,
  WIDTH,
  type Enemy,
  type FrostbiteGame,
  type FrostbiteSound,
} from '~/utils/games/frostbite';
import { playSound, type GameSound } from '~/utils/games/sound';
import { directionOf, isOkKey } from '~/utils/remoteKeys';

definePageMeta({ layout: 'arcade' });

const GAME = 'frostbite';
/** O pixel do Atari é mais largo que alto: 2 de largura para 1 de altura na tela. */
const PIXEL_ASPECT = 2;
/** Quadro longo (TV fraca, volta do segundo plano) não pode teleportar o gelo. */
const MAX_STEP_SECONDS = 0.05;
/** Controle que não manda a tecla solta: para de andar se as repetições pararem. */
const KEY_SILENCE_MS = 900;
const SWIPE_PX = 24;
const SOUNDS: Record<FrostbiteSound, GameSound> = {
  hop: 'frostHop',
  block: 'merge',
  igloo: 'match',
  flip: 'slide',
  bump: 'ouch',
  fish: 'bonus',
  splash: 'splash',
  frozen: 'bitten',
  bear: 'ouch',
  clear: 'cleared',
  life: 'extraLife',
  over: 'death',
};

/* Cores medidas em telas do original. A noite não tem medida: é uma versão escura delas. */
const DAY = { sky: '#4e77c3', shore: '#9c9c9c', water: '#264f9b' };
const NIGHT = { sky: '#14224e', shore: '#5a5a5a', water: '#10295c' };
const SUNSET_DAY = ['#b478e7', '#cc77c6', '#c66d88', '#d08b68', '#b49e4b'];
const SUNSET_NIGHT = ['#6a3f92', '#7a3f78', '#7a3a52', '#7a5038', '#685a2a'];
const SUNSET_TOP = 50;
const SUNSET_BAND = 2;
const SUNSET_BOTTOM = SUNSET_TOP + SUNSET_DAY.length * SUNSET_BAND;
const SHORE_BOTTOM = 94;
const TEXT = '#9ec7ff';
const FLOE = '#c4c4c4';
const FLOE_STEPPED = '#65b0c2';
const IGLOO = '#c4c4c4';
const ENEMY_COLORS: Record<Enemy['kind'], string> = {
  goose: '#9ec7ff',
  crab: '#d08b68',
  clam: '#d6818d',
  fish: '#e0c050',
};

/** Ave de lado: asas para baixo e abertas, no olhar para a direita. */
const GOOSE_FRAMES = [
  ['00000000', '11100100', '01110110', '00111111', '00011110', '00011000', '00010000'],
  ['00000011', '00001110', '00011100', '11111111', '00111100', '00000000', '00000000'],
];

/** Linhas do gelo torto: início e fim de cada uma, em uma placa de 24. */
const FLOE_SHAPE: [number, number][] = [
  [8, 24],
  [6, 24],
  [5, 22],
  [3, 21],
  [3, 20],
  [2, 20],
  [0, 18],
  [0, 16],
];
const FLOE_TOP_FROM_FEET = 5;

/** Fileiras do iglu, de baixo para cima: cada bloco é um tijolo, e a segunda sobe da direita. */
const IGLOO_LEFT = 103;
const IGLOO_BOTTOM = 72;
const BRICK_HEIGHT = 4;
const IGLOO_ROWS: { left: number; brick: number; count: number; fromRight?: boolean }[] = [
  { left: 0, brick: 8, count: 4 },
  { left: 0, brick: 8, count: 4, fromRight: true },
  { left: 0, brick: 8, count: 4 },
  { left: 4, brick: 12, count: 2 },
  { left: 8, brick: 8, count: 2 },
];
const DOOR_WIDTH = 8;
const DOOR_HEIGHT = 8;

/** Fonte de 3×5 que desenha o placar, dobrada na tela. */
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001011001111', '101101111001001', '111100111001111', '111100111101111', '111001001010010', '111101111101111', '111101111001111'];

const boardEl = ref<HTMLElement | null>(null);
const canvasEl = ref<HTMLCanvasElement | null>(null);
const score = ref(0);
const best = ref(0);
const level = ref(1);
const over = ref(false);
const touch = ref(false);
const boardSize = ref({ width: 0, height: 0 });

const boardStyle = computed(() =>
  boardSize.value.width ? { width: `${boardSize.value.width}px`, height: `${boardSize.value.height}px` } : undefined,
);
const hint = computed(() =>
  touch.value
    ? `Fase ${level.value} · Deslize para pular, segure um lado para andar. Com o iglu pronto, suba na porta.`
    : `Fase ${level.value} · ↑ ↓ pulam, ← → andam, OK inverte o gelo e custa um bloco. Com o iglu pronto, suba na porta.`,
);

let game: FrostbiteGame | null = null;
let context: CanvasRenderingContext2D | null = null;
let frame = 0;
let lastAt = 0;
let lastKeyAt = 0;

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

function drawNumber(ctx: CanvasRenderingContext2D, value: number, right: number, top: number): void {
  const text = String(value);
  for (let index = 0; index < text.length; index += 1) {
    const pattern = DIGITS[Number(text[text.length - 1 - index])] ?? '';
    const left = right - (index + 1) * 8 + 2;
    for (let cell = 0; cell < pattern.length; cell += 1) {
      if (pattern[cell] === '1') box(ctx, left + (cell % 3) * 2, top + Math.floor(cell / 3) * 2, 2, 2, TEXT);
    }
  }
}

function drawScenery(ctx: CanvasRenderingContext2D, night: boolean): void {
  const colors = night ? NIGHT : DAY;
  box(ctx, 0, 0, WIDTH, SUNSET_TOP, colors.sky);
  (night ? SUNSET_NIGHT : SUNSET_DAY).forEach((color, index) => {
    box(ctx, 0, SUNSET_TOP + index * SUNSET_BAND, WIDTH, SUNSET_BAND, color);
  });
  box(ctx, 0, SUNSET_BOTTOM, WIDTH, SHORE_BOTTOM - SUNSET_BOTTOM, colors.shore);
  box(ctx, 0, SHORE_BOTTOM, WIDTH, 1, '#000000');
  box(ctx, 0, SHORE_BOTTOM + 1, WIDTH, HEIGHT - SHORE_BOTTOM - 1, colors.water);
}

function drawHud(ctx: CanvasRenderingContext2D, current: FrostbiteGame): void {
  drawNumber(ctx, current.score, 62, 13);
  const degrees = Math.ceil(current.degrees);
  drawNumber(ctx, degrees, 32, 38);
  box(ctx, 33, 38, 3, 1, TEXT);
  box(ctx, 33, 40, 3, 1, TEXT);
  box(ctx, 33, 39, 1, 1, TEXT);
  box(ctx, 35, 39, 1, 1, TEXT);
  drawNumber(ctx, current.reserves, 62, 38);
}

function drawIgloo(ctx: CanvasRenderingContext2D, current: FrostbiteGame): void {
  let remaining = current.blocks;
  IGLOO_ROWS.forEach((row, line) => {
    const top = IGLOO_BOTTOM - (line + 1) * BRICK_HEIGHT;
    for (let brick = 0; brick < row.count && remaining > 0; brick += 1) {
      const place = row.fromRight ? row.count - 1 - brick : brick;
      box(ctx, IGLOO_LEFT + row.left + place * row.brick, top, row.brick, BRICK_HEIGHT, IGLOO);
      remaining -= 1;
    }
  });
  if (isIglooDone(current)) box(ctx, DOOR_X - DOOR_WIDTH / 2, IGLOO_BOTTOM - DOOR_HEIGHT, DOOR_WIDTH, DOOR_HEIGHT, '#000000');
}

function drawFloes(ctx: CanvasRenderingContext2D, current: FrostbiteGame): void {
  const grow = current.floeWidth - FLOE_WIDTH;
  current.rows.forEach((row, index) => {
    const top = FEET_Y[index + 1]! - FLOE_TOP_FROM_FEET;
    const color = row.stepped ? FLOE_STEPPED : FLOE;
    for (const floe of floePositions(row)) {
      const left = floe - grow / 2;
      FLOE_SHAPE.forEach(([start, end], line) => {
        box(ctx, left + start, top + line, end - start + grow, 1, color);
      });
    }
  });
}

function drawOneEnemy(ctx: CanvasRenderingContext2D, enemy: Enemy, x: number, y: number, now: number): void {
  const color = ENEMY_COLORS[enemy.kind];
  const front = enemy.direction;
  const flip = (dx: number): number => (front > 0 ? x + dx : x - dx);
  if (enemy.kind === 'goose') {
    const sprite = GOOSE_FRAMES[Math.floor(now / 170) % GOOSE_FRAMES.length] ?? [];
    sprite.forEach((line, row) => {
      for (let cell = 0; cell < line.length; cell += 1) {
        if (line[cell] === '1') box(ctx, flip(cell - 4) - (front > 0 ? 0 : 1), y - 3 + row, 1, 1, color);
      }
    });
  } else if (enemy.kind === 'crab') {
    const bob = isEnemyMoving(enemy) ? 0 : Math.round(Math.sin(now / 90));
    box(ctx, x - 3, y + bob, 6, 3, color);
    box(ctx, x - 5, y - 2 + bob, 2, 3, color);
    box(ctx, x + 3, y - 2 + bob, 2, 3, color);
    box(ctx, x - 4, y + 3 + bob, 1, 2, color);
    box(ctx, x + 3, y + 3 + bob, 1, 2, color);
  } else if (enemy.kind === 'clam') {
    const open = isEnemyMoving(enemy) ? 0 : 1 + Math.round(Math.sin(now / 110));
    box(ctx, x - 4, y - 2 - open, 8, 2, color);
    box(ctx, x - 4, y + 1, 8, 3, color);
    box(ctx, x - 3, y, 6, 1, '#000000');
  } else {
    box(ctx, flip(-2), y, 6, 3, color);
    box(ctx, flip(-4), y - 1, 2, 5, color);
  }
}

function drawEnemies(ctx: CanvasRenderingContext2D, current: FrostbiteGame, now: number): void {
  current.rows.forEach((row, index) => {
    const enemy = row.enemy;
    if (enemy.wait > 0) return;
    const y = FEET_Y[index + 1]! - 15;
    for (let copy = 0; copy < enemy.copies; copy += 1) {
      drawOneEnemy(ctx, enemy, enemy.x + copy * ENEMY_PITCH, y, now);
    }
  });
}

function drawBear(ctx: CanvasRenderingContext2D, current: FrostbiteGame, now: number): void {
  const bear = current.bear;
  if (!bear) return;
  const x = bear.x;
  const feet = FEET_Y[0]!;
  const step = Math.floor(now / 200) % 2 === 0;
  box(ctx, x - 7, feet - 9, 14, 6, '#000000');
  box(ctx, x + bear.direction * 7 - 2, feet - 12, 4, 5, '#000000');
  box(ctx, x - 6, feet - 3, 3, step ? 3 : 2, '#000000');
  box(ctx, x + 3, feet - 3, 3, step ? 2 : 3, '#000000');
}

/** Gorro de pele, rosto, casaco cinza e botas: 8 de largura e 19 de altura, como o original. */
function drawPlayer(ctx: CanvasRenderingContext2D, current: FrostbiteGame, now: number): void {
  const reason = current.pause?.reason;
  if (reason === 'clear') return;
  // Pisca enquanto está protegido, ao voltar para a margem.
  if (current.safe > 0 && !current.pause && Math.floor(now / 90) % 2 === 0) return;
  const from = FEET_Y[current.row]!;
  const jump = current.jump;
  const feet = jump ? from + (FEET_Y[jump.to]! - from) * jump.progress - Math.sin(jump.progress * Math.PI) * 9 : from;
  const left = Math.round(current.x) - 4;
  const top = Math.round(feet) - 19;
  const part = (x: number, y: number, w: number, h: number, color: string): void => {
    const mirrored = current.facing < 0 ? 8 - x - w : x;
    box(ctx, left + mirrored, top + y, w, h, color);
  };
  if (reason === 'water') {
    // Na água, só o gorro e o rosto ficam de fora.
    part(2, 13, 4, 1, '#7b6203');
    part(1, 14, 6, 3, '#7b6203');
    part(1, 17, 6, 1, '#a6653a');
    return;
  }
  const frozen = reason === 'frozen';
  const hat = frozen ? '#628bd7' : '#7b6203';
  const skin = frozen ? '#628bd7' : '#a6653a';
  const coat = frozen ? '#628bd7' : '#606060';
  const boots = frozen ? '#628bd7' : '#8f7617';
  part(1, 0, 3, 1, hat);
  part(0, 1, 5, 2, hat);
  part(0, 3, 7, 3, hat);
  part(1, 6, 5, 3, skin);
  part(1, 9, 6, 6, coat);
  const step = current.walking !== 0 && Math.floor(now / 120) % 2 === 0;
  part(1, 15, 2, step ? 3 : 2, coat);
  part(4, 15, 3, step ? 2 : 3, coat);
  part(0, 17, 8, 2, boots);
}

function draw(now: number): void {
  const ctx = context;
  const current = game;
  if (!ctx || !current) return;
  drawScenery(ctx, isNight(current.level));
  drawHud(ctx, current);
  drawIgloo(ctx, current);
  drawBear(ctx, current, now);
  drawFloes(ctx, current);
  drawEnemies(ctx, current, now);
  drawPlayer(ctx, current, now);
}

function afterStep(current: FrostbiteGame): void {
  for (const sound of current.sounds) playSound(SOUNDS[sound]);
  current.sounds = [];
  if (current.score !== score.value) score.value = current.score;
  if (current.level !== level.value) level.value = current.level;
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
  stepFrostbite(current, Math.min(MAX_STEP_SECONDS, (now - lastAt) / 1000));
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
  game = createFrostbite();
  over.value = false;
  afterStep(game);
  start();
}

function stopWalking(): void {
  lastKeyAt = 0;
  if (game) setFrostbiteWalking(game, 0);
}

function reverse(): void {
  if (game) reverseFrostbite(game);
}

let pointerX = 0;
let pointerY = 0;
let pointerActive = false;

/** Segurar um lado anda já no toque; deslizar na vertical cancela isso e vira pulo. */
function onPointerDown(event: PointerEvent): void {
  touch.value = touch.value || event.pointerType === 'touch';
  const rect = canvasEl.value?.getBoundingClientRect();
  if (!game || game.over || !rect) return;
  pointerActive = true;
  pointerX = event.clientX;
  pointerY = event.clientY;
  setFrostbiteWalking(game, event.clientX < rect.left + rect.width / 2 ? -1 : 1);
}

function onPointerMove(event: PointerEvent): void {
  if (!pointerActive || !game) return;
  const dy = event.clientY - pointerY;
  if (Math.abs(dy) < SWIPE_PX || Math.abs(dy) < Math.abs(event.clientX - pointerX)) return;
  setFrostbiteWalking(game, 0);
  jumpFrostbite(game, dy < 0 ? -1 : 1);
  pointerActive = false;
}

function onPointerEnd(): void {
  pointerActive = false;
  stopWalking();
}

/** Na captura: as setas e o OK são do esquimó, não do motor espacial por trás. */
function onKeydown(event: KeyboardEvent): void {
  if (over.value || !game) return;
  const direction = directionOf(event);
  const ok = isOkKey(event);
  if (!direction && !ok) return;
  event.preventDefault();
  event.stopPropagation();
  if (direction === 'left' || direction === 'right') {
    setFrostbiteWalking(game, direction === 'left' ? -1 : 1);
    lastKeyAt = performance.now();
  } else if (!event.repeat) {
    // Segurar não repete pulo nem inversão: um toque, uma jogada.
    if (ok) reverseFrostbite(game);
    else jumpFrostbite(game, direction === 'up' ? -1 : 1);
  }
}

function onKeyup(event: KeyboardEvent): void {
  const direction = directionOf(event);
  if (direction === 'left' || direction === 'right') stopWalking();
}

/** O desenho é sempre 152×202; a tela só amplia, em múltiplos inteiros para o pixel ficar igual. */
function resize(): void {
  const parent = boardEl.value?.parentElement;
  if (!parent || !boardEl.value) return;
  const top = boardEl.value.getBoundingClientRect().top;
  const reserved = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) * 2.6;
  const available = window.innerHeight - top - reserved;
  const heightScale = (available / HEIGHT) * PIXEL_ASPECT;
  const scale = Math.max(1, Math.floor(Math.min(parent.clientWidth / WIDTH, heightScale)));
  boardSize.value = { width: WIDTH * scale, height: (HEIGHT * scale) / PIXEL_ASPECT };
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
  touch.value = window.matchMedia('(pointer: coarse)').matches;
  game = createFrostbite();
  context = canvasEl.value?.getContext('2d', { alpha: false }) ?? null;
  afterStep(game);
  resize();
  draw(performance.now());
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

useHead({ title: 'Pryma — Frostbite' });
</script>

<style scoped>
.frostbite-board {
  background: #264f9b;
}
.frostbite-canvas {
  image-rendering: pixelated;
}
</style>
