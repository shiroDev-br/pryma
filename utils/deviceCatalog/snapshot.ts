/**
 * O catálogo da conta, montado no aparelho a partir das respostas do `player_api`.
 * Cópia de `xtream_service.py` da API (mesmos ids, mesma junção de versões, mesmas
 * contagens), para a tela não saber de onde o catálogo veio. Mudou lá, muda aqui.
 *
 * Ids: ml<canal>, mv<filme>, ms<série>, me<série>e<episódio>.
 */
import type {
  Category,
  Decade,
  MediaDetail,
  MediaSummary,
  MediaType,
  MediaVersion,
  NowNext,
  RecommendationRow,
  Suggestion,
} from '~/types';
import { findSagas } from './sagas';
import type { FoundSaga } from './sagas';
import {
  LANGUAGE_DUB,
  extractQuality,
  extractYear,
  isAdult,
  isAdultCategory,
  normalizeText,
  parseTitle,
  slugify,
} from './title';
import type { ParsedTitle } from './title';

const TYPE_PREFIX: Record<MediaType, string> = { live: 'l', vod: 'v', series: 's' };
const ORPHAN_LIVE_CATEGORY = 'outros';
const ORPHAN_LIVE_NAME = 'Outros canais';
const ID = /^m(?:([lvs])(\d+)|e(\d+)e(\d+))$/;
const SPLIT = /\s*[,/|]\s*/;
const YOUTUBE_ID = /(?:v=|youtu\.be\/|embed\/|^)([A-Za-z0-9_-]{11})(?:[?&#/]|$)/;

export interface RawCatalog {
  categories: Record<MediaType, unknown>;
  items: Record<MediaType, unknown>;
}

export interface Item {
  id: string;
  type: MediaType;
  streamId: string;
  title: string;
  norm: string;
  categoryId: string | null;
  categoryName: string | null;
  image: string | null;
  added: number | null;
  year: number | null;
  quality: MediaSummary['quality'];
  ext: string | null;
  epgId: string | null;
  description: string | null;
  genres: string[];
  actors: string[];
  trailer: string | null;
  backdrop: string | null;
  rating: number | null;
  director: string | null;
  clean: string;
  /** Mesma obra = mesmo grupo; null nunca junta (canal, adulto). */
  group: string | null;
  /** Menor ganha o card: dublado, oficial, fora do cinema, e por último sem 4K. */
  rank: number;
  versionLabel: string;
  adult: boolean;
  extraCategories: string[];
}

export interface Episode {
  id: string;
  episodeId: string;
  season: number | null;
  episode: number | null;
  title: string;
  ext: string;
  image: string | null;
  duration: number | null;
  description: string | null;
  added: number | null;
}

type Raw = Record<string, unknown>;

function text(value: unknown): string | null {
  const result = value === null || value === undefined ? '' : String(value).trim();
  return result || null;
}

function float(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function int(value: unknown): number | null {
  const number = float(value);
  return number === null ? null : Math.trunc(number);
}

function split(value: unknown): string[] {
  const result = text(value);
  return result ? result.split(SPLIT).filter(Boolean) : [];
}

function trailer(value: unknown): string | null {
  const result = text(value);
  const match = result ? YOUTUBE_ID.exec(result) : null;
  return match ? match[1]! : null;
}

function backdrop(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const url of value) {
      const result = text(url);
      if (result) return result;
    }
    return null;
  }
  return text(value);
}

function rating(value: unknown): number | null {
  const number = float(value);
  return number !== null && number > 0 && number <= 10 ? Math.round(number * 10) / 10 : null;
}

function listRating(raw: Raw): number | null {
  const direct = rating(raw.rating);
  if (direct !== null) return direct;
  const five = float(raw.rating_5based);
  return five ? rating(five * 2) : null;
}

function categoryId(type: MediaType, raw: unknown): string | null {
  const result = text(raw);
  return result ? `${TYPE_PREFIX[type]}${result}` : null;
}

function versionLabel(parsed: ParsedTitle): string {
  let language = parsed.language === LANGUAGE_DUB ? 'Dublado' : 'Legendado';
  if (parsed.unofficialDub) language = 'Dublagem não oficial';
  let extras = [parsed.resolution, parsed.hdr].filter(Boolean).join(' ');
  if (parsed.theater) extras = `${extras} Cinema`.trim();
  return extras ? `${language} · ${extras}` : language;
}

function buildItem(type: MediaType, raw: Raw, names: Map<string, string>): Item | null {
  const streamId = text(raw[type === 'series' ? 'series_id' : 'stream_id']);
  const title = text(raw.name);
  if (!streamId || !/^\d+$/.test(streamId) || !title) return null;
  const category = categoryId(type, raw.category_id);
  const categoryName = category ? names.get(category) ?? null : null;
  let clean = title;
  let year: number | null = null;
  let group: string | null = null;
  let rank = 0;
  let label = '';
  const adult = isAdult(title, categoryName);
  if (type !== 'live') {
    const releaseYear = extractYear(String(raw.releaseDate ?? ''));
    if (adult) {
      year = extractYear(title) ?? releaseYear;
    } else {
      const parsed = parseTitle(title);
      clean = parsed.clean;
      // Vale o ano do fim: em "2001: Uma Odisseia - 1968" o primeiro é do título.
      year = parsed.year ?? releaseYear ?? extractYear(title);
      group = `${type}:${parsed.key}`;
      rank =
        (parsed.language !== LANGUAGE_DUB ? 8 : 0) +
        (parsed.unofficialDub ? 4 : 0) +
        (parsed.theater ? 2 : 0) +
        (parsed.resolution === '4K' ? 1 : 0);
      label = versionLabel(parsed);
    }
  }
  const item: Item = {
    id: `m${TYPE_PREFIX[type]}${streamId}`,
    type,
    streamId,
    title,
    norm: normalizeText(clean),
    clean,
    group,
    rank,
    versionLabel: label,
    adult,
    categoryId: category,
    categoryName,
    image: text(raw[type === 'series' ? 'cover' : 'stream_icon']),
    added: float(raw[type === 'series' ? 'last_modified' : 'added']),
    year,
    quality: extractQuality(title),
    ext: null,
    epgId: null,
    description: null,
    genres: [],
    actors: [],
    trailer: null,
    backdrop: null,
    rating: null,
    director: null,
    extraCategories: [],
  };
  if (Array.isArray(raw.category_ids)) {
    const extra = raw.category_ids
      .map((value) => categoryId(type, value))
      .filter((id): id is string => !!id && id !== category);
    item.extraCategories = [...new Set(extra)];
  }
  if (type === 'vod') {
    item.ext = text(raw.container_extension) ?? 'mp4';
    item.rating = listRating(raw);
  } else if (type === 'live') {
    item.epgId = text(raw.epg_channel_id);
  } else {
    item.description = text(raw.plot);
    item.genres = split(raw.genre);
    item.actors = split(raw.cast);
    item.trailer = trailer(raw.youtube_trailer);
    item.backdrop = backdrop(raw.backdrop_path);
    item.rating = listRating(raw);
    item.director = text(raw.director);
  }
  return item;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Sem valor por último nos dois sentidos (igual ao `_sorted` da API). */
function sortRows(rows: Item[], sort: string): Item[] {
  const descending = sort.startsWith('-');
  const key = sort.replace(/^-/, '');
  const attr: 'norm' | 'added' | 'year' = key === 'added' ? 'added' : key === 'year' ? 'year' : 'norm';
  const present = rows.filter((row) => row[attr] !== null);
  const missing = rows.filter((row) => row[attr] === null);
  present.sort((a, b) => {
    const x = a[attr]!;
    const y = b[attr]!;
    const order = (typeof x === 'number' ? x - (y as number) : compareText(x, y as string)) || compareText(a.norm, b.norm);
    return descending ? -order : order;
  });
  return [...present, ...missing];
}

function inDecade(item: Item, decade: number): boolean {
  return item.group !== null && item.year !== null && Math.floor(item.year / 10) * 10 === decade;
}

/** A melhor versão de cada obra entre `rows`, na ordem delas. */
function onePerWork(rows: Item[]): Item[] {
  const best = new Map<string, Item>();
  for (const item of rows) {
    if (item.group === null) continue;
    const current = best.get(item.group);
    if (!current || item.rank < current.rank) best.set(item.group, item);
  }
  return rows.filter((item) => item.group === null || best.get(item.group) === item);
}

export class Snapshot {
  readonly byId = new Map<string, Item>();
  readonly sagaOf = new Map<string, FoundSaga<Item>>();
  private readonly views = new Map<string, Item[]>();
  private readonly decadeCache = new Map<MediaType, Decade[]>();
  private readonly similarCache = new Map<string, Item[]>();

  constructor(
    readonly categories: Category[],
    readonly items: Item[],
    /** Versões de cada obra, a melhor primeiro. */
    readonly groups: Map<string, Item[]>,
    readonly adultCategories: Set<string>,
    readonly sagas: FoundSaga<Item>[],
  ) {
    for (const item of items) this.byId.set(item.id, item);
    for (const saga of sagas) {
      for (const work of saga.items) if (work.group !== null) this.sagaOf.set(work.group, saga);
    }
  }

  /** Filtrado, ordenado e uma carta por obra — guardado por snapshot. */
  view(type: MediaType | null, category: string | null, sort: string, decade: number | null = null): Item[] {
    const key = `${type}|${category}|${sort}|${decade}`;
    let cached = this.views.get(key);
    if (!cached) {
      const withAdult = category !== null && this.adultCategories.has(category);
      const rows = this.items.filter(
        (item) =>
          (withAdult || !item.adult) &&
          (type === null || item.type === type) &&
          (category === null || item.categoryId === category || item.extraCategories.includes(category)) &&
          (decade === null || inDecade(item, decade)),
      );
      cached = sortRows(onePerWork(rows), sort);
      this.views.set(key, cached);
    }
    return cached;
  }

  decades(type: MediaType): Decade[] {
    let cached = this.decadeCache.get(type);
    if (!cached) {
      const counts = new Map<number, number>();
      for (const versions of this.groups.values()) {
        const work = versions[0]!;
        if (work.type === type && work.year) {
          const start = Math.floor(work.year / 10) * 10;
          counts.set(start, (counts.get(start) ?? 0) + 1);
        }
      }
      cached = [...counts.keys()].sort((a, b) => a - b).map((decade) => ({ decade, count: counts.get(decade)! }));
      this.decadeCache.set(type, cached);
    }
    return cached;
  }

  similar(work: Item): Item[] {
    const group = work.group!;
    const cached = this.similarCache.get(group);
    if (cached) return cached;
    const versions = this.groups.get(group)!;
    let categories = new Set(
      versions
        .filter((version) => version.categoryId && !NOT_A_GENRE.test(version.categoryName ?? ''))
        .map((version) => version.categoryId!),
    );
    if (categories.size === 0) {
      categories = new Set(versions.filter((v) => v.categoryId).map((v) => v.categoryId!));
    }
    const genres = new Set(work.genres.map((genre) => genre.toLowerCase()));
    const candidates = new Map<string, [number, number, number]>();
    for (const category of categories) {
      this.view(work.type, category, '-added').forEach((item, rank) => {
        if (item.group === null || item.group === group) return;
        const distance = item.year && work.year ? Math.floor(Math.abs(item.year - work.year) / 5) : 99;
        const shared = item.genres.filter((g) => genres.has(g.toLowerCase())).length;
        const score: [number, number, number] = [-shared, distance, rank];
        const current = candidates.get(item.group);
        if (!current || compareTuple(score, current) < 0) candidates.set(item.group, score);
      });
    }
    const ordered = [...candidates.keys()].sort((a, b) => compareTuple(candidates.get(a)!, candidates.get(b)!));
    const saga = this.sagaOf.get(group);
    const siblings = (saga?.items ?? [])
      .map((item) => item.group)
      .filter((g): g is string => g !== null && g !== group);
    const seen = new Set(siblings);
    const groups = [...siblings, ...ordered.filter((g) => !seen.has(g))];
    const similar = groups.slice(0, SIMILAR_KEPT).map((g) => this.groups.get(g)![0]!);
    this.similarCache.set(group, similar);
    return similar;
  }
}

function compareTuple(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return 0;
}

// Categorias que dizem como saiu, não do que se trata.
const NOT_A_GENRE = /lan[cç]amento|legendad|dublad|\b4k\b|\buhd\b|\bfhd\b|cinema|todos|recentes|novos/i;
const SIMILAR_KEPT = 60;
const ROW_SIZE = 18;
const ROW_MIN_ITEMS = 4;
const MAX_ROWS = 3;
const MAX_SEEDS = 12;

function sagaCandidates(groups: Map<string, Item[]>): Item[] {
  // Filmes, os de mais versões primeiro: na grafia dupla fica o mais completo.
  return [...groups.entries()]
    .filter(([group]) => group.startsWith('vod:'))
    .sort((a, b) => b[1].length - a[1].length)
    .map(([, versions]) => versions[0]!);
}

/** Versões de cada obra, a melhor primeiro (estável: empate fica na ordem da lista). */
function groupWorks(items: Item[]): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    if (item.group === null) continue;
    const list = groups.get(item.group);
    if (list) list.push(item);
    else groups.set(item.group, [item]);
  }
  for (const versions of groups.values()) if (versions.length > 1) versions.sort((a, b) => a.rank - b.rank);
  return groups;
}

