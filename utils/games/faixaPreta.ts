/**
 * Regras do Faixa Preta: briga de rua de um plano só, inspirada nos beat 'em ups do
 * Master System. Seis capítulos com capangas, subchefes e um chefe em arena, cada
 * chefe com um ponto fraco a descobrir. Personagens e arte são próprios.
 *
 * Puro, sem DOM. Passo fixo de 1/60 s, sem alocar por quadro no caminho comum.
 * Controle de TV: só setas e OK. O golpe depende da postura: em pé é soco,
 * abaixado é rasteira, no ar é voadora.
 */
import { rampInt } from '~/utils/games/arcade/difficulty';
export const VIEW_WIDTH = 320;
/** Arena de chefe: mundo menor desenhado maior, como o close-up do gênero. */
export const ARENA_WIDTH = 160;
export const STEP = 1 / 60;
export const MAX_HP = 16;

const WALK_SPEED = 72;
const JUMP_SPEED = 215;
const HIGH_JUMP_SPEED = 275;
const GRAVITY = 620;
const AIR_CONTROL = 58;
const HALF_WIDTH = 8;
const STAND_HEIGHT = 34;
const CROUCH_HEIGHT = 18;
/** Toque em ↓ conta por este tempo: no controle não dá para segurar ↓ e apertar OK. */
const CROUCH_LATCH = 0.35;
const HIGH_JUMP_WINDOW = 0.35;
const MOVE_GRACE = 0.18;
const INVULNERABLE = 1;
const RESPAWN_INVULNERABLE = 2;
const STAGE_TIME = 99;
const MAX_SMALL = 5;
const REFILL_EVERY_KILLS = 10;
const REFILL_KILLS_HP = 3;
const REFILL_SUB_HP = 4;
export const ITEM_HEIGHT = 74;
const PARTICLES = 24;
const LIFE_SCORES = [100000, 300000];
/** Pausa curta no impacto e tremida: é o que dá peso ao golpe, e não custa nada. */
const FREEZE_SMALL = 0.04;
const FREEZE_FOE = 0.07;
const FREEZE_HURT = 0.09;
const FREEZE_BOSS_DOWN = 0.28;
const SHAKE_HURT = 0.2;
const SHAKE_BOSS = 0.14;
const LUNGE = 3;
const FOE_RECOIL = 6;

export type Attack = 'punch' | 'kick' | 'sweep';
export type Pose = 'stand' | 'walk' | 'crouch' | 'air' | Attack | 'hurt';
export type SmallKind = 'runner' | 'leaper' | 'crawler' | 'thrower' | 'dropper';
export type Weapon = 'fists' | 'chain' | 'blade' | 'flame' | 'star';
export type Band = 'high' | 'low';
export type Weakness = 'jump' | 'punch' | 'counter' | 'moving' | 'any';
export type BossAi = 'duelist' | 'brawler' | 'charger' | 'masked' | 'shifter' | 'final';
export type ItemKind = 'hp' | 'time' | 'star';
export type Phase = 'intro' | 'play' | 'boss' | 'clear' | 'over' | 'won';
export type FightState = 'approach' | 'windup' | 'strike' | 'recover' | 'charge' | 'hop';

export type FaixaSound = 'punch' | 'kick' | 'smash' | 'block' | 'hurt' | 'item' | 'clear' | 'over' | 'won' | 'jump';

export interface SubBossDef {
  name: string;
  hp: number;
  speed: number;
  reach: number;
  band: Band;
  weapon: Weapon;
  color: string;
  damage: number;
  windup: number;
  recover: number;
}

export interface BossDef {
  name: string;
  hp: number;
  ai: BossAi;
  weak: Weakness;
  skin: string;
  color: string;
  big?: boolean;
  masked?: boolean;
  /** Dica de uma linha ao primeiro golpe defendido. */
  hint: string;
}

export interface ChapterDef {
  title: string;
  scene: 'village' | 'port' | 'temple' | 'bamboo' | 'forge' | 'tower';
  length: number;
  spawnEvery: number;
  kinds: SmallKind[];
  skin: string;
  subs: SubBossDef[];
  boss: BossDef;
}

const fighter = (name: string, hp: number, speed: number, color: string, damage = 2): SubBossDef => ({
  name, hp, speed, reach: 24, band: 'high', weapon: 'fists', color, damage, windup: 0.45, recover: 0.8,
});

