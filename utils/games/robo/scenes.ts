/**
 * História, cartão do chefe e fundos de fase do Robô Bravo. As cenas são
 * ilustrações em pixel com texto que aparece letra a letra; OK adianta.
 */
import { drawText } from '~/utils/games/arcade/pixelFont';
import { pixelDisc } from '~/utils/games/arcade/types';
import type { BossId, BossKey } from '~/utils/games/robo/levels';
import { BOSS_COLORS, drawDrVulto, drawProfessora, drawRobot, drawVultoMachine, scaled } from '~/utils/games/robo/sprites';
import { BOSS_NAME, H, STAGE_NAME, W, WEAPON_COLORS, type RoboState, type Scene, type StoryPanel } from '~/utils/games/robo/state';

/* ── Roteiro ──────────────────────────────────────────────────────────── */

export const INTRO: StoryPanel[] = [
  { scene: 'cidade', lines: ['NOVA AURORA, ANO 2087.', 'ROBOS E GENTE VIVIAM EM PAZ,', 'CONSTRUINDO A CIDADE JUNTOS.'] },
  { scene: 'vilao', lines: ['ATE QUE O DR. VULTO INVADIU A FABRICA', 'E REPROGRAMOU QUATRO ROBOS OPERARIOS:', 'TOCHA, GEADA, FAISCA E SERRA.'] },
  { scene: 'laboratorio', lines: ['A PROFESSORA LUZ TINHA UM AJUDANTE,', 'UM ROBOZINHO DE LIMPEZA CHAMADO BRAVO.', 'NAQUELA NOITE, ELA LHE DEU UM CANHAO.'] },
  { scene: 'bravo', lines: ['- TRAGA OS QUATRO DE VOLTA, BRAVO.', '  E LEMBRE: CADA UM E FRACO', '  CONTRA A ARMA DE OUTRO.'] },
];

/** Depois de vencer cada chefe: ele volta ao normal, e a dica da fraqueza. */
export const BOSS_DONE: Record<BossId, StoryPanel> = {
  tocha: { scene: 'laboratorio', lines: ['TOCHA FOI CONSERTADO E VOLTOU', 'PARA A FUNDICAO.', 'DICA: O FOGO QUEIMA A LAMINA DA SERRA.'] },
  geada: { scene: 'laboratorio', lines: ['GEADA FOI CONSERTADA E VOLTOU', 'PARA A GELEIRA.', 'DICA: O GELO APAGA A TOCHA.'] },
  faisca: { scene: 'laboratorio', lines: ['FAISCA FOI CONSERTADO E VOLTOU', 'PARA A USINA.', 'DICA: O RAIO RACHA O GELO DA GEADA.'] },
  serra: { scene: 'laboratorio', lines: ['SERRA FOI CONSERTADO E VOLTOU', 'PARA A SERRARIA.', 'DICA: A LAMINA CORTA OS CABOS DA FAISCA.'] },
};

export const FORTRESS: StoryPanel[] = [
  { scene: 'fortaleza', lines: ['OS QUATRO ESTAO EM CASA.', 'MAS O DR. VULTO SE TRANCOU NA', 'FORTALEZA, NO ALTO DO MORRO.'] },
  { scene: 'bravo', lines: ['- ULTIMA MISSAO, BRAVO.', '  TOME CUIDADO.'] },
];

export const ENDING: StoryPanel[] = [
  { scene: 'queda', lines: ['A MAQUINA DO DR. VULTO CAIU.', 'ELE SAIU CORRENDO, RECLAMANDO', 'QUE DA PROXIMA VEZ VAI SER DIFERENTE...'] },
  { scene: 'amanhecer', lines: ['NOVA AURORA ACENDEU DE NOVO.', 'TOCHA, GEADA, FAISCA E SERRA', 'VOLTARAM A AJUDAR A CIDADE.'] },
  { scene: 'vassoura', lines: ['E BRAVO VOLTOU A LIMPAR O LABORATORIO,', 'DO JEITO QUE ELE GOSTA.', '', 'OBRIGADO POR JOGAR!'] },
];

export function panelLength(panel: StoryPanel): number {
  return panel.lines.reduce((sum, line) => sum + line.length, 0);
}

/* ── Ilustrações ──────────────────────────────────────────────────────── */

function stars(ctx: CanvasRenderingContext2D, now: number, count = 40): void {
  for (let i = 0; i < count; i += 1) {
    const twinkle = (Math.floor(now / 400) + i) % 7 === 0;
    ctx.fillStyle = twinkle ? '#ffffff' : '#7a7aa8';
    ctx.fillRect((i * 97) % W, (i * 53) % 110, 1, 1);
  }
}

