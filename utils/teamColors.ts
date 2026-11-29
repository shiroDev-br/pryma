import { normalizeText } from '~/utils/sanitize';
import type { ThemeColors } from '~/types';

/**
 * Cores de cada fundo de time (arquivo em `assets/backgrounds`). O fundo é sempre
 * escuro, porque o texto do app é branco; times em preto e branco usam branco como
 * principal, e `themeVariables` escurece o botão para o texto continuar legível.
 */
const TEAM_COLORS: Record<string, ThemeColors> = {
  atleticom: { primary: '#f2f2f2', accent: '#a8a8a8', background: '#0a0a0a' },
  bahia: { primary: '#1e7fd9', accent: '#e4002b', background: '#03101f' },
  barcelona: { primary: '#e0245e', accent: '#3f7fe0', background: '#0d0614' },
  corinthians: { primary: '#f2f2f2', accent: '#9a9a9a', background: '#0b0b0b' },
  coritiba: { primary: '#1fa34a', accent: '#f2f2f2', background: '#03140b' },
  cruzeiro: { primary: '#2f6fe0', accent: '#f5f5f5', background: '#030c24' },
  flamengo: { primary: '#e5121e', accent: '#f2f2f2', background: '#120305' },
  gremio: { primary: '#0d9ad9', accent: '#d9d9d9', background: '#02101a' },
  inter: { primary: '#e0121b', accent: '#f5f5f5', background: '#150304' },
  palmeiras: { primary: '#12a150', accent: '#f5f5f5', background: '#02140a' },
  realmadrid: { primary: '#f5d67b', accent: '#9db7ff', background: '#0a0a14' },
  santos: { primary: '#f0f0f0', accent: '#b8b8b8', background: '#0a0a0a' },
  saopaulo: { primary: '#e8202c', accent: '#f5f5f5', background: '#100506' },
  vasco: { primary: '#f0f0f0', accent: '#d81f26', background: '#0a0a0a' },
};

/** Nomes em títulos de wallpaper animado. Sem "inter" e "santos" soltos: são ambíguos. */
const TITLE_MATCHES: [RegExp, string][] = [
  [/\b(atletico mineiro|atletico mg|galo)\b/, 'atleticom'],
  [/\bbahia\b/, 'bahia'],
  [/\b(coritiba|coxa)\b/, 'coritiba'],
  [/\b(barcelona|barca)\b/, 'barcelona'],
  [/\bcorinthians\b/, 'corinthians'],
  [/\bcruzeiro\b/, 'cruzeiro'],
  [/\bflamengo\b/, 'flamengo'],
  [/\bgremio\b/, 'gremio'],
  [/\binternacional\b/, 'inter'],
  [/\bpalmeiras\b/, 'palmeiras'],
  [/\breal madrid\b/, 'realmadrid'],
  [/\bsantos fc\b/, 'santos'],
  [/\bsao paulo\b/, 'saopaulo'],
  [/\bvasco\b/, 'vasco'],
];

/** Cores do fundo escolhido; null quando ele não é de um time. */
export function teamColorsFor(backgroundId: string, title?: string | null): ThemeColors | null {
  const direct = TEAM_COLORS[backgroundId];
  if (direct) return direct;
  if (!title) return null;
  const text = normalizeText(title);
  const match = TITLE_MATCHES.find(([pattern]) => pattern.test(text));
  return match ? (TEAM_COLORS[match[1]] ?? null) : null;
}
