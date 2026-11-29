<template>
  <GameShell
    :title="game.title"
    :score-label="players === 2 ? 'J1 × J2' : game.scoreLabel ?? 'Pontos'"
    :score="players === 2 ? versusScore : score"
    :best="best"
    :hide-best="players === 2"
    :hint="hint"
  >
    <div ref="stageEl" class="atari-stage" :class="{ 'atari-stage--touch': touch, 'atari-stage--portrait': touch && portrait }">
      <!-- Toque: o joystick da esquerda é de verdade (arraste), o botão vermelho atira. -->
      <div
        v-if="touch"
        class="atari-touch atari-touch--stick"
        @pointerdown="onStickDown"
        @pointermove="onStickMove"
        @pointerup="onStickUp"
        @pointercancel="onStickUp"
        @lostpointercapture="onStickUp"
      >
        <AtariJoystick :x="touchInput.x" :y="touchInput.y" :fire="touchInput.fire" />
      </div>

      <div ref="boardEl" class="atari-board" :style="boardStyle">
        <canvas
          ref="canvasEl"
          :width="game.width"
          :height="game.height"
          class="atari-canvas"
          :aria-label="`Tela do ${game.title}`"
        />
        <span class="atari-board__scanlines" :style="scanlineStyle" aria-hidden="true" />
        <GameOverlay v-if="over" :title="overTitle" :detail="overDetail" @again="restart" />
      </div>

      <div v-if="touch" class="atari-touch atari-touch--fire">
        <button
          type="button"
          class="atari-fire"
          :class="{ 'atari-fire--held': touchInput.fire }"
          aria-label="Fogo"
          @pointerdown.prevent="onFireDown"
          @pointerup="onFireUp"
          @pointercancel="onFireUp"
          @pointerleave="onFireUp"
        >
          <span class="arcade-pixel">FOGO</span>
        </button>
      </div>
    </div>

    <!--
      Na TV, o QR fica embaixo do joystick (layout arcade). Jogos de dois: o do
      Jogador 1 na lateral P1 e o do Jogador 2 na P2.
    -->
    <Teleport v-if="mounted && phonePad.qrSvg.value" :to="versus ? '#arcade-side-left' : '#arcade-side'">
      <div v-if="!phonePad.padConnected.value" class="atari-qr">
        <!-- SVG gerado aqui pelo uqr a partir do nosso próprio link. -->
        <div class="atari-qr__code" v-html="phonePad.qrSvg.value" />
        <p class="atari-qr__title">{{ versus ? 'Jogador 1 pelo celular' : 'Jogue pelo celular' }}</p>
      </div>
      <p v-else class="atari-qr atari-qr__title" role="status">{{ versus ? 'Jogador 1 no celular' : 'Celular conectado' }}</p>
    </Teleport>
    <Teleport v-if="mounted && versus && phonePad.qrSvg2.value" to="#arcade-side">
      <div v-if="!phonePad.padConnected2.value" class="atari-qr">
        <div class="atari-qr__code" v-html="phonePad.qrSvg2.value" />
        <p class="atari-qr__title">Jogador 2: escaneie</p>
      </div>
      <p v-else class="atari-qr atari-qr__title" role="status">Jogador 2 conectado</p>
    </Teleport>
  </GameShell>
</template>

<script setup lang="ts">
import type { ArcadeGame, ArcadeInput, ArcadePlayers, ArcadeState } from '~/utils/games/arcade/types';
import { drawText, textWidth } from '~/utils/games/arcade/pixelFont';
import { loadBestScore, saveBestScore } from '~/utils/games/bestScore';
import { playMusic, playSound, setEngine, stopLoop } from '~/utils/games/sound';
import { directionOf, isOkKey } from '~/utils/remoteKeys';
import type { PadCommand, PadPlayer } from '~/composables/usePhoneGamepad';

const props = defineProps<{ game: ArcadeGame<any> }>();

/** Quadro longo (TV fraca, volta do segundo plano) não pode atravessar parede. */
const MAX_STEP_SECONDS = 0.05;
/**
 * Controle que não manda a tecla solta: solta sozinha se as repetições pararem.
 * O controle repete a cada ~50 ms depois da 1ª espera (~500 ms).
 */
const KEY_SILENCE_MS = 600;
/** O celular reenvia ← → a cada 300 ms enquanto segura. */
const PAD_SILENCE_MS = 900;

