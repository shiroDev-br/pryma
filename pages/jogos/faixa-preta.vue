<template>
  <GameShell title="Faixa Preta" :score="score" :best="best" :hint="hint">
    <div class="relative mx-auto w-full" :style="boardStyle">
      <div ref="boardEl" class="faixa-board relative w-full overflow-hidden rounded-md">
        <canvas
          ref="canvasEl"
          :width="CANVAS_WIDTH"
          :height="CANVAS_HEIGHT"
          class="faixa-canvas block w-full"
          aria-label="Faixa Preta"
        />

        <p v-if="banner" class="faixa-banner" role="status">{{ banner }}</p>

        <!-- TV: QR para jogar com o celular como controle. Some quando o celular entra. -->
        <div v-if="phonePad.qrSvg.value && !phonePad.padConnected.value" class="faixa-qr">
          <!-- SVG gerado aqui pelo uqr a partir do nosso próprio link. -->
          <div class="faixa-qr__code" v-html="phonePad.qrSvg.value" />
          <p class="faixa-qr__title">Jogue pelo celular</p>
          <p class="faixa-qr__hint">Aponte a câmera para o código</p>
        </div>
        <p v-else-if="phonePad.padConnected.value" class="faixa-phone" role="status">
          <Icon name="material-symbols:mobile-rounded" class="h-4 w-4" aria-hidden="true" />
          Celular conectado
        </p>

        <GameOverlay v-if="ended" :title="endTitle" :detail="endDetail" @again="restart" />
      </div>

      <!-- Toque: mesmos comandos do controle. Na TV este bloco nem existe. -->
      <div v-if="touch && !ended" class="faixa-pad select-none">
        <div class="flex gap-2">
          <button
            v-for="button in MOVE_BUTTONS"
            :key="button.label"
            type="button"
            class="faixa-touch"
            :aria-label="button.label"
            @pointerdown.prevent="holdMove(button.move)"
            @pointerup="releaseMove"
            @pointercancel="releaseMove"
            @pointerleave="releaseMove"
          >
            <Icon :name="button.icon" class="mx-auto h-6 w-6" aria-hidden="true" />
          </button>
        </div>
        <div class="flex gap-2">
          <button type="button" class="faixa-touch" aria-label="Abaixar" @pointerdown.prevent="touchCrouch">
            <Icon name="material-symbols:arrow-downward-rounded" class="mx-auto h-6 w-6" aria-hidden="true" />
          </button>
          <button type="button" class="faixa-touch" aria-label="Pular" @pointerdown.prevent="touchJump">
            <Icon name="material-symbols:arrow-upward-rounded" class="mx-auto h-6 w-6" aria-hidden="true" />
          </button>
          <button type="button" class="faixa-touch faixa-touch--main" @pointerdown.prevent="touchAttack">Golpe</button>
        </div>
      </div>
    </div>
  </GameShell>
</template>

<script setup lang="ts">
import { loadBestScore, saveBestScore } from '~/utils/games/bestScore';
import {
  CHAPTERS,
  STEP,
  createFaixaPreta,
  pressAttack,
  pressCrouch,
  pressJump,
  stepFaixaPreta,
  type FaixaGame,
  type FaixaSound,
} from '~/utils/games/faixaPreta';
import { CANVAS_HEIGHT, CANVAS_WIDTH, drawFaixaPreta } from '~/utils/games/faixaPretaDraw';
import { BOSS_THEME, CHAPTER_THEMES } from '~/utils/games/faixaPretaMusic';
import { playMusic, playSound, type GameSound } from '~/utils/games/sound';
import { directionOf, isOkKey } from '~/utils/remoteKeys';
import type { PadCommand } from '~/composables/usePhoneGamepad';

definePageMeta({ layout: 'arcade' });

const GAME = 'faixa-preta';
/** TV lenta: no máximo 4 passos por quadro, em vez de acumular atraso. */
const MAX_STEPS = 4;
/** Controle que não manda a tecla solta: para de andar se as repetições pararem. */
const KEY_SILENCE_MS = 900;
const SOUNDS: Record<FaixaSound, GameSound> = {
  punch: 'swing',
  kick: 'swingLow',
  smash: 'impact',
  block: 'clank',
  hurt: 'ouch',
  item: 'bonus',
  clear: 'cleared',
  over: 'death',
  won: 'win',
  jump: 'cluck',
};
const MOVE_BUTTONS = [
  { label: 'Esquerda', move: -1 as const, icon: 'material-symbols:arrow-back-rounded' },
  { label: 'Direita', move: 1 as const, icon: 'material-symbols:arrow-forward-rounded' },
];

const boardEl = ref<HTMLElement | null>(null);
const canvasEl = ref<HTMLCanvasElement | null>(null);
const score = ref(0);
const best = ref(0);
const ended = ref(false);
const won = ref(false);
const reachedChapter = ref(0);
const boardWidth = ref(0);
const touch = ref(false);
/** Texto com acento fica em HTML; o placar é letra de pixel, dentro do canvas. */
const banner = ref('');

