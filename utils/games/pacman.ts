/**
 * PacMan: labirinto, pastilhas e 4 fantasmas com personalidade. Só regras.
 * As posições são em casas (a casa 3 tem centro em x = 3); decisões só nos centros.
 */
import { ramp } from '~/utils/games/arcade/difficulty';
import type { SpatialDirection } from '~/utils/spatial';

/** Metade esquerda; a direita é o espelho. # parede · pastilha, o poder, - porta. */
const LEFT_HALF = [
  '##############',
  '#............#',
  '#.####.#####.#',
  '#o####.#####.#',
  '#.............',
  '#.####.##.####',
  '#.####.##.####',
  '#......##....#',
  '######.#####.#',
  '######.#####.#',
  '######.##     ',
  '######.## ###-',
  '######.## #   ',
  '      .   #   ',
  '######.## #   ',
  '######.## ####',
  '######.##     ',
  '######.## ####',
  '######.## ####',
  '#............#',
  '#.####.#####.#',
  '#.####.#####.#',
  '#o..##.......',
  '###.##.##.####',
  '###.##.##.####',
  '#......##....#',
  '#.##########.#',
  '#.##########.#',
  '#.............',
  '##############',
].map((row) => row.padEnd(14, '.'));

export const MAZE = LEFT_HALF.map((row) => row + [...row].reverse().join(''));
export const MAZE_COLS = MAZE[0]!.length;
export const MAZE_ROWS = MAZE.length;

export type GhostState = 'house' | 'leaving' | 'normal' | 'eaten';
/** O que aconteceu neste passo: a tela toca o som. */
export type PacmanSound = 'pellet' | 'power' | 'ghost' | 'bonus' | 'extraLife' | 'caught' | 'start' | 'cleared';

export type GamePhase = 'ready' | 'playing' | 'dying' | 'cleared' | 'over';

export interface Actor {
  x: number;
  y: number;
  direction: SpatialDirection | null;
}

export interface Ghost extends Actor {
  index: number;
  state: GhostState;
  scared: boolean;
  releaseIn: number;
}

export interface PacmanGame {
  pac: Actor;
  wanted: SpatialDirection | null;
  ghosts: Ghost[];
  pellets: Uint8Array;
  pelletsLeft: number;
  eatenThisLevel: number;
  score: number;
  lives: number;
  level: number;
  phase: GamePhase;
  phaseTimer: number;
  modeIndex: number;
  modeTimer: number;
  frightenedTimer: number;
  ghostCombo: number;
  bonusTimer: number;
  bonusesShown: number;
  extraLifeGiven: boolean;
  /** Casas que perderam a pastilha: a tela apaga só elas. */
  cleared: number[];
  /** O labirinto voltou a ficar cheio: a tela redesenha o fundo. */
  mazeReset: boolean;
  sounds: PacmanSound[];
  random: () => number;
}

const VECTORS: Record<SpatialDirection, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const OPPOSITE: Record<SpatialDirection, SpatialDirection> = { up: 'down', down: 'up', left: 'right', right: 'left' };
/** Ordem clássica de desempate: cima, esquerda, baixo, direita. */
const DIRECTIONS: SpatialDirection[] = ['up', 'left', 'down', 'right'];

const PAC_START = { x: 13, y: 22 };
const EXIT = { x: 13, y: 10 };
const HOME = { x: 13, y: 13 };
export const BONUS_CELL = { x: 13, y: 16 };
const GHOST_STARTS = [EXIT, { x: 13, y: 13 }, { x: 11, y: 13 }, { x: 16, y: 13 }];
const SCATTER_TARGETS = [
  { x: 25, y: -2 },
  { x: 2, y: -2 },
  { x: 27, y: 30 },
  { x: 0, y: 30 },
];
const RELEASE_SECONDS = [0, 3, 8, 13];
/** Dispersão e perseguição se alternam; a última perseguição não acaba. */
const MODE_SECONDS = [7, 20, 7, 20, 5, 20, 5, Infinity];
const READY_SECONDS = 2;
const DYING_SECONDS = 1.3;
const CLEARED_SECONDS = 1.8;
const BONUS_SECONDS = 9;
const BONUS_AT = [70, 170];
const EXTRA_LIFE_AT = 10000;
const TOUCH_DISTANCE = 0.65;
const CENTER_EPSILON = 1e-6;

