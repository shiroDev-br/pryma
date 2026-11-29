/** Tetris: só regras, sem tela nem relógio. */
import { ramp } from '~/utils/games/arcade/difficulty';

export const BOARD_COLS = 10;
export const BOARD_ROWS = 20;

export type PieceKind = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';
export type TetrisSound = 'move' | 'rotate' | 'lock' | 'line' | 'tetris' | 'level' | 'over';

/** Cada rotação: células [x, y] dentro da caixa da peça. */
const SHAPES: Record<PieceKind, [number, number][][]> = {
  I: [
    [[0, 1], [1, 1], [2, 1], [3, 1]],
    [[2, 0], [2, 1], [2, 2], [2, 3]],
    [[0, 2], [1, 2], [2, 2], [3, 2]],
    [[1, 0], [1, 1], [1, 2], [1, 3]],
  ],
  O: [[[1, 0], [2, 0], [1, 1], [2, 1]]],
  T: [
    [[1, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [1, 1], [2, 1], [1, 2]],
    [[0, 1], [1, 1], [2, 1], [1, 2]],
    [[1, 0], [0, 1], [1, 1], [1, 2]],
  ],
  S: [
    [[1, 0], [2, 0], [0, 1], [1, 1]],
    [[1, 0], [1, 1], [2, 1], [2, 2]],
    [[1, 1], [2, 1], [0, 2], [1, 2]],
    [[0, 0], [0, 1], [1, 1], [1, 2]],
  ],
  Z: [
    [[0, 0], [1, 0], [1, 1], [2, 1]],
    [[2, 0], [1, 1], [2, 1], [1, 2]],
    [[0, 1], [1, 1], [1, 2], [2, 2]],
    [[1, 0], [0, 1], [1, 1], [0, 2]],
  ],
  J: [
    [[0, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [1, 2]],
    [[0, 1], [1, 1], [2, 1], [2, 2]],
    [[1, 0], [1, 1], [0, 2], [1, 2]],
  ],
  L: [
    [[2, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [1, 1], [1, 2], [2, 2]],
    [[0, 1], [1, 1], [2, 1], [0, 2]],
    [[0, 0], [1, 0], [1, 1], [1, 2]],
  ],
};

const KINDS: PieceKind[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
/** Ao girar encostado, tenta deslocar a peça antes de desistir. */
const WALL_KICKS: [number, number][] = [[0, 0], [-1, 0], [1, 0], [0, -1], [-2, 0], [2, 0]];
const LINE_POINTS = [0, 100, 300, 500, 800];
const LINES_PER_LEVEL = 10;
const LOCK_DELAY_STEPS = 1;

export interface Piece {
  kind: PieceKind;
  rotation: number;
  x: number;
  y: number;
}

export interface TetrisGame {
  /** Linhas de cima para baixo; null = vazia. */
  board: (PieceKind | null)[][];
  piece: Piece;
  next: PieceKind;
  bag: PieceKind[];
  score: number;
  lines: number;
  level: number;
  over: boolean;
  /** A peça já encostou: mais uma queda a fixa, dando tempo de deslizar. */
  grounded: number;
  sounds: TetrisSound[];
  random: () => number;
}

export function pieceCells(piece: Piece): [number, number][] {
  const rotations = SHAPES[piece.kind];
  const cells = rotations[piece.rotation % rotations.length]!;
  return cells.map(([x, y]) => [x + piece.x, y + piece.y]);
}

/** Saco de 7: toda peça sai uma vez por rodada, sem seca longa de peça I. */
function drawKind(game: Pick<TetrisGame, 'bag' | 'random'>): PieceKind {
  if (!game.bag.length) {
    const bag = [...KINDS];
    for (let index = bag.length - 1; index > 0; index -= 1) {
      const other = Math.floor(game.random() * (index + 1));
      [bag[index], bag[other]] = [bag[other]!, bag[index]!];
    }
    game.bag = bag;
  }
  return game.bag.pop()!;
}

function spawnPiece(kind: PieceKind): Piece {
  return { kind, rotation: 0, x: 3, y: 0 };
}

function fits(game: TetrisGame, piece: Piece): boolean {
  return pieceCells(piece).every(
    ([x, y]) => x >= 0 && x < BOARD_COLS && y < BOARD_ROWS && (y < 0 || game.board[y]![x] === null),
  );
}

export function createTetris(random: () => number = Math.random): TetrisGame {
  const shared = { bag: [] as PieceKind[], random };
  const first = drawKind(shared);
  const next = drawKind(shared);
  return {
    board: Array.from({ length: BOARD_ROWS }, () => new Array<PieceKind | null>(BOARD_COLS).fill(null)),
    piece: spawnPiece(first),
    next,
    bag: shared.bag,
    score: 0,
    lines: 0,
    level: 1,
    over: false,
    grounded: 0,
    sounds: [],
    random,
  };
}

export function moveSideways(game: TetrisGame, dx: -1 | 1): boolean {
  if (game.over) return false;
  const moved = { ...game.piece, x: game.piece.x + dx };
  if (!fits(game, moved)) return false;
  game.piece = moved;
  game.grounded = 0;
  game.sounds.push('move');
  return true;
}

export function rotate(game: TetrisGame): boolean {
  if (game.over) return false;
  const turned = { ...game.piece, rotation: (game.piece.rotation + 1) % 4 };
  for (const [dx, dy] of WALL_KICKS) {
    const kicked = { ...turned, x: turned.x + dx, y: turned.y + dy };
    if (fits(game, kicked)) {
      game.piece = kicked;
      game.grounded = 0;
      game.sounds.push('rotate');
      return true;
    }
  }
  return false;
}

function lockPiece(game: TetrisGame): void {
  for (const [x, y] of pieceCells(game.piece)) {
    if (y >= 0) game.board[y]![x] = game.piece.kind;
  }
  const kept = game.board.filter((row) => row.some((cell) => cell === null));
  const cleared = BOARD_ROWS - kept.length;
  if (cleared) {
    const empty = Array.from({ length: cleared }, () => new Array<PieceKind | null>(BOARD_COLS).fill(null));
    game.board = [...empty, ...kept];
    game.score += LINE_POINTS[cleared]! * game.level;
    game.lines += cleared;
    const level = Math.floor(game.lines / LINES_PER_LEVEL) + 1;
    if (level > game.level) {
      game.level = level;
      game.sounds.push('level');
    }
    game.sounds.push(cleared === 4 ? 'tetris' : 'line');
  } else {
    game.sounds.push('lock');
  }
  game.piece = spawnPiece(game.next);
  game.next = drawKind(game);
  game.grounded = 0;
  if (!fits(game, game.piece)) {
    game.over = true;
    game.sounds.push('over');
  }
}

/** Queda natural. Devolve false quando a peça fixou. */
export function stepDown(game: TetrisGame, softDrop = false): boolean {
  if (game.over) return false;
  const lower = { ...game.piece, y: game.piece.y + 1 };
  if (fits(game, lower)) {
    game.piece = lower;
    game.grounded = 0;
    if (softDrop) game.score += 1;
    return true;
  }
  game.grounded += 1;
  // Segurar ↓ fixa na hora; na queda natural sobra um instante para deslizar.
  if (softDrop || game.grounded > LOCK_DELAY_STEPS) {
    lockPiece(game);
    return false;
  }
  return true;
}

export function hardDrop(game: TetrisGame): void {
  if (game.over) return;
  let distance = 0;
  while (fits(game, { ...game.piece, y: game.piece.y + 1 })) {
    game.piece = { ...game.piece, y: game.piece.y + 1 };
    distance += 1;
  }
  game.score += distance * 2;
  lockPiece(game);
}

/** Onde a peça cairia: a sombra na tela. */
export function ghostRow(game: TetrisGame): number {
  let y = game.piece.y;
  while (fits(game, { ...game.piece, y: y + 1 })) y += 1;
  return y;
}

/** De 1 s na fase 1 até o piso de 0,08 s na 15: sobe devagar no começo, rápido no fim. */
export function fallDelayMs(level: number): number {
  return Math.round(ramp(level, 1000, 80, 15));
}
