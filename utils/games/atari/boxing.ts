/**
 * Boxe (ringue visto de cima): você (luvas azuis) contra a máquina (luvas vermelhas).
 * FOGO dá um soco, alternando as mãos; soco na cabeça tira energia e empurra. Quem
 * está socando leva o dobro no contragolpe. Três rounds de 45 s: nocaute encerra na
 * hora; sem nocaute, ganha quem tiver mais energia. Venceu, vem um rival mais forte.
 * Dois jogadores: o Jogador 2 é o de luvas vermelhas; uma luta só, golpes iguais.
 */
import {
  clamp,
  defineArcadeGame,
  pixelDisc,
  randomBetween,
  type ArcadePlayers,
  type ArcadeState,
} from '~/utils/games/arcade/types';
import { ramp } from '~/utils/games/arcade/difficulty';
import { drawText } from '~/utils/games/arcade/pixelFont';

const W = 160;
const H = 120;
/** Ringue (dentro das cordas). */
const RL = 22;
const RR = 138;
const RT = 22;
const RB = 112;
const BODY_R = 6;
const HEAD_R = 3;
const SPEED = 46;
/** Soco: vai em PUNCH_OUT, volta em PUNCH_BACK. */
const PUNCH_OUT = 0.11;
const PUNCH_BACK = 0.2;
const GLOVE_REST = 6;
const GLOVE_REACH = 15;
const ROUND_TIME = 45;
const ROUNDS = 3;
const MAX_ENERGY = 100;
const BREAK_TIME = 2.2;

interface Boxer {
  x: number;
  y: number;
  energy: number;
  /** Tempo do soco em andamento (0 = parado) e a mão (0 esquerda, 1 direita). */
  punch: number;
  hand: 0 | 1;
  /** O soco atual já acertou (um acerto por soco). */
  landed: boolean;
  /** Atordoado depois de apanhar: não soca nem anda. */
  stun: number;
  /** Empurrão do golpe, que se esvai. */
  pushX: number;
  pushY: number;
  hits: number;
}

interface BoxingState extends ArcadeState {
  players: ArcadePlayers;
  you: Boxer;
  cpu: Boxer;
  round: number;
  clock: number;
  /** Pausa entre rounds / anúncio (s) e o texto dela. */
  pause: number;
  banner: string;
  fight: number;
  /** Fim da luta decidido; a próxima começa quando a pausa acaba. */
  nextFight: boolean;
  /** Máquina: para onde está andando de lado e quando decide de novo. */
  cpuStrafe: number;
  cpuThink: number;
  cpuBackOff: number;
}

function boxer(x: number, y: number): Boxer {
  return { x, y, energy: MAX_ENERGY, punch: 0, hand: 0, landed: false, stun: 0, pushX: 0, pushY: 0, hits: 0 };
}

function placeCorners(state: BoxingState): void {
  // Energia e golpes seguem para o próximo round.
  const { you, cpu } = state;
  state.you = { ...boxer(RL + 26, (RT + RB) / 2), energy: you?.energy ?? MAX_ENERGY, hits: you?.hits ?? 0 };
  state.cpu = { ...boxer(RR - 26, (RT + RB) / 2), energy: cpu?.energy ?? MAX_ENERGY, hits: cpu?.hits ?? 0 };
}

function startFight(state: BoxingState): void {
  state.you = boxer(RL + 26, (RT + RB) / 2);
  state.cpu = boxer(RR - 26, (RT + RB) / 2);
  state.round = 1;
  state.clock = ROUND_TIME;
  state.pause = BREAK_TIME;
  state.banner = state.players === 2 ? 'ROUND 1' : `LUTA ${state.fight}  ROUND 1`;
  state.nextFight = false;
  state.sounds.push('start');
}

/** Ângulo de quem olha para o outro. */
function facing(from: Boxer, to: Boxer): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** Posição da luva (0 esquerda, 1 direita), esticando durante o soco. */
function glove(b: Boxer, angle: number, hand: 0 | 1): { x: number; y: number } {
  const side = hand === 0 ? -1 : 1;
  let extend = 0;
  if (b.punch > 0 && b.hand === hand) {
    const t = b.punch;
    extend = t <= PUNCH_OUT ? t / PUNCH_OUT : 1 - (t - PUNCH_OUT) / PUNCH_BACK;
  }
  const dist = GLOVE_REST + (GLOVE_REACH - GLOVE_REST) * extend;
  const spread = 0.75 * (1 - extend * 0.8);
  return { x: b.x + Math.cos(angle + side * spread) * dist, y: b.y + Math.sin(angle + side * spread) * dist };
}

