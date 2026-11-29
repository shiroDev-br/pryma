/**
 * Lutadores do Faixa Preta, desenhos próprios. Cada pose é um esqueleto de juntas
 * rasterizado em pixels, com sombreado e contorno automáticos. Só acontece na primeira
 * vez que a pose aparece: depois é um `drawImage` de uma imagem pronta por quadro.
 */
export const SPRITE_WIDTH = 56;
export const SPRITE_HEIGHT = 58;
/** Onde ficam os pés dentro da imagem. */
export const ANCHOR_X = 20;
export const ANCHOR_Y = 56;
const MAX_CACHED = 220;

export type HeadStyle = 'knot' | 'short' | 'bald' | 'long' | 'mask' | 'crest';
export type SpritePose =
  | 'stand' | 'walk' | 'crouch' | 'air' | 'punch' | 'kick' | 'sweep' | 'hurt' | 'windup' | 'aim' | 'crawl';

export interface Look {
  id: string;
  skin: string;
  skinShade: string;
  cloth: string;
  clothShade: string;
  belt: string;
  hair: string;
  feet: string;
  head: HeadStyle;
  /** Meia-largura extra do tronco: lutador grande. */
  bulk: number;
}

type Point = readonly [number, number];

interface Skeleton {
  hip: Point;
  chest: Point;
  head: Point;
  frontElbow: Point;
  frontHand: Point;
  backElbow: Point;
  backHand: Point;
  frontKnee: Point;
  frontFoot: Point;
  backKnee: Point;
  backFoot: Point;
}

/** x para a frente, y para cima, a partir dos pés. */
function bone(
  hip: Point, chest: Point, head: Point,
  frontElbow: Point, frontHand: Point, backElbow: Point, backHand: Point,
  frontKnee: Point, frontFoot: Point, backKnee: Point, backFoot: Point,
): Skeleton {
  return { hip, chest, head, frontElbow, frontHand, backElbow, backHand, frontKnee, frontFoot, backKnee, backFoot };
}

const POSES: Record<SpritePose, Skeleton[]> = {
  stand: [
    bone([0, 15], [0, 27], [1, 31], [5, 22], [9, 26], [-4, 22], [1, 25], [4, 8], [5, 0], [-3, 8], [-5, 0]),
    bone([0, 14], [0, 26], [1, 30], [5, 21], [9, 25], [-4, 21], [1, 24], [4, 7], [5, 0], [-3, 7], [-5, 0]),
  ],
  walk: [
    bone([0, 15], [1, 27], [2, 31], [5, 22], [9, 25], [-4, 22], [1, 24], [5, 8], [8, 0], [-4, 8], [-8, 1]),
    bone([0, 16], [1, 28], [2, 32], [5, 23], [9, 26], [-4, 23], [1, 25], [3, 9], [2, 1], [-1, 8], [-1, 0]),
    bone([0, 15], [1, 27], [2, 31], [5, 22], [9, 25], [-4, 22], [1, 24], [-4, 8], [-8, 1], [5, 8], [8, 0]),
    bone([0, 16], [1, 28], [2, 32], [5, 23], [9, 26], [-4, 23], [1, 25], [-1, 8], [-1, 0], [3, 9], [2, 1]),
  ],
  crouch: [bone([0, 9], [2, 19], [3, 23], [7, 15], [11, 19], [-2, 14], [3, 17], [7, 7], [6, 0], [-5, 6], [-7, 0])],
  air: [bone([0, 16], [0, 28], [1, 32], [5, 30], [9, 34], [-5, 26], [-8, 30], [7, 13], [3, 6], [-3, 11], [-8, 8])],
  punch: [
    bone([0, 15], [-1, 27], [0, 31], [-5, 23], [-1, 25], [4, 24], [8, 26], [5, 8], [7, 0], [-4, 8], [-7, 0]),
    bone([1, 15], [3, 27], [4, 31], [10, 26], [19, 26], [-3, 22], [0, 25], [6, 8], [9, 0], [-4, 8], [-8, 0]),
  ],
  kick: [bone([0, 18], [-3, 29], [-3, 33], [1, 26], [5, 29], [-8, 25], [-11, 29], [11, 17], [23, 17], [-2, 11], [-7, 10])],
  sweep: [bone([-2, 8], [-6, 17], [-7, 21], [-2, 12], [2, 14], [-11, 9], [-13, 1], [10, 5], [25, 2], [-8, 6], [-5, 0])],
  hurt: [bone([-1, 14], [-5, 25], [-7, 29], [-1, 28], [3, 32], [-11, 28], [-15, 32], [3, 7], [5, 0], [-6, 7], [-8, 0])],
  windup: [bone([0, 15], [-2, 27], [-2, 31], [3, 23], [7, 26], [-8, 24], [-13, 28], [6, 8], [8, 0], [-5, 8], [-8, 0])],
  aim: [bone([0, 15], [1, 27], [2, 31], [8, 23], [15, 23], [3, 21], [10, 22], [5, 8], [8, 0], [-5, 8], [-8, 0])],
  crawl: [
    bone([-8, 8], [3, 10], [9, 10], [9, 6], [13, 1], [4, 5], [6, 1], [-5, 4], [-3, 0], [-11, 4], [-15, 1]),
    bone([-8, 7], [3, 9], [9, 9], [8, 5], [8, 1], [5, 5], [11, 1], [-7, 4], [-10, 0], [-9, 4], [-6, 1]),
  ],
};

