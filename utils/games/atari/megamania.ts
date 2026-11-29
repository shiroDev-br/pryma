/**
 * Megamania: ondas de objetos (hambúrgueres, biscoitos, insetos, pneus…) varrem
 * a tela soltando bombas. O tiro sobe e acompanha a nave para os lados, como no
 * original. A energia acaba durante a onda: limpe antes. O que sobra vira bônus.
 *
 * Onda 1 é de aprender: poucos objetos, lentos, uma bomba por vez e muita energia.
 */
import { clamp, defineArcadeGame, drawSprite, overlaps, randomBetween, randomInt, wrap, type ArcadeState } from '~/utils/games/arcade/types';
import { ramp, rampInt } from '~/utils/games/arcade/difficulty';
import { drawText } from '~/utils/games/arcade/pixelFont';

const W = 160;
const H = 120;
const SHIP_Y = 100;
const SHIP_W = 9;
const SHIP_SPEED = 78;
const SHOT_SPEED = 170;
const FLOOR = 108;
const ENEMY_W = 8;
const ENEMY_H = 6;
const PER_ROW = 6;
const ROW_GAP = 13;
const FIRST_ROW = 16;
const LIVES = 3;
const EXTRA_LIFE_EVERY = 10_000;

const SHIP = ['....#....', '...###...', '.#######.', '#########', '##.###.##'];

/** Movimento de cada tipo de onda. */
type Pattern = 'sweep' | 'wave' | 'descend' | 'weave';

interface Kind {
  name: string;
  color: string;
  pattern: Pattern;
  sprite: readonly string[];
}

const KINDS: readonly Kind[] = [
  { name: 'HAMBURGUERES', color: '#e8a040', pattern: 'sweep', sprite: ['.######.', '########', '#.#.#.#.', '########', '########', '.######.'] },
  { name: 'BISCOITOS', color: '#c98a4a', pattern: 'wave', sprite: ['..####..', '.#.##.#.', '########', '##.##.##', '.######.', '..####..'] },
  { name: 'INSETOS', color: '#7ee05a', pattern: 'weave', sprite: ['#......#', '.#.##.#.', '..####..', '.######.', '#.####.#', '..#..#..'] },
  { name: 'PNEUS', color: '#c9c9c9', pattern: 'descend', sprite: ['..####..', '.##..##.', '##.##.##', '##.##.##', '.##..##.', '..####..'] },
  { name: 'DIAMANTES', color: '#5ad0e0', pattern: 'wave', sprite: ['...##...', '..####..', '.######.', '.######.', '..####..', '...##...'] },
  { name: 'FERROS', color: '#e05ad8', pattern: 'weave', sprite: ['...#####', '..######', '.#######', '########', '########', '........'] },
  { name: 'GRAVATAS', color: '#e84a4a', pattern: 'sweep', sprite: ['##....##', '###..###', '########', '########', '###..###', '##....##'] },
  { name: 'DADOS', color: '#f2f2f2', pattern: 'descend', sprite: ['########', '#.####.#', '########', '###..###', '#.####.#', '########'] },
];

interface Enemy {
  /** Posição base da fileira (a forma da onda soma por cima). */
  x: number;
  y: number;
  phase: number;
  alive: boolean;
}

interface Shot {
  x: number;
  y: number;
}

interface MegamaniaState extends ArcadeState {
  shipX: number;
  shot: Shot | null;
  enemies: Enemy[];
  bombs: Shot[];
  bombIn: number;
  wave: number;
  clock: number;
  energy: number;
  lowWarned: boolean;
  lives: number;
  nextLife: number;
  deadFor: number;
  /** Contando o bônus da energia que sobrou (a barra esvazia em pontos). */
  bonusFor: number;
  banner: { text: string; age: number } | null;
  pops: { x: number; y: number; age: number }[];
}

function kindOf(wave: number): Kind {
  return KINDS[(wave - 1) % KINDS.length]!;
}

function speedOf(wave: number): number {
  return ramp(wave, 16, 62);
}

/** Segundos de energia por onda: sobra tempo no começo, aperta no fim. */
function energySeconds(wave: number): number {
  return ramp(wave, 40, 20);
}

function newWave(state: MegamaniaState): void {
  const count = rampInt(state.wave, 6, 18);
  const rows = Math.ceil(count / PER_ROW);
  const spacing = W / PER_ROW;
  state.enemies = Array.from({ length: count }, (_, i) => ({
    x: (i % PER_ROW) * spacing + (Math.floor(i / PER_ROW) % 2) * (spacing / 2),
    y: FIRST_ROW + Math.floor(i / PER_ROW) * ROW_GAP + (rows === 1 ? ROW_GAP : 0),
    phase: Math.random() * Math.PI * 2,
    alive: true,
  }));
  state.bombs = [];
  state.shot = null;
  state.energy = 1;
  state.lowWarned = false;
  state.clock = 0;
  state.bombIn = 1.5;
  state.banner = { text: kindOf(state.wave).name, age: 0 };
}

