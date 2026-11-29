/**
 * Pitfall!: atravesse a selva atrás dos tesouros antes do relógio zerar. Pule os
 * buracos e os troncos (tronco tira pontos), balance no cipó sobre o piche e pise
 * nos crocodilos só com a boca fechada. Cada tela da selva é sempre a mesma.
 */
import { defineArcadeGame, type ArcadeState } from '~/utils/games/arcade/types';
import { ramp, rampInt } from '~/utils/games/arcade/difficulty';
import { drawText } from '~/utils/games/arcade/pixelFont';

const W = 160;
const H = 120;
const GROUND = 80;
const CANOPY = 30;
const RUN_SPEED = 46;
const JUMP_SPEED = 102;
const GRAVITY = 335;
const HARRY_W = 8;
const HARRY_H = 14;
const START_SCORE = 2000;
const TIME = 180;
const LIVES = 3;
const LOG_SPEED = 26;
const LOG_PENALTY = 100;
const HOLE = { from: 70, to: 90 };
const TAR = { from: 42, to: 118 };
const POND = { from: 46, to: 114 };
const CROCS = [58, 76, 94];
const CROC_W = 10;
const VINE_PIVOT = { x: 80, y: CANOPY + 2 };
const VINE_LENGTH = 32;
const TREASURES = [
  { name: 'saco', points: 2000, color: '#c9c9c9' },
  { name: 'prata', points: 3000, color: '#e8e8f8' },
  { name: 'ouro', points: 4000, color: '#ffd84a' },
  { name: 'anel', points: 5000, color: '#7fe0ff' },
];

type Hazard = 'logs' | 'hole' | 'tar' | 'croc';

interface Screen {
  hazard: Hazard;
  logs: number;
  treasure: number | null;
  treasureX: number;
  trees: number[];
}

