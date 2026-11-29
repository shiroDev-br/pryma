import { useRuntimeConfig } from '#imports';
import { FOOTBALL_MIN_SEARCH_CHARS, FOOTBALL_RESULT_LIMIT } from '~/constants';
import { getRepositories } from '~/repositories';
import { createApiError } from '~/utils/errors';
import { normalizeText } from '~/utils/sanitize';
import type { ApiError } from '~/types';
import type {
  DayFixturesResponse,
  FavoriteTeam,
  NextFixture,
  NextFixtureResponse,
  TeamSearchResponse,
  UpstreamFixture,
  UpstreamTeam,
} from '~/types';

/**
 * Jogos e times da API-Football, sempre pela nossa API (`/football/*`).
 *
 * A cota do plano é da chave inteira, somando todos os aparelhos: quando cada
 * app chamava o provedor, poucas dezenas de TVs gastavam o dia de manhã. A API
 * faz uma consulta por dia para todos; aqui só fica um cache da sessão e a
 * deduplicação de pedidos em voo.
 */

const SEARCH_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_QUERY_LENGTH = 60;

function footballError(message: string, status = 502): ApiError {
  return createApiError(status, 'football_error', message);
}

/** `YYYY-MM-DD` de uma data no fuso informado (janela "hoje/amanhã" da API). */
function isoDateInTz(date: Date, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(date);
}

