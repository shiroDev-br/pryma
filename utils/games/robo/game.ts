/**
 * Robô Bravo: ação e plataforma no molde do Mega Man do NES, com personagem,
 * chefes e arte próprios. Escolha o chefe, atravesse a fase, vença-o e fique com
 * a arma dele; cada chefe é fraco à arma de outro.
 *
 * Controle de TV (só setas e OK): ← → andam, ↑ pula (segurar vai mais alto) e
 * sobe escada, ↓ desce escada e, no chão, troca de arma; OK atira.
 */
import { defineArcadeGame, type ArcadeInput } from '~/utils/games/arcade/types';
import { STAGES, T, Tile, type BossKey } from '~/utils/games/robo/levels';
import { createBoss, enemyShielded, spawnEnemies, stepBoss, stepEnemies, steerReturning } from '~/utils/games/robo/foes';
import { drawRobo } from '~/utils/games/robo/draw';
import { debris, FX_COLORS, puff, sparks, stepParticles, trail } from '~/utils/games/robo/fx';
import { createLifts, stepLifts } from '~/utils/games/robo/mechanics';
import { die, hurt, newPlayer, stepPlayer } from '~/utils/games/robo/player';
import { BOSS_THEME, STAGE_THEMES, STORY_THEME, TITLE_THEME, VICTORY_THEME } from '~/utils/games/robo/music';
import { BOSS_DONE, ENDING, FORTRESS, INTRO, panelLength } from '~/utils/games/robo/scenes';
import {
  BOSS_ORDER,
  isSolid,
  fall,
  H,
  MAX_HP,
  overlaps,
  PH,
  PW,
  tileAt,
  W,
  WEAKNESS,
  type RoboState,
  type Story,
} from '~/utils/games/robo/state';

const LIVES = 3;
/** "PRONTO" piscando, o raio descendo e o robô aparecendo. */
const READY_SECONDS = 2.1;
function loadStage(state: RoboState, id: BossKey): void {
  const stage = STAGES[id]();
  state.stage = stage;
  state.spawnState = stage.enemies.map(() => 'idle');
  state.taken = stage.items.map(() => false);
  state.reachedCheckpoint = false;
  state.ammo = { tocha: 28, geada: 28, faisca: 28, serra: 28 };
  state.weapon = 'bravo';
  respawn(state);
}

/** Começo da fase (ou do checkpoint): tudo zerado menos os itens já pegos. */
function respawn(state: RoboState): void {
  const stage = state.stage;
  const x = state.reachedCheckpoint ? stage.checkpoint : stage.start;
  state.player = newPlayer(x, 0);
  state.player.y = groundTop(state, x + PW / 2) - PH;
  state.shots = [];
  state.enemyShots = [];
  state.enemies = [];
  state.pickups = [];
  state.spawnState = stage.enemies.map(() => 'idle');
  state.boss = null;
  state.inBossRoom = false;
  state.camX = cameraTarget(state);
  state.clock = 0;
  state.lifts = createLifts(stage);
  state.particles = [];
  state.mode = 'ready';
  state.modeFor = READY_SECONDS;
}

function groundTop(state: RoboState, x: number): number {
  const col = Math.floor(x / T);
  for (let row = 0; row < 14; row += 1) if (tileAt(state, col, row) === Tile.Solid) return row * T;
  return H;
}

function cameraTarget(state: RoboState): number {
  const room = (state.stage.doorCol + 1) * T;
  if (state.inBossRoom) return room;
  // Até o portão: a sala do chefe só aparece quando ele abre.
  return Math.max(0, Math.min(room - W, state.player.x + PW / 2 - W / 2));
}

/* ── Tiros, inimigos e itens ──────────────────────────────────────────── */

