import type { Wallpaper } from './wallpaper';

export interface ThemeColors {
  /** #rrggbb: botões e anel de foco. */
  primary: string;
  accent: string;
  /** Sempre escura: o texto do app é branco (a API recusa cor clara). */
  background: string;
}

/** Tema como o app recebe. */
export interface AppTheme {
  id: string;
  name: string;
  colors: ThemeColors;
  /** Ausente quando o tema não tem fundo, ou o fundo foi ocultado ou excluído. */
  wallpaper: Wallpaper | null;
}

export interface AdminTheme extends AppTheme {
  wallpaperId: string | null;
  createdAt: string;
}

export interface AdminThemeList {
  items: AdminTheme[];
  /** Tema que quem está logado ligou para os próprios clientes. */
  activeThemeId: string | null;
}

export interface SaveThemePayload {
  name: string;
  colors: ThemeColors;
  wallpaperId: string | null;
}
