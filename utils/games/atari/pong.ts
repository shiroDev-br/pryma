/**
 * Pong (Video Olympics): você na esquerda contra a máquina. Partida até 7; ganhou,
 * vem outra com a máquina mais rápida. Os pontos somam todas as partidas.
 * Dois jogadores: o Jogador 2 fica com a raquete da direita; uma partida até 7.
 */
import { clamp, defineArcadeGame, type ArcadePlayers, type ArcadeState } from '~/utils/games/arcade/types';
import { ramp } from '~/utils/games/arcade/difficulty';
import { drawText } from '~/utils/games/arcade/pixelFont';

const W = 160;
const H = 120;
const TOP = 10;
const BOTTOM = 114;
const PADDLE_H = 16;
const PADDLE_W = 3;
const BALL = 3;
const PLAYER_X = 8;
const CPU_X = W - 8 - PADDLE_W;
const PLAYER_SPEED = 115;
const START_SPEED = 72;
const MAX_SPEED = 175;
const MATCH_POINTS = 7;
const SERVE_DELAY = 0.8;

interface PongState extends ArcadeState {
  players: ArcadePlayers;
  playerY: number;
  cpuY: number;
  ballX: number;
  ballY: number;
  vx: number;
  vy: number;
  speed: number;
  serveIn: number;
  /** Quem saca: 1 vai para a máquina, -1 vem para você. */
  serveTo: 1 | -1;
  playerPoints: number;
  cpuPoints: number;
  level: number;
  /** Erro da máquina nesta jogada (ela não acerta sempre no meio da raquete). */
  cpuAim: number;
}

function serve(state: PongState): void {
  state.ballX = W / 2 - BALL / 2;
  state.ballY = (TOP + BOTTOM) / 2;
  state.speed = START_SPEED * ramp(state.level, 0.75, 1.3, 8);
  const angle = (Math.random() * 0.8 - 0.4);
  state.vx = Math.cos(angle) * state.speed * state.serveTo;
  state.vy = Math.sin(angle) * state.speed;
  state.serveIn = SERVE_DELAY;
}

/** Partida 1: a máquina mal acompanha a bola; na 8 está no limite. */
function cpuSpeed(level: number): number {
  return ramp(level, 38, 120, 8);
}

function bounceOff(state: PongState, paddleY: number, direction: 1 | -1): void {
  // Onde bateu na raquete decide o ângulo: na ponta sai mais inclinada.
  const offset = clamp((state.ballY + BALL / 2 - (paddleY + PADDLE_H / 2)) / (PADDLE_H / 2), -1, 1);
  state.speed = Math.min(MAX_SPEED, state.speed * 1.06);
  const angle = offset * 1.05;
  state.vx = Math.cos(angle) * state.speed * direction;
  state.vy = Math.sin(angle) * state.speed;
  // Mira da máquina: no começo erra mais (até deixa a bola passar pela ponta).
  state.cpuAim = (Math.random() - 0.5) * PADDLE_H * ramp(state.level, 1.7, 1.1, 8);
  state.sounds.push('blip');
}

/** Dois jogadores: ponto de quem fez; o primeiro a 7 vence a partida (e acaba). */
function versusPoint(state: PongState, scorer: 1 | 2): void {
  if (scorer === 1) state.playerPoints += 1;
  else state.cpuPoints += 1;
  state.versusScore = `${state.playerPoints} × ${state.cpuPoints}`;
  // Como contra a máquina: a bola sai na direção de quem fez o ponto.
  state.serveTo = scorer === 1 ? -1 : 1;
  if (Math.max(state.playerPoints, state.cpuPoints) >= MATCH_POINTS) {
    state.over = true;
    state.overTitle = `Jogador ${scorer} venceu!`;
    state.overDetail = `Jogador 1 ${state.playerPoints} × ${state.cpuPoints} Jogador 2`;
    state.sounds.push('win');
    return;
  }
  state.sounds.push('pickup');
  serve(state);
}

