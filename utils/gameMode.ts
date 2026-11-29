/** Regras do Modo Jogo, sem tela nem relógio. */

export const REMINDER_BEFORE_MS = 10 * 60 * 1000;
const FOLLOW_BEFORE_MS = 5 * 60 * 1000;
/** Prorrogação e pênaltis incluídos. */
const FOLLOW_AFTER_MS = 170 * 60 * 1000;

export type GamePhase = 'waiting' | 'reminder' | 'following' | 'over';

export function gamePhase(kickoffMs: number, nowMs: number): GamePhase {
  if (nowMs >= kickoffMs + FOLLOW_AFTER_MS) return 'over';
  if (nowMs >= kickoffMs - FOLLOW_BEFORE_MS) return 'following';
  if (nowMs >= kickoffMs - REMINDER_BEFORE_MS) return 'reminder';
  return 'waiting';
}

export interface ScoreLine {
  home: number;
  away: number;
}

/** Lado que marcou. Placar que diminuiu (gol anulado) não é gol; a 1ª leitura também não. */
export function detectGoal(previous: ScoreLine | null, next: ScoreLine): 'home' | 'away' | null {
  if (!previous) return null;
  if (next.home > previous.home) return 'home';
  if (next.away > previous.away) return 'away';
  return null;
}