function throwPunch(b: Boxer): boolean {
  if (b.punch > 0 || b.stun > 0) return false;
  b.punch = 1e-6;
  b.hand = b.hand === 0 ? 1 : 0;
  b.landed = false;
  return true;
}

/** Avança o soco de `a` e confere se a luva chegou na cabeça de `b`. */
function advancePunch(state: BoxingState, a: Boxer, b: Boxer, dt: number, damageScale: number, isYou: boolean): void {
  if (a.punch <= 0) return;
  a.punch += dt;
  if (a.punch >= PUNCH_OUT + PUNCH_BACK) {
    a.punch = 0;
    return;
  }
  if (a.landed || a.punch > PUNCH_OUT * 1.4) return;
  const g = glove(a, facing(a, b), a.hand);
  if (Math.hypot(g.x - b.x, g.y - b.y) > HEAD_R + 3) return;
  a.landed = true;
  const counter = b.punch > 0 && b.punch < PUNCH_OUT;
  const damage = (randomBetween(5, 8) * damageScale) * (counter ? 2 : 1);
  b.energy = Math.max(0, b.energy - damage);
  b.stun = counter ? 0.45 : 0.22;
  b.punch = 0;
  const angle = facing(a, b);
  b.pushX = Math.cos(angle) * (counter ? 90 : 60);
  b.pushY = Math.sin(angle) * (counter ? 90 : 60);
  a.hits += 1;
  if (isYou && state.players === 1) state.score += counter ? 20 : 10;
  if (state.players === 2) state.versusScore = `${state.you.hits} × ${state.cpu.hits}`;
  state.sounds.push(counter ? 'ouch' : 'impact');
}

function moveBoxer(b: Boxer, other: Boxer, dx: number, dy: number, speed: number, dt: number): void {
  b.stun = Math.max(0, b.stun - dt);
  const len = Math.hypot(dx, dy) || 1;
  const can = b.stun <= 0 ? 1 : 0;
  b.x += ((dx / len) * speed * can + b.pushX) * dt;
  b.y += ((dy / len) * speed * can + b.pushY) * dt;
  b.pushX *= Math.max(0, 1 - dt * 8);
  b.pushY *= Math.max(0, 1 - dt * 8);
  b.x = clamp(b.x, RL + BODY_R, RR - BODY_R);
  b.y = clamp(b.y, RT + BODY_R, RB - BODY_R);
  // Os corpos não se atravessam.
  const gap = Math.hypot(b.x - other.x, b.y - other.y);
  const min = BODY_R * 2 + 1;
  if (gap < min && gap > 0) {
    b.x = clamp(other.x + ((b.x - other.x) / gap) * min, RL + BODY_R, RR - BODY_R);
    b.y = clamp(other.y + ((b.y - other.y) / gap) * min, RT + BODY_R, RB - BODY_R);
  }
}

function endFight(state: BoxingState, youWon: boolean, ko: boolean): void {
  if (state.players === 2) {
    const winner = youWon ? 1 : 2;
    state.over = true;
    state.overTitle = ko ? `Nocaute! Jogador ${winner} venceu` : `Jogador ${winner} venceu nos pontos`;
    state.overDetail = `Golpes: Jogador 1 ${state.you.hits} × ${state.cpu.hits} Jogador 2`;
    state.sounds.push('win');
    return;
  }
  if (!youWon) {
    state.over = true;
    state.overTitle = ko ? 'Nocaute! Você caiu' : 'A máquina venceu nos pontos';
    state.overDetail = `${state.score} pontos · chegou à luta ${state.fight}`;
    return;
  }
  state.score += ko ? 150 : 60;
  state.fight += 1;
  state.nextFight = true;
  state.pause = BREAK_TIME + 0.6;
  state.banner = ko ? 'NOCAUTE! VOCE VENCEU' : 'VITORIA NOS PONTOS';
  state.sounds.push('win');
}

