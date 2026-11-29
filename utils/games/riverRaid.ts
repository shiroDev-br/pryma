/**
 * Regras do River Raid (Atari 2600): o avião sobe um rio sem fim, desvia das margens,
 * derruba navios, helicópteros e jatos, e reabastece passando por cima do combustível.
 * Cada trecho termina numa ponte: derrubada, vira o ponto de volta depois de cair.
 * Puro, sem DOM: a tela só lê `RiverRaidGame` e chama `stepRiverRaid`.
 *
 * O mundo é medido em casas: x de 0 a RIVER_COLUMNS, y cresce rio acima.
 * O rio é simétrico, como no original: cada linha guarda só a meia largura da água
 * e a meia largura da ilha do meio (0 = sem ilha).
 */
import { ramp, rampInt } from '~/utils/games/arcade/difficulty';
export const RIVER_COLUMNS = 16;
/** Linhas de rio na tela. */
export const VIEW_ROWS = 20;
/** Centro do avião, em linhas acima da borda de baixo da tela. */
export const PLANE_SCREEN_Y = 2.5;
export const START_LIVES = 4;

const CENTER = RIVER_COLUMNS / 2;
const SECTION_ROWS = 72;
/** Começo de cada trecho: canal estreito com a ponte. */
const DOCK_ROWS = 8;
const DOCK_HALF = 3;
const BRIDGE_ROW = 3;
/** Onde o avião volta depois de cair: logo acima da ponte do trecho. */
const START_ROW = 6;
/** Rio livre depois do ponto de saída: dá tempo de pegar o jeito antes do 1º inimigo. */
const SAFE_ROWS = 12;
/** Fim do trecho: o rio vai estreitando até o canal da próxima ponte. */
const TAPER_ROWS = 8;

const SPEED = { slow: 2.6, normal: 4.6, fast: 8 };
const STEER_SPEED = 6.5;
const MISSILE_SPEED = 36;
/** Tanque cheio dura uns 26 s. */
const FUEL_DRAIN = 0.038;
const REFUEL_RATE = 0.55;
const LOW_FUEL = 0.25;
const EXPLODE_SECONDS = 1.4;
const EXTRA_LIFE_EVERY = 10_000;
const PLANE_HALF_WIDTH = 0.4;
const PLANE_HALF_HEIGHT = 0.42;

export type ThingKind = 'ship' | 'heli' | 'jet' | 'fuel' | 'bridge';

const POINTS: Record<ThingKind, number> = { ship: 30, heli: 60, fuel: 80, jet: 100, bridge: 500 };
const SIZE: Record<ThingKind, { w: number; h: number }> = {
  ship: { w: 2.2, h: 0.8 },
  heli: { w: 1.3, h: 0.8 },
  jet: { w: 1.3, h: 0.6 },
  fuel: { w: 1, h: 1.7 },
  bridge: { w: DOCK_HALF * 2, h: 1 },
};

export interface RiverRow {
  half: number;
  island: number;
  /** Linha da estrada que cruza o rio (a ponte fica nela). */
  road: boolean;
}

export interface Thing {
  kind: ThingKind;
  x: number;
  y: number;
  vx: number;
  w: number;
  h: number;
  /** Navio e helicóptero: parte deles anda de margem a margem. */
  moving: boolean;
  dead: boolean;
  section: number;
}

export interface Explosion {
  x: number;
  y: number;
  age: number;
}

export type RiverSound = 'shot' | 'boom' | 'fuel' | 'low' | 'bridge' | 'life' | 'over';

export interface RiverRaidGame {
  seed: number;
  /** Linha do mundo na borda de baixo da tela. */
  distance: number;
  planeX: number;
  /** -1 esquerda, 1 direita. */
  steer: -1 | 0 | 1;
  /** 1 acelera, -1 freia. */
  throttle: -1 | 0 | 1;
  fuel: number;
  score: number;
  lives: number;
  over: boolean;
  /** Caiu: a tela congela com a explosão e depois volta na última ponte. */
  exploding: number;
  /** Parado no ponto de saída até o primeiro comando (no começo e depois de cair). */
  waiting: boolean;
  missile: { x: number; y: number } | null;
  rows: RiverRow[];
  things: Thing[];
  explosions: Explosion[];
  /** Trecho da última ponte derrubada. */
  checkpoint: number;
  sections: number;
  nextLifeAt: number;
  refuelTick: number;
  sounds: RiverSound[];
}