/** O snapshot a partir das respostas do painel (puro). */
export function buildSnapshot(raw: RawCatalog): Snapshot {
  const names = new Map<string, string>();
  const categoryTypes = new Map<string, MediaType>();
  for (const type of ['live', 'vod', 'series'] as MediaType[]) {
    const rows = raw.categories[type];
    for (const row of Array.isArray(rows) ? (rows as Raw[]) : []) {
      const id = categoryId(type, row?.category_id);
      const name = text(row?.category_name);
      if (id && name) {
        names.set(id, name);
        categoryTypes.set(id, type);
      }
    }
  }

  const items: Item[] = [];
  for (const type of ['live', 'vod', 'series'] as MediaType[]) {
    const rows = raw.items[type];
    for (const row of Array.isArray(rows) ? rows : []) {
      const item = row && typeof row === 'object' ? buildItem(type, row as Raw, names) : null;
      if (item) items.push(item);
    }
  }

  // A TV ao vivo é listada grupo a grupo: canal sem grupo conhecido não aparecia.
  const orphanId = categoryId('live', ORPHAN_LIVE_CATEGORY)!;
  for (const item of items) {
    if (item.type !== 'live') continue;
    item.extraCategories = item.extraCategories.filter((c) => names.has(c));
    if (item.categoryId && names.has(item.categoryId)) continue;
    if (item.extraCategories.length) {
      item.categoryId = item.extraCategories.shift()!;
    } else {
      item.categoryId = orphanId;
      names.set(orphanId, ORPHAN_LIVE_NAME);
      categoryTypes.set(orphanId, 'live');
    }
    item.categoryName = names.get(item.categoryId)!;
  }

  const groups = groupWorks(items);
  const sagas = findSagas<Item>(
    sagaCandidates(groups).map((work): [Item, string, string, number | null] => [work, work.clean, work.norm, work.year]),
  );

  const adultCategories = new Set([...names].filter(([, name]) => isAdultCategory(name)).map(([id]) => id));
  // Contado por obra: o número da categoria bate com os cards.
  const counts = new Map<string, number>();
  const seenInCategory = new Set<string>();
  for (const item of items) {
    if (!item.categoryId) continue;
    if (item.adult && !adultCategories.has(item.categoryId)) continue;
    if (item.group !== null) {
      const seen = `${item.categoryId}\u0000${item.group}`;
      if (seenInCategory.has(seen)) continue;
      seenInCategory.add(seen);
    }
    counts.set(item.categoryId, (counts.get(item.categoryId) ?? 0) + 1);
    for (const extra of item.extraCategories) {
      if (names.has(extra)) counts.set(extra, (counts.get(extra) ?? 0) + 1);
    }
  }
  const categories: Category[] = [...names]
    .filter(([id]) => counts.get(id))
    .map(([id, name]) => ({
      id,
      name,
      slug: `${slugify(name)}-${id}`,
      itemCount: counts.get(id)!,
      type: categoryTypes.get(id)!,
    }));
  categories.sort((a, b) => b.itemCount - a.itemCount || compareText(a.name, b.name));
  return new Snapshot(categories, items, groups, adultCategories, sagas);
}

