/**
 * Regras do Freeway (Atari 2600): a galinha atravessa dez pistas contra o relógio.
 * Carro empurra de volta e atordoa, mas nunca mata: o placar é quantas travessias
 * cabem em 2:16. Puro, sem DOM: a tela só lê `FreewayGame` e chama `stepFreeway`.
 *
 * O mundo é medido em pistas: y 0 é a calçada de baixo e y = ROWS - 1, a de cima.
 */
import { ramp } from '~/utils/games/arcade/difficulty';

export const LANES = 10;
/** Pistas + as duas calçadas. */
export const ROWS = LANES + 2;
export const GAME_SECONDS = 136;

const WALK_SPEED = 3.6; // pistas por segundo: quase 3 s de ponta a ponta
const KNOCK_ROWS = 1.5;
const STUN_SECONDS = 0.5;
/** Metade da galinha: menor que o desenho, para raspão não contar. */
const CHICKEN_HALF_WIDTH = 0.3;
const CHICKEN_HALF_HEIGHT = 0.3;

export interface Car {
  x: number;
}

export interface Lane {
  /** Pistas por segundo; positivo anda para a direita. */
  speed: number;
  length: number;
  color: string;
  cars: Car[];
}

export type FreewaySound = 'step' | 'honk' | 'crossed' | 'over';

export interface FreewayGame {
  width: number;
  /** A galinha não anda para os lados, como no original. */
  chickenX: number;
  chickenY: number;
  /** 1 sobe, -1 desce, 0 parada. */
  walking: -1 | 0 | 1;
  stunned: number;
  lanes: Lane[];
  score: number;
  secondsLeft: number;
  over: boolean;
  sounds: FreewaySound[];
  /** Último andar inteiro: um "passo" no som por pista. */
  lastRow: number;
}

/** Pista de cima para baixo no desenho do Atari: mais lento nas pontas, mais rápido no meio. */
const TRAFFIC: { speed: number; length: number; count: number; color: string }[] = [
  { speed: 2.2, length: 1.5, count: 2, color: '#e0b43c' },
  { speed: 3.0, length: 1.5, count: 2, color: '#3c78e0' },
  { speed: 3.8, length: 2.6, count: 1, color: '#d1503c' },
  { speed: 5.0, length: 1.5, count: 2, color: '#8a5cd6' },
  { speed: 6.4, length: 1.5, count: 1, color: '#3cb86a' },
  { speed: 6.0, length: 1.5, count: 1, color: '#e07fb4' },
  { speed: 4.6, length: 1.5, count: 2, color: '#d9d9d9' },
  { speed: 3.6, length: 2.6, count: 1, color: '#35b6c4' },
  { speed: 2.8, length: 1.5, count: 2, color: '#e8863c' },
  { speed: 2.0, length: 2.6, count: 2, color: '#7fb43c' },
];

/** Sentido da pista: de cima (pista 9) até o meio vão para a esquerda, como no original. */
function laneDirection(lane: number): -1 | 1 {
  return lane >= LANES / 2 ? -1 : 1;
}

export function createFreeway(width = 20, random: () => number = Math.random): FreewayGame {
  const lanes = TRAFFIC.map((traffic, index): Lane => {
    const gap = (width + traffic.length) / traffic.count;
    const offset = random() * gap;
    return {
      speed: traffic.speed * laneDirection(index),
      length: traffic.length,
      color: traffic.color,
      cars: Array.from({ length: traffic.count }, (_, car) => ({ x: offset + car * gap - traffic.length })),
    };
  });
  return {
    width,
    chickenX: width * 0.3,
    chickenY: 0,
    walking: 0,
    stunned: 0,
    lanes,
    score: 0,
    secondsLeft: GAME_SECONDS,
    over: false,
    sounds: [],
    lastRow: 0,
  };
}

/** Pistas em que o corpo da galinha está (a pista `n` ocupa y de n + 0,5 a n + 1,5). */
function hitsCar(game: FreewayGame): boolean {
  const left = game.chickenX - CHICKEN_HALF_WIDTH;
  const right = game.chickenX + CHICKEN_HALF_WIDTH;
  const first = Math.floor(game.chickenY - CHICKEN_HALF_HEIGHT - 0.5);
  const last = Math.floor(game.chickenY + CHICKEN_HALF_HEIGHT - 0.5);
  for (let index = Math.max(0, first); index <= Math.min(LANES - 1, last); index += 1) {
    const lane = game.lanes[index];
    if (lane?.cars.some((car) => car.x < right && car.x + lane.length > left)) return true;
  }
  return false;
}

export function stepFreeway(game: FreewayGame, seconds: number): void {
  if (game.over) return;

  game.secondsLeft = Math.max(0, game.secondsLeft - seconds);
  if (game.secondsLeft === 0) {
    game.over = true;
    game.walking = 0;
    game.sounds.push('over');
    return;
  }

  // Trânsito leve na 1ª travessia; a cada uma o fluxo acelera, até ~35% acima do original na 12ª.
  const pace = ramp(game.score + 1, 0.55, 1.35, 12);
  for (const lane of game.lanes) {
    const span = game.width + lane.length;
    for (const car of lane.cars) {
      car.x += lane.speed * pace * seconds;
      if (lane.speed > 0 && car.x > game.width) car.x -= span;
      else if (lane.speed < 0 && car.x < -lane.length) car.x += span;
    }
  }

  if (game.stunned > 0) {
    game.stunned = Math.max(0, game.stunned - seconds);
    return;
  }

  if (game.walking) {
    game.chickenY = Math.max(0, game.chickenY + game.walking * WALK_SPEED * seconds);
    const row = Math.floor(game.chickenY);
    if (row !== game.lastRow) {
      game.lastRow = row;
      game.sounds.push('step');
    }
  }

  if (game.chickenY >= ROWS - 1) {
    game.score += 1;
    game.chickenY = 0;
    game.lastRow = 0;
    game.sounds.push('crossed');
    return;
  }

  if (hitsCar(game)) {
    game.chickenY = Math.max(0, game.chickenY - KNOCK_ROWS);
    game.lastRow = Math.floor(game.chickenY);
    game.stunned = STUN_SECONDS;
    game.sounds.push('honk');
  }
}
