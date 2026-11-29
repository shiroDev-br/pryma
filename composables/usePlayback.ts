import { ref, computed } from 'vue';
import { getRepositories } from '~/repositories';
import { toApiError } from '~/utils/errors';
import type { ApiError, PlaybackSession, RequestStatus } from '~/types';

/** Sessão vale no máximo isso em memória (e nunca além do `expiresAt` da URL assinada). */
const CACHE_TTL = 10 * 60 * 1000;
/** Margem para a URL não vencer logo depois de sair do cache. */
const EXPIRY_MARGIN_MS = 30_000;

const playbackCache = new Map<string, { session: PlaybackSession; expires: number }>();
/** Pedidos em voo: prefetch + load da mesma mídia viram um request só. */
const inFlight = new Map<string, Promise<PlaybackSession>>();

/** Canal ao vivo do Xtream (`ml<stream>`): o link é o mesmo para todos, só muda o número. */
const LIVE_ID_RE = /^ml(\d+)$/;

/** Último canal ao vivo com sessão: modelo para montar o link dos outros sem ir à API. */
let liveTemplate: { stream: string; session: PlaybackSession; expires: number } | null = null;

function swapStream(url: string, from: string, to: string): string | null {
  const tail = new RegExp(`/${from}\\.(ts|m3u8)$`);
  return tail.test(url) ? url.replace(tail, `/${to}.$1`) : null;
}

/**
 * Sessão de outro canal ao vivo da mesma conta, montada do modelo (a API faz igual:
 * `{base}/{usuário}/{senha}/{stream}.ts` e o `.m3u8` de reserva). Link fora do padrão: null.
 */
function liveFromTemplate(id: string): PlaybackSession | null {
  const stream = LIVE_ID_RE.exec(id)?.[1];
  const template = liveTemplate;
  if (!stream || !template || Date.now() > template.expires) return null;
  const url = swapStream(template.session.url, template.stream, stream);
  if (!url) return null;
  const alternates = [];
  for (const alternate of template.session.alternates ?? []) {
    const swapped = swapStream(alternate.url, template.stream, stream);
    if (!swapped) return null;
    alternates.push({ ...alternate, url: swapped });
  }
  return { ...template.session, mediaId: id, url, alternates };
}

function getCachedSession(id: string): PlaybackSession | null {
  const entry = playbackCache.get(id);
  if (!entry) return liveFromTemplate(id);
  if (Date.now() > entry.expires) {
    playbackCache.delete(id);
    return liveFromTemplate(id);
  }
  return entry.session;
}

/** Outra conta: nada da anterior serve (o link leva usuário e senha). */
export function clearPlaybackCache(): void {
  playbackCache.clear();
  inFlight.clear();
  liveTemplate = null;
}

function setCachedSession(id: string, session: PlaybackSession): void {
  // Zapear passa por dezenas de canais: o que venceu sai a cada gravação.
  const now = Date.now();
  for (const [key, entry] of playbackCache) {
    if (now > entry.expires) playbackCache.delete(key);
  }
  const signedUntil = Date.parse(session.expiresAt) - EXPIRY_MARGIN_MS;
  const expires = Number.isFinite(signedUntil) ? Math.min(now + CACHE_TTL, signedUntil) : now + CACHE_TTL;
  playbackCache.set(id, { session, expires });
  const stream = LIVE_ID_RE.exec(id)?.[1];
  if (stream && swapStream(session.url, stream, stream)) liveTemplate = { stream, session, expires };
}

function fetchSession(id: string): Promise<PlaybackSession> {
  const running = inFlight.get(id);
  if (running) return running;
  const request = getRepositories()
    .media.getPlayback(id)
    .then((session) => {
      setCachedSession(id, session);
      return session;
    })
    .finally(() => inFlight.delete(id));
  inFlight.set(id, request);
  return request;
}

/** Sessão de playback de uma mídia (URL assinada + protocolo). */
export function usePlayback() {
  const playback = ref<PlaybackSession | null>(null);
  const status = ref<RequestStatus>('idle');
  const error = ref<ApiError | null>(null);

  /** Só a resposta do último `load` vale (trocar de canal descarta a anterior). */
  let latest = 0;

  async function load(mediaId: string, options: { fresh?: boolean } = {}): Promise<PlaybackSession | null> {
    const request = ++latest;

    // "Tentar de novo" pede sessão nova: a guardada (ou a montada) pode ser a que falhou.
    if (options.fresh) {
      playbackCache.delete(mediaId);
      liveTemplate = null;
    }

    const cached = getCachedSession(mediaId);
    if (cached) {
      playback.value = cached;
      status.value = 'success';
      error.value = null;
      return cached;
    }

    status.value = 'pending';
    error.value = null;

    try {
      const session = await fetchSession(mediaId);
      if (request !== latest) return null;
      playback.value = session;
      status.value = 'success';
      return session;
    } catch (err) {
      if (request !== latest) return null;
      playback.value = null;
      error.value = toApiError(err);
      status.value = 'error';
      return null;
    }
  }

  /** Pre-fetch sem bloquear — chamado cedo; o `load` seguinte aproveita o mesmo request. */
  function prefetch(mediaId: string): void {
    if (getCachedSession(mediaId)) return;
    fetchSession(mediaId).catch(() => undefined); // o `load` real trata o erro
  }

  function reset(): void {
    latest += 1;
    playback.value = null;
    status.value = 'idle';
    error.value = null;
  }

  return { playback, status, error, load, prefetch, reset };
}
