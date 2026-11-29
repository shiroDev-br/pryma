import type { MediaQuality } from '~/types';

/** Grupo "Favoritos" da TV ao vivo — não é categoria da API, vem do localStorage. */
export const FAVORITES_SLUG = '__favoritos__';
/** Grupo "Jogos do dia" — canais que transmitem os jogos de hoje (jogos × programação). */
export const GAMES_SLUG = '__jogos__';

/** Posição na lista -> "001", "012", "891". */
export function channelNumber(position: number): string {
  return String(position).padStart(3, '0');
}

const QUALITY_BADGES: Record<MediaQuality, string> = {
  '4K': '4K',
  '1080p': 'FHD',
  '720p': 'HD',
  '480p': 'SD',
};

/** Selo de qualidade do canal (HD, FHD, 4K…). Sem dado: null. */
export function qualityBadge(quality: MediaQuality | null | undefined): string | null {
  return quality ? QUALITY_BADGES[quality] : null;
}

/** "Globo News HD" -> "GN" — fallback quando o canal não tem logo. */
export function channelInitials(title: string): string {
  return (
    title
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase() ?? '')
      .join('') || 'TV'
  );
}

/**
 * "CANAIS | GLOBO" -> "GLOBO", "Canal SporTV" -> "SporTV", "REDE HBO" -> "HBO",
 * "Esportes Canais" -> "Esportes".
 * Os nomes vêm do provedor; um grupo chamado só "Canais" fica como está.
 */
export function channelGroupName(name: string): string {
  const cleaned = name
    .replace(/^\s*(?:canais|canal|rede)(?=$|[\s|:\-–—_./\\])[\s|:\-–—_./\\]*/i, '')
    .replace(/[\s|:\-–—_./\\]+canais\s*$/i, '')
    .trim();
  return cleaned || name.trim();
}

