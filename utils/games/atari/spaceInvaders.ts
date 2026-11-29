/**
 * Space Invaders: a frota desce marchando e acelera conforme você derruba as naves.
 * Um tiro seu por vez, quatro abrigos que se desfazem e o disco voador lá em cima.
 */
import { clamp, defineArcadeGame, drawSprite, overlaps, randomInt, type ArcadeState } from '~/utils/games/arcade/types';
import { ramp, rampInt } from '~/utils/games/arcade/difficulty';
import { drawText } from '~/utils/games/arcade/pixelFont';

const W = 160;
const H = 120;
const COLS = 8;
const ROWS = 5;
const ALIEN_W = 8;
const ALIEN_H = 6;
const GAP_X = 14;
const GAP_Y = 9;
const START_TOP = 16;
const PLAYER_Y = 108;
const PLAYER_W = 9;
const PLAYER_SPEED = 72;
const SHOT_SPEED = 170;
const BOMB_SPEED = 58;
const BUNKER_Y = 90;
const BUNKER_W = 16;
const BUNKER_H = 8;
const LIVES = 3;
const ROW_POINTS = [30, 20, 20, 10, 10];
const ROW_COLORS = ['#e05ad8', '#5ad0e0', '#5ad0e0', '#7ee05a', '#7ee05a'];

const SPRITES: string[][][] = [
  [
    ['...##...', '..####..', '.##..##.', '########', '..#..#..', '.#.##.#.'],
    ['...##...', '..####..', '.##..##.', '########', '.#.##.#.', '#......#'],
  ],
  [
    ['..#..#..', '.######.', '##.##.##', '########', '.#....#.', '#......#'],
    ['..#..#..', '#.####.#', '##.##.##', '########', '..#..#..', '.#....#.'],
  ],
  [
    ['.######.', '########', '#..##..#', '########', '.##..##.', '##....##'],
    ['.######.', '########', '#..##..#', '########', '..#..#..', '.#.##.#.'],
  ],
];
const ROW_SPRITE = [0, 1, 1, 2, 2];
const PLAYER_SPRITE = ['....#....', '...###...', '.#######.', '#########', '#########'];
const UFO_SPRITE = ['...####...', '.########.', '##.##.##.#', '.########.'];
const BUNKER_SHAPE = [
  '...##########...',
  '..############..',
  '.##############.',
  '################',
  '################',
  '################',
  '#####......#####',
  '####........####',
];

interface Shot {
  x: number;
  y: number;
}

interface InvadersState extends ArcadeState {
  alive: boolean[];
  formX: number;
  formY: number;
  direction: 1 | -1;
  stepIn: number;
  frame: 0 | 1;
  marchSound: 0 | 1;
  playerX: number;
  shot: Shot | null;
  bombs: Shot[];
  bombIn: number;
  bunkers: boolean[][];
  ufo: { x: number; vx: number } | null;
  ufoIn: number;
  lives: number;
  /** Explodido: pausa curta antes de voltar. */
  deadFor: number;
  wave: number;
  pops: { x: number; y: number; age: number }[];
}

function aliveCount(state: InvadersState): number {
  return state.alive.reduce((sum, alive) => sum + (alive ? 1 : 0), 0);
}

function alienBox(state: InvadersState, index: number): { x: number; y: number; w: number; h: number } {
  const col = index % COLS;
  const row = Math.floor(index / COLS);
  return { x: state.formX + col * GAP_X, y: state.formY + row * GAP_Y, w: ALIEN_W, h: ALIEN_H };
}

function newWave(state: InvadersState): void {
  state.alive = Array.from({ length: COLS * ROWS }, () => true);
  state.formX = 18;
  state.formY = START_TOP + Math.min(5, state.wave - 1) * 3;
  state.direction = 1;
  state.stepIn = 0.5;
  state.bombs = [];
  state.shot = null;
}

function newBunkers(): boolean[][] {
  return Array.from({ length: 4 }, () => BUNKER_SHAPE.join('').split('').map((char) => char === '#'));
}

function bunkerX(index: number): number {
  return 18 + index * 36;
}

/** Tiro ou bomba no abrigo: apaga um pedaço em volta. */
function hitBunker(state: InvadersState, shot: Shot): boolean {
  for (let b = 0; b < 4; b += 1) {
    const left = bunkerX(b);
    const col = Math.floor(shot.x - left);
    const row = Math.floor(shot.y - BUNKER_Y);
    if (col < 0 || col >= BUNKER_W || row < 0 || row >= BUNKER_H) continue;
    const cells = state.bunkers[b]!;
    if (!cells[row * BUNKER_W + col]) continue;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const r = row + dy;
        const c = col + dx;
        if (r >= 0 && r < BUNKER_H && c >= 0 && c < BUNKER_W && Math.random() < 0.8) cells[r * BUNKER_W + c] = false;
      }
    }
    return true;
  }
  return false;
}

