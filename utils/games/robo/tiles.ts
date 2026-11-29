/**
 * Cenário do Robô Bravo: cada fase tem o próprio jeito de desenhar o bloco, o
 * topo, a esteira, o gelo, a lava, os blocos que somem e os elevadores.
 */
import { ROWS, T, Tile, type BossKey } from '~/utils/games/robo/levels';
import { isSolid, tileAt, W, YOKU_STEP, yokuPhase, type RoboState } from '~/utils/games/robo/state';

type Palette = RoboState['stage']['palette'];

/** Bloco comum: corpo, borda clara/escura e o detalhe de cada fase. */
function drawBlock(ctx: CanvasRenderingContext2D, style: BossKey, pal: Palette, x: number, y: number, top: boolean, col: number, row: number, now: number): void {
  ctx.fillStyle = pal.solid;
  ctx.fillRect(x, y, T, T);
  ctx.fillStyle = pal.solidDark;
  ctx.fillRect(x, y + T - 1, T, 1);
  ctx.fillRect(x + T - 1, y, 1, T);
  ctx.fillStyle = pal.solidLight;
  ctx.fillRect(x, y, T - 1, 1);
  ctx.fillRect(x, y, 1, T - 1);
  switch (style) {
    case 'tocha':
      // Chapa de metal com rebites; o topo tem a faixa quente pulsando.
      ctx.fillStyle = pal.solidDark;
      ctx.fillRect(x + 2, y + 2, 2, 2);
      ctx.fillRect(x + 12, y + 2, 2, 2);
      ctx.fillRect(x + 2, y + 12, 2, 2);
      ctx.fillRect(x + 12, y + 12, 2, 2);
      if (top) {
        ctx.fillStyle = Math.floor(now / 300 + col) % 4 === 0 ? '#ffb048' : pal.solidLight;
        ctx.fillRect(x, y, T, 3);
      }
      break;
    case 'geada':
      // Bloco de gelo com brilho em diagonal; neve no topo.
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(x + 3, y + 3, 6, 1);
      ctx.fillRect(x + 3, y + 4, 1, 4);
      if (top) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y, T, 3);
        ctx.fillRect(x + ((col * 5) % 10), y + 3, 4, 2);
      }
      break;
    case 'faisca':
      // Painel com trilha de circuito e um led que pisca.
      ctx.fillStyle = pal.solidDark;
      ctx.fillRect(x + 3, y + 7, 10, 1);
      ctx.fillRect(x + 7, y + 3, 1, 10);
      ctx.fillStyle = (Math.floor(now / 250) + col * 3 + row) % 7 === 0 ? '#5aff8a' : '#2a5a3a';
      ctx.fillRect(x + 11, y + 3, 2, 2);
      if (top) {
        ctx.fillStyle = '#e8d84a';
        for (let i = 0; i < T; i += 4) ctx.fillRect(x + i, y, 2, 2);
      }
      break;
    case 'serra':
      // Terra com pedrinhas; grama no topo.
      ctx.fillStyle = pal.solidDark;
      ctx.fillRect(x + ((col * 7 + row * 3) % 11) + 2, y + 5, 2, 2);
      ctx.fillRect(x + ((col * 3 + row * 5) % 9) + 3, y + 11, 3, 2);
      if (top) {
        ctx.fillStyle = '#3ab04a';
        ctx.fillRect(x, y, T, 4);
        ctx.fillStyle = '#5ad06a';
        for (let i = 0; i < T; i += 3) ctx.fillRect(x + i, y - 1, 1, 2);
      }
      break;
    case 'vulto':
      // Tijolo do castelo; runas acesas no topo.
      ctx.fillStyle = pal.solidDark;
      ctx.fillRect(x, y + 7, T, 1);
      ctx.fillRect(x + (row % 2 ? 4 : 11), y, 1, 7);
      ctx.fillRect(x + (row % 2 ? 11 : 4), y + 8, 1, 8);
      if (top && col % 3 === 0) {
        ctx.fillStyle = Math.floor(now / 400) % 2 ? '#c9a0ff' : '#8a5aa8';
        ctx.fillRect(x + 6, y + 2, 4, 2);
      }
      break;
  }
}