function cellIndex(x: number, y: number): number {
  return y * MAZE_COLS + x;
}

function wrapX(x: number): number {
  return ((x % MAZE_COLS) + MAZE_COLS) % MAZE_COLS;
}

function tileAt(x: number, y: number): string {
  return MAZE[y]?.[wrapX(x)] ?? '#';
}

function walkable(x: number, y: number, throughDoor: boolean): boolean {
  const tile = tileAt(x, y);
  return tile !== '#' && (throughDoor || tile !== '-');
}

/** Distância até cada casa, a partir de `origin`, passando pela porta. Calculada uma vez. */
function distanceField(origin: { x: number; y: number }): Int16Array {
  const field = new Int16Array(MAZE_COLS * MAZE_ROWS).fill(-1);
  field[cellIndex(origin.x, origin.y)] = 0;
  const queue = [origin];
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head]!;
    for (const direction of DIRECTIONS) {
      const vector = VECTORS[direction];
      const x = wrapX(cell.x + vector.x);
      const y = cell.y + vector.y;
      if (!walkable(x, y, true) || field[cellIndex(x, y)] !== -1) continue;
      field[cellIndex(x, y)] = field[cellIndex(cell.x, cell.y)]! + 1;
      queue.push({ x, y });
    }
  }
  return field;
}

const FIELD_TO_EXIT = distanceField(EXIT);
const FIELD_TO_HOME = distanceField(HOME);

function fillPellets(): { pellets: Uint8Array; count: number } {
  const pellets = new Uint8Array(MAZE_COLS * MAZE_ROWS);
  let count = 0;
  MAZE.forEach((row, y) => {
    [...row].forEach((tile, x) => {
      if (tile !== '.' && tile !== 'o') return;
      if (x === PAC_START.x && y === PAC_START.y) return;
      pellets[cellIndex(x, y)] = tile === 'o' ? 2 : 1;
      count += 1;
    });
  });
  return { pellets, count };
}

function placeActors(game: PacmanGame): void {
  game.pac = { ...PAC_START, direction: 'left' };
  game.wanted = null;
  // Fase 1: os fantasmas demoram a sair da casa; da 8 em diante saem quase juntos.
  const faster = ramp(game.level, 1.7, 0.4, 8);
  game.ghosts = GHOST_STARTS.map((start, index) => ({
    ...start,
    index,
    direction: index === 0 ? 'left' : 'up',
    state: index === 0 ? 'normal' : 'house',
    scared: false,
    releaseIn: RELEASE_SECONDS[index]! * faster,
  }));
  game.modeIndex = 0;
  game.modeTimer = MODE_SECONDS[0]!;
  game.frightenedTimer = 0;
  game.ghostCombo = 0;
}

export function createPacman(random: () => number = Math.random): PacmanGame {
  const { pellets, count } = fillPellets();
  const game: PacmanGame = {
    pac: { ...PAC_START, direction: 'left' },
    wanted: null,
    ghosts: [],
    pellets,
    pelletsLeft: count,
    eatenThisLevel: 0,
    score: 0,
    lives: 3,
    level: 1,
    phase: 'ready',
    phaseTimer: READY_SECONDS,
    modeIndex: 0,
    modeTimer: 0,
    frightenedTimer: 0,
    ghostCombo: 0,
    bonusTimer: 0,
    bonusesShown: 0,
    extraLifeGiven: false,
    cleared: [],
    mazeReset: true,
    sounds: ['start'],
    random,
  };
  placeActors(game);
  return game;
}

