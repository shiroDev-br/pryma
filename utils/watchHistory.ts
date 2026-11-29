import { STORAGE_KEYS } from '~/constants';
import type { MediaType } from '~/types';

/**
 * O que a pessoa assistiu, para as recomendações. Fica separado do progresso de
 * "continuar assistindo", que apaga o título ao chegar no fim: um filme terminado é
 * justamente o melhor motivo para recomendar outro.
 */
const MAX_ENTRIES = 30;

interface HistoryEntry {
  id: string;
  type: MediaType;
}

function read(): HistoryEntry[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEYS.watchHistory) ?? '[]');
    return Array.isArray(value) ? (value as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

/** Grava só quando muda o título mais recente: é chamada várias vezes por minuto. */
export function rememberWatched(id: string, type: MediaType | undefined): void {
  if (import.meta.server || !type || type === 'live') return;
  const entries = read();
  if (entries[0]?.id === id) return;
  const next = [{ id, type }, ...entries.filter((entry) => entry.id !== id)].slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(STORAGE_KEYS.watchHistory, JSON.stringify(next));
  } catch {
    // Sem armazenamento, só ficam de fora as recomendações.
  }
}

export function watchedIds(type: 'vod' | 'series'): string[] {
  if (import.meta.server) return [];
  return read()
    .filter((entry) => entry.type === type)
    .map((entry) => entry.id);
}
