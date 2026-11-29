/**
 * Estado e física comum do Robô Bravo. Medidas tiradas do Mega Man do NES
 * (convertidas de px/quadro a 60 Hz para px/s): andar 1,375 → 82; pulo 5 → 300;
 * gravidade 0,25 → 900; queda máxima 7 → 420; tiro 4 → 240.
 */
import type { ArcadeState } from '~/utils/games/arcade/types';
import { ROWS, T, Tile, type BossId, type BossKey, type EnemyKind, type ItemKind, type StageDef } from '~/utils/games/robo/levels';

export const W = 256;
export const H = ROWS * T;
export const WALK = 82;
export const JUMP = 300;
export const GRAVITY = 900;
export const MAX_FALL = 420;
export const CLIMB = 78;
export const SHOT_SPEED = 240;
export const MAX_HP = 28;
export const PW = 14;
export const PH = 22;

export type WeaponId = 'bravo' | BossId;
export type Mode = 'story' | 'select' | 'bossCard' | 'ready' | 'play' | 'bossIntro' | 'boss' | 'won' | 'dead';

/** Cena da história: ilustração + até quatro linhas que aparecem letra a letra. */
export type Scene = 'cidade' | 'vilao' | 'laboratorio' | 'bravo' | 'fortaleza' | 'queda' | 'amanhecer' | 'vassoura';
export interface StoryPanel {
  scene: Scene;
  lines: string[];
}
export interface Story {
  panels: StoryPanel[];
  index: number;
  /** Letras já escritas do quadro atual. */
  chars: number;
  /** O que vem depois: escolher chefe, ir à fortaleza ou terminar o jogo. */
  after: 'select' | 'fortaleza' | 'fim';
}

export const BOSS_ORDER: readonly BossId[] = ['tocha', 'geada', 'faisca', 'serra'];
export const BOSS_NAME: Record<BossKey, string> = { tocha: 'TOCHA', geada: 'GEADA', faisca: 'FAISCA', serra: 'SERRA', vulto: 'DR. VULTO' };
export const STAGE_NAME: Record<BossKey, string> = { tocha: 'FUNDICAO', geada: 'GELEIRA', faisca: 'USINA', serra: 'SERRARIA', vulto: 'FORTALEZA' };
export const WEAPON_NAME: Record<WeaponId, string> = { bravo: 'CANHAO', tocha: 'FOGO', geada: 'GELO', faisca: 'RAIO', serra: 'LAMINA' };
/** Quem é fraco a quê (o ciclo de fraquezas, como na série). */
export const WEAKNESS: Record<BossId, WeaponId> = { tocha: 'geada', geada: 'faisca', faisca: 'serra', serra: 'tocha' };
/** Cor do robô com cada arma (no NES a roupa troca de cor). */
export const WEAPON_COLORS: Record<WeaponId, [string, string]> = {
  bravo: ['#2a6ae8', '#5ad0ff'],
  tocha: ['#d83a2a', '#ffb048'],
  geada: ['#3a7ac8', '#dff0ff'],
  faisca: ['#a89018', '#fff07a'],
  serra: ['#6a5a3a', '#e8c890'],
};

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Body extends Box {
  vx: number;
  vy: number;
  onGround: boolean;
}

export interface Player extends Body {
  facing: 1 | -1;
  climbing: boolean;
  hp: number;
  invulnerable: number;
  hurtFor: number;
  shootFor: number;
  runClock: number;
  /** Segurando ← → na escada: solta depois de um tempo. */
  letGoFor: number;
  /** Índice do elevador em que está em pé (-1 = nenhum). */
  onLift: number;
  /** Casa embaixo dos pés no último passo (gelo, esteira). */
  surface: Tile;
  /** Segurando OK com o canhão: carga do tiro grande (s). */
  charge: number;
  /** Clarão na boca do canhão (s). */
  muzzle: number;
}

/** Elevador em movimento (a partir de um `LiftDef` da fase). */
export interface Lift extends Box {
  baseX: number;
  baseY: number;
  range: number;
  speed: number;
  axis: 'x' | 'y';
  clock: number;
  dx: number;
  dy: number;
}

/** Faísca, fumaça, brasa, floco, lasca: só enfeite, some sozinha. */
export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
  gravity: number;
}

export interface Shot extends Box {
  vx: number;
  vy: number;
  weapon: WeaponId | 'enemy';
  damage: number;
  life: number;
  pierce: boolean;
  /** Lâmina: volta para quem atirou. */
  returning?: boolean;
  /** Ricocheteou num capacete fechado: não fere mais. */
  dead?: boolean;
  /** Bomba: cai com a gravidade. */
  gravity?: boolean;
  /** Tiro carregado do canhão (grande, com rastro). */
  charged?: boolean;
}

export interface Enemy extends Body {
  spawn: number;
  kind: EnemyKind;
  hp: number;
  clock: number;
  phase: number;
  facing: 1 | -1;
  frozen: number;
  fired: boolean;
  /** Pisca branco ao tomar tiro e não morrer. */
  flash: number;
}

export interface Boss extends Body {
  id: BossKey;
  hp: number;
  facing: 1 | -1;
  invulnerable: number;
  clock: number;
  action: number;
  actionFor: number;
  fired: boolean;
}

export interface Pickup extends Box {
  kind: ItemKind | 'arma';
  vy: number;
  life: number;
  /** Item do mapa (índice) — some de vez depois de pego. */
  mapIndex: number;
}

export interface Pop {
  x: number;
  y: number;
  age: number;
  big: boolean;
}

