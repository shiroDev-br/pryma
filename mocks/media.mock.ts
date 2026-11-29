import { clampLimit } from '~/utils/pagination';
import { createApiError } from '~/utils/errors';
import { isSearchableQuery, sanitizeQuery } from '~/utils/sanitize';
import { MAX_SUGGEST_LIMIT, MIN_SEARCH_CHARS, SUGGEST_LIMIT } from '~/constants';
import { simulateLatency } from './latency';
import {
  MOCK_CATALOG_SIZE,
  findMockCategoryBySlug,
  generateMediaDetail,
  generateMediaSummary,
  getMockCategories,
  getMockSearchIndex,
  mediaIdAt,
  mediaTypeAt,
  parseMediaIndex,
  seriesInfoAt,
} from './generator';
import type { MediaRepository } from '~/repositories/contracts';
import type { MediaSummary, MediaType, NowNext, Suggestion } from '~/types';

/**
 * Mocks do catálogo — implementam MediaRepository com dados determinísticos.
 * Limitações do modo dev: sort diferente de '-added' é ignorado (exceto coletânea
 * de séries, que já ordena por temporada/episódio); playback não valida sessão
 * (a validação real é do backend).
 */

function requireIndex(id: string): number {
  const index = parseMediaIndex(id);
  if (index === null) {
    throw createApiError(404, 'not_found', `Media "${id}" não encontrada.`);
  }
  return index;
}

function collectByCategory(
  startIndex: number,
  limit: number,
  categoryPosition: number | null,
): { items: MediaSummary[]; nextStart: number | null } {
  const step = categoryPosition === null ? 1 : getMockCategories().length;
  const first =
    categoryPosition === null
      ? startIndex
      : startIndex + ((categoryPosition - (startIndex % step) + step) % step);

  const items: MediaSummary[] = [];
  let cursor = first;

  while (cursor < MOCK_CATALOG_SIZE && items.length < limit) {
    items.push(generateMediaSummary(cursor));
    cursor += step;
  }

  return { items, nextStart: cursor < MOCK_CATALOG_SIZE ? cursor : null };
}

function collectMatches(
  haystack: string[],
  query: string,
  startIndex: number,
  limit: number,
  typeFilter?: MediaType,
): { items: MediaSummary[]; total: number; nextStart: number | null } {
  const items: MediaSummary[] = [];
  let total = 0;
  let nextStart: number | null = null;

  for (let i = 0; i < MOCK_CATALOG_SIZE; i += 1) {
    if (typeFilter && mediaTypeAt(i) !== typeFilter) continue;
    if (!haystack[i].includes(query)) continue;

    total += 1;
    if (i < startIndex) continue;
    if (items.length < limit) items.push(generateMediaSummary(i));
    else if (nextStart === null) nextStart = i;
  }

  return { items, total, nextStart };
}

/** Chave de ordenação de episódio — espelha `episode_key = season * 10000 + episode`. */
function episodeKey(index: number): number {
  const info = seriesInfoAt(index);
  return (info.season ?? 0) * 10_000 + (info.episode ?? 0);
}

/** Índices de uma coletânea mock, ordenados por temporada/episódio. */
function collectSeriesIndices(seriesId: string, season: number | null): number[] | null {
  const indices: number[] = [];
  const run = /^serie-(\d+)$/.exec(seriesId);

  if (run) {
    const base = Number(run[1]) * 100;
    for (let offset = 0; offset < 8; offset += 1) {
      const index = base + offset;
      if (index >= MOCK_CATALOG_SIZE) break;
      if (mediaTypeAt(index) !== 'series') continue;
      if (season !== null && seriesInfoAt(index).season !== season) continue;
      indices.push(index);
    }
  } else {
    const match = /^serie-s-(\d+)$/.exec(seriesId);
    if (!match) return null;

    const index = Number(match[1]);
    if (index >= MOCK_CATALOG_SIZE || mediaTypeAt(index) !== 'series') return null;
    if (season !== null && seriesInfoAt(index).season !== season) return null;
    indices.push(index);
  }

  if (indices.length === 0) return null;
  return indices.sort((a, b) => episodeKey(a) - episodeKey(b) || a - b);
}