function stepShots(state: RoboState, dt: number): void {
  const p = state.player;
  const camL = state.camX - 16;
  const camR = state.camX + W + 16;
  state.shots = state.shots.filter((shot) => {
    if (steerReturning(shot, p.x + PW / 2, p.y + PH / 2, dt)) return false;
    if (shot.returning === undefined) shot.life -= dt;
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
    if (shot.dead) return shot.y > -16 && shot.x > camL && shot.x < camR;
    if (shot.weapon !== 'enemy') trail(state, shot.x + shot.w / 2, shot.y + shot.h / 2, shot.weapon, Boolean(shot.charged));
    const colors = FX_COLORS[shot.weapon];

    for (const enemy of state.enemies) {
      if (enemy.hp <= 0 || !overlaps(shot, enemy)) continue;
      if (enemyShielded(enemy)) {
        // Ricochete no capacete fechado.
        shot.dead = true;
        shot.vx = -shot.vx * 0.6;
        shot.vy = -160;
        state.sounds.push('clank');
        sparks(state, shot.x + shot.w / 2, shot.y + shot.h / 2, ['#ffffff', '#e8e8e8'], 4, 80);
        return true;
      }
      if (shot.weapon === 'geada') enemy.frozen = 2.5;
      enemy.hp -= shot.damage;
      enemy.flash = 0.12;
      sparks(state, shot.x + shot.w / 2, shot.y + shot.h / 2, colors, shot.charged ? 10 : 5);
      if (enemy.hp <= 0) killEnemy(state, enemy);
      if (!shot.pierce) return false;
    }

    const boss = state.boss;
    if (boss && boss.hp > 0 && overlaps(shot, boss)) {
      if (boss.invulnerable > 0) {
        shot.dead = true;
        shot.vx = -shot.vx * 0.6;
        shot.vy = -160;
        return true;
      }
      // O Dr. Vulto não tem fraqueza: qualquer arma especial tira 3.
      const weak = boss.id !== 'vulto' && WEAKNESS[boss.id] === shot.weapon;
      boss.hp -= weak ? 5 : shot.weapon === 'bravo' ? 2 : boss.id === 'vulto' ? 3 : 1;
      state.shake = Math.max(state.shake, weak ? 0.18 : 0.08);
      sparks(state, shot.x + shot.w / 2, shot.y + shot.h / 2, colors, weak ? 16 : 7, weak ? 160 : 100);
      // Acertou a fraqueza: clarão na tela, como quem achou o ponto fraco.
      if (weak) state.flash = 0.07;
      boss.invulnerable = 0.5;
      state.sounds.push(weak ? 'impact' : 'clank');
      if (boss.hp <= 0) beatBoss(state);
      return false;
    }

    // Parede para o tiro (menos a lâmina, que atravessa).
    const col = Math.floor((shot.x + shot.w / 2) / T);
    const row = Math.floor((shot.y + shot.h / 2) / T);
    if (shot.weapon !== 'serra' && shot.weapon !== 'faisca' && isSolid(state, col, row)) {
      puff(state, shot.x + shot.w / 2, shot.y + shot.h / 2, 2, colors[1]);
      sparks(state, shot.x + shot.w / 2, shot.y + shot.h / 2, colors, 3, 60);
      return false;
    }
    return shot.life > 0 && shot.x > camL && shot.x < camR && shot.y > -16 && shot.y < H;
  });

  const bossX = state.boss ? state.boss.x + 8 : 0;
  const bossY = state.boss ? state.boss.y + 12 : 0;
  state.enemyShots = state.enemyShots.filter((shot) => {
    if (steerReturning(shot, bossX, bossY, dt)) return false;
    if (shot.returning === undefined) shot.life -= dt;
    if (shot.gravity) shot.vy += 500 * dt;
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
    if (overlaps(shot, p)) {
      hurt(state, shot.damage);
      if (!shot.pierce) return false;
    }
    return shot.life > 0 && shot.x > camL - 32 && shot.x < camR + 32 && shot.y < H + 16;
  });
}