export const CHAPTERS: ChapterDef[] = [
  {
    title: 'A vila',
    scene: 'village',
    length: 1500,
    spawnEvery: 2.6,
    kinds: ['runner', 'runner', 'leaper'],
    skin: '#AA5500',
    subs: [
      // Capítulo 1 é de aprender os golpes: lutadores fracos, lentos e que demoram a bater.
      { ...fighter('Lutador', 2, 30, '#c9772e', 1), windup: 0.65 },
      { ...fighter('Lutador', 3, 34, '#b8542e', 1), windup: 0.6 },
      { ...fighter('Lutador', 3, 38, '#a13a3a'), windup: 0.55 },
      fighter('Lutador', 4, 42, '#7d2f6e'),
    ],
    boss: {
      name: 'Garra', hp: 7, ai: 'duelist', weak: 'jump', skin: '#c79a6e', color: '#2f6f8f',
      hint: 'A guarda dele é alta: ataque pelo ar.',
    },
  },
  {
    title: 'O cais',
    scene: 'port',
    length: 1700,
    spawnEvery: 2,
    kinds: ['runner', 'leaper', 'leaper', 'thrower'],
    skin: '#0055AA',
    subs: [
      { ...fighter('Brutamontes', 5, 40, '#55606e', 3), weapon: 'chain', reach: 44, windup: 0.55 },
      { ...fighter('Brutamontes', 5, 46, '#6e4a55', 2), weapon: 'blade', reach: 30 },
    ],
    boss: {
      name: 'Trovão', hp: 9, ai: 'brawler', weak: 'punch', skin: '#d0a57c', color: '#8f6a2f',
      hint: 'Ele desvia de chutes: use socos.',
    },
  },
  {
    title: 'O templo',
    scene: 'temple',
    length: 1800,
    spawnEvery: 1.6,
    kinds: ['runner', 'crawler', 'leaper', 'crawler'],
    skin: '#AA5555',
    subs: [
      { ...fighter('Judoca', 6, 56, '#22242c', 3), reach: 26, windup: 0.35 },
      { ...fighter('Judoca', 7, 60, '#22242c', 3), reach: 26, windup: 0.32 },
    ],
    boss: {
      name: 'Montanha', hp: 11, ai: 'charger', weak: 'jump', skin: '#d8b08c', color: '#b33a3a', big: true,
      hint: 'Corpo duro: só a voadora derruba.',
    },
  },
  {
    title: 'O bambuzal',
    scene: 'bamboo',
    length: 1900,
    spawnEvery: 1.35,
    kinds: ['dropper', 'crawler', 'thrower', 'leaper'],
    skin: '#AA5500',
    subs: [
      { ...fighter('Sombra', 6, 62, '#7a1f2c', 2), weapon: 'blade', reach: 32, windup: 0.32 },
      { ...fighter('Sombra', 6, 50, '#7a1f2c', 2), weapon: 'star', reach: 130, windup: 0.5, recover: 1 },
    ],
    boss: {
      name: 'Máscara', hp: 10, ai: 'masked', weak: 'counter', skin: '#9fa3ad', color: '#3a2f5c', masked: true,
      hint: 'Ele só abre a guarda ao atacar: revide com soco.',
    },
  },
  {
    title: 'A fundição',
    scene: 'forge',
    length: 2000,
    spawnEvery: 1.15,
    kinds: ['runner', 'thrower', 'dropper', 'crawler', 'leaper'],
    skin: '#AAAA55',
    subs: [
      { ...fighter('Maçarico', 5, 34, '#b5532a', 3), weapon: 'flame', reach: 72, band: 'low', windup: 0.6, recover: 1.1 },
      { ...fighter('Maçarico', 6, 38, '#b5532a', 3), weapon: 'flame', reach: 72, band: 'low', windup: 0.55, recover: 1 },
    ],
    boss: {
      name: 'Serpente', hp: 12, ai: 'shifter', weak: 'moving', skin: '#b9c98e', color: '#2f7a55',
      hint: 'O ponto brilhante muda: alto é soco, baixo é rasteira.',
    },
  },
  {
    title: 'A torre',
    scene: 'tower',
    length: 2100,
    spawnEvery: 1,
    kinds: ['runner', 'leaper', 'crawler', 'thrower', 'dropper'],
    skin: '#AA55AA',
    subs: [
      { ...fighter('Guarda', 7, 58, '#3b3f58', 3), weapon: 'chain', reach: 44, windup: 0.42 },
      { ...fighter('Guarda', 7, 62, '#58303f', 3), weapon: 'blade', reach: 32, windup: 0.3 },
    ],
    boss: {
      name: 'Dragão Negro', hp: 18, ai: 'final', weak: 'any', skin: '#c9a889', color: '#17171f', big: true,
      hint: 'Sem ponto fraco: qualquer golpe vale.',
    },
  },
];

export interface Small {
  kind: SmallKind;
  x: number;
  y: number;
  vy: number;
  facing: -1 | 1;
  timer: number;
  /** > 0: recuando depois de encostar. */
  back: number;
}

export interface Fighter {
  x: number;
  y: number;
  vy: number;
  vx: number;
  facing: -1 | 1;
  state: FightState;
  timer: number;
  hp: number;
  maxHp: number;
  flash: number;
  struck: boolean;
  /** Serpente: onde está o ponto fraco agora. */
  weakBand: Band;
  sub: SubBossDef | null;
  boss: BossDef | null;
}

export interface Projectile {
  x: number;
  y: number;
  vx: number;
  damage: number;
}

