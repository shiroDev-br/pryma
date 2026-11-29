import { applyAppMode } from '~/composables/useAppMode';

/** Modo do app no `<html>` antes da 1ª tela montar (sem piscar animação no modo desempenho). */
export default defineNuxtPlugin({
  name: 'app-mode',
  enforce: 'pre',
  setup() {
    // O painel /admin nunca entra no modo (é só web, para a equipe).
    if (window.location.pathname.startsWith('/admin')) return;
    applyAppMode();
  },
});
