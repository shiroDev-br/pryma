/**
 * Desenho do Robô Bravo, todo em retângulos de pixel (sem imagens): robô, chefes,
 * inimigos, cenário em blocos e as barras de energia verticais do NES.
 */
import { pixelDisc } from '~/utils/games/arcade/types';
import { BOSS_COLORS, DARK, drawRobot, drawVultoMachine } from '~/utils/games/robo/sprites';
import { bossWarns } from '~/utils/games/robo/foes';
import { drawBackground, drawBossCard, drawStory } from '~/utils/games/robo/scenes';
import { drawLifts, drawTiles } from '~/utils/games/robo/tiles';
import { drawParticles } from '~/utils/games/robo/fx';
import { CHARGE_FULL, CHARGE_HALF } from '~/utils/games/robo/player';
import { drawText } from '~/utils/games/arcade/pixelFont';
import { ROWS, T, Tile, type BossId } from '~/utils/games/robo/levels';
import {
  BOSS_NAME,
  BOSS_ORDER,
  H,
  tileAt,
  W,
  WEAPON_COLORS,
  WEAPON_NAME,
  type Boss,
  type Enemy,
  type RoboState,
  type Shot,
} from '~/utils/games/robo/state';

const PW_HALF = 7;

function drawEnemy(ctx: CanvasRenderingContext2D, enemy: Enemy, cam: number, now: number): void {
  const x = Math.round(enemy.x - cam);
  const y = Math.round(enemy.y);
  const frozen = enemy.frozen > 0;
  const hit = enemy.flash > 0;
  const tint = (color: string): string => (hit ? '#ffffff' : frozen ? '#bfe8ff' : color);
  const flip = enemy.facing > 0;
  switch (enemy.kind) {
    case 'capacete': {
      // Capacete amarelo; aberto mostra o rosto e os pés.
      const open = enemy.phase === 1;
      const lift = open ? 4 : 0;
      if (open) {
        ctx.fillStyle = tint('#e8e8e8');
        ctx.fillRect(x + 3, y + 6, 8, 5);
        ctx.fillStyle = DARK;
        ctx.fillRect(flip ? x + 8 : x + 4, y + 7, 2, 2);
        ctx.fillStyle = tint('#e8792b');
        ctx.fillRect(x + 2, y + 12, 4, 2);
        ctx.fillRect(x + 8, y + 12, 4, 2);
      }
      ctx.fillStyle = tint('#e8c33a');
      ctx.fillRect(x + 2, y + 6 - lift, 10, 6);
      ctx.fillRect(x + 4, y + 4 - lift, 6, 2);
      ctx.fillRect(x, y + 11 - lift, 14, 2);
      ctx.fillStyle = tint('#b88a1a');
      ctx.fillRect(x + 6, y + 6 - lift, 2, 5);
      break;
    }
    case 'voador': {
      const blade = Math.floor(now / 60) % 2;
      ctx.fillStyle = tint('#c9c9c9');
      ctx.fillRect(x + (blade ? 0 : 3), y, blade ? 14 : 8, 1);
      ctx.fillRect(x + 6, y + 1, 2, 2);
      ctx.fillStyle = tint('#a85ad8');
      ctx.fillRect(x + 2, y + 3, 10, 8);
      ctx.fillRect(x + 1, y + 5, 12, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 5, y + 5, 4, 4);
      ctx.fillStyle = DARK;
      ctx.fillRect(flip ? x + 7 : x + 5, y + 6, 2, 2);
      break;
    }
    case 'saltador': {
      const squash = enemy.onGround ? 2 : 0;
      ctx.fillStyle = tint('#c9c9c9');
      ctx.fillRect(x + 3, y + 12, 2, 4 - squash / 2);
      ctx.fillRect(x + 11, y + 12, 2, 4 - squash / 2);
      ctx.fillStyle = tint('#3ab04a');
      ctx.fillRect(x + 1, y + 2 + squash, 14, 10 - squash);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(flip ? x + 9 : x + 3, y + 4 + squash, 4, 3);
      ctx.fillStyle = DARK;
      ctx.fillRect(flip ? x + 11 : x + 3, y + 5 + squash, 2, 2);
      break;
    }
    case 'canhao': {
      ctx.fillStyle = tint('#4a4a5a');
      ctx.fillRect(x, y + 6, 16, 8);
      ctx.fillStyle = tint('#8a8a9a');
      ctx.fillRect(x + 4, y + 2, 8, 6);
      ctx.fillStyle = tint('#d83a2a');
      ctx.fillRect(flip ? x + 12 : x - 2, y + 3, 6, 3);
      break;
    }
  }
}