export interface Item {
  kind: ItemKind;
  x: number;
  vx: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

export interface Player {
  x: number;
  y: number;
  vy: number;
  vx: number;
  facing: -1 | 1;
  hp: number;
  invulnerable: number;
  star: number;
  hurt: number;
  attack: Attack | null;
  attackTime: number;
  attackHit: boolean;
  cooldown: number;
  crouchLatch: number;
  sinceCrouch: number;
  moveGrace: number;
  lastMove: -1 | 0 | 1;
  walkTime: number;
}

export interface FaixaGame {
  chapter: number;
  phase: Phase;
  phaseTime: number;
  score: number;
  lives: number;
  time: number;
  camera: number;
  player: Player;
  smalls: Small[];
  foe: Fighter | null;
  nextSub: number;
  spawnTimer: number;
  itemTimer: number;
  kills: number;
  shots: Projectile[];
  items: Item[];
  particles: Particle[];
  input: { move: -1 | 0 | 1; crouch: boolean };
  sounds: FaixaSound[];
  message: string;
  messageTime: number;
  hinted: boolean;
  nextLifeScore: number;
  /** Segundos parados no impacto. */
  freeze: number;
  /** Segundos de tremida na tela. */
  shake: number;
  random: () => number;
}

function createPlayer(x: number): Player {
  return {
    x, y: 0, vy: 0, vx: 0, facing: 1, hp: MAX_HP, invulnerable: 0, star: 0, hurt: 0,
    attack: null, attackTime: 0, attackHit: false, cooldown: 0, crouchLatch: 0, sinceCrouch: 9,
    moveGrace: 0, lastMove: 0, walkTime: 0,
  };
}

function startChapter(game: FaixaGame, chapter: number): void {
  game.chapter = chapter;
  game.phase = 'intro';
  game.phaseTime = 0;
  game.time = STAGE_TIME;
  game.camera = 0;
  game.player = createPlayer(40);
  game.smalls.length = 0;
  game.shots.length = 0;
  game.items.length = 0;
  game.foe = null;
  game.nextSub = 0;
  game.spawnTimer = 1;
  game.itemTimer = 6 + game.random() * 6;
  game.kills = 0;
  game.hinted = false;
  game.freeze = 0;
  game.shake = 0;
}

export function createFaixaPreta(chapter = 0, random: () => number = Math.random): FaixaGame {
  const game: FaixaGame = {
    chapter,
    phase: 'intro',
    phaseTime: 0,
    score: 0,
    lives: 3,
    time: STAGE_TIME,
    camera: 0,
    player: createPlayer(40),
    smalls: [],
    foe: null,
    nextSub: 0,
    spawnTimer: 1,
    itemTimer: 8,
    kills: 0,
    shots: [],
    items: [],
    particles: Array.from({ length: PARTICLES }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, color: '#fff' })),
    input: { move: 0, crouch: false },
    sounds: [],
    message: '',
    messageTime: 0,
    hinted: false,
    nextLifeScore: 0,
    freeze: 0,
    shake: 0,
    random,
  };
  startChapter(game, chapter);
  return game;
}

export function isCrouching(game: FaixaGame): boolean {
  const { player } = game;
  return player.y === 0 && (game.input.crouch || player.crouchLatch > 0);
}

export function playerPose(game: FaixaGame): Pose {
  const { player } = game;
  if (player.hurt > 0) return 'hurt';
  if (player.attack) return player.attack;
  if (player.y > 0) return 'air';
  if (isCrouching(game)) return 'crouch';
  return game.input.move ? 'walk' : 'stand';
}

function worldWidth(game: FaixaGame): number {
  return game.phase === 'boss' ? ARENA_WIDTH : VIEW_WIDTH;
}

/* ── Ações do jogador ──────────────────────────────────────────────────── */

export function pressJump(game: FaixaGame): void {
  const { player, input } = game;
  if (!canAct(game) || player.y > 0 || player.hurt > 0) return;
  const high = player.sinceCrouch < HIGH_JUMP_WINDOW;
  player.vy = high ? HIGH_JUMP_SPEED : JUMP_SPEED;
  const direction = input.move || (player.moveGrace > 0 ? player.lastMove : 0);
  player.vx = direction * WALK_SPEED;
  if (direction) player.facing = direction;
  player.crouchLatch = 0;
  player.y = 0.01;
  game.sounds.push('jump');
}

export function pressCrouch(game: FaixaGame): void {
  game.player.crouchLatch = CROUCH_LATCH;
  game.player.sinceCrouch = 0;
}

export function pressAttack(game: FaixaGame): void {
  const { player } = game;
  if (!canAct(game) || player.cooldown > 0 || player.hurt > 0 || player.attack) return;
  const attack: Attack = player.y > 0 ? 'kick' : isCrouching(game) ? 'sweep' : 'punch';
  player.attack = attack;
  player.attackTime = 0;
  player.attackHit = false;
  player.cooldown = attack === 'punch' ? 0.26 : attack === 'sweep' ? 0.34 : 0.4;
  // Só com setas não dá para virar e bater ao mesmo tempo: mira no mais perto.
  const target = nearestFacingTarget(game);
  if (target !== null) player.facing = target;
  if (attack === 'punch') player.x += player.facing * LUNGE;
  game.sounds.push(attack === 'punch' ? 'punch' : 'kick');
}

