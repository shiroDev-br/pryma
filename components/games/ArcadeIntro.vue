<template>
  <!--
    Abertura da seção, à moda do GTA 1: cidade vista de cima, um carro em fuga com
    a polícia atrás, letreiros entrando na tela e a batida no fliperama. Tudo
    desenhado agora num canvas pequeno (o CSS amplia sem suavizar): nada para baixar.
    Qualquer tecla ou toque pula.
  -->
  <div
    class="arcade-intro"
    :class="{ 'arcade-intro--leaving': leaving }"
    role="dialog"
    aria-label="Abertura dos jogos"
    @pointerdown="finish"
  >
    <canvas ref="canvasEl" class="arcade-intro__canvas" :width="view.width" :height="view.height" />

    <p v-if="stage === 'presents'" class="arcade-intro__presents">
      <span class="gta-type gta-type--small">Pryma</span>
      <span class="gta-type gta-type--tiny">apresenta</span>
    </p>

    <p v-if="card" :key="card" class="arcade-intro__card gta-type">{{ card }}</p>

    <div v-if="stage === 'title'" class="arcade-intro__title">
      <span class="gta-type gta-type--small">Pryma</span>
      <span class="gta-type gta-type--huge">Arcade</span>
      <span class="arcade-intro__tagline arcade-pixel">Os clássicos do Atari · e mais</span>
      <span class="arcade-intro__press arcade-pixel">{{ touch ? 'Toque para entrar' : 'Aperte OK' }}</span>
    </div>

    <span v-if="stage !== 'title'" class="arcade-intro__skip arcade-pixel">{{ touch ? 'Toque para pular' : 'OK pula' }}</span>
  </div>
</template>

<script setup lang="ts">
import { drawSprite } from '~/utils/games/arcade/types';
import { drawText } from '~/utils/games/arcade/pixelFont';
import { playLoop, playSound, setEngine, stopLoop } from '~/utils/games/sound';

const emit = defineEmits<{ done: [] }>();

/* ── Roteiro (segundos) ── */
const CRASH_AT = 9.6;
const TITLE_AT = 10.3;
const END_AT = 15;
const CARDS: { from: number; to: number; text: string }[] = [
  { from: 2.6, to: 4.5, text: 'Uma cidade inteira' },
  { from: 4.8, to: 6.7, text: '19 cartuchos' },
  { from: 7, to: 9.2, text: 'Procurado: seu recorde' },
];
const PAGER: { at: number; text: string }[] = [
  { at: 1.2, text: 'CHEFE: VEM PRO FLIPERAMA' },
  { at: 5.2, text: 'MISSAO: ZERAR TUDO' },
];

/* ── Cidade: quadras de 96 px com ruas de 24 px ── */
const PERIOD = 120;
const BLOCK = 96;
const ARCADE = { x: 600, y: 120, w: 216, h: 120 };
const PATH = [
  { x: 108, y: 1150 },
  { x: 108, y: 468 },
  { x: 708, y: 468 },
  { x: 708, y: 247 },
];
const ROOFS = ['#8a6a5a', '#6a7a8a', '#9a8a6a', '#5f705f', '#8a5a5a', '#7a7a9a', '#a08060', '#6a5a7a'];
const CAR_COLORS = ['#d84a3a', '#3a6fd8', '#e8e8e8', '#4aa64a', '#202020', '#e8792b'];

const HERO = [
  '..###..',
  '.#####.',
  '#.....#',
  '#######',
  '#######',
  '#######',
  '#######',
  '#.....#',
  '#######',
  '.#####.',
];
const HERO_GLASS = ['.......', '.......', '.#####.', '.......', '.......', '.......', '.......', '.#####.', '.......', '.......'];
const POLICE = HERO;
const POLICE_ROOF = ['.......', '.......', '.......', '.......', '..###..', '..###..', '.......', '.......', '.......', '.......'];
const COP_HEAD = ['.###.', '#####', '.###.', '.###.', '..#..'];
const COP_CAP = ['.###.', '#####', '.....', '.....', '.....'];

const canvasEl = ref<HTMLCanvasElement | null>(null);
const view = reactive({ width: 320, height: 180 });
const stage = ref<'presents' | 'chase' | 'title'>('presents');
const card = ref<string | null>(null);
const leaving = ref(false);
const touch = ref(false);

