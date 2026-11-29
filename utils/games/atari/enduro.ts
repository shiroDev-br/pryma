/**
 * Enduro: corrida de resistência. Ultrapasse a cota de carros antes de o dia acabar,
 * passando por neve, entardecer, noite e neblina. Ser ultrapassado desconta.
 */
import { clamp, defineArcadeGame, drawSprite, randomBetween, type ArcadeState } from '~/utils/games/arcade/types';
import { rampInt, ramp } from '~/utils/games/arcade/difficulty';
import { drawText } from '~/utils/games/arcade/pixelFont';
import { setEngine } from '~/utils/games/sound';

const W = 160;
const H = 120;
const HORIZON = 46;
const ROAD_BOTTOM = 106;
/** Projeção: linha y da tela para a distância z (e o contrário). */
const CAMERA = (ROAD_BOTTOM - HORIZON) * 3.2;
const ROAD_SCALE = 70;
const PLAYER_Z = 3.4;
const MAX_SPEED = 62;
const ACCEL = 22;
const BRAKE = 50;
const COAST = 7;
const STEER = 1.35;
/** Meia largura do carro, em unidades da estrada (a estrada vai de -1 a 1). */
const CAR_HALF = 0.086;
const FAR_Z = 150;
const DAY_SECONDS = 110;
/** Cota do dia: 25 carros no 1º, 90 no 8º (o original já começa em 200). */
function quotaFor(day: number): number {
  return rampInt(day, 25, 90, 8);
}

interface Phase {
  until: number;
  sky: string;
  ground: string;
  edge: string;
  /** Distância máxima em que os carros aparecem (neblina e noite). */
  sight: number;
  /** Só as lanternas aparecem. */
  night?: boolean;
  /** Neve: o carro escorrega. */
  slippery?: boolean;
  mountains: string;
}

const PHASES: Phase[] = [
  { until: 0.2, sky: '#4a7ad8', ground: '#3e8a34', edge: '#e8e8e8', sight: FAR_Z, mountains: '#2f6d27' },
  { until: 0.36, sky: '#8ab0e8', ground: '#e8eef4', edge: '#7a7a8a', sight: FAR_Z, slippery: true, mountains: '#b8c4d4' },
  { until: 0.52, sky: '#d88a3a', ground: '#4e7a2e', edge: '#f0d8a0', sight: FAR_Z, mountains: '#6a3a1a' },
  { until: 0.68, sky: '#5a2a5a', ground: '#2e4a2e', edge: '#c9a0c9', sight: 80, mountains: '#2a1a2a' },
  { until: 0.84, sky: '#000010', ground: '#000000', edge: '#3a3a3a', sight: 60, night: true, mountains: '#101018' },
  { until: 1, sky: '#7a7a7a', ground: '#5a6a5a', edge: '#d0d0d0', sight: 24, mountains: '#6a6a6a' },
];

const PLAYER_CAR = [
  '...######...',
  '..#......#..',
  '############',
  '##.######.##',
  '############',
  '##........##',
];
const CAR_COLORS = ['#d84a3a', '#e8c33a', '#4aa64a', '#d85ad8', '#5ad0e0', '#e8792b'];

interface Car {
  z: number;
  x: number;
  speed: number;
  color: string;
  /** Já contou como ultrapassado (evita contar duas vezes num vai e vem). */
  passed: boolean;
}

interface EnduroState extends ArcadeState {
  x: number;
  speed: number;
  distance: number;
  curve: number;
  curveTarget: number;
  curveIn: number;
  cars: Car[];
  spawnIn: number;
  day: number;
  dayTime: number;
  quota: number;
  left: number;
  /** Bateu: sem acelerar por um tempo. */
  crashFor: number;
  slide: number;
}

function phaseOf(state: EnduroState): Phase {
  const progress = state.dayTime / DAY_SECONDS;
  return PHASES.find((phase) => progress < phase.until) ?? PHASES[PHASES.length - 1]!;
}

function screenY(z: number): number {
  return HORIZON + CAMERA / z;
}

/** Centro da estrada na tela, na distância z. */
function roadCenter(state: EnduroState, z: number): number {
  return W / 2 + (state.curve * z * z * 0.0016 - state.x) * (ROAD_SCALE * PLAYER_Z) / z;
}

