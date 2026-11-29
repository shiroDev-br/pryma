import { useAuthStore } from '~/stores/auth';
import { isStaff } from '~/utils/staff';

/**
 * Só depois da hidratação. `app:mounted` é cedo demais: a página ainda está
 * suspensa, e ler o time salvo nessa hora faz o HTML divergir do servidor.
 */
export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.hooks.hookOnce('app:suspense:resolve', () => {
    const auth = useAuthStore(nuxtApp.$pinia as Parameters<typeof useAuthStore>[0]);
    startGameMode(() => auth.isAuthenticated && !isStaff(auth.user));
  });
});
