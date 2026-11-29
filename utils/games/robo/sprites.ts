/**
 * Sprites do Robô Bravo em retângulos de pixel: o robô (jogador e chefes), o
 * Dr. Vulto e a máquina dele, e a Professora Luz das cenas.
 */
import type { BossId } from '~/utils/games/robo/levels';

export const SKIN = '#f8c8a0';
export const DARK = '#101018';
export const BOSS_COLORS: Record<BossId, [string, string]> = {
  tocha: ['#c8381a', '#ffb048'],
  geada: ['#2a5aa8', '#dff0ff'],
  faisca: ['#2a2a38', '#ffe14d'],
  serra: ['#5a6a3a', '#d8d8c0'],
};

export type Pose = 'stand' | 'run1' | 'run2' | 'jump' | 'climb1' | 'climb2' | 'hurt';

/**
 * Robô (jogador ou chefe) num quadro de 20×24 centrado na caixa de 14×22.
 * `decor` é o enfeite do chefe na cabeça.
 */
export function drawRobot(
  ctx: CanvasRenderingContext2D,
  boxX: number,
  boxY: number,
  facing: 1 | -1,
  [main, light]: [string, string],
  pose: Pose,
  shooting: boolean,
  now: number,
  decor?: BossId,
): void {
  const ox = Math.round(boxX) - 3;
  const oy = Math.round(boxY) - 2;
  const px = (dx: number, dy: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(facing > 0 ? ox + dx : ox + 20 - dx - w, oy + dy, w, h);
  };
  const back = pose === 'climb1' || pose === 'climb2';
  const flash = pose === 'hurt' && Math.floor(now / 50) % 2 === 0;
  const body = flash ? '#ffffff' : main;
  const trim = flash ? '#ffffff' : light;

  // Pernas.
  if (pose === 'run1') {
    px(12, 16, 3, 5, body); px(13, 20, 5, 2, DARK);
    px(5, 16, 3, 4, body); px(3, 19, 5, 2, DARK);
  } else if (pose === 'run2') {
    px(8, 16, 4, 6, body); px(8, 20, 5, 2, DARK);
  } else if (pose === 'jump') {
    px(5, 15, 3, 5, body); px(4, 19, 4, 2, DARK);
    px(12, 16, 3, 4, body); px(12, 19, 5, 2, DARK);
  } else if (back) {
    const up = pose === 'climb1' ? 0 : 2;
    px(6, 16 - up, 3, 6, body); px(11, 14 + up, 3, 6, body);
  } else {
    px(6, 16, 3, 5, body); px(11, 16, 3, 5, body);
    px(5, 20, 4, 2, DARK); px(11, 20, 4, 2, DARK);
  }

  // Corpo com o peito claro.
  px(5, 9, 10, 7, body);
  px(7, 10, 6, 4, trim);

  // Braços: o canhão para a frente quando atira.
  if (back) {
    const up = pose === 'climb1';
    px(3, up ? 4 : 9, 2, 6, body);
    px(15, up ? 9 : 4, 2, 6, body);
  } else if (shooting) {
    px(14, 10, 6, 4, body);
    px(19, 11, 1, 2, trim);
    px(3, 10, 2, 5, body);
  } else if (pose === 'jump') {
    px(3, 6, 2, 5, body);
    px(15, 8, 2, 5, body);
  } else {
    px(3, 10, 2, 5, body);
    px(15, 10, 2, 5, body);
  }

  // Capacete com viseira e a antena; o rosto só de frente.
  px(5, 1, 10, 8, body);
  px(6, 0, 8, 1, body);
  px(7, 1, 6, 2, trim);
  if (!back) {
    px(10, 4, 5, 5, flash ? '#ffffff' : SKIN);
    px(12, 5, 1, 2, DARK);
    px(14, 5, 1, 1, trim);
  }

  if (!decor) {
    px(9, -2, 2, 2, trim);
    return;
  }
  // Enfeite de cada chefe.
  const flicker = Math.floor(now / 90) % 2;
  switch (decor) {
    case 'tocha':
      px(7, -3 - flicker, 6, 3, '#ffb048');
      px(9, -5 + flicker, 2, 2, '#ffe14d');
      break;
    case 'geada':
      px(9, -4, 2, 4, '#dff0ff');
      px(7, -2, 6, 1, '#dff0ff');
      break;
    case 'faisca':
      px(10, -5, 2, 2, '#ffe14d');
      px(8, -3, 3, 2, '#ffe14d');
      px(10, -1, 2, 1, '#ffe14d');
      break;
    case 'serra':
      px(6, -3, 8, 3, '#d8d8c0');
      for (let i = 0; i < 4; i += 1) px(6 + i * 2 + flicker, -4, 1, 1, '#d8d8c0');
      break;
  }
}