function canAct(game: FaixaGame): boolean {
  return game.phase === 'play' || game.phase === 'boss';
}

function nearestFacingTarget(game: FaixaGame): -1 | 1 | null {
  const { player } = game;
  let best = 64;
  let side: -1 | 1 | null = null;
  const consider = (x: number): void => {
    const distance = Math.abs(x - player.x);
    if (distance < best) {
      best = distance;
      side = x < player.x ? -1 : 1;
    }
  };
  for (const small of game.smalls) consider(small.x);
  if (game.foe) consider(game.foe.x);
  return side;
}

/* ── Golpe do jogador: faixas de altura do que ele acerta ──────────────── */

const ATTACK_SPEC: Record<Attack, { from: number; to: number; duration: number; reach: number; low: number; high: number }> = {
  punch: { from: 0.05, to: 0.17, duration: 0.22, reach: 25, low: 18, high: 34 },
  sweep: { from: 0.05, to: 0.2, duration: 0.28, reach: 28, low: 0, high: 12 },
  kick: { from: 0.03, to: 0.4, duration: 0.45, reach: 25, low: 0, high: 34 },
};

function attackReaches(game: FaixaGame, x: number, halfWidth: number, y: number, height: number): boolean {
  const { player } = game;
  if (!player.attack) return false;
  const spec = ATTACK_SPEC[player.attack];
  if (player.attackTime < spec.from || player.attackTime > spec.to) return false;
  const near = player.facing > 0 ? player.x : player.x - spec.reach;
  const far = near + spec.reach;
  if (x + halfWidth < near || x - halfWidth > far) return false;
  const low = player.y + spec.low;
  const high = player.y + spec.high;
  return y < high && y + height > low;
}

function burst(game: FaixaGame, x: number, y: number, color: string, count: number): void {
  let left = count;
  for (const particle of game.particles) {
    if (particle.life > 0) continue;
    particle.x = x;
    particle.y = y;
    particle.vx = (game.random() - 0.5) * 170;
    particle.vy = 40 + game.random() * 120;
    particle.life = 0.45;
    particle.color = color;
    if ((left -= 1) === 0) return;
  }
}

function addScore(game: FaixaGame, points: number): void {
  game.score += points;
  const threshold = LIFE_SCORES[game.nextLifeScore];
  if (threshold !== undefined && game.score >= threshold) {
    game.nextLifeScore += 1;
    game.lives += 1;
    game.sounds.push('item');
  }
}

function hurtPlayer(game: FaixaGame, damage: number, from: number): boolean {
  const { player } = game;
  if (player.invulnerable > 0 || player.star > 0) return false;
  player.hp -= damage;
  player.invulnerable = INVULNERABLE;
  player.hurt = 0.3;
  player.attack = null;
  player.vx = (player.x < from ? -1 : 1) * 60;
  game.freeze = FREEZE_HURT;
  game.shake = SHAKE_HURT;
  game.sounds.push('hurt');
  if (player.hp <= 0) loseLife(game);
  return true;
}

function loseLife(game: FaixaGame): void {
  game.lives -= 1;
  if (game.lives <= 0) {
    game.phase = 'over';
    game.phaseTime = 0;
    game.player.hp = 0;
    game.sounds.push('over');
    return;
  }
  // Chefe e subchefe seguem machucados: tentar de novo não recomeça a luta.
  const { player } = game;
  player.hp = MAX_HP;
  player.invulnerable = RESPAWN_INVULNERABLE;
  player.hurt = 0;
  player.y = 0;
  player.vy = 0;
  game.time = STAGE_TIME;
  game.smalls.length = 0;
  game.shots.length = 0;
}

/* ── Capangas ──────────────────────────────────────────────────────────── */

function spawnSmall(game: FaixaGame): void {
  const chapter = CHAPTERS[game.chapter];
  // Capangas ao mesmo tempo: 2 no 1º capítulo, até MAX_SMALL no último.
  if (!chapter || game.smalls.length >= rampInt(game.chapter + 1, 2, MAX_SMALL, CHAPTERS.length)) return;
  const kind = chapter.kinds[Math.floor(game.random() * chapter.kinds.length)] ?? 'runner';
  const fromRight = game.random() < 0.72;
  const x = kind === 'dropper'
    ? game.player.x + (game.random() < 0.5 ? -1 : 1) * (50 + game.random() * 50)
    : game.camera + (fromRight ? VIEW_WIDTH + 12 : -12);
  game.smalls.push({
    kind,
    x,
    y: kind === 'dropper' ? 150 : 0,
    vy: 0,
    facing: x < game.player.x ? 1 : -1,
    timer: kind === 'thrower' ? 1 : 0,
    back: 0,
  });
}

function smallHeight(small: Small): number {
  return small.kind === 'crawler' ? 12 : 30;
}

