import { useAuthStore } from '~/stores/auth';
import { isStaff } from '~/utils/staff';

/** Aviso do sistema no sino: só depois da hidratação, e nunca no caminho da abertura. */
export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.hooks.hookOnce('app:suspense:resolve', () => {
    const auth = useAuthStore(nuxtApp.$pinia as Parameters<typeof useAuthStore>[0]);
    startAnnouncements(() => auth.isAuthenticated && !isStaff(auth.user));
    watch(
      () => auth.user?.id,
      (id, previous) => {
        if (id && id !== previous) refreshAnnouncements();
      },
    );
  });
});
