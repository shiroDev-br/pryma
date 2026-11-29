<template>
  <GameShell title="River Raid" :score="score" :best="best" :hint="hint">
    <div class="relative mx-auto" :style="boardStyle">
    <div ref="boardEl" class="river-board relative h-full w-full overflow-hidden rounded-md">
      <canvas
        ref="canvasEl"
        width="16"
        height="22"
        class="block h-full w-full touch-none"
        aria-label="Rio do River Raid"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @pointerleave="onPointerUp"
      />
      <GameOverlay
        v-if="over"
        title="Fim de jogo"
        :detail="`${score} pontos`"
        @again="restart"
      />
    </div>
    <!-- Ao lado do rio, na TV: o celular vira controle. -->
    <div v-if="phonePad.qrSvg.value && !phonePad.padConnected.value" class="river-qr">
      <!-- SVG gerado aqui pelo uqr a partir do nosso próprio link. -->
      <div class="river-qr__code" v-html="phonePad.qrSvg.value" />
      <p class="river-qr__title">Jogue pelo celular</p>
      <p class="river-qr__hint">Aponte a câmera para o código</p>
    </div>
    <p v-else-if="phonePad.padConnected.value" class="river-phone" role="status">
      <Icon name="material-symbols:mobile-rounded" class="h-4 w-4" aria-hidden="true" />
      Celular conectado
    </p>
    </div>
  </GameShell>
</template>

<script setup lang="ts">
import { loadBestScore, saveBestScore } from '~/utils/games/bestScore';
import {
  createRiverRaid,
  fire,
  PLANE_SCREEN_Y,
  RIVER_CENTER,
  RIVER_COLUMNS,
  riverRow,
  stepRiverRaid,
  VIEW_ROWS,
  type RiverRaidGame,
  type RiverSound,
  type Thing,
} from '~/utils/games/riverRaid';
import { playSound, type GameSound } from '~/utils/games/sound';
import { directionOf, isOkKey } from '~/utils/remoteKeys';
import type { PadCommand } from '~/composables/usePhoneGamepad';

definePageMeta({ layout: 'arcade' });

const GAME = 'river-raid';
/** Faixa de baixo com o marcador de combustível e as vidas. */
const HUD_ROWS = 2;
const ROWS = VIEW_ROWS + HUD_ROWS;
/** Quadro longo (TV fraca, volta do segundo plano) não pode atravessar margem. */
const MAX_STEP_SECONDS = 0.05;
/** Controle que não manda a tecla solta: solta sozinho se as repetições pararem. */
const KEY_SILENCE_MS = 900;
/** Seta segurada repete a cada ~50 ms depois da 1ª espera (~500 ms) do controle. */
const STEER_SILENCE_MS = 550;
const SOUNDS: Record<RiverSound, GameSound> = {
  shot: 'shot',
  boom: 'boom',
  fuel: 'refuel',
  low: 'lowFuel',
  bridge: 'bonus',
  life: 'extraLife',
  over: 'death',
};
const COLORS = {
  bank: '#3e8a34',
  bankEdge: '#2f6d27',
  water: '#2c4fb4',
  road: '#5b5b5b',
  bridge: '#a5793a',
  plane: '#e9d24a',
  hud: '#16181d',
};

const boardEl = ref<HTMLElement | null>(null);
const canvasEl = ref<HTMLCanvasElement | null>(null);
const score = ref(0);
const best = ref(0);
const over = ref(false);
const boardSize = ref({ width: 0, height: 0 });
const portrait = usePortraitPhone();
const coarse = ref(false);

const boardStyle = computed(() =>
  boardSize.value.width ? { width: `${boardSize.value.width}px`, height: `${boardSize.value.height}px` } : undefined,
);
const hint = computed(() =>
  phonePad.padConnected.value
    ? 'Controle pelo celular: ← → desviam, Acelera, Freia (trava devagar até apertar de novo) e Atira.'
    : coarse.value || portrait.value
    ? 'Segure e arraste para desviar: o avião atira sozinho. Passe por cima do FUEL.'
    : '← → desviam · ↑ acelera · ↓ trava devagar (↓ de novo solta) · OK atira. Passe por cima do FUEL.',
);

