const PREFIX = 'pryma.games.best.';

/** Recorde neste aparelho. localStorage pode faltar (WebView, modo privado): vira 0. */
export function loadBestScore(game: string): number {
  try {
    return Number(window.localStorage.getItem(PREFIX + game)) || 0;
  } catch {
    return 0;
  }
}

export function saveBestScore(game: string, score: number): void {
  try {
    window.localStorage.setItem(PREFIX + game, String(score));
  } catch {
    // Sem armazenamento, o recorde vale só até fechar a tela.
  }
}
