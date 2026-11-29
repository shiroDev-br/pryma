import { usePreferencesStore } from '~/stores/preferences';
import { useBackgroundMotionSuspended } from '~/composables/useBackgroundMotion';

/** Abaixo dos 5 min em que o protetor do Fire TV costuma entrar. */
export const SCREEN_SAVER_IDLE_MS = 3 * 60 * 1000;
const CHECK_MS = 15 * 1000;

/** Telas de vídeo, jogo ou login: nunca entram em descanso. */
const EXCLUDED = ['/browse/tv', '/medias', '/jogos', '/mtv', '/youtube', '/musica', '/infantis', '/login', '/admin'];

const active = ref(false);

function isExcluded(path: string): boolean {
  return EXCLUDED.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/** Liga a contagem. Uma vez só, pelo plugin. Em toque, a própria tela do aparelho apaga. */
export function startScreenSaver(currentPath: () => string): void {
  if (window.matchMedia?.('(pointer: coarse)').matches) return;
  const preferences = usePreferencesStore();
  const videoPlaying = useBackgroundMotionSuspended();
  let lastInput = Date.now();
  let focused: HTMLElement | null = null;

  /** Só anota a hora: nada de recriar timer a cada movimento do mouse. */
  function noteInput(): void {
    lastInput = Date.now();
    if (active.value) active.value = false;
  }

  /** A 1ª tecla só acorda: não pode também abrir o que estava em foco por trás. */
  function wake(event: Event): void {
    const wasActive = active.value;
    noteInput();
    if (!wasActive) return;
    event.preventDefault();
    event.stopPropagation();
  }

  window.addEventListener('keydown', wake, true);
  window.addEventListener('pointerdown', wake, true);
  window.addEventListener('mousemove', noteInput, { passive: true });

  setInterval(() => {
    if (active.value || document.hidden || Date.now() - lastInput < SCREEN_SAVER_IDLE_MS) return;
    if (preferences.screenSaver && !videoPlaying.value && !isExcluded(currentPath())) {
      focused = document.activeElement as HTMLElement | null;
      active.value = true;
    }
  }, CHECK_MS);

  // A página fica com `visibility: hidden`, e isso tira o foco dela: sem devolver,
  // o controle remoto acordaria sem saber onde estava.
  watch(
    active,
    (isActive) => {
      if (!isActive) focused?.focus?.({ preventScroll: true });
    },
    { flush: 'post' },
  );
}

export function useScreenSaver() {
  function wake(): void {
    active.value = false;
  }
  return { active, wake };
}