/** Onde o inimigo está agora: a forma da onda em cima da posição base. */
function enemyAt(state: MegamaniaState, enemy: Enemy): { x: number; y: number } {
  const kind = kindOf(state.wave);
  const t = state.clock;
  switch (kind.pattern) {
    case 'sweep':
      return { x: wrap(enemy.x, W + ENEMY_W) - ENEMY_W, y: enemy.y };
    case 'wave':
      return { x: wrap(enemy.x, W + ENEMY_W) - ENEMY_W, y: enemy.y + Math.sin(t * 2.4 + enemy.phase) * 6 };
    case 'weave':
      return { x: wrap(enemy.x + Math.sin(t * 1.8 + enemy.phase) * 14, W + ENEMY_W) - ENEMY_W, y: enemy.y + Math.cos(t * 1.3 + enemy.phase) * 5 };
    case 'descend':
      // Descem devagar e voltam por cima; perto da nave viram perigo de encostar.
      return { x: wrap(enemy.x, W + ENEMY_W) - ENEMY_W, y: FIRST_ROW + wrap(enemy.y - FIRST_ROW + t * ramp(state.wave, 3, 9), FLOOR - FIRST_ROW) };
  }
}

function addScore(state: MegamaniaState, points: number): void {
  state.score += points;
  if (state.score >= state.nextLife) {
    state.nextLife += EXTRA_LIFE_EVERY;
    state.lives += 1;
    state.sounds.push('extraLife');
  }
}

function loseLife(state: MegamaniaState): void {
  state.lives -= 1;
  state.pops.push({ x: state.shipX + SHIP_W / 2, y: SHIP_Y + 2, age: 0 });
  state.sounds.push('crash');
  state.shot = null;
  state.bombs = [];
  if (state.lives <= 0) {
    state.over = true;
    state.overDetail = `${state.score} pontos · onda ${state.wave}`;
    return;
  }
  state.deadFor = 1.4;
}

