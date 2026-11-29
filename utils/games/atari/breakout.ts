/**
 * Breakout: derrube o muro com a bola. As fileiras de cima valem mais, a bola
 * acelera ao bater nelas e a raquete encolhe quando a bola toca o teto.
 */
import { clamp, defineArcadeGame, type ArcadeState } from '~/utils/games/arcade/types';
import { ramp } from '~/utils/games/arcade/difficulty';
import { drawText } from '~/utils/games/arcade/pixelFont';

const W = 160;
const H = 120;
const WALL = 4;
const COLS = 14;
const ROWS = 6;
const BRICK_W = 10;
const BRICK_H = 4;
const BRICKS_LEFT = (W - COLS * BRICK_W) / 2;
const BRICKS_TOP = 22;
const PADDLE_Y = 110;
const PADDLE_H = 3;
const PADDLE_WIDE = 18;
const PADDLE_SHORT = 11;
const PADDLE_SPEED = 150;
const BALL = 2;
const LIVES = 5;
/** De cima para baixo: vermelho, laranja, âmbar, amarelo, verde, azul (como o Atari). */
const ROW_COLORS = ['#d84a3a', '#e8792b', '#c99a2e', '#cfc53a', '#4aa64a', '#4a6fd8'];
const ROW_POINTS = [7, 7, 4, 4, 1, 1];
const SPEEDS = [70, 88, 104, 122];
const AUTO_SERVE = 3;

interface BreakoutState extends ArcadeState {
  bricks: boolean[];
  left: number;
  paddleX: number;
  paddleW: number;
  ballX: number;
  ballY: number;
  vx: number;
  vy: number;
  speedLevel: number;
  hits: number;
  /** Bola parada na raquete esperando o saque. */
  holding: boolean;
  holdFor: number;
  lives: number;
  wall: number;
  touchedTop: boolean;
}

function newWall(state: BreakoutState): void {
  state.bricks = Array.from({ length: COLS * ROWS }, () => true);
  state.left = COLS * ROWS;
  state.speedLevel = 0;
  state.hits = 0;
  state.paddleW = PADDLE_WIDE;
  state.touchedTop = false;
}

function hold(state: BreakoutState): void {
  state.holding = true;
  state.holdFor = AUTO_SERVE;
}

/** Velocidade da bola: sobe com os tijolos acertados (como o original) e com o muro. */
function ballSpeed(state: BreakoutState): number {
  return SPEEDS[state.speedLevel]! * ramp(state.wall, 0.72, 1.15, 6);
}

function launch(state: BreakoutState): void {
  state.holding = false;
  const speed = ballSpeed(state);
  const angle = -Math.PI / 2 + (Math.random() * 0.9 - 0.45);
  state.vx = Math.cos(angle) * speed;
  state.vy = Math.sin(angle) * speed;
}

function speedUp(state: BreakoutState, level: number): void {
  if (level <= state.speedLevel) return;
  state.speedLevel = Math.min(SPEEDS.length - 1, level);
  const speed = ballSpeed(state);
  const current = Math.hypot(state.vx, state.vy) || 1;
  state.vx = (state.vx / current) * speed;
  state.vy = (state.vy / current) * speed;
}

/** Bate em um tijolo no máximo por quadro, como o original (a bola não atravessa fileiras). */
function hitBrick(state: BreakoutState): boolean {
  const cx = state.ballX + BALL / 2;
  const cy = state.ballY + BALL / 2;
  const col = Math.floor((cx - BRICKS_LEFT) / BRICK_W);
  const row = Math.floor((cy - BRICKS_TOP) / BRICK_H);
  if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return false;
  const index = row * COLS + col;
  if (!state.bricks[index]) return false;
  state.bricks[index] = false;
  state.left -= 1;
  state.score += ROW_POINTS[row]!;
  state.hits += 1;
  state.vy = -state.vy;
  state.sounds.push('brick');
  if (state.hits === 4) speedUp(state, 1);
  if (state.hits === 12) speedUp(state, 2);
  if (row <= 1) speedUp(state, 3);
  else if (row <= 3) speedUp(state, 2);
  return true;
}

