<template>
  <GameShell title="PacMan" :score="score" :best="best" :hint="hint">
    <div ref="boardEl" class="pacman-board relative mx-auto overflow-hidden rounded-md" :style="boardStyle">
      <canvas ref="canvasEl" width="28" height="30" class="block h-full w-full" aria-label="Labirinto" />
      <GameOverlay v-if="over" title="Fim de jogo" :detail="`Fase ${level}, ${score} pontos`" @again="restart" />
    </div>
  </GameShell>
</template>

<script setup lang="ts">
import { loadBestScore, saveBestScore } from '~/utils/games/bestScore';
import { playLoop, playSound, stopLoop, type LoopSound } from '~/utils/games/sound';
import {
  BONUS_CELL,
  MAZE,
  MAZE_COLS,
  MAZE_ROWS,
  createPacman,
  stepPacman,
  type Actor,
  type PacmanGame,
  type Ghost,
} from '~/utils/games/pacman';
import type { SpatialDirection } from '~/utils/spatial';

definePageMeta({ layout: 'arcade' });

const GAME = 'pacman';
const STEP_SECONDS = 1 / 60;
/** Quadro atrasado (TV engasgou): recupera até aqui, em vez de teletransportar. */
const MAX_CATCH_UP = 5;
const WALL = '#2b3bff';
const DOOR = '#ffb8de';
const PELLET = '#ffd9b8';
const PAC = '#ffe100';
const GHOST_COLORS = ['#ff2020', '#ffb8de', '#20e0e8', '#ffb847'];
const SCARED = '#2230d8';
const SCARED_BLINK = '#f4f4f4';
const BLINK_SECONDS = 2;
const FACE: Record<SpatialDirection, number> = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };
const EYE: Record<SpatialDirection, { x: number; y: number }> = {
  right: { x: 1, y: 0 },
  left: { x: -1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};

const boardEl = ref<HTMLElement | null>(null);
const canvasEl = ref<HTMLCanvasElement | null>(null);
const score = ref(0);
const best = ref(0);
const lives = ref(3);
const level = ref(1);
const over = ref(false);
const boardSize = ref({ width: 0, height: 0 });
const portrait = usePortraitPhone();

const boardStyle = computed(() =>
  boardSize.value.width ? { width: `${boardSize.value.width}px`, height: `${boardSize.value.height}px` } : undefined,
);
const hint = computed(() => {
  const controls = portrait.value ? 'Deslize para virar.' : 'Use as setas para virar.';
  return `Vidas: ${lives.value} · Fase ${level.value} · ${controls}`;
});

let game: PacmanGame | null = null;
let context: CanvasRenderingContext2D | null = null;
/** Labirinto e pastilhas prontos: a cada quadro só voltam os retângulos dos personagens. */
let maze: HTMLCanvasElement | null = null;
let mazeContext: CanvasRenderingContext2D | null = null;
let cell = 0;
let frame = 0;
let lastTime = 0;
let elapsed = 0;
let blinkOn = true;
let lastPhase = '';
let dirty: [number, number, number, number][] = [];

function wall(x: number, y: number): boolean {
  const tile = MAZE[y]?.[x];
  return tile === undefined ? false : tile === '#';
}

function drawWalls(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, MAZE_COLS * cell, MAZE_ROWS * cell);
  ctx.strokeStyle = WALL;
  ctx.lineWidth = Math.max(1, cell / 6);
  ctx.lineCap = 'round';
  ctx.beginPath();
  // Contorno: só a borda de cada parede que encosta num corredor, recuada como no fliperama.
  const inset = cell * 0.5;
  for (let y = 0; y < MAZE_ROWS; y += 1) {
    for (let x = 0; x < MAZE_COLS; x += 1) {
      if (!wall(x, y)) continue;
      const px = x * cell;
      const py = y * cell;
      const center = { x: px + inset, y: py + inset };
      for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
        if (wall(x + dx, y + dy)) {
          // Duas paredes vizinhas: liga os centros, mas só se a faixa não for maciça.
          const massive = dx ? wall(x, y - 1) && wall(x + 1, y - 1) && wall(x, y + 1) && wall(x + 1, y + 1) : wall(x - 1, y) && wall(x - 1, y + 1) && wall(x + 1, y) && wall(x + 1, y + 1);
          if (massive) continue;
          ctx.moveTo(center.x, center.y);
          ctx.lineTo(center.x + dx * cell, center.y + dy * cell);
        }
      }
    }
  }
  ctx.stroke();

  ctx.fillStyle = DOOR;
  MAZE.forEach((row, y) => {
    [...row].forEach((tile, x) => {
      if (tile === '-') ctx.fillRect(x * cell, y * cell + cell * 0.4, cell, Math.max(2, cell * 0.2));
    });
  });
}

