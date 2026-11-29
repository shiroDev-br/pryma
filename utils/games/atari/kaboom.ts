/**
 * Kaboom!: o bombardeiro lá em cima solta bombas cada vez mais rápido; pegue todas
 * com os baldes d'água. Deixou uma cair, explodem as que estão no ar e vai um balde.
 */
import { clamp, defineArcadeGame, drawSprite, randomBetween, type ArcadeState } from '~/utils/games/arcade/types';
import { ramp, rampInt } from '~/utils/games/arcade/difficulty';
import { drawText } from '~/utils/games/arcade/pixelFont';

const W = 160;
const H = 120;
const WALL_TOP = 26;
const GROUND = 116;
const BUCKET_W = 16;
const BUCKET_H = 4;
const BUCKET_GAP = 7;
const BUCKETS_TOP = 84;
const BUCKET_SPEED = 175;
const BOMBER_Y = 12;
/**
 * Por leva: bombas, velocidade da queda, intervalo e velocidade do bombardeiro.
 * Leva 1 é de aprender (poucas bombas, lentas); a 10 é a velocidade do original no fim.
 */
const LEVELS = Array.from({ length: 10 }, (_, i) => {
  const level = i + 1;
  return {
    bombs: rampInt(level, 8, 150),
    fall: ramp(level, 24, 108),
    gap: ramp(level, 1.3, 0.23),
    run: ramp(level, 24, 124),
    points: level,
  };
});

const BOMBER = [
  '..####..',
  '.######.',
  '..#..#..',
  '..####..',
  '...##...',
  '.######.',
  '#.#..#.#',
  '#.####.#',
  '..####..',
  '..#..#..',
  '.##..##.',
];
const BOMBER_STRIPES = ['........', '........', '........', '........', '........', '........', '..####..', '........', '..####..'];
const BOMB = ['.##.', '####', '####', '.##.'];

interface Bomb {
  x: number;
  y: number;
}

interface KaboomState extends ArcadeState {
  x: number;
  buckets: number;
  bomberX: number;
  bomberTarget: number;
  bombs: Bomb[];
  dropIn: number;
  level: number;
  dropped: number;
  /** Explodindo depois de um erro: as bombas somem uma a uma. */
  blowing: number;
  blowIn: number;
  restIn: number;
  splashes: { x: number; age: number }[];
}

function level(state: KaboomState) {
  return LEVELS[Math.min(state.level, LEVELS.length) - 1]!;
}