// ── O que as telas recebem (mesmo formato da API) ──────────────────────────

function slug(title: string, mediaId: string): string {
  return `${slugify(title)}-${mediaId}`;
}

export function summary(item: Item): MediaSummary {
  const isSeries = item.type === 'series';
  return {
    id: item.id,
    title: item.clean,
    slug: slug(item.clean, item.id),
    type: item.type,
    categoryId: item.categoryId,
    categoryName: item.categoryName,
    rating: item.rating,
    logoUrl: item.type === 'live' ? item.image : null,
    thumbnailUrl: item.type !== 'live' ? item.image : null,
    year: item.year,
    quality: item.quality,
    durationSec: null,
    isLive: item.type === 'live',
    seriesId: isSeries ? `s${item.streamId}` : null,
    season: null,
    episode: null,
  };
}

function addedAt(item: Item): string {
  if (item.added) {
    const date = new Date(item.added * 1000);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return new Date().toISOString();
}

type DetailExtras = Partial<Omit<MediaDetail, keyof MediaSummary>> & Partial<MediaSummary>;

export function detail(item: Item, extra: DetailExtras = {}): MediaDetail {
  const data: MediaDetail = {
    ...summary(item),
    description: item.description,
    genres: item.genres,
    actors: item.actors,
    addedAt: addedAt(item),
    streamCount: 1,
    guide: null,
    trailerId: item.trailer,
    backdropUrl: item.backdrop,
    rating: item.rating,
    director: item.director,
    versions: [],
  };
  for (const [key, value] of Object.entries(extra)) {
    if (value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) continue;
    (data as unknown as Record<string, unknown>)[key] = value;
  }
  return data;
}

/** Outras versões da mesma obra; vazio quando não há o que escolher. */
export function versions(snapshot: Snapshot, item: Item): MediaVersion[] {
  const all = item.group ? snapshot.groups.get(item.group) : undefined;
  if (!all || all.length < 2) return [];
  const byLabel = new Map<string, Item>();
  for (const version of all) {
    if (!byLabel.has(version.versionLabel) || version === item) byLabel.set(version.versionLabel, version);
  }
  if (byLabel.size < 2) return [];
  return [...byLabel].map(([label, version]) => ({
    id: version.id,
    slug: slug(version.clean, version.id),
    label,
    quality: version.quality,
    seriesId: version.type === 'series' ? `s${version.streamId}` : null,
  }));
}

export interface ParsedId {
  kind: 'l' | 'v' | 's' | 'e';
  id: string;
  episodeId: string | null;
}

export function parseId(mediaId: string): ParsedId | null {
  const match = ID.exec(mediaId);
  if (!match) return null;
  if (match[1]) return { kind: match[1] as ParsedId['kind'], id: match[2]!, episodeId: null };
  return { kind: 'e', id: match[3]!, episodeId: match[4]! };
}

// ── Episódios ──────────────────────────────────────────────────────────────

/** Episódios do `get_series_info`, em ordem de temporada/episódio (puro). */
export function buildEpisodes(seriesId: string, seriesTitle: string, raw: unknown): Episode[] {
  const groups = raw && typeof raw === 'object' ? (raw as Raw).episodes : null;
  let rows: unknown[] = [];
  if (Array.isArray(groups)) rows = groups.flatMap((group) => (Array.isArray(group) ? group : []));
  else if (groups && typeof groups === 'object') {
    rows = Object.values(groups as Raw).flatMap((group) => (Array.isArray(group) ? group : []));
  }
  const episodes: Episode[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const data = row as Raw;
    const episodeId = text(data.id);
    if (!episodeId || !/^\d+$/.test(episodeId)) continue;
    const info = data.info && typeof data.info === 'object' && !Array.isArray(data.info) ? (data.info as Raw) : {};
    const season = int(data.season);
    const number = int(data.episode_num);
    let token = '';
    if (season !== null) {
      token = ` S${String(season).padStart(2, '0')}${number !== null ? `E${String(number).padStart(2, '0')}` : ''}`;
    }
    episodes.push({
      id: `me${seriesId}e${episodeId}`,
      episodeId,
      season,
      episode: number,
      title: `${seriesTitle}${token}`,
      ext: text(data.container_extension) ?? 'mp4',
      image: text(info.movie_image),
      duration: int(info.duration_secs),
      description: text(info.plot),
      added: float(data.added),
    });
  }
  episodes.sort(
    (a, b) => (a.season ?? 0) - (b.season ?? 0) || (a.episode ?? 0) - (b.episode ?? 0) || Number(a.episodeId) - Number(b.episodeId),
  );
  return episodes;
}

export function episodeSummary(item: Item, episode: Episode): MediaSummary {
  return {
    id: episode.id,
    title: episode.title,
    slug: slug(episode.title, episode.id),
    type: 'series',
    categoryId: item.categoryId,
    categoryName: item.categoryName,
    logoUrl: null,
    thumbnailUrl: episode.image ?? item.image,
    year: item.year,
    quality: item.quality,
    durationSec: episode.duration,
    isLive: false,
    seriesId: `s${item.streamId}`,
    season: episode.season,
    episode: episode.episode,
  };
}

export function episodeDetail(item: Item, episode: Episode): MediaDetail {
  return {
    ...episodeSummary(item, episode),
    rating: null,
    description: episode.description ?? item.description,
    genres: item.genres,
    actors: item.actors,
    addedAt: addedAt(item),
    streamCount: 1,
    guide: null,
    versions: [],
  };
}

/** Extras do `get_vod_info` sobre o card do filme. */
export function vodDetail(snapshot: Snapshot, item: Item, info: Raw): MediaDetail {
  return detail(item, {
    versions: versions(snapshot, item),
    description: text(info.plot ?? info.description) ?? undefined,
    genres: split(info.genre),
    actors: split(info.cast ?? info.actors),
    durationSec: int(info.duration_secs) ?? undefined,
    thumbnailUrl: text(info.movie_image ?? info.cover_big) ?? undefined,
    year: item.year ?? extractYear(String(info.releasedate ?? '')) ?? undefined,
    trailerId: trailer(info.youtube_trailer) ?? undefined,
    backdropUrl: backdrop(info.backdrop_path) ?? undefined,
    rating: rating(info.rating) ?? item.rating ?? undefined,
    director: text(info.director) ?? undefined,
  });
}

// ── Busca, sugestões, recomendações ────────────────────────────────────────

function score(norm: string, q: string, tokens: string[]): number {
  if (!tokens.every((token) => norm.includes(token))) return 0;
  if (norm.startsWith(q)) return 3;
  return ` ${norm}`.includes(` ${q}`) ? 2 : 1;
}

/** Adulto só é buscado de dentro da categoria trancada. */
export function search(snapshot: Snapshot, q: string, type: MediaType | null, adult: boolean): Item[] {
  const normalized = normalizeText(q);
  const tokens = normalized.match(/[a-z0-9]+/g) ?? [];
  if (!tokens.length) return [];
  const scored: [number, string, Item][] = [];
  for (const item of snapshot.items) {
    if (item.adult !== adult) continue;
    if (type !== null && item.type !== type) continue;
    const value = score(item.norm, normalized, tokens);
    if (value) scored.push([-value, item.norm, item]);
  }
  scored.sort((a, b) => a[0] - b[0] || compareText(a[1], b[1]));
  // Uma carta por obra, na posição da versão que pontuou melhor.
  const results: Item[] = [];
  const seen = new Set<string>();
  for (const [, , item] of scored) {
    if (item.group === null) results.push(item);
    else if (!seen.has(item.group)) {
      seen.add(item.group);
      results.push(snapshot.groups.get(item.group)![0]!);
    }
  }
  return results;
}

export function suggest(snapshot: Snapshot, q: string, limit: number): Suggestion[] {
  const prefix = normalizeText(q);
  if (!/[a-z0-9]/.test(prefix)) return [];
  const titles = new Map<string, number>();
  const genres = new Map<string, number>();
  const actors = new Map<string, number>();
  const bump = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const item of snapshot.items) {
    if (item.adult) continue;
    if (item.norm.startsWith(prefix)) bump(titles, item.clean);
    for (const genre of item.genres) if (genre.toLowerCase().startsWith(prefix)) bump(genres, genre.toLowerCase());
    for (const actor of item.actors) if (actor.toLowerCase().startsWith(prefix)) bump(actors, actor.toLowerCase());
  }
  const merged: Suggestion[] = [
    ...[...titles].map(([value, count]): Suggestion => ({ value, type: 'title', count })),
    ...snapshot.categories
      .filter((c) => !snapshot.adultCategories.has(c.id) && normalizeText(c.name).startsWith(prefix))
      .map((c): Suggestion => ({ value: c.name, type: 'category', count: c.itemCount })),
    ...[...genres].map(([value, count]): Suggestion => ({ value, type: 'genre', count })),
    ...[...actors].map(([value, count]): Suggestion => ({ value, type: 'actor', count })),
  ];
  merged.sort((a, b) => b.count - a.count || compareText(a.value, b.value));
  return merged.slice(0, limit);
}