function drawPellet(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const size = Math.max(2, Math.round(cell / 4));
  ctx.fillStyle = PELLET;
  ctx.fillRect(x * cell + (cell - size) / 2, y * cell + (cell - size) / 2, size, size);
}

function rebuildMaze(current: PacmanGame): void {
  if (!mazeContext) return;
  drawWalls(mazeContext);
  for (let y = 0; y < MAZE_ROWS; y += 1) {
    for (let x = 0; x < MAZE_COLS; x += 1) {
      if (current.pellets[y * MAZE_COLS + x] === 1) drawPellet(mazeContext, x, y);
    }
  }
  context?.drawImage(maze!, 0, 0);
  dirty = [];
}

function restoreRect(x: number, y: number, w: number, h: number): void {
  context?.drawImage(maze!, x, y, w, h, x, y, w, h);
}

function markDirty(px: number, py: number, radius: number): void {
  const size = Math.ceil(radius * 2) + 4;
  const x = Math.max(0, Math.floor(px - radius - 2));
  const y = Math.max(0, Math.floor(py - radius - 2));
  dirty.push([x, y, size, size]);
}

function actorCenter(actor: Actor): { x: number; y: number } {
  return { x: (actor.x + 0.5) * cell, y: (actor.y + 0.5) * cell };
}

function drawPac(ctx: CanvasRenderingContext2D, current: PacmanGame): void {
  const { x, y } = actorCenter(current.pac);
  const radius = cell * 0.75;
  markDirty(x, y, radius);
  let mouth: number;
  if (current.phase === 'dying') {
    // Abre até sumir, como quando o fantasma pega.
    mouth = Math.PI * Math.min(1, 1 - current.phaseTimer / 1.3);
  } else {
    const moving = current.phase === 'playing' && current.pac.direction;
    const position = current.pac.x + current.pac.y;
    mouth = moving ? 0.1 + Math.abs(((position * 2) % 2) - 1) * 0.7 : 0.4;
  }
  const face = current.pac.direction ? FACE[current.pac.direction] : 0;
  ctx.fillStyle = PAC;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, radius, face + mouth, face + Math.PI * 2 - mouth);
  ctx.closePath();
  ctx.fill();
}