export function isChasing(game: PacmanGame): boolean {
  return game.modeIndex % 2 === 1;
}

/** Cada fantasma tem um jeito: atrás, à frente, em pinça e o que desiste de perto. */
function ghostTarget(game: PacmanGame, ghost: Ghost): { x: number; y: number } {
  if (!isChasing(game)) return SCATTER_TARGETS[ghost.index]!;
  const pac = { x: Math.round(game.pac.x), y: Math.round(game.pac.y) };
  const facing = game.pac.direction ? VECTORS[game.pac.direction] : { x: 0, y: 0 };
  switch (ghost.index) {
    case 1:
      return { x: pac.x + facing.x * 4, y: pac.y + facing.y * 4 };
    case 2: {
      const leader = game.ghosts[0]!;
      const pivot = { x: pac.x + facing.x * 2, y: pac.y + facing.y * 2 };
      return { x: pivot.x * 2 - Math.round(leader.x), y: pivot.y * 2 - Math.round(leader.y) };
    }
    case 3: {
      const dx = ghost.x - pac.x;
      const dy = ghost.y - pac.y;
      return dx * dx + dy * dy > 64 ? pac : SCATTER_TARGETS[3]!;
    }
    default:
      return pac;
  }
}

function followField(field: Int16Array, x: number, y: number, fallback: SpatialDirection | null): SpatialDirection | null {
  let best = fallback;
  let bestValue = Infinity;
  for (const direction of DIRECTIONS) {
    const vector = VECTORS[direction];
    const nx = wrapX(x + vector.x);
    const ny = y + vector.y;
    if (!walkable(nx, ny, true)) continue;
    const value = field[cellIndex(nx, ny)]!;
    if (value >= 0 && value < bestValue) {
      bestValue = value;
      best = direction;
    }
  }
  return best;
}

function chooseGhostDirection(game: PacmanGame, ghost: Ghost, x: number, y: number): SpatialDirection | null {
  if (ghost.state === 'eaten') return followField(FIELD_TO_HOME, x, y, ghost.direction);
  if (ghost.state === 'leaving') return followField(FIELD_TO_EXIT, x, y, ghost.direction);

  const options = DIRECTIONS.filter((direction) => {
    if (ghost.direction && direction === OPPOSITE[ghost.direction]) return false;
    const vector = VECTORS[direction];
    return walkable(x + vector.x, y + vector.y, false);
  });
  if (!options.length) return ghost.direction ? OPPOSITE[ghost.direction] : null;
  if (ghost.scared) return options[Math.floor(game.random() * options.length)]!;

  const target = ghostTarget(game, ghost);
  let best = options[0]!;
  let bestDistance = Infinity;
  for (const direction of options) {
    const vector = VECTORS[direction];
    const dx = x + vector.x - target.x;
    const dy = y + vector.y - target.y;
    const value = dx * dx + dy * dy;
    if (value < bestDistance) {
      bestDistance = value;
      best = direction;
    }
  }
  return best;
}

function atCenter(actor: Actor): boolean {
  return Math.abs(actor.x - Math.round(actor.x)) < CENTER_EPSILON && Math.abs(actor.y - Math.round(actor.y)) < CENTER_EPSILON;
}

/** Anda `distance` casas, parando em cada centro para decidir o caminho. */
function move(actor: Actor, distance: number, decide: (x: number, y: number) => void): void {
  let left = distance;
  for (let guard = 0; left > CENTER_EPSILON && guard < 8; guard += 1) {
    if (atCenter(actor)) {
      actor.x = Math.round(actor.x);
      actor.y = Math.round(actor.y);
      decide(wrapX(actor.x), actor.y);
    }
    if (!actor.direction) return;
    const vector = VECTORS[actor.direction];
    const position = vector.x ? actor.x : actor.y;
    const sign = vector.x || vector.y;
    const toCenter = atCenter(actor) ? 1 : sign > 0 ? Math.ceil(position) - position : position - Math.floor(position);
    const step = Math.min(left, toCenter);
    actor.x += vector.x * step;
    actor.y += vector.y * step;
    left -= step;
    // Túnel: sai de um lado e entra do outro, entre as duas casas das pontas.
    if (actor.x < -0.5) actor.x += MAZE_COLS;
    else if (actor.x > MAZE_COLS - 0.5) actor.x -= MAZE_COLS;
  }
}

