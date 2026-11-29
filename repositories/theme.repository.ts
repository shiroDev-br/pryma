import type { HttpClient } from '~/services/http';
import { ENDPOINTS } from '~/constants';
import type { ThemeRepository } from '~/repositories/contracts';
import type { AppTheme } from '~/types';

export function createHttpThemeRepository(client: HttpClient): ThemeRepository {
  return {
    current: (options) => client.get<{ theme: AppTheme | null }>(ENDPOINTS.currentTheme, undefined, options),
  };
}

/** Mock: `iptv.mockTheme` no localStorage liga um tema para testar sem API. */
export const mockThemeRepository: ThemeRepository = {
  async current() {
    const saved = typeof localStorage === 'undefined' ? null : localStorage.getItem('iptv.mockTheme');
    return { theme: saved ? (JSON.parse(saved) as AppTheme) : null };
  },
};
