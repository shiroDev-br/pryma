/**
 * Missile Command: mísseis caem sobre as seis cidades. Leve a mira com as setas e
 * aperte OK: sai um antimíssil da base mais perto, e a explosão derruba o que tocar.
 */
import { clamp, defineArcadeGame, pixelDisc, pixelLine, randomBetween, randomInt, type ArcadeState } from '~/utils/games/arcade/types';
import { ramp, rampInt } from '~/utils/games/arcade/difficulty';
import { drawText } from '~/utils/games/arcade/pixelFont';

const W = 160;
const H = 120;
const GROUND = 110;
const CURSOR_SPEED = 95;
const BASE_X = [12, 80, 148];
const CITY_X = [30, 44, 58, 102, 116, 130];
const AMMO = 10;
const BLAST_RADIUS = 11;
const BLAST_GROW = 0.5;
const BLAST_HOLD = 0.25;
const BLAST_FADE = 0.45;
const COUNTER_SPEED = [130, 190, 130];

interface Enemy {
  sx: number;
  sy: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  speed: number;
  /** Ainda pode se dividir (a partir da onda 2). */
  splits: boolean;
}

interface Counter {
  sx: number;
  sy: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  speed: number;
}

interface Blast {
  x: number;
  y: number;
  age: number;
}

interface MissileState extends ArcadeState {
  cursorX: number;
  cursorY: number;
  cities: boolean[];
  ammo: number[];
  enemies: Enemy[];
  counters: Counter[];
  blasts: Blast[];
  wave: number;
  toLaunch: number;
  launchIn: number;
  /** Fim da onda: mostra o bônus antes da próxima. */
  bonusFor: number;
  bonusText: string;
}

const TOTAL_BLAST = BLAST_GROW + BLAST_HOLD + BLAST_FADE;

function blastRadius(blast: Blast): number {
  if (blast.age < BLAST_GROW) return (blast.age / BLAST_GROW) * BLAST_RADIUS;
  if (blast.age < BLAST_GROW + BLAST_HOLD) return BLAST_RADIUS;
  return Math.max(0, (1 - (blast.age - BLAST_GROW - BLAST_HOLD) / BLAST_FADE) * BLAST_RADIUS);
}

function targets(state: MissileState): number[] {
  // Alvos: cidades em pé e bases (x). Índices < 0 são bases.
  const list: number[] = [];
  state.cities.forEach((alive, i) => alive && list.push(CITY_X[i]!));
  BASE_X.forEach((x) => list.push(x));
  return list;
}

function launchEnemy(state: MissileState, fromX?: number, fromY?: number): void {
  const options = targets(state);
  const tx = options[randomInt(0, options.length - 1)]!;
  const sx = fromX ?? randomBetween(4, W - 4);
  const sy = fromY ?? 8;
  state.enemies.push({
    sx,
    sy,
    x: sx,
    y: sy,
    tx,
    ty: GROUND,
    // Onda 1: mísseis lentos e que não se dividem; na 10 vêm quase três vezes mais rápido.
    speed: ramp(state.wave, 6, 30) + Math.random() * 3,
    splits: fromX === undefined && state.wave >= 3 && Math.random() < ramp(state.wave, 0.12, 0.35),
  });
}

function startWave(state: MissileState): void {
  state.ammo = [AMMO, AMMO, AMMO];
  state.toLaunch = rampInt(state.wave, 6, 28);
  state.launchIn = 1;
  state.enemies = [];
  state.counters = [];
}

function nearestBase(state: MissileState, x: number): number {
  let best = -1;
  let gap = Infinity;
  BASE_X.forEach((baseX, i) => {
    if (!state.ammo[i]) return;
    const d = Math.abs(baseX - x);
    if (d < gap) {
      gap = d;
      best = i;
    }
  });
  return best;
}