function drawConveyor(ctx: CanvasRenderingContext2D, x: number, y: number, dir: -1 | 1, now: number): void {
  ctx.fillStyle = '#2a2a32';
  ctx.fillRect(x, y, T, T);
  ctx.fillStyle = '#5a5a6a';
  ctx.fillRect(x, y, T, 5);
  // Setas correndo no sentido da esteira.
  const shift = Math.floor(now / 60) % 8;
  ctx.fillStyle = '#e8c33a';
  for (let i = -8; i < T + 8; i += 8) {
    const ax = x + ((i + dir * shift + 64) % 16) - 4;
    if (ax < x - 2 || ax > x + T - 2) continue;
    ctx.fillRect(ax + (dir > 0 ? 0 : 2), y + 1, 2, 1);
    ctx.fillRect(ax + 1, y + 2, 2, 1);
    ctx.fillRect(ax + (dir > 0 ? 0 : 2), y + 3, 2, 1);
  }
  ctx.fillStyle = '#7a7a8a';
  ctx.fillRect(x + 3, y + 9, 3, 3);
  ctx.fillRect(x + 10, y + 9, 3, 3);
}

function drawIce(ctx: CanvasRenderingContext2D, x: number, y: number, col: number, now: number): void {
  ctx.fillStyle = '#9ad0f8';
  ctx.fillRect(x, y, T, T);
  ctx.fillStyle = '#dff6ff';
  ctx.fillRect(x, y, T, 4);
  ctx.fillStyle = '#5a9ad8';
  ctx.fillRect(x, y + T - 1, T, 1);
  // Brilho que corre pelo gelo.
  const glint = (Math.floor(now / 90) + col * 4) % 40;
  if (glint < T) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + glint, y + 1, 2, 2);
  }
}

/** Espinho, ou lava na fundição (borbulhando). */
function drawHazard(ctx: CanvasRenderingContext2D, style: BossKey, x: number, y: number, col: number, now: number): void {
  if (style === 'tocha') {
    const wave = Math.floor(now / 120 + col) % 3;
    ctx.fillStyle = '#c8381a';
    ctx.fillRect(x, y + 6, T, T - 6);
    ctx.fillStyle = '#ff7a2f';
    ctx.fillRect(x, y + 6 + wave, T, 2);
    ctx.fillStyle = '#ffe14d';
    ctx.fillRect(x + ((col * 5 + Math.floor(now / 200)) % 12) + 2, y + 9, 2, 2);
    return;
  }
  ctx.fillStyle = style === 'geada' ? '#dff0ff' : '#e8e8e8';
  for (let s = 0; s < 4; s += 1) {
    ctx.fillRect(x + s * 4 + 1, y + 6, 2, 3);
    ctx.fillRect(x + s * 4, y + 9, 4, 7);
  }
  ctx.fillStyle = style === 'faisca' && Math.floor(now / 80) % 3 === 0 ? '#ffe14d' : 'rgba(0,0,0,0.25)';
  ctx.fillRect(x, y + T - 2, T, 2);
}

/** Bloco que some: aparece crescendo, pisca antes de sumir. */
function drawYoku(ctx: CanvasRenderingContext2D, state: RoboState, x: number, y: number, col: number, row: number, now: number): void {
  const phase = yokuPhase(state, col, row);
  if (phase === 2) return;
  const into = (state.clock % YOKU_STEP) / YOKU_STEP;
  // Primeiros instantes: crescendo do centro.
  const grow = phase === 0 && into < 0.15 ? into / 0.15 : 1;
  if (phase === 1 && into > 0.7 && Math.floor(now / 60) % 2) return;
  const size = Math.max(2, Math.round(T * grow));
  const off = (T - size) / 2;
  ctx.fillStyle = '#2aa8d8';
  ctx.fillRect(x + off, y + off, size, size);
  ctx.fillStyle = '#bff0ff';
  ctx.fillRect(x + off, y + off, size, 2);
  ctx.fillRect(x + off, y + off, 2, size);
  ctx.fillStyle = '#0a4a6a';
  ctx.fillRect(x + off + 5 * grow, y + off + 5 * grow, 6 * grow, 6 * grow);
}

