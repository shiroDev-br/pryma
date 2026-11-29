/**
 * Tênis (visto de cima, quadra deitada): você na esquerda contra a máquina na direita.
 * A raquete bate sozinha quando a bola chega perto; segurar FOGO na batida manda mais
 * forte, e ↑/↓ na batida escolhem o lado. Contagem de tênis (15/30/40, iguais, vantagem);
 * set até 4 games. Ganhou o set, vem outro com a máquina mais rápida.
 * Dois jogadores: o Jogador 2 fica na direita, com os mesmos comandos; um set só.
 *
 * A bola tem altura (`z`): desenhada subindo na tela, com a sombra no chão.
 */
import { clamp, defineArcadeGame, randomBetween, type ArcadePlayers, type ArcadeState } from '~/utils/games/arcade/types';
import { ramp } from '~/utils/games/arcade/difficulty';
import { drawText } from '~/utils/games/arcade/pixelFont';

const W = 160;
const H = 120;
/** Quadra (linhas de fora). */
const CL = 14;
const CR = 146;
const CT = 26;
const CB = 108;
const NET_X = W / 2;
const NET_H = 5;
const GRAVITY = 130;
const BOUNCE = 0.62;
const PLAYER_SPEED = 86;
/** Alcance da raquete: no chão e na altura. */
const REACH = 12;
const REACH_Z = 20;
const GAMES_TO_WIN = 4;
const POINT_PAUSE = 1.3;
const AUTO_SERVE = 3;

type Side = 'p' | 'c';

interface TennisState extends ArcadeState {
  players: ArcadePlayers;
  px: number;
  py: number;
  cx: number;
  cy: number;
  bx: number;
  by: number;
  bz: number;
  vx: number;
  vy: number;
  vz: number;
  /** Quem bateu por último e quantas vezes a bola quicou desde então. */
  hitter: Side;
  bounces: number;
  /** Bola em jogo (false = esperando o saque ou o fim do ponto). */
  live: boolean;
  server: Side;
  serveWait: number;
  pointPause: number;
  message: string;
  points: [number, number];
  games: [number, number];
  set: number;
  /** Para onde a máquina corre e o erro dela neste lance. */
  cpuTargetX: number;
  cpuTargetY: number;
  /** Animação da raquete (s restantes) de cada um. */
  pSwing: number;
  cSwing: number;
  /** A máquina vai errar esta bola (sorteado na batida sua; menos nos sets altos). */
  cpuWhiff: boolean;
}

const midY = (CT + CB) / 2;

function resetPositions(state: TennisState): void {
  state.px = CL + 6;
  state.py = midY;
  state.cx = CR - 6;
  state.cy = midY;
  state.cpuTargetX = state.cx;
  state.cpuTargetY = state.cy;
  state.live = false;
  // A máquina saca logo; gente (você ou o Jogador 2) tem tempo de se ajeitar.
  state.serveWait = state.server === 'c' && state.players === 1 ? 0.9 : AUTO_SERVE;
  state.bounces = 0;
  state.bz = 10;
  state.vx = state.vy = state.vz = 0;
  // Sacador fora da linha de fundo, do lado do placar (alterna como no tênis).
  const total = state.points[0] + state.points[1];
  const offset = total % 2 === 0 ? 14 : -14;
  if (state.server === 'p') {
    state.px = CL - 4;
    state.py = midY + offset;
  } else {
    state.cx = CR + 4;
    state.cy = midY - offset;
  }
  placeBallOnServer(state);
}

function placeBallOnServer(state: TennisState): void {
  if (state.server === 'p') {
    state.bx = state.px + 3;
    state.by = state.py;
  } else {
    state.bx = state.cx - 3;
    state.by = state.cy;
  }
}

/**
 * Bate a bola de (bx, by, bz) até cair em (tx, ty) em `time` segundos.
 * O tempo curto (batida forte) fica mais rasante.
 */
function launch(state: TennisState, tx: number, ty: number, time: number): void {
  state.vx = (tx - state.bx) / time;
  state.vy = (ty - state.by) / time;
  state.vz = (GRAVITY * time * time) / 2 / time - state.bz / time;
}

