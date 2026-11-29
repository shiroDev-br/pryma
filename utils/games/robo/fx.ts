/**
 * Efeitos do Robô Bravo: partículas (faíscas, fumaça, brasas, flocos, lascas).
 * Só enfeite: não colidem com nada. Limitadas a MAX para não pesar no Fire Stick.
 */
import type { Particle, RoboState, WeaponId } from '~/utils/games/robo/state';

const MAX = 160;

/** Cor das faíscas de cada arma (e dos tiros inimigos). */
export const FX_COLORS: Record<WeaponId | 'enemy', readonly string[]> = {
  bravo: ['#ffffff', '#ffe9a0', '#5ad0ff'],
  tocha: ['#ffe14d', '#ff9a2a', '#ff4a1a'],
  geada: ['#ffffff', '#dff0ff', '#7fb0e0'],
  faisca: ['#ffffff', '#fff07a', '#ffe14d'],
  serra: ['#e8e8d8', '#c9a05a', '#8a6a3a'],
  enemy: ['#ffd0a0', '#ff8a6a', '#ffffff'],
};

function add(state: RoboState, particle: Particle): void {
  if (state.particles.length >= MAX) state.particles.shift();
  state.particles.push(particle);
}

/** Leque de faíscas em volta de um ponto (acerto). */
export function sparks(state: RoboState, x: number, y: number, colors: readonly string[], count: number, speed = 110): void {
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const force = speed * (0.4 + Math.random() * 0.8);
    const life = 0.18 + Math.random() * 0.22;
    add(state, {
      x, y,
      vx: Math.cos(angle) * force,
      vy: Math.sin(angle) * force,
      life, max: life,
      color: colors[i % colors.length]!,
      size: Math.random() < 0.3 ? 2 : 1,
      gravity: 120,
    });
  }
}

/** Fumacinha (pouso, tiro na parede). */
export function puff(state: RoboState, x: number, y: number, count = 4, color = '#c9c9c9'): void {
  for (let i = 0; i < count; i += 1) {
    const life = 0.3 + Math.random() * 0.2;
    add(state, {
      x: x + (Math.random() - 0.5) * 8, y,
      vx: (Math.random() - 0.5) * 40,
      vy: -10 - Math.random() * 20,
      life, max: life, color, size: 2, gravity: 0,
    });
  }
}

/** Lascas que caem (inimigo destruído). */
export function debris(state: RoboState, x: number, y: number, colors: readonly string[], count = 8): void {
  for (let i = 0; i < count; i += 1) {
    const life = 0.5 + Math.random() * 0.4;
    add(state, {
      x, y,
      vx: (Math.random() - 0.5) * 160,
      vy: -80 - Math.random() * 120,
      life, max: life,
      color: colors[i % colors.length]!,
      size: 2,
      gravity: 600,
    });
  }
}

/** Rastro de um tiro, conforme a arma (brasa, floco, faísca, serragem). */
export function trail(state: RoboState, x: number, y: number, weapon: WeaponId, charged: boolean): void {
  const chance = charged ? 1 : weapon === 'bravo' ? 0 : 0.6;
  if (Math.random() > chance) return;
  const colors = FX_COLORS[weapon];
  const life = 0.15 + Math.random() * 0.2;
  add(state, {
    x: x + (Math.random() - 0.5) * 4,
    y: y + (Math.random() - 0.5) * 4,
    vx: (Math.random() - 0.5) * 20,
    vy: weapon === 'tocha' ? -30 : weapon === 'geada' ? 20 : (Math.random() - 0.5) * 30,
    life, max: life,
    color: colors[Math.floor(Math.random() * colors.length)]!,
    size: charged ? 2 : 1,
    gravity: 0,
  });
}

/** Faíscas sendo puxadas para o canhão (carregando o tiro grande). */
export function chargeGlow(state: RoboState, x: number, y: number, full: boolean): void {
  if (Math.random() > 0.5) return;
  const angle = Math.random() * Math.PI * 2;
  const life = 0.2;
  add(state, {
    x: x + Math.cos(angle) * 12,
    y: y + Math.sin(angle) * 12,
    vx: -Math.cos(angle) * 60,
    vy: -Math.sin(angle) * 60,
    life, max: life,
    color: full ? '#ffe14d' : '#5ad0ff',
    size: 1,
    gravity: 0,
  });
}

export function stepParticles(state: RoboState, dt: number): void {
  state.particles = state.particles.filter((particle) => {
    particle.life -= dt;
    particle.vy += particle.gravity * dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    return particle.life > 0;
  });
}

export function drawParticles(ctx: CanvasRenderingContext2D, state: RoboState, cam: number): void {
  for (const particle of state.particles) {
    // Some apagando no fim (pisca), sem alpha por partícula: mais barato.
    if (particle.life < particle.max * 0.3 && Math.floor(particle.life * 40) % 2) continue;
    ctx.fillStyle = particle.color;
    ctx.fillRect(Math.round(particle.x - cam), Math.round(particle.y), particle.size, particle.size);
  }
}