/* ── Caminho do carro: distância → posição ── */

const segments = PATH.slice(1).map((point, i) => {
  const from = PATH[i]!;
  return { from, to: point, length: Math.hypot(point.x - from.x, point.y - from.y) };
});
const PATH_LENGTH = segments.reduce((sum, segment) => sum + segment.length, 0);

function rawPoint(distance: number): { x: number; y: number } {
  if (distance <= 0) {
    const first = segments[0]!;
    const k = distance / first.length;
    return { x: first.from.x + (first.to.x - first.from.x) * k, y: first.from.y + (first.to.y - first.from.y) * k };
  }
  let left = distance;
  for (const segment of segments) {
    if (left <= segment.length) {
      const k = left / segment.length;
      return { x: segment.from.x + (segment.to.x - segment.from.x) * k, y: segment.from.y + (segment.to.y - segment.from.y) * k };
    }
    left -= segment.length;
  }
  return { ...PATH[PATH.length - 1]! };
}

/** Média de três pontos: as esquinas viram curva. */
function pointAt(distance: number): { x: number; y: number; heading: number } {
  const a = rawPoint(distance - 7);
  const b = rawPoint(distance);
  const c = rawPoint(Math.min(PATH_LENGTH, distance + 7));
  const ahead = rawPoint(Math.min(PATH_LENGTH + 1, distance + 4));
  const behind = rawPoint(distance - 4);
  return {
    x: (a.x + b.x + c.x) / 3,
    y: (a.y + b.y + c.y) / 3,
    heading: Math.atan2(ahead.y - behind.y, ahead.x - behind.x),
  };
}

/** Velocidade sobe com o tempo; a tabela vira distância e fecha no ponto da batida. */
const FPS_TABLE = 60;
const distanceTable: number[] = [];
{
  let sum = 0;
  for (let i = 0; i <= Math.ceil(CRASH_AT * FPS_TABLE); i += 1) {
    const t = i / FPS_TABLE;
    distanceTable.push(sum);
    const speed = t < 2 ? 55 + t * 25 : Math.min(230, 105 + (t - 2) * 45);
    sum += speed / FPS_TABLE;
  }
  const scale = PATH_LENGTH / sum;
  for (let i = 0; i < distanceTable.length; i += 1) distanceTable[i]! *= scale;
}

function heroDistance(t: number): number {
  const index = Math.min(distanceTable.length - 1, Math.max(0, Math.floor(t * FPS_TABLE)));
  return distanceTable[index]!;
}

function heroSpeed(t: number): number {
  if (t >= CRASH_AT) return 0;
  return (heroDistance(t + 0.1) - heroDistance(t)) * 10;
}

/* ── Sorteio fixo por quadra ── */

function hash(a: number, b: number): number {
  let x = Math.imul(a, 374761393) + Math.imul(b, 668265263);
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return (x ^ (x >>> 16)) >>> 0;
}

interface Building {
  x: number;
  y: number;
  w: number;
  h: number;
  height: number;
  roof: string;
  seed: number;
}

function blockBuildings(bx: number, by: number): Building[] {
  const seed = hash(bx, by);
  const left = bx * PERIOD + 4;
  const top = by * PERIOD + 4;
  const size = BLOCK - 8;
  const roof = (n: number): string => ROOFS[(seed >>> n) % ROOFS.length]!;
  const height = (n: number): number => 18 + ((seed >>> n) % 36);
  switch (seed % 4) {
    case 0:
      return [{ x: left + 4, y: top + 4, w: size - 8, h: size - 8, height: height(3), roof: roof(5), seed }];
    case 1:
      return [
        { x: left, y: top, w: size / 2 - 2, h: size, height: height(3), roof: roof(5), seed },
        { x: left + size / 2 + 2, y: top, w: size / 2 - 2, h: size, height: height(7), roof: roof(9), seed: seed >>> 2 },
      ];
    default:
      return [
        { x: left, y: top, w: size / 2 - 2, h: size / 2 - 2, height: height(3), roof: roof(5), seed },
        { x: left + size / 2 + 2, y: top, w: size / 2 - 2, h: size / 2 - 2, height: height(7), roof: roof(9), seed: seed >>> 1 },
        { x: left, y: top + size / 2 + 2, w: size / 2 - 2, h: size / 2 - 2, height: height(11), roof: roof(13), seed: seed >>> 2 },
        { x: left + size / 2 + 2, y: top + size / 2 + 2, w: size / 2 - 2, h: size / 2 - 2, height: height(15), roof: roof(17), seed: seed >>> 3 },
      ];
  }
}

