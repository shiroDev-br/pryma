/**
 * Desenho do Faixa Preta, no estilo 8 bits do Master System: paleta de 64 cores do
 * aparelho, contorno preto, céu em xadrez e placar em letra de pixel. Personagens e
 * cenários são próprios, sem nada dos jogos da época.
 *
 * Canvas fixo de 320×180 que o CSS amplia: o custo não muda com a resolução da TV.
 * Cenário, lutadores e placar são imagens prontas: por quadro, só cópias.
 */
import {
  ARENA_WIDTH,
  CHAPTERS,
  ITEM_HEIGHT,
  MAX_HP,
  VIEW_WIDTH,
  playerPose,
  type ChapterDef,
  type FaixaGame,
  type Fighter,
} from './faixaPreta';
import { ANCHOR_X, ANCHOR_Y, SPRITE_HEIGHT, SPRITE_WIDTH, poseFrames, spriteOf, type HeadStyle, type Look, type SpritePose } from './faixaPretaSprites';

export const CANVAS_WIDTH = VIEW_WIDTH;
export const CANVAS_HEIGHT = 180;
const HUD_HEIGHT = 24;
const GROUND = 152;
const ARENA_FEET = 172;
const ARENA_SCALE = VIEW_WIDTH / ARENA_WIDTH;
const SCENE_WIDTH = 320;
const OUTLINE = '#000000';

/* ── Paleta: 2 bits por canal, como o chip de vídeo do Master System ───── */

const snapped = new Map<string, string>();
const darker = new Map<string, string>();

function channel(value: number): string {
  return (Math.round(value / 85) * 85).toString(16).padStart(2, '0');
}

export function toPalette(color: string): string {
  let result = snapped.get(color);
  if (!result) {
    const r = Number.parseInt(color.slice(1, 3), 16);
    const g = Number.parseInt(color.slice(3, 5), 16);
    const b = Number.parseInt(color.slice(5, 7), 16);
    result = `#${channel(r)}${channel(g)}${channel(b)}`;
    snapped.set(color, result);
  }
  return result;
}

/** Um degrau abaixo na paleta: é o sombreado dos lutadores. */
function shadeOf(color: string): string {
  let result = darker.get(color);
  if (!result && color === '#555555') result = '#000055'; // cinza viraria preto e sumiria no contorno
  if (!result) {
    const step = (at: number): string =>
      Math.max(0, Number.parseInt(color.slice(at, at + 2), 16) - 85).toString(16).padStart(2, '0');
    result = `#${step(1)}${step(3)}${step(5)}`;
    darker.set(color, result);
  }
  return result;
}

/* ── Letra de pixel, 5×7: cada número é uma linha ──────────────────────── */

const FONT: Record<string, number[]> = {
  '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14], '2': [14, 17, 1, 2, 4, 8, 31],
  '3': [31, 2, 4, 2, 1, 17, 14], '4': [2, 6, 10, 18, 31, 2, 2], '5': [31, 16, 30, 1, 1, 17, 14],
  '6': [6, 8, 16, 30, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8], '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 2, 12],
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
};

function pixelText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string): void {
  ctx.fillStyle = color;
  let at = x;
  for (const letter of text) {
    const rows = FONT[letter];
    if (rows) {
      rows.forEach((row, line) => {
        for (let bit = 0; bit < 5; bit += 1) {
          if (row & (16 >> bit)) ctx.fillRect(at + bit, y + line, 1, 1);
        }
      });
    }
    at += 6;
  }
}

/* ── Cenários: fundo lento e frente, pintados uma vez e só copiados ────── */

interface ScenePalette {
  sky: string;
  skyLow: string;
  far: string;
  wall: string;
  trim: string;
  window: string;
  floor: string;
  floorLine: string;
}

