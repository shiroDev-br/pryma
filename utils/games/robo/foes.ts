/**
 * Inimigos e chefes do Robô Bravo. Os inimigos nascem quando a coluna deles entra
 * na tela e renascem se ela sair e voltar, como no NES. Cada chefe tem um padrão
 * fixo (dá para aprender), um pouco mais rápido a cada chefe já vencido.
 */
import { ramp } from '~/utils/games/arcade/difficulty';
import { T, type BossKey } from '~/utils/games/robo/levels';
import { fall, overlaps, W, type Boss, type Enemy, type RoboState, type Shot } from '~/utils/games/robo/state';

const SIZE = {
  capacete: { w: 14, h: 14 },
  voador: { w: 14, h: 12 },
  saltador: { w: 16, h: 16 },
  canhao: { w: 16, h: 14 },
} as const;
export const ENEMY_HP = { capacete: 1, voador: 1, saltador: 3, canhao: 3 } as const;

/** Mais agressivo a cada chefe vencido (1º estágio é o mais calmo). */
export function aggression(state: RoboState): number {
  return ramp(state.beaten.length + 1, 0.8, 1.25, 4);
}

function enemyShot(x: number, y: number, vx: number, vy: number, damage = 2): Shot {
  return { x: x - 2, y: y - 2, w: 4, h: 4, vx, vy, weapon: 'enemy', damage, life: 4, pierce: false };
}

function aimAt(fromX: number, fromY: number, toX: number, toY: number, speed: number): [number, number] {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const length = Math.hypot(dx, dy) || 1;
  return [(dx / length) * speed, (dy / length) * speed];
}

/* ── Inimigos ─────────────────────────────────────────────────────────── */

export function spawnEnemies(state: RoboState): void {
  const left = state.camX - 16;
  const right = state.camX + W + 16;
  state.stage.enemies.forEach((spawn, i) => {
    const visible = spawn.x > left && spawn.x < right;
    if (state.spawnState[i] === 'gone' && !visible) state.spawnState[i] = 'idle';
    // Só nasce ao entrar pela borda (não no meio da tela, em cima de quem está parado).
    const atEdge = spawn.x > state.camX + W - 24 || spawn.x < state.camX + 8;
    if (state.spawnState[i] !== 'idle' || !visible || !atEdge) return;
    const size = SIZE[spawn.kind];
    state.spawnState[i] = 'live';
    state.enemies.push({
      spawn: i,
      kind: spawn.kind,
      x: spawn.x + (T - size.w) / 2,
      y: spawn.y + T - size.h,
      w: size.w,
      h: size.h,
      vx: 0,
      vy: 0,
      onGround: false,
      hp: ENEMY_HP[spawn.kind],
      clock: 0,
      phase: 0,
      facing: -1,
      frozen: 0,
      fired: false,
      flash: 0,
    });
  });
}

export function stepEnemies(state: RoboState, dt: number): void {
  const p = state.player;
  const px = p.x + p.w / 2;
  const py = p.y + p.h / 2;
  const speed = aggression(state);
  state.enemies = state.enemies.filter((enemy) => {
    const cx = enemy.x + enemy.w / 2;
    const cy = enemy.y + enemy.h / 2;
    // Saiu da tela: some (renasce quando o lugar dele voltar a aparecer).
    if (cx < state.camX - 40 || cx > state.camX + W + 40) {
      state.spawnState[enemy.spawn] = 'gone';
      return false;
    }
    enemy.facing = px < cx ? -1 : 1;
    if (enemy.flash > 0) enemy.flash -= dt;
    if (enemy.frozen > 0) {
      enemy.frozen -= dt;
      return true;
    }
    enemy.clock += dt;
    switch (enemy.kind) {
      case 'capacete': {
        // Fechado (tiro ricocheteia) → abre perto de você, solta três tiros, fecha.
        if (enemy.phase === 0 && enemy.clock > 1.6 / speed && Math.abs(px - cx) < 110) {
          enemy.phase = 1;
          enemy.clock = 0;
          enemy.fired = false;
        } else if (enemy.phase === 1) {
          if (!enemy.fired && enemy.clock > 0.35) {
            enemy.fired = true;
            for (const angle of [-0.35, 0, 0.35]) {
              state.enemyShots.push(enemyShot(cx, cy, Math.cos(angle) * 120 * enemy.facing, Math.sin(angle) * 120));
            }
          }
          if (enemy.clock > 1.1) {
            enemy.phase = 0;
            enemy.clock = 0;
          }
        }
        break;
      }
      case 'voador': {
        // Vem devagar na sua direção, ondulando.
        const [vx, vy] = aimAt(cx, cy, px, py, 42 * speed);
        enemy.x += vx * dt;
        enemy.y += (vy + Math.sin(enemy.clock * 4) * 30) * dt;
        break;
      }
      case 'saltador': {
        if (enemy.onGround) {
          enemy.vx = 0;
          if (enemy.clock > 1.2 / speed) {
            enemy.clock = 0;
            enemy.vy = -290;
            enemy.vx = enemy.facing * 60 * speed;
          }
        }
        fall(state, enemy, dt);
        break;
      }
      case 'canhao': {
        if (enemy.clock > 2.2 / speed && Math.abs(px - cx) < 170) {
          enemy.clock = 0;
          const [vx, vy] = aimAt(cx, enemy.y + 3, px, py, 110 * speed);
          state.enemyShots.push(enemyShot(cx, enemy.y + 3, vx, vy));
        }
        break;
      }
    }
    return enemy.y < 260;
  });
}