export const megamania = defineArcadeGame<MegamaniaState>({
  id: 'megamania',
  title: 'Megamania',
  width: W,
  height: H,
  background: '#000000',
  hint: {
    keys: '← → movem · OK atira (o tiro acompanha a nave). Limpe a onda antes de a energia acabar.',
    touch: 'Joystick para os lados · FOGO atira. Limpe a onda antes de a energia acabar.',
  },
  create() {
    const state: MegamaniaState = {
      score: 0,
      over: false,
      sounds: [],
      shipX: W / 2 - SHIP_W / 2,
      shot: null,
      enemies: [],
      bombs: [],
      bombIn: 1.5,
      wave: 1,
      clock: 0,
      energy: 1,
      lowWarned: false,
      lives: LIVES,
      nextLife: EXTRA_LIFE_EVERY,
      deadFor: 0,
      bonusFor: 0,
      banner: null,
      pops: [],
    };
    newWave(state);
    return state;
  },
  step(state, dt, input) {
    for (const pop of state.pops) pop.age += dt;
    state.pops = state.pops.filter((pop) => pop.age < 0.5);
    if (state.banner) {
      state.banner.age += dt;
      if (state.banner.age > 1.8) state.banner = null;
    }

    // Fim de onda: a energia que sobrou vira pontos, um tanto por quadro.
    if (state.bonusFor > 0) {
      const drain = Math.min(state.energy, dt * 1.2);
      state.energy -= drain;
      addScore(state, Math.round(drain * 100) * 5);
      if (state.energy <= 0) {
        state.bonusFor = 0;
        state.wave += 1;
        state.sounds.push('bonus');
        newWave(state);
      }
      return;
    }

    if (state.deadFor > 0) {
      state.deadFor -= dt;
      if (state.deadFor <= 0) {
        state.energy = 1;
        state.lowWarned = false;
        state.shipX = W / 2 - SHIP_W / 2;
      }
      return;
    }

    state.clock += dt;
    state.shipX = clamp(state.shipX + input.x * SHIP_SPEED * dt, 2, W - SHIP_W - 2);

    // Energia.
    state.energy -= dt / energySeconds(state.wave);
    if (state.energy < 0.25 && !state.lowWarned) {
      state.lowWarned = true;
      state.sounds.push('lowFuel');
    }
    if (state.energy <= 0) {
      state.energy = 0;
      state.banner = { text: 'SEM ENERGIA', age: 0 };
      loseLife(state);
      return;
    }

    // Tiro guiado: sobe e segue a nave para os lados.
    if ((input.firePressed || input.fire) && !state.shot) {
      state.shot = { x: state.shipX + SHIP_W / 2, y: SHIP_Y - 2 };
      state.sounds.push('laser');
    }
    if (state.shot) {
      state.shot.y -= SHOT_SPEED * dt;
      state.shot.x = state.shipX + SHIP_W / 2;
      if (state.shot.y < 8) state.shot = null;
    }

    // Formação anda para a direita (as ondas "descend" também descem).
    const speed = speedOf(state.wave);
    for (const enemy of state.enemies) enemy.x += speed * dt;

    const ship = { x: state.shipX + 1, y: SHIP_Y + 1, w: SHIP_W - 2, h: 4 };
    let hit = false;
    for (const enemy of state.enemies) {
      if (!enemy.alive) continue;
      const at = enemyAt(state, enemy);
      const box = { x: at.x, y: at.y, w: ENEMY_W, h: ENEMY_H };
      if (state.shot && overlaps(box, { x: state.shot.x, y: state.shot.y, w: 1, h: 4 })) {
        enemy.alive = false;
        state.shot = null;
        addScore(state, 10 + Math.min(state.wave, 9) * 10);
        state.pops.push({ x: at.x + 4, y: at.y + 3, age: 0 });
        state.sounds.push('boom');
        continue;
      }
      if (overlaps(box, ship)) hit = true;
    }

    // Bombas: saem de um objeto vivo, de preferência acima da nave.
    state.bombIn -= dt;
    const alive = state.enemies.filter((enemy) => enemy.alive);
    if (state.bombIn <= 0 && alive.length && state.bombs.length < rampInt(state.wave, 1, 4, 8)) {
      state.bombIn = randomBetween(0.6, 1.4) * ramp(state.wave, 1.8, 0.4);
      const near = alive.filter((enemy) => Math.abs(enemyAt(state, enemy).x - state.shipX) < 30);
      const pool = near.length && Math.random() < 0.6 ? near : alive;
      const from = enemyAt(state, pool[randomInt(0, pool.length - 1)]!);
      state.bombs.push({ x: from.x + ENEMY_W / 2, y: from.y + ENEMY_H });
    }
    const bombSpeed = ramp(state.wave, 38, 95);
    state.bombs = state.bombs.filter((bomb) => {
      bomb.y += bombSpeed * dt;
      if (overlaps({ x: bomb.x, y: bomb.y, w: 1, h: 3 }, ship)) hit = true;
      return bomb.y < FLOOR;
    });

    if (hit) {
      loseLife(state);
      return;
    }

    if (!alive.length) {
      state.bonusFor = 1;
      state.shot = null;
      state.bombs = [];
    }
  },
  draw(ctx, state, now) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    // Estrelas paradas (sempre as mesmas).
    ctx.fillStyle = '#3a3a5a';
    for (let i = 0; i < 24; i += 1) ctx.fillRect((i * 53) % W, 10 + ((i * 37) % 85), 1, 1);

    const kind = kindOf(state.wave);
    const frame = Math.floor(now / 220) % 2;
    for (const enemy of state.enemies) {
      if (!enemy.alive) continue;
      const at = enemyAt(state, enemy);
      drawSprite(ctx, kind.sprite, at.x, at.y + (kind.pattern === 'sweep' ? frame : 0), kind.color);
    }

    ctx.fillStyle = '#ffe14d';
    if (state.shot) ctx.fillRect(Math.round(state.shot.x), Math.round(state.shot.y), 1, 4);
    ctx.fillStyle = '#ff6a55';
    for (const bomb of state.bombs) ctx.fillRect(Math.round(bomb.x), Math.round(bomb.y), 1, 3);

    if (state.deadFor <= 0 && !state.over) drawSprite(ctx, SHIP, state.shipX, SHIP_Y, '#7fb0ff');

    for (const pop of state.pops) {
      ctx.fillStyle = pop.age < 0.2 ? '#ffffff' : '#ff9a2a';
      const size = 2 + Math.round(pop.age * 14);
      ctx.fillRect(Math.round(pop.x - size / 2), Math.round(pop.y - size / 2), size, size);
    }

    // Chão com a barra de energia e as naves de reserva.
    ctx.fillStyle = '#5a5a5a';
    ctx.fillRect(0, FLOOR, W, H - FLOOR);
    const low = state.energy < 0.25 && Math.floor(now / 250) % 2 === 0;
    drawText(ctx, 'ENERGIA', 4, FLOOR + 3, low ? '#ff5a4a' : '#e8e8e8');
    ctx.fillStyle = '#2a2a2a';
    ctx.fillRect(36, FLOOR + 4, 70, 4);
    ctx.fillStyle = low ? '#ff5a4a' : '#ffe14d';
    ctx.fillRect(36, FLOOR + 4, Math.round(70 * state.energy), 4);
    ctx.fillStyle = '#7fb0ff';
    for (let i = 0; i < Math.min(state.lives - 1, 5); i += 1) ctx.fillRect(W - 8 - i * 7, FLOOR + 4, 5, 4);

    drawText(ctx, String(state.score), W / 2, 2, '#ffe14d', 1, 'center');
    drawText(ctx, `ONDA ${state.wave}`, 4, 2, '#c9c9c9');
    if (state.banner) drawText(ctx, state.banner.text, W / 2, 56, kind.color, 1, 'center');
  },
});
