/**
 * Cobrinha em mapa infinito com rivais. Só regras: sem tela nem relógio.
 *
 * Feito para TV fraca: a comida é calculada pela posição (o mapa não ocupa memória),
 * rivais existem só perto do jogador e o passo é discreto, 7–8 vezes por segundo.
 */
import type { SpatialDirection } from '~/utils/spatial';

export interface Cell {
  x: number;
  y: number;
}

export interface WorldSnake {
  id: number;
  /** Cor da cobra na tela; rivais vizinhas nunca repetem. */
  color: number;
  /** A cabeça é o primeiro item. */
  body: Cell[];
  direction: SpatialDirection;
  /** Quantos passos ainda cresce. */
  grow: number;
  alive: boolean;
}

/** O que aconteceu com o jogador neste passo: a tela toca o som. */
export type SnakeEvent = 'eat' | 'bite' | 'bitten' | 'death';

export type DeathCause = 'self' | 'crashed-into-rival' | 'head-on' | 'bitten';

export interface SnakeWorld {
  player: WorldSnake;
  bots: WorldSnake[];
  /** Comida natural já comida; volta quando o jogador se afasta. */
  eaten: Set<number>;
  /** Comida deixada por quem morreu. */
  drops: Map<number, Cell>;
  tick: number;
  nextId: number;
  /** Maior tamanho alcançado: é a pontuação. */
  peak: number;
  kills: number;
  over: boolean;
  /** Por que a partida acabou. */
  cause: DeathCause | null;
  events: SnakeEvent[];
  random: () => number;
}

const VECTORS: Record<SpatialDirection, Cell> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const OPPOSITE: Record<SpatialDirection, SpatialDirection> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const DIRECTIONS: SpatialDirection[] = ['up', 'right', 'down', 'left'];

/** Todas nascem pequenas, inclusive as rivais que aparecem depois. */
const START_LENGTH = 4;
const BOT_START_MIN = 3;
const BOT_START_SPREAD = 3;
/** Rival menor que o jogador cresce mais ao comer: senão, quem cresce fica sem ameaça. */
const CATCH_UP_GROWTH = 3;
const MAX_BOTS = 7;
const SPAWN_MIN_DISTANCE = 22;
const SPAWN_SPREAD = 8;
const DESPAWN_DISTANCE = 48;
const CHASE_DISTANCE = 14;
/** Primeiros passos sem caça (cerca de 12 s), para pegar o jeito e comer um pouco. */
const GRACE_TICKS = 90;
const FLEE_DISTANCE = 8;
const FOOD_SEARCH_RADIUS = 5;
/** Rival fica parado 1 passo a cada 4: quem corre sem bater consegue abrir distância. */
const BOT_REST_EVERY = 4;
/** Quem cresce vira alvo de mais caçadores, e um pouco mais rápidos. */
const HARD_LENGTH = 40;
const HARD_REST_EVERY = 5;
const BOT_MAX_LENGTH = 90;
const FOOD_ONE_IN = 12;
const EATEN_PRUNE_EVERY = 200;
const EATEN_KEEP_DISTANCE = 50;
const MAX_DROPS_PER_DEATH = 30;
const OFFSET = 2 ** 25;
const SCALE = 2 ** 26;

export function cellKey(x: number, y: number): number {
  return (x + OFFSET) * SCALE + (y + OFFSET);
}

function naturalFood(x: number, y: number): boolean {
  let hash = Math.imul(x, 73856093) ^ Math.imul(y, 19349663);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return (hash ^ (hash >>> 16)) >>> 0 < 0xffffffff / FOOD_ONE_IN;
}

export function hasFood(world: SnakeWorld, x: number, y: number): boolean {
  const key = cellKey(x, y);
  return world.drops.has(key) || (naturalFood(x, y) && !world.eaten.has(key));
}

function eatFood(world: SnakeWorld, cell: Cell): boolean {
  const key = cellKey(cell.x, cell.y);
  if (world.drops.delete(key)) return true;
  if (!naturalFood(cell.x, cell.y) || world.eaten.has(key)) return false;
  world.eaten.add(key);
  return true;
}

function distance(a: Cell, b: Cell): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function makeBody(head: Cell, direction: SpatialDirection, length: number): Cell[] {
  const vector = VECTORS[direction];
  return Array.from({ length }, (_, index) => ({
    x: head.x - vector.x * index,
    y: head.y - vector.y * index,
  }));
}

export function createWorld(random: () => number = Math.random): SnakeWorld {
  const world: SnakeWorld = {
    player: { id: 0, color: 0, body: makeBody({ x: 0, y: 0 }, 'right', START_LENGTH), direction: 'right', grow: 0, alive: true },
    bots: [],
    eaten: new Set(),
    drops: new Map(),
    tick: 0,
    nextId: 1,
    peak: START_LENGTH,
    kills: 0,
    over: false,
    cause: null,
    events: [],
    random,
  };
  while (world.bots.length < MAX_BOTS) spawnBot(world);
  return world;
}

