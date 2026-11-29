/**
 * O Robô Bravo: andar, pular (o pulo do NES, que corta ao soltar), escada, armas,
 * tiro carregado (segure OK com o canhão), dano e morte.
 */
import type { ArcadeInput } from '~/utils/games/arcade/types';
import { T, Tile } from '~/utils/games/robo/levels';
import { applyConveyor, landOnLifts, surfaceUnder } from '~/utils/games/robo/mechanics';
import { chargeGlow, FX_COLORS, puff, sparks } from '~/utils/games/robo/fx';
import {
  BOSS_ORDER,
  CLIMB,
  fall,
  JUMP,
  MAX_HP,
  moveY,
  PH,
  PW,
  SHOT_SPEED,
  tileAt,
  WALK,
  WEAPON_NAME,
  type Player,
  type RoboState,
  type WeaponId,
} from '~/utils/games/robo/state';

const INVULNERABLE = 1.4;
const HURT_SECONDS = 0.35;
const LET_GO_SECONDS = 0.25;
/** Segurando OK: meio carregado e carregado (como o canhão do NES a partir do 4). */
export const CHARGE_HALF = 0.5;
export const CHARGE_FULL = 1.1;
/** No gelo a velocidade chega aos poucos (e para aos poucos). */
const ICE_GRIP = 2.6;
/** Quantos tiros de cada arma cabem na tela e quanto gastam. */
const WEAPON = {
  bravo: { max: 3, cost: 0 },
  tocha: { max: 1, cost: 2 },
  geada: { max: 2, cost: 1 },
  faisca: { max: 1, cost: 2 },
  serra: { max: 1, cost: 2 },
} as const;

export function newPlayer(x: number, y: number): Player {
  return {
    x, y, w: PW, h: PH, vx: 0, vy: 0, onGround: false, facing: 1, climbing: false, hp: MAX_HP,
    invulnerable: 0, hurtFor: 0, shootFor: 0, runClock: 0, letGoFor: 0, onLift: -1, surface: Tile.Empty,
    charge: 0, muzzle: 0,
  };
}

function ladderAt(state: RoboState, x: number, y: number): number | null {
  const col = Math.floor(x / T);
  return tileAt(state, col, Math.floor(y / T)) === Tile.Ladder ? col : null;
}

export function hurt(state: RoboState, damage: number): void {
  const p = state.player;
  if (p.invulnerable > 0 || state.mode === 'dead') return;
  p.hp -= damage;
  p.charge = 0;
  state.sounds.push('ouch');
  sparks(state, p.x + PW / 2, p.y + PH / 2, ['#ffffff', '#ffe9a0'], 8, 90);
  if (p.hp <= 0) {
    die(state);
    return;
  }
  p.invulnerable = INVULNERABLE;
  p.hurtFor = HURT_SECONDS;
  p.climbing = false;
  p.vx = -p.facing * 40;
  p.vy = Math.min(p.vy, 0);
}

export function die(state: RoboState): void {
  const p = state.player;
  p.hp = 0;
  state.mode = 'dead';
  state.modeFor = 2.4;
  state.sounds.push('death');
  state.shake = 0.4;
  // A explosão em anel do robô.
  state.pops.push({ x: p.x + PW / 2, y: p.y + PH / 2, age: 0, big: true });
}