/** Hora do dia conta a história: amanhece na vila, e a última noite é na torre. */
const PALETTES: Record<ChapterDef['scene'], ScenePalette> = {
  village: { sky: '#FFAA55', skyLow: '#FFFFAA', far: '#AA5555', wall: '#AA5500', trim: '#550000', window: '#FFFF55', floor: '#AA5555', floorLine: '#550000' },
  port: { sky: '#AA55AA', skyLow: '#FFAA55', far: '#555555', wall: '#555555', trim: '#000000', window: '#FFFF55', floor: '#555555', floorLine: '#000000' },
  temple: { sky: '#550055', skyLow: '#AA0055', far: '#550000', wall: '#AA0000', trim: '#FFAA00', window: '#000000', floor: '#AA5500', floorLine: '#550000' },
  bamboo: { sky: '#AAFF55', skyLow: '#FFFFAA', far: '#55AA00', wall: '#005500', trim: '#00AA00', window: '#000000', floor: '#555500', floorLine: '#000000' },
  forge: { sky: '#000000', skyLow: '#550000', far: '#550000', wall: '#555555', trim: '#000000', window: '#FFAA00', floor: '#555555', floorLine: '#000000' },
  tower: { sky: '#000055', skyLow: '#0000AA', far: '#000055', wall: '#5555AA', trim: '#000055', window: '#FFFF55', floor: '#555555', floorLine: '#000055' },
};

function newLayer(alpha: boolean): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const canvas = document.createElement('canvas');
  canvas.width = SCENE_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  return [canvas, canvas.getContext('2d', { alpha })];
}