function killEnemy(state: RoboState, enemy: { x: number; y: number; w: number; h: number; spawn: number; hp: number }): void {
  enemy.hp = 0;
  state.spawnState[enemy.spawn] = 'gone';
  state.score += 200;
  state.sounds.push('boom');
  state.pops.push({ x: enemy.x + enemy.w / 2, y: enemy.y + enemy.h / 2, age: 0, big: false });
  debris(state, enemy.x + enemy.w / 2, enemy.y + enemy.h / 2, ['#c9c9c9', '#7a7a8a', '#ffb048'], 8);
  sparks(state, enemy.x + enemy.w / 2, enemy.y + enemy.h / 2, ['#ffffff', '#ffe14d'], 6, 120);
  const roll = Math.random();
  const kind = roll < 0.06 ? 'vidaGrande' : roll < 0.28 ? 'vida' : state.weapon !== 'bravo' && roll < 0.4 ? 'arma' : null;
  if (kind) state.pickups.push({ kind, x: enemy.x + enemy.w / 2 - 4, y: enemy.y, w: 8, h: 8, vy: -120, life: 6, mapIndex: -1 });
}

function stepEnemiesAndItems(state: RoboState, dt: number): void {
  spawnEnemies(state);
  stepEnemies(state, dt);
  state.enemies = state.enemies.filter((enemy) => enemy.hp > 0);
  const p = state.player;
  for (const enemy of state.enemies) {
    if (enemy.frozen <= 0 && overlaps(enemy, p)) hurt(state, enemy.kind === 'capacete' ? 2 : 3);
  }
  if (state.boss && state.boss.hp > 0 && overlaps(state.boss, p)) hurt(state, 4);

  // Itens do mapa aparecem uma vez; os que caem dos inimigos piscam e somem.
  state.stage.items.forEach((item, i) => {
    if (state.taken[i]) return;
    if (overlaps(p, { x: item.x, y: item.y, w: 8, h: 8 })) {
      state.taken[i] = true;
      sparks(state, item.x + 4, item.y + 4, ['#ffffff', '#ff6a8a', '#ffe14d'], 8, 70);
      collect(state, item.kind);
    }
  });
  state.pickups = state.pickups.filter((item) => {
    item.life -= dt;
    item.vy = Math.min(300, item.vy + 900 * dt);
    item.y += item.vy * dt;
    const ground = groundTop(state, item.x + 4);
    if (item.y + item.h > ground && item.y < ground + 4) {
      item.y = ground - item.h;
      item.vy = 0;
    }
    if (overlaps(p, item)) {
      collect(state, item.kind);
      return false;
    }
    return item.life > 0 && item.y < H;
  });
}

function collect(state: RoboState, kind: string): void {
  const p = state.player;
  // A vida enche traço a traço (com o "tic" do NES), não de uma vez.
  if (kind === 'vida') state.refill += 4;
  else if (kind === 'vidaGrande') state.refill += 10;
  else if (kind === 'arma' && state.weapon !== 'bravo') state.ammo[state.weapon] = Math.min(28, state.ammo[state.weapon] + 6);
  else if (kind === 'tanque') {
    state.lives += 1;
    state.sounds.push('extraLife');
    return;
  }
  state.sounds.push('pickup');
}

function beatBoss(state: RoboState): void {
  const boss = state.boss!;
  boss.hp = 0;
  state.score += 10_000;
  // Explosões em sequência pelo corpo do chefe, depois o anel.
  for (let i = 0; i < 6; i += 1) {
    state.pops.push({ x: boss.x + Math.random() * boss.w, y: boss.y + Math.random() * boss.h, age: -i * 0.18, big: false });
  }
  state.pops.push({ x: boss.x + boss.w / 2, y: boss.y + boss.h / 2, age: -1.1, big: true });
  debris(state, boss.x + boss.w / 2, boss.y + boss.h / 2, ['#ffffff', '#ffe14d', '#ff9a2a'], 16);
  state.flash = 0.1;
  state.sounds.push('crash');
  state.shake = 0.7;
  state.enemyShots = [];
  state.shots = [];
  if (boss.id !== 'vulto') state.beaten.push(boss.id);
  state.mode = 'won';
  state.modeFor = 5;
}

/* ── Modos ────────────────────────────────────────────────────────────── */

function showBossCard(state: RoboState, id: BossKey): void {
  state.card = id;
  state.mode = 'bossCard';
  state.modeFor = 3.4;
}

