import type { GameSound, MusicTrack } from '~/utils/games/sound';

/**
 * Contrato dos jogos do Atari: a regra fica num módulo puro (estado + passo +
 * desenho) e a tela (`AtariGame.vue`) cuida de canvas, teclas, toque, celular,
 * recorde e pausa. Jogo novo = um módulo destes e uma página de 5 linhas.
 */
export interface ArcadeInput {
  /** -1 esquerda, 1 direita. */
  x: -1 | 0 | 1;
  /** -1 cima, 1 baixo (como o y do canvas). */
  y: -1 | 0 | 1;
  /** Botão vermelho seguro agora. */
  fire: boolean;
  /** Apertado desde o quadro anterior (tiro único, pulo). */
  firePressed: boolean;
}

/** 2 = o segundo jogador toma o lugar da máquina (só nos jogos `versus`). */
export type ArcadePlayers = 1 | 2;

export interface ArcadeState {
  /** Só os jogos `versus` guardam; ausente = 1. */
  players?: ArcadePlayers;
  score: number;
  over: boolean;
  /** Efeitos pedidos neste passo; a tela toca e esvazia. */
  sounds: GameSound[];
  /** Título e detalhe do fim (padrão: "Fim de jogo" e os pontos). */
  overTitle?: string;
  overDetail?: string;
  /** Com dois jogadores: o placar dos dois (ex.: "3 × 2"), no lugar dos pontos. */
  versusScore?: string;
}

export interface ArcadeGame<S extends ArcadeState = ArcadeState> {
  /** Também a chave do recorde. */
  id: string;
  title: string;
  /** Resolução do canvas (o CSS amplia sem suavizar, como a TV de tubo). */
  width: number;
  height: number;
  /** Cor de fundo do quadro enquanto o canvas não pintou. */
  background: string;
  scoreLabel?: string;
  hint: { keys: string; touch: string };
  /**
   * Jogo de confronto: com os dois celulares conectados (QR P1 e QR P2), o
   * Jogador 2 controla o lado da máquina. Partida única; sem recorde.
   */
  versus?: boolean;
  create(players: ArcadePlayers): S;
  /** `input2`: o Jogador 2 (parado quando `players` é 1). */
  step(state: S, dt: number, input: ArcadeInput, input2: ArcadeInput): void;
  draw(ctx: CanvasRenderingContext2D, state: S, now: number): void;
  /** Música de fundo do momento (opcional). A tela toca, troca e para na pausa e no fim. */
  music?(state: S): MusicTrack | null;
}

/** Ajuda o TypeScript a ligar o tipo do estado ao jogo sem repetir. */
export function defineArcadeGame<S extends ArcadeState>(game: ArcadeGame<S>): ArcadeGame<S> {
  return game;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function randomInt(min: number, max: number): number {
  return Math.floor(randomBetween(min, max + 1));
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Caixas pelo canto de cima à esquerda. */
export function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function wrap(value: number, size: number): number {
  return ((value % size) + size) % size;
}

const spriteCache = new Map<string, HTMLCanvasElement>();

/** Sprite pintado uma vez num canvas pequeno: depois é um `drawImage` por quadro. */
function spriteCanvas(rows: readonly string[], color: string, flip: boolean): HTMLCanvasElement {
  const key = `${color}|${flip ? 1 : 0}|${rows.join('/')}`;
  let canvas = spriteCache.get(key);
  if (canvas) return canvas;
  canvas = document.createElement('canvas');
  canvas.width = Math.max(1, ...rows.map((line) => line.length));
  canvas.height = Math.max(1, rows.length);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = color;
    rows.forEach((line, row) => {
      for (let col = 0; col < line.length; col += 1) {
        const char = flip ? line[line.length - 1 - col] : line[col];
        if (char === '#') ctx.fillRect(col, row, 1, 1);
      }
    });
  }
  spriteCache.set(key, canvas);
  return canvas;
}

/** Sprite em texto ('#' pinta, '.' não), com o canto de cima à esquerda em (x, y). */
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  rows: readonly string[],
  x: number,
  y: number,
  color: string,
  flip = false,
): void {
  ctx.drawImage(spriteCanvas(rows, color, flip), Math.round(x), Math.round(y));
}

/** Linha de pixels inteiros (Bresenham): nítida depois de ampliada, sem borrão de antialias. */
export function pixelLine(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  let x = Math.round(x0);
  let y = Math.round(y0);
  const tx = Math.round(x1);
  const ty = Math.round(y1);
  const dx = Math.abs(tx - x);
  const dy = -Math.abs(ty - y);
  const sx = x < tx ? 1 : -1;
  const sy = y < ty ? 1 : -1;
  let error = dx + dy;
  for (let guard = 0; guard < 512; guard += 1) {
    ctx.fillRect(x, y, 1, 1);
    if (x === tx && y === ty) return;
    const twice = 2 * error;
    if (twice >= dy) {
      error += dy;
      x += sx;
    }
    if (twice <= dx) {
      error += dx;
      y += sy;
    }
  }
}

/** Círculo cheio em pixels (explosões). */
export function pixelDisc(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number): void {
  const r = Math.max(0, Math.round(radius));
  const x0 = Math.round(cx);
  const y0 = Math.round(cy);
  for (let dy = -r; dy <= r; dy += 1) {
    const half = Math.round(Math.sqrt(r * r - dy * dy));
    ctx.fillRect(x0 - half, y0 + dy, half * 2 + 1, 1);
  }
}