/** Em pé, os botões vêm depois do tabuleiro: a altura vai no tabuleiro, não na moldura. */
const boardStyle = computed(() =>
  boardWidth.value ? { width: `${boardWidth.value}px` } : undefined,
);
const hint = computed(() =>
  phonePad.padConnected.value
    ? 'Controle pelo celular: ← → anda, Pular, Abaixar e Golpe. Abaixar e pular: pulo alto.'
    : touch.value
    ? 'Soco em pé. Abaixado: rasteira. No ar: voadora. Abaixar e pular: pulo alto.'
    : '← → anda · ↑ pula · ↓ abaixa · OK golpeia: soco em pé, rasteira abaixado, voadora no ar. ↓ e ↑: pulo alto.',
);
const endTitle = computed(() => (won.value ? 'Você venceu!' : 'Fim de jogo'));
const endDetail = computed(() =>
  won.value
    ? `Os seis capítulos, ${score.value} pontos`
    : `${score.value} pontos. Recomeça no capítulo ${reachedChapter.value + 1}.`,
);

let game: FaixaGame | null = null;
let context: CanvasRenderingContext2D | null = null;
let frame = 0;
let lastAt = 0;
let pending = 0;
let lastMoveKeyAt = 0;

function bannerOf(current: FaixaGame): string {
  if (current.phase === 'intro') return `Capítulo ${current.chapter + 1}: ${CHAPTERS[current.chapter]?.title ?? ''}`;
  if (current.phase === 'clear') return 'Capítulo vencido!';
  return current.messageTime > 0 ? current.message : '';
}

function syncMusic(current: FaixaGame): void {
  if (current.phase === 'play') playMusic(CHAPTER_THEMES[current.chapter] ?? null);
  else if (current.phase === 'boss') playMusic(BOSS_THEME);
  else playMusic(null);
}

function afterSteps(current: FaixaGame): void {
  syncMusic(current);
  if (current.sounds.length) {
    for (const sound of current.sounds) playSound(SOUNDS[sound]);
    current.sounds.length = 0;
  }
  if (current.score !== score.value) score.value = current.score;
  banner.value = bannerOf(current);
  if ((current.phase === 'over' || current.phase === 'won') && !ended.value) {
    ended.value = true;
    won.value = current.phase === 'won';
    reachedChapter.value = current.chapter;
    if (current.score > best.value) {
      best.value = current.score;
      saveBestScore(GAME, current.score);
    }
  }
}

function loop(now: number): void {
  frame = 0;
  const current = game;
  if (!current || !context) return;
  if (current.input.move && lastMoveKeyAt && now - lastMoveKeyAt > KEY_SILENCE_MS) releaseMove();
  pending += (now - lastAt) / 1000;
  lastAt = now;
  let steps = Math.floor(pending / STEP);
  pending -= steps * STEP;
  if (steps > MAX_STEPS) {
    steps = MAX_STEPS;
    pending = 0;
  }
  for (let step = 0; step < steps; step += 1) stepFaixaPreta(current);
  afterSteps(current);
  drawFaixaPreta(context, current, now / 1000);
  if (!ended.value && !document.hidden) frame = requestAnimationFrame(loop);
}

function start(): void {
  if (frame || ended.value || !game) return;
  lastAt = performance.now();
  pending = 0;
  frame = requestAnimationFrame(loop);
}

function stop(): void {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  playMusic(null);
}

/** Perdeu: volta ao capítulo em que parou. Venceu: do começo. */
function restart(): void {
  stop();
  game = createFaixaPreta(won.value ? 0 : reachedChapter.value);
  ended.value = false;
  won.value = false;
  score.value = 0;
  start();
}

function holdMove(move: -1 | 1): void {
  if (game) game.input.move = move;
}

function releaseMove(): void {
  lastMoveKeyAt = 0;
  if (game) game.input.move = 0;
}

function touchCrouch(): void {
  if (game) pressCrouch(game);
}

function touchJump(): void {
  if (game) pressJump(game);
}

function touchAttack(): void {
  if (game) pressAttack(game);
}

/* ---------- Celular como controle (só na TV) ---------- */

function onPadCommand(command: PadCommand): void {
  if (command.t === 'again') {
    if (ended.value) restart();
    return;
  }
  if (!game || ended.value) return;
  switch (command.t) {
    case 'move':
      if (command.v) {
        game.input.move = command.v;
        // O celular reenvia enquanto segura: se parar de chegar, o lutador para.
        lastMoveKeyAt = performance.now();
      } else {
        releaseMove();
      }
      break;
    case 'crouch':
      if (command.v) pressCrouch(game);
      game.input.crouch = command.v === 1;
      break;
    case 'jump':
      pressJump(game);
      break;
    case 'attack':
      pressAttack(game);
      break;
  }
}

function releasePad(): void {
  releaseMove();
  if (game) game.input.crouch = false;
}