/** Nasce fora da tela, com tamanho parecido: uns ameaçam, outros viram comida. */
function spawnBot(world: SnakeWorld): void {
  const head = world.player.body[0]!;
  const angle = world.random() * Math.PI * 2;
  const radius = SPAWN_MIN_DISTANCE + world.random() * SPAWN_SPREAD;
  const direction = DIRECTIONS[Math.floor(world.random() * DIRECTIONS.length)]!;
  const length = BOT_START_MIN + Math.floor(world.random() * BOT_START_SPREAD);
  world.bots.push({
    id: world.nextId,
    color: world.nextId,
    body: makeBody(
      { x: head.x + Math.round(Math.cos(angle) * radius), y: head.y + Math.round(Math.sin(angle) * radius) },
      direction,
      length,
    ),
    direction,
    grow: 0,
    alive: true,
  });
  world.nextId += 1;
}

interface Occupant {
  snake: WorldSnake;
  index: number;
}

function buildOccupancy(snakes: WorldSnake[]): Map<number, Occupant> {
  const cells = new Map<number, Occupant>();
  for (const snake of snakes) {
    snake.body.forEach((cell, index) => cells.set(cellKey(cell.x, cell.y), { snake, index }));
  }
  return cells;
}

function nearbyFood(world: SnakeWorld, head: Cell): Cell | null {
  for (let radius = 1; radius <= FOOD_SEARCH_RADIUS; radius += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const dy = radius - Math.abs(dx);
      if (hasFood(world, head.x + dx, head.y + dy)) return { x: head.x + dx, y: head.y + dy };
      if (dy && hasFood(world, head.x + dx, head.y - dy)) return { x: head.x + dx, y: head.y - dy };
    }
  }
  return null;
}

/** Só os maiores mais próximos caçam: mais que isso, não há como fugir. */
function pickChasers(world: SnakeWorld): Set<WorldSnake> {
  if (world.tick < GRACE_TICKS) return new Set();
  const length = world.player.body.length;
  const head = world.player.body[0]!;
  const limit = length >= HARD_LENGTH ? 3 : 2;
  return new Set(
    world.bots
      .filter((bot) => bot.body.length > length && distance(bot.body[0]!, head) < CHASE_DISTANCE)
      .sort((a, b) => distance(a.body[0]!, head) - distance(b.body[0]!, head))
      .slice(0, limit),
  );
}

/** Caçador corta a frente do jogador; menor foge; os outros só comem. */
function botGoal(world: SnakeWorld, bot: WorldSnake, chasers: Set<WorldSnake>): { target: Cell | null; flee: boolean } {
  const head = bot.body[0]!;
  const prey = world.player.body[0]!;
  const away = distance(head, prey);
  const bigger = bot.body.length > world.player.body.length;
  if (chasers.has(bot)) {
    const ahead = VECTORS[world.player.direction];
    const lead = Math.min(4, Math.floor(away / 3));
    return { target: { x: prey.x + ahead.x * lead, y: prey.y + ahead.y * lead }, flee: false };
  }
  if (!bigger && away < FLEE_DISTANCE) return { target: prey, flee: true };
  return { target: nearbyFood(world, head), flee: false };
}

function canEnter(bot: WorldSnake, occupant: Occupant | undefined): boolean {
  if (!occupant) return true;
  // Corpo de quem é menor é ataque, não obstáculo.
  return occupant.snake !== bot && bot.body.length > occupant.snake.body.length;
}

function chooseBotDirection(
  world: SnakeWorld,
  bot: WorldSnake,
  cells: Map<number, Occupant>,
  chasers: Set<WorldSnake>,
): SpatialDirection {
  const head = bot.body[0]!;
  const { target, flee } = botGoal(world, bot, chasers);
  let best = bot.direction;
  let bestScore = -Infinity;
  for (const direction of DIRECTIONS) {
    if (direction === OPPOSITE[bot.direction]) continue;
    const vector = VECTORS[direction];
    const next = { x: head.x + vector.x, y: head.y + vector.y };
    if (!canEnter(bot, cells.get(cellKey(next.x, next.y)))) continue;

    // Um passo à frente: não entra em beco sem saída.
    let exits = 0;
    for (const after of DIRECTIONS) {
      const step = VECTORS[after];
      if (canEnter(bot, cells.get(cellKey(next.x + step.x, next.y + step.y)))) exits += 1;
    }
    let score = exits === 0 ? -1000 : exits;
    if (target) score += (flee ? 1 : -1) * distance(next, target) * 4;
    else if (direction === bot.direction) score += 2;
    score += world.random();
    if (score > bestScore) {
      bestScore = score;
      best = direction;
    }
  }
  return best;
}

