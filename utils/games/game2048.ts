/** Regras do 2048, sem tela. O tabuleiro é uma lista de 16 casas (0 = vazia). */
import type { SpatialDirection } from '~/utils/spatial';

export const SIZE_2048 = 4;

export interface MoveResult {
  board: number[];
  moved: boolean;
  gained: number;
}

function slideLine(line: number[]): { line: number[]; gained: number } {
  const values = line.filter(Boolean);
  const merged: number[] = [];
  let gained = 0;
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index]!;
    if (value === values[index + 1]) {
      merged.push(value * 2);
      gained += value * 2;
      index += 1; // cada peça funde uma vez só por jogada
    } else {
      merged.push(value);
    }
  }
  while (merged.length < line.length) merged.push(0);
  return { line: merged, gained };
}

/** Índices de cada linha, na ordem em que as peças deslizam para a ponta. */
function linesFor(direction: SpatialDirection): number[][] {
  const lines: number[][] = [];
  for (let a = 0; a < SIZE_2048; a += 1) {
    const line: number[] = [];
    for (let b = 0; b < SIZE_2048; b += 1) {
      const c = direction === 'right' || direction === 'down' ? SIZE_2048 - 1 - b : b;
      line.push(direction === 'left' || direction === 'right' ? a * SIZE_2048 + c : c * SIZE_2048 + a);
    }
    lines.push(line);
  }
  return lines;
}

export function move(board: number[], direction: SpatialDirection): MoveResult {
  const next = [...board];
  let gained = 0;
  for (const indexes of linesFor(direction)) {
    const result = slideLine(indexes.map((index) => board[index]!));
    gained += result.gained;
    indexes.forEach((index, position) => {
      next[index] = result.line[position]!;
    });
  }
  return { board: next, gained, moved: next.some((value, index) => value !== board[index]) };
}

export function spawn(board: number[], random = Math.random): number[] {
  const free = board.flatMap((value, index) => (value ? [] : [index]));
  if (!free.length) return board;
  const next = [...board];
  next[free[Math.floor(random() * free.length)]!] = random() < 0.9 ? 2 : 4;
  return next;
}

export function create2048(random = Math.random): number[] {
  return spawn(spawn(new Array<number>(SIZE_2048 * SIZE_2048).fill(0), random), random);
}

export function canMove(board: number[]): boolean {
  return (['up', 'down', 'left', 'right'] as const).some((direction) => move(board, direction).moved);
}
