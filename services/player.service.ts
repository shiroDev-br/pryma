import { useRuntimeConfig } from '#imports';
import { ENDPOINTS } from '~/constants';
import { getAccessToken, getRefreshToken } from '~/utils/tokenStorage';
import type { HeartbeatPayload } from '~/types';

/**
 * Heartbeat de reprodução — fire-and-forget.
 * Usa fetch keepalive (não sendBeacon: beacon não leva header Authorization)
 * para sobreviver a navegação/fechamento da aba.
 * Erros são engolidos de propósito: nunca devem derrubar a reprodução.
 */
/** A API responde 410 quando a conta não guarda posição (Xtream: fica no aparelho).
 *  Vale enquanto o refresh token for o mesmo: outra conta volta a perguntar, e a
 *  renovação da sessão (15 min) custa no máximo um heartbeat. */
let heartbeatOffFor: string | null = null;

export function sendPlaybackHeartbeat(payload: HeartbeatPayload): void {
  if (typeof navigator === 'undefined') return;

  const base = String(useRuntimeConfig().public.apiBaseUrl || '').replace(/\/+$/, '');
  const url = base + ENDPOINTS.heartbeat;
  const token = getAccessToken();
  const account = getRefreshToken();
  if (account && account === heartbeatOffFor) return;

  fetch(url, {
    method: 'POST',
    body: JSON.stringify(payload),
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    keepalive: true,
  })
    .then((response) => {
      if (response.status === 410) heartbeatOffFor = account;
    })
    .catch(() => undefined);
}