/**
 * Dificuldade em rampa: na 1ª fase os fantasmas andam bem abaixo do Pac-Man e
 * ganham ~0,5 casa/s por fase (teto na 8ª). Dentro da fase também apertam um pouco
 * conforme as bolinhas acabam. O Pac-Man acelera menos — nas fases altas eles alcançam.
 */
function pacSpeed(game: PacmanGame): number {
  return ramp(game.level, 6.8, 9);
}

function ghostBaseSpeed(level: number): number {
  return ramp(level, 4.3, 8.6);
}

function ghostSpeed(game: PacmanGame, ghost: Ghost): number {
  if (ghost.state === 'eaten') return 14;
  if (ghost.state === 'leaving') return 4;
  const base = ghostBaseSpeed(game.level);
  if (ghost.scared) return base * 0.6;
  const inTunnel = Math.round(ghost.y) === 13 && (ghost.x < 6 || ghost.x > MAZE_COLS - 7);
  if (inTunnel) return base * 0.55;
  const total = game.eatenThisLevel + game.pelletsLeft;
  const progress = total > 0 ? game.eatenThisLevel / total : 0;
  return base + ramp(game.level, 0.2, 0.6) * progress;
}

export function frightenedSeconds(level: number): number {
  return ramp(level, 9, 1.5);
}

function addScore(game: PacmanGame, points: number): void {
  game.score += points;
  if (!game.extraLifeGiven && game.score >= EXTRA_LIFE_AT) {
    game.extraLifeGiven = true;
    game.lives += 1;
    game.sounds.push('extraLife');
  }
}

function reverseGhosts(game: PacmanGame): void {
  for (const ghost of game.ghosts) {
    if (ghost.state === 'normal' && ghost.direction) ghost.direction = OPPOSITE[ghost.direction];
  }
}

function eatAtPac(game: PacmanGame): void {
  const x = wrapX(Math.round(game.pac.x));
  const y = Math.round(game.pac.y);
  const index = cellIndex(x, y);
  const pellet = game.pellets[index];
  if (pellet) {
    game.pellets[index] = 0;
    game.pelletsLeft -= 1;
    game.eatenThisLevel += 1;
    game.cleared.push(index);
    addScore(game, pellet === 2 ? 50 : 10);
    game.sounds.push(pellet === 2 ? 'power' : 'pellet');
    if (pellet === 2) {
      game.frightenedTimer = frightenedSeconds(game.level);
      game.ghostCombo = 0;
      reverseGhosts(game);
      for (const ghost of game.ghosts) {
        if (ghost.state !== 'eaten') ghost.scared = true;
      }
    }
    if (game.bonusesShown < BONUS_AT.length && game.eatenThisLevel >= BONUS_AT[game.bonusesShown]!) {
      game.bonusesShown += 1;
      game.bonusTimer = BONUS_SECONDS;
    }
  }
  if (game.bonusTimer > 0 && x === BONUS_CELL.x && y === BONUS_CELL.y) {
    game.bonusTimer = 0;
    addScore(game, 100 * game.level);
    game.sounds.push('bonus');
  }
}

function touchGhosts(game: PacmanGame): void {
  for (const ghost of game.ghosts) {
    if (ghost.state !== 'normal' && ghost.state !== 'leaving') continue;
    const near = Math.abs(ghost.x - game.pac.x) + Math.abs(ghost.y - game.pac.y) < TOUCH_DISTANCE;
    if (!near) continue;
    if (ghost.scared) {
      ghost.state = 'eaten';
      ghost.scared = false;
      addScore(game, 200 * 2 ** game.ghostCombo);
      game.sounds.push('ghost');
      game.ghostCombo = Math.min(3, game.ghostCombo + 1);
    } else {
      game.phase = 'dying';
      game.phaseTimer = DYING_SECONDS;
      game.sounds.push('caught');
      return;
    }
  }
}