function fire(state: RoboState, chargeLevel: 0 | 1 | 2): void {
  const p = state.player;
  const weapon = state.weapon;
  const spec = WEAPON[weapon];
  // O tiro carregado sai mesmo com os três pequenos na tela.
  if (chargeLevel === 0 && state.shots.filter((shot) => shot.weapon === weapon).length >= spec.max) return;
  if (weapon !== 'bravo') {
    if (state.ammo[weapon] < spec.cost) return;
    state.ammo[weapon] -= spec.cost;
  }
  const x = p.facing > 0 ? p.x + PW + 2 : p.x - 6;
  const y = p.y + 10;
  const dir = p.facing;
  p.shootFor = 0.3;
  p.muzzle = chargeLevel ? 0.12 : 0.07;
  state.sounds.push(chargeLevel === 2 ? 'impact' : weapon === 'bravo' ? 'shot' : 'laser');
  switch (weapon) {
    case 'bravo':
      if (chargeLevel === 2) {
        // Tiro carregado: grande, atravessa os pequenos e tira 3.
        state.shots.push({ x: x - 4, y: y - 6, w: 16, h: 14, vx: dir * 260, vy: 0, weapon, damage: 3, life: 2, pierce: true, charged: true });
        sparks(state, x, y + 1, FX_COLORS.bravo, 10, 140);
      } else if (chargeLevel === 1) {
        state.shots.push({ x: x - 2, y: y - 3, w: 9, h: 8, vx: dir * 250, vy: 0, weapon, damage: 2, life: 2, pierce: false });
      } else {
        state.shots.push({ x, y, w: 5, h: 4, vx: dir * SHOT_SPEED, vy: 0, weapon, damage: 1, life: 2, pierce: false });
      }
      break;
    case 'tocha':
      state.shots.push({ x, y: y - 3, w: 10, h: 10, vx: dir * 280, vy: 0, weapon, damage: 3, life: 2, pierce: true });
      break;
    case 'geada':
      state.shots.push({ x, y, w: 7, h: 5, vx: dir * 200, vy: 0, weapon, damage: 1, life: 2, pierce: false });
      break;
    case 'faisca':
      for (const angle of [-0.35, 0, 0.35]) {
        state.shots.push({ x, y, w: 6, h: 6, vx: Math.cos(angle) * 260 * dir, vy: Math.sin(angle) * 260, weapon, damage: 2, life: 1.2, pierce: false });
      }
      break;
    case 'serra':
      state.shots.push({ x, y: y - 2, w: 9, h: 9, vx: dir * 230, vy: 0, weapon, damage: 2, life: 0.45, pierce: true, returning: false });
      break;
  }
  if (chargeLevel !== 2) sparks(state, x + (dir > 0 ? 2 : 0), y + 2, FX_COLORS[weapon], 3, 60);
}

function owned(state: RoboState): WeaponId[] {
  return ['bravo', ...BOSS_ORDER.filter((id) => state.beaten.includes(id))];
}

function startClimb(p: Player, col: number): void {
  p.climbing = true;
  p.x = col * T + (T - PW) / 2;
  p.vx = 0;
  p.vy = 0;
  p.letGoFor = 0;
  p.onGround = false;
  p.onLift = -1;
}

/** Tiro: aperto atira na hora; segurando com o canhão, carrega; soltar dispara. */
function handleFire(state: RoboState, dt: number, input: ArcadeInput): void {
  const p = state.player;
  if (input.firePressed) fire(state, 0);
  if (state.weapon !== 'bravo') {
    p.charge = 0;
    return;
  }
  if (input.fire) {
    const before = p.charge;
    p.charge += dt;
    if (before < CHARGE_FULL && p.charge >= CHARGE_FULL) state.sounds.push('power');
    if (p.charge > 0.25) chargeGlow(state, p.x + PW / 2, p.y + PH / 2, p.charge >= CHARGE_FULL);
  } else if (p.charge > 0) {
    if (p.charge >= CHARGE_FULL) fire(state, 2);
    else if (p.charge >= CHARGE_HALF) fire(state, 1);
    p.charge = 0;
  }
}