/** Desenha ampliado (cenas e cartão do chefe), mantendo os pixels nítidos. */
export function scaled(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, paint: () => void): void {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(scale, scale);
  paint();
  ctx.restore();
}

/** Dr. Vulto: jaleco escuro, capa, óculos que brilham e o bigode. */
export function drawDrVulto(ctx: CanvasRenderingContext2D, x: number, y: number, now: number, facing: 1 | -1 = 1): void {
  const px = (dx: number, dy: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(facing > 0 ? x + dx : x + 20 - dx - w, y + dy, w, h);
  };
  const glow = Math.floor(now / 300) % 2 ? '#ff4a4a' : '#ffb04a';
  px(2, 8, 16, 18, '#3a1a4a'); // capa
  px(5, 9, 10, 14, '#5a5a6a'); // jaleco
  px(9, 10, 2, 10, '#2a2a3a');
  px(6, 0, 9, 8, '#d8b090'); // rosto
  px(5, 0, 11, 2, '#9a9aa8'); // cabelo grisalho
  px(4, 1, 2, 4, '#9a9aa8');
  px(7, 3, 3, 2, glow); // óculos
  px(11, 3, 3, 2, glow);
  px(7, 6, 7, 1, '#6a6a78'); // bigode
  px(6, 23, 3, 4, '#1a1a22');
  px(11, 23, 3, 4, '#1a1a22');
}

/** Professora Luz: jaleco branco, cabelo preso, prancheta. */
export function drawProfessora(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = '#f2f2f2';
  ctx.fillRect(x + 4, y + 9, 12, 15);
  ctx.fillStyle = '#5ad0ff';
  ctx.fillRect(x + 8, y + 10, 4, 6);
  ctx.fillStyle = SKIN;
  ctx.fillRect(x + 6, y + 1, 8, 8);
  ctx.fillStyle = '#6a3a1a';
  ctx.fillRect(x + 5, y, 10, 3);
  ctx.fillRect(x + 13, y + 2, 3, 5);
  ctx.fillRect(x + 15, y + 3, 2, 2);
  ctx.fillStyle = DARK;
  ctx.fillRect(x + 8, y + 4, 1, 2);
  ctx.fillRect(x + 11, y + 4, 1, 2);
  ctx.fillStyle = '#c98a5a';
  ctx.fillRect(x + 1, y + 13, 4, 6);
  ctx.fillStyle = '#3a3a5a';
  ctx.fillRect(x + 6, y + 24, 3, 4);
  ctx.fillRect(x + 11, y + 24, 3, 4);
}

/**
 * A máquina voadora do Dr. Vulto (chefe final), 40×28: cúpula de vidro com ele
 * dentro, casco e canhão. `hurt` pisca branco.
 */
export function drawVultoMachine(ctx: CanvasRenderingContext2D, x: number, y: number, now: number, hurt: boolean, angry: boolean): void {
  const hull = hurt ? '#ffffff' : angry ? '#8a2a3a' : '#4a3a6a';
  const trim = hurt ? '#ffffff' : '#c9a0ff';
  x = Math.round(x);
  y = Math.round(y);
  // Cúpula com o doutor.
  ctx.fillStyle = 'rgba(160,220,255,0.55)';
  ctx.fillRect(x + 12, y, 16, 10);
  ctx.fillStyle = '#d8b090';
  ctx.fillRect(x + 17, y + 3, 6, 5);
  ctx.fillStyle = Math.floor(now / 200) % 2 ? '#ff4a4a' : '#ffb04a';
  ctx.fillRect(x + 18, y + 4, 4, 1);
  // Casco.
  ctx.fillStyle = hull;
  ctx.fillRect(x + 2, y + 10, 36, 12);
  ctx.fillRect(x, y + 13, 40, 6);
  ctx.fillStyle = trim;
  ctx.fillRect(x + 4, y + 11, 32, 2);
  ctx.fillStyle = DARK;
  for (let i = 0; i < 4; i += 1) ctx.fillRect(x + 7 + i * 8, y + 15, 3, 3);
  // Canhão embaixo e o fogo dos motores.
  ctx.fillStyle = '#2a2a3a';
  ctx.fillRect(x + 17, y + 22, 6, 4);
  ctx.fillStyle = Math.floor(now / 70) % 2 ? '#ffe14d' : '#ff7a2f';
  ctx.fillRect(x + 5, y + 22, 4, 3 + (Math.floor(now / 70) % 2) * 2);
  ctx.fillRect(x + 31, y + 22, 4, 3 + (Math.floor(now / 90) % 2) * 2);
}