/** Gerador com semente: o trecho sai igual quando o avião volta nele. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sectionRandom(seed: number, section: number): () => number {
  return seeded(seed ^ Math.imul(section + 1, 2654435761));
}

function generateRows(section: number, random: () => number): RiverRow[] {
  const rows: RiverRow[] = [];
  for (let i = 0; i < DOCK_ROWS; i += 1) {
    rows.push({ half: DOCK_HALF, island: 0, road: section > 0 && i === BRIDGE_ROW });
  }
  // Rio mais estreito e com mais ilhas a cada ponte.
  const narrow = Math.min(2, section * 0.25);
  let half = DOCK_HALF;
  let island = 0;
  while (rows.length < SECTION_ROWS) {
    const length = 3 + Math.floor(random() * 7);
    let targetHalf = Math.round(3 + random() * (4.5 - narrow));
    let targetIsland = 0;
    if (targetHalf >= 6 && random() < 0.3 + section * 0.04) {
      targetIsland = 1 + Math.floor(random() * (targetHalf - 4));
    }
    for (let i = 0; i < length && rows.length < SECTION_ROWS; i += 1) {
      if (rows.length >= SECTION_ROWS - TAPER_ROWS) {
        targetHalf = DOCK_HALF;
        targetIsland = 0;
      }
      // No máximo uma casa por linha: o avião sempre tem como acompanhar a margem.
      half += Math.sign(targetHalf - half);
      island += Math.sign(targetIsland - island);
      // Os dois braços do rio nunca ficam mais estreitos que 3 casas.
      if (island > half - 3) island = Math.max(0, half - 3);
      rows.push({ half, island, road: false });
    }
  }
  return rows;
}

/** Ponto de água em `row` para uma coisa de largura `w`, num dos braços do rio. */
function waterX(row: RiverRow, w: number, random: () => number): number | null {
  const margin = w / 2 + 0.1;
  const inner = row.island ? row.island + margin : -(row.half - margin);
  const outer = row.half - margin;
  if (outer < inner) return null;
  const offset = inner + random() * (outer - inner);
  if (!row.island) return CENTER + offset;
  return CENTER + (random() < 0.5 ? -offset : offset);
}

function generateThings(section: number, rows: RiverRow[], random: () => number): Thing[] {
  const start = section * SECTION_ROWS;
  const things: Thing[] = [];
  const make = (kind: ThingKind, x: number, y: number, vx: number, moving: boolean): Thing => ({
    kind,
    x,
    y,
    vx,
    moving,
    dead: false,
    section,
    ...SIZE[kind],
  });
  if (section > 0) things.push(make('bridge', CENTER, start + BRIDGE_ROW + 0.5, 0, false));

  // Trecho 1 é de aprender: poucos inimigos, quase todos parados; no 12º é o máximo.
  const level = section + 1;
  const jetChance = ramp(level, 0, 0.25, 12);
  const pace = ramp(level, 0.8, 1.95, 12);
  // O 1º trecho começa mais vazio ainda: é onde se aprende a jogar.
  let i = START_ROW + SAFE_ROWS + (section === 0 ? 6 : 0);
  while (i < SECTION_ROWS - TAPER_ROWS) {
    const row = rows[i]!;
    const roll = random();
    const y = start + i + 0.5;
    if (roll < jetChance) {
      const fromLeft = random() < 0.5;
      things.push(make('jet', fromLeft ? -1 : RIVER_COLUMNS + 1, y, (fromLeft ? 1 : -1) * 6 * pace, true));
    } else {
      const kind: ThingKind = roll < jetChance + 0.2 ? 'fuel' : random() < 0.5 ? 'ship' : 'heli';
      const x = waterX(row, SIZE[kind].w, random);
      if (x !== null) {
        const moving = kind !== 'fuel' && random() < ramp(level, 0.08, 0.9, 12);
        const speed = (kind === 'ship' ? 1.1 : 1.7) * pace;
        things.push(make(kind, x, y, (random() < 0.5 ? -1 : 1) * speed, moving));
      }
    }
    i += rampInt(level, 8, 3, 12) + Math.floor(random() * 3);
  }
  return things;
}