function drawShot(ctx: CanvasRenderingContext2D, shot: Shot, cam: number, now: number): void {
  const x = Math.round(shot.x - cam);
  const y = Math.round(shot.y);
  const blink = Math.floor(now / 60) % 2;
  switch (shot.weapon) {
    case 'bravo':
      if (shot.charged) {
        // Tiro carregado: bola com halo e rastro piscando.
        const dir = shot.vx > 0 ? -1 : 1;
        ctx.fillStyle = blink ? '#5ad0ff' : '#bff0ff';
        ctx.fillRect(x + 3 + dir * 6, y + 4, 10, 6);
        ctx.fillStyle = '#ffffff';
        pixelDisc(ctx, x + 8, y + 7, 6);
        ctx.fillStyle = blink ? '#ffe14d' : '#5ad0ff';
        pixelDisc(ctx, x + 8, y + 7, 3);
      } else if (shot.w > 6) {
        ctx.fillStyle = blink ? '#ffe9a0' : '#5ad0ff';
        pixelDisc(ctx, x + 4, y + 4, 4);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + 3, y + 3, 2, 2);
      } else {
        ctx.fillStyle = '#ffe9a0';
        ctx.fillRect(x, y + 1, 5, 2);
        ctx.fillRect(x + 1, y, 3, 4);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + 1, y + 1, 2, 2);
      }
      break;
    case 'enemy':
      ctx.fillStyle = blink ? '#ff8a6a' : '#ffd0a0';
      ctx.fillRect(x, y, 4, 4);
      break;
    case 'tocha':
      ctx.fillStyle = '#ff7a2f';
      ctx.fillRect(x, y + 2, shot.w, shot.h - 2);
      ctx.fillStyle = '#ffe14d';
      ctx.fillRect(x + 2, y + (blink ? 0 : 1), shot.w - 4, shot.h - 4);
      break;
    case 'geada':
      ctx.fillStyle = '#dff0ff';
      ctx.fillRect(x, y + 1, shot.w, shot.h - 2);
      ctx.fillStyle = '#7fb0e0';
      ctx.fillRect(x + 2, y, 2, shot.h);
      break;
    case 'faisca':
      ctx.fillStyle = blink ? '#ffffff' : '#ffe14d';
      ctx.fillRect(x + 1, y, shot.w - 2, shot.h);
      ctx.fillRect(x, y + 1, shot.w, shot.h - 2);
      break;
    case 'serra': {
      // Lâmina girando.
      ctx.fillStyle = '#d8d8c0';
      ctx.fillRect(x + 1, y + 1, shot.w - 2, shot.h - 2);
      ctx.fillStyle = '#7a7a6a';
      if (blink) ctx.fillRect(x + shot.w / 2 - 1, y, 2, shot.h);
      else ctx.fillRect(x, y + shot.h / 2 - 1, shot.w, 2);
      break;
    }
  }
}

/** Barra vertical de 28 traços, como a do NES. */
function drawBar(ctx: CanvasRenderingContext2D, x: number, value: number, color: string): void {
  ctx.fillStyle = DARK;
  ctx.fillRect(x, 16, 8, 58);
  for (let i = 0; i < 28; i += 1) {
    ctx.fillStyle = i < value ? color : '#3a3a44';
    ctx.fillRect(x + 1, 16 + 56 - i * 2, 6, 1);
  }
}

