/**
 * Seaquest: o submarino resgata mergulhadores no meio de tubarões e submarinos
 * inimigos. O oxigênio acaba: suba à superfície para respirar. Subindo com seis
 * mergulhadores, passa de fase (bônus pelo ar que sobrou).
 *
 * Fase 1 é de aprender: bichos lentos e sozinhos, ninguém atira e subir vazio não
 * custa vida. A partir daí tudo cresce pela curva de `difficulty.ts`.
 */
import { clamp, defineArcadeGame, drawSprite, overlaps, randomBetween, type ArcadeState, type Box } from '~/utils/games/arcade/types';
import { ramp, rampInt } from '~/utils/games/arcade/difficulty';
import { drawText } from '~/utils/games/arcade/pixelFont';

const W = 160;
const H = 120;
const SURFACE = 24;
const FLOOR = 106;
const LANES = [38, 54, 70, 86];
const SUB_W = 8;
const SUB_H = 4;
const SUB_SPEED_X = 48;
const SUB_SPEED_Y = 36;
const TOP_Y = SURFACE - 3;
const BOTTOM_Y = FLOOR - SUB_H - 2;
const TORPEDO_SPEED = 150;
const FIRE_GAP = 0.32;
const LIVES = 3;
const MAX_DIVERS = 6;
const EXTRA_LIFE_EVERY = 10_000;
const REFILL_SECONDS = 1.5;
const LOW_OXYGEN = 0.25;
/** Subir sem ninguém custa vida a partir desta fase (no original, desde a 1ª). */
const EMPTY_SURFACE_PENALTY_LEVEL = 3;
/** Submarino da superfície (patrulha) a partir desta fase. */
const PATROL_LEVEL = 4;

const SUB = ['...##...', '.######.', '########', '.######.'];
const SHARK = ['......#.', '#..#####', '########', '#..####.'];
const ENEMY_SUB = ['...#....', '.######.', '########', '.#####..'];
const DIVER = ['.#....', '######', '#..#.#'];
const DIVER_ICON = ['.#.', '###', '#.#'];
/** Tubarão muda de cor a cada fase, como no original. */
const SHARK_COLORS = ['#5ad05a', '#d84a8a', '#e8c33a', '#5ad0e0'];

type Kind = 'shark' | 'sub' | 'diver';

interface Swimmer {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
}

interface Torpedo {
  x: number;
  y: number;
  vx: number;
}

interface SeaquestState extends ArcadeState {
  x: number;
  y: number;
  facing: 1 | -1;
  /** Já desceu desde a última subida (subir de novo resolve a superfície). */
  dived: boolean;
  oxygen: number;
  refilling: number;
  lowWarned: boolean;
  divers: number;
  lives: number;
  level: number;
  nextLife: number;
  swimmers: Swimmer[];
  laneIn: number[];
  shot: Torpedo | null;
  fireIn: number;
  enemyShots: Torpedo[];
  patrol: { x: number; vx: number } | null;
  deadFor: number;
  pops: { x: number; y: number; age: number }[];
  /** Mensagem curta no meio da tela ("FASE 2"). */
  banner: { text: string; age: number } | null;
}

function enemySpeed(level: number): number {
  return ramp(level, 14, 58);
}

function oxygenSeconds(level: number): number {
  return ramp(level, 48, 22);
}

function spawnLane(state: SeaquestState, lane: number): void {
  const fromLeft = Math.random() < 0.5;
  const dir = fromLeft ? 1 : -1;
  const speed = enemySpeed(state.level) * randomBetween(0.85, 1.15);
  const count = rampInt(state.level, 1, 3, 8);
  const kind: Kind = Math.random() < ramp(state.level, 0.2, 0.5) ? 'sub' : 'shark';
  const y = LANES[lane]!;
  const startX = fromLeft ? -10 : W + 2;
  for (let i = 0; i < count; i += 1) {
    state.swimmers.push({ kind, x: startX - dir * i * 16, y, vx: dir * speed });
  }
  // Mergulhador nadando junto, mais devagar (fica entre os bichos: é o risco).
  if (Math.random() < ramp(state.level, 0.55, 0.35)) {
    state.swimmers.push({ kind: 'diver', x: startX - dir * 24, y: y + 1, vx: dir * speed * 0.6 });
  }
}

