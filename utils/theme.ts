import type { AppTheme, ThemeColors } from '~/types';

type Rgb = [number, number, number];

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
/** Texto branco em botão: mínimo de contraste para ler de longe na TV. */
const MIN_BUTTON_CONTRAST = 3;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function toRgb(hex: string): Rgb {
  return [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)) as Rgb;
}

function mix(color: Rgb, target: Rgb, amount: number): Rgb {
  return color.map((value, index) => Math.round(value + (target[index]! - value) * amount)) as Rgb;
}

function luminance(color: Rgb): number {
  const [red, green, blue] = color.map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Escurece até o texto branco ficar legível: um tema amarelo vira botão mostarda. */
function readableWithWhiteText(color: Rgb): Rgb {
  let current = color;
  for (let step = 0; step < 10 && 1.05 / (luminance(current) + 0.05) < MIN_BUTTON_CONTRAST; step += 1) {
    current = mix(current, BLACK, 0.1);
  }
  return current;
}

function setColor(variables: Record<string, string>, name: string, color: Rgb): void {
  const rgb = color.join(', ');
  variables[`--color-${name}`] = `rgb(${rgb})`;
  variables[`--color-${name}-rgb`] = rgb;
}

/** Variáveis CSS do tema: as três cores escolhidas geram os tons que o app usa. */
export function themeVariables(colors: ThemeColors): Record<string, string> {
  const primary = toRgb(colors.primary);
  const accent = toRgb(colors.accent);
  const background = toRgb(colors.background);
  // O anel de foco parte da cor original: ele fica sobre o fundo escuro, não sob texto.
  const light = mix(primary, WHITE, 0.25);

  const variables: Record<string, string> = {};
  setColor(variables, 'blue', readableWithWhiteText(primary));
  setColor(variables, 'blue-light', light);
  setColor(variables, 'blue-dark', readableWithWhiteText(mix(primary, BLACK, 0.2)));
  setColor(variables, 'accent', accent);
  setColor(variables, 'accent-light', mix(accent, WHITE, 0.25));
  setColor(variables, 'bg', background);
  setColor(variables, 'surface', mix(background, WHITE, 0.04));
  setColor(variables, 'surface-elevated', mix(background, WHITE, 0.09));
  variables['--focus-ring'] =
    `0 0 0 0.5rem rgba(${light.join(', ')}, 1), 0 0 1.9rem rgba(${primary.join(', ')}, 0.65)`;
  return variables;
}

let applied: string[] = [];

/** Cada troca grava cerca de 20 variáveis uma vez; nenhum componente re-renderiza. */
export function applyThemeColors(root: HTMLElement, colors: ThemeColors | null): void {
  applied.forEach((name) => root.style.removeProperty(name));
  applied = [];
  root.classList.toggle('app-themed', !!colors);
  if (!colors) return;
  for (const [name, value] of Object.entries(themeVariables(colors))) {
    root.style.setProperty(name, value);
    applied.push(name);
  }
}

/** O cache vem do aparelho: um valor corrompido não pode quebrar o app. */
export function isAppTheme(value: unknown): value is AppTheme {
  const theme = value as AppTheme | null;
  return (
    !!theme &&
    typeof theme.id === 'string' &&
    [theme.colors?.primary, theme.colors?.accent, theme.colors?.background].every(
      (color) => typeof color === 'string' && HEX_COLOR.test(color),
    )
  );
}