let game: RiverRaidGame | null = null;
let context: CanvasRenderingContext2D | null = null;
let cell = 0;
let frame = 0;
let lastAt = 0;
const keys = { steer: 0, throttle: 0, fire: 0 };
/** Botões do celular seguros agora (o celular avisa quando solta). */
const pad = { steer: 0 as -1 | 0 | 1, throttle: 0 as -1 | 0 | 1, boost: false, brake: false, fire: false, moveAt: 0 };
/** Dedo na tela: o avião vai até ele e atira. */
let touchX: number | null = null;
/**
 * Freio travado: um toque em ↓ deixa o avião devagar até o próximo toque em ↓
 * (segurar não é preciso). `brakeAt` é o último ↓ recebido: o controle repete a
 * tecla segurada, e repetição não pode destravar.
 */
const slowLocked = ref(false);
let brakeAt = 0;
const BRAKE_REPEAT_MS = 600;

function toggleBrake(now: number): void {
  const held = now - brakeAt < BRAKE_REPEAT_MS;
  brakeAt = now;
  if (!held) slowLocked.value = !slowLocked.value;
}

function rowTop(worldY: number): number {
  // y do mundo cresce para cima; no canvas, para baixo.
  return (VIEW_ROWS - (worldY - (game?.distance ?? 0))) * cell;
}

function drawRiver(ctx: CanvasRenderingContext2D, current: RiverRaidGame): void {
  const width = RIVER_COLUMNS * cell;
  ctx.fillStyle = COLORS.bank;
  ctx.fillRect(0, 0, width, VIEW_ROWS * cell);
  const first = Math.floor(current.distance);
  ctx.fillStyle = COLORS.water;
  for (let index = first; index <= first + VIEW_ROWS; index += 1) {
    const row = riverRow(current, index);
    if (!row) continue;
    const top = Math.floor(rowTop(index + 1));
    const height = Math.ceil(rowTop(index)) - top;
    if (row.road) {
      ctx.fillStyle = COLORS.road;
      ctx.fillRect(0, top, width, height);
      ctx.fillStyle = '#e8c33a';
      for (let x = 0; x < width; x += cell) ctx.fillRect(x, top + height / 2 - 1, cell / 2, 2);
      ctx.fillStyle = COLORS.water;
    }
    const outerLeft = (RIVER_CENTER - row.half) * cell;
    if (!row.island) {
      ctx.fillRect(outerLeft, top, row.half * 2 * cell, height);
    } else {
      const arm = (row.half - row.island) * cell;
      ctx.fillRect(outerLeft, top, arm, height);
      ctx.fillRect((RIVER_CENTER + row.island) * cell, top, arm, height);
    }
  }
}