/** Capacete fechado não toma dano: o tiro ricocheteia. */
export function enemyShielded(enemy: Enemy): boolean {
  return enemy.kind === 'capacete' && enemy.phase === 0 && enemy.frozen <= 0;
}

/* ── Chefes ───────────────────────────────────────────────────────────── */

export function createBoss(state: RoboState, id: BossKey): Boss {
  const room = (state.stage.doorCol + 1) * T;
  const machine = id === 'vulto';
  return {
    id,
    x: room + (machine ? 9 : 12) * T,
    y: machine ? 40 : 6 * T,
    w: machine ? 40 : 16,
    h: machine ? 28 : 24,
    vx: 0,
    vy: 0,
    onGround: false,
    hp: 28,
    facing: -1,
    invulnerable: 0,
    clock: 0,
    action: 0,
    actionFor: 1,
    fired: false,
  };
}

function nextAction(boss: Boss, action: number, time: number): void {
  boss.action = action;
  boss.actionFor = time;
  boss.clock = 0;
  boss.fired = false;
}

/** Um passo do chefe. Os padrões: */
export function stepBoss(state: RoboState, boss: Boss, dt: number): void {
  const p = state.player;
  const px = p.x + p.w / 2;
  const py = p.y + p.h / 2;
  const cx = boss.x + boss.w / 2;
  const cy = boss.y + boss.h / 2;
  const speed = aggression(state);
  const room = (state.stage.doorCol + 1) * T;
  if (boss.invulnerable > 0) boss.invulnerable -= dt;
  boss.clock += dt;
  if (boss.onGround) boss.facing = px < cx ? -1 : 1;
  const done = boss.clock >= boss.actionFor / speed;

  switch (boss.id) {
    // Dr. Vulto: a máquina voa de um lado a outro, atira em leque e solta bombas.
    // Na metade da vida fica brava: mais rápida e com cinco tiros.
    case 'vulto': {
      const angry = boss.hp <= 14;
      const pace = angry ? 1.5 : 1;
      boss.facing = px < cx ? -1 : 1;
      boss.x = room + 20 + (W - 88) * (0.5 + 0.5 * Math.sin(boss.clock * 0.55 * pace * speed));
      boss.y = 34 + Math.sin(boss.clock * 1.7 * pace) * 14;
      boss.actionFor -= dt;
      if (boss.actionFor <= 0) {
        boss.action = (boss.action + 1) % 3;
        boss.actionFor = (angry ? 1.1 : 1.7) / speed;
        const fromX = boss.x + 20;
        const fromY = boss.y + 26;
        if (boss.action === 2) {
          for (const vx of [-50, 0, 50]) {
            state.enemyShots.push({ x: fromX - 3, y: fromY, w: 6, h: 6, vx, vy: -80, weapon: 'enemy', damage: 4, life: 4, pierce: false, gravity: true });
          }
        } else {
          const spread = angry ? [-0.5, -0.25, 0, 0.25, 0.5] : [-0.3, 0, 0.3];
          const base = Math.atan2(py - fromY, px - fromX);
          for (const offset of spread) {
            state.enemyShots.push({ x: fromX - 2, y: fromY - 2, w: 4, h: 4, vx: Math.cos(base + offset) * 130, vy: Math.sin(base + offset) * 130, weapon: 'enemy', damage: 3, life: 4, pierce: false });
          }
        }
      }
      return;
    }
    // Tocha: anda até você, solta uma labareda que corre pelo chão, pula.
    case 'tocha':
      if (boss.action === 0) {
        boss.vx = boss.facing * 45 * speed;
        if (done) nextAction(boss, 1, 0.6);
      } else if (boss.action === 1) {
        boss.vx = 0;
        if (!boss.fired && boss.clock > 0.25) {
          boss.fired = true;
          state.enemyShots.push({ x: cx - 4, y: boss.y + boss.h - 12, w: 8, h: 12, vx: boss.facing * 150 * speed, vy: 0, weapon: 'tocha', damage: 4, life: 3, pierce: true });
        }
        if (done) nextAction(boss, 2, 0.1);
      } else if (boss.onGround && boss.action === 2) {
        boss.vy = -320;
        boss.vx = boss.facing * 70 * speed;
        nextAction(boss, 3, 0.3);
      } else if (boss.action === 3 && boss.onGround && done) {
        nextAction(boss, 0, 1.2);
      }
      break;
    // Geada: pulos altos; no alto solta três estilhaços de gelo para baixo.
    case 'geada':
      if (boss.action === 0) {
        boss.vx = 0;
        if (done && boss.onGround) {
          boss.vy = -400;
          boss.vx = boss.facing * 55 * speed;
          nextAction(boss, 1, 0.1);
        }
      } else if (boss.action === 1) {
        if (!boss.fired && boss.vy > -40) {
          boss.fired = true;
          for (const spread of [-50, 0, 50]) {
            const [vx, vy] = aimAt(cx, cy, px + spread, py, 140 * speed);
            state.enemyShots.push({ x: cx - 3, y: cy - 2, w: 6, h: 4, vx, vy, weapon: 'geada', damage: 3, life: 3, pierce: false });
          }
        }
        if (boss.onGround && boss.clock > 0.2) nextAction(boss, 0, 0.7);
      }
      break;
    // Faísca: corre de uma parede à outra e solta um leque de raios.
    case 'faisca':
      if (boss.action === 0) {
        boss.vx = boss.facing * 150 * speed;
        const wall = boss.x < room + 20 || boss.x > room + W - 36;
        if ((wall && boss.clock > 0.2) || done) nextAction(boss, 1, 0.7);
      } else if (boss.action === 1) {
        boss.vx = 0;
        if (!boss.fired && boss.clock > 0.2) {
          boss.fired = true;
          for (const angle of [-0.3, 0, 0.3]) {
            state.enemyShots.push({ x: cx - 3, y: cy - 3, w: 6, h: 6, vx: Math.cos(angle) * 170 * boss.facing * speed, vy: Math.sin(angle) * 170, weapon: 'faisca', damage: 3, life: 3, pierce: false });
          }
        }
        if (done) {
          if (Math.random() < 0.4 && boss.onGround) boss.vy = -300;
          nextAction(boss, 0, 1.4);
        }
      }
      break;
    // Serra: joga a lâmina (vai e volta) e pula na sua direção.
    case 'serra':
      if (boss.action === 0) {
        boss.vx = 0;
        if (!boss.fired && boss.clock > 0.3) {
          boss.fired = true;
          const [vx, vy] = aimAt(cx, cy, px, py, 190 * speed);
          state.enemyShots.push({ x: cx - 4, y: cy - 4, w: 8, h: 8, vx, vy, weapon: 'serra', damage: 4, life: 0.7, pierce: true, returning: false });
        }
        if (done && boss.onGround) {
          boss.vy = -330;
          boss.vx = boss.facing * 80 * speed;
          nextAction(boss, 1, 0.2);
        }
      } else if (boss.action === 1 && boss.onGround && boss.clock > 0.2) {
        nextAction(boss, 0, 1.6);
      }
      break;
  }

  fall(state, boss, dt, false);
  boss.x = Math.max(room, Math.min(room + W - boss.w - T, boss.x));
}

/** Tiros que voltam (lâmina): depois do tempo de ida, voltam para o dono. */
export function steerReturning(shot: Shot, toX: number, toY: number, dt: number): boolean {
  if (shot.returning === undefined) return false;
  shot.life -= dt;
  if (!shot.returning && shot.life <= 0) shot.returning = true;
  if (!shot.returning) return false;
  const [vx, vy] = aimAt(shot.x + shot.w / 2, shot.y + shot.h / 2, toX, toY, 220);
  shot.vx = vx;
  shot.vy = vy;
  // Chegou de volta: some.
  return overlaps(shot, { x: toX - 6, y: toY - 6, w: 12, h: 12 });
}

/** Prestes a atacar: o chefe pisca (dá para ver chegando e reagir). */
export function bossWarns(boss: Boss): boolean {
  if (boss.fired) return false;
  switch (boss.id) {
    case 'tocha':
    case 'faisca':
      return boss.action === 1;
    case 'geada':
      return boss.action === 1 && boss.vy > -140;
    case 'serra':
      return boss.action === 0;
    case 'vulto':
      return boss.actionFor < 0.3;
  }
}