export function stepPlayer(state: RoboState, dt: number, input: ArcadeInput): void {
  const p = state.player;
  const upTap = input.y < 0 && state.prevY >= 0;
  const downTap = input.y > 0 && state.prevY <= 0;
  const cx = p.x + PW / 2;
  if (p.invulnerable > 0) p.invulnerable -= dt;
  if (p.shootFor > 0) p.shootFor -= dt;
  if (p.muzzle > 0) p.muzzle -= dt;

  // Apanhando: empurrado para trás, sem controle.
  if (p.hurtFor > 0) {
    p.hurtFor -= dt;
    fall(state, p, dt);
    return;
  }

  handleFire(state, dt, input);

  if (p.climbing) {
    const col = Math.floor(cx / T);
    if (input.x) {
      p.facing = input.x > 0 ? 1 : -1;
      p.letGoFor += dt;
      // Segurou para o lado: solta da escada (o "pulo" do NES cai da escada).
      if (p.letGoFor > LET_GO_SECONDS) {
        p.climbing = false;
        p.vy = 0;
        return;
      }
    } else {
      p.letGoFor = 0;
    }
    const dy = (input.y < 0 ? -CLIMB : input.y > 0 ? CLIMB : 0) * dt;
    if (p.shootFor > 0) return; // atirando na escada, para de subir
    if (dy < 0) {
      p.y += dy;
      // Passou do topo: fica em pé em cima da escada.
      if (tileAt(state, col, Math.floor((p.y + PH - 6) / T)) !== Tile.Ladder) {
        let top = Math.floor((p.y + PH) / T);
        while (tileAt(state, col, top - 1) === Tile.Ladder) top -= 1;
        p.y = top * T - PH;
        p.climbing = false;
        p.onGround = true;
      }
    } else if (dy > 0) {
      moveY(state, p, dy, false);
      if (p.onGround) p.climbing = false;
      else if (tileAt(state, col, Math.floor((p.y + 4) / T)) !== Tile.Ladder) p.climbing = false;
    }
    return;
  }

  // Pegar a escada: ↑ com ela atrás do corpo, ↓ com ela embaixo dos pés.
  const ladderBody = ladderAt(state, cx, p.y + PH / 2);
  const ladderBelow = p.onGround ? ladderAt(state, cx, p.y + PH + 2) : null;
  if (input.y < 0 && ladderBody !== null) {
    startClimb(p, ladderBody);
    return;
  }
  if (input.y > 0 && ladderBelow !== null) {
    startClimb(p, ladderBelow);
    p.y += 6;
    return;
  }

  if (input.x) p.facing = input.x > 0 ? 1 : -1;
  const target = input.x * WALK;
  // Gelo: escorrega para sair e para parar.
  if (p.onGround && p.surface === Tile.Ice) p.vx += (target - p.vx) * Math.min(1, dt * ICE_GRIP);
  else p.vx = target;
  if (p.onGround && input.x) p.runClock += dt;
  else if (!input.x) p.runClock = 0;

  if (p.onGround && upTap) {
    p.vy = -JUMP;
    p.onLift = -1;
    state.sounds.push('jump');
  }
  // Soltou o pulo subindo: para de subir na hora (o pulo do NES).
  if (p.vy < 0 && input.y >= 0) p.vy = 0;

  // ↓ no chão (sem escada embaixo): próxima arma.
  if (downTap && p.onGround) {
    const list = owned(state);
    if (list.length > 1) {
      state.weapon = list[(list.indexOf(state.weapon) + 1) % list.length]!;
      state.banner = { text: WEAPON_NAME[state.weapon], age: 0 };
      state.sounds.push('blip');
      sparks(state, cx, p.y + PH / 2, FX_COLORS[state.weapon], 10, 70);
    }
  }

  const wasGround = p.onGround;
  const falling = p.vy;
  const bottomBefore = p.y + PH;
  fall(state, p, dt);
  landOnLifts(state, p, bottomBefore);
  if (p.onGround) {
    applyConveyor(state, p, dt);
    p.surface = surfaceUnder(state, p);
    // Pousou de uma queda: poeirinha nos pés.
    if (!wasGround && falling > 150) puff(state, cx, p.y + PH - 1, 4, '#d8d8d8');
  } else {
    p.surface = Tile.Empty;
  }
}