function drawThing(ctx: CanvasRenderingContext2D, thing: Thing, now: number): void {
  const x = thing.x * cell;
  const y = rowTop(thing.y);
  const w = thing.w * cell;
  const h = thing.h * cell;
  const left = x - w / 2;
  const top = y - h / 2;
  const facing = thing.vx >= 0 ? 1 : -1;
  switch (thing.kind) {
    case 'ship':
      ctx.fillStyle = '#1b1d22';
      ctx.fillRect(left, top + h * 0.45, w, h * 0.55);
      ctx.fillStyle = '#d8d8d0';
      ctx.fillRect(left + w * 0.3, top, w * 0.4, h * 0.5);
      ctx.fillStyle = '#c73b3b';
      ctx.fillRect(left + (facing > 0 ? w * 0.85 : 0), top + h * 0.45, w * 0.15, h * 0.25);
      break;
    case 'heli': {
      ctx.fillStyle = '#2f7d4a';
      ctx.fillRect(left + w * 0.2, top + h * 0.35, w * 0.6, h * 0.5);
      ctx.fillRect(facing > 0 ? left : left + w * 0.6, top + h * 0.5, w * 0.4, h * 0.15);
      // Hélice girando.
      ctx.fillStyle = '#e6e6e6';
      const spin = Math.floor(now / 70) % 2 === 0;
      ctx.fillRect(spin ? left : left + w * 0.3, top + h * 0.15, spin ? w : w * 0.4, Math.max(2, h * 0.1));
      break;
    }
    case 'jet':
      ctx.fillStyle = '#7fb8f0';
      ctx.fillRect(left, top + h * 0.35, w, h * 0.3);
      ctx.fillRect(left + w * 0.35, top, w * 0.2, h);
      ctx.fillStyle = '#1b3a66';
      ctx.fillRect(facing > 0 ? left + w * 0.85 : left, top + h * 0.35, w * 0.15, h * 0.3);
      break;
    case 'fuel': {
      ctx.fillStyle = '#d9473e';
      ctx.fillRect(left, top, w, h);
      ctx.fillStyle = '#f2f2ec';
      const band = h / 9;
      for (let i = 1; i < 9; i += 2) ctx.fillRect(left, top + i * band, w, band * 0.6);
      ctx.fillStyle = '#5a1712';
      ctx.font = `bold ${Math.round(cell * 0.32)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      'FUEL'.split('').forEach((letter, i) => ctx.fillText(letter, x, top + band * (1.3 + i * 2)));
      break;
    }
    case 'bridge':
      ctx.fillStyle = COLORS.bridge;
      ctx.fillRect(left, top, w, h);
      ctx.fillStyle = '#e8c33a';
      ctx.fillRect(left, top + h / 2 - 1, w, 2);
      break;
  }
}

function drawPlane(ctx: CanvasRenderingContext2D, current: RiverRaidGame): void {
  if (current.exploding > 0 || current.over) return;
  const x = current.planeX * cell;
  const y = (VIEW_ROWS - PLANE_SCREEN_Y) * cell;
  const unit = cell / 8;
  // Asas mais curtas virando, como o sprite do Atari.
  const wing = current.steer ? 2.5 : 3.5;
  ctx.fillStyle = COLORS.plane;
  ctx.fillRect(x - unit * 0.75, y - unit * 3.5, unit * 1.5, unit * 7);
  ctx.fillRect(x - unit * wing, y - unit * 0.5, unit * wing * 2, unit * 1.5);
  ctx.fillRect(x - unit * 1.75, y + unit * 2.5, unit * 3.5, unit);
}

function drawHud(ctx: CanvasRenderingContext2D, current: RiverRaidGame): void {
  const top = VIEW_ROWS * cell;
  const width = RIVER_COLUMNS * cell;
  ctx.fillStyle = COLORS.hud;
  ctx.fillRect(0, top, width, HUD_ROWS * cell);

  // Marcador E ½ F, com o ponteiro.
  const gaugeLeft = cell * 0.6;
  const gaugeWidth = cell * 8;
  const gaugeTop = top + cell * 0.45;
  const gaugeHeight = cell * 1.1;
  ctx.fillStyle = '#2a2d34';
  ctx.fillRect(gaugeLeft, gaugeTop, gaugeWidth, gaugeHeight);
  ctx.fillStyle = '#f2f2ec';
  ctx.font = `bold ${Math.round(cell * 0.55)}px sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('E', gaugeLeft + cell * 0.2, gaugeTop + gaugeHeight / 2);
  ctx.textAlign = 'center';
  ctx.fillText('½', gaugeLeft + gaugeWidth / 2, gaugeTop + gaugeHeight / 2);
  ctx.textAlign = 'right';
  ctx.fillText('F', gaugeLeft + gaugeWidth - cell * 0.2, gaugeTop + gaugeHeight / 2);
  const low = current.fuel < 0.25;
  ctx.fillStyle = low && Math.floor(performance.now() / 250) % 2 === 0 ? '#ff5a4a' : COLORS.plane;
  ctx.fillRect(gaugeLeft + current.fuel * (gaugeWidth - 4), gaugeTop, 4, gaugeHeight);

  // Freio travado: aviso piscando entre o marcador e as vidas.
  if (slowLocked.value && Math.floor(performance.now() / 500) % 2 === 0) {
    ctx.fillStyle = '#ffe14d';
    ctx.font = `bold ${Math.round(cell * 0.5)}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('LENTO', gaugeLeft + gaugeWidth + cell * 0.3, gaugeTop + gaugeHeight / 2);
  }

  // Vidas que sobram (o avião na tela não conta).
  ctx.fillStyle = COLORS.plane;
  const spare = Math.max(0, current.lives - 1);
  for (let i = 0; i < Math.min(spare, 5); i += 1) {
    const x = width - cell * (0.9 + i * 1.2);
    const y = top + cell;
    ctx.fillRect(x - cell * 0.08, y - cell * 0.35, cell * 0.16, cell * 0.7);
    ctx.fillRect(x - cell * 0.4, y - cell * 0.05, cell * 0.8, cell * 0.16);
  }
}

function draw(now: number): void {
  const ctx = context;
  const current = game;
  if (!ctx || !current || !cell) return;
  drawRiver(ctx, current);
  const top = current.distance + VIEW_ROWS + 1;
  for (const thing of current.things) {
    if (!thing.dead && thing.y > current.distance - 1 && thing.y < top) drawThing(ctx, thing, now);
  }
  if (current.missile) {
    ctx.fillStyle = COLORS.plane;
    ctx.fillRect(current.missile.x * cell - 1.5, rowTop(current.missile.y), 3, cell * 0.6);
  }
  for (const explosion of current.explosions) {
    const size = cell * (0.6 + explosion.age * 3);
    ctx.fillStyle = explosion.age < 0.25 ? '#ffd54a' : '#ff7a2f';
    ctx.fillRect(explosion.x * cell - size / 2, rowTop(explosion.y) - size / 2, size, size);
  }
  drawPlane(ctx, current);
  if (current.waiting && !current.over) drawReady(ctx);
  drawHud(ctx, current);
}

/** Parado no ponto de saída: o jogo só anda com o primeiro comando. */
function drawReady(ctx: CanvasRenderingContext2D): void {
  const text = phonePad.padConnected.value
    ? 'Aperte qualquer botão'
    : coarse.value || portrait.value
      ? 'Toque para começar'
      : 'Aperte OK ou uma seta';
  const y = VIEW_ROWS * cell * 0.42;
  ctx.font = `bold ${Math.round(cell * 0.75)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const width = ctx.measureText(text).width + cell;
  const x = (RIVER_COLUMNS * cell) / 2;
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(x - width / 2, y - cell * 0.7, width, cell * 1.4);
  ctx.fillStyle = '#ffe14d';
  ctx.fillText(text, x, y);
}

function afterStep(current: RiverRaidGame): void {
  for (const sound of current.sounds) playSound(SOUNDS[sound]);
  current.sounds = [];
  if (current.score !== score.value) score.value = current.score;
  if (current.over && !over.value) {
    over.value = true;
    if (current.score > best.value) {
      best.value = current.score;
      saveBestScore(GAME, current.score);
    }
  }
}

function applyInput(current: RiverRaidGame, now: number): void {
  readInput(current, now);
  // Parado esperando (início ou depois de explodir): o freio travado não pode dar a partida.
  if (slowLocked.value && !current.waiting) current.throttle = -1;
}

function readInput(current: RiverRaidGame, now: number): void {
  if (touchX !== null) {
    const gap = touchX - current.planeX;
    current.steer = Math.abs(gap) < 0.25 ? 0 : gap > 0 ? 1 : -1;
    current.throttle = 0;
    fire(current);
    return;
  }
  if (pad.steer || pad.boost || pad.brake || pad.fire) {
    // O celular reenvia ← → enquanto segura: se parar de chegar, solta.
    if (pad.steer && now - pad.moveAt > KEY_SILENCE_MS) pad.steer = 0;
    current.steer = pad.steer;
    current.throttle = pad.boost ? 1 : 0;
    if (pad.fire) fire(current);
    return;
  }
  // Sem tecla solta nem repetição há um tempo: o controle parou de mandar.
  // Virar solta mais cedo: 0,9 s de curva sem querer joga o avião na margem.
  if (keys.steer && now - keys.steer > STEER_SILENCE_MS) keys.steer = 0;
  if (keys.throttle && now - keys.throttle > KEY_SILENCE_MS) keys.throttle = 0;
  if (keys.fire && now - keys.fire > KEY_SILENCE_MS) keys.fire = 0;
  if (!keys.steer) current.steer = 0;
  if (!keys.throttle) current.throttle = 0;
  if (keys.fire) fire(current);
}

function loop(now: number): void {
  frame = 0;
  const current = game;
  if (!current) return;
  applyInput(current, now);
  stepRiverRaid(current, Math.min(MAX_STEP_SECONDS, (now - lastAt) / 1000));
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
  game = createRiverRaid();
  slowLocked.value = false;
  over.value = false;
  score.value = 0;
  start();
}

function pointerColumn(event: PointerEvent): number | null {
  const box = canvasEl.value?.getBoundingClientRect();
  if (!box || !box.width) return null;
  return ((event.clientX - box.left) / box.width) * RIVER_COLUMNS;
}

function onPointerDown(event: PointerEvent): void {
  if (!game || game.over) return;
  touchX = pointerColumn(event);
}

function onPointerMove(event: PointerEvent): void {
  if (touchX === null) return;
  touchX = pointerColumn(event);
}

function onPointerUp(): void {
  touchX = null;
  if (game) game.steer = 0;
}

/** Na captura: as setas e o OK são do avião, não do motor espacial por trás. */
function onKeydown(event: KeyboardEvent): void {
  if (over.value || !game) return;
  const direction = directionOf(event);
  const ok = isOkKey(event);
  if (!direction && !ok) return;
  event.preventDefault();
  event.stopPropagation();
  const now = performance.now();
  if (ok) {
    keys.fire = now;
    fire(game);
  } else if (direction === 'left' || direction === 'right') {
    keys.steer = now;
    game.steer = direction === 'right' ? 1 : -1;
  } else if (direction === 'down') {
    if (!event.repeat) {
      toggleBrake(now);
      // ↓ também dá a partida (como OK e as outras setas), mas não no meio da explosão.
      if (game.exploding <= 0) game.waiting = false;
    } else {
      brakeAt = now;
    }
  } else {
    keys.throttle = now;
    game.throttle = 1;
  }
}

function onKeyup(event: KeyboardEvent): void {
  const direction = directionOf(event);
  if (isOkKey(event)) keys.fire = 0;
  else if (direction === 'left' || direction === 'right') keys.steer = 0;
  else if (direction === 'up') keys.throttle = 0;
  // Soltou de verdade: o próximo ↓ destrava na hora.
  else if (direction === 'down') brakeAt = 0;
}

/* ---------- Celular como controle (só na TV) ---------- */

function onPadCommand(command: PadCommand): void {
  if (command.t === 'again') {
    if (over.value) restart();
    return;
  }
  if (!game || over.value) return;
  switch (command.t) {
    case 'move':
      pad.steer = command.v;
      pad.moveAt = performance.now();
      game.steer = command.v;
      break;
    case 'boost':
      pad.boost = command.v === 1;
      break;
    case 'crouch':
      // Botão Freia do celular também trava/destrava (só no apertar).
      if (command.v === 1 && !pad.brake) toggleBrake(performance.now());
      pad.brake = command.v === 1;
      if (!pad.brake) brakeAt = 0;
      break;
    case 'fire':
      pad.fire = command.v === 1;
      if (pad.fire) fire(game);
      break;
    case 'attack':
      fire(game);
      break;
  }
}

function releasePad(): void {
  Object.assign(pad, { steer: 0, boost: false, brake: false, fire: false });
  if (game) {
    game.steer = 0;
    game.throttle = 0;
  }
}

const phonePad = usePhoneGamepad({
  game: 'river-raid',
  enabled: () => !window.matchMedia?.('(pointer: coarse)').matches,
  onCommand: onPadCommand,
  onPadLost: releasePad,
});

// O celular mostra os botões do River Raid e o "Jogar de novo" no fim.
watch([over, phonePad.padConnected], ([isOver, connected]) => {
  if (connected) phonePad.sendState(isOver);
});

/** Casa inteira em pixels: margens nítidas e sem tremer. */
function resize(): void {
  const canvas = canvasEl.value;
  // O quadro mede a coluna do GameShell (o pai direto tem o tamanho do próprio quadro).
  const parent = boardEl.value?.parentElement?.parentElement;
  if (!canvas || !parent || !boardEl.value) return;
  const top = boardEl.value.getBoundingClientRect().top;
  const reserved = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) * 2.6;
  const available = window.innerHeight - top - reserved;
  cell = Math.max(10, Math.floor(Math.min(parent.clientWidth / RIVER_COLUMNS, available / ROWS)));
  canvas.width = cell * RIVER_COLUMNS;
  canvas.height = cell * ROWS;
  boardSize.value = { width: canvas.width, height: canvas.height };
  context = canvas.getContext('2d', { alpha: false });
  draw(performance.now());
}

function onVisibility(): void {
  if (document.hidden) {
    stop();
    keys.steer = 0;
    keys.throttle = 0;
    keys.fire = 0;
  } else {
    start();
  }
}

onMounted(() => {
  coarse.value = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  best.value = loadBestScore(GAME);
  game = createRiverRaid();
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

useHead({ title: 'Pryma — River Raid' });
</script>

<style scoped>
.river-board {
  background: #3e8a34;
}

.river-qr {
  position: absolute;
  top: 0;
  left: calc(100% + 1.5rem);
  width: 8.5rem;
  padding: 0.5rem 0.5rem 0.55rem;
  border-radius: 0.6rem;
  background: rgba(0, 0, 0, 0.8);
  text-align: center;
  pointer-events: none;
}

.river-qr__code {
  overflow: hidden;
  border-radius: 0.3rem;
  background: #fff;
}

.river-qr__code :deep(svg) {
  display: block;
  width: 100%;
  height: auto;
}

.river-qr__title {
  margin-top: 0.4rem;
  color: #fff;
  font-size: 0.8rem;
  font-weight: 700;
}

.river-qr__hint {
  color: rgba(255, 255, 255, 0.7);
  font-size: 0.65rem;
  line-height: 1.25;
}

.river-phone {
  position: absolute;
  top: 0;
  left: calc(100% + 1.5rem);
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  white-space: nowrap;
  padding: 0.25rem 0.6rem;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.7);
  color: #fff;
  font-size: 0.8rem;
}
</style>