/** Garante o rio até um pouco acima da tela. */
function ensureSections(game: RiverRaidGame): void {
  const needed = Math.floor((game.distance + VIEW_ROWS + 2) / SECTION_ROWS);
  while (game.sections <= needed) {
    const random = sectionRandom(game.seed, game.sections);
    const rows = generateRows(game.sections, random);
    game.rows.push(...rows);
    game.things.push(...generateThings(game.sections, rows, random));
    game.sections += 1;
  }
}

function rowAt(game: RiverRaidGame, y: number): RiverRow | undefined {
  return game.rows[Math.floor(y)];
}

function isWater(game: RiverRaidGame, x: number, y: number): boolean {
  const row = rowAt(game, y);
  if (!row) return true;
  const offset = Math.abs(x - CENTER);
  return offset < row.half && offset >= row.island;
}

function placeAtCheckpoint(game: RiverRaidGame): void {
  const section = game.checkpoint;
  game.distance = section * SECTION_ROWS + START_ROW - PLANE_SCREEN_Y;
  game.planeX = CENTER;
  game.fuel = 1;
  game.missile = null;
  game.refuelTick = 0;
  game.waiting = true;
  game.steer = 0;
  game.throttle = 0;
  // O trecho volta como era (mesma semente), menos a ponte já derrubada.
  game.things = game.things.filter((thing) => thing.section < section);
  for (let s = section; s < game.sections; s += 1) {
    const random = sectionRandom(game.seed, s);
    const rows = generateRows(s, random);
    const things = generateThings(s, rows, random);
    game.things.push(...(s === section ? things.filter((thing) => thing.kind !== 'bridge') : things));
  }
}

export function createRiverRaid(seed: number = Math.floor(Math.random() * 2 ** 31)): RiverRaidGame {
  const game: RiverRaidGame = {
    seed,
    distance: 0,
    planeX: CENTER,
    steer: 0,
    throttle: 0,
    fuel: 1,
    score: 0,
    lives: START_LIVES,
    over: false,
    exploding: 0,
    waiting: true,
    missile: null,
    rows: [],
    things: [],
    explosions: [],
    checkpoint: 0,
    sections: 0,
    nextLifeAt: EXTRA_LIFE_EVERY,
    refuelTick: 0,
    sounds: [],
  };
  ensureSections(game);
  placeAtCheckpoint(game);
  return game;
}

/** Um míssil por vez, como no Atari. Atirar também dá a partida. */
export function fire(game: RiverRaidGame): void {
  if (game.over || game.exploding > 0) return;
  game.waiting = false;
  if (game.missile) return;
  game.missile = { x: game.planeX, y: game.distance + PLANE_SCREEN_Y + PLANE_HALF_HEIGHT };
  game.sounds.push('shot');
}

function overlaps(thing: Thing, x: number, y: number, halfWidth: number, halfHeight: number): boolean {
  return (
    Math.abs(thing.x - x) < thing.w / 2 + halfWidth && Math.abs(thing.y - y) < thing.h / 2 + halfHeight
  );
}

function explode(game: RiverRaidGame, x: number, y: number): void {
  game.explosions.push({ x, y, age: 0 });
}

function addScore(game: RiverRaidGame, points: number): void {
  game.score += points;
  if (game.score >= game.nextLifeAt) {
    game.nextLifeAt += EXTRA_LIFE_EVERY;
    game.lives += 1;
    game.sounds.push('life');
  }
}

function crash(game: RiverRaidGame): void {
  game.exploding = EXPLODE_SECONDS;
  game.missile = null;
  game.steer = 0;
  explode(game, game.planeX, game.distance + PLANE_SCREEN_Y);
  game.sounds.push('boom');
}

function moveThings(game: RiverRaidGame, seconds: number): void {
  const top = game.distance + VIEW_ROWS - 1;
  for (const thing of game.things) {
    // Só se mexe o que já está na tela.
    if (thing.dead || !thing.moving || thing.y > top || thing.y < game.distance) continue;
    const next = thing.x + thing.vx * seconds;
    if (thing.kind === 'jet') {
      if (thing.vx > 0 && next > RIVER_COLUMNS + 1.5) thing.x = -1.5;
      else if (thing.vx < 0 && next < -1.5) thing.x = RIVER_COLUMNS + 1.5;
      else thing.x = next;
      continue;
    }
    const edge = next + (Math.sign(thing.vx) * thing.w) / 2;
    if (isWater(game, edge, thing.y)) thing.x = next;
    else thing.vx = -thing.vx;
  }
}