const phonePad = usePhoneGamepad({
  game: 'faixa-preta',
  enabled: () => !window.matchMedia?.('(pointer: coarse)').matches,
  onCommand: onPadCommand,
  onPadLost: releasePad,
});

// O celular mostra "Jogar de novo" quando o jogo acaba.
watch([ended, phonePad.padConnected], ([isEnded, connected]) => {
  if (connected) phonePad.sendState(isEnded);
});

/** Na captura: setas e OK são do lutador, não do motor espacial por trás. */
function onKeydown(event: KeyboardEvent): void {
  if (ended.value || !game) return;
  const direction = directionOf(event);
  const ok = isOkKey(event);
  if (!direction && !ok) return;
  event.preventDefault();
  event.stopPropagation();
  if (ok) {
    if (!event.repeat) pressAttack(game);
    return;
  }
  if (direction === 'left' || direction === 'right') {
    game.input.move = direction === 'left' ? -1 : 1;
    lastMoveKeyAt = performance.now();
  } else if (!event.repeat) {
    if (direction === 'up') pressJump(game);
    else pressCrouch(game);
  } else if (direction === 'down') {
    pressCrouch(game); // segurando ↓: continua abaixado
  }
}

function onKeyup(event: KeyboardEvent): void {
  const direction = directionOf(event);
  if (direction === 'left' || direction === 'right') releaseMove();
}

function resize(): void {
  const wrapper = boardEl.value?.parentElement;
  const parent = wrapper?.parentElement;
  if (!parent || !wrapper) return;
  const top = wrapper.getBoundingClientRect().top;
  // Em pé, os botões ficam embaixo; deitado, por cima da tela.
  const belowBoard = touch.value && window.innerHeight > window.innerWidth ? 8 : 3;
  const reserved = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) * belowBoard;
  const available = window.innerHeight - top - reserved;
  boardWidth.value = Math.floor(Math.min(parent.clientWidth, (available * CANVAS_WIDTH) / CANVAS_HEIGHT));
}

function onVisibility(): void {
  if (document.hidden) {
    stop();
    releaseMove();
  } else {
    start();
  }
}

onMounted(() => {
  touch.value = !!window.matchMedia?.('(pointer: coarse)').matches;
  best.value = loadBestScore(GAME);
  game = createFaixaPreta();
  // Sem transparência: o navegador não precisa misturar o canvas com o fundo da página.
  context = canvasEl.value?.getContext('2d', { alpha: false }) ?? null;
  if (context) context.imageSmoothingEnabled = false;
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

useHead({ title: 'Pryma — Faixa Preta' });
</script>

<style scoped>
.faixa-board {
  background: #111;
}

.faixa-canvas {
  aspect-ratio: 16 / 9;
  image-rendering: pixelated;
  touch-action: none;
}

.faixa-banner {
  position: absolute;
  top: 38%;
  left: 50%;
  max-width: 90%;
  padding: 0.4rem 0.9rem;
  transform: translateX(-50%);
  border-radius: 0.4rem;
  background: rgba(0, 0, 0, 0.78);
  color: #ffe14d;
  font-size: 1.05rem;
  font-weight: 700;
  text-align: center;
  white-space: nowrap;
  pointer-events: none;
}

.faixa-qr {
  position: absolute;
  top: 15%;
  right: 1.5%;
  width: 8.5rem;
  padding: 0.5rem 0.5rem 0.55rem;
  border-radius: 0.6rem;
  background: rgba(0, 0, 0, 0.8);
  text-align: center;
  pointer-events: none;
}

.faixa-qr__code {
  overflow: hidden;
  border-radius: 0.3rem;
  background: #fff;
}

.faixa-qr__code :deep(svg) {
  display: block;
  width: 100%;
  height: auto;
}

.faixa-qr__title {
  margin-top: 0.4rem;
  color: #fff;
  font-size: 0.8rem;
  font-weight: 700;
}

.faixa-qr__hint {
  color: rgba(255, 255, 255, 0.7);
  font-size: 0.65rem;
  line-height: 1.25;
}

.faixa-phone {
  position: absolute;
  top: 15%;
  right: 1.5%;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.6rem;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.7);
  color: #fff;
  font-size: 0.75rem;
  font-weight: 600;
  pointer-events: none;
}

.faixa-pad {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  margin-top: 0.75rem;
}

/* Celular deitado: por cima da tela, para o jogo ocupar a altura toda. */
@media (orientation: landscape) {
  .faixa-pad {
    position: absolute;
    inset: auto 0.4rem 0.4rem;
    margin: 0;
    opacity: 0.72;
  }
}

.faixa-touch {
  height: 3.25rem;
  min-width: 3.25rem;
  padding: 0 0.5rem;
  border-radius: 0.75rem;
  border: 1px solid var(--color-border);
  background: var(--color-surface-elevated);
  color: var(--color-text);
  font-weight: 700;
  touch-action: none;
}

.faixa-touch--main {
  background: var(--color-blue-dark);
}
</style>