function isPark(bx: number, by: number): boolean {
  return hash(bx + 7, by - 3) % 6 === 0;
}

function touchesArcade(bx: number, by: number): boolean {
  const x = bx * PERIOD;
  const y = by * PERIOD;
  return x < ARCADE.x + ARCADE.w && x + BLOCK > ARCADE.x && y < ARCADE.y + ARCADE.h && y + BLOCK > ARCADE.y;
}

function shade(hex: string, factor: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((value >> 16) & 255) * factor));
  const g = Math.min(255, Math.round(((value >> 8) & 255) * factor));
  const b = Math.min(255, Math.round((value & 255) * factor));
  return `rgb(${r},${g},${b})`;
}

/* ── Desenho ── */

let ctx: CanvasRenderingContext2D | null = null;
let frame = 0;
let startedAt = 0;
let camX = PATH[0]!.x;
let camY = PATH[0]!.y - 40;
let zoom = 0.7;
let crashed = false;
let pagerShown = -1;
let policeOn = false;
const sparks: { x: number; y: number; vx: number; vy: number; life: number }[] = [];

function toScreen(x: number, y: number): [number, number] {
  return [(x - camX) * zoom + view.width / 2, (y - camY) * zoom + view.height / 2];
}

function rect(x: number, y: number, w: number, h: number, color: string): void {
  if (!ctx) return;
  const [sx, sy] = toScreen(x, y);
  const left = Math.round(sx);
  const top = Math.round(sy);
  ctx.fillStyle = color;
  ctx.fillRect(left, top, Math.max(1, Math.round(sx + w * zoom) - left), Math.max(1, Math.round(sy + h * zoom) - top));
}

function drawCar(x: number, y: number, heading: number, body: string, police: boolean, now: number): void {
  if (!ctx) return;
  const [sx, sy] = toScreen(x, y);
  ctx.save();
  ctx.translate(Math.round(sx), Math.round(sy));
  ctx.rotate(heading + Math.PI / 2);
  ctx.scale(zoom, zoom);
  drawSprite(ctx, police ? POLICE : HERO, -3.5, -5, body);
  drawSprite(ctx, HERO_GLASS, -3.5, -5, police ? '#202020' : '#1a2a4a');
  if (police) {
    drawSprite(ctx, POLICE_ROOF, -3.5, -5, '#f4f4f4');
    const flip = Math.floor(now / 140) % 2 === 0;
    ctx.fillStyle = flip ? '#ff2a2a' : '#2a6aff';
    ctx.fillRect(-1.5, -1, 1, 2);
    ctx.fillStyle = flip ? '#2a6aff' : '#ff2a2a';
    ctx.fillRect(0.5, -1, 1, 2);
  }
  ctx.restore();
}

function drawExtruded(building: Building, roofColor: string): { x: number; y: number; w: number; h: number } {
  const [x0, y0] = toScreen(building.x, building.y);
  const w = building.w * zoom;
  const h = building.h * zoom;
  // Prédio "em pé": o teto foge do centro da tela, como a câmera alta do GTA.
  const lift = building.height * 0.012 * zoom;
  const dx = (x0 + w / 2 - view.width / 2) * lift;
  const dy = (y0 + h / 2 - view.height / 2) * lift;
  const wall = shade(roofColor, 0.55);
  const layers = 4;
  if (!ctx) return { x: x0, y: y0, w, h };
  for (let i = 0; i < layers; i += 1) {
    const k = i / layers;
    ctx.fillStyle = i === 0 ? shade(roofColor, 0.4) : wall;
    ctx.fillRect(Math.round(x0 + dx * k), Math.round(y0 + dy * k), Math.round(w), Math.round(h));
  }
  const rx = Math.round(x0 + dx);
  const ry = Math.round(y0 + dy);
  ctx.fillStyle = roofColor;
  ctx.fillRect(rx, ry, Math.round(w), Math.round(h));
  ctx.fillStyle = shade(roofColor, 1.25);
  ctx.fillRect(rx, ry, Math.round(w), 1);
  ctx.fillRect(rx, ry, 1, Math.round(h));
  return { x: rx, y: ry, w: Math.round(w), h: Math.round(h) };
}