function seedWork(snapshot: Snapshot, seed: string): Item | null {
  const match = ID.exec(seed);
  if (!match) return null;
  const item = snapshot.byId.get(match[3] ? `ms${match[3]}` : seed);
  return item && item.group !== null ? item : null;
}

/** "Porque você assistiu": uma fileira por título recente, sem repetir nada. */
export function recommendations(snapshot: Snapshot, seeds: string[], type: MediaType): RecommendationRow[] {
  const works: Item[] = [];
  const seenSeeds = new Set<string>();
  for (const seed of seeds.slice(0, MAX_SEEDS)) {
    const work = seedWork(snapshot, seed);
    if (!work || work.type !== type || seenSeeds.has(work.group!)) continue;
    seenSeeds.add(work.group!);
    works.push(work);
  }
  const used = new Set(seenSeeds);
  const rows: RecommendationRow[] = [];
  for (const work of works) {
    if (rows.length === MAX_ROWS) break;
    const picked: Item[] = [];
    for (const item of snapshot.similar(work)) {
      if (used.has(item.group!)) continue;
      picked.push(item);
      if (picked.length === ROW_SIZE) break;
    }
    if (picked.length < ROW_MIN_ITEMS) continue;
    for (const item of picked) used.add(item.group!);
    rows.push({ seedId: work.id, seedTitle: work.clean, items: picked.map(summary) });
  }
  return rows;
}

