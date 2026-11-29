/**
 * Centipede: a centopeia desce pelo campo de cogumelos virando a cada obstáculo.
 * Cada gomo atingido vira cogumelo e parte o bicho em dois. Cuidado com a aranha
 * que pula na sua área.
 */
import { clamp, defineArcadeGame, drawSprite, overlaps, randomBetween, randomInt, type ArcadeState } from '~/utils/games/arcade/types';
import { ramp, rampInt } from '~/utils/games/arcade/difficulty';
import { drawText } from '~/utils/games/arcade/pixelFont';

const W = 160;
const H = 120;
const CELL = 8;
const COLS = W / CELL;
const ROWS = H / CELL;
/** Linha 0 é do placar; a área do jogador são as 4 de baixo. */
const FIRST_ROW = 1;
const ZONE_ROW = ROWS - 4;
const PLAYER_SPEED = 74;
const SHOT_SPEED = 260;
const MUSHROOM_HP = 3;
const LIVES = 3;
const PALETTES = [
  { mushroom: '#e05a2a', rim: '#3ae05a', body: '#e0d23a', head: '#e05ad8' },
  { mushroom: '#3a8ae0', rim: '#e0d23a', body: '#5ae0d8', head: '#e05a2a' },
  { mushroom: '#d83a8a', rim: '#5ad0ff', body: '#7ee05a', head: '#ffe14d' },
];

const MUSHROOM = [
  ['.####.', '######', '######', '..##..', '..##..'],
  ['.####.', '######', '##..##', '..##..', '..#...'],
  ['.#..#.', '#.##.#', '#....#', '..#...', '......'],
];
const SEGMENT = ['.####.', '######', '######', '######', '.####.'];
const HEAD_EYES = ['......', '.#..#.', '......', '......', '......'];
const WAND = ['..#..', '.###.', '#####', '.#.#.'];
const SPIDER = ['#.....#', '.#.#.#.', '..###..', '.#####.', '#.#.#.#'];

interface Segment {
  col: number;
  row: number;
  prevCol: number;
  prevRow: number;
  dir: 1 | -1;
  /** Para onde desce ao virar: 1 descendo, -1 subindo (já na área do jogador). */
  down: 1 | -1;
  head: boolean;
}

interface CentipedeState extends ArcadeState {
  mushrooms: Map<number, number>;
  segments: Segment[];
  progress: number;
  stepTime: number;
  playerX: number;
  playerY: number;
  shot: { x: number; y: number } | null;
  spider: { x: number; y: number; vx: number; vy: number } | null;
  spiderIn: number;
  lives: number;
  deadFor: number;
  wave: number;
  pops: { x: number; y: number; age: number }[];
}

function key(col: number, row: number): number {
  return row * COLS + col;
}

function spawnCentipede(state: CentipedeState): void {
  // Onda 1: centopeia curta e lenta; cresce e acelera até a onda 10.
  state.segments = Array.from({ length: rampInt(state.wave, 6, 12) }, (_, i) => ({
    col: COLS / 2 - i,
    row: FIRST_ROW,
    prevCol: COLS / 2 - i,
    prevRow: FIRST_ROW,
    dir: 1,
    down: 1,
    head: i === 0,
  }));
  state.progress = 0;
  state.stepTime = 1 / ramp(state.wave, 5.5, 16);
}

function sprinkle(state: CentipedeState, amount: number): void {
  for (let i = 0; i < amount; i += 1) {
    const col = randomInt(0, COLS - 1);
    const row = randomInt(FIRST_ROW + 1, ZONE_ROW);
    state.mushrooms.set(key(col, row), MUSHROOM_HP);
  }
}

/** Um passo de casa: segue em frente; parede ou cogumelo, desce (ou sobe) e vira. */
function advance(state: CentipedeState, segment: Segment): void {
  segment.prevCol = segment.col;
  segment.prevRow = segment.row;
  const next = segment.col + segment.dir;
  const blocked = next < 0 || next >= COLS || state.mushrooms.has(key(next, segment.row));
  if (!blocked) {
    segment.col = next;
    return;
  }
  let row = segment.row + segment.down;
  if (row >= ROWS) {
    segment.down = -1;
    row = segment.row - 1;
  } else if (row < ZONE_ROW && segment.down < 0) {
    segment.down = 1;
    row = segment.row + 1;
  }
  segment.row = row;
  segment.dir = segment.dir === 1 ? -1 : 1;
}