export const enduro = defineArcadeGame<EnduroState>({
  id: 'enduro',
  title: 'Enduro',
  width: W,
  height: H,
  background: '#4a7ad8',
  scoreLabel: 'Carros',
  hint: {
    keys: '← → desviam · ↑ ou OK acelera · ↓ freia. Ultrapasse a cota antes do dia acabar.',
    touch: 'Joystick para os lados · segure FOGO para acelerar. Ultrapasse a cota do dia.',
  },
  create() {
    return {
      score: 0,
      over: false,
      sounds: [],
      x: 0,
      speed: 0,
      distance: 0,
      curve: 0,
      curveTarget: 0,
      curveIn: 4,
      cars: [],
      spawnIn: 1.5,
      day: 1,
      dayTime: 0,
      quota: quotaFor(1),
      left: quotaFor(1),
      crashFor: 0,
      slide: 0,
    };
  },
  step(state, dt, input) {
    const phase = phaseOf(state);
    state.dayTime += dt;

    if (state.dayTime >= DAY_SECONDS) {
      if (state.left > 0) {
        state.over = true;
        state.overTitle = 'Fim da corrida';
        state.overDetail = `${state.score} carros · dia ${state.day}`;
        setEngine(null);
        return;
      }
      state.day += 1;
      state.dayTime = 0;
      state.quota = quotaFor(state.day);
      state.left = state.quota;
      state.sounds.push('win');
    }

    // Acelerador: ↑ ou o botão; ↓ freia.
    if (state.crashFor > 0) {
      state.crashFor -= dt;
      state.speed = Math.max(0, state.speed - BRAKE * dt);
    } else if (input.y > 0) {
      state.speed = Math.max(0, state.speed - BRAKE * dt);
    } else if (input.fire || input.y < 0) {
      state.speed = Math.min(MAX_SPEED, state.speed + ACCEL * dt * (1 - state.speed / (MAX_SPEED * 1.15)));
    } else {
      state.speed = Math.max(0, state.speed - COAST * dt);
    }
    const offRoad = Math.abs(state.x) > 1 - CAR_HALF;
    if (offRoad) state.speed = Math.min(state.speed, MAX_SPEED * 0.35);

    const pace = state.speed / MAX_SPEED;
    // Neve: a direção demora a responder.
    const wanted = input.x * STEER * (0.4 + pace * 0.6);
    state.slide += (wanted - state.slide) * Math.min(1, dt * (phase.slippery ? 2.2 : 14));
    state.x += state.slide * dt;
    // Curva empurra para fora.
    state.x -= state.curve * pace * pace * 0.85 * dt;
    state.x = clamp(state.x, -1.3, 1.3);

    state.curveIn -= dt;
    if (state.curveIn <= 0) {
      state.curveIn = randomBetween(3, 7);
      const bend = ramp(state.day, 0.55, 1.15, 8);
      state.curveTarget = Math.random() < 0.35 ? 0 : randomBetween(-bend, bend);
    }
    state.curve += (state.curveTarget - state.curve) * Math.min(1, dt * 0.6);
    state.distance += state.speed * dt;

    // Outros carros: andam a 40–70% do máximo; à sua frente quando você é mais rápido.
    state.spawnIn -= dt;
    if (state.spawnIn <= 0 && state.cars.length < 6) {
      state.spawnIn = randomBetween(0.9, 2.2) * (state.speed > 20 ? 1 : 2);
      // Dia 1: carros lentos, fáceis de passar; nos últimos dias andam quase no seu ritmo.
      const speed = MAX_SPEED * randomBetween(0.3, 0.55) * ramp(state.day, 1, 1.3, 8);
      const fromBehind = state.speed < speed - 5;
      state.cars.push({
        z: fromBehind ? 0.6 : FAR_Z,
        x: randomBetween(-0.65, 0.65),
        speed,
        color: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)]!,
        passed: fromBehind,
      });
    }

    state.cars = state.cars.filter((car) => {
      const before = car.z;
      car.z -= (state.speed - car.speed) * dt;
      if (before >= PLAYER_Z && car.z < PLAYER_Z && !car.passed) {
        car.passed = true;
        state.score += 1;
        if (state.left > 0) {
          state.left -= 1;
          if (state.left === 0) state.sounds.push('extraLife');
          else state.sounds.push('blip');
        }
      } else if (before < PLAYER_Z && car.z >= PLAYER_Z && car.passed) {
        // Ele passou você de volta.
        car.passed = false;
        state.score = Math.max(0, state.score - 1);
        if (state.left < state.quota) state.left += 1;
      }
      if (state.crashFor <= 0 && Math.abs(car.z - PLAYER_Z) < 0.9 && Math.abs(car.x - state.x) < CAR_HALF * 2) {
        state.crashFor = 1.1;
        state.speed *= 0.25;
        state.x += state.x > car.x ? 0.25 : -0.25;
        car.z = car.z > PLAYER_Z ? PLAYER_Z + 1.5 : PLAYER_Z - 1.5;
        state.sounds.push('crash');
      }
      return car.z > 0.4 && car.z < FAR_Z + 10;
    });

    setEngine(0.1 + pace * 0.9);
  },
  draw(ctx, state, now) {
    const phase = phaseOf(state);
    ctx.fillStyle = phase.sky;
    ctx.fillRect(0, 0, W, HORIZON);
    // Montanhas que correm com a curva.
    ctx.fillStyle = phase.mountains;
    const shift = Math.round(state.curve * state.distance * 0.02) % 40;
    for (let x = -40; x < W + 40; x += 20) {
      const peak = 4 + ((x / 20) % 3 === 0 ? 5 : 2);
      // Base larga embaixo, pico em cima.
      for (let i = 0; i < peak; i += 1) ctx.fillRect(x - shift + i, HORIZON - 1 - i, (peak - i) * 2, 1);
    }
    ctx.fillStyle = phase.ground;
    ctx.fillRect(0, HORIZON, W, H - HORIZON);

    // Bordas da estrada, linha a linha.
    ctx.fillStyle = phase.edge;
    for (let y = HORIZON + 1; y < ROAD_BOTTOM + 14; y += 1) {
      const z = CAMERA / (y - HORIZON);
      if (z > phase.sight && !phase.night) continue;
      if (phase.night && z > 30) continue;
      const center = roadCenter(state, z);
      const half = (ROAD_SCALE * PLAYER_Z) / z;
      ctx.fillRect(Math.round(center - half), y, 1, 1);
      ctx.fillRect(Math.round(center + half), y, 1, 1);
    }

    // De longe para perto.
    const sorted = [...state.cars].sort((a, b) => b.z - a.z);
    for (const car of sorted) {
      if (car.z > phase.sight || car.z < 1) continue;
      const y = screenY(car.z);
      const scale = PLAYER_Z / car.z;
      const center = roadCenter(state, car.z) + (car.x * ROAD_SCALE * PLAYER_Z) / car.z;
      const width = Math.max(2, Math.round(12 * scale));
      const height = Math.max(1, Math.round(6 * scale));
      const left = Math.round(center - width / 2);
      const top = Math.round(y - height);
      if (phase.night) {
        ctx.fillStyle = '#ff2a2a';
        ctx.fillRect(left, top + height - 1, Math.max(1, Math.round(width / 4)), 1);
        ctx.fillRect(left + width - Math.max(1, Math.round(width / 4)), top + height - 1, Math.max(1, Math.round(width / 4)), 1);
        continue;
      }
      ctx.fillStyle = car.color;
      ctx.fillRect(left, top, width, height);
      ctx.fillStyle = '#141414';
      if (height >= 3) {
        ctx.fillRect(left, top + height - 1, Math.max(1, Math.round(width / 4)), 1);
        ctx.fillRect(left + width - Math.max(1, Math.round(width / 4)), top + height - 1, Math.max(1, Math.round(width / 4)), 1);
      }
    }

    // Seu carro sempre no meio; a estrada é que se mexe.
    const shake = state.crashFor > 0 ? (Math.floor(now / 60) % 2 ? 1 : -1) : 0;
    drawSprite(ctx, PLAYER_CAR, W / 2 - 6 + shake, ROAD_BOTTOM - 4, '#e8e8e8');
    ctx.fillStyle = '#3a6fd8';
    ctx.fillRect(W / 2 - 3 + shake, ROAD_BOTTOM - 1, 6, 1);

    // Painel embaixo: dia, cota e velocidade.
    ctx.fillStyle = '#7a2a10';
    ctx.fillRect(0, H - 10, W, 10);
    drawText(ctx, `DIA ${state.day}`, 4, H - 8, '#ffe14d');
    if (state.left > 0) drawText(ctx, `FALTAM ${state.left}`, W / 2, H - 8, '#ffffff', 1, 'center');
    else drawText(ctx, 'COTA OK!', W / 2, H - 8, Math.floor(now / 300) % 2 ? '#5fd35f' : '#ffffff', 1, 'center');
    drawText(ctx, `${Math.round((state.speed / MAX_SPEED) * 200)}KM`, W - 4, H - 8, '#ffe14d', 1, 'right');
    // Relógio do dia.
    ctx.fillStyle = '#ffe14d';
    ctx.fillRect(0, H - 11, Math.round((1 - state.dayTime / DAY_SECONDS) * W), 1);
  },
});
