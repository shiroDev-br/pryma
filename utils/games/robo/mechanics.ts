/**
 * O que se mexe na fase: elevadores (vão e voltam e carregam o robô), esteiras
 * e gelo sob os pés. Os blocos que somem ficam em `isSolid` (state.ts).
 */
import { T, Tile, type StageDef } from '~/utils/games/robo/levels';
import { moveX, PH, tileAt, type Body, type Lift, type Player, type RoboState } from '~/utils/games/robo/state';

const CONVEYOR_SPEED = 42;

export function createLifts(stage: StageDef): Lift[] {
  return stage.lifts.map((def) => ({
    x: def.x,
    y: def.y,
    w: def.w,
    h: 6,
    baseX: def.x,
    baseY: def.y,
    range: def.range,
    speed: def.speed,
    axis: def.axis,
    clock: 0,
    dx: 0,
    dy: 0,
  }));
}

/** Vai e volta suave (cosseno): para devagar nas pontas, como os do NES. */
export function stepLifts(state: RoboState, dt: number): void {
  const p = state.player;
  state.lifts.forEach((lift, i) => {
    lift.clock += dt;
    const period = (lift.range * 2) / lift.speed;
    const offset = lift.range * (0.5 - 0.5 * Math.cos((lift.clock / period) * Math.PI * 2));
    const x = lift.axis === 'x' ? lift.baseX + offset : lift.baseX;
    // Vertical sobe a partir da base.
    const y = lift.axis === 'y' ? lift.baseY - offset : lift.baseY;
    lift.dx = x - lift.x;
    lift.dy = y - lift.y;
    lift.x = x;
    lift.y = y;
    // Leva junto quem está em cima.
    if (p.onLift === i && !p.climbing) {
      if (lift.dx) moveX(state, p, lift.dx);
      p.y = lift.y - PH;
    }
  });
}

/** Depois da queda: caiu em cima de um elevador? (só por cima, como plataforma). */
export function landOnLifts(state: RoboState, p: Player, bottomBefore: number): void {
  p.onLift = -1;
  if (p.vy < 0) return;
  state.lifts.forEach((lift, i) => {
    const overX = p.x + p.w > lift.x + 1 && p.x < lift.x + lift.w - 1;
    const bottom = p.y + PH;
    if (overX && bottomBefore <= lift.y + 3 && bottom >= lift.y - 1) {
      p.y = lift.y - PH;
      p.vy = 0;
      p.onGround = true;
      p.onLift = i;
    }
  });
}

/** Casa embaixo do meio dos pés. */
export function surfaceUnder(state: RoboState, body: Body): Tile {
  return tileAt(state, Math.floor((body.x + body.w / 2) / T), Math.floor((body.y + body.h + 1) / T));
}

/** Esteira empurra quem está em pé nela. */
export function applyConveyor(state: RoboState, body: Body, dt: number): void {
  if (!body.onGround) return;
  const tile = surfaceUnder(state, body);
  if (tile === Tile.ConveyorL) moveX(state, body, -CONVEYOR_SPEED * dt);
  else if (tile === Tile.ConveyorR) moveX(state, body, CONVEYOR_SPEED * dt);
}