function skyline(ctx: CanvasRenderingContext2D, now: number, lit: boolean, base = 140): void {
  const heights = [40, 62, 34, 78, 50, 30, 66, 44, 72, 38, 56];
  heights.forEach((height, i) => {
    const x = i * 24 - 4;
    ctx.fillStyle = lit ? '#2a3a6a' : '#141428';
    ctx.fillRect(x, base - height, 22, height);
    for (let wy = base - height + 4; wy < base - 4; wy += 7) {
      for (let wx = x + 3; wx < x + 19; wx += 6) {
        const on = lit ? (wx * 7 + wy * 3 + Math.floor(now / 900)) % 5 !== 0 : (wx + wy) % 11 === 0;
        ctx.fillStyle = on ? '#ffe9a0' : '#20203a';
        ctx.fillRect(wx, wy, 3, 3);
      }
    }
  });
  ctx.fillStyle = '#0c0c18';
  ctx.fillRect(0, base, W, 8);
}

function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, now: number, t: number): void {
  switch (scene) {
    case 'cidade': {
      ctx.fillStyle = '#0a1030';
      ctx.fillRect(0, 0, W, 148);
      stars(ctx, now);
      skyline(ctx, now, true);
      // Robozinhos andando na rua, levando caixas.
      const walk = (now / 30) % (W + 40);
      for (const offset of [0, 140]) {
        const x = ((walk + offset) % (W + 40)) - 20;
        drawRobot(ctx, x, 120, 1, ['#7a8a9a', '#c9d8e8'], Math.floor(now / 150) % 2 ? 'run1' : 'run2', false, now);
        ctx.fillStyle = '#b8864a';
        ctx.fillRect(x + 12, 128, 8, 6);
      }
      break;
    }
    case 'vilao': {
      ctx.fillStyle = '#1a0408';
      ctx.fillRect(0, 0, W, 148);
      // Raios ao fundo, de vez em quando.
      if (Math.floor(now / 1600) % 3 === 0 && now % 1600 < 120) {
        ctx.fillStyle = '#5a1a2a';
        ctx.fillRect(0, 0, W, 148);
      }
      scaled(ctx, 108, 20, 2, () => drawDrVulto(ctx, 0, 0, now));
      (['tocha', 'geada', 'faisca', 'serra'] as const).forEach((id, i) => {
        const x = 24 + i * 58 + (i > 1 ? 24 : 0);
        const rise = Math.min(1, Math.max(0, t * 2 - i * 0.25));
        drawRobot(ctx, x, 150 - rise * 36, 1, BOSS_COLORS[id], 'stand', false, now, id);
        // Olhos vermelhos: foram reprogramados.
        ctx.fillStyle = '#ff2a2a';
        ctx.fillRect(x + 9, 150 - rise * 36 + 4, 2, 1);
      });
      ctx.fillStyle = '#0a0204';
      ctx.fillRect(0, 140, W, 8);
      break;
    }
    case 'laboratorio': {
      ctx.fillStyle = '#16243a';
      ctx.fillRect(0, 0, W, 148);
      // Monitores piscando e a bancada.
      for (let i = 0; i < 4; i += 1) {
        ctx.fillStyle = '#0a0a14';
        ctx.fillRect(20 + i * 56, 24, 40, 28);
        ctx.fillStyle = (Math.floor(now / 300) + i) % 3 ? '#3ad08a' : '#2a8a5a';
        ctx.fillRect(24 + i * 56, 28, 32, 20);
        ctx.fillStyle = '#0a2a1a';
        for (let l = 0; l < 4; l += 1) ctx.fillRect(26 + i * 56, 31 + l * 4, 10 + ((l * 7 + i * 3) % 18), 1);
      }
      ctx.fillStyle = '#5a6a7a';
      ctx.fillRect(0, 118, W, 30);
      ctx.fillStyle = '#7a8a9a';
      ctx.fillRect(0, 118, W, 3);
      drawProfessora(ctx, 90, 90);
      drawRobot(ctx, 140, 96, -1, WEAPON_COLORS.bravo, 'stand', false, now);
      break;
    }
    case 'bravo': {
      ctx.fillStyle = '#0a1030';
      ctx.fillRect(0, 0, W, 148);
      stars(ctx, now);
      skyline(ctx, now, false, 148);
      scaled(ctx, 104, 48, 3, () => drawRobot(ctx, 0, 0, 1, WEAPON_COLORS.bravo, 'stand', Math.floor(now / 700) % 2 === 0, now));
      break;
    }
    case 'fortaleza': {
      ctx.fillStyle = '#120818';
      ctx.fillRect(0, 0, W, 148);
      stars(ctx, now, 20);
      ctx.fillStyle = '#1e1028';
      ctx.beginPath();
      ctx.moveTo(0, 148);
      ctx.lineTo(90, 70);
      ctx.lineTo(170, 70);
      ctx.lineTo(W, 148);
      ctx.fill();
      // Castelo com torres e a janela que pisca.
      ctx.fillStyle = '#3a1a4a';
      ctx.fillRect(100, 34, 56, 40);
      ctx.fillRect(94, 22, 14, 52);
      ctx.fillRect(148, 22, 14, 52);
      ctx.fillStyle = Math.floor(now / 500) % 2 ? '#ff4a4a' : '#8a1a2a';
      ctx.fillRect(122, 44, 12, 8);
      if (now % 2400 < 100) {
        ctx.fillStyle = '#e8e0ff';
        ctx.fillRect(60, 0, 2, 60);
        ctx.fillRect(61, 30, 10, 2);
        ctx.fillRect(70, 30, 2, 40);
      }
      break;
    }
    case 'queda': {
      ctx.fillStyle = '#120818';
      ctx.fillRect(0, 0, W, 148);
      const fall = Math.min(1, t * 1.2);
      drawVultoMachine(ctx, 108, 20 + fall * 80, now, Math.floor(now / 80) % 2 === 0, true);
      for (let i = 0; i < 5; i += 1) {
        ctx.fillStyle = (Math.floor(now / 90) + i) % 2 ? '#ffe14d' : '#ff7a2f';
        pixelDisc(ctx, 112 + ((i * 37) % 36), 28 + fall * 80 + ((i * 13) % 20), 3 + (i % 2));
      }
      // O doutor fugindo a pé.
      if (t > 0.9) drawDrVulto(ctx, 120 + (t - 0.9) * 120, 112, now, 1);
      ctx.fillStyle = '#22102a';
      ctx.fillRect(0, 140, W, 8);
      break;
    }
    case 'amanhecer': {
      const sky = ctx.createLinearGradient(0, 0, 0, 148);
      sky.addColorStop(0, '#3a6ad8');
      sky.addColorStop(1, '#ffb070');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, 148);
      ctx.fillStyle = '#ffe9a0';
      pixelDisc(ctx, 200, 90 - Math.min(30, t * 20), 14);
      skyline(ctx, now, true);
      (['tocha', 'geada', 'faisca', 'serra'] as const).forEach((id, i) => {
        drawRobot(ctx, 40 + i * 46, 116, 1, BOSS_COLORS[id], 'stand', false, now, id);
      });
      break;
    }
    case 'vassoura': {
      ctx.fillStyle = '#16243a';
      ctx.fillRect(0, 0, W, 148);
      ctx.fillStyle = '#5a6a7a';
      ctx.fillRect(0, 118, W, 30);
      const sweep = Math.floor(now / 250) % 2;
      drawRobot(ctx, 116, 96, 1, WEAPON_COLORS.bravo, 'stand', false, now);
      // A vassoura indo e vindo, e a poeira.
      ctx.fillStyle = '#b8864a';
      ctx.fillRect(132 + sweep * 3, 100, 2, 18);
      ctx.fillStyle = '#e8c33a';
      ctx.fillRect(129 + sweep * 3, 116, 8, 3);
      ctx.fillStyle = '#9aa8b8';
      for (let i = 0; i < 3; i += 1) ctx.fillRect(142 + i * 4 + sweep, 114 - i * 2, 2, 2);
      drawProfessora(ctx, 60, 90);
      break;
    }
  }
}