function cpuThink(state: BoxingState, dt: number): { dx: number; dy: number; punch: boolean } {
  const { you, cpu } = state;
  const level = state.fight;
  const dist = Math.hypot(you.x - cpu.x, you.y - cpu.y);
  state.cpuThink -= dt;
  if (state.cpuThink <= 0) {
    state.cpuThink = randomBetween(0.4, 1.1);
    state.cpuStrafe = Math.random() < 0.5 ? -1 : 1;
    // Com pouca energia, recua de vez em quando.
    state.cpuBackOff = cpu.energy < 35 && Math.random() < 0.4 ? randomBetween(0.5, 1) : 0;
  }
  // Vê o seu soco saindo e às vezes recua (mais nos rivais fortes).
  if (you.punch > 0 && you.punch < dt * 1.5 && dist < GLOVE_REACH + 4 && Math.random() < ramp(level, 0.2, 0.6, 8)) {
    state.cpuBackOff = 0.25;
  }
  state.cpuBackOff = Math.max(0, state.cpuBackOff - dt);
  const angle = facing(cpu, you);
  const want = state.cpuBackOff > 0 ? 34 : 13;
  const toward = dist > want + 2 ? 1 : dist < want - 2 ? -1 : 0;
  const dx = Math.cos(angle) * toward - Math.sin(angle) * state.cpuStrafe * 0.6;
  const dy = Math.sin(angle) * toward + Math.cos(angle) * state.cpuStrafe * 0.6;
  const rate = ramp(level, 1.8, 4.2, 8);
  const punch = dist < GLOVE_REACH + 2 && Math.random() < rate * dt;
  return { dx, dy, punch };
}

export const boxing = defineArcadeGame<BoxingState>({
  id: 'boxe',
  title: 'Boxe',
  width: W,
  height: H,
  background: '#1a1420',
  hint: {
    keys: 'Setas andam no ringue, OK dá o soco. Acertar quem está socando vale o dobro.',
    touch: 'Joystick anda, FOGO dá o soco. Acertar quem está socando vale o dobro.',
  },
  versus: true,
  create(players) {
    const state = {
      players,
      versusScore: players === 2 ? '0 × 0' : undefined,
      score: 0,
      over: false,
      sounds: [],
      round: 1,
      clock: ROUND_TIME,
      pause: 0,
      banner: '',
      fight: 1,
      nextFight: false,
      cpuStrafe: 1,
      cpuThink: 0,
      cpuBackOff: 0,
    } as unknown as BoxingState;
    startFight(state);
    return state;
  },
  step(state, dt, input, input2) {
    if (state.pause > 0) {
      state.pause -= dt;
      if (state.pause <= 0) {
        state.banner = '';
        if (state.nextFight) startFight(state);
      }
      return;
    }

    const { you, cpu } = state;
    const level = state.fight;
    if (input.firePressed && throwPunch(you)) state.sounds.push('swing');
    moveBoxer(you, cpu, input.x, input.y, input.x || input.y ? SPEED : 0, dt);

    if (state.players === 2) {
      // Jogador 2: mesmos passos e mesmo soco do Jogador 1.
      if (input2.firePressed && throwPunch(cpu)) state.sounds.push('swing');
      moveBoxer(cpu, you, input2.x, input2.y, input2.x || input2.y ? SPEED : 0, dt);
    } else {
      const ai = cpuThink(state, dt);
      if (ai.punch && throwPunch(cpu)) state.sounds.push('swing');
      moveBoxer(cpu, you, ai.dx, ai.dy, ai.dx || ai.dy ? (state.cpuBackOff > 0 ? 1.5 : 1) * ramp(level, 38, 56, 8) : 0, dt);
    }

    advancePunch(state, you, cpu, dt, 1, true);
    advancePunch(state, cpu, you, dt, state.players === 2 ? 1 : ramp(level, 0.9, 1.45, 8), false);

    if (cpu.energy <= 0) return endFight(state, true, true);
    if (you.energy <= 0) return endFight(state, false, true);

    state.clock -= dt;
    if (state.clock > 0) return;
    if (state.round >= ROUNDS) {
      if (state.players === 2 && Math.round(you.energy) === Math.round(cpu.energy)) {
        state.over = true;
        state.overTitle = 'Empate';
        state.overDetail = `Golpes: Jogador 1 ${you.hits} × ${cpu.hits} Jogador 2`;
        return;
      }
      endFight(state, you.energy >= cpu.energy, false);
      return;
    }
    // Intervalo: cada um volta ao canto e recupera um pouco.
    state.round += 1;
    state.clock = ROUND_TIME;
    you.energy = Math.min(MAX_ENERGY, you.energy + 12);
    cpu.energy = Math.min(MAX_ENERGY, cpu.energy + 12);
    placeCorners(state);
    state.pause = BREAK_TIME;
    state.banner = `ROUND ${state.round}`;
    state.sounds.push('start');
  },
  draw(ctx, state) {
    ctx.fillStyle = '#1a1420';
    ctx.fillRect(0, 0, W, H);
    // Lona e cordas.
    ctx.fillStyle = '#c8b48a';
    ctx.fillRect(RL - 4, RT - 4, RR - RL + 8, RB - RT + 8);
    ctx.fillStyle = '#d8c69e';
    ctx.fillRect(RL, RT, RR - RL, RB - RT);
    ctx.fillStyle = '#bfa97c';
    ctx.fillRect((RL + RR) / 2 - 10, (RT + RB) / 2 - 10, 20, 20);
    const ropes = ['#e04848', '#f4f4f4', '#3a6ae0'];
    ropes.forEach((color, i) => {
      ctx.fillStyle = color;
      const o = i * 1.5 + 0.5;
      ctx.fillRect(RL - 4 + o, RT - 4 + o, RR - RL + 8 - o * 2, 1);
      ctx.fillRect(RL - 4 + o, RB + 3 - o, RR - RL + 8 - o * 2, 1);
      ctx.fillRect(RL - 4 + o, RT - 4 + o, 1, RB - RT + 8 - o * 2);
      ctx.fillRect(RR + 3 - o, RT - 4 + o, 1, RB - RT + 8 - o * 2);
    });
    // Postes dos cantos (azul do seu lado, vermelho do rival).
    ctx.fillStyle = '#3a6ae0';
    ctx.fillRect(RL - 6, RT - 6, 4, 4);
    ctx.fillRect(RL - 6, RB + 2, 4, 4);
    ctx.fillStyle = '#e04848';
    ctx.fillRect(RR + 2, RT - 6, 4, 4);
    ctx.fillRect(RR + 2, RB + 2, 4, 4);

    drawBoxer(ctx, state.cpu, state.you, '#f4f4f4', '#d83a3a', '#8a4a2a');
    drawBoxer(ctx, state.you, state.cpu, '#2a2a2a', '#3a7ae8', '#f0c090');

    // Placar: energia, round e relógio.
    ctx.fillStyle = '#0c0a10';
    ctx.fillRect(0, 0, W, 14);
    drawBar(ctx, 4, 8, state.you.energy, '#3a7ae8', false);
    drawBar(ctx, W - 54, 8, state.cpu.energy, '#d83a3a', true);
    const two = state.players === 2;
    drawText(ctx, two ? 'J1' : 'VOCE', 4, 1, '#8ab4ff', 1);
    drawText(ctx, two ? 'J2' : `RIVAL ${state.fight}`, W - 4, 1, '#ff8a8a', 1, 'right');
    const secs = Math.max(0, Math.ceil(state.clock));
    drawText(ctx, `R${state.round} 0:${String(secs).padStart(2, '0')}`, W / 2, 4, '#f4f4f4', 1, 'center');

    if (state.banner) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, H / 2 - 8, W, 15);
      drawText(ctx, state.banner, W / 2, H / 2 - 5, '#ffd23a', 2, 'center');
    }
  },
});