function listSeriesEpisodes(
  seriesId: string,
  season: number | null,
  position: number,
  limit: number,
): { items: MediaSummary[]; nextCursor: string | null; total: number } {
  const indices = collectSeriesIndices(seriesId, season);
  if (!indices) {
    throw createApiError(404, 'not_found', `Série "${seriesId}" não existe.`);
  }

  const page = indices.slice(position, position + limit);
  return {
    items: page.map((index) => generateMediaSummary(index)),
    nextCursor: position + limit < indices.length ? String(position + limit) : null,
    total: indices.length,
  };
}

const MOCK_SAGAS = [
  { id: 'saga-classica', name: 'Saga clássica', start: 12 },
  { id: 'outra-saga', name: 'Outra saga', start: 40 },
];

export const mockMediaRepository: MediaRepository = {
  async recommendations(_type, seeds) {
    await simulateLatency();
    return seeds.slice(0, 2).map((seedId, row) => ({
      seedId,
      seedTitle: `Título recente ${row + 1}`,
      items: Array.from({ length: 12 }, (_, index) => generateMediaDetail(60 + row * 20 + index)),
    }));
  },

  /** Mock: `iptv.mockScore` no localStorage simula o placar para testar sem API. */
  async liveScore(fixtureId) {
    const saved = typeof localStorage === 'undefined' ? null : localStorage.getItem('iptv.mockScore');
    const score = saved ? (JSON.parse(saved) as { home: number; away: number; elapsed: number }) : null;
    return {
      fixtureId,
      live: !!score,
      home: score?.home ?? null,
      away: score?.away ?? null,
      status: score ? '2H' : null,
      elapsed: score?.elapsed ?? null,
    };
  },

  /** Mock: sem API não há jogos nem times (o futebol passa só pela API). */
  async footballFixtures() {
    return { items: [] };
  },

  async footballTeams() {
    return { items: [] };
  },

  async listDecades() {
    await simulateLatency();
    return [1970, 1980, 1990, 2000, 2010, 2020].map((decade, index) => ({ decade, count: 48 + index }));
  },

  async listSagas() {
    await simulateLatency();
    const items = await Promise.all(
      MOCK_SAGAS.map(async (saga) => ({
        id: saga.id,
        name: saga.name,
        movieCount: 4,
        thumbnailUrl: generateMediaDetail(saga.start).thumbnailUrl,
      })),
    );
    return { items, nextCursor: null, total: items.length };
  },

  async getSaga(id) {
    await simulateLatency();
    const saga = MOCK_SAGAS.find((item) => item.id === id);
    if (!saga) throw createApiError(404, 'not_found', 'Saga não encontrada.');
    return {
      id: saga.id,
      name: saga.name,
      items: [0, 1, 2, 3].map((offset) => generateMediaDetail(saga.start + offset)),
    };
  },

  async listCategories() {
    await simulateLatency();
    return { items: getMockCategories() };
  },

  async listMedia(query) {
    const limit = clampLimit(query.limit);
    const startIndex = query.cursor ? Number.parseInt(query.cursor, 10) || 0 : 0;

    if (query.season !== undefined) {
      if (!query.series) {
        throw createApiError(400, 'invalid_request', 'O filtro "season" exige "series".');
      }
      if (query.season < 1) {
        throw createApiError(400, 'invalid_request', 'O filtro "season" precisa ser >= 1.');
      }
    }

    await simulateLatency();

    // Coletânea de séries — episódios ordenados por temporada/episódio (SPEC §6.7).
    if (query.series) {
      return listSeriesEpisodes(query.series, query.season ?? null, startIndex, limit);
    }

    const category = query.category ? findMockCategoryBySlug(query.category) : null;
    if (query.category && !category) {
      throw createApiError(404, 'not_found', `Categoria "${query.category}" não existe.`);
    }

    const { items, nextStart } = collectByCategory(startIndex, limit, category?.position ?? null);

    return {
      items,
      nextCursor: nextStart === null ? null : String(nextStart),
      total: category ? category.itemCount : MOCK_CATALOG_SIZE,
    };
  },

  async getMedia(id) {
    await simulateLatency();
    const detail = generateMediaDetail(requireIndex(id));
    if (detail.type === 'live') return detail;
    // Versões para exercitar o seletor da tela de detalhes.
    return {
      ...detail,
      versions: [
        { id: detail.id, slug: detail.slug, label: 'Dublado', quality: detail.quality, seriesId: detail.seriesId },
        { id: detail.id, slug: detail.slug, label: 'Legendado', quality: detail.quality, seriesId: detail.seriesId },
      ].map((version, index) => (index ? { ...version, id: `${version.id}0` } : version)),
    };
  },

  async getPlayback(id) {
    await simulateLatency();
    const index = requireIndex(id);

    return {
      mediaId: mediaIdAt(index),
      url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      protocol: 'hls',
      headers: null,
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    };
  },

  async getNowNext(id) {
    await simulateLatency();
    requireIndex(id); // valida se existe

    // Mock: agora e próximo baseados no horário atual
    const now = new Date();
    const nowISO = now.toISOString();
    const in30min = new Date(now.getTime() + 30 * 60_000).toISOString();
    const in1hr = new Date(now.getTime() + 60 * 60_000).toISOString();
    const in2hr = new Date(now.getTime() + 2 * 60 * 60_000).toISOString();

    return {
      now: {
        title: 'Jornal Nacional',
        description: 'Edição das 20h com William Bonner e Renata Vasconcellos.',
        startsAt: nowISO,
        endsAt: in30min,
      },
      next: {
        title: 'Fantástico',
        description: 'O show da vida: reportagens, entrevistas e atrações musicais.',
        startsAt: in30min,
        endsAt: in1hr,
      },
    } satisfies NowNext;
  },

  async fixtureChannels(fixtures) {
    await simulateLatency();
    const live = (await this.listMedia({ type: 'live', limit: 6 })).items;
    return fixtures
      .filter((_, index) => index % 2 === 0)
      .map((fixture, index) => ({
        fixtureId: fixture.id,
        program: {
          title: `${fixture.home} x ${fixture.away}`,
          description: null,
          startsAt: fixture.kickoff,
          endsAt: new Date(Date.parse(fixture.kickoff) + 2 * 3600_000).toISOString(),
        },
        channels: live.slice(index % 3, (index % 3) + 2),
      }));
  },

  async dayGames(fixtures) {
    const matches = await this.fixtureChannels(fixtures);
    const live = (await this.listMedia({ type: 'live', limit: 4 })).items;
    const at = new Date();
    at.setHours(21, 30, 0, 0);
    // Jogo que só o "servidor" tem (pasta Jogos do dia), sem par na API de futebol.
    return {
      matches,
      events: [
        { key: 'mock-1', home: 'Sport', away: 'Náutico', kickoff: at.toISOString(), league: 'Pernambucano', channels: live.slice(0, 2) },
        { key: 'mock-2', home: 'Remo', away: 'Paysandu', kickoff: null, league: null, channels: live.slice(2, 3) },
      ],
    };
  },

  async search(params) {
    const query = sanitizeQuery(params.q);
    if (!isSearchableQuery(query)) {
      throw createApiError(400, 'invalid_request', `A busca exige ao menos ${MIN_SEARCH_CHARS} caracteres.`);
    }

    const limit = clampLimit(params.limit);
    const startIndex = params.cursor ? Number.parseInt(params.cursor, 10) || 0 : 0;
    await simulateLatency();

    const haystack = await getMockSearchIndex();
    const { items, total, nextStart } = collectMatches(haystack, query, startIndex, limit, params.type);

    return {
      items,
      nextCursor: nextStart === null ? null : String(nextStart),
      total,
    };
  },

  async suggest(q) {
    const query = sanitizeQuery(q);
    if (!isSearchableQuery(query)) {
      throw createApiError(400, 'invalid_request', `Sugestões exigem ao menos ${MIN_SEARCH_CHARS} caracteres.`);
    }
    await simulateLatency();

    const suggestions: Suggestion[] = [];
    const seen = new Set<string>();

    for (const category of getMockCategories()) {
      if (suggestions.length >= SUGGEST_LIMIT) break;
      if (!category.slug.includes(query)) continue;
      seen.add(category.slug);
      suggestions.push({ value: category.name, type: 'category', count: category.itemCount });
    }

    const haystack = await getMockSearchIndex();
    const scanLimit = Math.min(MOCK_CATALOG_SIZE, 50_000);
    for (let i = 0; i < scanLimit && suggestions.length < MAX_SUGGEST_LIMIT; i += 1) {
      if (!haystack[i].includes(query)) continue;
      const title = generateMediaSummary(i).title;
      const key = title.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      suggestions.push({ value: title, type: 'title', count: 0 });
    }

    return suggestions;
  },
};