export const spaceInvaders = defineArcadeGame<InvadersState>({
  id: 'space-invaders',
  title: 'Space Invaders',
  width: W,
  height: H,
  background: '#000',
  hint: {
    keys: '← → andam · OK atira. Um tiro por vez: escolha bem.',
    touch: 'Joystick para os lados · FOGO atira.',
  },
  create() {
    const state: InvadersState = {
      score: 0,
      over: false,
      sounds: [],
      alive: [],
      formX: 0,
      formY: 0,
      direction: 1,
      stepIn: 0,
      frame: 0,
      marchSound: 0,
      playerX: W / 2 - PLAYER_W / 2,
      shot: null,
      bombs: [],
      bombIn: 1.2,
      bunkers: newBunkers(),
      ufo: null,
      ufoIn: 18,
      lives: LIVES,
      deadFor: 0,
      wave: 1,
      pops: [],
    };
    newWave(state);
    return state;
  },
  step(state, dt, input) {
    for (const pop of state.pops) pop.age += dt;
    state.pops = state.pops.filter((pop) => pop.age < 0.25);

    if (state.deadFor > 0) {
      state.deadFor -= dt;
      if (state.deadFor <= 0) state.playerX = W / 2 - PLAYER_W / 2;
      return;
    }

    state.playerX = clamp(state.playerX + input.x * PLAYER_SPEED * dt, 4, W - 4 - PLAYER_W);
    if ((input.firePressed || input.fire) && !state.shot) {
      state.shot = { x: state.playerX + 4, y: PLAYER_Y - 2 };
      state.sounds.push('laser');
    }

    // Marcha: quanto menos naves, menor o intervalo entre os passos.
    const count = aliveCount(state);
    state.stepIn -= dt;
    if (state.stepIn <= 0) {
      // Onda 1 marcha devagar (e a última nave não dispara tanto); a 10 é o ritmo do original.
      state.stepIn = ramp(state.wave, 0.1, 0.04) + (count / (COLS * ROWS)) * ramp(state.wave, 0.8, 0.22);
      state.frame = state.frame ? 0 : 1;
      state.marchSound = state.marchSound ? 0 : 1;
      state.sounds.push(state.marchSound ? 'march1' : 'march2');
      let minX = Infinity;
      let maxX = -Infinity;
      state.alive.forEach((alive, index) => {
        if (!alive) return;
        const box = alienBox(state, index);
        minX = Math.min(minX, box.x);
        maxX = Math.max(maxX, box.x + box.w);
      });
      const next = state.direction * 2;
      if (maxX + next > W - 3 || minX + next < 3) {
        state.formY += 4;
        state.direction = state.direction === 1 ? -1 : 1;
      } else {
        state.formX += next;
      }
    }

    // A frota chegou embaixo: acabou.
    for (let index = 0; index < state.alive.length; index += 1) {
      if (!state.alive[index]) continue;
      const box = alienBox(state, index);
      if (box.y + box.h >= PLAYER_Y) {
        state.over = true;
        state.overTitle = 'Invadiram a Terra';
        state.overDetail = `${state.score} pontos · onda ${state.wave}`;
        return;
      }
      // Encostou no abrigo: apaga o que tocou.
      if (box.y + box.h >= BUNKER_Y) {
        for (let b = 0; b < 4; b += 1) {
          const left = bunkerX(b);
          for (let x = Math.max(box.x, left); x < Math.min(box.x + box.w, left + BUNKER_W); x += 1) {
            for (let y = Math.max(box.y, BUNKER_Y); y < Math.min(box.y + box.h, BUNKER_Y + BUNKER_H); y += 1) {
              state.bunkers[b]![(y - BUNKER_Y) * BUNKER_W + (x - left)] = false;
            }
          }
        }
      }
    }

    // Seu tiro.
    if (state.shot) {
      state.shot.y -= SHOT_SPEED * dt;
      const shot = state.shot;
      let used = shot.y < 8 || hitBunker(state, shot);
      if (!used) {
        for (let index = 0; index < state.alive.length; index += 1) {
          if (!state.alive[index]) continue;
          const box = alienBox(state, index);
          if (overlaps(box, { x: shot.x, y: shot.y, w: 1, h: 4 })) {
            state.alive[index] = false;
            state.score += ROW_POINTS[Math.floor(index / COLS)]!;
            state.pops.push({ x: box.x, y: box.y, age: 0 });
            state.sounds.push('boom');
            used = true;
            break;
          }
        }
      }
      if (!used && state.ufo && overlaps({ x: state.ufo.x, y: 9, w: 10, h: 4 }, { x: shot.x, y: shot.y, w: 1, h: 4 })) {
        state.score += [50, 100, 150, 300][randomInt(0, 3)]!;
        state.pops.push({ x: state.ufo.x, y: 9, age: 0 });
        state.ufo = null;
        state.sounds.push('bonus');
        used = true;
      }
      if (used) state.shot = null;
    }

    if (aliveCount(state) === 0) {
      state.wave += 1;
      state.sounds.push('cleared');
      newWave(state);
      return;
    }

    // Bombas: saem da nave mais baixa de uma coluna, de preferência perto de você.
    state.bombIn -= dt;
    if (state.bombIn <= 0 && state.bombs.length < rampInt(state.wave, 1, 3, 6)) {
      state.bombIn = ramp(state.wave, 2, 0.35) * (0.6 + Math.random() * 0.8);
      const bottoms: number[] = [];
      for (let col = 0; col < COLS; col += 1) {
        for (let row = ROWS - 1; row >= 0; row -= 1) {
          if (state.alive[row * COLS + col]) {
            bottoms.push(row * COLS + col);
            break;
          }
        }
      }
      const aimed = bottoms.find((index) => Math.abs(alienBox(state, index).x + 4 - (state.playerX + 4)) < 10);
      const pick = aimed !== undefined && Math.random() < 0.5 ? aimed : bottoms[randomInt(0, bottoms.length - 1)];
      if (pick !== undefined) {
        const box = alienBox(state, pick);
        state.bombs.push({ x: box.x + 4, y: box.y + box.h });
      }
    }
    const player = { x: state.playerX, y: PLAYER_Y, w: PLAYER_W, h: 5 };
    state.bombs = state.bombs.filter((bomb) => {
      bomb.y += BOMB_SPEED * ramp(state.wave, 0.7, 1.25) * dt;
      if (bomb.y > H || hitBunker(state, bomb)) return false;
      if (state.shot && Math.abs(state.shot.x - bomb.x) <= 1 && Math.abs(state.shot.y - bomb.y) < 4) {
        state.shot = null;
        return false;
      }
      if (overlaps(player, { x: bomb.x, y: bomb.y, w: 1, h: 3 })) {
        state.lives -= 1;
        state.deadFor = 1.2;
        state.pops.push({ x: state.playerX, y: PLAYER_Y, age: 0 });
        state.sounds.push('crash');
        if (state.lives <= 0) {
          state.over = true;
          state.overDetail = `${state.score} pontos · onda ${state.wave}`;
        }
        return false;
      }
      return true;
    });
    if (state.deadFor > 0) state.bombs = [];

    // Disco voador.
    state.ufoIn -= dt;
    if (!state.ufo && state.ufoIn <= 0) {
      const fromLeft = Math.random() < 0.5;
      state.ufo = { x: fromLeft ? -10 : W, vx: fromLeft ? 30 : -30 };
      state.ufoIn = 16 + Math.random() * 10;
    }
    if (state.ufo) {
      state.ufo.x += state.ufo.vx * dt;
      if (state.ufo.x < -12 || state.ufo.x > W + 2) state.ufo = null;
    }
  },
  draw(ctx, state, now) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    drawText(ctx, String(state.score).padStart(4, '0'), 4, 1, '#e8e8e8');
    drawText(ctx, `VIDAS ${state.lives}`, W / 2, 1, '#e8d84a', 1, 'center');
    drawText(ctx, `ONDA ${state.wave}`, W - 4, 1, '#e8e8e8', 1, 'right');

    state.alive.forEach((alive, index) => {
      if (!alive) return;
      const row = Math.floor(index / COLS);
      const box = alienBox(state, index);
      drawSprite(ctx, SPRITES[ROW_SPRITE[row]!]![state.frame]!, box.x, box.y, ROW_COLORS[row]!);
    });

    if (state.ufo) drawSprite(ctx, UFO_SPRITE, state.ufo.x, 9, '#ff4a4a');

    ctx.fillStyle = '#4ad04a';
    state.bunkers.forEach((cells, b) => {
      const left = bunkerX(b);
      cells.forEach((on, i) => {
        if (on) ctx.fillRect(left + (i % BUNKER_W), BUNKER_Y + Math.floor(i / BUNKER_W), 1, 1);
      });
    });

    if (state.deadFor <= 0) {
      drawSprite(ctx, PLAYER_SPRITE, state.playerX, PLAYER_Y, '#e8d84a');
    }
    if (state.shot) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(state.shot.x), Math.round(state.shot.y), 1, 4);
    }
    ctx.fillStyle = '#ffffff';
    const wiggle = Math.floor(now / 80) % 2;
    for (const bomb of state.bombs) {
      ctx.fillRect(Math.round(bomb.x) + wiggle, Math.round(bomb.y), 1, 1);
      ctx.fillRect(Math.round(bomb.x) + 1 - wiggle, Math.round(bomb.y) + 1, 1, 1);
      ctx.fillRect(Math.round(bomb.x) + wiggle, Math.round(bomb.y) + 2, 1, 1);
    }
    ctx.fillStyle = '#ffb648';
    for (const pop of state.pops) {
      const spread = Math.round(pop.age * 16);
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
        ctx.fillRect(Math.round(pop.x + 4 + dx * spread), Math.round(pop.y + 3 + dy * spread), 1, 1);
      }
    }

    ctx.fillStyle = '#4ad04a';
    ctx.fillRect(0, 115, W, 1);
  },
});