export function drawStory(ctx: CanvasRenderingContext2D, state: RoboState, now: number): void {
  const story = state.story;
  const panel = story?.panels[story.index];
  if (!story || !panel) return;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, W, H);
  const typed = story.chars;
  const t = typed / Math.max(1, panelLength(panel));
  ctx.save();
  ctx.beginPath();
  ctx.rect(8, 8, W - 16, 140);
  ctx.clip();
  drawScene(ctx, panel.scene, now, t);
  ctx.restore();
  ctx.strokeStyle = '#5a6ad8';
  ctx.strokeRect(7.5, 7.5, W - 15, 141);

  // Texto letra a letra.
  let left = Math.floor(typed);
  panel.lines.forEach((line, i) => {
    const shown = line.slice(0, Math.max(0, left));
    left -= line.length;
    drawText(ctx, shown, 14, 160 + i * 11, '#ffffff');
  });
  if (typed >= panelLength(panel) && Math.floor(now / 400) % 2) drawText(ctx, 'OK', W - 14, H - 10, '#ffe14d', 1, 'right');
}

/* ── Cartão do chefe (antes da fase) ──────────────────────────────────── */

export function drawBossCard(ctx: CanvasRenderingContext2D, now: number, boss: BossKey, elapsed: number): void {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, W, H);
  // Estrelas correndo.
  for (let i = 0; i < 50; i += 1) {
    const speed = 40 + (i % 5) * 30;
    const x = W - ((now / 1000) * speed + i * 61) % (W + 4);
    ctx.fillStyle = i % 3 ? '#5a5a9a' : '#ffffff';
    ctx.fillRect(Math.round(x), (i * 37) % H, i % 4 === 0 ? 2 : 1, 1);
  }
  // Faixa azul que se abre, com o chefe fazendo pose no meio.
  const open = Math.min(1, elapsed * 3);
  ctx.fillStyle = '#2a3ab8';
  ctx.fillRect(0, H / 2 - 36 * open, W, 72 * open);
  ctx.fillStyle = '#5a6ad8';
  ctx.fillRect(0, H / 2 - 36 * open, W, 2);
  ctx.fillRect(0, H / 2 + 36 * open - 2, W, 2);
  if (open < 1) return;
  if (boss === 'vulto') {
    scaled(ctx, W / 2 - 40, H / 2 - 30, 2, () => drawVultoMachine(ctx, 0, 0, now, false, false));
  } else {
    const pose = elapsed > 1 && Math.floor(now / 300) % 2 ? 'jump' : 'stand';
    scaled(ctx, W / 2 - 20, H / 2 - 28, 2, () => drawRobot(ctx, 0, 0, 1, BOSS_COLORS[boss], pose, elapsed > 1.6, now, boss));
  }
  const name = BOSS_NAME[boss];
  const letters = Math.floor(Math.max(0, elapsed - 0.4) * 10);
  drawText(ctx, name.slice(0, letters), W / 2, H / 2 + 46, '#ffffff', 2, 'center');
  if (letters >= name.length) drawText(ctx, STAGE_NAME[boss], W / 2, H / 2 + 64, '#9aa8ff', 1, 'center');
}