function stepGhost(game: PacmanGame, ghost: Ghost, seconds: number): void {
  if (ghost.state === 'house') {
    ghost.releaseIn -= seconds;
    if (ghost.releaseIn <= 0) ghost.state = 'leaving';
    return;
  }
  move(ghost, ghostSpeed(game, ghost) * seconds, (x, y) => {
    if (ghost.state === 'eaten' && x === HOME.x && y === HOME.y) {
      ghost.state = 'leaving';
    } else if (ghost.state === 'leaving' && x === EXIT.x && y === EXIT.y) {
      ghost.state = 'normal';
      ghost.direction = 'left';
    }
    ghost.direction = chooseGhostDirection(game, ghost, x, y);
  });
}

function stepPac(game: PacmanGame, seconds: number): void {
  const pac = game.pac;
  // Dar meia-volta vale a qualquer momento, como no original.
  if (game.wanted && pac.direction && game.wanted === OPPOSITE[pac.direction]) pac.direction = game.wanted;
  move(pac, pacSpeed(game) * seconds, (x, y) => {
    if (game.wanted) {
      const vector = VECTORS[game.wanted];
      if (walkable(x + vector.x, y + vector.y, false)) pac.direction = game.wanted;
    }
    if (pac.direction) {
      const vector = VECTORS[pac.direction];
      if (!walkable(x + vector.x, y + vector.y, false)) pac.direction = null;
    }
  });
}

function stepModes(game: PacmanGame, seconds: number): void {
  if (game.frightenedTimer > 0) {
    game.frightenedTimer -= seconds;
    if (game.frightenedTimer <= 0) {
      game.frightenedTimer = 0;
      for (const ghost of game.ghosts) ghost.scared = false;
    }
    return; // o relógio dos modos para durante o medo
  }
  game.modeTimer -= seconds;
  if (game.modeTimer <= 0 && game.modeIndex < MODE_SECONDS.length - 1) {
    game.modeIndex += 1;
    game.modeTimer = MODE_SECONDS[game.modeIndex]!;
    reverseGhosts(game);
  }
}

export function stepPacman(game: PacmanGame, seconds: number): void {
  if (game.phase === 'over') return;
  if (game.phase !== 'playing') {
    game.phaseTimer -= seconds;
    if (game.phaseTimer > 0) return;
    if (game.phase === 'ready') {
      game.phase = 'playing';
    } else if (game.phase === 'dying') {
      game.lives -= 1;
      if (game.lives <= 0) {
        game.phase = 'over';
        return;
      }
      placeActors(game);
      game.phase = 'ready';
      game.phaseTimer = READY_SECONDS;
    } else {
      game.level += 1;
      const { pellets, count } = fillPellets();
      game.pellets = pellets;
      game.pelletsLeft = count;
      game.eatenThisLevel = 0;
      game.bonusesShown = 0;
      game.bonusTimer = 0;
      game.mazeReset = true;
      placeActors(game);
      game.phase = 'ready';
      game.phaseTimer = READY_SECONDS;
      game.sounds.push('start');
    }
    return;
  }

  stepModes(game, seconds);
  if (game.bonusTimer > 0) game.bonusTimer -= seconds;
  stepPac(game, seconds);
  eatAtPac(game);
  if (game.pelletsLeft === 0) {
    game.phase = 'cleared';
    game.phaseTimer = CLEARED_SECONDS;
    game.sounds.push('cleared');
    return;
  }
  touchGhosts(game);
  if (game.phase !== 'playing') return;
  for (const ghost of game.ghosts) stepGhost(game, ghost, seconds);
  touchGhosts(game);
}
