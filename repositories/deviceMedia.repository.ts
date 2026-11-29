import { LIVE_ENDPOINTS } from '~/constants';
import type { HttpClient } from '~/services/http';
import type { MediaRepository } from '~/repositories/contracts';
import { createApiError } from '~/utils/errors';
import { tmdbSized, withListArt } from '~/utils/imageSize';
import {
  buildEpisodes,
  detail,
  episodeDetail,
  episodeSummary,
  parseId,
  recommendations,
  search,
  shortEpg,
  suggest,
  summary,
  versions,
  vodDetail,
} from '~/utils/deviceCatalog/snapshot';
import type { Episode, Item, Snapshot } from '~/utils/deviceCatalog/snapshot';
import { deviceAccount, devicePanel, deviceSnapshot } from '~/utils/deviceCatalog/session';
import type {
  DayGames,
  FixtureQuery,
  MediaSummary,
  MediaType,
  NowNext,
  Paginated,
  PlaybackProtocol,
  PlaybackSession,
} from '~/types';

/**
 * Catálogo de servidor no modo aparelho: as mesmas respostas da API, montadas aqui com
 * a lista que o app baixou do painel (`utils/deviceCatalog`). O futebol e o guia XMLTV
 * continuam na API (`api`), que não conhece a lista: o app manda o que ela precisa.
 */