function drawSelect(ctx: CanvasRenderingContext2D, state: RoboState, now: number): void {
  ctx.fillStyle = '#0a1040';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#16207a';
  for (let y = 0; y < H; y += 8) ctx.fillRect(0, y, W, 1);
  drawText(ctx, 'ROBO BRAVO', W / 2, 12, '#ffe14d', 2, 'center');
  drawText(ctx, 'ESCOLHA O CHEFE', W / 2, 32, '#ffffff', 1, 'center');
  BOSS_ORDER.forEach((id, i) => {
    const cellX = 36 + (i % 2) * 104;
    const cellY = 50 + Math.floor(i / 2) * 82;
    const beaten = state.beaten.includes(id);
    const chosen = state.cursor === i;
    ctx.fillStyle = chosen && Math.floor(now / 200) % 2 ? '#ffe14d' : '#5a6ad8';
    ctx.fillRect(cellX - 3, cellY - 3, 82, 62);
    ctx.fillStyle = '#000000';
    ctx.fillRect(cellX, cellY, 76, 56);
    if (beaten) {
      drawText(ctx, 'VENCIDO', cellX + 38, cellY + 24, '#6a6a7a', 1, 'center');
    } else {
      drawRobot(ctx, cellX + 31, cellY + 18, 1, BOSS_COLORS[id], 'stand', false, now, id);
    }
    drawText(ctx, BOSS_NAME[id], cellX + 38, cellY + 62, chosen ? '#ffe14d' : '#ffffff', 1, 'center');
  });
  drawText(ctx, `VIDAS ${state.lives}`, W / 2, H - 10, '#ffffff', 1, 'center');
}

function drawBoss(ctx: CanvasRenderingContext2D, boss: Boss, cam: number, now: number): void {
  const hurt = boss.invulnerable > 0 && Math.floor(now / 50) % 2 === 0;
  if (boss.id === 'vulto') {
    if (boss.hp > 0 || boss.invulnerable > 0) drawVultoMachine(ctx, boss.x - cam, boss.y, now, hurt || (bossWarns(boss) && Math.floor(now / 60) % 2 === 0), boss.hp <= 14);
    return;
  }
  if (boss.hp <= 0 && boss.invulnerable <= 0) return;
  if (hurt) return;
  const pose = boss.onGround ? (Math.abs(boss.vx) > 1 ? (Math.floor(now / 120) % 2 ? 'run1' : 'run2') : 'stand') : 'jump';
  // Prestes a atacar: pisca claro (dá tempo de reagir).
  const warn = bossWarns(boss) && Math.floor(now / 70) % 2 === 0;
  const colors: [string, string] = warn ? ['#ffffff', BOSS_COLORS[boss.id][1]] : BOSS_COLORS[boss.id];
  drawRobot(ctx, boss.x - cam + 1, boss.y + 2, boss.facing, colors, pose, boss.action === 1, now, boss.id);
}

/** Início da fase: "PRONTO" pisca, o raio desce do céu e o robô aparece no chão. */
function drawArrival(ctx: CanvasRenderingContext2D, state: RoboState, cam: number, now: number): void {
  const p = state.player;
  const left = state.modeFor;
  if (left > 0.8) {
    if (Math.floor(now / 200) % 2 === 0) drawText(ctx, 'PRONTO', W / 2, H / 2 - 16, '#ffffff', 2, 'center');
    return;
  }
  const x = Math.round(p.x - cam + PW_HALF - 2);
  if (left > 0.3) {
    const progress = 1 - (left - 0.3) / 0.5;
    const bottom = Math.round(progress * (p.y + 22));
    ctx.fillStyle = WEAPON_COLORS.bravo[1];
    ctx.fillRect(x, Math.max(0, bottom - 28), 4, 28);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 1, Math.max(0, bottom - 28), 2, 28);
    return;
  }
  if (Math.floor(now / 50) % 2 === 0) drawRobot(ctx, p.x - cam, p.y, p.facing, WEAPON_COLORS.bravo, 'jump', false, now);
}