function segmentPosition(state: CentipedeState, segment: Segment): { x: number; y: number } {
  const t = Math.min(1, state.progress / state.stepTime);
  return {
    x: (segment.prevCol + (segment.col - segment.prevCol) * t) * CELL + 1,
    y: (segment.prevRow + (segment.row - segment.prevRow) * t) * CELL + 1,
  };
}

function loseLife(state: CentipedeState): void {
  state.lives -= 1;
  state.deadFor = 1.4;
  state.shot = null;
  state.spider = null;
  state.pops.push({ x: state.playerX, y: state.playerY, age: 0 });
  state.sounds.push('crash');
}

export const centipede = defineArcadeGame<CentipedeState>({
  id: 'centipede',
  title: 'Centipede',
  width: W,
  height: H,
  background: '#000',
  hint: {
    keys: 'Setas andam na sua área · OK atira (segure para rajada). Gomo atingido vira cogumelo.',
    touch: 'Joystick anda · segure FOGO para atirar sem parar.',
  },
  create() {
    const state: CentipedeState = {
      score: 0,
      over: false,
      sounds: [],
      mushrooms: new Map(),
      segments: [],
      progress: 0,
      stepTime: 0.1,
      playerX: W / 2 - 2,
      playerY: H - 8,
      shot: null,
      spider: null,
      spiderIn: 14,
      lives: LIVES,
      deadFor: 0,
      wave: 1,
      pops: [],
    };
    sprinkle(state, 24);
    spawnCentipede(state);
    return state;
  },
  step(state, dt, input) {
    for (const pop of state.pops) pop.age += dt;
    state.pops = state.pops.filter((pop) => pop.age < 0.3);

    if (state.deadFor > 0) {
      state.deadFor -= dt;
      if (state.deadFor <= 0) {
        if (state.lives <= 0) {
          state.over = true;
          state.overDetail = `${state.score} pontos · onda ${state.wave}`;
          return;
        }
        // Volta com a centopeia lá em cima e os cogumelos feridos inteiros.
        for (const [cell] of state.mushrooms) state.mushrooms.set(cell, MUSHROOM_HP);
        const count = state.segments.length;
        spawnCentipede(state);
        state.segments.length = Math.max(1, count);
        state.playerX = W / 2 - 2;
        state.playerY = H - 8;
      }
      return;
    }

    state.playerX = clamp(state.playerX + input.x * PLAYER_SPEED * dt, 0, W - 5);
    state.playerY = clamp(state.playerY + input.y * PLAYER_SPEED * dt, ZONE_ROW * CELL, H - 5);

    if ((input.fire || input.firePressed) && !state.shot) {
      state.shot = { x: state.playerX + 2, y: state.playerY - 2 };
      state.sounds.push('laser');
    }

    // Marcha da centopeia, casa a casa.
    state.progress += dt;
    while (state.progress >= state.stepTime) {
      state.progress -= state.stepTime;
      for (const segment of state.segments) advance(state, segment);
    }

    if (state.shot) {
      const shot = state.shot;
      const travel = SHOT_SPEED * dt;
      let hit = false;
      for (let moved = 0; moved < travel && !hit; moved += 2) {
        shot.y -= 2;
        if (shot.y < CELL) {
          hit = true;
          break;
        }
        const cell = key(Math.floor(shot.x / CELL), Math.floor(shot.y / CELL));
        const hp = state.mushrooms.get(cell);
        if (hp !== undefined) {
          if (hp <= 1) {
            state.mushrooms.delete(cell);
            state.score += 1;
          } else {
            state.mushrooms.set(cell, hp - 1);
          }
          state.sounds.push('blop');
          hit = true;
          break;
        }
        const index = state.segments.findIndex((segment) => {
          const at = segmentPosition(state, segment);
          return overlaps({ x: at.x, y: at.y, w: 6, h: 5 }, { x: shot.x, y: shot.y, w: 1, h: 3 });
        });
        if (index >= 0) {
          const segment = state.segments[index]!;
          state.score += segment.head ? 100 : 10;
          // Vira cogumelo onde estava; o gomo de trás vira cabeça.
          if (segment.row < ROWS) state.mushrooms.set(key(segment.col, segment.row), MUSHROOM_HP);
          const behind = state.segments[index + 1];
          if (behind) behind.head = true;
          state.segments.splice(index, 1);
          state.pops.push({ x: segment.col * CELL, y: segment.row * CELL, age: 0 });
          state.sounds.push('boom');
          hit = true;
          break;
        }
        if (state.spider && overlaps({ x: state.spider.x, y: state.spider.y, w: 7, h: 5 }, { x: shot.x, y: shot.y, w: 1, h: 3 })) {
          const close = Math.abs(state.spider.y - state.playerY) < 16;
          state.score += close ? 900 : 300;
          state.pops.push({ x: state.spider.x, y: state.spider.y, age: 0 });
          state.spider = null;
          state.sounds.push('bonus');
          hit = true;
          break;
        }
      }
      if (hit) state.shot = null;
    }

    // Aranha: atravessa a sua área em zigue-zague e come cogumelos.
    state.spiderIn -= dt;
    if (!state.spider && state.spiderIn <= 0) {
      const fromLeft = Math.random() < 0.5;
      state.spider = { x: fromLeft ? -7 : W, y: ZONE_ROW * CELL, vx: (fromLeft ? 1 : -1) * randomBetween(22, 34) * ramp(state.wave, 0.65, 1.15), vy: 45 * ramp(state.wave, 0.65, 1.15) };
    }
    if (state.spider) {
      const spider = state.spider;
      spider.x += spider.vx * dt;
      spider.y += spider.vy * dt;
      if (spider.y > H - 6 || spider.y < (ZONE_ROW - 1) * CELL) {
        spider.vy = -spider.vy * randomBetween(0.8, 1.2);
        spider.y = clamp(spider.y, (ZONE_ROW - 1) * CELL, H - 6);
      }
      state.mushrooms.delete(key(Math.floor((spider.x + 3) / CELL), Math.floor((spider.y + 2) / CELL)));
      if (spider.x < -10 || spider.x > W + 3) {
        state.spider = null;
        state.spiderIn = randomBetween(5, 10) * ramp(state.wave, 1.8, 0.7);
      }
    }

    const player = { x: state.playerX, y: state.playerY, w: 5, h: 4 };
    const touched =
      state.segments.some((segment) => {
        const at = segmentPosition(state, segment);
        return overlaps({ x: at.x + 1, y: at.y + 1, w: 4, h: 3 }, player);
      }) || (state.spider !== null && overlaps({ x: state.spider.x + 1, y: state.spider.y + 1, w: 5, h: 3 }, player));
    if (touched) {
      loseLife(state);
      return;
    }

    if (!state.segments.length) {
      state.wave += 1;
      state.sounds.push('cleared');
      sprinkle(state, 6);
      spawnCentipede(state);
    }
  },
  draw(ctx, state, now) {
    const palette = PALETTES[(state.wave - 1) % PALETTES.length]!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    for (const [cell, hp] of state.mushrooms) {
      const col = cell % COLS;
      const row = Math.floor(cell / COLS);
      drawSprite(ctx, MUSHROOM[MUSHROOM_HP - hp]!, col * CELL + 1, row * CELL + 1, palette.mushroom);
    }

    for (const segment of state.segments) {
      const at = segmentPosition(state, segment);
      drawSprite(ctx, SEGMENT, at.x, at.y, segment.head ? palette.head : palette.body);
      if (segment.head) drawSprite(ctx, HEAD_EYES, at.x, at.y, '#000');
    }

    if (state.spider) drawSprite(ctx, SPIDER, state.spider.x, state.spider.y, Math.floor(now / 120) % 2 ? '#ffffff' : '#e05ad8');

    if (state.deadFor <= 0) drawSprite(ctx, WAND, state.playerX, state.playerY, palette.rim);
    if (state.shot) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(state.shot.x), Math.round(state.shot.y), 1, 3);
    }
    ctx.fillStyle = '#ffffff';
    for (const pop of state.pops) {
      const spread = Math.round(pop.age * 18);
      ctx.fillRect(pop.x + 3 - spread, pop.y + 3, 1, 1);
      ctx.fillRect(pop.x + 3 + spread, pop.y + 3, 1, 1);
      ctx.fillRect(pop.x + 3, pop.y + 3 - spread, 1, 1);
      ctx.fillRect(pop.x + 3, pop.y + 3 + spread, 1, 1);
    }

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, CELL - 1);
    drawText(ctx, String(state.score), 4, 1, palette.mushroom);
    drawText(ctx, `VIDAS ${state.lives}`, W / 2, 1, palette.rim, 1, 'center');
    drawText(ctx, `ONDA ${state.wave}`, W - 4, 1, palette.body, 1, 'right');
  },
});
