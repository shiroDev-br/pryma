/**
 * Asteroids: gire, acelere e atire; as pedras se partem em menores. A tela dá a
 * volta nas bordas, e ↓ salta pelo hiperespaço (pode cair em cima de uma pedra).
 */
import { defineArcadeGame, pixelLine, randomBetween, wrap, type ArcadeState } from '~/utils/games/arcade/types';
import { ramp, rampInt } from '~/utils/games/arcade/difficulty';
import { drawText } from '~/utils/games/arcade/pixelFont';

const W = 160;
const H = 120;
const TURN_SPEED = 4.2;
const THRUST = 95;
const DRAG = 0.55;
const MAX_SPEED = 95;
const BULLET_SPEED = 135;
const BULLET_LIFE = 0.85;
const MAX_BULLETS = 4;
const FIRE_GAP = 0.22;
const RADIUS = [0, 3.5, 6.5, 11];
const POINTS = [0, 100, 50, 20];
const LIVES = 3;
const SAFE_TIME = 2.2;

interface Rock {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: 1 | 2 | 3;
  /** Contorno irregular: um raio por vértice. */
  shape: number[];
  spin: number;
  angle: number;
}

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

interface AsteroidsState extends ArcadeState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  thrusting: boolean;
  bullets: Bullet[];
  fireIn: number;
  rocks: Rock[];
  lives: number;
  safe: number;
  deadFor: number;
  wave: number;
  hyperHeld: boolean;
  debris: { x: number; y: number; vx: number; vy: number; life: number }[];
  thrustSoundIn: number;
}

function rock(x: number, y: number, size: 1 | 2 | 3, wave: number): Rock {
  // Onda 1: pedras lentas; na 10 andam o dobro (as pequenas sempre mais rápidas).
  const speed = (randomBetween(8, 14) + (3 - size) * 6) * ramp(wave, 1, 2);
  const heading = Math.random() * Math.PI * 2;
  return {
    x,
    y,
    vx: Math.cos(heading) * speed,
    vy: Math.sin(heading) * speed,
    size,
    shape: Array.from({ length: 9 }, () => randomBetween(0.72, 1.12)),
    spin: randomBetween(-1.2, 1.2),
    angle: 0,
  };
}

function newWave(state: AsteroidsState): void {
  const count = rampInt(state.wave, 2, 9);
  state.rocks = [];
  for (let i = 0; i < count; i += 1) {
    // Nascem nas bordas, longe da nave.
    const edge = Math.random() < 0.5;
    state.rocks.push(rock(edge ? 0 : Math.random() * W, edge ? Math.random() * H : 0, 3, state.wave));
  }
}

function burst(state: AsteroidsState, x: number, y: number, amount: number): void {
  for (let i = 0; i < amount; i += 1) {
    const heading = Math.random() * Math.PI * 2;
    const speed = randomBetween(15, 45);
    state.debris.push({ x, y, vx: Math.cos(heading) * speed, vy: Math.sin(heading) * speed, life: randomBetween(0.3, 0.7) });
  }
}

function distance(ax: number, ay: number, bx: number, by: number): number {
  // Pela volta da tela também: pedra na borda oposta pode estar colada.
  const dx = Math.min(Math.abs(ax - bx), W - Math.abs(ax - bx));
  const dy = Math.min(Math.abs(ay - by), H - Math.abs(ay - by));
  return Math.hypot(dx, dy);
}

function respawn(state: AsteroidsState): void {
  state.x = W / 2;
  state.y = H / 2;
  state.vx = 0;
  state.vy = 0;
  state.angle = -Math.PI / 2;
  state.safe = SAFE_TIME;
}

