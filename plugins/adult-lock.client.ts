import { keepsAdultUnlocked } from '~/utils/adult';

/**
 * A senha vale só para a visita à categoria: saiu dela, ou o app foi para o segundo
 * plano (botão Home do controle), a próxima pessoa a abrir precisa digitar de novo.
 */
export default defineNuxtPlugin(() => {
  const unlocked = useAdultUnlocked();

  useRouter().afterEach((to) => {
    if (unlocked.value && !keepsAdultUnlocked(to.path)) unlocked.value = false;
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) unlocked.value = false;
  });
});