export function poseFrames(pose: SpritePose): number {
  return POSES[pose].length;
}

/* ── Rasterização ──────────────────────────────────────────────────────── */

const EMPTY = 0;
const SKIN = 1;
const SKIN_SHADE = 2;
const CLOTH = 3;
const CLOTH_SHADE = 4;
const BELT = 5;
const HAIR = 6;
const DARK = 7;
const FEET = 8;
const WHITE = 9;
const RED = 10;

/** Cabeças, 8×8, olhando para a direita. Letras: H cabelo, S pele, E olho, W branco, R vermelho. */
const HEADS: Record<HeadStyle, string[]> = {
  knot: ['.HHHHHH.', 'HHHHHHHH', 'HHSSSSHH', 'HSSSSESS', 'HSSSSSSS', 'HSSSSSSS', '.SSSSSS.', '..SSSS..'],
  short: ['.HHHHHH.', 'HHHHHHHH', 'HHHHSSSS', 'HHSSSESS', 'HSSSSSSS', 'HSSSSSSS', '.SSSSSS.', '..SSSS..'],
  bald: ['..SSSS..', '.SSSSSS.', 'SSSSSSSS', 'SSSSSESS', 'SSSSSSSS', 'SSSSSSSS', '.HHHHHH.', '..HHHH..'],
  long: ['.HHHHHH.', 'HHHHHHHH', 'HHHSSSSS', 'HHSSSESS', 'HHSSSSSS', 'HHSSSSSS', 'HHSSSSS.', 'HH.SSS..'],
  mask: ['.WWWWWW.', 'WWRRRRWW', 'WWWWWWWW', 'WEEWWEEW', 'WWWWWWWW', 'WRWRWRWW', '.WWWWWW.', '..RRRR..'],
  crest: ['...HH...', '..HHHH..', '.HHHHHH.', 'SSSSSESS', 'SSSSSSSS', 'SRSSSSSS', '.SSSSSS.', '..SSSS..'],
};

const HEAD_CODE: Record<string, number> = { H: HAIR, S: SKIN, E: DARK, W: WHITE, R: RED };

class Raster {
  readonly cells = new Uint8Array(SPRITE_WIDTH * SPRITE_HEIGHT);