function tellStory(state: RoboState, panels: Story['panels'], after: Story['after']): void {
  state.story = { panels, index: 0, chars: 0, after };
  state.mode = 'story';
}

/** OK escreve o quadro todo de uma vez; com ele escrito, passa para o próximo. */
function stepStory(state: RoboState, dt: number, input: ArcadeInput): void {
  const story = state.story;
  const panel = story?.panels[story.index];
  if (!story || !panel) return;
  const length = panelLength(panel);
  story.chars = Math.min(length, story.chars + dt * 30);
  if (!input.firePressed) return;
  if (story.chars < length) {
    story.chars = length;
    return;
  }
  state.sounds.push('blip');
  story.index += 1;
  story.chars = 0;
  if (story.index < story.panels.length) return;
  state.story = null;
  if (story.after === 'select') {
    state.mode = 'select';
    state.cursor = Math.max(0, BOSS_ORDER.findIndex((boss) => !state.beaten.includes(boss)));
  } else if (story.after === 'fortaleza') {
    state.fortress = true;
    showBossCard(state, 'vulto');
  } else {
    state.over = true;
    state.overTitle = 'Você venceu!';
    state.overDetail = `${state.score} pontos · Nova Aurora salva`;
  }
}

function stepSelect(state: RoboState, input: ArcadeInput): void {
  const xTap = input.x !== 0 && state.prevX === 0 ? input.x : 0;
  const yTap = input.y !== 0 && state.prevY === 0 ? input.y : 0;
  // Grade 2×2: 0 1 / 2 3.
  if (xTap) state.cursor = (state.cursor % 2 === 0 ? state.cursor + 1 : state.cursor - 1);
  if (yTap) state.cursor = (state.cursor + 2) % 4;
  if (xTap || yTap) state.sounds.push('blip');
  const id = BOSS_ORDER[state.cursor]!;
  if (input.firePressed && !state.beaten.includes(id)) {
    state.sounds.push('start');
    showBossCard(state, id);
  }
}