function drawGhost(ctx: CanvasRenderingContext2D, current: PacmanGame, ghost: Ghost): void {
  const { x, y } = actorCenter(ghost);
  const radius = cell * 0.75;
  markDirty(x, y, radius + 1);
  const eaten = ghost.state === 'eaten';
  const blinking = ghost.scared && current.frightenedTimer < BLINK_SECONDS && blinkOn;
  if (!eaten) {
    ctx.fillStyle = ghost.scared ? (blinking ? SCARED_BLINK : SCARED) : GHOST_COLORS[ghost.index]!;
    ctx.beginPath();
    ctx.arc(x, y - radius * 0.1, radius, Math.PI, 0);
    const bottom = y + radius;
    ctx.lineTo(x + radius, bottom);
    // Barra ondulada, que alterna com o movimento.
    const waves = 3;
    const step = (radius * 2) / (waves * 2);
    const shift = Math.floor((ghost.x + ghost.y) * 2) % 2 ? step * 0.5 : 0;
    for (let index = 0; index < waves * 2; index += 1) {
      const px = x + radius - step * (index + 1);
      ctx.lineTo(px, bottom - (index % 2 === 0 ? radius * 0.3 + (shift ? 1 : 0) : 0));
    }
    ctx.closePath();
    ctx.fill();
  }
  if (ghost.scared) {
    ctx.fillStyle = blinking ? '#d02020' : '#ffd9b8';
    const size = Math.max(1, radius * 0.2);
    ctx.fillRect(x - radius * 0.45, y - radius * 0.3, size, size);
    ctx.fillRect(x + radius * 0.25, y - radius * 0.3, size, size);
    ctx.fillRect(x - radius * 0.5, y + radius * 0.35, radius, Math.max(1, radius * 0.12));
    return;
  }
  const look = ghost.direction ? EYE[ghost.direction] : EYE.left;
  for (const side of [-0.38, 0.38]) {
    const ex = x + radius * side;
    const ey = y - radius * 0.2;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(ex, ey, radius * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a2ad8';
    ctx.beginPath();
    ctx.arc(ex + look.x * radius * 0.12, ey + look.y * radius * 0.12, radius * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Bônus, em forma de cereja. */
function drawBonus(ctx: CanvasRenderingContext2D): void {
  const x = (BONUS_CELL.x + 0.5) * cell;
  const y = (BONUS_CELL.y + 0.5) * cell;
  markDirty(x, y, cell);
  ctx.fillStyle = '#ff2020';
  for (const [dx, dy] of [[-0.28, 0.15], [0.28, 0.25]] as const) {
    ctx.beginPath();
    ctx.arc(x + dx * cell, y + dy * cell, cell * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#2ecc40';
  ctx.lineWidth = Math.max(1, cell / 10);
  ctx.beginPath();
  ctx.moveTo(x - 0.28 * cell, y);
  ctx.lineTo(x + 0.2 * cell, y - 0.5 * cell);
  ctx.lineTo(x + 0.28 * cell, y + 0.1 * cell);
  ctx.stroke();
}

/** Pastilhas de poder piscam, então ficam fora do fundo pronto. */
function drawPowerPellets(ctx: CanvasRenderingContext2D, current: PacmanGame): void {
  if (!blinkOn) return;
  const radius = cell * 0.42;
  ctx.fillStyle = PELLET;
  for (let y = 0; y < MAZE_ROWS; y += 1) {
    const row = MAZE[y]!;
    if (!row.includes('o')) continue;
    for (let x = 0; x < MAZE_COLS; x += 1) {
      if (current.pellets[y * MAZE_COLS + x] !== 2) continue;
      ctx.beginPath();
      ctx.arc((x + 0.5) * cell, (y + 0.5) * cell, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function restorePowerPellets(): void {
  for (let y = 0; y < MAZE_ROWS; y += 1) {
    if (!MAZE[y]!.includes('o')) continue;
    for (let x = 0; x < MAZE_COLS; x += 1) {
      if (MAZE[y]![x] === 'o') restoreRect(x * cell, y * cell, cell, cell);
    }
  }
}

function drawText(ctx: CanvasRenderingContext2D, text: string, color: string): void {
  const x = (MAZE_COLS / 2) * cell;
  const y = 16.5 * cell;
  ctx.font = `bold ${Math.round(cell * 1.1)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  dirty.push([Math.floor(x - cell * 6), Math.floor(y - cell), cell * 12, cell * 2]);
}

function draw(current: PacmanGame): void {
  const ctx = context;
  if (!ctx || !mazeContext) return;
  if (current.mazeReset) {
    current.mazeReset = false;
    current.cleared = [];
    rebuildMaze(current);
  }
  for (const index of current.cleared) {
    const x = (index % MAZE_COLS) * cell;
    const y = Math.floor(index / MAZE_COLS) * cell;
    mazeContext.fillStyle = '#000';
    mazeContext.fillRect(x, y, cell, cell);
    restoreRect(x, y, cell, cell);
  }
  current.cleared = [];

  for (const [x, y, w, h] of dirty) restoreRect(x, y, w, h);
  dirty = [];
  restorePowerPellets();

  drawPowerPellets(ctx, current);
  if (current.bonusTimer > 0) drawBonus(ctx);
  drawPac(ctx, current);
  if (current.phase !== 'dying') {
    for (const ghost of current.ghosts) drawGhost(ctx, current, ghost);
  }
  if (current.phase === 'ready') drawText(ctx, 'PRONTO!', PAC);
  if (current.phase === 'cleared') drawText(ctx, 'FASE LIMPA!', '#ffffff');
}

let wakaHigh = false;

function playSounds(current: PacmanGame): void {
  for (const sound of current.sounds) {
    if (sound === 'pellet') {
      playSound(wakaHigh ? 'wakaHigh' : 'wakaLow');
      wakaHigh = !wakaHigh;
    } else {
      playSound(sound);
    }
  }
  current.sounds = [];
  playLoop(loopFor(current));
}

/** Sirene só com a partida rolando; muda com o medo e com fantasma voltando para casa. */
function loopFor(current: PacmanGame): LoopSound | null {
  if (current.phase !== 'playing') return null;
  if (current.ghosts.some((ghost) => ghost.state === 'eaten')) return 'returning';
  return current.frightenedTimer > 0 ? 'scared' : 'siren';
}

function finish(current: PacmanGame): void {
  over.value = true;
  stopLoop();
  if (current.score > best.value) {
    best.value = current.score;
    saveBestScore(GAME, current.score);
  }
}

/** Passo fixo: a velocidade do jogo é a mesma com a TV a 60 ou a 20 quadros por segundo. */
function loop(time: number): void {
  frame = 0;
  const current = game;
  if (!current) return;
  const delta = lastTime ? Math.min((time - lastTime) / 1000, MAX_CATCH_UP * STEP_SECONDS) : STEP_SECONDS;
  lastTime = time;
  elapsed += delta;
  while (elapsed >= STEP_SECONDS) {
    stepPacman(current, STEP_SECONDS);
    elapsed -= STEP_SECONDS;
  }
  blinkOn = Math.floor(time / 180) % 2 === 0;

  // Só escreve no estado da tela o que mudou: re-render do Vue por quadro pesaria.
  if (current.score !== score.value) score.value = current.score;
  if (current.lives !== lives.value) lives.value = current.lives;
  if (current.level !== level.value) level.value = current.level;
  if (current.phase !== lastPhase) {
    lastPhase = current.phase;
    if (current.phase === 'playing' || current.phase === 'ready') dirty.push([0, 0, MAZE_COLS * cell, MAZE_ROWS * cell]);
  }

  playSounds(current);
  draw(current);
  if (current.phase === 'over') {
    finish(current);
    return;
  }
  frame = requestAnimationFrame(loop);
}

function start(): void {
  cancelAnimationFrame(frame);
  lastTime = 0;
  elapsed = 0;
  frame = requestAnimationFrame(loop);
}

function restart(): void {
  game = createPacman();
  over.value = false;
  score.value = 0;
  lives.value = game.lives;
  level.value = game.level;
  lastPhase = '';
  start();
}

/** Casa inteira em pixels, calculada no JS: linhas finas ficam nítidas em qualquer tela. */
function resize(): void {
  const canvas = canvasEl.value;
  const parent = boardEl.value?.parentElement;
  if (!canvas || !parent || !boardEl.value || !game) return;
  // O topo do próprio tabuleiro: acima dele ainda há o cabeçalho do jogo.
  const top = boardEl.value.getBoundingClientRect().top;
  // Sobra para a dica abaixo do tabuleiro.
  const reserved = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) * 2.6;
  const available = window.innerHeight - top - reserved;
  cell = Math.max(8, Math.floor(Math.min(parent.clientWidth / MAZE_COLS, available / MAZE_ROWS)));
  canvas.width = cell * MAZE_COLS;
  canvas.height = cell * MAZE_ROWS;
  boardSize.value = { width: canvas.width, height: canvas.height };
  context = canvas.getContext('2d', { alpha: false });
  maze = maze ?? document.createElement('canvas');
  maze.width = canvas.width;
  maze.height = canvas.height;
  mazeContext = maze.getContext('2d', { alpha: false });
  rebuildMaze(game);
}

function onVisibility(): void {
  if (document.hidden) {
    cancelAnimationFrame(frame);
    frame = 0;
    stopLoop(); // parado no segundo plano, o som não pode continuar
  } else if (game && !over.value && !frame) {
    start();
  }
}

useGameControls(
  () => boardEl.value,
  (direction) => {
    if (game) game.wanted = direction;
  },
  () => !over.value,
);

onMounted(() => {
  best.value = loadBestScore(GAME);
  game = createPacman();
  lives.value = game.lives;
  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  start();
});

onBeforeUnmount(() => {
  stopLoop();
  cancelAnimationFrame(frame);
  window.removeEventListener('resize', resize);
  document.removeEventListener('visibilitychange', onVisibility);
});

useHead({ title: 'Pryma — PacMan' });
</script>

<style scoped>
.pacman-board {
  background: #000;
}
</style>