export const pong = defineArcadeGame<PongState>({
  id: 'pong',
  title: 'Pong',
  width: W,
  height: H,
  background: '#000',
  hint: {
    keys: '↑ ↓ mexem a raquete. Partida até 7: ganhou, a máquina fica mais rápida.',
    touch: 'Joystick para cima e para baixo. Partida até 7.',
  },
  versus: true,
  create(players) {
    const state: PongState = {
      players,
      versusScore: players === 2 ? '0 × 0' : undefined,
      score: 0,
      over: false,
      sounds: [],
      playerY: (TOP + BOTTOM - PADDLE_H) / 2,
      cpuY: (TOP + BOTTOM - PADDLE_H) / 2,
      ballX: 0,
      ballY: 0,
      vx: 0,
      vy: 0,
      speed: START_SPEED,
      serveIn: 0,
      serveTo: 1,
      playerPoints: 0,
      cpuPoints: 0,
      level: 1,
      cpuAim: 0,
    };
    serve(state);
    return state;
  },
  step(state, dt, input, input2) {
    state.playerY = clamp(state.playerY + input.y * PLAYER_SPEED * dt, TOP, BOTTOM - PADDLE_H);

    if (state.players === 2) {
      state.cpuY = clamp(state.cpuY + input2.y * PLAYER_SPEED * dt, TOP, BOTTOM - PADDLE_H);
    } else {
      // Máquina: segue a bola quando ela vem, volta para o meio quando vai.
      const target = state.vx > 0 ? state.ballY + BALL / 2 + state.cpuAim - PADDLE_H / 2 : (TOP + BOTTOM - PADDLE_H) / 2;
      const gap = target - state.cpuY;
      const move = cpuSpeed(state.level) * dt;
      state.cpuY = clamp(state.cpuY + clamp(gap, -move, move), TOP, BOTTOM - PADDLE_H);
    }

    if (state.serveIn > 0) {
      state.serveIn -= dt;
      return;
    }

    state.ballX += state.vx * dt;
    state.ballY += state.vy * dt;
    if (state.ballY < TOP) {
      state.ballY = TOP;
      state.vy = Math.abs(state.vy);
      state.sounds.push('blop');
    } else if (state.ballY + BALL > BOTTOM) {
      state.ballY = BOTTOM - BALL;
      state.vy = -Math.abs(state.vy);
      state.sounds.push('blop');
    }

    const hits = (paddleY: number): boolean => state.ballY + BALL >= paddleY && state.ballY <= paddleY + PADDLE_H;
    if (state.vx < 0 && state.ballX <= PLAYER_X + PADDLE_W && state.ballX >= PLAYER_X - BALL && hits(state.playerY)) {
      state.ballX = PLAYER_X + PADDLE_W;
      bounceOff(state, state.playerY, 1);
    } else if (state.vx > 0 && state.ballX + BALL >= CPU_X && state.ballX <= CPU_X + PADDLE_W && hits(state.cpuY)) {
      state.ballX = CPU_X - BALL;
      bounceOff(state, state.cpuY, -1);
    }

    if (state.players === 2 && (state.ballX > W || state.ballX < -BALL)) {
      versusPoint(state, state.ballX > W ? 1 : 2);
      return;
    }

    if (state.ballX > W) {
      state.playerPoints += 1;
      state.score += 1;
      state.serveTo = -1;
      state.sounds.push('pickup');
      if (state.playerPoints >= MATCH_POINTS) {
        // Ganhou a partida: outra, mais difícil.
        state.level += 1;
        state.playerPoints = 0;
        state.cpuPoints = 0;
        state.sounds.push('win');
      }
      serve(state);
    } else if (state.ballX < -BALL) {
      state.cpuPoints += 1;
      state.serveTo = 1;
      state.sounds.push('miss');
      if (state.cpuPoints >= MATCH_POINTS) {
        state.over = true;
        state.overTitle = 'A máquina venceu';
        state.overDetail = `${state.score} pontos · chegou à partida ${state.level}`;
        return;
      }
      serve(state);
    }
  },
  draw(ctx, state) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#b8b8b8';
    ctx.fillRect(0, TOP - 2, W, 2);
    ctx.fillRect(0, BOTTOM, W, 2);
    for (let y = TOP + 2; y < BOTTOM; y += 8) ctx.fillRect(W / 2 - 1, y, 2, 4);

    drawText(ctx, String(state.playerPoints), W / 2 - 18, TOP + 4, '#5fd35f', 3, 'center');
    drawText(ctx, String(state.cpuPoints), W / 2 + 18, TOP + 4, '#f0803c', 3, 'center');
    drawText(ctx, state.players === 2 ? 'J1   2 JOGADORES   J2' : `PARTIDA ${state.level}`, W / 2, 1, '#6d6d6d', 1, 'center');

    ctx.fillStyle = '#5fd35f';
    ctx.fillRect(PLAYER_X, Math.round(state.playerY), PADDLE_W, PADDLE_H);
    ctx.fillStyle = '#f0803c';
    ctx.fillRect(CPU_X, Math.round(state.cpuY), PADDLE_W, PADDLE_H);
    if (state.serveIn <= 0 || Math.floor(state.serveIn * 8) % 2 === 0) {
      ctx.fillStyle = '#f4f4f4';
      ctx.fillRect(Math.round(state.ballX), Math.round(state.ballY), BALL, BALL);
    }
  },
});
