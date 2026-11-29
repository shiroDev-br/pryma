/**
 * Regras do Frostbite (Atari 2600): pular nas fileiras de gelo ergue o iglu, bloco a
 * bloco, e o esquimó precisa entrar nele antes que a temperatura chegue a zero.
 * Puro, sem DOM: a tela só lê `FrostbiteGame` e chama `stepFrostbite`.
 *
 * O mundo é medido em pixels do Atari, com as posições tiradas de telas do original.
 * A fileira 0 é a margem; as fileiras 1 a ICE_ROWS são gelo.
 */
import { ramp, rampInt } from '~/utils/games/arcade/difficulty';
export const WIDTH = 152;
export const HEIGHT = 202;
export const ICE_ROWS = 4;
export const IGLOO_BLOCKS = 16;
export const DOOR_X = 119;
/** Altura dos pés em cada fileira: a margem primeiro, depois o gelo de cima para baixo. */
export const FEET_Y = [90, 117, 143, 169, 195];
export const FLOE_WIDTH = 24;
/** Distância entre o começo de duas placas do mesmo grupo. */
export const FLOE_PITCH = 32;
export const FLOES_PER_ROW = 3;
/** Volta completa do gelo: pouco maior que a tela, como no original. */
export const FLOE_PERIOD = 160;
export const ENEMY_PITCH = 16;

const START_DEGREES = 45;
/** Vidas de reserva: o placar começa em 3 e o jogo acaba ao perder com 0. */
const START_RESERVES = 3;
const MAX_RESERVES = 9;
const EXTRA_LIFE_EVERY = 5000;
const FISH_POINTS = 200;
const FISH_PER_LEVEL = 12;

const WALK_SPEED = 40;
const JUMP_SECONDS = 0.34;
const FOOT_MARGIN = 2;
const HIT_DISTANCE = 7;
const BEAR_DISTANCE = 7;
const DOOR_DISTANCE = 8;
/** Canto esquerdo da margem: o urso não chega lá, como no original. */
const BEAR_MIN_X = 24;
const FIRST_BEAR_LEVEL = 5;
/** Quatro fases de dia, quatro de noite. */
const LEVELS_PER_PERIOD = 4;
const PAUSE_SECONDS = 1.4;
const CLEAR_SECONDS = 1;
const SAFE_SECONDS = 1.2;
const ENEMY_MARGIN = 10;
const WALK_CYCLE_SECONDS = 2;
const WALK_MOVING_SECONDS = 1.4;

export type EnemyKind = 'goose' | 'crab' | 'clam' | 'fish';
export type FrostbiteSound = 'hop' | 'block' | 'igloo' | 'flip' | 'bump' | 'fish' | 'splash' | 'frozen' | 'bear' | 'clear' | 'life' | 'over';
export type FrostbitePause = 'water' | 'frozen' | 'bear' | 'clear';

export interface Enemy {
  x: number;
  direction: -1 | 1;
  kind: EnemyKind;
  /** Quantos andam juntos, um ao lado do outro. */
  copies: number;
  /** Fora da tela, esperando para voltar. */
  wait: number;
  /** Relógio próprio: siri e marisco param e balançam. */
  clock: number;
}

export interface IceRow {
  /** Pixels por segundo; positivo anda para a direita. */
  speed: number;
  /** Posição da primeira placa dentro da volta. */
  offset: number;
  /** Já pisada: fica azul e não rende bloco até as quatro ficarem azuis. */
  stepped: boolean;
  enemy: Enemy;
}

export interface FrostbiteGame {
  level: number;
  score: number;
  reserves: number;
  degrees: number;
  blocks: number;
  /** Centro do esquimó. */
  x: number;
  row: number;
  jump: { to: number; progress: number } | null;
  walking: -1 | 0 | 1;
  facing: -1 | 1;
  rows: IceRow[];
  /** Largura das placas agora: nas fases pares ela abre e fecha. */
  floeWidth: number;
  clock: number;
  fishTaken: number;
  /** Nulo até a fase em que o urso aparece. */
  bear: { x: number; direction: -1 | 1; speed: number } | null;
  /** Morte ou fim de fase em andamento: o controle fica parado até acabar. */
  pause: { reason: FrostbitePause; left: number } | null;
  /** Sem colisão por um instante depois de voltar à margem. */
  safe: number;
  bumping: boolean;
  over: boolean;
  sounds: FrostbiteSound[];
}