function resetSub(state: SeaquestState): void {
  state.x = W / 2 - SUB_W / 2;
  state.y = TOP_Y;
  state.facing = 1;
  state.dived = false;
  state.oxygen = 1;
  state.refilling = 0;
  state.lowWarned = false;
  state.swimmers = [];
  state.shot = null;
  state.enemyShots = [];
  state.laneIn = LANES.map((_, i) => 0.6 + i * 0.7);
}

function loseLife(state: SeaquestState): void {
  state.lives -= 1;
  state.pops.push({ x: state.x + SUB_W / 2, y: state.y + 2, age: 0 });
  state.sounds.push('crash');
  if (state.lives <= 0) {
    state.over = true;
    state.overDetail = `${state.score} pontos · fase ${state.level}`;
    return;
  }
  state.deadFor = 1.4;
}

function addScore(state: SeaquestState, points: number): void {
  state.score += points;
  if (state.score >= state.nextLife) {
    state.nextLife += EXTRA_LIFE_EVERY;
    state.lives += 1;
    state.sounds.push('extraLife');
  }
}

/** Chegou à superfície depois de mergulhar: respira, entrega ou é punido. */
function surface(state: SeaquestState): void {
  state.dived = false;
  if (state.divers >= MAX_DIVERS) {
    addScore(state, Math.round(state.oxygen * 100) * 20 + state.divers * 50 * state.level);
    state.divers = 0;
    state.level += 1;
    state.swimmers = [];
    state.enemyShots = [];
    state.banner = { text: `FASE ${state.level}`, age: 0 };
    state.sounds.push('bonus');
  } else if (state.divers > 0) {
    state.divers -= 1;
    state.sounds.push('blip');
  } else if (state.level >= EMPTY_SURFACE_PENALTY_LEVEL) {
    state.banner = { text: 'SEM MERGULHADOR', age: 0 };
    loseLife(state);
    return;
  } else {
    state.sounds.push('blip');
  }
  state.refilling = REFILL_SECONDS;
}

function subBox(state: SeaquestState): Box {
  return { x: state.x + 1, y: state.y + 1, w: SUB_W - 2, h: SUB_H - 1 };
}

function swimmerBox(swimmer: Swimmer): Box {
  return swimmer.kind === 'diver'
    ? { x: swimmer.x, y: swimmer.y, w: 6, h: 3 }
    : { x: swimmer.x + 1, y: swimmer.y + 1, w: 6, h: 3 };
}