/* ── Fundos de fase (andam mais devagar que o chão) ───────────────────── */

/** Engrenagem: disco com dentes, girando. */
function gear(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, angle: number, color: string, hole: string): void {
  ctx.fillStyle = color;
  pixelDisc(ctx, x, y, radius);
  for (let i = 0; i < 8; i += 1) {
    const a = angle + (i / 8) * Math.PI * 2;
    ctx.fillRect(Math.round(x + Math.cos(a) * (radius + 2) - 2), Math.round(y + Math.sin(a) * (radius + 2) - 2), 4, 4);
  }
  ctx.fillStyle = hole;
  pixelDisc(ctx, x, y, Math.max(2, Math.round(radius / 3)));
}

export function drawBackground(ctx: CanvasRenderingContext2D, boss: BossKey, cam: number, now: number): void {
  drawFarLayer(ctx, boss, cam, now);
  // Camada mais perto, mais rápida: dá profundidade.
  const near = Math.round(cam * 0.7);
  switch (boss) {
    case 'tocha':
      for (let x = -(near % 180); x < W + 40; x += 180) {
        gear(ctx, x + 40, 70, 18, now / 900, '#4a1c0c', '#2a0e08');
        gear(ctx, x + 70, 42, 10, -now / 500, '#5a2410', '#2a0e08');
      }
      break;
    case 'geada':
      // Aurora ondulando lá no alto.
      for (let x = 0; x < W; x += 2) {
        const y = 22 + Math.sin((x + now / 40) / 30) * 8 + Math.sin(x / 13) * 3;
        ctx.fillStyle = 'rgba(90,255,170,0.18)';
        ctx.fillRect(x, Math.round(y), 2, 10);
        ctx.fillStyle = 'rgba(120,170,255,0.14)';
        ctx.fillRect(x, Math.round(y) + 10, 2, 8);
      }
      break;
    case 'faisca':
      // Bobinas com arco elétrico de vez em quando.
      for (let x = -(near % 150); x < W + 30; x += 150) {
        ctx.fillStyle = '#2a2a3a';
        ctx.fillRect(x + 20, 70, 8, 70);
        ctx.fillRect(x + 16, 66, 16, 6);
        if ((Math.floor(now / 140) + x) % 5 === 0) {
          ctx.fillStyle = '#bff0ff';
          let y = 66;
          let ax = x + 24;
          while (y > 30) {
            ctx.fillRect(ax, y - 4, 1, 4);
            ax += Math.random() < 0.5 ? -2 : 2;
            y -= 4;
          }
        }
      }
      break;
    case 'serra':
      for (let x = -(near % 56); x < W + 56; x += 56) {
        ctx.fillStyle = '#0a1e0e';
        for (let k = 0; k < 5; k += 1) ctx.fillRect(x + 28 - (k + 1) * 5, 50 + k * 14, (k + 1) * 10, 14);
      }
      // Vaga-lumes.
      for (let i = 0; i < 10; i += 1) {
        if ((Math.floor(now / 300) + i) % 3 === 0) continue;
        ctx.fillStyle = '#e8ff7a';
        ctx.fillRect(Math.round((i * 67 + Math.sin(now / 700 + i) * 10) % W), Math.round(60 + ((i * 29) % 70) + Math.cos(now / 500 + i) * 4), 1, 1);
      }
      break;
    case 'vulto':
      // Correntes penduradas balançando.
      for (let x = -(near % 90); x < W + 20; x += 90) {
        const sway = Math.round(Math.sin(now / 800 + x) * 2);
        ctx.fillStyle = '#3a2a4a';
        for (let y = 0; y < 70; y += 6) ctx.fillRect(x + 20 + Math.round((sway * y) / 70), y, 3, 4);
      }
      break;
  }
}