function stepSmalls(game: FaixaGame): void {
  const { player } = game;
  for (let index = game.smalls.length - 1; index >= 0; index -= 1) {
    // Perder uma vida no meio do laço esvazia a lista.
    const small = game.smalls[index];
    if (!small) return;
    const toward: -1 | 1 = small.x < player.x ? 1 : -1;
    small.facing = toward;

    if (attackReaches(game, small.x, 8, small.y, smallHeight(small))) {
      burst(game, small.x, small.y + 14, CHAPTERS[game.chapter]?.skin ?? '#888', 6);
      game.smalls.splice(index, 1);
      addScore(game, 100);
      game.freeze = FREEZE_SMALL;
      game.sounds.push('smash');
      game.kills += 1;
      if (game.kills % REFILL_EVERY_KILLS === 0) player.hp = Math.min(MAX_HP, player.hp + REFILL_KILLS_HP);
      continue;
    }

    if (small.back > 0) {
      small.back -= STEP;
      small.x -= toward * 55 * STEP;
    } else if (small.kind === 'thrower') {
      if (Math.abs(small.x - player.x) > 110) small.x += toward * 40 * STEP;
      small.timer -= STEP;
      if (small.timer <= 0) {
        small.timer = 2.1;
        game.shots.push({ x: small.x + toward * 8, y: 24, vx: toward * 105, damage: 1 });
      }
    } else if (small.kind === 'leaper' && small.y === 0 && Math.abs(small.x - player.x) < 62) {
      small.vy = 190;
      small.y = 0.01;
    } else {
      small.x += toward * (small.kind === 'crawler' ? 34 : small.kind === 'leaper' ? 62 : 52) * STEP;
    }

    if (small.y > 0) {
      small.vy -= GRAVITY * STEP;
      small.y += small.vy * STEP;
      if (small.kind === 'leaper') small.x += toward * 70 * STEP;
      if (small.y <= 0) {
        small.y = 0;
        small.vy = 0;
      }
    }

    if (Math.abs(small.x - player.x) < HALF_WIDTH + 6 && overlapsPlayerHeight(game, small.y, smallHeight(small))) {
      if (player.star > 0) {
        burst(game, small.x, small.y + 14, '#ffe27a', 6);
        game.smalls.splice(index, 1);
        addScore(game, 100);
        game.kills += 1;
        continue;
      }
      if (hurtPlayer(game, 1, small.x)) small.back = 0.45;
      if (game.phase === 'over' || game.smalls.length === 0) return;
    }

    // Saiu de vista para trás: some, sem gastar a vaga dos que vêm.
    if (small.x < game.camera - 40 || small.x > game.camera + VIEW_WIDTH + 40) game.smalls.splice(index, 1);
  }
}

function overlapsPlayerHeight(game: FaixaGame, y: number, height: number): boolean {
  const { player } = game;
  const top = player.y + (isCrouching(game) ? CROUCH_HEIGHT : STAND_HEIGHT);
  return y < top && y + height > player.y;
}

/* ── Subchefes e chefes ────────────────────────────────────────────────── */

function createFoe(x: number, sub: SubBossDef | null, boss: BossDef | null): Fighter {
  const hp = sub?.hp ?? boss?.hp ?? 1;
  return { x, y: 0, vy: 0, vx: 0, facing: -1, state: 'approach', timer: 0, hp, maxHp: hp, flash: 0, struck: false, weakBand: 'high', sub, boss };
}

/** Altura do golpe do chefe: baixo se pula, alto se abaixa. */
function strikeHits(game: FaixaGame, foe: Fighter, reach: number, band: Band): boolean {
  const { player } = game;
  const near = foe.facing > 0 ? foe.x : foe.x - reach;
  if (player.x + HALF_WIDTH < near || player.x - HALF_WIDTH > near + reach) return false;
  return band === 'high' ? overlapsPlayerHeight(game, 18, 16) : overlapsPlayerHeight(game, 0, 14);
}

function foeReach(foe: Fighter): number {
  return foe.sub?.reach ?? (foe.boss?.ai === 'duelist' ? 40 : foe.boss?.ai === 'final' ? 34 : 28);
}

function foeBand(foe: Fighter): Band {
  if (foe.sub) return foe.sub.band;
  return foe.boss?.ai === 'shifter' && foe.weakBand === 'low' ? 'low' : 'high';
}

function foeDamage(foe: Fighter): number {
  if (foe.sub) return foe.sub.damage;
  return foe.boss?.ai === 'final' ? 3 : foe.boss?.ai === 'charger' ? 3 : 2;
}

/** Fúria: o Dragão Negro acelera na metade da vida. */
function foeHaste(foe: Fighter): number {
  return foe.boss?.ai === 'final' && foe.hp <= foe.maxHp / 2 ? 0.72 : 1;
}

function foeOpen(foe: Fighter): boolean {
  return foe.state === 'windup' || foe.state === 'strike' || foe.state === 'recover';
}

/** A resposta é o motivo do jogo: cada chefe só cai com um golpe certo. */
function attackWorks(game: FaixaGame, foe: Fighter): boolean {
  const attack = game.player.attack;
  const weak = foe.boss?.weak;
  if (!weak || weak === 'any') return true;
  if (weak === 'jump') return attack === 'kick';
  if (weak === 'punch') return attack === 'punch';
  if (weak === 'counter') return attack === 'punch' && foeOpen(foe);
  return foe.weakBand === 'high' ? attack === 'punch' : attack === 'sweep';
}