/** Mesma tela sempre igual: número da tela → sorteio fixo. */
function hash(value: number): number {
  let x = (value + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

function screenAt(index: number): Screen {
  const h = hash(index);
  // Quanto mais longe do começo, pior: perto só troncos e buracos; piche a
  // partir da 3ª tela, crocodilos a partir da 6ª.
  const far = Math.abs(index);
  const hazards: Hazard[] =
    far < 3 ? ['logs', 'hole', 'logs'] : far < 6 ? ['logs', 'hole', 'tar', 'logs', 'hole'] : ['logs', 'hole', 'tar', 'croc', 'logs', 'hole'];
  const hazard = index === 0 ? 'logs' : hazards[h % hazards.length]!;
  const hasTreasure = index !== 0 && (h >>> 5) % 3 === 0;
  return {
    hazard,
    logs: Math.min(1 + ((h >>> 8) % 3), rampInt(far + 1, 1, 3, 8)),
    treasure: hasTreasure ? (h >>> 11) % TREASURES.length : null,
    treasureX: (h >>> 14) % 2 ? 132 : 22,
    trees: (h >>> 3) % 2 ? [10, 48, 110, 146] : [24, 62, 98, 136],
  };
}

interface PitfallState extends ArcadeState {
  screen: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  airborne: boolean;
  facing: 1 | -1;
  onVine: boolean;
  vineCooldown: number;
  falling: boolean;
  deadFor: number;
  lives: number;
  timeLeft: number;
  logs: number[];
  logHitCooldown: number;
  collected: Set<number>;
  clock: number;
  jumpHeld: boolean;
  flash: { text: string; for: number } | null;
}

function vineEnd(clock: number): { x: number; y: number; angle: number } {
  const angle = Math.sin(clock * 2.1) * 0.95;
  return { x: VINE_PIVOT.x + Math.sin(angle) * VINE_LENGTH, y: VINE_PIVOT.y + Math.cos(angle) * VINE_LENGTH, angle };
}

function crocOpen(clock: number): boolean {
  return clock % 3 > 1.6;
}

function placeLogs(state: PitfallState): void {
  const screen = screenAt(state.screen);
  state.logs = screen.hazard === 'logs' ? Array.from({ length: screen.logs }, (_, i) => 100 + i * 22) : [];
}

function die(state: PitfallState): void {
  if (state.deadFor > 0) return;
  state.deadFor = 1.3;
  state.lives -= 1;
  state.sounds.push('death');
}

function respawn(state: PitfallState): void {
  state.x = 8;
  state.y = GROUND;
  state.vx = 0;
  state.vy = 0;
  state.airborne = false;
  state.onVine = false;
  state.falling = false;
}

/** O que há embaixo dos pés: chão firme, ou um buraco que derruba. */
function groundAt(state: PitfallState, x: number): 'solid' | 'pit' {
  const screen = screenAt(state.screen);
  const feetLeft = x + 2;
  const feetRight = x + HARRY_W - 2;
  const inside = (from: number, to: number): boolean => feetLeft >= from && feetRight <= to;
  if (screen.hazard === 'hole' && inside(HOLE.from, HOLE.to)) return 'pit';
  if (screen.hazard === 'tar' && inside(TAR.from, TAR.to)) return 'pit';
  if (screen.hazard === 'croc' && inside(POND.from, POND.to)) {
    const onHead = CROCS.some((cx) => feetRight > cx && feetLeft < cx + CROC_W);
    return onHead ? 'solid' : 'pit';
  }
  return 'solid';
}

export const pitfall = defineArcadeGame<PitfallState>({
  id: 'pitfall',
  title: 'Pitfall!',
  width: W,
  height: H,
  background: '#1a4a1a',
  hint: {
    keys: '← → correm · OK ou ↑ pula · OK solta o cipó. Ache os tesouros antes de o tempo acabar.',
    touch: 'Joystick corre · FOGO pula e solta o cipó. Ache os tesouros.',
  },
  create() {
    const state: PitfallState = {
      score: START_SCORE,
      over: false,
      sounds: [],
      screen: 0,
      x: 8,
      y: GROUND,
      vx: 0,
      vy: 0,
      airborne: false,
      facing: 1,
      onVine: false,
      vineCooldown: 0,
      falling: false,
      deadFor: 0,
      lives: LIVES,
      timeLeft: TIME,
      logs: [],
      logHitCooldown: 0,
      collected: new Set(),
      clock: 0,
      jumpHeld: false,
      flash: null,
    };
    placeLogs(state);
    return state;
  },
  step(state, dt, input) {
    state.clock += dt;
    state.timeLeft -= dt;
    if (state.flash) {
      state.flash.for -= dt;
      if (state.flash.for <= 0) state.flash = null;
    }
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      state.over = true;
      state.overTitle = 'O tempo acabou';
      state.overDetail = `${state.score} pontos · ${state.collected.size} tesouros`;
      return;
    }
    const screen = screenAt(state.screen);
    for (let i = 0; i < state.logs.length; i += 1) {
      state.logs[i] = ((state.logs[i]! - LOG_SPEED * ramp(Math.abs(state.screen) + 1, 0.6, 1.3, 12) * dt) % (W + 10) + W + 10) % (W + 10);
    }

    if (state.deadFor > 0) {
      state.deadFor -= dt;
      if (state.falling) state.y += 70 * dt;
      if (state.deadFor <= 0) {
        if (state.lives <= 0) {
          state.over = true;
          state.overDetail = `${state.score} pontos · ${state.collected.size} tesouros`;
          return;
        }
        respawn(state);
      }
      return;
    }

    const jump = (input.firePressed || input.y < 0) && !state.jumpHeld;
    state.jumpHeld = input.fire || input.y < 0;
    state.vineCooldown -= dt;

    if (state.onVine) {
      const end = vineEnd(state.clock);
      const before = state.x;
      state.x = end.x - HARRY_W / 2;
      state.y = end.y + HARRY_H - 3;
      const swing = (state.x - before) / Math.max(dt, 0.001);
      if (jump || input.y > 0) {
        state.onVine = false;
        state.vineCooldown = 0.5;
        state.airborne = true;
        // Solta com um impulso no sentido do balanço: dá para alcançar a outra margem.
        const push = swing === 0 ? state.facing * 30 : swing + Math.sign(swing) * 15;
        state.vx = Math.max(-70, Math.min(70, push));
        state.vy = -80;
        if (state.vx) state.facing = state.vx > 0 ? 1 : -1;
        state.sounds.push('jump');
      }
      return;
    }

    if (!state.airborne) {
      state.vx = input.x * RUN_SPEED;
      if (input.x) state.facing = input.x > 0 ? 1 : -1;
      if (jump) {
        state.airborne = true;
        state.vy = -JUMP_SPEED;
        state.sounds.push('jump');
      }
    }

    state.x += state.vx * dt;
    if (state.airborne) {
      state.vy += GRAVITY * dt;
      state.y += state.vy * dt;
      // Agarra o cipó no ar.
      if (screen.hazard === 'tar' && state.vineCooldown <= 0) {
        const end = vineEnd(state.clock);
        if (Math.abs(end.x - (state.x + HARRY_W / 2)) < 6 && Math.abs(end.y - (state.y - HARRY_H + 3)) < 8) {
          state.onVine = true;
          state.airborne = false;
          state.sounds.push('pickup');
          return;
        }
      }
      if (state.y >= GROUND && state.vy > 0) {
        state.y = GROUND;
        state.vy = 0;
        state.airborne = false;
      }
    }

    // Saiu pela borda: outra tela da selva.
    if (state.x > W - 2) {
      state.screen += 1;
      state.x = 0;
      placeLogs(state);
      return;
    }
    if (state.x < -HARRY_W + 2) {
      state.screen -= 1;
      state.x = W - HARRY_W;
      placeLogs(state);
      return;
    }

    if (!state.airborne) {
      if (groundAt(state, state.x) === 'pit') {
        state.falling = true;
        die(state);
        return;
      }
      if (screen.hazard === 'croc' && crocOpen(state.clock)) {
        const feet = state.x + HARRY_W / 2;
        if (CROCS.some((cx) => feet > cx + 3 && feet < cx + CROC_W)) {
          die(state);
          return;
        }
      }
    }

    // Tronco: não mata, mas tira pontos enquanto encosta.
    state.logHitCooldown -= dt;
    if (state.logHitCooldown <= 0 && state.y > GROUND - 6) {
      const hit = state.logs.some((logX) => state.x + HARRY_W - 2 > logX && state.x + 2 < logX + 8);
      if (hit) {
        state.score = Math.max(0, state.score - LOG_PENALTY);
        state.logHitCooldown = 0.35;
        state.sounds.push('thrust');
      }
    }

    if (screen.treasure !== null && !state.collected.has(state.screen)) {
      if (Math.abs(state.x + HARRY_W / 2 - (screen.treasureX + 4)) < 7 && state.y > GROUND - 10) {
        state.collected.add(state.screen);
        const treasure = TREASURES[screen.treasure]!;
        state.score += treasure.points;
        state.flash = { text: `+${treasure.points}`, for: 1.2 };
        state.sounds.push('extraLife');
      }
    }
  },
  draw(ctx, state, now) {
    const screen = screenAt(state.screen);
    // Copas.
    ctx.fillStyle = '#1e6a1e';
    ctx.fillRect(0, 0, W, CANOPY);
    ctx.fillStyle = '#2f8a2f';
    for (let x = 0; x < W; x += 8) {
      const bump = (hash(x + state.screen * 31) % 4) + 2;
      ctx.fillRect(x, CANOPY - bump, 8, bump);
    }
    // Fundo da selva e troncos.
    ctx.fillStyle = '#0e3a0e';
    ctx.fillRect(0, CANOPY, W, GROUND - CANOPY);
    ctx.fillStyle = '#6a4a1a';
    for (const tree of screen.trees) ctx.fillRect(tree, CANOPY - 2, 5, GROUND - CANOPY + 2);
    // Chão e subsolo.
    ctx.fillStyle = '#c9a23a';
    ctx.fillRect(0, GROUND, W, 6);
    ctx.fillStyle = '#3a2a0a';
    ctx.fillRect(0, GROUND + 6, W, H - GROUND - 6);
    ctx.fillStyle = '#5a3a14';
    for (let y = GROUND + 10; y < H - 12; y += 6) {
      const offset = (y / 6) % 2 ? 0 : 5;
      for (let x = -offset; x < W; x += 10) ctx.fillRect(x, y, 9, 5);
    }

    if (screen.hazard === 'hole') {
      ctx.fillStyle = '#000';
      ctx.fillRect(HOLE.from, GROUND, HOLE.to - HOLE.from, 6);
    } else if (screen.hazard === 'tar') {
      ctx.fillStyle = Math.floor(now / 400) % 2 ? '#0a0a0a' : '#141414';
      ctx.fillRect(TAR.from, GROUND, TAR.to - TAR.from, 6);
      const end = vineEnd(state.clock);
      ctx.fillStyle = '#4a8a2a';
      const steps = 16;
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        ctx.fillRect(Math.round(VINE_PIVOT.x + (end.x - VINE_PIVOT.x) * t), Math.round(VINE_PIVOT.y + (end.y - VINE_PIVOT.y) * t), 1, 2);
      }
    } else if (screen.hazard === 'croc') {
      ctx.fillStyle = '#2a5ad8';
      ctx.fillRect(POND.from, GROUND, POND.to - POND.from, 6);
      const open = crocOpen(state.clock);
      for (const cx of CROCS) {
        ctx.fillStyle = '#3a8a3a';
        ctx.fillRect(cx, GROUND - 1, CROC_W, 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cx + 1, GROUND - 2, 1, 1);
        if (open) {
          ctx.fillStyle = '#3a8a3a';
          ctx.fillRect(cx + 4, GROUND - 5, 6, 2);
          ctx.fillStyle = '#d84a3a';
          ctx.fillRect(cx + 4, GROUND - 3, 6, 2);
        }
      }
    }

    for (const logX of state.logs) {
      const x = Math.round(logX);
      ctx.fillStyle = '#7a4a1a';
      ctx.fillRect(x, GROUND - 7, 8, 7);
      ctx.fillStyle = '#c98a4a';
      ctx.fillRect(x + (Math.floor(now / 150) % 2 ? 2 : 4), GROUND - 5, 2, 3);
    }

    if (screen.treasure !== null && !state.collected.has(state.screen)) {
      const treasure = TREASURES[screen.treasure]!;
      ctx.fillStyle = treasure.color;
      ctx.fillRect(screen.treasureX, GROUND - 5, 8, 5);
      ctx.fillStyle = '#ffffff';
      if (Math.floor(now / 250) % 2) ctx.fillRect(screen.treasureX + 1, GROUND - 4, 2, 1);
    }

    // Harry.
    if (!(state.deadFor > 0 && !state.falling && Math.floor(now / 100) % 2 === 0)) {
      const left = Math.round(state.x);
      const top = Math.round(state.y - HARRY_H);
      const running = !state.airborne && !state.onVine && state.vx !== 0 && Math.floor(now / 110) % 2 === 0;
      ctx.fillStyle = '#e8b070';
      ctx.fillRect(left + 2, top + 1, 4, 3);
      ctx.fillStyle = '#5a3a1a';
      ctx.fillRect(left + 2, top, 4, 1);
      ctx.fillStyle = '#e8b070';
      ctx.fillRect(state.facing > 0 ? left + 6 : left + 1, top + 2, 1, 1);
      ctx.fillStyle = '#3ea83e';
      ctx.fillRect(left + 1, top + 4, 6, 5);
      ctx.fillStyle = '#e8b070';
      if (state.onVine) ctx.fillRect(left + 3, top - 2, 2, 3);
      else ctx.fillRect(running ? left : left + 7, top + 5, 1, 3);
      ctx.fillStyle = '#e8e8e8';
      ctx.fillRect(left + 2, top + 9, 4, 2);
      if (state.airborne || state.onVine) {
        ctx.fillRect(left + 1, top + 11, 2, 2);
        ctx.fillRect(left + 5, top + 11, 2, 2);
      } else if (running) {
        ctx.fillRect(left + 1, top + 11, 1, 3);
        ctx.fillRect(left + 6, top + 11, 1, 3);
      } else {
        ctx.fillRect(left + 2, top + 11, 1, 3);
        ctx.fillRect(left + 5, top + 11, 1, 3);
      }
    }

    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, W, 8);
    drawText(ctx, String(state.score), 4, 2, '#e8e8e8');
    const seconds = Math.ceil(state.timeLeft);
    drawText(ctx, `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`, W / 2, 2, '#e8e8e8', 1, 'center');
    ctx.fillStyle = '#e8e8e8';
    for (let i = 0; i < state.lives - 1; i += 1) ctx.fillRect(W - 6 - i * 3, 2, 1, 5);
    if (state.flash) drawText(ctx, state.flash.text, W / 2, 44, '#ffd84a', 2, 'center');
  },
});