function drawFarLayer(ctx: CanvasRenderingContext2D, boss: BossKey, cam: number, now: number): void {
  const par = Math.round(cam * 0.4);
  switch (boss) {
    case 'tocha': {
      // Canos e fornalhas acesas.
      for (let x = -(par % 64); x < W; x += 64) {
        ctx.fillStyle = '#3a1608';
        ctx.fillRect(x + 8, 0, 10, H);
        ctx.fillRect(x + 8, 40, 40, 8);
        ctx.fillStyle = (Math.floor(now / 160) + x) % 3 ? '#8a2a08' : '#c84a10';
        ctx.fillRect(x + 30, 90, 20, 14);
      }
      break;
    }
    case 'geada': {
      ctx.fillStyle = '#16305a';
      for (let x = -(par % 96); x < W; x += 96) {
        ctx.beginPath();
        ctx.moveTo(x, 150);
        ctx.lineTo(x + 48, 60);
        ctx.lineTo(x + 96, 150);
        ctx.fill();
      }
      ctx.fillStyle = '#dff0ff';
      for (let i = 0; i < 30; i += 1) {
        const x = (i * 71 + now * 0.01 * ((i % 3) + 1)) % W;
        const y = (i * 43 + now * 0.03 * ((i % 2) + 1)) % H;
        ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
      }
      break;
    }
    case 'faisca': {
      // Postes e cabos; faíscas de vez em quando.
      for (let x = -(par % 80); x < W; x += 80) {
        ctx.fillStyle = '#22222e';
        ctx.fillRect(x + 4, 30, 4, H);
        ctx.fillRect(x - 4, 34, 20, 3);
        ctx.fillStyle = '#3a3a4a';
        for (let s = 0; s < 80; s += 4) ctx.fillRect(x + 8 + s, 36 + Math.round(Math.sin((s / 80) * Math.PI) * 8), 4, 1);
        if ((Math.floor(now / 200) + x) % 9 === 0) {
          ctx.fillStyle = '#ffe14d';
          ctx.fillRect(x + 2, 32, 8, 2);
        }
      }
      break;
    }
    case 'serra': {
      ctx.fillStyle = '#e8e0b0';
      pixelDisc(ctx, 200 - (par % 40) * 0.1, 30, 10);
      for (let x = -(par % 40); x < W; x += 40) {
        ctx.fillStyle = '#16301a';
        for (let k = 0; k < 4; k += 1) ctx.fillRect(x + 20 - (k + 1) * 4, 60 + k * 12, (k + 1) * 8, 12);
        ctx.fillStyle = '#2a1a0a';
        ctx.fillRect(x + 18, 108, 4, 40);
      }
      break;
    }
    case 'vulto': {
      for (let y = 0; y < H; y += 12) {
        for (let x = -(par % 24) + ((y / 12) % 2) * 12; x < W; x += 24) {
          ctx.fillStyle = '#1e0e28';
          ctx.fillRect(x, y, 22, 10);
        }
      }
      if (now % 3000 < 90) {
        ctx.fillStyle = 'rgba(232,224,255,0.25)';
        ctx.fillRect(0, 0, W, H);
      }
      break;
    }
  }
}