function paintFar(chapter: ChapterDef): HTMLCanvasElement {
  const [canvas, ctx] = newLayer(false);
  if (!ctx) return canvas;
  const palette = PALETTES[chapter.scene];
  const rect = (x: number, y: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  rect(0, 0, SCENE_WIDTH, CANVAS_HEIGHT, palette.sky);
  rect(0, GROUND - 58, SCENE_WIDTH, 58, palette.skyLow);
  // Xadrez na transição: o degradê possível em 64 cores.
  ctx.fillStyle = palette.skyLow;
  for (let y = GROUND - 82; y < GROUND - 58; y += 2) {
    for (let x = (y / 2) % 2 ? 0 : 2; x < SCENE_WIDTH; x += 4) ctx.fillRect(x, y, 2, 2);
  }
  // Astro e estrelas.
  if (chapter.scene === 'tower' || chapter.scene === 'temple') {
    rect(240, 34, 22, 22, '#FFFFAA');
    rect(247, 30, 8, 30, '#FFFFAA');
    rect(236, 41, 30, 8, '#FFFFAA');
    rect(248, 36, 14, 14, palette.sky);
    ctx.fillStyle = '#FFFFFF';
    for (let star = 0; star < 26; star += 1) ctx.fillRect((star * 97) % SCENE_WIDTH, 28 + ((star * 53) % 54), 1, 1);
  } else if (chapter.scene === 'village' || chapter.scene === 'port') {
    rect(60, 56, 30, 30, '#FFFFFF');
    rect(66, 50, 18, 42, '#FFFFFF');
    rect(54, 62, 42, 18, '#FFFFFF');
  }
  for (let x = 0; x < SCENE_WIDTH; x += 8) {
    const ridge = 22 + Math.abs(((x * 3) % 96) - 48) / 2;
    rect(x, GROUND - ridge, 8, ridge, palette.far);
  }
  return canvas;
}

function paintNear(chapter: ChapterDef): HTMLCanvasElement {
  const [canvas, ctx] = newLayer(true);
  if (!ctx) return canvas;
  const palette = PALETTES[chapter.scene];
  const rect = (x: number, y: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const building = (x: number, width: number, height: number): void => {
    rect(x, GROUND - height, width, height, OUTLINE);
    rect(x + 1, GROUND - height + 1, width - 2, height - 1, palette.wall);
    rect(x + 1, GROUND - height + 1, width - 2, 3, palette.trim);
    rect(x + 1, GROUND - height + 4, 3, height - 4, palette.trim);
    for (let row = GROUND - height + 9; row < GROUND - 16; row += 14) {
      for (let column = x + 8; column < x + width - 11; column += 15) {
        rect(column, row, 9, 9, OUTLINE);
        rect(column + 1, row + 1, 7, 7, (column + row) % 3 ? palette.window : palette.trim);
      }
    }
  };

  for (let x = 0; x < SCENE_WIDTH; x += 80) {
    if (chapter.scene === 'village') {
      // Casas baixas de telhado largo, com lanterna na porta.
      const height = 36 + ((x * 11) % 22);
      rect(x + 12, GROUND - height, 56, height, OUTLINE);
      rect(x + 13, GROUND - height + 1, 54, height - 1, palette.wall);
      rect(x + 4, GROUND - height - 7, 72, 8, OUTLINE);
      rect(x + 5, GROUND - height - 6, 70, 6, palette.trim);
      rect(x + 22, GROUND - 22, 14, 22, OUTLINE);
      rect(x + 23, GROUND - 21, 12, 21, palette.trim);
      rect(x + 46, GROUND - 26, 13, 11, OUTLINE);
      rect(x + 47, GROUND - 25, 11, 9, palette.window);
      rect(x + 39, GROUND - 28, 4, 6, '#FF0000');
    } else if (chapter.scene === 'port') {
      // Mar, guindaste e caixas no cais.
      rect(x, GROUND - 14, 80, 14, '#0055AA');
      rect((x + 12) % SCENE_WIDTH, GROUND - 10, 16, 1, '#55AAFF');
      rect((x + 48) % SCENE_WIDTH, GROUND - 6, 20, 1, '#55AAFF');
      rect(x + 10, GROUND - 74, 6, 74, OUTLINE);
      rect(x + 11, GROUND - 74, 4, 74, palette.wall);
      rect(x + 10, GROUND - 74, 46, 5, OUTLINE);
      rect(x + 11, GROUND - 73, 44, 3, palette.wall);
      rect(x + 50, GROUND - 70, 1, 28, OUTLINE);
      rect(x + 46, GROUND - 42, 9, 5, OUTLINE);
      rect(x + 54, GROUND - 22, 22, 22, OUTLINE);
      rect(x + 55, GROUND - 21, 20, 21, '#AA5500');
      rect(x + 55, GROUND - 12, 20, 1, OUTLINE);
      rect(x + 58, GROUND - 36, 16, 14, OUTLINE);
      rect(x + 59, GROUND - 35, 14, 13, '#00AA55');
    } else if (chapter.scene === 'temple') {
      rect(x + 12, GROUND - 62, 56, 62, OUTLINE);
      rect(x + 13, GROUND - 61, 54, 61, palette.far);
      rect(x + 4, GROUND - 72, 72, 10, OUTLINE);
      rect(x + 5, GROUND - 71, 70, 8, palette.wall);
      rect(x + 5, GROUND - 65, 70, 2, palette.trim);
      for (const pillar of [16, 34, 56]) {
        rect(x + pillar, GROUND - 62, 8, 62, OUTLINE);
        rect(x + pillar + 1, GROUND - 62, 6, 62, palette.wall);
        rect(x + pillar + 1, GROUND - 62, 2, 62, palette.trim);
      }
      rect(x + 26, GROUND - 40, 5, 7, '#FFAA00');
      rect(x + 49, GROUND - 40, 5, 7, '#FFAA00');
    } else if (chapter.scene === 'bamboo') {
      for (let cane = 0; cane < 5; cane += 1) {
        const at = x + 6 + cane * 16;
        rect(at - 1, 0, 6, GROUND, OUTLINE);
        rect(at, 0, 4, GROUND, cane % 2 ? palette.trim : palette.wall);
        rect(at, 0, 1, GROUND, palette.far);
        for (let knot = 36 + cane * 5; knot < GROUND; knot += 26) {
          rect(at - 1, knot, 6, 2, OUTLINE);
          rect(at + 4, knot - 6, 9, 2, palette.trim);
        }
      }
    } else if (chapter.scene === 'forge') {
      rect(x + 4, GROUND - 90, 22, 90, OUTLINE);
      rect(x + 5, GROUND - 89, 20, 89, palette.wall);
      rect(x + 5, GROUND - 89, 20, 4, '#AA0000');
      rect(x + 34, GROUND - 44, 40, 44, OUTLINE);
      rect(x + 35, GROUND - 43, 38, 43, palette.wall);
      rect(x + 41, GROUND - 32, 26, 18, OUTLINE);
      rect(x + 42, GROUND - 31, 24, 16, '#FF5500');
      rect(x + 46, GROUND - 26, 16, 9, '#FFAA00');
      rect(x + 50, GROUND - 23, 8, 5, '#FFFF55');
    } else {
      building(x + 4, 70, 128);
    }
  }

  // Chão de tijolos, com as fiadas desencontradas.
  rect(0, GROUND, SCENE_WIDTH, CANVAS_HEIGHT - GROUND, palette.floor);
  rect(0, GROUND, SCENE_WIDTH, 2, OUTLINE);
  ctx.fillStyle = palette.floorLine;
  for (let y = GROUND + 8, row = 0; y < CANVAS_HEIGHT; y += 7, row += 1) {
    ctx.fillRect(0, y, SCENE_WIDTH, 1);
    for (let x = row % 2 ? 0 : 8; x < SCENE_WIDTH; x += 16) ctx.fillRect(x, y - 6, 1, 6);
  }
  return canvas;
}

const sceneLayers = new Map<ChapterDef, { far: HTMLCanvasElement; near: HTMLCanvasElement }>();

/** Só o capítulo atual fica guardado: são dois canvas grandes. */
function layersFor(chapter: ChapterDef): { far: HTMLCanvasElement; near: HTMLCanvasElement } {
  let layers = sceneLayers.get(chapter);
  if (!layers) {
    sceneLayers.clear();
    layers = { far: paintFar(chapter), near: paintNear(chapter) };
    sceneLayers.set(chapter, layers);
  }
  return layers;
}

function drawLayer(ctx: CanvasRenderingContext2D, image: HTMLCanvasElement, scroll: number, shakeX: number): void {
  const offset = -Math.round(scroll % SCENE_WIDTH) + shakeX;
  ctx.drawImage(image, offset, 0);
  if (offset !== 0) ctx.drawImage(image, offset < 0 ? offset + SCENE_WIDTH : offset - SCENE_WIDTH, 0);
}

/** Pouca coisa viva: fagulhas na fundição, folhas no bambuzal. No máximo 8 pontos. */
function drawAmbience(ctx: CanvasRenderingContext2D, scene: ChapterDef['scene'], time: number): void {
  if (scene !== 'forge' && scene !== 'bamboo') return;
  ctx.fillStyle = scene === 'forge' ? '#FFAA00' : '#55AA00';
  const direction = scene === 'forge' ? -1 : 1;
  for (let index = 0; index < 8; index += 1) {
    const span = GROUND - HUD_HEIGHT;
    const y = HUD_HEIGHT + ((time * (22 + index * 5) * direction + index * 31) % span + span) % span;
    const x = ((index * 47 + Math.sin(time + index) * 12) % CANVAS_WIDTH + CANVAS_WIDTH) % CANVAS_WIDTH;
    ctx.fillRect(Math.round(x), Math.round(y), 2, 2);
  }
}

/* ── Lutadores ─────────────────────────────────────────────────────────── */

function look(id: string, skin: string, cloth: string, belt: string, hair: string, head: HeadStyle, bulk = 0, feet = '#000000'): Look {
  const skinColor = toPalette(skin);
  const snappedCloth = toPalette(cloth);
  // Roupa preta sumiria no contorno: o mais escuro que um lutador veste é cinza.
  const clothColor = snappedCloth === '#000000' ? '#555555' : snappedCloth;
  return {
    id,
    skin: skinColor,
    skinShade: shadeOf(skinColor),
    cloth: clothColor,
    clothShade: shadeOf(clothColor),
    belt: toPalette(belt),
    hair: toPalette(hair),
    feet: toPalette(feet),
    head,
    bulk,
  };
}

const HERO = look('hero', '#FFAA55', '#00AAAA', '#000000', '#550000', 'knot', 0, '#FFAA55');
const HERO_STAR = look('star', '#FFAA55', '#FFFF55', '#000000', '#550000', 'knot', 0, '#FFAA55');
const BOSS_HEADS: Record<string, HeadStyle> = { duelist: 'short', brawler: 'crest', charger: 'bald', masked: 'mask', shifter: 'long', final: 'crest' };
const looks = new Map<object, Look>();
const flashes = new Map<Look, Look>();

function foeLook(foe: Fighter): Look {
  const key = foe.boss ?? foe.sub ?? foe;
  let result = looks.get(key);
  if (!result) {
    const boss = foe.boss;
    result = boss
      ? look(`b-${boss.name}`, boss.skin, boss.color, '#FFFF55', '#000000', BOSS_HEADS[boss.ai] ?? 'short', boss.big ? 5 : 1)
      : look(`s-${foe.sub?.name}-${foe.sub?.color}`, '#AA5555', foe.sub?.color ?? '#555555', '#000000', '#000000', foe.sub?.weapon === 'fists' ? 'short' : 'bald');
    looks.set(key, result);
  }
  if (foe.flash <= 0) return result;
  let flash = flashes.get(result);
  if (!flash) {
    flash = { ...result, id: `${result.id}-f`, skin: '#FFFFFF', skinShade: '#FFFFFF', cloth: '#FFFFFF', clothShade: '#AAAAAA', belt: '#FFFFFF', hair: '#FFFFFF', feet: '#FFFFFF' };
    flashes.set(result, flash);
  }
  return flash;
}

let scale = 1;
let shakeX = 0;

function blit(ctx: CanvasRenderingContext2D, style: Look, pose: SpritePose, frame: number, x: number, feet: number, facing: number): void {
  const sprite = spriteOf(style, pose, frame, facing);
  const anchor = facing > 0 ? ANCHOR_X : SPRITE_WIDTH - 1 - ANCHOR_X;
  ctx.drawImage(
    sprite,
    x - anchor * scale + shakeX,
    feet - ANCHOR_Y * scale,
    SPRITE_WIDTH * scale,
    SPRITE_HEIGHT * scale,
  );
}

function walkFrame(time: number, pose: SpritePose): number {
  return Math.floor(time * 9) % poseFrames(pose);
}

function foePose(foe: Fighter): SpritePose {
  if (foe.state === 'windup') return foe.sub?.weapon === 'flame' ? 'aim' : 'windup';
  if (foe.state === 'strike') return foe.sub?.weapon === 'flame' ? 'aim' : 'punch';
  if (foe.state === 'hop') return 'air';
  if (foe.boss?.ai === 'masked' && foe.state === 'approach') return 'crouch';
  return foe.state === 'approach' || foe.state === 'charge' ? 'walk' : 'stand';
}

function drawFoe(ctx: CanvasRenderingContext2D, foe: Fighter, camera: number, feet: number, time: number): void {
  const x = Math.round((foe.x - camera) * scale);
  const y = feet - Math.round(foe.y * scale);
  const pose = foePose(foe);
  const frame = pose === 'punch' ? 1 : walkFrame(foe.state === 'charge' ? time * 2 : time, pose);
  blit(ctx, foeLook(foe), pose, frame, x, y, foe.facing);

  // Aviso do golpe: é o tempo de reagir na TV.
  if (foe.state === 'windup') {
    ctx.fillStyle = '#FFFF55';
    ctx.fillRect(x - 1 + shakeX, y - Math.round(48 * scale), 3, 5);
    ctx.fillRect(x - 1 + shakeX, y - Math.round(48 * scale) + 7, 3, 2);
  }

  const def = foe.sub;
  if (def && foe.state === 'strike') {
    const dir = foe.facing;
    if (def.weapon === 'chain') {
      for (let step = 10; step < def.reach; step += 5) {
        ctx.fillStyle = OUTLINE;
        ctx.fillRect(x + dir * step - 2, y - 26, 5, 4);
        ctx.fillStyle = '#AAAAAA';
        ctx.fillRect(x + dir * step - 1, y - 25, 3, 2);
      }
    } else if (def.weapon === 'blade') {
      const left = dir > 0 ? x + 12 : x - def.reach;
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(left - 1, y - 27, def.reach - 10, 4);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(left, y - 26, def.reach - 12, 2);
    } else if (def.weapon === 'flame') {
      for (let step = 12; step < def.reach; step += 7) {
        ctx.fillStyle = (Math.floor(time * 20) + step) % 2 ? '#FFAA00' : '#FF5500';
        const height = 6 + (step % 4);
        ctx.fillRect(x + dir * step - 3, y - 13 + (Math.floor(time * 30 + step) % 4), 7, height);
      }
    }
  }

  // Serpente: o ponto fraco é o que brilha.
  if (foe.boss?.ai === 'shifter' && Math.floor(time * 6) % 2 === 0) {
    const size = Math.round(5 * scale);
    ctx.fillStyle = OUTLINE;
    const markY = y - Math.round((foe.weakBand === 'high' ? 26 : 8) * scale);
    ctx.fillRect(x - size / 2 - 1 + shakeX, markY - 1, size + 2, size + 2);
    ctx.fillStyle = '#FFFF55';
    ctx.fillRect(x - size / 2 + shakeX, markY, size, size);
  }
}

const smallLooks = new Map<ChapterDef, Look>();

function smallLook(chapter: ChapterDef): Look {
  let result = smallLooks.get(chapter);
  if (!result) {
    result = look(`m-${chapter.scene}`, '#AA5555', chapter.skin, '#000000', '#000000', 'short');
    smallLooks.set(chapter, result);
  }
  return result;
}

/* ── Placar: só é repintado quando algum número muda ───────────────────── */

const hudCanvas: { element: HTMLCanvasElement | null; key: string } = { element: null, key: '' };

function blocks(ctx: CanvasRenderingContext2D, x: number, y: number, count: number, filled: number, color: string): void {
  for (let index = 0; index < count; index += 1) {
    ctx.fillStyle = index < filled ? color : '#555555';
    ctx.fillRect(x + index * 5, y, 4, 7);
  }
}

function plain(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
}

function hudImage(game: FaixaGame): HTMLCanvasElement {
  if (!hudCanvas.element) {
    hudCanvas.element = document.createElement('canvas');
    hudCanvas.element.width = CANVAS_WIDTH;
    hudCanvas.element.height = HUD_HEIGHT;
  }
  const foe = game.foe;
  const time = Math.ceil(game.time);
  const hp = Math.max(0, game.player.hp);
  const foeHp = foe ? Math.max(0, foe.hp) : 0;
  const key = `${game.chapter}|${hp}|${time}|${game.lives}|${game.score}|${foe?.boss?.name ?? foe?.sub?.name ?? ''}|${foeHp}`;
  if (key === hudCanvas.key) return hudCanvas.element;
  hudCanvas.key = key;

  const ctx = hudCanvas.element.getContext('2d');
  if (!ctx) return hudCanvas.element;
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(0, 0, CANVAS_WIDTH, HUD_HEIGHT);
  pixelText(ctx, 'ENERGIA', 4, 3, '#FFFFFF');
  blocks(ctx, 48, 3, MAX_HP, hp, hp <= 4 ? '#FF0000' : '#55FF55');
  pixelText(ctx, 'TEMPO', 138, 3, '#FFFF55');
  pixelText(ctx, String(time).padStart(2, '0'), 172, 3, '#FFFFFF');
  pixelText(ctx, String(game.score).padStart(6, '0'), 196, 3, '#FFFFFF');
  pixelText(ctx, `CAP${game.chapter + 1}`, 244, 3, '#55FFFF');
  pixelText(ctx, `X${game.lives}`, 298, 3, '#FFFFFF');
  if (foe) {
    pixelText(ctx, plain(foe.boss?.name ?? foe.sub?.name ?? ''), 4, 14, '#FFAA00');
    const width = Math.min(30, foe.maxHp);
    blocks(ctx, 96, 14, width, Math.ceil((foeHp / foe.maxHp) * width), '#FFAA00');
  }
  return hudCanvas.element;
}

/* ── Quadro ────────────────────────────────────────────────────────────── */

const ITEM_COLOR = { hp: '#55FF55', time: '#55FFFF', star: '#FFFF55' };
const PARALLAX = 0.35;

function playerFrame(game: FaixaGame, pose: SpritePose): number {
  const { player } = game;
  if (pose === 'walk') return Math.floor(player.walkTime * 9) % poseFrames('walk');
  // Soco: braço recolhido e depois esticado.
  if (pose === 'punch') return player.attackTime < 0.05 ? 0 : 1;
  return 0;
}

/** Só o mundo e o placar: dicas com acento seguem em HTML por cima. */
export function drawFaixaPreta(ctx: CanvasRenderingContext2D, game: FaixaGame, time: number): void {
  const chapter = CHAPTERS[game.chapter];
  if (!chapter) return;

  // Cartão do capítulo: tela preta, como nos cartuchos da época.
  if (game.phase === 'intro') {
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    return;
  }

  const arena = game.phase === 'clear' || !!game.foe?.boss;
  shakeX = game.shake > 0 ? (Math.floor(time * 60) % 2 ? 2 : -2) : 0;
  const { far, near } = layersFor(chapter);
  const scroll = arena ? 0 : game.camera;
  drawLayer(ctx, far, scroll * PARALLAX, shakeX);
  drawLayer(ctx, near, scroll, shakeX);
  drawAmbience(ctx, chapter.scene, time);

  scale = arena ? ARENA_SCALE : 1;
  const feet = arena ? ARENA_FEET : GROUND;
  const camera = game.camera;

  const small = smallLook(chapter);
  for (const enemy of game.smalls) {
    const x = Math.round((enemy.x - camera) * scale);
    const y = feet - Math.round(enemy.y * scale);
    const pose: SpritePose = enemy.kind === 'crawler' ? 'crawl' : enemy.y > 0 ? 'air' : 'walk';
    blit(ctx, small, pose, walkFrame(time + enemy.x * 0.01, pose), x, y, enemy.facing);
  }

  for (const shot of game.shots) {
    const x = Math.round((shot.x - camera) * scale) + shakeX;
    const y = feet - Math.round(shot.y * scale);
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(x - 3, y - 3, 7, 5);
    ctx.fillStyle = '#FFFF55';
    ctx.fillRect(x - 2, y - 2, 5, 3);
  }

  for (const item of game.items) {
    const x = Math.round((item.x - camera) * scale) + shakeX;
    const y = feet - ITEM_HEIGHT;
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(x - 5, y - 5, 10, 10);
    ctx.fillStyle = ITEM_COLOR[item.kind];
    ctx.fillRect(x - 4, y - 4, 8, 8);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x - 3, y - 3, 2, 2);
  }

  if (game.foe) drawFoe(ctx, game.foe, camera, feet, time);

  const { player } = game;
  const blink = player.invulnerable > 0 && player.star <= 0 && Math.floor(time * 14) % 2 === 0;
  if (!blink) {
    const style = player.star > 0 && Math.floor(time * 10) % 2 === 0 ? HERO_STAR : HERO;
    const pose = playerPose(game);
    const spritePose: SpritePose = pose;
    blit(
      ctx,
      style,
      spritePose,
      playerFrame(game, spritePose),
      Math.round((player.x - camera) * scale),
      feet - Math.round(player.y * scale),
      player.facing,
    );
  }

  for (const particle of game.particles) {
    if (particle.life <= 0) continue;
    ctx.fillStyle = particle.color;
    ctx.fillRect(Math.round((particle.x - camera) * scale) + shakeX, feet - Math.round(particle.y * scale), 3, 3);
  }

  ctx.drawImage(hudImage(game), 0, 0);
}