function hitFoe(game: FaixaGame): void {
  const { player } = game;
  const foe = game.foe;
  if (!foe || player.attackHit || !attackReaches(game, foe.x, foe.boss?.big ? 14 : 10, foe.y, foe.boss?.big ? 42 : 34)) return;
  player.attackHit = true;
  if (!attackWorks(game, foe)) {
    burst(game, foe.x, foe.y + 20, '#ffffff', 2);
    game.sounds.push('block');
    if (!game.hinted && foe.boss) {
      game.hinted = true;
      game.message = foe.boss.hint;
      game.messageTime = 3.5;
    }
    return;
  }
  foe.hp -= 1;
  foe.flash = 0.14;
  game.freeze = FREEZE_FOE;
  if (foe.boss) game.shake = SHAKE_BOSS;
  if (foe.state !== 'charge' && foe.state !== 'hop') foe.x += player.facing * FOE_RECOIL;
  addScore(game, foe.boss ? 500 : 200);
  game.sounds.push('smash');
  burst(game, foe.x, foe.y + 22, '#ffd27a', 3);
  // Apanhou no preparo do golpe: perde o golpe. Chefe que carrega não para.
  if (foe.state === 'windup' && !foe.boss) {
    foe.state = 'recover';
    foe.timer = 0.3;
  }
  if (foe.hp <= 0) defeatFoe(game, foe);
}

function defeatFoe(game: FaixaGame, foe: Fighter): void {
  burst(game, foe.x, foe.y + 20, foe.boss?.color ?? foe.sub?.color ?? '#fff', 16);
  game.foe = null;
  game.shots.length = 0;
  if (foe.boss) {
    game.freeze = FREEZE_BOSS_DOWN;
    game.shake = FREEZE_BOSS_DOWN * 2;
    addScore(game, 10000 * (game.chapter + 1));
    addScore(game, Math.ceil(game.time) * 200);
    game.phase = 'clear';
    game.phaseTime = 0;
    game.sounds.push('clear');
    return;
  }
  addScore(game, 2000);
  game.player.hp = Math.min(MAX_HP, game.player.hp + REFILL_SUB_HP);
}

function startStrike(foe: Fighter, windup: number): void {
  foe.state = 'windup';
  foe.timer = windup;
  foe.struck = false;
}

function stepSubBoss(game: FaixaGame, foe: Fighter, def: SubBossDef): void {
  const { player } = game;
  const distance = Math.abs(foe.x - player.x);
  const toward: -1 | 1 = foe.x < player.x ? 1 : -1;
  foe.timer -= STEP;
  if (foe.state === 'approach') {
    foe.facing = toward;
    if (distance > def.reach - 4) foe.x += toward * def.speed * STEP;
    else startStrike(foe, def.windup);
    if (def.weapon === 'star' && foe.timer <= 0) startStrike(foe, def.windup);
  } else if (foe.state === 'windup') {
    if (foe.timer <= 0) {
      foe.state = 'strike';
      foe.timer = 0.2;
      if (def.weapon === 'star') game.shots.push({ x: foe.x + foe.facing * 10, y: 26, vx: foe.facing * 130, damage: def.damage });
    }
  } else if (foe.state === 'strike') {
    if (!foe.struck && def.weapon !== 'star' && strikeHits(game, foe, def.reach, def.band)) foe.struck = hurtPlayer(game, def.damage, foe.x);
    if (foe.timer <= 0) {
      foe.state = 'recover';
      foe.timer = def.recover;
    }
  } else if (foe.timer <= 0) {
    foe.state = 'approach';
    foe.timer = 1.2;
  }
}

