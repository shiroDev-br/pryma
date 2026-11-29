import { onBeforeUnmount, onMounted } from 'vue';
import { directionOf } from '~/utils/remoteKeys';
import type { SpatialDirection } from '~/utils/spatial';

const MIN_SWIPE_PX = 24;

/**
 * Setas e deslize de um jogo. O listener fica na fase de captura e dá
 * preventDefault: assim a navegação espacial global não tira o foco do tabuleiro.
 * Com `enabled` falso (fim de jogo), as setas voltam a navegar pelos botões.
 */
export function useGameControls(
  board: () => HTMLElement | null,
  onDirection: (direction: SpatialDirection) => void,
  enabled: () => boolean,
  options: { repeatKeys?: boolean } = {},
): void {
  function onKeydown(event: KeyboardEvent): void {
    if (!enabled()) return;
    const direction = directionOf(event);
    if (!direction) return;
    event.preventDefault();
    // Segurar a seta repete no Tetris; nos outros jogos, um toque vale uma vez.
    if (!event.repeat || options.repeatKeys) onDirection(direction);
  }

  let startX = 0;
  let startY = 0;
  let tracking = false;

  function onTouchStart(event: TouchEvent): void {
    const touch = event.touches[0];
    if (!touch || !enabled()) return;
    tracking = true;
    startX = touch.clientX;
    startY = touch.clientY;
  }

  // Sem esperar o dedo sair: a cobrinha precisa virar na hora.
  function onTouchMove(event: TouchEvent): void {
    const touch = event.touches[0];
    if (!touch || !tracking) return;
    event.preventDefault(); // o deslize é jogada, não rolagem da página
    const dx = touch.clientX - startX;
    const dy = touch.clientY - startY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < MIN_SWIPE_PX) return;
    tracking = false;
    if (Math.abs(dx) > Math.abs(dy)) onDirection(dx > 0 ? 'right' : 'left');
    else onDirection(dy > 0 ? 'down' : 'up');
  }

  let boundBoard: HTMLElement | null = null;

  onMounted(() => {
    window.addEventListener('keydown', onKeydown, true);
    boundBoard = board();
    boundBoard?.addEventListener('touchstart', onTouchStart, { passive: true });
    boundBoard?.addEventListener('touchmove', onTouchMove, { passive: false });
  });

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown, true);
    boundBoard?.removeEventListener('touchstart', onTouchStart);
    boundBoard?.removeEventListener('touchmove', onTouchMove);
  });
}