function moveMissile(game: RiverRaidGame, seconds: number): void {
  const missile = game.missile;
  if (!missile) return;
  missile.y += MISSILE_SPEED * seconds;
  missile.x = game.planeX; // o míssil acompanha o avião, como no original
  if (missile.y > game.distance + VIEW_ROWS || !isWater(game, missile.x, missile.y)) {
    game.missile = null;
    return;
  }
  for (const thing of game.things) {
    if (thing.dead || !overlaps(thing, missile.x, missile.y, 0.1, 0.4)) continue;
    thing.dead = true;
    game.missile = null;
    explode(game, thing.x, thing.y);
    addScore(game, POINTS[thing.kind]);
    if (thing.kind === 'bridge') {
      game.checkpoint = thing.section;
      game.sounds.push('bridge');
    } else {
      game.sounds.push('boom');
    }
    return;
  }
}

function checkPlane(game: RiverRaidGame, seconds: number): void {
  const x = game.planeX;
  const y = game.distance + PLANE_SCREEN_Y;
  const left = x - PLANE_HALF_WIDTH;
  const right = x + PLANE_HALF_WIDTH;
  const bottom = y - PLANE_HALF_HEIGHT;
  const top = y + PLANE_HALF_HEIGHT;
  if (
    !isWater(game, left, bottom) ||
    !isWater(game, right, bottom) ||
    !isWater(game, left, top) ||
    !isWater(game, right, top)
  ) {
    crash(game);
    return;
  }

  let refueling = false;
  for (const thing of game.things) {
    if (thing.dead || !overlaps(thing, x, y, PLANE_HALF_WIDTH, PLANE_HALF_HEIGHT)) continue;
    if (thing.kind === 'fuel') {
      refueling = true;
      continue;
    }
    thing.dead = true;
    explode(game, thing.x, thing.y);
    crash(game);
    return;
  }

  if (refueling && game.fuel < 1) {
    game.fuel = Math.min(1, game.fuel + REFUEL_RATE * seconds);
    game.refuelTick -= seconds;
    if (game.refuelTick <= 0) {
      game.refuelTick = 0.18;
      game.sounds.push('fuel');
    }
  }
}

function afterCrash(game: RiverRaidGame): void {
  game.lives -= 1;
  if (game.lives <= 0) {
    game.over = true;
    game.sounds.push('over');
    return;
  }
  placeAtCheckpoint(game);
}

export function stepRiverRaid(game: RiverRaidGame, seconds: number): void {
  if (game.over) return;

  for (const explosion of game.explosions) explosion.age += seconds;
  game.explosions = game.explosions.filter((explosion) => explosion.age < 0.6);

  if (game.exploding > 0) {
    game.exploding -= seconds;
    if (game.exploding <= 0) {
      game.exploding = 0;
      afterCrash(game);
    }
    return;
  }

  if (game.waiting) {
    if (game.steer || game.throttle) game.waiting = false;
    else return;
  }

  const speed = game.throttle > 0 ? SPEED.fast : game.throttle < 0 ? SPEED.slow : SPEED.normal;
  game.distance += speed * seconds;
  ensureSections(game);
  game.planeX = Math.min(RIVER_COLUMNS - 0.5, Math.max(0.5, game.planeX + game.steer * STEER_SPEED * seconds));

  const before = game.fuel;
  game.fuel = Math.max(0, game.fuel - FUEL_DRAIN * seconds);
  if (before >= LOW_FUEL && game.fuel < LOW_FUEL) game.sounds.push('low');

  moveThings(game, seconds);
  moveMissile(game, seconds);
  checkPlane(game, seconds);
  if (game.exploding === 0 && game.fuel <= 0) crash(game);

  // O que já passou por baixo da tela não volta.
  const gone = game.distance - 3;
  if (game.things.length > 60 && game.things[0] && game.things[0].y < gone) {
    game.things = game.things.filter((thing) => thing.y >= gone || thing.section >= game.checkpoint);
  }
}

/** Linha do rio para desenhar (undefined = ainda não gerada). */
export function riverRow(game: RiverRaidGame, index: number): RiverRow | undefined {
  return game.rows[index];
}

export const RIVER_CENTER = CENTER;
