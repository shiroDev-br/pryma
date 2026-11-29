import { computed, ref } from 'vue';
import { STORAGE_KEYS } from '~/constants';

/**
 * Modo do app, escolhido pela pessoa em "Modo do app" (/modo):
 * - `professional`: tudo como sempre (fundo animado, vinheta, animações, sombras);
 * - `performance`: corta o que pesa em TV fraca para a navegação ficar lisa.
 *
 * O que o modo desempenho desliga fica em `html.perf` (main.css: transições, animações,
 * desfoque e sombras grandes) e nas telas que leem `isPerformance` (fundo animado, vinheta,
 * tamanho das páginas de títulos). Mudou algo pesado novo: confira se ele respeita o modo.
 */
export type AppMode = 'performance' | 'professional';

function readMode(): AppMode {
  try {
    return localStorage.getItem(STORAGE_KEYS.appMode) === 'performance' ? 'performance' : 'professional';
  } catch {
    return 'professional';
  }
}

const mode = ref<AppMode>(typeof window !== 'undefined' ? readMode() : 'professional');

/** Liga/desliga a classe do modo no `<html>` (o CSS do modo desempenho depende dela). */
export function applyAppMode(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('perf', mode.value === 'performance');
}

export function useAppMode() {
  function setMode(next: AppMode): void {
    mode.value = next;
    try {
      localStorage.setItem(STORAGE_KEYS.appMode, next);
    } catch {
      // Sem storage: vale até fechar o app.
    }
    applyAppMode();
  }

  return {
    mode: computed(() => mode.value),
    isPerformance: computed(() => mode.value === 'performance'),
    setMode,
  };
}