export const seaquest = defineArcadeGame<SeaquestState>({
  id: 'seaquest',
  title: 'Seaquest',
  width: W,
  height: H,
  background: '#1a3fa0',
  hint: {
    keys: 'Setas movem · OK atira. Resgate 6 mergulhadores e suba antes de o oxigênio acabar.',
    touch: 'Joystick move · FOGO atira. Resgate 6 mergulhadores e suba para respirar.',
  },
  create() {
    const state: SeaquestState = {
      score: 0,
      over: false,
      sounds: [],
      x: 0,
      y: 0,
      facing: 1,
      dived: false,
      oxygen: 1,
      refilling: 0,
      lowWarned: false,
      divers: 0,
      lives: LIVES,
      level: 1,
      nextLife: EXTRA_LIFE_EVERY,
      swimmers: [],
      laneIn: [],
      shot: null,
      fireIn: 0,
      enemyShots: [],
      patrol: null,
      deadFor: 0,
      pops: [],
      banner: null,
    };
    resetSub(state);
    return state;
  },
  step(state, dt, input) {
    for (const pop of state.pops) pop.age += dt;
    state.pops = state.pops.filter((pop) => pop.age < 0.6);
    if (state.banner) {
      state.banner.age += dt;
      if (state.banner.age > 1.6) state.banner = null;
    }

    if (state.deadFor > 0) {
      state.deadFor -= dt;
      if (state.deadFor <= 0) resetSub(state);
      return;
    }

    // Submarino.
    if (input.x) state.facing = input.x;
    state.x = clamp(state.x + input.x * SUB_SPEED_X * dt, 2, W - SUB_W - 2);
    const refilling = state.refilling > 0;
    // Respirando na superfície: não desce até encher (como o original).
    const dy = refilling && input.y > 0 ? 0 : input.y;
    state.y = clamp(state.y + dy * SUB_SPEED_Y * dt, TOP_Y, BOTTOM_Y);
    const atSurface = state.y <= TOP_Y + 0.5;
    if (!atSurface && state.y > SURFACE + 2) state.dived = true;
    if (atSurface && state.dived) {
      surface(state);
      if (state.deadFor > 0 || state.over) return;
    }

    // Oxigênio: gasta embaixo d'água, enche na superfície.
    if (state.refilling > 0) {
      state.refilling -= dt;
      state.oxygen = Math.min(1, state.oxygen + dt / REFILL_SECONDS);
      state.lowWarned = false;
    } else if (!atSurface) {
      state.oxygen -= dt / oxygenSeconds(state.level);
      if (state.oxygen < LOW_OXYGEN && !state.lowWarned) {
        state.lowWarned = true;
        state.sounds.push('lowFuel');
      }
      if (state.oxygen <= 0) {
        state.oxygen = 0;
        state.banner = { text: 'SEM AR', age: 0 };
        loseLife(state);
        return;
      }
    } else {
      state.oxygen = Math.min(1, state.oxygen + dt / REFILL_SECONDS);
    }

    // Torpedo: um por vez, só embaixo d'água.
    state.fireIn -= dt;
    if ((input.firePressed || input.fire) && !state.shot && state.fireIn <= 0 && !atSurface) {
      state.shot = { x: state.facing > 0 ? state.x + SUB_W : state.x - 3, y: state.y + 2, vx: state.facing * TORPEDO_SPEED };
      state.fireIn = FIRE_GAP;
      state.sounds.push('shot');
    }
    if (state.shot) {
      state.shot.x += state.shot.vx * dt;
      if (state.shot.x < -4 || state.shot.x > W + 4) state.shot = null;
    }

    // Faixas: quando uma esvazia, outra leva entra depois de um tempo.
    for (let lane = 0; lane < LANES.length; lane += 1) {
      const y = LANES[lane]!;
      const busy = state.swimmers.some((swimmer) => Math.abs(swimmer.y - y) < 3);
      if (busy) continue;
      state.laneIn[lane] = (state.laneIn[lane] ?? 0) - dt;
      if (state.laneIn[lane]! <= 0) {
        spawnLane(state, lane);
        state.laneIn[lane] = randomBetween(1, 3) * ramp(state.level, 1.6, 0.5);
      }
    }

    const sub = subBox(state);
    const enemyFireChance = state.level >= 2 ? ramp(state.level, 0.08, 0.6) : 0;
    let hit = false;
    state.swimmers = state.swimmers.filter((swimmer) => {
      swimmer.x += swimmer.vx * dt;
      if (swimmer.x < -60 || swimmer.x > W + 60) return false;
      const box = swimmerBox(swimmer);
      if (swimmer.kind === 'diver') {
        if (state.divers < MAX_DIVERS && overlaps(box, sub)) {
          state.divers += 1;
          state.sounds.push('pickup');
          return false;
        }
        return true;
      }
      if (state.shot && overlaps(box, { x: state.shot.x, y: state.shot.y, w: 3, h: 1 })) {
        state.shot = null;
        addScore(state, 20 * state.level);
        state.pops.push({ x: swimmer.x + 4, y: swimmer.y + 2, age: 0 });
        state.sounds.push('boom');
        return false;
      }
      if (overlaps(box, sub)) hit = true;
      // Submarino inimigo dentro da tela solta torpedo para frente.
      if (swimmer.kind === 'sub' && swimmer.x > 0 && swimmer.x < W - 8 && Math.random() < enemyFireChance * dt) {
        const dir = swimmer.vx > 0 ? 1 : -1;
        state.enemyShots.push({ x: dir > 0 ? swimmer.x + 8 : swimmer.x - 3, y: swimmer.y + 2, vx: dir * ramp(state.level, 50, 110) });
      }
      return true;
    });

    state.enemyShots = state.enemyShots.filter((shot) => {
      shot.x += shot.vx * dt;
      if (overlaps({ x: shot.x, y: shot.y, w: 3, h: 1 }, sub)) hit = true;
      return shot.x > -4 && shot.x < W + 4;
    });

    // Patrulha na superfície: pega quem sobe na hora errada.
    if (state.level >= PATROL_LEVEL) {
      if (!state.patrol) state.patrol = { x: -10, vx: ramp(state.level, 18, 40) };
      state.patrol.x += state.patrol.vx * dt;
      if (state.patrol.x > W + 10 || state.patrol.x < -12) state.patrol.vx = -state.patrol.vx;
      if (atSurface && overlaps({ x: state.patrol.x, y: TOP_Y, w: 8, h: SUB_H }, sub)) hit = true;
    } else {
      state.patrol = null;
    }

    if (hit) loseLife(state);
  },
  draw(ctx, state, now) {
    // Céu, mar em faixas e o fundo de areia.
    ctx.fillStyle = '#2a2a6a';
    ctx.fillRect(0, 0, W, SURFACE);
    const bands = ['#2a5ad0', '#2550c0', '#2046b0', '#1b3da0', '#173490', '#132c80'];
    const bandH = (FLOOR - SURFACE) / bands.length;
    bands.forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, SURFACE + Math.floor(i * bandH), W, Math.ceil(bandH) + 1);
    });
    ctx.fillStyle = '#9fc3ff';
    const wave = Math.floor(now / 200) % 4;
    for (let x = -wave; x < W; x += 4) ctx.fillRect(x, SURFACE, 2, 1);
    ctx.fillStyle = '#8a8a8a';
    ctx.fillRect(0, FLOOR, W, H - FLOOR);

    if (state.patrol) drawSprite(ctx, ENEMY_SUB, state.patrol.x, TOP_Y, '#e8e8e8', state.patrol.vx < 0);

    for (const swimmer of state.swimmers) {
      const flip = swimmer.vx < 0;
      if (swimmer.kind === 'shark') drawSprite(ctx, SHARK, swimmer.x, swimmer.y, SHARK_COLORS[(state.level - 1) % SHARK_COLORS.length]!, flip);
      else if (swimmer.kind === 'sub') drawSprite(ctx, ENEMY_SUB, swimmer.x, swimmer.y, '#b0b0b0', flip);
      // Mergulhador batendo as pernas.
      else drawSprite(ctx, Math.floor(now / 180) % 2 ? DIVER : DIVER_ICON, swimmer.x, swimmer.y, '#7fd0ff', flip);
    }

    ctx.fillStyle = '#ffe14d';
    if (state.shot) ctx.fillRect(Math.round(state.shot.x), Math.round(state.shot.y), 3, 1);
    ctx.fillStyle = '#ff6a55';
    for (const shot of state.enemyShots) ctx.fillRect(Math.round(shot.x), Math.round(shot.y), 3, 1);

    if (state.deadFor <= 0 && !state.over) drawSprite(ctx, SUB, state.x, state.y, '#ffe14d', state.facing < 0);

    for (const pop of state.pops) {
      ctx.fillStyle = pop.age < 0.25 ? '#ffe14d' : '#ff7a2f';
      const size = 2 + Math.round(pop.age * 10);
      ctx.fillRect(Math.round(pop.x - size / 2), Math.round(pop.y - size / 2), size, size);
    }

    // Placar e vidas em cima; oxigênio e mergulhadores no fundo de areia.
    drawText(ctx, String(state.score), W / 2, 3, '#ffe14d', 1, 'center');
    drawText(ctx, `FASE ${state.level}`, 4, 3, '#e8e8e8');
    for (let i = 0; i < Math.min(state.lives - 1, 4); i += 1) drawSprite(ctx, SUB, W - 12 - i * 10, 4, '#ffe14d');

    const low = state.oxygen < LOW_OXYGEN && Math.floor(now / 250) % 2 === 0;
    drawText(ctx, 'AR', 4, FLOOR + 3, low ? '#ff5a4a' : '#202020');
    ctx.fillStyle = '#404040';
    ctx.fillRect(14, FLOOR + 4, 60, 4);
    ctx.fillStyle = low ? '#ff5a4a' : '#f2f2f2';
    ctx.fillRect(14, FLOOR + 4, Math.round(60 * state.oxygen), 4);
    for (let i = 0; i < MAX_DIVERS; i += 1) {
      drawSprite(ctx, DIVER_ICON, 90 + i * 6, FLOOR + 4, i < state.divers ? '#1a3fa0' : '#6a6a6a');
    }

    if (state.banner) drawText(ctx, state.banner.text, W / 2, SURFACE + 8, '#ffe14d', 1, 'center');
  },
});