export const breakout = defineArcadeGame<BreakoutState>({
  id: 'breakout',
  title: 'Breakout',
  width: W,
  height: H,
  background: '#000',
  hint: {
    keys: '← → mexem a raquete · OK saca. Em cima valem mais pontos.',
    touch: 'Joystick para os lados · FOGO saca a bola.',
  },
  create() {
    const state: BreakoutState = {
      score: 0,
      over: false,
      sounds: [],
      bricks: [],
      left: 0,
      paddleX: W / 2 - PADDLE_WIDE / 2,
      paddleW: PADDLE_WIDE,
      ballX: 0,
      ballY: 0,
      vx: 0,
      vy: 0,
      speedLevel: 0,
      hits: 0,
      holding: true,
      holdFor: AUTO_SERVE,
      lives: LIVES,
      wall: 1,
      touchedTop: false,
    };
    newWall(state);
    return state;
  },
  step(state, dt, input) {
    state.paddleX = clamp(state.paddleX + input.x * PADDLE_SPEED * dt, WALL, W - WALL - state.paddleW);

    if (state.holding) {
      state.ballX = state.paddleX + state.paddleW / 2 - BALL / 2;
      state.ballY = PADDLE_Y - BALL - 1;
      state.holdFor -= dt;
      if (input.firePressed || state.holdFor <= 0) launch(state);
      return;
    }

    // Passos curtos: a bola rápida não pula tijolo nem raquete.
    const steps = Math.ceil((Math.hypot(state.vx, state.vy) * dt) / 1.5);
    for (let i = 0; i < steps; i += 1) {
      state.ballX += (state.vx * dt) / steps;
      state.ballY += (state.vy * dt) / steps;

      if (state.ballX < WALL) {
        state.ballX = WALL;
        state.vx = Math.abs(state.vx);
        state.sounds.push('blop');
      } else if (state.ballX + BALL > W - WALL) {
        state.ballX = W - WALL - BALL;
        state.vx = -Math.abs(state.vx);
        state.sounds.push('blop');
      }
      if (state.ballY < 12) {
        state.ballY = 12;
        state.vy = Math.abs(state.vy);
        state.sounds.push('blop');
        if (!state.touchedTop) {
          state.touchedTop = true;
          state.paddleW = PADDLE_SHORT;
        }
      }

      if (hitBrick(state)) {
        if (state.left === 0) {
          state.wall += 1;
          state.sounds.push('cleared');
          newWall(state);
          hold(state);
          return;
        }
        break;
      }

      if (
        state.vy > 0 &&
        state.ballY + BALL >= PADDLE_Y &&
        state.ballY + BALL <= PADDLE_Y + PADDLE_H + 1 &&
        state.ballX + BALL >= state.paddleX &&
        state.ballX <= state.paddleX + state.paddleW
      ) {
        const offset = clamp((state.ballX + BALL / 2 - (state.paddleX + state.paddleW / 2)) / (state.paddleW / 2), -1, 1);
        const speed = ballSpeed(state);
        const angle = -Math.PI / 2 + offset * 1.1;
        state.vx = Math.cos(angle) * speed;
        state.vy = Math.sin(angle) * speed;
        state.ballY = PADDLE_Y - BALL;
        state.sounds.push('blip');
        break;
      }

      if (state.ballY > H) {
        state.lives -= 1;
        state.sounds.push('miss');
        if (state.lives <= 0) {
          state.over = true;
          state.overDetail = `${state.score} pontos · muro ${state.wall}`;
          return;
        }
        state.paddleW = PADDLE_WIDE;
        state.touchedTop = false;
        state.speedLevel = 0;
        hold(state);
        return;
      }
    }
  },
  draw(ctx, state) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#8e8e8e';
    ctx.fillRect(0, 8, WALL, H - 8);
    ctx.fillRect(W - WALL, 8, WALL, H - 8);
    ctx.fillRect(0, 8, W, 4);

    drawText(ctx, String(state.score).padStart(3, '0'), 8, 1, '#c9c9c9');
    drawText(ctx, `BOLAS ${state.lives}`, W / 2, 1, '#c9c9c9', 1, 'center');
    drawText(ctx, `MURO ${state.wall}`, W - 8, 1, '#c9c9c9', 1, 'right');

    for (let row = 0; row < ROWS; row += 1) {
      ctx.fillStyle = ROW_COLORS[row]!;
      for (let col = 0; col < COLS; col += 1) {
        if (state.bricks[row * COLS + col]) {
          ctx.fillRect(BRICKS_LEFT + col * BRICK_W, BRICKS_TOP + row * BRICK_H, BRICK_W, BRICK_H);
        }
      }
    }

    ctx.fillStyle = '#d84a3a';
    ctx.fillRect(Math.round(state.paddleX), PADDLE_Y, state.paddleW, PADDLE_H);
    ctx.fillStyle = '#f4f4f4';
    ctx.fillRect(Math.round(state.ballX), Math.round(state.ballY), BALL, BALL);
  },
});
