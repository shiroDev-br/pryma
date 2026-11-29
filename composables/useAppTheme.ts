import type { AppTheme } from '~/types';

/** Só muda no cliente (plugin `theme.client`): no servidor segue sempre null. */
const theme = shallowRef<AppTheme | null>(null);
const wallpaperFailed = ref(false);

export function setAppTheme(value: AppTheme | null): void {
  if (value?.wallpaper?.id !== theme.value?.wallpaper?.id) wallpaperFailed.value = false;
  theme.value = value;
}

export function useAppTheme() {
  const wallpaper = computed(() => (wallpaperFailed.value ? null : (theme.value?.wallpaper ?? null)));

  /** O arquivo do fundo sumiu: fica sem ele nesta sessão, sem mexer na escolha da pessoa. */
  function dropWallpaper(): void {
    wallpaperFailed.value = true;
  }

  return { theme, wallpaper, dropWallpaper };
}
