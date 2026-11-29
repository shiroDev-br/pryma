/**
 * Combat (tanques): você contra o tanque da máquina num campo com barreiras.
 * Um tiro de cada vez; tanque acertado gira sem controle. Quem acertar mais em 2 minutos vence.
 * Dois jogadores: o Jogador 2 pilota o tanque laranja, com os mesmos comandos.
 */
import {
  defineArcadeGame,
  drawSprite,
  overlaps,
  randomBetween,
  type ArcadeInput,
  type ArcadePlayers,
  type ArcadeState,
  type Box,
} from '~/utils/games/arcade/types';
import { ramp } from '~/utils/games/arcade/difficulty';
import { drawText } from '~/utils/games/arcade/pixelFont';

const W = 160;
const H = 120;
const TOP = 10;
const BORDER = 4;
const MATCH_SECONDS = 120;
const DIRECTIONS = 16;
const TURN_SPEED = 2.8;
const FORWARD = 30;
const BACKWARD = 18;
const CPU_FORWARD = 26;
const BULLET_SPEED = 88;
const BULLET_LIFE = 1.5;
const SPIN_TIME = 0.8;
const TANK_RADIUS = 4;
const PLAYER_COLOR = '#5fd35f';
const CPU_COLOR = '#f0803c';

const WALLS: Box[] = [
  { x: 0, y: TOP, w: W, h: BORDER },
  { x: 0, y: H - BORDER, w: W, h: BORDER },
  { x: 0, y: TOP, w: BORDER, h: H - TOP },
  { x: W - BORDER, y: TOP, w: BORDER, h: H - TOP },
  { x: 34, y: 30, w: 5, h: 22 },
  { x: 121, y: 30, w: 5, h: 22 },
  { x: 34, y: 78, w: 5, h: 22 },
  { x: 121, y: 78, w: 5, h: 22 },
  { x: 74, y: 54, w: 12, h: 22 },
  { x: 58, y: 26, w: 44, h: 5 },
  { x: 58, y: 99, w: 44, h: 5 },
];

const spriteRows: string[][] = [];

/** Tanque desenhado na direção: cada pixel é girado de volta e testado contra esteiras, casco e cano. */
function tankSprite(direction: number): string[] {
  const cached = spriteRows[direction];
  if (cached) return cached;
  const angle = (direction / DIRECTIONS) * Math.PI * 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const rows: string[] = [];
  for (let y = 0; y < 11; y += 1) {
    let line = '';
    for (let x = 0; x < 11; x += 1) {
      const px = x - 5;
      const py = y - 5;
      const lx = px * cos + py * sin;
      const ly = -px * sin + py * cos;
      const tread = Math.abs(lx) <= 3.9 && Math.abs(ly) >= 2 && Math.abs(ly) <= 4.1;
      const hull = Math.abs(lx) <= 2.6 && Math.abs(ly) < 2.2;
      const barrel = lx >= 0 && lx <= 5.4 && Math.abs(ly) <= 0.6;
      line += tread || hull || barrel ? '#' : '.';
    }
    rows.push(line);
  }
  spriteRows[direction] = rows;
  return rows;
}

interface Tank {
  x: number;
  y: number;
  angle: number;
  spin: number;
  bullet: { x: number; y: number; vx: number; vy: number; life: number } | null;
}

interface CombatState extends ArcadeState {
  players: ArcadePlayers;
  player: Tank;
  cpu: Tank;
  playerHits: number;
  cpuHits: number;
  timeLeft: number;
  cpuThinkIn: number;
  cpuTarget: number;
  cpuGo: boolean;
  cpuBlocked: boolean;
}

function snapped(angle: number): number {
  const step = (Math.PI * 2) / DIRECTIONS;
  return Math.round(angle / step) * step;
}

function directionIndex(angle: number): number {
  const step = (Math.PI * 2) / DIRECTIONS;
  return ((Math.round(angle / step) % DIRECTIONS) + DIRECTIONS) % DIRECTIONS;
}

function blocked(x: number, y: number, radius: number): boolean {
  const box = { x: x - radius, y: y - radius, w: radius * 2, h: radius * 2 };
  return WALLS.some((wall) => overlaps(box, wall));
}