export function drawTiles(ctx: CanvasRenderingContext2D, state: RoboState, cam: number, now: number): void {
  const { palette } = state.stage;
  const style = state.stage.boss;
  const first = Math.floor(cam / T);
  for (let col = first; col <= first + W / T + 1; col += 1) {
    if (col < 0 || col >= state.stage.cols) continue;
    for (let row = 0; row < ROWS; row += 1) {
      const tile = tileAt(state, col, row);
      if (tile === Tile.Empty) continue;
      const x = col * T - cam;
      const y = row * T;
      switch (tile) {
        case Tile.Solid:
          drawBlock(ctx, style, palette, x, y, !isSolid(state, col, row - 1) && row > 0, col, row, now);
          break;
        case Tile.Door:
          if (state.inBossRoom) {
            drawBlock(ctx, style, palette, x, y, false, col, row, now);
          } else {
            // Portão do chefe: persiana de barras.
            ctx.fillStyle = '#5a5a6a';
            ctx.fillRect(x + 2, y, T - 4, T);
            ctx.fillStyle = '#9a9aaa';
            for (let s = 0; s < 4; s += 1) ctx.fillRect(x + 2, y + s * 4, T - 4, 1);
          }
          break;
        case Tile.Ladder:
          ctx.fillStyle = palette.ladder;
          ctx.fillRect(x + 2, y, 2, T);
          ctx.fillRect(x + T - 4, y, 2, T);
          ctx.fillRect(x + 2, y + 3, T - 4, 2);
          ctx.fillRect(x + 2, y + 11, T - 4, 2);
          break;
        case Tile.Spikes:
          drawHazard(ctx, style, x, y, col, now);
          break;
        case Tile.ConveyorL:
        case Tile.ConveyorR:
          drawConveyor(ctx, x, y, tile === Tile.ConveyorL ? -1 : 1, now);
          break;
        case Tile.Ice:
          drawIce(ctx, x, y, col, now);
          break;
        case Tile.Yoku:
          drawYoku(ctx, state, x, y, col, row, now);
          break;
      }
    }
  }
}

/** Elevadores: tronco na serraria, chapa com luzes nas outras. */
export function drawLifts(ctx: CanvasRenderingContext2D, state: RoboState, cam: number, now: number): void {
  for (const lift of state.lifts) {
    const x = Math.round(lift.x - cam);
    const y = Math.round(lift.y);
    if (x > W || x + lift.w < 0) continue;
    if (state.stage.boss === 'serra') {
      ctx.fillStyle = '#8a5a2a';
      ctx.fillRect(x, y, lift.w, 7);
      ctx.fillStyle = '#c98a4a';
      ctx.fillRect(x, y, lift.w, 2);
      ctx.fillStyle = '#5a3a1a';
      for (let i = 4; i < lift.w; i += 9) ctx.fillRect(x + i, y + 3, 3, 2);
      ctx.fillStyle = '#e8c890';
      ctx.fillRect(x, y + 1, 3, 5);
      continue;
    }
    ctx.fillStyle = '#5a5a6a';
    ctx.fillRect(x, y, lift.w, 7);
    ctx.fillStyle = '#c9c9d8';
    ctx.fillRect(x, y, lift.w, 2);
    ctx.fillStyle = Math.floor(now / 200) % 2 ? '#ffe14d' : '#8a7a2a';
    ctx.fillRect(x + 3, y + 3, 2, 2);
    ctx.fillRect(x + lift.w - 5, y + 3, 2, 2);
    // Jato embaixo do elevador que sobe.
    if (lift.axis === 'y') {
      ctx.fillStyle = Math.floor(now / 60) % 2 ? '#5ad0ff' : '#ffffff';
      ctx.fillRect(x + lift.w / 2 - 3, y + 7, 6, 2 + (Math.floor(now / 60) % 3));
    }
  }
}