function drawCity(now: number, t: number): void {
  if (!ctx) return;
  const halfW = view.width / 2 / zoom;
  const halfH = view.height / 2 / zoom;
  const minX = camX - halfW - 40;
  const maxX = camX + halfW + 40;
  const minY = camY - halfH - 40;
  const maxY = camY + halfH + 40;

  ctx.fillStyle = '#4a4a50';
  ctx.fillRect(0, 0, view.width, view.height);

  const firstX = Math.floor(minX / PERIOD);
  const lastX = Math.floor(maxX / PERIOD);
  const firstY = Math.floor(minY / PERIOD);
  const lastY = Math.floor(maxY / PERIOD);

  // Faixas das ruas e faixas de pedestre.
  for (let bx = firstX; bx <= lastX; bx += 1) {
    const roadX = bx * PERIOD + BLOCK + 11.5;
    for (let y = Math.floor(minY / 16) * 16; y < maxY; y += 16) {
      const inCross = ((y % PERIOD) + PERIOD) % PERIOD >= BLOCK - 4;
      if (!inCross) rect(roadX, y, 1, 8, '#d8c040');
    }
  }
  for (let by = firstY; by <= lastY; by += 1) {
    const roadY = by * PERIOD + BLOCK + 11.5;
    for (let x = Math.floor(minX / 16) * 16; x < maxX; x += 16) {
      const inCross = ((x % PERIOD) + PERIOD) % PERIOD >= BLOCK - 4;
      if (!inCross) rect(x, roadY, 8, 1, '#d8c040');
    }
  }

  const buildings: Building[] = [];
  for (let bx = firstX; bx <= lastX; bx += 1) {
    for (let by = firstY; by <= lastY; by += 1) {
      if (touchesArcade(bx, by)) continue;
      const left = bx * PERIOD;
      const top = by * PERIOD;
      rect(left, top, BLOCK, BLOCK, '#a49c8c');
      // Zebra na saída da quadra.
      for (let i = 0; i < 5; i += 1) rect(left + BLOCK + 3 + i * 4, top + BLOCK - 7, 2, 5, '#e8e8e8');
      if (isPark(bx, by)) {
        rect(left + 4, top + 4, BLOCK - 8, BLOCK - 8, '#3e8a34');
        for (let i = 0; i < 6; i += 1) {
          const seed = hash(bx * 13 + i, by);
          rect(left + 10 + (seed % 70), top + 10 + ((seed >>> 8) % 70), 9, 9, '#2a6a24');
          rect(left + 12 + (seed % 70), top + 12 + ((seed >>> 8) % 70), 4, 4, '#4aa64a');
        }
      } else {
        buildings.push(...blockBuildings(bx, by));
      }
      // Pedestres dando a volta na quadra.
      for (let i = 0; i < 3; i += 1) {
        const seed = hash(bx * 5 + i, by * 3);
        const perimeter = BLOCK * 4;
        const at = (seed % perimeter + t * (6 + (seed % 7))) % perimeter;
        const side = Math.floor(at / BLOCK);
        const along = at % BLOCK;
        const px = side === 0 ? left + along : side === 1 ? left + BLOCK - 2 : side === 2 ? left + BLOCK - along : left + 1;
        const py = side === 0 ? top + 1 : side === 1 ? top + along : side === 2 ? top + BLOCK - 2 : top + BLOCK - along;
        rect(px, py, 2, 2, CAR_COLORS[seed % CAR_COLORS.length]!);
        rect(px, py, 1, 1, '#e8b070');
      }
      // Carros parados junto à calçada.
      const parked = hash(bx - 2, by + 9);
      if (parked % 3 !== 0) {
        const color = CAR_COLORS[parked % CAR_COLORS.length]!;
        const offset = 14 + (parked >>> 4) % 60;
        rect(left + BLOCK + 2, top + offset, 6, 11, color);
        rect(left + BLOCK + 3, top + offset + 2, 4, 2, '#1a2a4a');
      }
    }
  }

  // Carros em fuga e a polícia (no chão, antes dos prédios).
  const distance = heroDistance(Math.min(t, CRASH_AT));
  const hero = pointAt(distance);
  for (const piece of sparks) rect(piece.x, piece.y, 2, 2, piece.life > 0.4 ? '#ffe14d' : '#ff7a2f');
  if (t > 2.4) {
    const chase = Math.min(1, (t - 2.4) / 1.5);
    const gaps = [26 + (1 - chase) * 120, 52 + (1 - chase) * 160];
    gaps.forEach((gap, i) => {
      // Depois da batida a polícia ainda chega perto e para atrás.
      const virtual = t < CRASH_AT ? distance : PATH_LENGTH + (t - CRASH_AT) * 160;
      const at = pointAt(Math.min(virtual - gap, PATH_LENGTH - 16 - i * 20));
      drawCar(at.x, at.y, at.heading, '#202020', true, now + i * 70);
    });
  }
  drawCar(hero.x, hero.y, hero.heading, '#ffe14d', false, now);

  for (const building of buildings) drawExtruded(building, building.roof);

  // Fliperama: prédio roxo com o letreiro em neon no teto.
  const roof = drawExtruded({ ...ARCADE, height: 46, roof: '#3a1a5a', seed: 1 }, '#3a1a5a');
  const size = Math.max(1, Math.round(zoom * 3));
  const blink = Math.floor(now / 160) % 2 === 0;
  // No título o letreiro grande é o do CSS: o do teto sai para não brigar com ele.
  if (t < TITLE_AT) {
    drawText(ctx, 'ARCADE', roof.x + roof.w / 2, roof.y + roof.h / 2 - size * 2.5, blink || t < CRASH_AT ? '#ff5ad8' : '#ffe14d', size, 'center');
  }
  ctx.fillStyle = blink ? '#ffe14d' : '#5ad0ff';
  for (let x = roof.x + 2; x < roof.x + roof.w - 2; x += 4) {
    ctx.fillRect(x, roof.y + 2, 1, 1);
    ctx.fillRect(x + 2, roof.y + roof.h - 3, 1, 1);
  }
}

