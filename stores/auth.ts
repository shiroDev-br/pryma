import { defineStore } from 'pinia';
import { getRepositories } from '~/repositories';
import { createApiError, toApiError } from '~/utils/errors';
import { clearTokens } from '~/utils/tokenStorage';
import { clearPlaybackCache } from '~/composables/usePlayback';
import {
  checkDeviceAccount,
  deviceCatalogSupported,
  deviceSnapshot,
  onDeviceAccountLost,
  savedDeviceAccount,
  setDeviceAccount,
} from '~/utils/deviceCatalog/session';
import type { ApiError, AuthResponse, RequestStatus, UpdateProfilePayload, User, LoginPayload } from '~/types';

/**
 * A API não achou a conta: talvez seja de um servidor que bloqueia a VPS (modo aparelho,
 * ex.: Spark). O app entra nele sozinho e, se der, avisa a API qual foi.
 */
async function loginOnDevice(payload: LoginPayload): Promise<AuthResponse | null> {
  const repository = getRepositories().auth;
  for (const server of await repository.deviceServers()) {
    try {
      await checkDeviceAccount({ base: server.url, username: payload.username, password: payload.password });
    } catch (error) {
      if (toApiError(error).code === 'account_expired') throw error;
      continue;
    }
    return repository.login({ ...payload, deviceServerId: server.id });
  }
  return null;
}

/**
 * Liga ou desliga o catálogo baixado no aparelho conforme o servidor da conta. A senha
 * vem do login; depois fica salva no aparelho (o app precisa dela para falar com o painel).
 */
function syncDeviceAccount(user: User | null, payload?: LoginPayload): boolean {
  const base = user?.playlist?.deviceBase;
  if (!base || !user) {
    setDeviceAccount(null);
    return true;
  }
  const saved = savedDeviceAccount();
  if (payload) {
    setDeviceAccount({ base, username: payload.username, password: payload.password });
    return true;
  }
  if (saved && saved.base === base && saved.username === user.username) {
    setDeviceAccount(saved);
    return true;
  }
  return false;
}

/** Deixa a home desenhar antes de abrir a lista salva (é o trabalho mais pesado da abertura). */
const DEVICE_PRELOAD_DELAY_MS = 800;

interface AuthState {
  user: User | null;
  status: RequestStatus;
  error: ApiError | null;
  /** Evita re-hidratar a sessão repetidamente. */
  hydrated: boolean;
}

export const useAuthStore = defineStore('auth', {
  state: (): AuthState => ({
    user: null,
    status: 'idle',
    error: null,
    hydrated: false,
  }),

  getters: {
    isAuthenticated: (state): boolean => state.user !== null,
  },

  actions: {
    /** Busca a sessão atual (GET /auth/me). Idempotente e protegida contra re-hidratação. */
    async hydrate(force = false): Promise<void> {
      if (this.hydrated && !force) return;

      const repository = getRepositories().auth;
      this.status = 'pending';

      try {
        const user = await repository.me();
        if (!syncDeviceAccount(user)) {
          // Conta do modo aparelho sem a senha salva aqui: precisa entrar de novo.
          await this.logout();
          return;
        }
        this.watchDeviceAccount();
        // Lista baixada no aparelho: abre já em segundo plano, enquanto a home aparece.
        if (user.playlist?.deviceBase) {
          setTimeout(() => void deviceSnapshot().catch(() => undefined), DEVICE_PRELOAD_DELAY_MS);
        }
        this.user = user;
        this.status = 'success';
        this.error = null;
        this.hydrated = true;
      } catch (error) {
        this.user = null;
        this.error = toApiError(error);
        this.status = 'error';
        this.hydrated = true;
      }
    },

    async login(payload: LoginPayload): Promise<boolean> {
      const repository = getRepositories().auth;
      this.status = 'pending';
      this.error = null;

      let response: AuthResponse | null = null;
      clearPlaybackCache();
      try {
        try {
          response = await repository.login(payload);
        } catch (error) {
          const apiError = toApiError(error);
          const tryDevice =
            deviceCatalogSupported() && (apiError.code === 'invalid_credentials' || apiError.status === 502);
          const device = tryDevice ? await loginOnDevice(payload) : null;
          if (!device) throw error;
          response = device;
        }
        syncDeviceAccount(response.user, payload);
        if (response.user.playlist?.deviceBase) {
          this.watchDeviceAccount();
          // A home abre já com a lista: na primeira vez o app baixa tudo agora.
          await deviceSnapshot();
        }
        this.user = response.user;
        this.status = 'success';
        this.hydrated = true;
        return true;
      } catch (error) {
        // Entrou na API mas a lista não baixou: não fica meio logado.
        if (response) {
          setDeviceAccount(null);
          clearTokens();
        }
        this.error = toApiError(error);
        this.status = 'error';
        return false;
      }
    },

    /** O painel disse que a conta acabou (refresh de 24 h): sai e mostra o motivo no login. */
    watchDeviceAccount(): void {
      onDeviceAccountLost((message) => {
        void this.logout().then(() => {
          this.error = createApiError(403, 'account_expired', message);
          void navigateTo('/login');
        });
      });
    },

    async logout(): Promise<void> {
      const repository = getRepositories().auth;

      try {
        await repository.logout();
      } catch {
        // Logout é idempotente — limpa o estado local mesmo se a request falhar.
      } finally {
        setDeviceAccount(null);
        clearPlaybackCache();
        this.user = null;
        this.status = 'idle';
        this.error = null;
        this.hydrated = true;
      }
    },

    async updateProfile(payload: UpdateProfilePayload): Promise<boolean> {
      const repository = getRepositories().auth;
      this.status = 'pending';
      this.error = null;

      try {
        this.user = await repository.updateProfile(payload);
        this.status = 'success';
        return true;
      } catch (error) {
        this.error = toApiError(error);
        this.status = 'error';
        return false;
      }
    },

    clearError(): void {
      this.error = null;
    },
  },
});