/** Soma dias a uma data ISO — feito em UTC de meio-dia para não sofrer com DST. */
function addIsoDays(iso: string, days: number): string {
  const base = new Date(`${iso}T12:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

/** Offset (local − UTC) em ms de um instante no fuso dado. */
function tzOffsetMs(tz: string, epoch: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(epoch));

  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? '0');

  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - epoch;
}

/** Epoch das 06:00 do dia seguinte ao `iso` no fuso `tz` — cache expira às 6h. */
function nextMorning6Epoch(iso: string, tz: string): number {
  const nextIso = addIsoDays(iso, 1);
  const naive = Date.parse(`${nextIso}T06:00:00Z`);
  let epoch = naive - tzOffsetMs(tz, naive);
  epoch = naive - tzOffsetMs(tz, epoch);
  return epoch;
}

/** Fuso configurado no runtimeConfig (FOOTBALL_TIMEZONE). */
function footballTimezone(): string {
  return useRuntimeConfig().public.footballTimezone || 'America/Sao_Paulo';
}

/* ── Cache + dedup ─────────────────────────────────────────────────────────── */

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();

function sweepCache(): void {
  if (cache.size < 256) return;
  const now = Date.now();
  for (const [key, entry] of cache) if (entry.expiresAt <= now) cache.delete(key);
}

/**
 * Lê do cache; em caso de falha upstream serve o valor vencido (stale) em vez de
 * quebrar a UI — o objetivo é nunca perder a cota nem a informação já exibida.
 */
async function withCache<T>(key: string, expiresAt: number, loader: () => Promise<T>): Promise<T> {
  sweepCache();

  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value as T;

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const request = loader()
    .then((value) => {
      cache.set(key, { value, expiresAt });
      return value;
    })
    .catch((error: unknown) => {
      const stale = cache.get(key);
      if (stale) return stale.value as T;
      throw error;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, request);
  return request;
}

/* ── Busca de times ────────────────────────────────────────────────────────── */

function toFavoriteTeam(row: UpstreamTeam): FavoriteTeam {
  return {
    id: row.team.id,
    name: row.team.name,
    logo: row.team.logo,
    country: row.team.country || null,
    code: row.team.code || null,
  };
}

/** Prioriza correspondências exatas e por início do nome antes das demais. */
function rankTeams(items: FavoriteTeam[], query: string): FavoriteTeam[] {
  const needle = normalizeText(query);

  const score = (item: FavoriteTeam): number => {
    const name = normalizeText(item.name);
    if (name === needle) return 0;
    if (name.startsWith(needle)) return 1;
    if (name.includes(needle)) return 2;
    return 3;
  };

  return [...items].sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name));
}

/** Busca de times — cacheada 24h por query normalizada. */
export async function searchFootballTeams(rawQuery: string): Promise<TeamSearchResponse> {
  const normalized = normalizeText(rawQuery).slice(0, MAX_QUERY_LENGTH);

  if (normalized.length < FOOTBALL_MIN_SEARCH_CHARS) {
    throw footballError(`Digite ao menos ${FOOTBALL_MIN_SEARCH_CHARS} caracteres.`, 400);
  }

  const raw = rawQuery.trim().slice(0, MAX_QUERY_LENGTH);
  const key = `teams:${normalized}`;

  const rows = await withCache(key, Date.now() + SEARCH_TTL_MS, async () => {
    const { items } = await getRepositories().media.footballTeams(raw);
    return items;
  });

  const items = rankTeams(rows.map(toFavoriteTeam), normalized).slice(0, FOOTBALL_RESULT_LIMIT);
  return { items };
}

/* ── Jogos ─────────────────────────────────────────────────────────────────── */

function toNextFixture(row: UpstreamFixture): NextFixture {
  return {
    id: row.fixture.id,
    timestamp: row.fixture.timestamp,
    date: row.fixture.date,
    status: { short: row.fixture.status.short, long: row.fixture.status.long },
    home: { id: row.teams.home.id, name: row.teams.home.name, logo: row.teams.home.logo },
    away: { id: row.teams.away.id, name: row.teams.away.name, logo: row.teams.away.logo },
    league: {
      id: row.league.id,
      name: row.league.name,
      country: row.league.country,
      logo: row.league.logo,
      round: row.league.round,
    },
    venue: row.fixture.venue
      ? { name: row.fixture.venue.name, city: row.fixture.venue.city }
      : null,
  };
}

/** Jogos de um dia (ligas da TV brasileira, filtradas na API) — cache até 06:00 do dia seguinte. */
async function dayFixtures(iso: string): Promise<UpstreamFixture[]> {
  return withCache(`fixtures:${iso}`, nextMorning6Epoch(iso, footballTimezone()), async () => {
    const { items } = await getRepositories().media.footballFixtures(iso);
    return items;
  });
}

/** Todos os jogos de um dia (default: hoje no fuso configurado) — shape de DayFixturesResponse. */
export async function fetchDayFixtures(date?: string): Promise<DayFixturesResponse> {
  const tz = footballTimezone();
  const iso = date || isoDateInTz(new Date(), tz);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    throw footballError('Parâmetro "date" inválido. Use YYYY-MM-DD.', 400);
  }

  const fixtures = (await dayFixtures(iso))
    .map(toNextFixture)
    .sort((a, b) => a.timestamp - b.timestamp);

  return { date: iso, fixtures, checkedAt: new Date().toISOString() };
}

/**
 * Próximo jogo do time na janela hoje/amanhã — a janela é diária porque o
 * plano free só libera `date` em [hoje−1, hoje+1]. O store guarda o resultado
 * até a meia-noite seguinte ao jogo, então o custo fica em ~1–2 chamadas/dia.
 */
export async function fetchNextFixture(teamId: number): Promise<NextFixtureResponse> {
  if (!Number.isInteger(teamId) || teamId <= 0) {
    throw footballError('Parâmetro "team" inválido.', 400);
  }

  const tz = footballTimezone();
  const today = isoDateInTz(new Date(), tz);
  const tomorrow = addIsoDays(today, 1);

  const [todayResult, tomorrowResult] = await Promise.allSettled([
    dayFixtures(today),
    dayFixtures(tomorrow),
  ]);

  const collected = [todayResult, tomorrowResult];
  const fixtures = collected.flatMap((result) => (result.status === 'fulfilled' ? result.value : []));

  if (fixtures.length === 0) {
    const failure = collected.find((result) => result.status === 'rejected');
    if (failure && failure.status === 'rejected') throw failure.reason;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const next = fixtures
    .filter(
      (row) =>
        (row.teams.home.id === teamId || row.teams.away.id === teamId) &&
        row.fixture.timestamp > nowSeconds,
    )
    .sort((a, b) => a.fixture.timestamp - b.fixture.timestamp)[0];

  return {
    teamId,
    fixture: next ? toNextFixture(next) : null,
    window: { from: today, to: tomorrow },
    checkedAt: new Date().toISOString(),
  };
}
