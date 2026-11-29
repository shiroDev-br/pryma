/** Regras do jogo da memória, sem tela. */

export interface MemoryCard {
  id: number;
  symbol: string;
  matched: boolean;
}

/** Símbolos antigos do Unicode: aparecem até na fonte de TV com Android 6. */
export const MEMORY_SYMBOLS = ['🎬', '📺', '🎮', '⚽', '🎵', '🚀', '👾', '⭐'];

export function createDeck(symbols: string[] = MEMORY_SYMBOLS, random = Math.random): MemoryCard[] {
  const deck = symbols.flatMap((symbol) => [symbol, symbol]);
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [deck[index], deck[other]] = [deck[other]!, deck[index]!];
  }
  return deck.map((symbol, id) => ({ id, symbol, matched: false }));
}