function drawHud(t: number): void {
  if (!ctx) return;
  // Pager no canto: mensagem digitando.
  const message = [...PAGER].reverse().find((item) => t >= item.at && t < TITLE_AT);
  if (message) {
    const typed = message.text.slice(0, Math.floor((t - message.at) * 18));
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(4, 4, 112, 15);
    ctx.fillStyle = '#9bbc0f';
    ctx.fillRect(6, 6, 108, 11);
    drawText(ctx, typed, 9, 9, '#0f380f');
  }
  // Nível de procurado: cabeças de policial piscando.
  if (t > 2.6 && t < TITLE_AT) {
    const heads = Math.min(4, 1 + Math.floor((t - 2.6) / 1.4));
    for (let i = 0; i < 4; i += 1) {
      const x = view.width / 2 - 26 + i * 13;
      if (i < heads && Math.floor(t * 4) % 2 === 0) {
        drawSprite(ctx, COP_HEAD, x, 6, '#e8b070');
        drawSprite(ctx, COP_CAP, x, 6, '#2a4ad8');
      } else {
        drawSprite(ctx, COP_HEAD, x, 6, '#3a3a3a');
      }
    }
  }
  if (t < TITLE_AT) {
    const money = Math.floor(Math.min(t, CRASH_AT) * 4130);
    drawText(ctx, `$${String(money).padStart(7, '0')}`, view.width - 6, 8, '#ffe14d', 1, 'right');
  }
}