function drawBar(ctx: CanvasRenderingContext2D, x: number, y: number, energy: number, color: string, rightToLeft: boolean): void {
  const width = 50;
  ctx.fillStyle = '#3a3440';
  ctx.fillRect(x, y, width, 3);
  const fill = Math.round((width * energy) / MAX_ENERGY);
  ctx.fillStyle = energy < 30 ? '#ffd23a' : color;
  ctx.fillRect(rightToLeft ? x + width - fill : x, y, fill, 3);
}

/** Boxeador visto de cima: ombros (cor do calção), cabeça e as duas luvas. */
function drawBoxer(ctx: CanvasRenderingContext2D, b: Boxer, other: Boxer, hair: string, gloves: string, skin: string): void {
  const angle = facing(b, other);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  pixelDisc(ctx, b.x + 1, b.y + 2, BODY_R);
  // Ombros: uma faixa perpendicular a quem ele encara.
  ctx.fillStyle = skin;
  const px = -Math.sin(angle);
  const py = Math.cos(angle);
  for (let i = -BODY_R; i <= BODY_R; i += 1) pixelDisc(ctx, b.x + px * i * 0.8, b.y + py * i * 0.8, 2);
  // Pisca atordoado.
  ctx.fillStyle = b.stun > 0 && Math.floor(b.stun * 20) % 2 === 0 ? '#ffffff' : hair;
  pixelDisc(ctx, b.x, b.y, HEAD_R);
  ctx.fillStyle = gloves;
  for (const hand of [0, 1] as const) {
    const g = glove(b, angle, hand);
    pixelDisc(ctx, g.x, g.y, 2);
  }
}