// ── Guia curto do painel ───────────────────────────────────────────────────

function base64Text(value: unknown): string | null {
  const raw = text(value);
  if (raw === null) return null;
  try {
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(raw) || raw.length % 4 !== 0) return raw;
    const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim() || null;
  } catch {
    return raw;
  }
}

/** `get_short_epg` do painel → agora/a seguir (datas ISO). */
export function shortEpg(raw: unknown, now = Date.now()): NowNext {
  const rows = raw && typeof raw === 'object' ? (raw as Raw).epg_listings : null;
  const programmes: { title: string; description: string | null; start: number; end: number }[] = [];
  for (const row of Array.isArray(rows) ? (rows as Raw[]) : []) {
    const start = float(row?.start_timestamp);
    const end = float(row?.stop_timestamp);
    const title = base64Text(row?.title);
    if (start === null || end === null || !title) continue;
    programmes.push({ title, description: base64Text(row.description), start: start * 1000, end: end * 1000 });
  }
  const upcoming = programmes.filter((p) => p.end > now).sort((a, b) => a.start - b.start);
  const program = (p: (typeof upcoming)[number] | undefined, isNow: boolean) =>
    p
      ? {
          title: p.title,
          description: p.description,
          startsAt: new Date(p.start).toISOString(),
          endsAt: new Date(p.end).toISOString(),
          isNow,
        }
      : null;
  if (upcoming.length && upcoming[0]!.start <= now) {
    return { now: program(upcoming[0], true), next: program(upcoming[1], false) };
  }
  return { now: null, next: program(upcoming[0], false) };
}