/** Um tipo de bicho por fase, na ordem: ave, siri, marisco. */
function enemyKindFor(level: number): EnemyKind {
  const kinds: EnemyKind[] = ['goose', 'crab', 'clam'];
  return kinds[(level - 1) % kinds.length] ?? 'goose';
}

/** Fase 1: gelo lento e um bicho só; a 10 é o gelo do original no fim. */
function floeSpeedFor(level: number): number {
  return ramp(level, 8, 45);
}

function enemySpeedFor(level: number): number {
  return ramp(level, 14, 60);
}

function copiesFor(level: number): number {
  return rampInt(level, 1, 3, 7);
}

export function isNight(level: number): boolean {
  return Math.floor((level - 1) / LEVELS_PER_PERIOD) % 2 === 1;
}

function spawnEnemy(enemy: Enemy, game: FrostbiteGame, random: () => number): void {
  const fish = game.fishTaken < FISH_PER_LEVEL && random() < 0.2;
  enemy.kind = fish ? 'fish' : enemyKindFor(game.level);
  enemy.copies = fish ? 1 : copiesFor(game.level);
  enemy.direction = random() < 0.5 ? -1 : 1;
  enemy.x = enemy.direction === 1 ? -ENEMY_MARGIN - ENEMY_PITCH * (enemy.copies - 1) : WIDTH + ENEMY_MARGIN;
  enemy.wait = random() * 3;
  enemy.clock = 0;
}

function createRows(game: FrostbiteGame, random: () => number): IceRow[] {
  const speed = floeSpeedFor(game.level);
  return Array.from({ length: ICE_ROWS }, (_, index): IceRow => {
    // Fileiras alternam de sentido; as de mesmo sentido começam alinhadas.
    const odd = index % 2 === 1;
    const row: IceRow = {
      speed: odd ? speed : -speed,
      offset: odd ? 0 : 64,
      stepped: false,
      enemy: { x: 0, direction: 1, kind: 'goose', copies: 1, wait: 0, clock: 0 },
    };
    spawnEnemy(row.enemy, game, random);
    return row;
  });
}

function backToShore(game: FrostbiteGame): void {
  game.x = 60;
  game.row = 0;
  game.jump = null;
  game.walking = 0;
  game.facing = 1;
  game.safe = SAFE_SECONDS;
  game.bumping = false;
}

function startLevel(game: FrostbiteGame, level: number, random: () => number): void {
  game.level = level;
  game.blocks = 0;
  game.degrees = START_DEGREES;
  game.fishTaken = 0;
  game.rows = createRows(game, random);
  game.bear = level >= FIRST_BEAR_LEVEL ? { x: WIDTH, direction: -1, speed: ramp(level, 8, 22) } : null;
  backToShore(game);
}

export function createFrostbite(random: () => number = Math.random): FrostbiteGame {
  const game: FrostbiteGame = {
    level: 1,
    score: 0,
    reserves: START_RESERVES,
    degrees: START_DEGREES,
    blocks: 0,
    x: 0,
    row: 0,
    jump: null,
    walking: 0,
    facing: 1,
    rows: [],
    floeWidth: FLOE_WIDTH,
    clock: 0,
    fishTaken: 0,
    bear: null,
    pause: null,
    safe: 0,
    bumping: false,
    over: false,
    sounds: [],
  };
  startLevel(game, 1, random);
  return game;
}

export function isIglooDone(game: FrostbiteGame): boolean {
  return game.blocks >= IGLOO_BLOCKS;
}

/** Ponta esquerda de cada placa, já contando a volta (uma placa pode cortar a borda). */
export function floePositions(row: IceRow): number[] {
  const positions: number[] = [];
  for (let index = 0; index < FLOES_PER_ROW; index += 1) {
    const x = (row.offset + index * FLOE_PITCH) % FLOE_PERIOD;
    positions.push(x, x - FLOE_PERIOD);
  }
  return positions;
}