/** Anda; se bater, fica onde estava. */
function drive(tank: Tank, distance: number): boolean {
  const angle = snapped(tank.angle);
  const nx = tank.x + Math.cos(angle) * distance;
  const ny = tank.y + Math.sin(angle) * distance;
  if (blocked(nx, ny, TANK_RADIUS)) return false;
  tank.x = nx;
  tank.y = ny;
  return true;
}

function shoot(state: CombatState, tank: Tank): void {
  if (tank.bullet || tank.spin > 0) return;
  const angle = snapped(tank.angle);
  tank.bullet = {
    x: tank.x + Math.cos(angle) * 6,
    y: tank.y + Math.sin(angle) * 6,
    vx: Math.cos(angle) * BULLET_SPEED,
    vy: Math.sin(angle) * BULLET_SPEED,
    life: BULLET_LIFE,
  };
  state.sounds.push('shot');
}

function clearShot(ax: number, ay: number, bx: number, by: number): boolean {
  const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 3);
  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    if (blocked(ax + (bx - ax) * t, ay + (by - ay) * t, 0.5)) return false;
  }
  return true;
}

function angleGap(from: number, to: number): number {
  let gap = (to - from) % (Math.PI * 2);
  if (gap > Math.PI) gap -= Math.PI * 2;
  if (gap < -Math.PI) gap += Math.PI * 2;
  return gap;
}

/** Tiro anda; acertou o outro tanque, ele gira e o atirador marca ponto. */
function moveBullet(state: CombatState, shooter: Tank, target: Tank, dt: number): boolean {
  const bullet = shooter.bullet;
  if (!bullet) return false;
  bullet.x += bullet.vx * dt;
  bullet.y += bullet.vy * dt;
  bullet.life -= dt;
  if (bullet.life <= 0 || blocked(bullet.x, bullet.y, 0.5)) {
    shooter.bullet = null;
    return false;
  }
  if (target.spin <= 0 && Math.hypot(bullet.x - target.x, bullet.y - target.y) < TANK_RADIUS + 0.5) {
    shooter.bullet = null;
    target.spin = SPIN_TIME;
    target.bullet = null;
    state.sounds.push('boom');
    return true;
  }
  return false;
}

/** Tanque guiado por um jogador: ← → giram, ↑ anda, ↓ dá ré, Fogo atira. */
function driveByHand(state: CombatState, tank: Tank, input: ArcadeInput, dt: number): void {
  if (tank.spin > 0) return;
  tank.angle += input.x * TURN_SPEED * dt;
  if (input.y < 0) drive(tank, FORWARD * dt);
  else if (input.y > 0) drive(tank, -BACKWARD * dt);
  if (input.firePressed || input.fire) shoot(state, tank);
}

