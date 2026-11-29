import { STORAGE_KEYS } from '~/constants';
import { getRepositories } from '~/repositories';
import { useAuthStore } from '~/stores/auth';
import { usePreferencesStore } from '~/stores/preferences';
import { teamColorsFor } from '~/utils/teamColors';
import { applyThemeColors, isAppTheme } from '~/utils/theme';
import { isAdminPath, isStaff } from '~/utils/staff';
import type { AppTheme, ThemeColors } from '~/types';

/** Numa TV que fica ligada por dias, o tema novo chega sem precisar reabrir o app. */
const REVALIDATE_MS = 30 * 60 * 1000;

function readCache(): AppTheme | null {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.theme) ?? 'null');
    return isAppTheme(value) ? value : null;
  } catch {
    return null;
  }
}

/** Direto do armazenamento: o store só hidrata depois, e a cor precisa entrar já. */
function readSavedTeamColors(): ThemeColors | null {
  try {
    const id: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.background) ?? '""');
    const media = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.backgroundMedia) ?? 'null') as {
      title?: string;
    } | null;
    return typeof id === 'string' ? teamColorsFor(id, media?.title) : null;
  } catch {
    return null;
  }
}

function writeCache(theme: AppTheme | null): void {
  try {
    if (theme) window.localStorage.setItem(STORAGE_KEYS.theme, JSON.stringify(theme));
    else window.localStorage.removeItem(STORAGE_KEYS.theme);
  } catch {
    // Sem armazenamento, o tema só demora um instante a mais na próxima abertura.
  }
}

/**
 * Pinta o tema salvo já na abertura e confere o atual em segundo plano: o login e
 * a primeira tela nunca esperam por isso, e falha de rede mantém o que já está na tela.
 */
export default defineNuxtPlugin((nuxtApp) => {
  const router = useRouter();
  const store = useAuthStore(nuxtApp.$pinia as Parameters<typeof useAuthStore>[0]);
  const root = document.documentElement;
  const preferences = usePreferencesStore(nuxtApp.$pinia as Parameters<typeof usePreferencesStore>[0]);
  let current = readCache();
  let teamColors = readSavedTeamColors();
  let checkedAt = 0;

  // O painel tem visual próprio: o tema é do app dos clientes.
  // O tema do revendedor vence as cores do fundo de time escolhido pela pessoa.
  function paint(path: string): void {
    applyThemeColors(root, isAdminPath(path) ? null : (current?.colors ?? teamColors));
  }

  function use(next: AppTheme | null): void {
    const changed = JSON.stringify(next) !== JSON.stringify(current);
    current = next;
    setAppTheme(next);
    writeCache(next);
    if (changed) paint(router.currentRoute.value.path);
  }

  async function check(): Promise<void> {
    checkedAt = Date.now();
    try {
      const { theme } = await getRepositories().themes.current();
      use(theme);
    } catch {
      checkedAt = 0; // tenta de novo na próxima volta ao app
    }
  }

  setAppTheme(current);
  paint(window.location.pathname);
  router.afterEach((to, from) => {
    if (isAdminPath(to.path) !== isAdminPath(from.path)) paint(to.path);
  });

  // Trocar o fundo muda as cores na hora, sem re-renderizar nada.
  watch(
    () => [preferences.backgroundHydrated, preferences.backgroundId, preferences.backgroundMedia?.title] as const,
    ([hydrated, id, title]) => {
      if (!hydrated) return;
      teamColors = teamColorsFor(id, title);
      paint(router.currentRoute.value.path);
    },
  );

  watch(
    () => [store.hydrated, store.user?.id] as const,
    ([hydrated, userId]) => {
      if (!hydrated) return;
      if (!userId || isStaff(store.user)) use(null);
      else void check();
    },
    { immediate: true },
  );

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && store.user && !isStaff(store.user) && Date.now() - checkedAt > REVALIDATE_MS) {
      void check();
    }
  });
});