function hit(state: TennisState, who: Side, aimY: number, strong: boolean): void {
  const toCpu = who === 'p';
  const depth = randomBetween(0.55, 0.92);
  const tx = toCpu ? NET_X + (CR - NET_X) * depth : NET_X - (NET_X - CL) * depth;
  const half = (CB - CT) / 2 - 4;
  const ty = clamp(midY + aimY * half * randomBetween(0.55, 0.95) + randomBetween(-6, 6), CT + 3, CB - 3);
  const base = randomBetween(1.15, 1.35);
  launch(state, tx, ty, strong ? base * 0.76 : base);
  state.hitter = who;
  state.bounces = 0;
  state.sounds.push(strong ? 'impact' : 'blip');
  if (who === 'p') state.pSwing = 0.18;
  else state.cSwing = 0.18;
  if (who === 'p' && state.players === 1) planCpu(state);
}

/** Simula a bola para saber onde a máquina deve esperar: depois do quique, descendo. */
function planCpu(state: TennisState): void {
  let x = state.bx;
  let y = state.by;
  let z = state.bz;
  let vz = state.vz;
  let bounced = false;
  const step = 1 / 60;
  for (let t = 0; t < 4; t += step) {
    x += state.vx * step;
    y += state.vy * step;
    vz -= GRAVITY * step;
    z += vz * step;
    if (z <= 0) {
      z = 0;
      vz = -vz * BOUNCE;
      bounced = true;
    }
    if ((bounced && vz < 0 && z < 11) || x > CR + 10) break;
  }
  const level = state.set;
  const error = ramp(level, 9, 2, 8);
  state.cpuTargetX = clamp(x + 3, NET_X + 6, W - 4);
  state.cpuTargetY = clamp(y + randomBetween(-error, error), CT - 6, CB + 6);
  state.cpuWhiff = Math.random() < ramp(level, 0.16, 0.03, 8);
}

/** Nome de cada lado no placar: você/máquina, ou J1/J2. */
function sideName(state: TennisState, side: Side): string {
  if (state.players === 2) return side === 'p' ? 'J1' : 'J2';
  return side === 'p' ? 'VOCE' : 'MAQUINA';
}

function callScore(state: TennisState): string {
  const [p, c] = state.points;
  const names = ['0', '15', '30', '40'];
  if (p >= 3 && c >= 3) {
    if (p === c) return 'IGUAIS';
    return `VANT. ${sideName(state, p > c ? 'p' : 'c')}`;
  }
  return `${names[Math.min(p, 3)]} - ${names[Math.min(c, 3)]}`;
}

function awardPoint(state: TennisState, winner: Side, reason: string): void {
  if (!state.live) return;
  state.live = false;
  state.pointPause = POINT_PAUSE;
  const i = winner === 'p' ? 0 : 1;
  state.points[i] += 1;
  const two = state.players === 2;
  if (winner === 'p' && !two) state.score += 1;
  state.sounds.push(winner === 'p' ? 'pickup' : 'miss');

  const [p, c] = state.points;
  const gameWon = (p >= 4 || c >= 4) && Math.abs(p - c) >= 2;
  if (!gameWon) {
    state.message = `${reason}  ${callScore(state)}`;
    return;
  }
  state.games[i] += 1;
  state.points = [0, 0];
  state.server = state.server === 'p' ? 'c' : 'p';
  if (two) {
    state.versusScore = `${state.games[0]} × ${state.games[1]}`;
    state.message = `GAME ${sideName(state, winner)}`;
    if (state.games[i] < GAMES_TO_WIN) return;
    state.over = true;
    state.overTitle = `Jogador ${winner === 'p' ? 1 : 2} venceu o set!`;
    state.overDetail = `Games: Jogador 1 ${state.games[0]} × ${state.games[1]} Jogador 2`;
    state.sounds.push('win');
    return;
  }
  if (winner === 'p') state.score += 5;
  state.message = winner === 'p' ? 'GAME SEU' : 'GAME DA MAQUINA';

  if (state.games[i] < GAMES_TO_WIN) return;
  if (winner === 'c') {
    state.over = true;
    state.overTitle = 'A máquina levou o set';
    state.overDetail = `${state.score} pontos · chegou ao set ${state.set}`;
    return;
  }
  state.score += 20;
  state.set += 1;
  state.games = [0, 0];
  state.server = 'p';
  state.message = `SET SEU! SET ${state.set}`;
  state.sounds.push('win');
}

