/**
 * Curva de dificuldade comum aos jogos do arcade.
 *
 * O nível 1 é fácil de propósito (dá para aprender o jogo), e a dificuldade sobe
 * devagar nos primeiros níveis e mais rápido depois (curva ease-in), até chegar
 * ao valor "muito difícil" no nível `hardAt`. Dali em diante fica nele.
 *
 * `easy` e `hard` são o valor do parâmetro (velocidade, quantidade, intervalo…)
 * no começo e no topo; se o difícil for menor (um intervalo que encurta), funciona igual.
 */
export function ramp(level: number, easy: number, hard: number, hardAt = 10): number {
  const t = Math.min(1, Math.max(0, (level - 1) / Math.max(1, hardAt - 1)));
  return easy + (hard - easy) * t ** 1.35;
}

/** `ramp` arredondado, para contagens (pedras, inimigos, segmentos). */
export function rampInt(level: number, easy: number, hard: number, hardAt = 10): number {
  return Math.round(ramp(level, easy, hard, hardAt));
}