export const roboBravo = defineArcadeGame<RoboState>({
  id: 'robo-bravo',
  title: 'Robô Bravo',
  width: W,
  height: H,
  background: '#000000',
  hint: {
    keys: '← → andam · ↑ pula e sobe escada · ↓ desce escada (no chão troca de arma) · OK atira.',
    touch: 'Joystick anda (↑ pula, ↓ troca de arma) · FOGO atira.',
  },
  create() {
    const stage = STAGES.tocha();
    return {
      score: 0,
      over: false,
      sounds: [],
      mode: 'story',
      modeFor: 0,
      story: { panels: INTRO, index: 0, chars: 0, after: 'select' },
      shake: 0,
      refill: 0,
      refillIn: 0,
      fortress: false,
      card: 'tocha',
      clock: 0,
      lifts: [],
      particles: [],
      flash: 0,
      cursor: 0,
      beaten: [],
      stage,
      player: newPlayer(0, 0),
      shots: [],
      enemyShots: [],
      enemies: [],
      spawnState: [],
      taken: [],
      pickups: [],
      boss: null,
      camX: 0,
      lives: LIVES,
      weapon: 'bravo',
      ammo: { tocha: 28, geada: 28, faisca: 28, serra: 28 },
      reachedCheckpoint: false,
      inBossRoom: false,
      prevX: 0,
      prevY: 0,
      banner: null,
      pops: [],
    };
  },
  step(state, dt, input) {
    for (const pop of state.pops) pop.age += dt;
    state.pops = state.pops.filter((pop) => pop.age < (pop.big ? 2 : 0.4));
    stepParticles(state, dt);
    if (state.flash > 0) state.flash -= dt;
    if (state.banner) {
      state.banner.age += dt;
      if (state.banner.age > 1.2) state.banner = null;
    }
    state.modeFor -= dt;
    if (state.shake > 0) state.shake -= dt;
    if (state.refill > 0 && state.mode !== 'dead') {
      state.refillIn -= dt;
      if (state.refillIn <= 0) {
        state.refillIn = 0.05;
        state.refill -= 1;
        if (state.player.hp < MAX_HP) {
          state.player.hp += 1;
          state.sounds.push('blop');
        } else {
          state.refill = 0;
        }
      }
    }

    switch (state.mode) {
      case 'story':
        stepStory(state, dt, input);
        break;
      case 'select':
        stepSelect(state, input);
        break;
      case 'bossCard':
        // OK pula o cartão.
        if (state.modeFor <= 0 || (input.firePressed && state.modeFor < 2.8)) loadStage(state, state.card);
        break;
      case 'ready':
        if (state.modeFor <= 0) state.mode = 'play';
        break;
      case 'dead':
        if (state.modeFor <= 0) {
          state.lives -= 1;
          if (state.lives <= 0) {
            state.over = true;
            state.overDetail = `${state.score} pontos · ${state.beaten.length} chefes`;
          } else {
            respawn(state);
          }
        }
        break;
      case 'won':
        if (state.modeFor <= 0) {
          const id = state.stage.boss;
          if (id === 'vulto') tellStory(state, ENDING, 'fim');
          else if (state.beaten.length === BOSS_ORDER.length) tellStory(state, [BOSS_DONE[id], ...FORTRESS], 'fortaleza');
          else tellStory(state, [BOSS_DONE[id]], 'select');
        }
        break;
      case 'bossIntro': {
        state.clock += dt;
        stepLifts(state, dt);
        // Portão fecha, a tela anda até a sala, a barra do chefe enche.
        state.camX += (cameraTarget(state) - state.camX) * Math.min(1, dt * 5);
        if (state.boss) {
          state.boss.hp = Math.min(28, Math.round((1 - Math.max(0, state.modeFor) / 2.2) * 28));
          fall(state, state.boss, dt, false);
        }
        if (state.modeFor <= 0) state.mode = 'boss';
        break;
      }
      case 'play':
      case 'boss': {
        state.clock += dt;
        stepLifts(state, dt);
        stepPlayer(state, dt, input);
        if (state.mode !== 'play' && state.mode !== 'boss') break;
        const p = state.player;
        // Caiu no buraco ou encostou nos espinhos: morte na hora, como no NES.
        const feetCol = Math.floor((p.x + PW / 2) / T);
        const spikes = tileAt(state, feetCol, Math.floor((p.y + PH - 2) / T)) === Tile.Spikes;
        if (p.y > H || (spikes && p.invulnerable <= 0)) {
          die(state);
          break;
        }
        if (!state.reachedCheckpoint && p.x >= state.stage.checkpoint && state.stage.checkpoint > 0) state.reachedCheckpoint = true;
        stepShots(state, dt);
        if (state.mode !== 'play' && state.mode !== 'boss') break;
        stepEnemiesAndItems(state, dt);
        if (state.boss && state.mode === 'boss') stepBoss(state, state.boss, dt);

        // Passou pelo portão: a luta começa.
        const room = (state.stage.doorCol + 1) * T;
        if (state.mode === 'play' && p.x > room + 4) {
          state.inBossRoom = true;
          state.enemies = [];
          state.enemyShots = [];
          state.boss = createBoss(state, state.stage.boss);
          state.boss.hp = 0;
          state.mode = 'bossIntro';
          state.modeFor = 2.2;
          state.sounds.push('pager');
        } else {
          state.camX = cameraTarget(state);
        }
        break;
      }
    }
    state.prevX = input.x;
    state.prevY = input.y;
  },
  draw(ctx, state, now) {
    drawRobo(ctx, state, now);
  },
  music(state) {
    switch (state.mode) {
      case 'story':
        return STORY_THEME;
      case 'select':
      case 'bossCard':
        return TITLE_THEME;
      case 'ready':
      case 'play':
        return STAGE_THEMES[state.stage.boss];
      case 'bossIntro':
      case 'boss':
        return BOSS_THEME;
      case 'won':
        return VICTORY_THEME;
      default:
        return null;
    }
  },
});

