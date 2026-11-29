import type { HttpClient } from '~/services/http';
import { ENDPOINTS } from '~/constants';
import type { AdultLockRepository, AdultLockStatus } from '~/repositories/contracts';
import { createApiError } from '~/utils/errors';

export function createHttpAdultLockRepository(client: HttpClient): AdultLockRepository {
  return {
    status: (options) => client.get<AdultLockStatus>(ENDPOINTS.adultLock, undefined, options),
    unlock: (pin, options) => client.post<void>(ENDPOINTS.adultLockUnlock, { pin }, options),
    setPin: (pin, currentPin, options) =>
      client.patch<AdultLockStatus>(ENDPOINTS.adultLock, { pin, currentPin }, options),
    reset: (password, options) => client.post<AdultLockStatus>(ENDPOINTS.adultLockReset, { password }, options),
  };
}

const MOCK_KEY = 'iptv.mockAdultPin';
const wrong = () => createApiError(403, 'invalid_credentials', 'Senha errada.');

/** Mock: a senha fica em claro no localStorage. A real só existe na API, com hash. */
export const mockAdultLockRepository: AdultLockRepository = {
  async status() {
    return { configured: !!localStorage.getItem(MOCK_KEY) };
  },
  async unlock(pin) {
    if (localStorage.getItem(MOCK_KEY) !== pin) throw wrong();
  },
  async setPin(pin, currentPin) {
    const saved = localStorage.getItem(MOCK_KEY);
    if (saved && saved !== currentPin) throw wrong();
    localStorage.setItem(MOCK_KEY, pin);
    return { configured: true };
  },
  async reset(password) {
    if (password !== 'password') throw wrong();
    localStorage.removeItem(MOCK_KEY);
    return { configured: false };
  },
};