function stepBoss(game: FaixaGame, foe: Fighter, def: BossDef): void {
  const { player } = game;
  const distance = Math.abs(foe.x - player.x);
  const toward: -1 | 1 = foe.x < player.x ? 1 : -1;
  const haste = foeHaste(foe);
  foe.timer -= STEP;

  if (def.ai === 'shifter') {
    const cycle = Math.floor(game.phaseTime / 1.4) % 2;
    foe.weakBand = cycle === 0 ? 'high' : 'low';
  }

  switch (foe.state) {
    case 'approach': {
      foe.facing = toward;
      const reach = foeReach(foe);
      if (def.ai === 'masked') {
        // Fica na guarda e só avança para atacar.
        if (distance > reach - 2) foe.x += toward * 34 * STEP;
        if (foe.timer <= 0) startStrike(foe, 0.5);
      } else if (def.ai === 'charger' && distance > 64 && foe.timer <= 0) {
        startStrike(foe, 0.6);
        foe.vx = toward * 150; // na hora da batida, corre em vez de bater
      } else if ((def.ai === 'charger' || def.ai === 'final') && distance < 58 && distance > 26 && foe.timer <= 0) {
        foe.state = 'hop';
        foe.y = 0.01;
        foe.vy = 220;
        foe.vx = toward * 62;
      } else if (distance > reach - 4) {
        foe.x += toward * (def.ai === 'final' ? 58 : def.ai === 'duelist' ? 44 : 40) * STEP;
      } else if (foe.timer <= 0) {
        startStrike(foe, (def.ai === 'duelist' ? 0.55 : 0.48) * haste);
      }
      break;
    }
    case 'windup':
      if (foe.timer <= 0) {
        if (foe.vx) {
          foe.state = 'charge';
          foe.timer = 1.1;
        } else {
          foe.state = 'strike';
          foe.timer = 0.22;
        }
      }
      break;
    case 'strike':
      if (!foe.struck && strikeHits(game, foe, foeReach(foe), foeBand(foe))) foe.struck = hurtPlayer(game, foeDamage(foe), foe.x);
      if (foe.timer <= 0) {
        foe.state = 'recover';
        foe.timer = (def.ai === 'masked' ? 0.65 : 0.8) * haste;
      }
      break;
    case 'charge':
      foe.x += foe.vx * STEP;
      if (Math.abs(foe.x - player.x) < 20 && player.y < 24) hurtPlayer(game, foeDamage(foe), foe.x);
      if (foe.timer <= 0 || foe.x < 14 || foe.x > ARENA_WIDTH - 14) {
        foe.vx = 0;
        foe.state = 'recover';
        foe.timer = 0.9 * haste;
      }
      break;
    case 'hop':
      foe.vy -= GRAVITY * STEP;
      foe.y += foe.vy * STEP;
      foe.x += foe.vx * STEP;
      if (foe.y <= 0) {
        foe.y = 0;
        foe.vy = 0;
        foe.vx = 0;
        // Pouso treme o chão: quem está de pé perto apanha, quem pulou escapa.
        if (Math.abs(foe.x - player.x) < 26 && player.y === 0) hurtPlayer(game, foeDamage(foe), foe.x);
        foe.state = 'recover';
        foe.timer = 0.8 * haste;
      }
      break;
    default:
      if (foe.timer <= 0) {
        foe.state = 'approach';
        foe.timer = (def.ai === 'masked' ? 1.1 : 0.5) * haste;
      }
  }
  foe.x = Math.max(14, Math.min(ARENA_WIDTH - 14, foe.x));
}

/* ── Passo ─────────────────────────────────────────────────────────────── */

function stepPlayer(game: FaixaGame): void {
  const { player, input } = game;
  player.invulnerable = Math.max(0, player.invulnerable - STEP);
  player.star = Math.max(0, player.star - STEP);
  player.hurt = Math.max(0, player.hurt - STEP);
  player.cooldown = Math.max(0, player.cooldown - STEP);
  player.crouchLatch = Math.max(0, player.crouchLatch - STEP);
  player.sinceCrouch += STEP;
  player.moveGrace = Math.max(0, player.moveGrace - STEP);
  if (input.move) {
    player.lastMove = input.move;
    player.moveGrace = MOVE_GRACE;
  }

  if (player.attack) {
    player.attackTime += STEP;
    if (player.attackTime >= ATTACK_SPEC[player.attack].duration) player.attack = null;
  }

  if (player.y > 0) {
    player.vy -= GRAVITY * STEP;
    player.y += player.vy * STEP;
    if (input.move) player.vx = input.move * AIR_CONTROL;
    player.x += player.vx * STEP;
    if (player.y <= 0) {
      player.y = 0;
      player.vy = 0;
      player.vx = 0;
      if (player.attack === 'kick') player.attack = null;
    }
  } else if (player.hurt > 0) {
    player.x += player.vx * STEP;
  } else if (input.move && !isCrouching(game) && !(player.attack && player.attack !== 'kick')) {
    player.x += input.move * WALK_SPEED * STEP;
    player.facing = input.move;
    player.walkTime += STEP;
  }

  const left = game.camera + HALF_WIDTH;
  const right = game.camera + worldWidth(game) - HALF_WIDTH;
  player.x = Math.max(left, Math.min(right, player.x));
}

function stepShots(game: FaixaGame): void {
  for (let index = game.shots.length - 1; index >= 0; index -= 1) {
    const shot = game.shots[index];
    if (!shot) return;
    shot.x += shot.vx * STEP;
    if (Math.abs(shot.x - game.player.x) < HALF_WIDTH + 3 && overlapsPlayerHeight(game, shot.y, 5)) {
      hurtPlayer(game, shot.damage, shot.x);
      game.shots.splice(index, 1);
      if (game.phase === 'over') return;
    } else if (shot.x < game.camera - 10 || shot.x > game.camera + worldWidth(game) + 10) {
      game.shots.splice(index, 1);
    }
  }
}