const DEFAULT_LIMIT = 48;
const MAX_LIMIT = 100;
const SUGGEST_LIMIT = 8;
const ITEM_TTL_MS = 60 * 60 * 1000;
const PLAYBACK_TTL_MS = 15 * 60 * 1000;
const SORTS = new Set(['title', '-title', 'added', '-added', 'year', '-year', 'episode', '-episode']);
const HLS = /\.m3u8/i;
const DASH = /\.mpd/i;
const FILE = /\.(mp4|mkv|avi|mov|m4v)(#|$)/i;

function notFound(): never {
  throw createApiError(404, 'not_found', 'Media not found.');
}

function limitOf(limit: number | undefined): number {
  return Math.min(Math.max(limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
}

function offsetOf(cursor: string | null | undefined): number {
  const value = cursor ? Number(cursor) : 0;
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

/** Página no mesmo formato da API; o cursor é só a posição. */
function page<T>(rows: T[], cursor: string | null | undefined, limit: number | undefined): Paginated<T> {
  const offset = offsetOf(cursor);
  const items = rows.slice(offset, offset + limitOf(limit));
  const end = offset + items.length;
  return { items, nextCursor: end < rows.length ? String(end) : null, total: rows.length } as Paginated<T>;
}

function listArt<T extends { items: MediaSummary[] }>(result: T): T {
  return { ...result, items: result.items.map(withListArt) };
}

function protocolOf(url: string, isLive: boolean): PlaybackProtocol {
  if (HLS.test(url)) return 'hls';
  if (DASH.test(url)) return 'dash';
  if (FILE.test(url)) return 'file';
  return isLive ? 'hls' : 'file';
}

interface Cached<T> {
  value: T;
  at: number;
}

export function createDeviceMediaRepository(api: HttpClient, http: MediaRepository): MediaRepository {
  const episodes = new Map<string, Cached<Promise<Episode[]>>>();
  const vodInfo = new Map<string, Cached<Promise<Record<string, unknown>>>>();

  function fresh<T>(cache: Map<string, Cached<T>>, key: string, load: () => T): T {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < ITEM_TTL_MS) return hit.value;
    const value = load();
    cache.set(key, { value, at: Date.now() });
    // Falhou: a próxima abertura tenta de novo.
    if (value instanceof Promise) value.catch(() => cache.delete(key));
    return value;
  }

  async function series(seriesId: string): Promise<{ item: Item; episodes: Episode[] }> {
    const snapshot = await deviceSnapshot();
    const item = snapshot.byId.get(`ms${seriesId}`);
    if (!item) notFound();
    const list = await fresh(episodes, seriesId, async () =>
      buildEpisodes(seriesId, item.clean, await devicePanel('get_series_info', { series_id: seriesId })),
    );
    return { item, episodes: list };
  }

  async function itemOf(id: string): Promise<{ snapshot: Snapshot; item: Item }> {
    const snapshot = await deviceSnapshot();
    const item = snapshot.byId.get(id);
    if (!item) notFound();
    return { snapshot, item };
  }

  async function fetchDayGames(fixtures: FixtureQuery[], options?: Parameters<MediaRepository['dayGames']>[1]) {
    const snapshot = await deviceSnapshot();
    const channels = snapshot.items
      .filter((item) => item.type === 'live' && !item.adult)
      .map((item) => ({
        id: item.id,
        title: item.title,
        epgId: item.epgId,
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        logoUrl: item.image,
      }));
    const raw = await api.post<DayGames>(LIVE_ENDPOINTS.deviceFixtureChannels, { fixtures, channels }, options);
    // A API devolve o canal com o nome cru: o card mostra o mesmo que o resto do app.
    const local = (channel: MediaSummary) => {
      const item = snapshot.byId.get(channel.id);
      return withListArt(item ? summary(item) : channel);
    };
    return {
      matches: raw.matches.map((match) => ({ ...match, channels: match.channels.map(local) })),
      events: (raw.events ?? []).map((event) => ({ ...event, channels: event.channels.map(local) })),
    };
  }

  async function guide(query: { epgId?: string; name?: string }, options?: Parameters<MediaRepository['getNowNext']>[1]) {
    const raw = await api.get<{
      now: { title: string; description: string | null; start: string; end: string } | null;
      next: { title: string; description: string | null; start: string; end: string } | null;
    }>(LIVE_ENDPOINTS.guideNowNext, query, options);
    const program = (p: typeof raw.now, isNow: boolean) =>
      p ? { title: p.title, description: p.description, startsAt: p.start, endsAt: p.end, isNow } : null;
    return { now: program(raw.now, true), next: program(raw.next, false) };
  }

  const empty = (result: NowNext) => !result.now && !result.next;

  return {
    async listCategories() {
      return { items: (await deviceSnapshot()).categories };
    },

    async listMedia(query) {
      const sort = query.sort ?? (query.series ? 'episode' : '-added');
      if (!SORTS.has(sort)) throw createApiError(400, 'invalid_request', 'sort inválido.');
      if (query.series !== undefined) {
        if (!/^s\d+$/.test(query.series)) notFound();
        const { item, episodes: all } = await series(query.series.slice(1));
        let rows = all.filter((episode) => query.season === undefined || episode.season === query.season);
        if (sort === '-episode') rows = [...rows].reverse();
        const result = page(rows, query.cursor, query.limit);
        return listArt({ ...result, items: result.items.map((episode) => episodeSummary(item, episode)) });
      }
      const snapshot = await deviceSnapshot();
      let category: string | null = null;
      if (query.category !== undefined) {
        const match = snapshot.categories.find((c) => c.slug === query.category);
        if (!match) throw createApiError(404, 'not_found', 'Category not found.');
        category = match.id;
      }
      const rows = snapshot.view(query.type ?? null, category, sort, query.decade ?? null);
      const result = page(rows, query.cursor, query.limit);
      return listArt({ ...result, items: result.items.map(summary) });
    },

    async getMedia(id) {
      const parsed = parseId(id);
      if (!parsed) notFound();
      const sized = <T extends { thumbnailUrl: string | null; logoUrl: string | null }>(media: T): T => ({
        ...media,
        thumbnailUrl: tmdbSized(media.thumbnailUrl, 'w500'),
        logoUrl: tmdbSized(media.logoUrl, 'w500'),
      });
      if (parsed.kind === 'e') {
        const { item, episodes: all } = await series(parsed.id);
        const episode = all.find((e) => e.episodeId === parsed.episodeId);
        if (!episode) notFound();
        return sized(episodeDetail(item, episode));
      }
      const { snapshot, item } = await itemOf(id);
      if (parsed.kind !== 'v') return sized(detail(item, { versions: versions(snapshot, item) }));
      let info: Record<string, unknown> = {};
      try {
        info = await fresh(vodInfo, parsed.id, async () => {
          const raw = (await devicePanel('get_vod_info', { vod_id: parsed.id })) as { info?: unknown } | null;
          return raw?.info && typeof raw.info === 'object' ? (raw.info as Record<string, unknown>) : {};
        });
      } catch {
        // Os extras são opcionais: o card já toca.
      }
      return sized(vodDetail(snapshot, item, info));
    },

    async getPlayback(id) {
      const parsed = parseId(id);
      const current = deviceAccount();
      if (!parsed || !current) notFound();
      const auth = `${encodeURIComponent(current.username)}/${encodeURIComponent(current.password)}`;
      const base = current.base;
      const isLive = parsed.kind === 'l';
      let url: string;
      if (parsed.kind === 'e') {
        const { episodes: all } = await series(parsed.id);
        const episode = all.find((e) => e.episodeId === parsed.episodeId);
        if (!episode) notFound();
        url = `${base}/series/${auth}/${parsed.episodeId}.${episode.ext}`;
      } else {
        const { item } = await itemOf(id);
        if (parsed.kind === 's') notFound();
        url = isLive ? `${base}/${auth}/${parsed.id}.ts` : `${base}/movie/${auth}/${parsed.id}.${item.ext}`;
      }
      const alternate = `${base}/live/${auth}/${parsed.id}.m3u8`;
      return {
        mediaId: id,
        url,
        protocol: protocolOf(url, isLive),
        headers: null,
        expiresAt: new Date(Date.now() + PLAYBACK_TTL_MS).toISOString(),
        alternates: isLive ? [{ url: alternate, protocol: protocolOf(alternate, true) }] : [],
      } satisfies PlaybackSession;
    },

    /** XMLTV pelo id do EPG, depois o guia curto do painel, depois o XMLTV pelo nome. */
    async getNowNext(id, options) {
      const parsed = parseId(id);
      if (!parsed) notFound();
      const { item } = await itemOf(id);
      if (parsed.kind !== 'l') return { now: null, next: null };
      if (item.epgId) {
        const byId = await guide({ epgId: item.epgId }, options).catch(() => null);
        if (byId && !empty(byId)) return byId;
      }
      const panel = await devicePanel('get_short_epg', { stream_id: parsed.id, limit: '4' })
        .then((raw) => shortEpg(raw))
        .catch(() => null);
      if (panel && !empty(panel)) return panel;
      return (await guide({ name: item.title }, options).catch(() => null)) ?? { now: null, next: null };
    },

    fixtureChannels: async (fixtures, options) => {
      if (fixtures.length === 0) return [];
      return (await fetchDayGames(fixtures, options)).matches;
    },

    dayGames: (fixtures, options) => fetchDayGames(fixtures, options),

    async search(params) {
      const snapshot = await deviceSnapshot();
      const rows = search(snapshot, params.q, (params.type as MediaType | undefined) ?? null, !!params.adult);
      const result = page(rows, params.cursor, params.limit);
      return listArt({ ...result, items: result.items.map(summary) });
    },

    async suggest(q) {
      return suggest(await deviceSnapshot(), q, SUGGEST_LIMIT);
    },

    async listDecades(type) {
      return (await deviceSnapshot()).decades(type);
    },

    async recommendations(type, seeds) {
      const rows = recommendations(await deviceSnapshot(), seeds, type);
      return rows.map((row) => ({ ...row, items: row.items.map(withListArt) }));
    },

    // Futebol: igual para todo mundo, segue na API.
    liveScore: (fixtureId, options) => http.liveScore(fixtureId, options),
    footballFixtures: (date, options) => http.footballFixtures(date, options),
    footballTeams: (q, options) => http.footballTeams(q, options),

    async listSagas(params) {
      const sagas = (await deviceSnapshot()).sagas;
      const result = page(sagas, params.cursor, params.limit);
      return {
        ...result,
        items: result.items.map((saga) => ({
          id: saga.id,
          name: saga.name,
          movieCount: saga.items.length,
          thumbnailUrl: tmdbSized(saga.items.find((item) => item.image)?.image ?? null, 'w342'),
        })),
      };
    },

    async getSaga(id) {
      const saga = (await deviceSnapshot()).sagas.find((s) => s.id === id);
      if (!saga) throw createApiError(404, 'not_found', 'Saga not found.');
      return { id: saga.id, name: saga.name, items: saga.items.map((item) => withListArt(summary(item))) };
    },
  };
}