function inHalf(x: number, y: number, side: Side): boolean {
  if (y < CT || y > CB) return false;
  return side === 'p' ? x >= CL && x < NET_X : x > NET_X && x <= CR;
}

function canReach(state: TennisState, x: number, y: number, who: Side): boolean {
  if (!state.live || state.hitter === who || state.bz > REACH_Z) return false;
  if (who === 'c' && state.players === 1 && state.cpuWhiff) return false;
  // A bola precisa estar vindo e do seu lado (vale bater antes do quique).
  if (who === 'p' ? state.bx > NET_X : state.bx < NET_X) return false;
  return Math.abs(state.bx - x) < REACH && Math.abs(state.by - y) < REACH;
}

export const tennis = defineArcadeGame<TennisState>({
  id: 'tenis',
  title: 'Tênis',
  width: W,
  height: H,
  background: '#2f6b3a',
  hint: {
    keys: 'Setas movem. A raquete bate sozinha: segure OK para bater forte, ↑/↓ na batida mirando. OK saca.',
    touch: 'Joystick move. A raquete bate sozinha; segure FOGO para bater forte. FOGO saca.',
  },
  versus: true,
  create(players) {
    const state: TennisState = {
      players,
      versusScore: players === 2 ? '0 × 0' : undefined,
      score: 0,
      over: false,
      sounds: [],
      px: 0,
      py: 0,
      cx: 0,
      cy: 0,
      bx: 0,
      by: 0,
      bz: 10,
      vx: 0,
      vy: 0,
      vz: 0,
      hitter: 'c',
      bounces: 0,
      live: false,
      server: 'p',
      serveWait: AUTO_SERVE,
      pointPause: 0,
      message: players === 2 ? 'J1 SACA' : 'OK SACA',
      points: [0, 0],
      games: [0, 0],
      set: 1,
      cpuTargetX: 0,
      cpuTargetY: 0,
      pSwing: 0,
      cSwing: 0,
      cpuWhiff: false,
    };
    resetPositions(state);
    return state;
  },
  step(state, dt, input, input2) {
    const two = state.players === 2;
    /** Jogador 2 andando no lado direito (recebendo ou na troca de bola). */
    const moveP2 = () => {
      state.cx = clamp(state.cx + input2.x * PLAYER_SPEED * dt, NET_X + 4, W - 4);
      state.cy = clamp(state.cy + input2.y * PLAYER_SPEED * dt, CT - 8, CB + 8);
    };
    state.pSwing = Math.max(0, state.pSwing - dt);
    state.cSwing = Math.max(0, state.cSwing - dt);

    if (state.pointPause > 0) {
      state.pointPause -= dt;
      // A bola segue caindo depois do ponto (fica no chão, sem regra).
      state.bx += state.vx * dt;
      state.by += state.vy * dt;
      state.vz -= GRAVITY * dt;
      state.bz = Math.max(0, state.bz + state.vz * dt);
      if (state.bz === 0) {
        state.vz = Math.abs(state.vz) * BOUNCE;
        state.vx *= 0.8;
        state.vy *= 0.8;
      }
      if (state.pointPause <= 0 && !state.over) {
        state.message = '';
        resetPositions(state);
      }
      return;
    }

    // Espera do saque: o sacador fica parado na linha.
    if (!state.live) {
      if (state.server === 'p') {
        state.py = clamp(state.py + input.y * PLAYER_SPEED * dt, CT, CB);
        placeBallOnServer(state);
        if (two) moveP2();
        state.serveWait -= dt;
        if (input.firePressed || state.serveWait <= 0) {
          state.live = true;
          state.message = '';
          hit(state, 'p', input.y || (Math.random() < 0.5 ? -1 : 1), input.fire);
        }
      } else if (two) {
        // Jogador 2 saca: igual ao Jogador 1, do outro lado.
        state.cy = clamp(state.cy + input2.y * PLAYER_SPEED * dt, CT, CB);
        placeBallOnServer(state);
        state.px = clamp(state.px + input.x * PLAYER_SPEED * dt, 4, NET_X - 4);
        state.py = clamp(state.py + input.y * PLAYER_SPEED * dt, CT - 8, CB + 8);
        state.serveWait -= dt;
        if (input2.firePressed || state.serveWait <= 0) {
          state.live = true;
          state.message = '';
          hit(state, 'c', input2.y || (Math.random() < 0.5 ? -1 : 1), input2.fire);
        }
      } else {
        state.serveWait -= dt;
        state.px = clamp(state.px + input.x * PLAYER_SPEED * dt, 4, NET_X - 4);
        state.py = clamp(state.py + input.y * PLAYER_SPEED * dt, CT - 8, CB + 8);
        if (state.serveWait <= 0) {
          state.live = true;
          state.message = '';
          hit(state, 'c', Math.random() < 0.5 ? -1 : 1, Math.random() < ramp(state.set, 0.1, 0.5, 8));
        }
      }
      return;
    }

    // Você.
    state.px = clamp(state.px + input.x * PLAYER_SPEED * dt, 4, NET_X - 4);
    state.py = clamp(state.py + input.y * PLAYER_SPEED * dt, CT - 8, CB + 8);

    if (two) {
      moveP2();
    } else {
      // Máquina: corre até onde a bola vai estar; com a bola indo embora, volta ao fundo.
      const cpuSpeed = ramp(state.set, 46, 80, 8);
      const tx = state.hitter === 'p' ? state.cpuTargetX : CR - 4;
      const ty = state.hitter === 'p' ? state.cpuTargetY : midY + (state.by - midY) * 0.4;
      const move = cpuSpeed * dt;
      state.cx = clamp(state.cx + clamp(tx - state.cx, -move, move), NET_X + 4, W - 4);
      state.cy = clamp(state.cy + clamp(ty - state.cy, -move, move), CT - 8, CB + 8);
    }

    // Bola.
    const prevX = state.bx;
    state.bx += state.vx * dt;
    state.by += state.vy * dt;
    state.vz -= GRAVITY * dt;
    state.bz += state.vz * dt;

    // Rede.
    const crossed = (prevX - NET_X) * (state.bx - NET_X) < 0;
    if (crossed && state.bz < NET_H && state.by > CT - 2 && state.by < CB + 2) {
      state.bx = prevX;
      state.vx *= -0.2;
      state.vy *= 0.3;
      state.sounds.push('blop');
      awardPoint(state, state.hitter === 'p' ? 'c' : 'p', 'REDE');
      return;
    }

    if (state.bz <= 0) {
      state.bz = 0;
      state.vz = -state.vz * BOUNCE;
      state.sounds.push('blop');
      const receiver: Side = state.hitter === 'p' ? 'c' : 'p';
      if (state.bounces === 0) {
        if (!inHalf(state.bx, state.by, receiver)) {
          awardPoint(state, receiver, 'FORA');
          return;
        }
        state.bounces = 1;
      } else {
        awardPoint(state, state.hitter, 'PONTO');
        return;
      }
    }

    // Passou de vez (quicou certo e ninguém pegou).
    if (state.bx < -4 || state.bx > W + 4 || state.by < 4 || state.by > H + 4) {
      const receiver: Side = state.hitter === 'p' ? 'c' : 'p';
      awardPoint(state, state.bounces > 0 ? state.hitter : receiver, state.bounces > 0 ? 'PONTO' : 'FORA');
      return;
    }

    if (canReach(state, state.px, state.py, 'p')) {
      hit(state, 'p', input.y || (Math.random() - 0.5), input.fire);
    } else if (two && canReach(state, state.cx, state.cy, 'c')) {
      hit(state, 'c', input2.y || (Math.random() - 0.5), input2.fire);
    } else if (canReach(state, state.cx, state.cy, 'c')) {
      // Joga para longe de você e bate forte mais vezes nos sets altos.
      const aim = state.py < midY ? 1 : -1;
      hit(state, 'c', Math.random() < 0.7 ? aim : -aim, Math.random() < ramp(state.set, 0.08, 0.5, 8));
    }
  },
  draw(ctx, state) {
    // Grama em faixas, quadra e linhas.
    for (let x = 0; x < W; x += 10) {
      ctx.fillStyle = (x / 10) % 2 === 0 ? '#2f6b3a' : '#2a6234';
      ctx.fillRect(x, 0, 10, H);
    }
    ctx.fillStyle = '#3a7d45';
    ctx.fillRect(CL, CT, CR - CL, CB - CT);
    ctx.fillStyle = '#e8eee4';
    ctx.fillRect(CL, CT, CR - CL, 1);
    ctx.fillRect(CL, CB, CR - CL + 1, 1);
    ctx.fillRect(CL, CT, 1, CB - CT);
    ctx.fillRect(CR, CT, 1, CB - CT);
    // Linhas de saque.
    const service = 30;
    ctx.fillRect(NET_X - service, CT + 8, 1, CB - CT - 16);
    ctx.fillRect(NET_X + service, CT + 8, 1, CB - CT - 16);
    ctx.fillRect(NET_X - service, midY, service * 2, 1);
    ctx.fillRect(CL, CT + 8, CR - CL, 1);
    ctx.fillRect(CL, CB - 8, CR - CL, 1);

    // Rede (com o poste) e a sombra dela.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(NET_X + 1, CT - 2, 2, CB - CT + 4);
    ctx.fillStyle = '#d8d8d8';
    ctx.fillRect(NET_X - 1, CT - 4, 2, CB - CT + 6);
    ctx.fillStyle = '#7a7a7a';
    for (let y = CT - 2; y < CB + 2; y += 3) ctx.fillRect(NET_X - 1, y, 2, 1);

    drawPlayer(ctx, state.px, state.py, '#ffd23a', '#2a5ad0', 1, state.pSwing);
    drawPlayer(ctx, state.cx, state.cy, '#ff6a3a', '#f4f4f4', -1, state.cSwing);

    // Bola: sombra no chão, bola na altura.
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(Math.round(state.bx - 1), Math.round(state.by), 3, 2);
    ctx.fillStyle = '#e6ff4a';
    ctx.fillRect(Math.round(state.bx - 1), Math.round(state.by - state.bz - 2), 3, 3);

    // Placar.
    ctx.fillStyle = '#123a1c';
    ctx.fillRect(0, 0, W, 14);
    drawText(ctx, `${sideName(state, 'p')} ${state.games[0]}`, 4, 2, '#ffd23a', 1);
    drawText(ctx, `${state.games[1]} ${sideName(state, 'c')}`, W - 4, 2, '#ff8a5a', 1, 'right');
    drawText(ctx, state.players === 2 ? 'SET' : `SET ${state.set}`, W / 2, 2, '#b8d8b8', 1, 'center');
    const serving = state.players === 2 ? `${sideName(state, state.server)} SACA` : state.server === 'p' ? 'OK SACA' : '';
    const line = state.message || (state.live || !serving ? callScore(state) : serving);
    drawText(ctx, line, W / 2, 8, '#ffffff', 1, 'center');
  },
});

/** Jogador visto de cima: cabeça, ombros e a raquete do lado da rede. */
function drawPlayer(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  shirt: string,
  shorts: string,
  facing: 1 | -1,
  swing: number,
): void {
  const rx = Math.round(x);
  const ry = Math.round(y);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(rx - 3, ry + 2, 7, 2);
  ctx.fillStyle = shorts;
  ctx.fillRect(rx - 2, ry - 1, 5, 3);
  ctx.fillStyle = shirt;
  ctx.fillRect(rx - 3, ry - 6, 7, 5);
  ctx.fillStyle = '#f0c090';
  ctx.fillRect(rx - 1, ry - 9, 3, 3);
  // Raquete: parada ao lado; na batida, varre para a frente.
  const reach = swing > 0 ? 5 : 3;
  const up = swing > 0 ? -2 : 2;
  const handX = rx + facing * reach;
  ctx.fillStyle = '#a06a3a';
  ctx.fillRect(Math.min(rx + facing * 3, handX), ry - 4 + up, Math.abs(handX - (rx + facing * 3)) + 1, 1);
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(handX + (facing > 0 ? 0 : -2), ry - 7 + up, 3, 4);
}