function stepItems(game: FaixaGame): void {
  const { player } = game;
  game.itemTimer -= STEP;
  if (game.itemTimer <= 0 && game.items.length === 0) {
    game.itemTimer = 14 + game.random() * 8;
    const roll = game.random();
    const kind: ItemKind = roll < 0.45 ? 'hp' : roll < 0.8 ? 'time' : 'star';
    const fromLeft = game.random() < 0.5;
    game.items.push({ kind, x: game.camera + (fromLeft ? -8 : VIEW_WIDTH + 8), vx: fromLeft ? 42 : -42 });
  }
  for (let index = game.items.length - 1; index >= 0; index -= 1) {
    const item = game.items[index]!;
    item.x += item.vx * STEP;
    const top = player.y + STAND_HEIGHT;
    if (Math.abs(item.x - player.x) < 14 && top >= ITEM_HEIGHT) {
      if (item.kind === 'hp') player.hp = Math.min(MAX_HP, player.hp + 6);
      else if (item.kind === 'time') game.time = Math.min(STAGE_TIME, game.time + 30);
      else player.star = 6;
      addScore(game, 1000);
      game.sounds.push('item');
      game.items.splice(index, 1);
    } else if (item.x < game.camera - 20 || item.x > game.camera + VIEW_WIDTH + 20) {
      game.items.splice(index, 1);
    }
  }
}

function stepParticles(game: FaixaGame): void {
  for (const particle of game.particles) {
    if (particle.life <= 0) continue;
    particle.life -= STEP;
    particle.vy -= 420 * STEP;
    particle.x += particle.vx * STEP;
    particle.y = Math.max(0, particle.y + particle.vy * STEP);
  }
}

function enterBoss(game: FaixaGame, def: BossDef): void {
  game.phase = 'boss';
  game.phaseTime = 0;
  game.camera = 0;
  game.time = STAGE_TIME;
  game.smalls.length = 0;
  game.shots.length = 0;
  game.items.length = 0;
  game.player.x = 30;
  game.player.facing = 1;
  game.player.vx = 0;
  game.foe = createFoe(ARENA_WIDTH - 26, null, def);
  game.foe.timer = 1.2;
}

function stepPlay(game: FaixaGame, chapter: ChapterDef): void {
  const { player } = game;
  stepPlayer(game);

  // A câmera só anda para a frente e para diante do subchefe.
  if (!game.foe) game.camera = Math.max(game.camera, Math.min(chapter.length - VIEW_WIDTH, player.x - VIEW_WIDTH * 0.42));

  const nextSub = chapter.subs[game.nextSub];
  if (nextSub && !game.foe) {
    const at = (chapter.length * (game.nextSub + 1)) / (chapter.subs.length + 1);
    if (player.x >= at) {
      game.foe = createFoe(game.camera + VIEW_WIDTH + 10, nextSub, null);
      game.foe.timer = 1.2;
      game.nextSub += 1;
    }
  }

  if (!game.foe) {
    game.spawnTimer -= STEP;
    if (game.spawnTimer <= 0) {
      game.spawnTimer = chapter.spawnEvery * (0.75 + game.random() * 0.5);
      spawnSmall(game);
    }
  }

  stepSmalls(game);
  if (game.phase !== 'play') return;
  if (game.foe?.sub) {
    stepSubBoss(game, game.foe, game.foe.sub);
    if (game.phase !== 'play') return;
    hitFoe(game);
  }
  stepShots(game);
  if (game.phase !== 'play') return;
  stepItems(game);

  if (!game.foe && game.nextSub >= chapter.subs.length && player.x >= chapter.length - 30) enterBoss(game, chapter.boss);
}

function stepBossPhase(game: FaixaGame): void {
  const foe = game.foe;
  if (!foe?.boss) return;
  stepPlayer(game);
  if (foe.flash > 0) foe.flash -= STEP;
  stepBoss(game, foe, foe.boss);
  if (game.phase !== 'boss') return;
  hitFoe(game);
  if (game.phase !== 'boss') return;
  stepShots(game);
}

/** Avança 1/60 s. A tela chama quantas vezes o relógio pedir (ver `MAX_STEPS`). */
export function stepFaixaPreta(game: FaixaGame): void {
  stepParticles(game);
  if (game.shake > 0) game.shake -= STEP;
  if (game.freeze > 0) {
    game.freeze -= STEP;
    return;
  }
  game.phaseTime += STEP;
  if (game.messageTime > 0) game.messageTime -= STEP;

  if (game.phase === 'over' || game.phase === 'won') return;
  if (game.phase === 'intro') {
    if (game.phaseTime >= 1.8) {
      game.phase = 'play';
      game.phaseTime = 0;
    }
    return;
  }
  if (game.phase === 'clear') {
    if (game.phaseTime >= 2.4) {
      if (game.chapter + 1 >= CHAPTERS.length) {
        game.phase = 'won';
        game.sounds.push('won');
      } else {
        startChapter(game, game.chapter + 1);
      }
    }
    return;
  }

  game.time = Math.max(0, game.time - STEP);
  if (game.time === 0) {
    loseLife(game);
    if (game.lives <= 0) return;
  }

  const chapter = CHAPTERS[game.chapter];
  if (!chapter) return;
  if (game.phase === 'play') {
    if (game.foe && game.foe.flash > 0) game.foe.flash -= STEP;
    stepPlay(game, chapter);
  } else if (game.phase === 'boss') {
    stepBossPhase(game);
  }
}