  set(x: number, y: number, code: number): void {
    const cx = Math.round(ANCHOR_X + x);
    const cy = Math.round(ANCHOR_Y - y);
    if (cx >= 0 && cy >= 0 && cx < SPRITE_WIDTH && cy < SPRITE_HEIGHT) this.cells[cy * SPRITE_WIDTH + cx] = code;
  }

  /** Membro: um traço escuro e, por cima, o claro um pixel à frente. É o volume. */
  limb(from: Point, to: Point, thickness: number, color: number, shade: number): void {
    this.stroke(from, to, thickness, shade, 0);
    if (thickness > 1) this.stroke(from, to, thickness - 1, color, 1);
  }

  stroke(from: Point, to: Point, thickness: number, code: number, shift: number): void {
    const steps = Math.max(1, Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]));
    for (let step = 0; step <= steps; step += 1) {
      const x = from[0] + ((to[0] - from[0]) * step) / steps + shift;
      const y = from[1] + ((to[1] - from[1]) * step) / steps;
      for (let dx = 0; dx < thickness; dx += 1) {
        for (let dy = 0; dy < thickness; dy += 1) this.set(x + dx - (thickness >> 1), y - dy + (thickness >> 1), code);
      }
    }
  }

  torso(skeleton: Skeleton, bulk: number): void {
    const { hip, chest } = skeleton;
    const height = Math.max(1, chest[1] - hip[1]);
    for (let row = 0; row <= height; row += 1) {
      const t = row / height;
      const center = hip[0] + (chest[0] - hip[0]) * t;
      const half = 4 + bulk + Math.round(t * 2);
      for (let dx = -half; dx <= half; dx += 1) {
        const back = dx < -half + Math.ceil(half * 0.65);
        this.set(center + dx, hip[1] + row, back ? CLOTH_SHADE : CLOTH);
      }
      // Gola em V do quimono.
      if (t > 0.6) {
        const open = Math.round((t - 0.6) * 8);
        for (let dx = 1; dx <= open; dx += 1) this.set(center + dx, hip[1] + row, SKIN);
      }
    }
    for (let dx = -4 - bulk; dx <= 4 + bulk; dx += 1) {
      this.set(hip[0] + dx, hip[1] + 1, BELT);
      this.set(hip[0] + dx, hip[1], BELT);
    }
    // Ponta da faixa.
    this.stroke([hip[0] + 3, hip[1]], [hip[0] + 5, hip[1] - 4], 1, BELT, 0);
  }

  head(skeleton: Skeleton, style: HeadStyle): void {
    const [x, y] = skeleton.head;
    HEADS[style].forEach((row, line) => {
      for (let column = 0; column < row.length; column += 1) {
        const code = HEAD_CODE[row[column] ?? '.'];
        if (code) this.set(x - 4 + column, y + 7 - line, code);
      }
    });
    if (style === 'knot') {
      this.stroke([x - 3, y + 8], [x - 5, y + 10], 2, HAIR, 0);
    } else if (style === 'long') {
      this.stroke([x - 4, y + 2], [x - 6, y - 7], 2, HAIR, 0);
    }
  }

  fist(at: Point): void {
    this.stroke(at, at, 3, SKIN, 0);
  }

  foot(at: Point): void {
    this.stroke([at[0] - 1, at[1]], [at[0] + 3, at[1]], 2, FEET, 0);
  }

  /** Todo vazio encostado em algo vira contorno preto. */
  outline(): void {
    const { cells } = this;
    const marks: number[] = [];
    for (let y = 0; y < SPRITE_HEIGHT; y += 1) {
      for (let x = 0; x < SPRITE_WIDTH; x += 1) {
        if (cells[y * SPRITE_WIDTH + x] !== EMPTY) continue;
        const touches =
          (x > 0 && cells[y * SPRITE_WIDTH + x - 1]) ||
          (x < SPRITE_WIDTH - 1 && cells[y * SPRITE_WIDTH + x + 1]) ||
          (y > 0 && cells[(y - 1) * SPRITE_WIDTH + x]) ||
          (y < SPRITE_HEIGHT - 1 && cells[(y + 1) * SPRITE_WIDTH + x]);
        if (touches) marks.push(y * SPRITE_WIDTH + x);
      }
    }
    for (const index of marks) cells[index] = DARK;
  }
}