export function drawRobo(ctx: CanvasRenderingContext2D, state: RoboState, now: number): void {
  if (state.mode === 'story') {
    drawStory(ctx, state, now);
    return;
  }
  if (state.mode === 'select') {
    drawSelect(ctx, state, now);
    return;
  }
  if (state.mode === 'bossCard') {
    drawBossCard(ctx, now, state.card, 3.4 - state.modeFor);
    return;
  }
  ctx.save();
  if (state.shake > 0) ctx.translate(Math.round((Math.random() - 0.5) * 6), Math.round((Math.random() - 0.5) * 4));
  drawStage(ctx, state, now);
  ctx.restore();
}

function drawStage(ctx: CanvasRenderingContext2D, state: RoboState, now: number): void {
  const cam = Math.round(state.camX);
  ctx.fillStyle = state.stage.palette.sky;
  ctx.fillRect(-4, -4, W + 8, H + 8);
  drawBackground(ctx, state.stage.boss, cam, now);
  drawTiles(ctx, state, cam, now);
  drawLifts(ctx, state, cam, now);

  state.stage.items.forEach((item, i) => {
    if (state.taken[i]) return;
    drawItem(ctx, item.kind, item.x - cam, item.y, now);
  });
  for (const item of state.pickups) {
    if (item.life > 2 || Math.floor(now / 80) % 2) drawItem(ctx, item.kind, item.x - cam, item.y, now);
  }
  for (const enemy of state.enemies) drawEnemy(ctx, enemy, cam, now);
  if (state.boss) drawBoss(ctx, state.boss, cam, now);

  const p = state.player;
  const blink = p.invulnerable > 0 && p.hurtFor <= 0 && Math.floor(now / 60) % 2 === 0;
  if (state.mode === 'ready') drawArrival(ctx, state, cam, now);
  else if (state.mode !== 'dead' && !blink) {
    const climbStep = Math.floor(p.y / 8) % 2 ? 'climb1' : 'climb2';
    const runStep = Math.floor(p.runClock * 8) % 2 ? 'run1' : 'run2';
    const pose = p.hurtFor > 0 ? 'hurt' : p.climbing ? (p.shootFor > 0 ? 'stand' : climbStep) : !p.onGround ? 'jump' : p.vx ? runStep : 'stand';
    // Carregando: a roupa pisca (azul na metade, amarelo cheio).
    const charging = p.charge >= CHARGE_HALF && Math.floor(now / 50) % 2 === 0;
    const colors: [string, string] = charging ? (p.charge >= CHARGE_FULL ? ['#e8c33a', '#fff07a'] : ['#2a9ad8', '#bff0ff']) : WEAPON_COLORS[state.weapon];
    drawRobot(ctx, p.x - cam, p.y, p.facing, colors, pose, p.shootFor > 0, now);
    // Clarão na boca do canhão.
    if (p.muzzle > 0) {
      const mx = Math.round(p.x - cam + (p.facing > 0 ? PW_HALF * 2 + 4 : -6));
      const my = Math.round(p.y + 11);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(mx - 1, my - 3, 3, 7);
      ctx.fillRect(mx - 3, my - 1, 7, 3);
      ctx.fillStyle = WEAPON_COLORS[state.weapon][1];
      ctx.fillRect(mx, my, 1, 1);
    }
  }
  for (const shot of state.shots) drawShot(ctx, shot, cam, now);
  for (const shot of state.enemyShots) drawShot(ctx, shot, cam, now);
  drawParticles(ctx, state, cam);

  for (const pop of state.pops) {
    if (pop.age < 0) continue; // explosão agendada (chefe estourando em sequência)
    const x = pop.x - cam;
    if (pop.big) {
      // Anel de esferas que se abre (a morte do robô).
      const radius = pop.age * 70;
      ctx.fillStyle = Math.floor(now / 80) % 2 ? '#5ad0ff' : '#ffffff';
      for (let i = 0; i < 8; i += 1) {
        const angle = (i / 8) * Math.PI * 2;
        pixelDisc(ctx, x + Math.cos(angle) * radius, pop.y + Math.sin(angle) * radius, 3);
        pixelDisc(ctx, x + Math.cos(angle) * radius * 0.5, pop.y + Math.sin(angle) * radius * 0.5, 2);
      }
    } else {
      // Explosão: miolo branco, anel laranja que abre e some.
      const radius = 3 + pop.age * 26;
      ctx.fillStyle = pop.age < 0.12 ? '#ffffff' : pop.age < 0.25 ? '#ffe14d' : '#ff9a2a';
      if (pop.age < 0.12) {
        pixelDisc(ctx, x, pop.y, Math.round(radius));
      } else {
        for (let i = 0; i < 8; i += 1) {
          const angle = (i / 8) * Math.PI * 2 + pop.age * 3;
          pixelDisc(ctx, x + Math.cos(angle) * radius, pop.y + Math.sin(angle) * radius, 2);
        }
      }
    }
  }
  if (state.flash > 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(-4, -4, W + 8, H + 8);
  }

  // Barras: vida, arma (se não for o canhão) e o chefe.
  drawBar(ctx, 16, p.hp, '#ffe9a0');
  if (state.weapon !== 'bravo') drawBar(ctx, 26, state.ammo[state.weapon], WEAPON_COLORS[state.weapon][1]);
  if (state.boss && state.inBossRoom) drawBar(ctx, 40, state.boss.hp, '#ff9a6a');

  if (state.mode === 'won' && state.modeFor < 3.6) {
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(24, 64, W - 48, 52);
    if (state.stage.boss === 'vulto') {
      drawText(ctx, 'A MAQUINA CAIU!', W / 2, 78, '#ffe14d', 1, 'center');
      drawText(ctx, 'NOVA AURORA ESTA SALVA', W / 2, 92, '#ffffff', 1, 'center');
    } else {
      // A roupa troca para a cor da arma nova, piscando.
      const id = state.stage.boss;
      const colors = Math.floor(now / 200) % 2 ? WEAPON_COLORS[id] : WEAPON_COLORS.bravo;
      drawRobot(ctx, 40, 76, 1, colors, 'stand', true, now);
      drawText(ctx, 'VOCE GANHOU', W / 2 + 14, 76, '#ffe14d', 1, 'center');
      drawText(ctx, `A ARMA ${WEAPON_NAME[id]}`, W / 2 + 14, 88, WEAPON_COLORS[id][1], 1, 'center');
      drawText(ctx, 'NO CHAO: SETA PARA BAIXO', W / 2 + 14, 102, '#9aa8ff', 1, 'center');
    }
  }
  if (state.banner) drawText(ctx, state.banner.text, W / 2, 20, WEAPON_COLORS[state.weapon][1], 1, 'center');
  drawText(ctx, String(state.score).padStart(7, '0'), W - 6, 6, '#ffffff', 1, 'right');
  drawText(ctx, `X${state.lives}`, W - 6, 16, '#ffffff', 1, 'right');
}

function drawItem(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, now: number): void {
  const rx = Math.round(x);
  const ry = Math.round(y);
  const pulse = Math.floor(now / 150) % 2;
  if (kind === 'tanque') {
    // Vida extra: a cabeça do robô.
    drawRobot(ctx, rx - 2, ry - 2, 1, WEAPON_COLORS.bravo, 'stand', false, now);
    return;
  }
  const big = kind === 'vidaGrande';
  const color = kind === 'arma' ? '#5ad0ff' : '#ff6a8a';
  const w = big ? 10 : 6;
  const h = big ? 8 : 6;
  ctx.fillStyle = pulse ? '#ffffff' : color;
  ctx.fillRect(rx, ry + 8 - h, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(rx + 1, ry + 9 - h, w - 2, h - 2);
}