function tick(now: number): void {
  frame = 0;
  if (!ctx) return;
  if (!startedAt) startedAt = now;
  const t = (now - startedAt) / 1000;
  if (t >= END_AT) {
    finish();
    return;
  }

  const nextStage = t < 2.2 ? 'presents' : t < TITLE_AT ? 'chase' : 'title';
  if (stage.value !== nextStage) {
    stage.value = nextStage;
    if (nextStage === 'title') {
      stopLoop();
      playSound('win');
    }
  }
  const nextCard = CARDS.find((item) => t >= item.from && t < item.to)?.text ?? null;
  if (card.value !== nextCard) card.value = nextCard;

  const pagerIndex = PAGER.findIndex((item, i) => t >= item.at && (i === PAGER.length - 1 || t < PAGER[i + 1]!.at));
  if (pagerIndex !== pagerShown && pagerIndex >= 0) {
    pagerShown = pagerIndex;
    playSound('pager');
  }
  if (t > 2.4 && t < TITLE_AT && !policeOn) {
    policeOn = true;
    playLoop('police');
  }

  const speed = heroSpeed(t);
  setEngine(t < CRASH_AT ? 0.15 + Math.min(1, speed / 230) * 0.85 : null);

  if (t >= CRASH_AT && !crashed) {
    crashed = true;
    playSound('crash');
    playSound('boom');
    const end = pointAt(PATH_LENGTH);
    for (let i = 0; i < 28; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const power = 20 + Math.random() * 70;
      sparks.push({ x: end.x, y: end.y - 6, vx: Math.cos(angle) * power, vy: Math.sin(angle) * power, life: 0.5 + Math.random() * 0.5 });
    }
  }
  for (const piece of sparks) {
    piece.x += piece.vx / 60;
    piece.y += piece.vy / 60;
    piece.life -= 1 / 60;
  }
  for (let i = sparks.length - 1; i >= 0; i -= 1) if (sparks[i]!.life <= 0) sparks.splice(i, 1);

  // Câmera: segue o carro olhando à frente; afasta com a velocidade e no título.
  const hero = pointAt(heroDistance(Math.min(t, CRASH_AT)));
  const lead = Math.min(40, speed * 0.18);
  let targetX = hero.x + Math.cos(hero.heading) * lead;
  let targetY = hero.y + Math.sin(hero.heading) * lead;
  let targetZoom = t < 2.2 ? 0.75 : 1.3 - Math.min(1, speed / 230) * 0.45;
  if (t >= CRASH_AT) {
    targetX = ARCADE.x + ARCADE.w / 2;
    targetY = ARCADE.y + ARCADE.h / 2 + 30;
    targetZoom = t >= TITLE_AT ? 0.62 : 1.1;
  }
  camX += (targetX - camX) * 0.08;
  camY += (targetY - camY) * 0.08;
  zoom += (targetZoom - zoom) * 0.04;

  const shaking = t >= CRASH_AT && t < CRASH_AT + 0.6;
  const shakeX = shaking ? (Math.random() - 0.5) * 6 : 0;
  const shakeY = shaking ? (Math.random() - 0.5) * 6 : 0;
  camX += shakeX;
  camY += shakeY;
  drawCity(now, t);
  camX -= shakeX;
  camY -= shakeY;
  drawHud(t);

  // Clarão da batida.
  if (t >= CRASH_AT && t < CRASH_AT + 0.45) {
    ctx.fillStyle = `rgba(255,255,255,${(1 - (t - CRASH_AT) / 0.45).toFixed(2)})`;
    ctx.fillRect(0, 0, view.width, view.height);
  }
  // Título: escurece a cidade por trás do letreiro.
  if (t >= TITLE_AT) {
    ctx.fillStyle = `rgba(0,0,0,${Math.min(0.55, (t - TITLE_AT) * 0.8).toFixed(2)})`;
    ctx.fillRect(0, 0, view.width, view.height);
  }

  frame = requestAnimationFrame(tick);
}

/* ── Saída ── */

let finishTimer: ReturnType<typeof setTimeout> | undefined;
let openedAt = 0;

function finish(): void {
  if (leaving.value) return;
  // Tecla que abriu a seção ainda repetindo: não conta como pular.
  if (performance.now() - openedAt < 400) return;
  leaving.value = true;
  stopLoop();
  setEngine(null);
  finishTimer = setTimeout(() => emit('done'), 320);
}

function onKeydown(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
  finish();
}

useBackLayer(() => !leaving.value, finish);