const stageEl = ref<HTMLElement | null>(null);
const boardEl = ref<HTMLElement | null>(null);
const canvasEl = ref<HTMLCanvasElement | null>(null);
const score = ref(0);
const best = ref(0);
const over = ref(false);
const overTitle = ref('Fim de jogo');
const overDetail = ref('');
const scale = ref(0);
const touch = ref(false);
const mounted = ref(false);
const portrait = usePortraitPhone();
const touchInput = reactive({ x: 0 as -1 | 0 | 1, y: 0 as -1 | 0 | 1, fire: false });
/** Jogo de confronto: o Jogador 2 pode tomar o lugar da máquina. */
const versus = computed(() => props.game.versus === true);
const players = ref<ArcadePlayers>(1);
const versusScore = ref('');

const boardStyle = computed(() =>
  scale.value
    ? { width: `${Math.round(props.game.width * scale.value)}px`, height: `${Math.round(props.game.height * scale.value)}px` }
    : { aspectRatio: `${props.game.width} / ${props.game.height}`, background: props.game.background },
);
/** Uma linha escura por linha do canvas, como a TV de tubo. */
const scanlineStyle = computed(() => {
  const step = scale.value;
  if (step < 2.5) return { display: 'none' };
  return {
    backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${step * 0.6}px, rgba(0,0,0,.22) ${step * 0.6}px, rgba(0,0,0,.22) ${step}px)`,
  };
});
const hint = computed(() => {
  if (players.value === 2) {
    return 'Dois jogadores: cada um no seu celular (setas no lado esquerdo, Fogo no direito).';
  }
  const base = phonePad.padConnected.value
    ? 'Controle pelo celular: setas no lado esquerdo, Fogo no direito.'
    : touch.value
      ? props.game.hint.touch
      : props.game.hint.keys;
  // No celular (toque) não há QR: lá não dá para jogar a dois.
  return versus.value && !touch.value ? `${base} · Dois jogadores: cada um escaneia o seu QR (P1 e P2).` : base;
});

let state: ArcadeState | null = null;
let context: CanvasRenderingContext2D | null = null;
let frame = 0;
let lastAt = 0;
/** Antes do primeiro comando o jogo fica parado, com "Aperte OK". */
let started = false;
/** Hora do último keydown de cada tecla (0 = solta). */
const keys = { left: 0, right: 0, up: 0, down: 0, ok: 0 };
const pad = { x: 0 as -1 | 0 | 1, y: 0 as -1 | 0 | 1, fire: false, moveAt: 0, upUntil: 0 };
let fireLatch = false;
const input: ArcadeInput = { x: 0, y: 0, fire: false, firePressed: false };

/* Jogador 2: só pelo celular do QR P2. */
const pad2 = { x: 0 as -1 | 0 | 1, y: 0 as -1 | 0 | 1, fire: false, moveAt: 0, upUntil: 0 };
let fireLatch2 = false;
const input2: ArcadeInput = { x: 0, y: 0, fire: false, firePressed: false };
/** Jogador 2 de quem joga sozinho: sempre parado. */
const IDLE_INPUT: ArcadeInput = { x: 0, y: 0, fire: false, firePressed: false };

function readInput(now: number): ArcadeInput {
  for (const name of ['left', 'right', 'up', 'down', 'ok'] as const) {
    if (keys[name] && now - keys[name] > KEY_SILENCE_MS) keys[name] = 0;
  }
  if (pad.x && now - pad.moveAt > PAD_SILENCE_MS) pad.x = 0;
  const keyX = keys.right > keys.left ? 1 : keys.left > keys.right ? -1 : 0;
  const keyY = keys.down > keys.up ? 1 : keys.up > keys.down ? -1 : 0;
  const padY = pad.y || (now < pad.upUntil ? -1 : 0);
  input.x = keyX || pad.x || touchInput.x;
  input.y = keyY || padY || touchInput.y;
  input.fire = Boolean(keys.ok) || pad.fire || touchInput.fire;
  input.firePressed = fireLatch;
  fireLatch = false;
  return input;
}

function readInput2(now: number): ArcadeInput {
  if (pad2.x && now - pad2.moveAt > PAD_SILENCE_MS) pad2.x = 0;
  input2.x = pad2.x;
  input2.y = pad2.y || (now < pad2.upUntil ? -1 : 0);
  input2.fire = pad2.fire;
  input2.firePressed = fireLatch2;
  fireLatch2 = false;
  return input2;
}

function drawWaiting(ctx: CanvasRenderingContext2D): void {
  const twoPlayers = players.value === 2;
  const text =
    twoPlayers || phonePad.padConnected.value ? 'APERTE UM BOTAO' : touch.value ? 'TOQUE EM FOGO' : 'APERTE OK';
  const { width, height } = props.game;
  const size = width >= 200 ? 2 : 1;
  const textW = textWidth(text, size);
  const y = Math.round(height * 0.42);
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.fillRect(Math.round(width / 2 - textW / 2 - 4 * size), y - 3 * size, textW + 8 * size, 11 * size);
  if (twoPlayers) {
    const label = '2 JOGADORES';
    const labelW = textWidth(label, size);
    ctx.fillRect(Math.round(width / 2 - labelW / 2 - 4 * size), y - 14 * size, labelW + 8 * size, 10 * size);
    drawText(ctx, label, width / 2, y - 11 * size, '#5fd3ff', size, 'center');
  }
  // Pisca devagar, como o "PRESS START".
  if (Math.floor(performance.now() / 450) % 2 === 0) drawText(ctx, text, width / 2, y, '#ffb648', size, 'center');
}

function afterStep(current: ArcadeState): void {
  for (const sound of current.sounds) playSound(sound);
  current.sounds.length = 0;
  if (current.score !== score.value) score.value = current.score;
  if (current.versusScore !== undefined && current.versusScore !== versusScore.value) versusScore.value = current.versusScore;
  if (current.over && !over.value) {
    setEngine(null);
    stopLoop();
    overTitle.value = current.overTitle ?? 'Fim de jogo';
    overDetail.value = current.overDetail ?? `${current.score} ${(props.game.scoreLabel ?? 'pontos').toLowerCase()}`;
    over.value = true;
    // Partida de dois não conta para o recorde (que é contra a máquina).
    if (players.value === 1 && current.score > best.value) {
      best.value = current.score;
      saveBestScore(props.game.id, current.score);
    }
  }
}

function loop(now: number): void {
  frame = 0;
  const current = state;
  if (!current || !context) return;
  const controls = readInput(now);
  const controls2 = players.value === 2 ? readInput2(now) : IDLE_INPUT;
  const pressed = (c: ArcadeInput) => c.x || c.y || c.fire || c.firePressed;
  if (!started && (pressed(controls) || pressed(controls2))) {
    started = true;
    // O aperto que começa o jogo não vira tiro.
    controls.firePressed = false;
    controls2.firePressed = false;
  }
  if (started) {
    props.game.step(current, Math.min(MAX_STEP_SECONDS, (now - lastAt) / 1000), controls, controls2);
    afterStep(current);
    // Mesma faixa de antes não reinicia (playMusic ignora).
    if (props.game.music) playMusic(current.over ? null : props.game.music(current));
  }
  lastAt = now;
  props.game.draw(context, current, now);
  if (!started) drawWaiting(context);
  if (!current.over && !document.hidden) frame = requestAnimationFrame(loop);
}

function start(): void {
  if (frame || !state || state.over) return;
  lastAt = performance.now();
  frame = requestAnimationFrame(loop);
}

function stop(): void {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  setEngine(null);
  stopLoop();
  playMusic(null);
}

function releaseAll(): void {
  Object.assign(keys, { left: 0, right: 0, up: 0, down: 0, ok: 0 });
  Object.assign(pad, { x: 0, y: 0, fire: false, upUntil: 0 });
  Object.assign(pad2, { x: 0, y: 0, fire: false, upUntil: 0 });
  Object.assign(touchInput, { x: 0, y: 0, fire: false });
}

/** Dois jogadores só com os dois celulares conectados (um QR para cada). */
function wantedPlayers(): ArcadePlayers {
  return versus.value && phonePad.padConnected.value && phonePad.padConnected2.value ? 2 : 1;
}

function newGame(): void {
  players.value = wantedPlayers();
  const fresh: ArcadeState = props.game.create(players.value);
  state = fresh;
  versusScore.value = fresh.versusScore ?? '';
}

function restart(): void {
  stop();
  releaseAll();
  newGame();
  started = false;
  over.value = false;
  score.value = 0;
  start();
}

/** Os dois celulares chegaram: a máquina sai e começa uma partida de dois. */
function joinPlayer2(): void {
  if (players.value === 2 || wantedPlayers() !== 2) return;
  restart();
}

/* ── Teclas: na captura, as setas e o OK são do jogo, não do motor espacial ── */

const KEY_OF_DIRECTION = { left: 'left', right: 'right', up: 'up', down: 'down' } as const;

function onKeydown(event: KeyboardEvent): void {
  if (over.value || !state) return;
  const direction = directionOf(event);
  const ok = isOkKey(event);
  if (!direction && !ok) return;
  event.preventDefault();
  event.stopPropagation();
  const now = performance.now();
  if (direction) {
    keys[KEY_OF_DIRECTION[direction]] = now;
  } else {
    if (!keys.ok) fireLatch = true;
    keys.ok = now;
  }
}

function onKeyup(event: KeyboardEvent): void {
  const direction = directionOf(event);
  if (direction) keys[KEY_OF_DIRECTION[direction]] = 0;
  else if (isOkKey(event)) keys.ok = 0;
}

/* ── Toque ── */

let stickPointer: number | null = null;

function aimStick(event: PointerEvent): void {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const dx = (event.clientX - (box.left + box.width / 2)) / (box.width / 2);
  const dy = (event.clientY - (box.top + box.height / 2)) / (box.height / 2);
  const dead = 0.28;
  touchInput.x = dx > dead ? 1 : dx < -dead ? -1 : 0;
  touchInput.y = dy > dead ? 1 : dy < -dead ? -1 : 0;
}

function onStickDown(event: PointerEvent): void {
  if (stickPointer !== null) return;
  stickPointer = event.pointerId;
  try {
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  } catch {
    // Sem captura: o dedo que sai da área solta o bastão.
  }
  aimStick(event);
}

function onStickMove(event: PointerEvent): void {
  if (event.pointerId === stickPointer) aimStick(event);
}

function onStickUp(event: PointerEvent): void {
  if (event.pointerId !== stickPointer) return;
  stickPointer = null;
  touchInput.x = 0;
  touchInput.y = 0;
}

function onFireDown(): void {
  if (over.value) return;
  if (!touchInput.fire) fireLatch = true;
  touchInput.fire = true;
}

function onFireUp(): void {
  touchInput.fire = false;
}

/* ── Celular como controle (TV) ── */

function latchFire(player: PadPlayer): void {
  if (player === 2) fireLatch2 = true;
  else fireLatch = true;
}

function onPadCommand(command: PadCommand, player: PadPlayer): void {
  // Celular P2 fora de um jogo de dois: ignora (o QR dele nem aparece).
  if (player === 2 && !versus.value) return;
  const target = player === 2 ? pad2 : pad;
  const now = performance.now();
  switch (command.t) {
    case 'again':
      if (over.value) restart();
      return;
    case 'move':
      target.x = command.v;
      target.moveAt = now;
      return;
    case 'boost':
      if (command.v) target.y = -1;
      else if (target.y === -1) target.y = 0;
      return;
    case 'crouch':
      if (command.v) target.y = 1;
      else if (target.y === 1) target.y = 0;
      return;
    case 'fire':
      if (command.v && !target.fire) latchFire(player);
      target.fire = command.v === 1;
      return;
    case 'jump':
      // API antiga, sem o layout do Atari: "Pular" vira um toque para cima.
      target.upUntil = now + 220;
      return;
    case 'attack':
      latchFire(player);
      return;
  }
}

const phonePad = usePhoneGamepad({
  game: 'atari',
  enabled: () => !window.matchMedia?.('(pointer: coarse)').matches,
  twoPlayers: props.game.versus === true,
  onCommand: onPadCommand,
  onPadLost: (player) => Object.assign(player === 2 ? pad2 : pad, { x: 0, y: 0, fire: false, upUntil: 0 }),
});

watch([over, phonePad.padConnected, phonePad.padConnected2], ([isOver, connected, connected2]) => {
  if (connected || connected2) phonePad.sendState(isOver);
});

// Os dois celulares conectados: partida de dois. Se um cair, a partida segue
// (pode voltar); a próxima, sem os dois, já é contra a máquina de novo.
watch([phonePad.padConnected, phonePad.padConnected2], ([one, two]) => {
  if (one && two) joinPlayer2();
});

/* ── Tamanho: escala inteira quando dá (pixels iguais), senão a que couber ── */

function resize(): void {
  const stage = stageEl.value;
  const board = boardEl.value;
  if (!stage || !board) return;
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const sideControls = touch.value && !portrait.value;
  const controlWidth = sideControls ? (stage.querySelector('.atari-touch') as HTMLElement | null)?.offsetWidth ?? 0 : 0;
  const availableWidth = stage.clientWidth - controlWidth * 2 - (sideControls ? rem * 1.5 : 0);
  const top = board.getBoundingClientRect().top;
  const below = touch.value && portrait.value ? rem * 11 : rem * 2.6;
  const availableHeight = window.innerHeight - top - below;
  const fit = Math.max(0.5, Math.min(availableWidth / props.game.width, availableHeight / props.game.height));
  const whole = Math.floor(fit);
  scale.value = whole >= 2 && whole / fit >= 0.8 ? whole : fit;
  context = canvasEl.value?.getContext('2d', { alpha: false }) ?? null;
  if (context) context.imageSmoothingEnabled = false;
}

function onVisibility(): void {
  if (document.hidden) {
    stop();
    releaseAll();
  } else {
    start();
  }
}

onMounted(() => {
  touch.value = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  mounted.value = true;
  best.value = loadBestScore(props.game.id);
  newGame();
  window.addEventListener('keydown', onKeydown, true);
  window.addEventListener('keyup', onKeyup, true);
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  // Os controles de toque entram no próximo quadro: mede depois deles.
  void nextTick(() => {
    resize();
    start();
  });
});

watch(portrait, () => void nextTick(resize));

onBeforeUnmount(() => {
  stop();
  window.removeEventListener('keydown', onKeydown, true);
  window.removeEventListener('keyup', onKeyup, true);
  window.removeEventListener('resize', resize);
  document.removeEventListener('visibilitychange', onVisibility);
});

useHead({ title: `Pryma — ${props.game.title}` });
</script>

<style scoped>
.atari-stage {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: center;
  gap: 1.5rem;
}

.atari-stage--portrait {
  flex-wrap: wrap;
  gap: 1rem;
}

.atari-stage--portrait .atari-board {
  order: -1;
  flex-basis: auto;
}

.atari-stage--portrait .atari-touch {
  flex: 1 1 40%;
}

/* Moldura da TV de tubo: plástico escuro em volta da tela. */
.atari-board {
  position: relative;
  flex: 0 0 auto;
  max-width: 100%;
  overflow: hidden;
  border-radius: 0.9rem;
  background: #000;
  box-shadow:
    0 0 0 0.55rem #1b1613,
    0 0 0 0.7rem #3b2f27,
    0 1.2rem 2.4rem rgba(0, 0, 0, 0.65);
}

.atari-canvas {
  display: block;
  width: 100%;
  height: 100%;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  touch-action: none;
}

.atari-board__scanlines {
  position: absolute;
  inset: 0;
  pointer-events: none;
  box-shadow: inset 0 0 2.5rem rgba(0, 0, 0, 0.55);
}

.atari-touch {
  flex: 0 0 auto;
  width: 7.5rem;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}

.atari-touch--fire {
  display: flex;
  justify-content: center;
}

.atari-fire {
  display: grid;
  place-items: center;
  width: 6.2rem;
  height: 6.2rem;
  border: 0.45rem solid #0b0b0b;
  border-radius: 50%;
  background: radial-gradient(circle at 38% 32%, #ff6a55, #c4231a 60%, #8a140e);
  color: #fff;
  font-size: 0.7rem;
  box-shadow: 0 0.4rem 0 #050505, 0 0.8rem 1.4rem rgba(0, 0, 0, 0.6);
  touch-action: none;
}

.atari-fire--held {
  transform: translateY(0.25rem);
  box-shadow: 0 0.15rem 0 #050505, 0 0.4rem 0.8rem rgba(0, 0, 0, 0.6);
}

.atari-qr {
  width: 100%;
  max-width: 7.5rem;
  padding: 0.45rem;
  border-radius: 0.5rem;
  background: rgba(0, 0, 0, 0.82);
  text-align: center;
}

.atari-qr__code {
  overflow: hidden;
  border-radius: 0.25rem;
  background: #fff;
}

.atari-qr__code :deep(svg) {
  display: block;
  width: 100%;
  height: auto;
}

.atari-qr__title {
  margin-top: 0.35rem;
  color: #fff;
  font-size: 0.68rem;
  font-weight: 700;
  line-height: 1.2;
}
</style>