export interface RoboState extends ArcadeState {
  mode: Mode;
  modeFor: number;
  story: Story | null;
  /** Tremor da tela (segundos que faltam). */
  shake: number;
  /** Vida a encher, um traço por vez (como no NES). */
  refill: number;
  refillIn: number;
  /** Fortaleza liberada (os quatro vencidos). */
  fortress: boolean;
  /** Chefe do cartão de apresentação (o próximo a enfrentar). */
  card: BossKey;
  /** Tempo da fase (os blocos que somem seguem este relógio). */
  clock: number;
  lifts: Lift[];
  particles: Particle[];
  /** Clarão branco na tela (acerto na fraqueza). */
  flash: number;
  cursor: number;
  beaten: BossId[];
  stage: StageDef;
  player: Player;
  shots: Shot[];
  enemyShots: Shot[];
  enemies: Enemy[];
  spawnState: ('idle' | 'live' | 'gone')[];
  taken: boolean[];
  pickups: Pickup[];
  boss: Boss | null;
  camX: number;
  lives: number;
  weapon: WeaponId;
  ammo: Record<BossId, number>;
  reachedCheckpoint: boolean;
  inBossRoom: boolean;
  prevX: number;
  prevY: number;
  banner: { text: string; age: number } | null;
  pops: Pop[];
}

/* ── Casas ────────────────────────────────────────────────────────────── */

export function tileAt(state: RoboState, col: number, row: number): Tile {
  const stage = state.stage;
  if (col < 0 || col >= stage.cols) return Tile.Solid;
  if (row < 0 || row >= ROWS) return Tile.Empty;
  return stage.tiles[row * stage.cols + col] as Tile;
}

/** Cada grupo de blocos fica 2 de cada 3 tempos à mostra, um depois do outro. */
export const YOKU_STEP = 1.2;

export function yokuPhase(state: RoboState, col: number, row: number): number {
  const group = state.stage.yoku[row * state.stage.cols + col] ?? 0;
  return (((Math.floor(state.clock / YOKU_STEP) - group) % 3) + 3) % 3;
}

/** Sólido para quem anda: parede, esteira, gelo, bloco à mostra e o portão na luta. */
export function isSolid(state: RoboState, col: number, row: number): boolean {
  const tile = tileAt(state, col, row);
  switch (tile) {
    case Tile.Solid:
    case Tile.ConveyorL:
    case Tile.ConveyorR:
    case Tile.Ice:
      return true;
    case Tile.Door:
      return state.inBossRoom;
    case Tile.Yoku:
      return yokuPhase(state, col, row) < 2;
    default:
      return false;
  }
}

export function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function moveX(state: RoboState, body: Body, dx: number): boolean {
  body.x += dx;
  const top = Math.floor(body.y / T);
  const bottom = Math.floor((body.y + body.h - 0.01) / T);
  const col = Math.floor((dx > 0 ? body.x + body.w - 0.01 : body.x) / T);
  for (let row = top; row <= bottom; row += 1) {
    if (!isSolid(state, col, row)) continue;
    body.x = dx > 0 ? col * T - body.w : (col + 1) * T;
    body.vx = 0;
    return true;
  }
  return false;
}

/** Topo de escada também segura (anda-se por cima dela), menos para quem desce. */
export function moveY(state: RoboState, body: Body, dy: number, ladderTops = true): void {
  const before = body.y + body.h;
  body.y += dy;
  const left = Math.floor(body.x / T);
  const right = Math.floor((body.x + body.w - 0.01) / T);
  if (dy > 0) {
    const row = Math.floor((body.y + body.h - 0.01) / T);
    for (let col = left; col <= right; col += 1) {
      const tile = tileAt(state, col, row);
      const ladderTop = ladderTops && tile === Tile.Ladder && tileAt(state, col, row - 1) !== Tile.Ladder && before <= row * T + 0.5;
      if (isSolid(state, col, row) || ladderTop) {
        body.y = row * T - body.h;
        body.vy = 0;
        body.onGround = true;
        return;
      }
    }
  } else if (dy < 0) {
    const row = Math.floor(body.y / T);
    for (let col = left; col <= right; col += 1) {
      if (!isSolid(state, col, row)) continue;
      body.y = (row + 1) * T;
      body.vy = 0;
      return;
    }
  }
}

/** Anda o corpo com gravidade em passos curtos (sem atravessar casa num quadro longo). */
export function fall(state: RoboState, body: Body, dt: number, ladderTops = true): void {
  body.vy = Math.min(MAX_FALL, body.vy + GRAVITY * dt);
  const steps = Math.max(1, Math.ceil((Math.max(Math.abs(body.vx), Math.abs(body.vy)) * dt) / 4));
  body.onGround = false;
  for (let i = 0; i < steps; i += 1) {
    moveX(state, body, (body.vx * dt) / steps);
    moveY(state, body, (body.vy * dt) / steps, ladderTops);
  }
  if (!body.onGround && body.vy >= 0) {
    // Encostado no chão sem cair: continua no chão.
    const probe = { ...body, y: body.y + 0.5 };
    const row = Math.floor((probe.y + probe.h) / T);
    const left = Math.floor(body.x / T);
    const right = Math.floor((body.x + body.w - 0.01) / T);
    for (let col = left; col <= right; col += 1) {
      const tile = tileAt(state, col, row);
      const exact = Math.abs(body.y + body.h - row * T) < 0.6;
      if (exact && (isSolid(state, col, row) || (ladderTops && tile === Tile.Ladder && tileAt(state, col, row - 1) !== Tile.Ladder))) {
        body.onGround = true;
      }
    }
  }
}

export function groundBelow(state: RoboState, x: number, fromY: number): number {
  const col = Math.floor(x / T);
  for (let row = Math.max(0, Math.floor(fromY / T)); row < ROWS; row += 1) if (isSolid(state, col, row)) return row * T;
  return H + T;
}