export const combat = defineArcadeGame<CombatState>({
  id: 'combat',
  title: 'Combat',
  width: W,
  height: H,
  background: '#a8a050',
  scoreLabel: 'Acertos',
  hint: {
    keys: '← → giram · ↑ anda · ↓ dá ré · OK atira. Dois minutos: quem acertar mais vence.',
    touch: 'Joystick gira, anda e dá ré · FOGO atira. Dois minutos de partida.',
  },
  versus: true,
  create(players) {
    return {
      players,
      versusScore: players === 2 ? '0 × 0' : undefined,
      score: 0,
      over: false,
      sounds: [],
      player: { x: 16, y: 65, angle: 0, spin: 0, bullet: null },
      cpu: { x: W - 16, y: 65, angle: Math.PI, spin: 0, bullet: null },
      playerHits: 0,
      cpuHits: 0,
      timeLeft: MATCH_SECONDS,
      cpuThinkIn: 0.6,
      cpuTarget: Math.PI,
      cpuGo: false,
      cpuBlocked: false,
    };
  },
  step(state, dt, input, input2) {
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      state.over = true;
      if (state.players === 2) {
        const [one, two] = [state.playerHits, state.cpuHits];
        state.overTitle = one === two ? 'Empate' : `Jogador ${one > two ? 1 : 2} venceu!`;
        state.overDetail = `Jogador 1 ${one} × ${two} Jogador 2`;
        return;
      }
      state.overTitle =
        state.playerHits > state.cpuHits ? 'Você venceu!' : state.playerHits < state.cpuHits ? 'A máquina venceu' : 'Empate';
      state.overDetail = `Você ${state.playerHits} × ${state.cpuHits} máquina`;
      return;
    }

    const { player, cpu } = state;
    // A máquina começa distraída e chega ao melhor dela no fim da partida (nível 1 → 10).
    const level = 1 + ((MATCH_SECONDS - state.timeLeft) / MATCH_SECONDS) * 9;
    for (const tank of [player, cpu]) {
      if (tank.spin > 0) {
        tank.spin -= dt;
        tank.angle += 14 * dt;
        // Empurrado pelo tiro, se houver espaço.
        drive(tank, -12 * dt);
      }
    }

    driveByHand(state, player, input, dt);
    if (state.players === 2) driveByHand(state, cpu, input2, dt);

    // Máquina: mira quando te vê; sem linha de tiro, procura caminho.
    if (state.players === 1 && cpu.spin <= 0) {
      state.cpuThinkIn -= dt;
      if (state.cpuThinkIn <= 0) {
        state.cpuThinkIn = randomBetween(0.2, 0.45) * ramp(level, 2.4, 1);
        const direct = Math.atan2(player.y - cpu.y, player.x - cpu.x);
        const distance = Math.hypot(player.x - cpu.x, player.y - cpu.y);
        if (clearShot(cpu.x, cpu.y, player.x, player.y)) {
          const miss = ramp(level, 0.6, 0.15);
          state.cpuTarget = direct + randomBetween(-miss, miss);
          state.cpuGo = distance > 45;
        } else if (state.cpuBlocked || Math.random() < 0.15) {
          state.cpuTarget = direct + randomBetween(-1.8, 1.8);
          state.cpuGo = true;
          state.cpuBlocked = false;
        } else {
          state.cpuTarget = direct + randomBetween(-0.6, 0.6);
          state.cpuGo = true;
        }
      }
      const gap = angleGap(cpu.angle, state.cpuTarget);
      const turn = Math.min(Math.abs(gap), TURN_SPEED * ramp(level, 0.5, 0.85) * dt);
      cpu.angle += Math.sign(gap) * turn;
      if (state.cpuGo && Math.abs(gap) < 0.8 && !drive(cpu, CPU_FORWARD * ramp(level, 0.7, 1) * dt)) state.cpuBlocked = true;
      const aim = angleGap(snapped(cpu.angle), Math.atan2(player.y - cpu.y, player.x - cpu.x));
      if (Math.abs(aim) < ramp(level, 0.1, 0.22) && clearShot(cpu.x, cpu.y, player.x, player.y) && player.spin <= 0) shoot(state, cpu);
    }

    if (moveBullet(state, player, cpu, dt)) {
      state.playerHits += 1;
      state.score = state.playerHits;
    }
    if (moveBullet(state, cpu, player, dt)) state.cpuHits += 1;
    if (state.players === 2) {
      state.score = 0;
      state.versusScore = `${state.playerHits} × ${state.cpuHits}`;
    }
  },
  draw(ctx, state, now) {
    ctx.fillStyle = '#a8a050';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#7a3a1a';
    for (const wall of WALLS) ctx.fillRect(wall.x, wall.y, wall.w, wall.h);

    for (const [tank, color] of [[state.player, PLAYER_COLOR], [state.cpu, CPU_COLOR]] as const) {
      if (tank.spin > 0 && Math.floor(now / 60) % 2 === 0) continue;
      drawSprite(ctx, tankSprite(directionIndex(tank.angle)), tank.x - 5, tank.y - 5, color);
      if (tank.bullet) {
        ctx.fillStyle = color;
        ctx.fillRect(Math.round(tank.bullet.x) - 1, Math.round(tank.bullet.y) - 1, 2, 2);
      }
    }

    drawText(ctx, String(state.playerHits), 30, 2, PLAYER_COLOR, 1, 'center');
    drawText(ctx, String(state.cpuHits), W - 30, 2, CPU_COLOR, 1, 'center');
    const seconds = Math.ceil(state.timeLeft);
    drawText(ctx, `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`, W / 2, 2, '#2a2a10', 1, 'center');
  },
});