function rasterize(look: Look, pose: SpritePose, frame: number): Raster {
  const skeletons = POSES[pose];
  const skeleton = skeletons[frame % skeletons.length] as Skeleton;
  const raster = new Raster();
  const leg = 4 + (look.bulk > 2 ? 1 : 0);
  const arm = 3 + (look.bulk > 2 ? 1 : 0);

  raster.limb(skeleton.chest, skeleton.backElbow, arm, SKIN_SHADE, SKIN_SHADE);
  raster.limb(skeleton.backElbow, skeleton.backHand, arm, SKIN_SHADE, SKIN_SHADE);
  raster.limb(skeleton.hip, skeleton.backKnee, leg, CLOTH_SHADE, CLOTH_SHADE);
  raster.limb(skeleton.backKnee, skeleton.backFoot, leg - 1, CLOTH_SHADE, CLOTH_SHADE);
  raster.foot(skeleton.backFoot);

  raster.limb(skeleton.hip, skeleton.frontKnee, leg, CLOTH, CLOTH_SHADE);
  raster.limb(skeleton.frontKnee, skeleton.frontFoot, leg - 1, CLOTH, CLOTH_SHADE);
  raster.foot(skeleton.frontFoot);

  raster.torso(skeleton, look.bulk);
  raster.head(skeleton, look.head);

  raster.limb(skeleton.chest, skeleton.frontElbow, arm, CLOTH, CLOTH_SHADE); // manga
  raster.limb(skeleton.frontElbow, skeleton.frontHand, arm, SKIN, SKIN_SHADE);
  raster.fist(skeleton.frontHand);

  raster.outline();
  return raster;
}

function rgb(color: string): [number, number, number] {
  return [
    Number.parseInt(color.slice(1, 3), 16),
    Number.parseInt(color.slice(3, 5), 16),
    Number.parseInt(color.slice(5, 7), 16),
  ];
}

const cache = new Map<string, HTMLCanvasElement>();

/** Imagem pronta da pose. Cresce só com o que aparece, e tem teto. */
export function spriteOf(look: Look, pose: SpritePose, frame: number, facing: number): HTMLCanvasElement {
  const key = `${look.id}|${pose}|${frame}|${facing}`;
  let sprite = cache.get(key);
  if (sprite) return sprite;

  const { cells } = rasterize(look, pose, frame);
  const colors: ([number, number, number] | null)[] = [
    null,
    rgb(look.skin),
    rgb(look.skinShade),
    rgb(look.cloth),
    rgb(look.clothShade),
    rgb(look.belt),
    rgb(look.hair),
    [0, 0, 0],
    rgb(look.feet),
    [255, 255, 255],
    [170, 0, 0],
  ];
  sprite = document.createElement('canvas');
  sprite.width = SPRITE_WIDTH;
  sprite.height = SPRITE_HEIGHT;
  const ctx = sprite.getContext('2d');
  if (ctx) {
    const image = ctx.createImageData(SPRITE_WIDTH, SPRITE_HEIGHT);
    for (let y = 0; y < SPRITE_HEIGHT; y += 1) {
      for (let x = 0; x < SPRITE_WIDTH; x += 1) {
        const color = colors[cells[y * SPRITE_WIDTH + (facing > 0 ? x : SPRITE_WIDTH - 1 - x)] ?? 0];
        if (!color) continue;
        const at = (y * SPRITE_WIDTH + x) * 4;
        image.data[at] = color[0];
        image.data[at + 1] = color[1];
        image.data[at + 2] = color[2];
        image.data[at + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  if (cache.size >= MAX_CACHED) cache.clear();
  cache.set(key, sprite);
  return sprite;
}