function measure(): void {
  const ratio = window.innerHeight / Math.max(1, window.innerWidth);
  view.width = 320;
  view.height = Math.max(160, Math.min(640, Math.round(320 * ratio)));
  void nextTick(() => {
    ctx = canvasEl.value?.getContext('2d', { alpha: false }) ?? null;
    if (ctx) ctx.imageSmoothingEnabled = false;
  });
}

onMounted(() => {
  openedAt = performance.now();
  touch.value = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  measure();
  window.addEventListener('keydown', onKeydown, true);
  window.addEventListener('resize', measure);
  void nextTick(() => {
    frame = requestAnimationFrame(tick);
  });
});

onBeforeUnmount(() => {
  if (frame) cancelAnimationFrame(frame);
  clearTimeout(finishTimer);
  stopLoop();
  setEngine(null);
  window.removeEventListener('keydown', onKeydown, true);
  window.removeEventListener('resize', measure);
});
</script>

<style scoped>
.arcade-intro {
  position: fixed;
  inset: 0;
  z-index: 80;
  overflow: hidden;
  background: #000;
  transition: opacity 0.3s;
}

.arcade-intro--leaving {
  opacity: 0;
}

.arcade-intro__canvas {
  display: block;
  width: 100%;
  height: 100%;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}

/* Letreiros grossos e inclinados com contorno preto, como os do GTA 1. */
.gta-type {
  display: block;
  font-family: 'Arial Black', 'Helvetica Neue', Impact, sans-serif;
  font-weight: 900;
  font-style: italic;
  text-transform: uppercase;
  letter-spacing: 0.02em;
  line-height: 1;
  color: #ffe14d;
  text-shadow:
    0.12em 0 0 #000, -0.06em 0 0 #000, 0 0.08em 0 #000, 0 -0.06em 0 #000,
    0.14em 0.14em 0 #000, 0.2em 0.2em 0 rgba(0, 0, 0, 0.5);
}

.gta-type--tiny {
  margin-top: 0.4rem;
  font-size: 1.2rem;
  color: #f4f4f4;
}

.gta-type--small {
  font-size: 2.2rem;
  color: #f4f4f4;
}

.gta-type--huge {
  font-size: 6.5rem;
  background: linear-gradient(#ffe14d 0%, #ffb648 45%, #e8452b 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  text-shadow: none;
  filter: drop-shadow(0.35rem 0.35rem 0 #000);
  transform: skewX(-6deg);
}

.arcade-intro__presents {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  animation: intro-fade 2.2s ease both;
}

.arcade-intro__card {
  position: absolute;
  left: 7%;
  bottom: 14%;
  max-width: 80%;
  font-size: 3.2rem;
  animation: intro-slam 0.35s cubic-bezier(0.2, 1.6, 0.4, 1) both;
}

.arcade-intro__title {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  text-align: center;
  animation: intro-slam 0.5s cubic-bezier(0.2, 1.6, 0.4, 1) both;
}

.arcade-intro__tagline {
  margin-top: 1rem;
  font-size: 0.85rem;
  color: #f3ead8;
  text-shadow: 0.12rem 0.12rem 0 #000;
}

.arcade-intro__press {
  margin-top: 1.4rem;
  font-size: 0.9rem;
  color: #ffb648;
  text-shadow: 0.12rem 0.12rem 0 #000;
  animation: intro-blink 0.9s steps(2, start) infinite;
}

.arcade-intro__skip {
  position: absolute;
  right: 1.5rem;
  bottom: 1.2rem;
  font-size: 0.6rem;
  color: rgba(255, 255, 255, 0.7);
  text-shadow: 0.1rem 0.1rem 0 #000;
}

@keyframes intro-fade {
  0% { opacity: 0; }
  20% { opacity: 1; }
  80% { opacity: 1; }
  100% { opacity: 0; }
}

@keyframes intro-slam {
  from { opacity: 0; transform: scale(1.8); }
  to { opacity: 1; transform: scale(1); }
}

@keyframes intro-blink {
  to { visibility: hidden; }
}

@media (orientation: portrait) {
  .gta-type--huge { font-size: 4rem; }
  .arcade-intro__card { font-size: 2rem; }
}
</style>