export const missileCommand = defineArcadeGame<MissileState>({
  id: 'missile-command',
  title: 'Missile Command',
  width: W,
  height: H,
  background: '#000',
  hint: {
    keys: 'Setas levam a mira · OK dispara da base mais perto. Proteja as cidades.',
    touch: 'Joystick leva a mira · FOGO dispara. Proteja as cidades.',
  },
  create() {
    const state: MissileState = {
      score: 0,
      over: false,
      sounds: [],
      cursorX: W / 2,
      cursorY: 60,
      cities: [true, true, true, true, true, true],
      ammo: [AMMO, AMMO, AMMO],
      enemies: [],
      counters: [],
      blasts: [],
      wave: 1,
      toLaunch: 0,
      launchIn: 0,
      bonusFor: 0,
      bonusText: '',
    };
    startWave(state);
    return state;
  },
  step(state, dt, input) {
    state.cursorX = clamp(state.cursorX + input.x * CURSOR_SPEED * dt, 2, W - 3);
    state.cursorY = clamp(state.cursorY + input.y * CURSOR_SPEED * dt, 10, GROUND - 10);

    for (const blast of state.blasts) blast.age += dt;
    state.blasts = state.blasts.filter((blast) => blast.age < TOTAL_BLAST);

    if (state.bonusFor > 0) {
      state.bonusFor -= dt;
      if (state.bonusFor <= 0) {
        state.wave += 1;
        startWave(state);
      }
      return;
    }

    if (input.firePressed) {
      const base = nearestBase(state, state.cursorX);
      if (base >= 0) {
        state.ammo[base]! -= 1;
        state.counters.push({
          sx: BASE_X[base]!,
          sy: GROUND - 4,
          x: BASE_X[base]!,
          y: GROUND - 4,
          tx: state.cursorX,
          ty: state.cursorY,
          speed: COUNTER_SPEED[base]!,
        });
        state.sounds.push('laser');
      } else {
        state.sounds.push('miss');
      }
    }

    state.counters = state.counters.filter((counter) => {
      const dx = counter.tx - counter.x;
      const dy = counter.ty - counter.y;
      const left = Math.hypot(dx, dy);
      const move = counter.speed * dt;
      if (left <= move) {
        state.blasts.push({ x: counter.tx, y: counter.ty, age: 0 });
        state.sounds.push('boom');
        return false;
      }
      counter.x += (dx / left) * move;
      counter.y += (dy / left) * move;
      return true;
    });

    state.launchIn -= dt;
    if (state.toLaunch > 0 && state.launchIn <= 0) {
      const burst = Math.min(state.toLaunch, randomInt(1, rampInt(state.wave, 1, 4)));
      for (let i = 0; i < burst; i += 1) launchEnemy(state);
      state.toLaunch -= burst;
      state.launchIn = randomBetween(1.6, 3.2) * ramp(state.wave, 1.4, 0.55);
    }

    const spawned: Enemy[] = [];
    state.enemies = state.enemies.filter((enemy) => {
      const dx = enemy.tx - enemy.sx;
      const dy = enemy.ty - enemy.sy;
      const length = Math.hypot(dx, dy);
      enemy.x += (dx / length) * enemy.speed * dt;
      enemy.y += (dy / length) * enemy.speed * dt;

      if (state.blasts.some((blast) => Math.hypot(blast.x - enemy.x, blast.y - enemy.y) <= blastRadius(blast) + 0.5)) {
        state.score += 25;
        state.blasts.push({ x: enemy.x, y: enemy.y, age: 0 });
        return false;
      }
      // Divisão no meio do caminho: dois ou três novos saem do mesmo ponto.
      if (enemy.splits && enemy.y > 40) {
        enemy.splits = false;
        const extra = randomInt(1, 2);
        for (let i = 0; i < extra; i += 1) {
          const before = state.enemies.length;
          launchEnemy(state, enemy.x, enemy.y);
          spawned.push(...state.enemies.splice(before));
        }
      }
      if (enemy.y >= GROUND - 2) {
        state.blasts.push({ x: enemy.x, y: GROUND - 3, age: 0 });
        state.sounds.push('crash');
        const city = CITY_X.findIndex((x) => Math.abs(x - enemy.tx) < 1);
        if (city >= 0) state.cities[city] = false;
        const base = BASE_X.findIndex((x) => Math.abs(x - enemy.tx) < 1);
        if (base >= 0) state.ammo[base] = 0;
        return false;
      }
      return true;
    });
    state.enemies.push(...spawned);

    if (!state.cities.some(Boolean)) {
      state.over = true;
      state.overTitle = 'The End';
      state.overDetail = `${state.score} pontos · onda ${state.wave}`;
      return;
    }

    if (!state.toLaunch && !state.enemies.length && !state.counters.length && !state.blasts.length) {
      const ammoLeft = state.ammo.reduce((sum, n) => sum + n, 0);
      const cities = state.cities.filter(Boolean).length;
      const bonus = ammoLeft * 5 + cities * 100;
      state.score += bonus;
      state.bonusText = `BONUS ${bonus}`;
      state.bonusFor = 2.2;
      state.sounds.push('cleared');
    }
  },
  draw(ctx, state, now) {
    const tint = ['#000000', '#05051a', '#1a0505', '#05180a'][(state.wave - 1) % 4]!;
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, W, H);

    // Chão com morrinhos onde ficam as bases.
    ctx.fillStyle = '#c9a23a';
    ctx.fillRect(0, GROUND, W, H - GROUND);
    for (const x of BASE_X) {
      ctx.fillRect(x - 8, GROUND - 3, 16, 3);
      ctx.fillRect(x - 5, GROUND - 5, 10, 2);
    }
    state.ammo.forEach((count, i) => {
      ctx.fillStyle = '#3a6fd8';
      for (let n = 0; n < count; n += 1) ctx.fillRect(BASE_X[i]! - 7 + (n % 5) * 3, GROUND + 2 + Math.floor(n / 5) * 3, 2, 2);
    });
    state.cities.forEach((alive, i) => {
      const x = CITY_X[i]!;
      if (alive) {
        ctx.fillStyle = '#4ad0d0';
        ctx.fillRect(x - 5, GROUND - 3, 11, 3);
        ctx.fillRect(x - 4, GROUND - 6, 2, 3);
        ctx.fillRect(x, GROUND - 7, 2, 4);
        ctx.fillRect(x + 3, GROUND - 5, 2, 2);
      } else {
        ctx.fillStyle = '#5a3a1a';
        ctx.fillRect(x - 5, GROUND - 1, 11, 1);
      }
    });

    // Rastros: inimigos em vermelho, os seus em azul.
    ctx.fillStyle = '#d84a3a';
    for (const enemy of state.enemies) pixelLine(ctx, enemy.sx, enemy.sy, enemy.x, enemy.y);
    ctx.fillStyle = '#ffffff';
    for (const enemy of state.enemies) ctx.fillRect(Math.round(enemy.x), Math.round(enemy.y), 1, 1);
    ctx.fillStyle = '#5a8aff';
    for (const counter of state.counters) {
      pixelLine(ctx, counter.sx, counter.sy, counter.x, counter.y);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(counter.tx) - 1, Math.round(counter.ty), 3, 1);
      ctx.fillRect(Math.round(counter.tx), Math.round(counter.ty) - 1, 1, 3);
      ctx.fillStyle = '#5a8aff';
    }

    const palette = ['#ffffff', '#ffe14d', '#ff7a2f', '#e05ad8', '#5ad0e0'];
    state.blasts.forEach((blast, i) => {
      ctx.fillStyle = palette[(Math.floor(now / 50) + i) % palette.length]!;
      pixelDisc(ctx, blast.x, blast.y, blastRadius(blast));
    });

    // Mira.
    ctx.fillStyle = '#ffffff';
    const cx = Math.round(state.cursorX);
    const cy = Math.round(state.cursorY);
    ctx.fillRect(cx - 3, cy, 2, 1);
    ctx.fillRect(cx + 2, cy, 2, 1);
    ctx.fillRect(cx, cy - 3, 1, 2);
    ctx.fillRect(cx, cy + 2, 1, 2);

    drawText(ctx, String(state.score), 4, 2, '#d84a3a');
    drawText(ctx, `ONDA ${state.wave}`, W - 4, 2, '#d84a3a', 1, 'right');
    if (state.bonusFor > 0) drawText(ctx, state.bonusText, W / 2, 50, '#ffe14d', 2, 'center');
  },
});
