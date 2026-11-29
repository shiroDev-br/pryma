import { useRuntimeConfig } from '#imports';
import { createHttpClient } from '~/services/http';
import type { HttpClient } from '~/services/http';
import { mockMediaRepository } from '~/mocks/media.mock';
import { mockAuthRepository } from '~/mocks/auth.mock';
import { mockMtvRepository } from '~/mocks/mtv.mock';
import { mockYoutubeRepository } from '~/mocks/youtube.mock';
import { clearTokens } from '~/utils/tokenStorage';
import { createHttpMediaRepository } from './media.repository';
import { createDeviceMediaRepository } from './deviceMedia.repository';
import { deviceCatalogActive } from '~/utils/deviceCatalog/session';
import { createHttpAuthRepository } from './auth.repository';
import { createHttpMtvRepository } from './mtv.repository';
import { createHttpYoutubeRepository } from './youtube.repository';
import { createHttpAdminRepository } from './admin.repository';
import { createHttpThemeRepository, mockThemeRepository } from './theme.repository';
import { createHttpAdultLockRepository, mockAdultLockRepository } from './adultLock.repository';
import { createHttpAnnouncementRepository, mockAnnouncementRepository } from './announcement.repository';
import { createHttpGamepadRepository, mockGamepadRepository } from './gamepad.repository';
import { createHttpWallpaperRepository, emptyWallpaperRepository } from './wallpaper.repository';
import type {
  AdminRepository,
  AdultLockRepository,
  AnnouncementRepository,
  AuthRepository,
  GamepadRepository,
  MediaRepository,
  MtvRepository,
  ThemeRepository,
  WallpaperRepository,
  YoutubeRepository,
} from './contracts';

export type {
  AdminRepository,
  AdultLockRepository,
  AnnouncementRepository,
  AuthRepository,
  GamepadRepository,
  MediaRepository,
  MtvRepository,
  ThemeRepository,
  WallpaperRepository,
  YoutubeRepository,
} from './contracts';

interface RepositoryBundle {
  media: MediaRepository;
  auth: AuthRepository;
  mtv: MtvRepository;
  youtube: YoutubeRepository;
  /** Fundos animados — no mock a lista vem vazia (só os fundos locais). */
  wallpapers: WallpaperRepository;
  themes: ThemeRepository;
  adultLock: AdultLockRepository;
  /** Aviso do sistema no sino. */
  announcements: AnnouncementRepository;
  /** Controle pelo celular nos jogos. */
  gamepad: GamepadRepository;
  /** Painel de staff — sempre HTTP (o mock não tem revendedores/listas). */
  admin: AdminRepository;
}

let bundle: RepositoryBundle | null = null;

/**
 * Catálogo pela API ou, para cliente de servidor no modo aparelho (Spark), pela lista que
 * o próprio app baixou do painel. Decide a cada chamada: o login liga e o logout desliga.
 */
function createMediaRepository(client: HttpClient): MediaRepository {
  const http = createHttpMediaRepository(client);
  const device = createDeviceMediaRepository(client, http);
  return new Proxy(http, {
    get(target, key: keyof MediaRepository) {
      return (deviceCatalogActive() ? device : target)[key];
    },
  });
}
let refreshInFlight: Promise<boolean> | null = null;

function isMockMode(): boolean {
  return useRuntimeConfig().public.dataMode !== 'live';
}

function createBundle(): RepositoryBundle {
  let authRepository: AuthRepository;

  const client = createHttpClient({
    onSessionExpired: () => {
      if (!refreshInFlight) {
        refreshInFlight = authRepository
          .refresh()
          .then(() => true)
          .catch(() => {
            // Refresh recusado — a sessão local está morta.
            clearTokens();
            return false;
          })
          .finally(() => {
            refreshInFlight = null;
          });
      }
      return refreshInFlight;
    },
  });

  authRepository = isMockMode() ? mockAuthRepository : createHttpAuthRepository(client);

  return {
    auth: authRepository,
    media: isMockMode() ? mockMediaRepository : createMediaRepository(client),
    mtv: isMockMode() ? mockMtvRepository : createHttpMtvRepository(client),
    youtube: isMockMode() ? mockYoutubeRepository : createHttpYoutubeRepository(client),
    wallpapers: isMockMode() ? emptyWallpaperRepository : createHttpWallpaperRepository(client),
    themes: isMockMode() ? mockThemeRepository : createHttpThemeRepository(client),
    adultLock: isMockMode() ? mockAdultLockRepository : createHttpAdultLockRepository(client),
    announcements: isMockMode() ? mockAnnouncementRepository : createHttpAnnouncementRepository(client),
    gamepad: isMockMode() ? mockGamepadRepository : createHttpGamepadRepository(client),
    admin: createHttpAdminRepository(client),
  };
}

/**
 * Ponto único de acesso à camada de dados.
 * Composables chamam `getRepositories().media` — nunca mock, nunca fetch direto.
 */
export function getRepositories(): RepositoryBundle {
  if (!bundle) bundle = createBundle();
  return bundle;
}