function addScore(game: FrostbiteGame, points: number): void {
  const before = Math.floor(game.score / EXTRA_LIFE_EVERY);
  game.score += points;
  if (Math.floor(game.score / EXTRA_LIFE_EVERY) > before && game.reserves < MAX_RESERVES) {
    game.reserves += 1;
    game.sounds.push('life');
  }
}

function rowOf(game: FrostbiteGame, row: number): IceRow | undefined {
  return game.rows[row - 1];
}

function isOnFloe(game: FrostbiteGame, row: number): boolean {
  const ice = rowOf(game, row);
  if (!ice) return true;
  const inset = (FLOE_WIDTH - game.floeWidth) / 2;
  return floePositions(ice).some(
    (floe) => game.x >= floe + inset - FOOT_MARGIN && game.x <= floe + inset + game.floeWidth + FOOT_MARGIN,
  );
}

function lose(game: FrostbiteGame, reason: Exclude<FrostbitePause, 'clear'>): void {
  game.walking = 0;
  game.jump = null;
  game.pause = { reason, left: PAUSE_SECONDS };
  game.sounds.push(reason === 'water' ? 'splash' : reason);
}

function land(game: FrostbiteGame, row: number): void {
  game.row = row;
  game.jump = null;
  const ice = rowOf(game, row);
  if (!ice) return;
  if (!isOnFloe(game, row)) {
    lose(game, 'water');
    return;
  }
  game.sounds.push('hop');
  if (ice.stepped) return;
  ice.stepped = true;
  addScore(game, 10 * game.level);
  if (!isIglooDone(game)) {
    game.blocks += 1;
    game.sounds.push(isIglooDone(game) ? 'igloo' : 'block');
  }
  if (game.rows.every((item) => item.stepped)) {
    for (const item of game.rows) item.stepped = false;
  }
}

/** Com o iglu pronto, subir na frente da porta é entrar. Rende os graus que sobraram. */
function enterIgloo(game: FrostbiteGame): void {
  addScore(game, Math.ceil(game.degrees) * 10 * game.level);
  game.walking = 0;
  game.pause = { reason: 'clear', left: CLEAR_SECONDS };
  game.sounds.push('clear');
}

/** Pula para a fileira de cima (-1) ou de baixo (1), um pulo por vez. Dá para andar no ar. */
export function jumpFrostbite(game: FrostbiteGame, direction: -1 | 1): void {
  if (game.over || game.pause || game.jump) return;
  if (game.row === 0 && direction === -1) {
    if (isIglooDone(game) && Math.abs(game.x - DOOR_X) < DOOR_DISTANCE) enterIgloo(game);
    return;
  }
  const to = game.row + direction;
  if (to > ICE_ROWS) return;
  game.jump = { to, progress: 0 };
}

/** Inverte todas as fileiras. Custa um bloco, de graça só com o iglu pronto. */
export function reverseFrostbite(game: FrostbiteGame): void {
  if (game.over || game.pause) return;
  const done = isIglooDone(game);
  if (!done && game.blocks === 0) return;
  if (!done) game.blocks -= 1;
  for (const row of game.rows) row.speed = -row.speed;
  game.sounds.push('flip');
}

export function setFrostbiteWalking(game: FrostbiteGame, walking: -1 | 0 | 1): void {
  game.walking = walking;
  if (walking) game.facing = walking;
}

/** Siri e marisco andam, param e balançam; ave e peixe seguem reto. */
export function isEnemyMoving(enemy: Enemy): boolean {
  if (enemy.kind === 'goose' || enemy.kind === 'fish') return true;
  return enemy.clock % WALK_CYCLE_SECONDS < WALK_MOVING_SECONDS;
}

