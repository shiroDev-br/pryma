/**
 * Fonte 3×5 dos jogos do Atari, desenhada em blocos no próprio canvas: nada para
 * baixar e nítida em qualquer escala (o canvas é pequeno e o CSS amplia sem suavizar).
 *
 * Cada letra são 5 linhas de 3 bits (7 = ###, 5 = #.#, 2 = .#.).
 */
const GLYPHS: Record<string, string> = {
  '0': '75557', '1': '26227', '2': '71747', '3': '71717', '4': '55711',
  '5': '74717', '6': '74757', '7': '71222', '8': '75757', '9': '75717',
  A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644',
  G: '34553', H: '55755', I: '72227', J: '11152', K: '55655', L: '44447',
  M: '57755', N: '65555', O: '25552', P: '65644', Q: '25563', R: '65655',
  S: '34216', T: '72222', U: '55557', V: '55552', W: '55775', X: '55255',
  Y: '55222', Z: '71247',
  ' ': '00000', '.': '00002', ',': '00024', '!': '22202', '?': '61202',
  '-': '00700', ':': '02020', '/': '11244', '+': '02720', "'": '22000',
  '(': '24442', ')': '21112', '=': '07070', '<': '12421', '>': '42124',
  '*': '05250', '#': '57575', '$': '36736',
};

/** Largura de uma letra com o espaço depois, em blocos. */
const ADVANCE = 4;

function normalize(text: string): string {
  // "AÇÃO" vira "ACAO": a fonte só tem o básico.
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
}

export function textWidth(text: string, size = 1): number {
  const length = normalize(text).length;
  return length ? (length * ADVANCE - 1) * size : 0;
}

export type TextAlign = 'left' | 'center' | 'right';

/** `size` = lado do bloco em pixels do canvas. `y` é o topo da linha. */
export function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  size = 1,
  align: TextAlign = 'left',
): void {
  const clean = normalize(text);
  const width = textWidth(clean, size);
  let left = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
  left = Math.round(left);
  const top = Math.round(y);
  ctx.fillStyle = color;
  for (const letter of clean) {
    const glyph = GLYPHS[letter] ?? GLYPHS['?']!;
    for (let row = 0; row < 5; row += 1) {
      const bits = Number(glyph[row]);
      if (!bits) continue;
      for (let col = 0; col < 3; col += 1) {
        if (bits & (4 >> col)) ctx.fillRect(left + col * size, top + row * size, size, size);
      }
    }
    left += ADVANCE * size;
  }
}

/** Texto com sombra de 1 bloco: legível sobre qualquer fundo do jogo. */
export function drawTextShadow(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  size = 1,
  align: TextAlign = 'left',
): void {
  drawText(ctx, text, x + size, y + size, '#000', size, align);
  drawText(ctx, text, x, y, color, size, align);
}