export const asteroids = defineArcadeGame<AsteroidsState>({
  id: 'asteroids',
  title: 'Asteroids',
  width: W,
  height: H,
  background: '#000',
  hint: {
    keys: '← → giram · ↑ acelera · OK atira · ↓ hiperespaço.',
    touch: 'Joystick gira e acelera (para cima) · para baixo salta · FOGO atira.',
  },
  create() {
    const state: AsteroidsState = {
      score: 0,
      over: false,
      sounds: [],
      x: W / 2,
      y: H / 2,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      thrusting: false,
      bullets: [],
      fireIn: 0,
      rocks: [],
      lives: LIVES,
      safe: SAFE_TIME,
      deadFor: 0,
      wave: 1,
      hyperHeld: false,
      debris: [],
      thrustSoundIn: 0,
    };
    newWave(state);
    return state;
  },
  step(state, dt, input) {
    for (const piece of state.debris) {
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      piece.life -= dt;
    }
    state.debris = state.debris.filter((piece) => piece.life > 0);

    for (const item of state.rocks) {
      item.x = wrap(item.x + item.vx * dt, W);
      item.y = wrap(item.y + item.vy * dt, H);
      item.angle += item.spin * dt;
    }

    if (state.deadFor > 0) {
      state.deadFor -= dt;
      // Volta só com o meio livre.
      if (state.deadFor <= 0) {
        if (state.rocks.some((item) => distance(item.x, item.y, W / 2, H / 2) < RADIUS[item.size]! + 18)) state.deadFor = 0.3;
        else respawn(state);
      }
      return;
    }

    state.angle += input.x * TURN_SPEED * dt;
    state.thrusting = input.y < 0;
    if (state.thrusting) {
      state.vx += Math.cos(state.angle) * THRUST * dt;
      state.vy += Math.sin(state.angle) * THRUST * dt;
      state.thrustSoundIn -= dt;
      if (state.thrustSoundIn <= 0) {
        state.thrustSoundIn = 0.12;
        state.sounds.push('thrust');
      }
    }
    const drag = Math.max(0, 1 - DRAG * dt);
    state.vx *= drag;
    state.vy *= drag;
    const speed = Math.hypot(state.vx, state.vy);
    if (speed > MAX_SPEED) {
      state.vx = (state.vx / speed) * MAX_SPEED;
      state.vy = (state.vy / speed) * MAX_SPEED;
    }
    state.x = wrap(state.x + state.vx * dt, W);
    state.y = wrap(state.y + state.vy * dt, H);
    if (state.safe > 0) state.safe -= dt;

    // Hiperespaço: uma vez por aperto.
    if (input.y > 0 && !state.hyperHeld) {
      state.x = randomBetween(10, W - 10);
      state.y = randomBetween(10, H - 10);
      state.vx = 0;
      state.vy = 0;
      state.sounds.push('warp');
    }
    state.hyperHeld = input.y > 0;

    state.fireIn -= dt;
    if ((input.firePressed || (input.fire && state.fireIn <= 0)) && state.bullets.length < MAX_BULLETS) {
      state.fireIn = FIRE_GAP;
      state.bullets.push({
        x: state.x + Math.cos(state.angle) * 4,
        y: state.y + Math.sin(state.angle) * 4,
        vx: state.vx + Math.cos(state.angle) * BULLET_SPEED,
        vy: state.vy + Math.sin(state.angle) * BULLET_SPEED,
        life: BULLET_LIFE,
      });
      state.sounds.push('shot');
    }

    const born: Rock[] = [];
    state.bullets = state.bullets.filter((bullet) => {
      bullet.x = wrap(bullet.x + bullet.vx * dt, W);
      bullet.y = wrap(bullet.y + bullet.vy * dt, H);
      bullet.life -= dt;
      if (bullet.life <= 0) return false;
      const target = state.rocks.find((item) => distance(item.x, item.y, bullet.x, bullet.y) < RADIUS[item.size]!);
      if (!target) return true;
      state.rocks.splice(state.rocks.indexOf(target), 1);
      state.score += POINTS[target.size]!;
      burst(state, target.x, target.y, 4 + target.size * 2);
      state.sounds.push(target.size === 3 ? 'boom' : 'blop');
      if (target.size > 1) {
        const smaller = (target.size - 1) as 1 | 2;
        born.push(rock(target.x, target.y, smaller, state.wave), rock(target.x, target.y, smaller, state.wave));
      }
      return false;
    });
    state.rocks.push(...born);

    if (state.safe <= 0) {
      const crashed = state.rocks.find((item) => distance(item.x, item.y, state.x, state.y) < RADIUS[item.size]! + 2.5);
      if (crashed) {
        burst(state, state.x, state.y, 14);
        state.sounds.push('crash');
        state.lives -= 1;
        state.bullets = [];
        if (state.lives <= 0) {
          state.over = true;
          state.overDetail = `${state.score} pontos · onda ${state.wave}`;
          return;
        }
        state.deadFor = 1.5;
        return;
      }
    }

    if (!state.rocks.length) {
      state.wave += 1;
      state.sounds.push('cleared');
      newWave(state);
      state.safe = SAFE_TIME;
    }
  },
  draw(ctx, state, now) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#c9b48a';
    for (const item of state.rocks) {
      const radius = RADIUS[item.size]!;
      const points = item.shape.map((scale, i) => {
        const angle = item.angle + (i / item.shape.length) * Math.PI * 2;
        return [item.x + Math.cos(angle) * radius * scale, item.y + Math.sin(angle) * radius * scale] as const;
      });
      points.forEach(([x, y], i) => {
        const [nx, ny] = points[(i + 1) % points.length]!;
        pixelLine(ctx, x, y, nx, ny);
      });
    }

    ctx.fillStyle = '#ffffff';
    for (const bullet of state.bullets) ctx.fillRect(Math.round(bullet.x), Math.round(bullet.y), 1, 1);
    ctx.fillStyle = '#ffb648';
    for (const piece of state.debris) ctx.fillRect(Math.round(piece.x), Math.round(piece.y), 1, 1);

    const blink = state.safe > 0 && Math.floor(now / 120) % 2 === 0;
    if (state.deadFor <= 0 && !blink) {
      const cos = Math.cos(state.angle);
      const sin = Math.sin(state.angle);
      const at = (forward: number, side: number): [number, number] => [
        state.x + cos * forward - sin * side,
        state.y + sin * forward + cos * side,
      ];
      const nose = at(5, 0);
      const left = at(-4, -3.5);
      const right = at(-4, 3.5);
      const backLeft = at(-2.5, -2);
      const backRight = at(-2.5, 2);
      ctx.fillStyle = '#7fd0ff';
      pixelLine(ctx, ...nose, ...left);
      pixelLine(ctx, ...nose, ...right);
      pixelLine(ctx, ...backLeft, ...backRight);
      if (state.thrusting && Math.floor(now / 60) % 2 === 0) {
        ctx.fillStyle = '#ff7a2f';
        pixelLine(ctx, ...backLeft, ...at(-6, 0));
        pixelLine(ctx, ...backRight, ...at(-6, 0));
      }
    }

    drawText(ctx, String(state.score), 4, 2, '#e8e8e8');
    drawText(ctx, `VIDAS ${state.lives}`, W - 4, 2, '#7fd0ff', 1, 'right');
  },
});