function advance(world: SnakeWorld, snake: WorldSnake, direction: SpatialDirection): void {
  const vector = VECTORS[direction];
  const head = snake.body[0]!;
  const next = { x: head.x + vector.x, y: head.y + vector.y };
  snake.direction = direction;
  if (eatFood(world, next)) {
    if (snake === world.player) {
      snake.grow += 1;
      world.events.push('eat');
    } else {
      snake.grow += snake.body.length < world.player.body.length ? CATCH_UP_GROWTH : 1;
    }
  }
  snake.body.unshift(next);
  if (snake.grow > 0) snake.grow -= 1;
  else snake.body.pop();
}

function kill(world: SnakeWorld, snake: WorldSnake, cause: DeathCause): void {
  if (!snake.alive) return;
  snake.alive = false;
  if (snake === world.player) {
    world.over = true;
    world.cause = cause;
    world.events.push('death');
  }
  const step = Math.max(1, Math.ceil(snake.body.length / MAX_DROPS_PER_DEATH));
  for (let index = 0; index < snake.body.length; index += step) {
    const cell = snake.body[index]!;
    world.drops.set(cellKey(cell.x, cell.y), cell);
  }
}

/** A cabeça de `attacker` tocou o corpo de `victim`: o maior come, o menor morre. */
function bite(world: SnakeWorld, attacker: WorldSnake, victim: WorldSnake, index: number): void {
  if (attacker.body.length <= victim.body.length) {
    kill(world, attacker, 'crashed-into-rival');
    if (victim === world.player) world.kills += 1;
    return;
  }
  const removed = victim.body.length - index;
  victim.body.length = index;
  attacker.grow += Math.ceil(removed / 2);
  if (attacker === world.player) world.events.push('bite');
  else if (victim === world.player) world.events.push('bitten');
  if (victim.body.length < 3) {
    kill(world, victim, 'bitten');
    if (attacker === world.player) world.kills += 1;
  }
}

function resolveCollisions(world: SnakeWorld, snakes: WorldSnake[]): void {
  const bodies = new Map<number, Occupant>();
  const heads = new Map<number, WorldSnake>();
  for (const snake of snakes) {
    snake.body.forEach((cell, index) => {
      if (index > 0) bodies.set(cellKey(cell.x, cell.y), { snake, index });
    });
  }
  for (const snake of snakes) {
    if (!snake.alive) continue;
    const head = snake.body[0]!;
    const key = cellKey(head.x, head.y);

    const other = heads.get(key);
    if (other?.alive) {
      if (snake.body.length >= other.body.length) kill(world, other, 'head-on');
      if (snake.body.length <= other.body.length) kill(world, snake, 'head-on');
      if (!snake.alive) continue;
    }
    heads.set(key, snake);

    const hit = bodies.get(key);
    if (!hit || !hit.snake.alive || hit.index >= hit.snake.body.length) continue;
    if (hit.snake === snake) kill(world, snake, 'self');
    else bite(world, snake, hit.snake, hit.index);
  }
}

function pruneEaten(world: SnakeWorld): void {
  const head = world.player.body[0]!;
  for (const key of world.eaten) {
    const x = Math.floor(key / SCALE) - OFFSET;
    const y = key - (x + OFFSET) * SCALE - OFFSET;
    if (Math.abs(x - head.x) + Math.abs(y - head.y) > EATEN_KEEP_DISTANCE) world.eaten.delete(key);
  }
  for (const [key, cell] of world.drops) {
    if (distance(cell, head) > EATEN_KEEP_DISTANCE) world.drops.delete(key);
  }
}

export function stepWorld(world: SnakeWorld, wanted: SpatialDirection): void {
  if (world.over) return;
  world.tick += 1;

  const cells = buildOccupancy([world.player, ...world.bots]);
  const turned = OPPOSITE[world.player.direction] === wanted ? world.player.direction : wanted;
  advance(world, world.player, turned);
  const chasers = pickChasers(world);
  const restEvery = world.player.body.length >= HARD_LENGTH ? HARD_REST_EVERY : BOT_REST_EVERY;
  for (const bot of world.bots) {
    if ((world.tick + bot.id) % restEvery === 0) continue;
    advance(world, bot, chooseBotDirection(world, bot, cells, chasers));
    if (bot.body.length > BOT_MAX_LENGTH) bot.body.length = BOT_MAX_LENGTH;
  }

  resolveCollisions(world, [world.player, ...world.bots]);

  world.peak = Math.max(world.peak, world.player.body.length);
  const head = world.player.body[0]!;
  world.bots = world.bots.filter((bot) => bot.alive && distance(bot.body[0]!, head) < DESPAWN_DISTANCE);
  while (world.bots.length < MAX_BOTS) spawnBot(world);
  if (world.tick % EATEN_PRUNE_EVERY === 0) pruneEaten(world);
}

/** Virar para trás é ignorado: a cobra não atravessa o próprio pescoço. */
export function canTurn(current: SpatialDirection, wanted: SpatialDirection): boolean {
  return current !== wanted && OPPOSITE[current] !== wanted;
}