function normalizeGroupName(name: string): string {
  return name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/**
 * Ordem dos grupos da TV ao vivo (coluna da esquerda e a sequência de "Todos"), depois
 * de Favoritos, Jogos do dia e das pastas de eventos do provedor:
 *
 * abertos e jornais → esportes → filmes e séries → religiosos → variedades e o resto →
 * 24h → internacionais → adulto.
 *
 * Por palavra no nome (os nomes vêm do provedor e mudam de painel para painel). Dentro
 * de cada faixa vale a ordem da lista (Globo antes de Record, Record antes de SBT…), e
 * grupos na mesma posição vão em ordem alfabética. Grupo que não casa com nada vai para
 * "variedades e o resto" — não para o fim: Record e Notícias caíam lá embaixo assim.
 */
const OTHERS = 'others' as const;
const GROUP_ORDER: (RegExp | typeof OTHERS)[] = [
  // Abertos e jornais
  /abert/,
  /principa/,
  /globo(?!play)/,
  /record/,
  /\bsbt/,
  /\bband\b/,
  /rede ?tv/,
  /cultura/,
  /noticia|jornal|\bnews\b/,
  // Esportes
  /esporte/,
  /premiere/,
  /spor ?tv/,
  /\bespn\b/,
  /caze/,
  /tnt sports|dazn|nosso futebol|sportynet|futebol/,
  /estadua|paulist|carioca|brasileir/,
  /\bf1\b|formula/,
  /\bnba\b|\bnfl\b|\bmlb\b|\bnhl\b|\bufc\b|luta|combate/,
  // Filmes e séries
  /filmes?\b.*series|series.*filmes?|\bfilmes?\b|\bseries\b/,
  /\bhbo\b/,
  /telecine/,
  /cine ?sky|megapix|universal|warner|\btnt\b|space|\baxn\b|\bstar\b|\bfx\b/,
  /\bmax\b|disney|paramount|prime|amazon|netflix|apple|globoplay/,
  // Religiosos
  /relig|gospel|catol|evangel/,
  // Variedades e todo o resto
  /variedad/,
  OTHERS,
  // 24h (antes de "filmes": "24H | Filmes" é 24h) — ver `MATCH_FIRST`
  /24 ?h|24 horas/,
  // Internacionais
  /internac|latino|\busa\b|portugal|espanh|mexic|argentin|world|\buk\b/,
];

const OTHERS_RANK = GROUP_ORDER.indexOf(OTHERS);
/** Vencem a ordem da lista ao casar o nome: "24H | Filmes" é 24h, não filme. */
const MATCH_FIRST = [GROUP_ORDER.length - 2, GROUP_ORDER.length - 1];

/** Pasta de jogos/eventos de hoje do próprio provedor ("⚽ Jogos Do Dia", "Eventos do Dia"). */
const DAY_EVENTS_GROUP = /\b(?:jogos?|eventos?|futebol)\s+d[oe]\s+(?:dia|hoje)\b|\bjogos de hoje\b/;

export function isDayEventsGroup(name: string): boolean {
  return DAY_EVENTS_GROUP.test(normalizeGroupName(name));
}

function matches(rank: number, normalized: string): boolean {
  const pattern = GROUP_ORDER[rank];
  return pattern instanceof RegExp && pattern.test(normalized);
}

function groupRank(name: string, adult: boolean): number {
  if (adult) return GROUP_ORDER.length + 1;
  if (isDayEventsGroup(name)) return -1;
  const normalized = normalizeGroupName(name);
  const first = MATCH_FIRST.find((rank) => matches(rank, normalized));
  if (first !== undefined) return first;
  const index = GROUP_ORDER.findIndex((_, rank) => matches(rank, normalized));
  return index === -1 ? OTHERS_RANK : index;
}

/** Compara dois grupos já com o nome de exibição (`channelGroupName`). */
export function compareLiveGroups(
  a: { name: string; adult: boolean },
  b: { name: string; adult: boolean },
): number {
  return groupRank(a.name, a.adult) - groupRank(b.name, b.adult) || a.name.localeCompare(b.name, 'pt-BR');
}

/** Epoch ms -> "20:22" (fuso do aparelho). */
export function formatHourMinute(timestamp: number): string {
  return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(
    new Date(timestamp),
  );
}

/** ISO 8601 string -> "20:22" (fuso do aparelho). */
export function formatTime(isoString: string): string {
  return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(
    new Date(isoString),
  );
}

/* ── Variantes de qualidade (FHD/HD/SD…) do mesmo canal ───────────────────── */

const VARIANT_QUALITY_TOKENS = ['4k', 'fhd', 'hd', 'sd'] as const;
const VARIANT_CODEC_TOKENS = ['h265', 'h.265', 'hevc', 'h264'] as const;
const VARIANT_SUFFIX_TOKENS: readonly string[] = [...VARIANT_QUALITY_TOKENS, ...VARIANT_CODEC_TOKENS];
/** Grafia no nome → sufixo. Mais longas antes ("fhdr" antes de "hd"). */
const SUFFIX_SPELLINGS: readonly (readonly [string, string])[] = [
  ['fullhd', 'FHD'],
  ['fhdr', 'FHD'],
  ...VARIANT_SUFFIX_TOKENS.map((token) => [token, token.toUpperCase()] as const),
];
/** Marcas de versão que os painéis colam no sufixo ("FHD¹", "HD²", "FHD⁺", "HD+"). */
const VERSION_MARKS = '¹²³⁴⁵⁶⁷⁸⁹⁰⁺+';
const ALT_SUFFIX = /\s*\(\s*alt\s*\)\s*$/i;

/**
 * "SPORTV 2 FHD" -> { base: "SPORTV 2", tokens: ["FHD"] }.
 * Remove sufixos de qualidade/codec repetidamente ("X HD H265" -> base "X").
 */
export function splitQualitySuffix(title: string): { base: string; tokens: string[] } {
  let base = title.trim();
  const tokens: string[] = [];

  let changed = true;
  while (changed) {
    changed = false;
    // "(ALT)" é outra fonte do mesmo canal.
    const alt = base.replace(ALT_SUFFIX, '');
    if (alt !== base) {
      base = alt;
      changed = true;
      continue;
    }
    const lower = base.toLowerCase();
    for (const [spelling, token] of SUFFIX_SPELLINGS) {
      // Marca do painel colada no sufixo: "FHD¹", "HD²", "FHD⁺", "HD+".
      const match = lower.match(new RegExp(` ${spelling.replace('.', '\\.')}[${VERSION_MARKS}]*$`));
      if (match) {
        base = base.slice(0, base.length - match[0].length).trimEnd();
        tokens.push(token);
        changed = true;
        break;
      }
    }
  }

  return { base, tokens };
}

/** Rótulo da variante: resolução > codec > selo do campo `quality` > SD. */
export function variantLabel(title: string, quality: MediaQuality | null | undefined): string {
  const { tokens } = splitQualitySuffix(title);
  const qualityTokens = new Set(VARIANT_QUALITY_TOKENS.map((token) => token.toUpperCase()));

  const resolution = tokens.find((token) => qualityTokens.has(token));
  if (resolution) return resolution;
  if (tokens[0]) return tokens[0];
  return qualityBadge(quality) ?? 'SD';
}

/** Resolução na listagem — quanto maior, antes aparece (sem sufixo = qualidade desconhecida, por último). */
const LIST_RESOLUTION_RANK: Record<string, number> = { SD: 1, HD: 2, FHD: 3, '4K': 4 };
/** Na mesma resolução, H264 antes: "X HD" < "X HD H265" (TV antiga nem sempre toca H265). */
const LIST_CODEC_RANK: Record<string, number> = { H264: 1, H265: 2, 'H.265': 2, HEVC: 2 };

/** Uma instância só (criar Collator por comparação pesa no sort de 1.500 canais). */
const channelCollator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

/**
 * Ordem dos canais na TV ao vivo: nome-base em ordem natural (SPORTV < SPORTV 2
 * < SPORTV 10) e, no mesmo nome, da melhor qualidade para a pior:
 * SPORTV FHD · SPORTV HD · SPORTV SD · SPORTV · SPORTV 2 FHD · SPORTV 2 HD…
 */
export function compareChannelTitles(a: string, b: string): number {
  const left = splitQualitySuffix(a);
  const right = splitQualitySuffix(b);
  const byBase = channelCollator.compare(left.base, right.base);
  if (byBase !== 0) return byBase;

  const rank = (tokens: string[]): number => {
    let resolution = 0;
    let codec = 0;
    for (const token of tokens) {
      resolution = Math.max(resolution, LIST_RESOLUTION_RANK[token] ?? 0);
      codec = Math.max(codec, LIST_CODEC_RANK[token] ?? 0);
    }
    return resolution * 10 - codec;
  };
  return rank(right.tokens) - rank(left.tokens) || channelCollator.compare(a, b);
}

/** Ordem de exibição das variantes: 4K > FHD > HD > SD > codec/desconhecido. */
export function qualityLabelRank(label: string): number {
  const ranks: Record<string, number> = { '4K': 0, FHD: 1, HD: 2, SD: 3 };
  return ranks[label] ?? 4;
}