// ── Catálogo pronto em arquivo ─────────────────────────────────────────────
//
// Montar lê cada título com várias expressões regulares, e no WebView da TV isso é lento.
// O app monta uma vez por download e guarda o resultado: as aberturas seguintes só leem.

/** Muda quando o formato muda: o salvo antigo é montado de novo. */
const BUILT_FORMAT = 1;
const FIELDS = [
  'id', 'type', 'streamId', 'title', 'norm', 'categoryId', 'categoryName', 'image', 'added', 'year',
  'quality', 'ext', 'epgId', 'description', 'genres', 'actors', 'trailer', 'backdrop', 'rating',
  'director', 'clean', 'group', 'rank', 'versionLabel', 'adult', 'extraCategories',
] as const satisfies readonly (keyof Item)[];

interface Built {
  v: number;
  categories: Category[];
  adult: string[];
  /** [id, nome, posições dos filmes em `items`] */
  sagas: [string, string, number[]][];
  /** Um array por item, na ordem de `FIELDS`. */
  items: unknown[][];
}

export function serializeSnapshot(snapshot: Snapshot): string {
  const position = new Map(snapshot.items.map((item, index) => [item, index]));
  const built: Built = {
    v: BUILT_FORMAT,
    categories: snapshot.categories,
    adult: [...snapshot.adultCategories],
    sagas: snapshot.sagas.map((saga) => [saga.id, saga.name, saga.items.map((item) => position.get(item)!)]),
    items: snapshot.items.map((item) => FIELDS.map((field) => item[field])),
  };
  return JSON.stringify(built);
}

/** O snapshot guardado, ou null se é de outro formato (aí monta de novo). */
export function restoreSnapshot(data: unknown): Snapshot | null {
  const built = data as Built | null;
  if (!built || built.v !== BUILT_FORMAT || !Array.isArray(built.items)) return null;
  const items = built.items.map((row) => {
    const item = {} as Record<string, unknown>;
    FIELDS.forEach((field, index) => {
      item[field] = row[index];
    });
    return item as unknown as Item;
  });
  const sagas = built.sagas.map(([id, name, members]) => ({ id, name, items: members.map((index) => items[index]!) }));
  return new Snapshot(built.categories, items, groupWorks(items), new Set(built.adult), sagas);
}