export const kaboom = defineArcadeGame<KaboomState>({
  id: 'kaboom',
  title: 'Kaboom!',
  width: W,
  height: H,
  background: '#5a5a5a',
  hint: {
    keys: '← → mexem os baldes. Pegue todas as bombas: cada leva cai mais rápido.',
    touch: 'Joystick para os lados. Pegue todas as bombas.',
  },
  create() {
    return {
      score: 0,
      over: false,
      sounds: [],
      x: W / 2 - BUCKET_W / 2,
      buckets: 3,
      bomberX: W / 2,
      bomberTarget: W / 2,
      bombs: [],
      dropIn: 0.8,
      level: 1,
      dropped: 0,
      blowing: 0,
      blowIn: 0,
      restIn: 0,
      splashes: [],
    };
  },
  step(state, dt, input) {
    state.x = clamp(state.x + input.x * BUCKET_SPEED * dt, 2, W - 2 - BUCKET_W);
    for (const splash of state.splashes) splash.age += dt;
    state.splashes = state.splashes.filter((splash) => splash.age < 0.3);

    // Errou: explode bomba por bomba, depois uma pausa.
    if (state.blowing) {
      state.blowIn -= dt;
      if (state.blowIn <= 0) {
        state.blowIn = 0.12;
        state.bombs.pop();
        state.sounds.push('boom');
        if (!state.bombs.length) {
          state.blowing = 0;
          state.restIn = 1;
        }
      }
      return;
    }
    if (state.restIn > 0) {
      state.restIn -= dt;
      return;
    }

    const current = level(state);
    // Bombardeiro: corre para um ponto, troca de ideia de vez em quando.
    const gap = state.bomberTarget - state.bomberX;
    const move = current.run * dt;
    state.bomberX += clamp(gap, -move, move);
    if (Math.abs(gap) < 1 || Math.random() < dt * 0.8) state.bomberTarget = randomBetween(10, W - 10);

    state.dropIn -= dt;
    if (state.dropIn <= 0 && state.dropped < current.bombs) {
      state.dropIn = current.gap;
      state.dropped += 1;
      state.bombs.push({ x: state.bomberX - 2, y: BOMBER_Y + 12 });
    }

    const topBucket = BUCKETS_TOP + (3 - state.buckets) * BUCKET_GAP;
    let missed = false;
    state.bombs = state.bombs.filter((bomb) => {
      bomb.y += current.fall * dt;
      for (let i = 0; i < state.buckets; i += 1) {
        const y = topBucket + i * BUCKET_GAP;
        if (bomb.y + 4 >= y && bomb.y + 4 <= y + BUCKET_H + 2 && bomb.x + 4 > state.x && bomb.x < state.x + BUCKET_W) {
          state.score += current.points;
          state.sounds.push('catchBomb');
          state.splashes.push({ x: state.x + BUCKET_W / 2, age: 0 });
          return false;
        }
      }
      if (bomb.y + 4 >= GROUND) missed = true;
      return true;
    });

    if (missed) {
      state.buckets -= 1;
      state.sounds.push('crash');
      if (state.buckets <= 0) {
        state.over = true;
        state.overDetail = `${state.score} pontos · leva ${state.level}`;
        return;
      }
      // Como no original: perde o balde, volta uma leva e recomeça a contagem dela.
      state.level = Math.max(1, state.level - 1);
      state.dropped = 0;
      state.blowing = 1;
      state.blowIn = 0.2;
      return;
    }

    if (state.dropped >= current.bombs && !state.bombs.length) {
      state.level += 1;
      state.dropped = 0;
      state.dropIn = 1.2;
      state.sounds.push('bonus');
    }
  },
  draw(ctx, state, now) {
    // Muro cinza com o bombardeiro em cima; chão verde.
    ctx.fillStyle = '#7a7a7a';
    ctx.fillRect(0, 0, W, WALL_TOP);
    ctx.fillStyle = '#5c5c5c';
    ctx.fillRect(0, WALL_TOP, W, GROUND - WALL_TOP);
    ctx.fillStyle = '#4e4e4e';
    for (let y = WALL_TOP + 3; y < GROUND; y += 6) {
      const offset = (Math.floor(y / 6) % 2) * 6;
      for (let x = -offset; x < W; x += 12) ctx.fillRect(x, y, 11, 5);
    }
    ctx.fillStyle = '#3e8a34';
    ctx.fillRect(0, GROUND, W, H - GROUND);

    const scared = state.blowing > 0;
    const bx = Math.round(state.bomberX - 4);
    drawSprite(ctx, BOMBER, bx, BOMBER_Y, '#e8e8e8');
    drawSprite(ctx, BOMBER_STRIPES, bx, BOMBER_Y, '#202020');
    // Sorri soltando bombas, faz careta quando você erra.
    ctx.fillStyle = '#d84a3a';
    ctx.fillRect(bx + 3, BOMBER_Y + (scared ? 2 : 3), 2, 1);

    for (const bomb of state.bombs) {
      drawSprite(ctx, BOMB, bomb.x, bomb.y, '#141414');
      ctx.fillStyle = Math.floor(now / 70) % 2 ? '#ffe14d' : '#ff7a2f';
      ctx.fillRect(Math.round(bomb.x) + 2, Math.round(bomb.y) - 1, 1, 1);
    }

    const topBucket = BUCKETS_TOP + (3 - state.buckets) * BUCKET_GAP;
    for (let i = 0; i < state.buckets; i += 1) {
      const y = topBucket + i * BUCKET_GAP;
      ctx.fillStyle = '#3a6fd8';
      ctx.fillRect(Math.round(state.x), y, BUCKET_W, BUCKET_H);
      ctx.fillStyle = '#7fb0ff';
      ctx.fillRect(Math.round(state.x) + 1, y + 1, BUCKET_W - 2, 1);
    }
    ctx.fillStyle = '#bfe0ff';
    for (const splash of state.splashes) {
      const spread = Math.round(splash.age * 20);
      ctx.fillRect(Math.round(splash.x) - spread - 1, topBucket - 2 - spread, 1, 1);
      ctx.fillRect(Math.round(splash.x) + spread, topBucket - 2 - spread, 1, 1);
    }

    drawText(ctx, String(state.score), W - 4, 2, '#ffe14d', 1, 'right');
    drawText(ctx, `LEVA ${state.level}`, 4, 2, '#e8e8e8');
  },
});