function moveEnemy(game: FrostbiteGame, enemy: Enemy, seconds: number, random: () => number): void {
  if (enemy.wait > 0) {
    enemy.wait -= seconds;
    return;
  }
  enemy.clock += seconds;
  if (isEnemyMoving(enemy)) enemy.x += enemy.direction * enemySpeedFor(game.level) * seconds;
  const span = ENEMY_PITCH * (enemy.copies - 1);
  if (enemy.x > WIDTH + ENEMY_MARGIN || enemy.x + span < -ENEMY_MARGIN) spawnEnemy(enemy, game, random);
}

function moveWorld(game: FrostbiteGame, seconds: number, random: () => number): void {
  game.clock += seconds;
  // Fase par: as placas abrem e fecham, e o vão pode engolir quem está na ponta.
  game.floeWidth = game.level % 2 === 0 ? 27 + 5 * Math.sin(game.clock * 1.1) : FLOE_WIDTH;
  for (const ice of game.rows) {
    ice.offset = (ice.offset + ice.speed * seconds + FLOE_PERIOD) % FLOE_PERIOD;
    moveEnemy(game, ice.enemy, seconds, random);
  }
  const bear = game.bear;
  if (bear) {
    bear.x += bear.direction * bear.speed * seconds;
    if (bear.x <= BEAR_MIN_X || bear.x >= WIDTH) {
      bear.x = Math.min(WIDTH, Math.max(BEAR_MIN_X, bear.x));
      bear.direction = bear.direction === 1 ? -1 : 1;
    }
  }
}

/** Bicho empurra junto com ele até derrubar; peixe vira ponto. */
function touchEnemy(game: FrostbiteGame, ice: IceRow, seconds: number, random: () => number): void {
  const enemy = ice.enemy;
  let touching = false;
  if (enemy.wait <= 0) {
    for (let copy = 0; copy < enemy.copies; copy += 1) {
      if (Math.abs(enemy.x + copy * ENEMY_PITCH - game.x) < HIT_DISTANCE) touching = true;
    }
  }
  if (touching && enemy.kind === 'fish') {
    game.fishTaken += 1;
    addScore(game, FISH_POINTS);
    game.sounds.push('fish');
    spawnEnemy(enemy, game, random);
    touching = false;
  }
  if (touching && isEnemyMoving(enemy)) game.x += (enemy.direction * enemySpeedFor(game.level) - ice.speed) * seconds;
  if (touching && !game.bumping) game.sounds.push('bump');
  game.bumping = touching;
}

function finishPause(game: FrostbiteGame, random: () => number): void {
  const reason = game.pause?.reason;
  game.pause = null;
  if (reason === 'clear') {
    startLevel(game, game.level + 1, random);
  } else if (game.reserves === 0) {
    game.over = true;
    game.sounds.push('over');
  } else {
    game.reserves -= 1;
    game.degrees = START_DEGREES; // Sem isto, quem congelou voltaria congelando.
    backToShore(game);
  }
}

export function stepFrostbite(game: FrostbiteGame, seconds: number, random: () => number = Math.random): void {
  if (game.over) return;
  moveWorld(game, seconds, random);

  if (game.pause) {
    game.pause.left -= seconds;
    if (game.pause.left <= 0) finishPause(game, random);
    return;
  }

  game.safe = Math.max(0, game.safe - seconds);
  game.degrees = Math.max(0, game.degrees - seconds);
  if (game.degrees === 0) {
    lose(game, 'frozen');
    return;
  }

  game.x += game.walking * WALK_SPEED * seconds;

  if (game.jump) {
    game.jump.progress += seconds / JUMP_SECONDS;
    if (game.jump.progress >= 1) land(game, game.jump.to);
  } else {
    const ice = rowOf(game, game.row);
    if (ice) {
      game.x += ice.speed * seconds;
      if (game.safe === 0) touchEnemy(game, ice, seconds, random);
    }
  }
  game.x = Math.min(WIDTH, Math.max(0, game.x));
  if (game.pause) return;

  if (!game.jump && !isOnFloe(game, game.row)) {
    lose(game, 'water');
    return;
  }

  const bear = game.bear;
  if (bear && game.row === 0 && !game.jump && game.safe === 0 && Math.abs(bear.x - game.x) < BEAR_DISTANCE) {
    lose(game, 'bear');
  }
}
