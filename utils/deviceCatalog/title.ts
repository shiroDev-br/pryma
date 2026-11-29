/**
 * Leitura dos nomes do painel — cópia de `title_parse.py`, `m3u_parse.py` e
 * `text.py` da API. O catálogo baixado no aparelho precisa agrupar as versões do
 * mesmo jeito que a API agrupa, senão o mesmo cliente vê telas diferentes no
 * navegador e no APK. Mudou lá, muda aqui.
 */
import { normalizeText } from '~/utils/sanitize';
import type { MediaQuality } from '~/types';

export { normalizeText };

export const LANGUAGE_DUB = 'dub';
export const LANGUAGE_SUB = 'leg';

const SUBTITLED = /[[(]\s*(?:l|leg|legendado)\s*[\])]/gi;
const DUBBED = /[[(]\s*(?:dub|dublado)\s*[\])]/gi;
const MIN_NAME_BEFORE_LANGUAGE = 4;
const TRAILING_LANGUAGE = /\s+(legendado|dublado)\s*$/i;
const UNOFFICIAL_DUB = /\[\s*dublagem n[aã]o oficial\s*\]/gi;
const THEATER = /\[\s*cinema\s*\]/gi;
const HDR = /[[{]\s*(hdr|dv|hybrid)\s*[\]}]/i;
const HDR_ALL = /[[{]\s*(hdr|dv|hybrid)\s*[\]}]/gi;
const TRAILING_RESOLUTION = /\s+(4k|uhd|fhd|hd|sd)\s*$/i;
const TRAILING_YEAR = /\s*(?:-\s*|\(\s*)((?:19|20)\d\d)\s*\)?\s*$/;
const LEADING_INDEX = /^\d{1,2}\s*-\s+(?=\D)/;
const NOT_ALPHANUMERIC = /[^a-z0-9]+/g;
const ADULT_TITLE = /^\s*(?:\[xxx\]|adulto\s*:)|\[adulto\]|\bonlyfans\b/i;
const ADULT_CATEGORY = /xxx|adult(?!\s*swim)/i;
const SPACES = /\s{2,}/g;
const DANGLING_SEPARATOR = /[\s\-:|]+$/;

const YEAR = /\b(19|20)\d{2}\b/;
const QUALITY_4K = /\b(4K|2160p|UHD)\b/i;
const QUALITY_1080 = /\b(FHD|1080[pi])\b/i;
const QUALITY_720 = /\b(HD|720[pi])\b/i;
const QUALITY_480 = /\b(SD|480[pi])\b/i;

export interface ParsedTitle {
  /** Nome para mostrar, sem as marcas nem o ano. */
  clean: string;
  /** Mesma obra = mesma chave (nome + ano). */
  key: string;
  year: number | null;
  language: typeof LANGUAGE_DUB | typeof LANGUAGE_SUB;
  resolution: string | null;
  hdr: string | null;
  unofficialDub: boolean;
  /** Gravação de cinema. */
  theater: boolean;
}

export function slugify(value: string, maxLength = 80): string {
  const slug = normalizeText(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/^-+|-+$/g, '');
  return slug || 'item';
}

export function extractYear(name: string): number | null {
  const match = YEAR.exec(name);
  return match ? Number(match[0]) : null;
}

export function extractQuality(name: string): MediaQuality | null {
  if (QUALITY_4K.test(name)) return '4K';
  if (QUALITY_1080.test(name)) return '1080p';
  if (QUALITY_720.test(name)) return '720p';
  if (QUALITY_480.test(name)) return '480p';
  return null;
}

export function isAdultCategory(categoryName: string | null | undefined): boolean {
  return !!categoryName && ADULT_CATEGORY.test(categoryName);
}

export function isAdult(title: string, categoryName: string | null | undefined): boolean {
  return isAdultCategory(categoryName) || ADULT_TITLE.test(title);
}

/** `re.subn` do Python: troca e diz se trocou alguma coisa. */
function strip(text: string, pattern: RegExp): [string, boolean] {
  let found = false;
  const result = text.replace(pattern, () => {
    found = true;
    return ' ';
  });
  return [result, found];
}

export function parseTitle(title: string): ParsedTitle {
  let text = title.trim();

  let language: ParsedTitle['language'] = LANGUAGE_DUB;
  let subtitled: boolean;
  [text, subtitled] = strip(text, SUBTITLED);
  if (subtitled) language = LANGUAGE_SUB;
  [text] = strip(text, DUBBED);
  let unofficial: boolean;
  let theater: boolean;
  [text, unofficial] = strip(text, UNOFFICIAL_DUB);
  [text, theater] = strip(text, THEATER);

  let hdr: string | null = null;
  const hdrMatch = HDR.exec(text);
  if (hdrMatch) {
    hdr = hdrMatch[1]!.toUpperCase();
    text = text.replace(HDR_ALL, ' ');
  }

  // O painel mistura a ordem ("Nome 4K - 2004", "Nome - 2017 4K"): tira do fim até parar.
  let year: number | null = null;
  let resolution: string | null = null;
  text = text.trim();
  for (;;) {
    text = text.replace(DANGLING_SEPARATOR, '');
    const yearMatch = TRAILING_YEAR.exec(text);
    if (yearMatch && yearMatch.index > 0) {
      year = year ?? Number(yearMatch[1]);
      text = text.slice(0, yearMatch.index);
      continue;
    }
    const languageMatch = TRAILING_LANGUAGE.exec(text);
    // Precisa sobrar um nome: "O Dublado" é o título.
    if (languageMatch && languageMatch.index >= MIN_NAME_BEFORE_LANGUAGE) {
      if (languageMatch[1]!.toLowerCase() === 'legendado') language = LANGUAGE_SUB;
      text = text.slice(0, languageMatch.index);
      continue;
    }
    const resolutionMatch = TRAILING_RESOLUTION.exec(text);
    if (resolutionMatch) {
      resolution = resolution ?? resolutionMatch[1]!.toUpperCase();
      text = text.slice(0, resolutionMatch.index);
      continue;
    }
    break;
  }

  text = text.replace(LEADING_INDEX, '');
  let clean = text.replace(SPACES, ' ').trim();
  if (!clean) clean = title.trim();

  const nameKey = normalizeText(clean).replace(/&/g, ' e ').replace(NOT_ALPHANUMERIC, ' ').trim();
  return {
    clean,
    key: `${nameKey}|${year ?? ''}`,
    year,
    language,
    resolution,
    hdr,
    unofficialDub: unofficial,
    theater,
  };
}
