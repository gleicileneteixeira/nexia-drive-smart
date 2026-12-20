export type ThemeName = "dark" | "light";

export interface ThemeConfig {
  name: ThemeName;
  label: string;
  description: string;
  icon: string;
  variables: Record<string, string>;
}

export const themes: Record<ThemeName, ThemeConfig> = {
  dark: {
    name: "dark",
    label: "Rosa escuro",
    description: "Tema rosa escuro",
    icon: "🌙",
    variables: {
      "--background": "oklch(0.15 0.04 290)",
      "--foreground": "oklch(0.98 0.005 250)",
      "--card": "oklch(0.20 0.03 290)",
      "--card-foreground": "oklch(0.98 0.005 250)",
      "--popover": "oklch(0.20 0.03 290)",
      "--popover-foreground": "oklch(0.98 0.005 250)",
      "--primary": "oklch(0.66 0.22 348)",
      "--primary-foreground": "oklch(0.99 0 0)",
      "--primary-glow": "oklch(0.75 0.20 350)",
      "--pink-accent": "oklch(0.70 0.20 350)",
      "--secondary": "oklch(0.25 0.02 260)",
      "--secondary-foreground": "oklch(0.98 0.005 250)",
      "--muted": "oklch(0.22 0.02 260)",
      "--muted-foreground": "oklch(0.65 0.02 255)",
      "--accent": "oklch(0.30 0.05 290)",
      "--accent-foreground": "oklch(0.98 0.005 250)",
      "--success": "oklch(0.72 0.18 150)",
      "--success-foreground": "oklch(0.15 0.03 150)",
      "--warning": "oklch(0.82 0.16 85)",
      "--warning-foreground": "oklch(0.2 0.04 80)",
      "--destructive": "oklch(0.65 0.22 25)",
      "--destructive-foreground": "oklch(0.98 0.005 250)",
      "--border": "oklch(0.28 0.02 260 / 0.6)",
      "--input": "oklch(0.25 0.02 260 / 0.8)",
      "--ring": "oklch(0.66 0.22 348)",
      "--chart-1": "oklch(0.66 0.22 348)",
      "--chart-2": "oklch(0.72 0.18 150)",
      "--chart-3": "oklch(0.82 0.16 85)",
      "--chart-4": "oklch(0.65 0.22 25)",
      "--chart-5": "oklch(0.7 0.2 300)",
    },
  },
  light: {
    name: "light",
    label: "Rosa claro",
    description: "Tema rosa claro",
    icon: "☀️",
    variables: {
      "--background": "oklch(0.98 0.004 250)",
      "--foreground": "oklch(0.20 0.02 260)",
      "--card": "oklch(1 0 0)",
      "--card-foreground": "oklch(0.20 0.02 260)",
      "--popover": "oklch(1 0 0)",
      "--popover-foreground": "oklch(0.20 0.02 260)",
      "--primary": "oklch(0.55 0.22 350)",
      "--primary-foreground": "oklch(0.99 0 0)",
      "--primary-glow": "oklch(0.68 0.20 350)",
      "--pink-accent": "oklch(0.62 0.20 350)",
      "--secondary": "oklch(0.94 0.01 250)",
      "--secondary-foreground": "oklch(0.25 0.02 260)",
      "--muted": "oklch(0.95 0.008 250)",
      "--muted-foreground": "oklch(0.43 0.02 255)",
      "--accent": "oklch(0.92 0.025 250)",
      "--accent-foreground": "oklch(0.22 0.02 260)",
      "--success": "oklch(0.49 0.15 150)",
      "--success-foreground": "oklch(0.99 0 0)",
      "--warning": "oklch(0.72 0.14 75)",
      "--warning-foreground": "oklch(0.2 0.04 80)",
      "--destructive": "oklch(0.55 0.20 25)",
      "--destructive-foreground": "oklch(0.99 0 0)",
      "--border": "oklch(0.84 0.012 255)",
      "--input": "oklch(0.88 0.01 255)",
      "--ring": "oklch(0.55 0.22 350)",
      "--chart-1": "oklch(0.55 0.22 350)",
      "--chart-2": "oklch(0.49 0.15 150)",
      "--chart-3": "oklch(0.72 0.14 75)",
      "--chart-4": "oklch(0.55 0.20 25)",
      "--chart-5": "oklch(0.7 0.2 300)",
    },
  },
};

export const STORAGE_THEME_KEY = "@nexia_theme_v1";
export const DEFAULT_THEME: ThemeName = "dark";

export type CorPlataforma = "rosa" | "azul";
export const STORAGE_COR_KEY = "@nexia_cor_v1";
/** Cor da plataforma (configurações): rosa é a identidade padrão;
 *  azul troca a cor principal de tudo — plataforma, barra de baixo e
 *  carrinho de dicas (filtro de matiz na imagem). Claro/escuro continua. */
export const CORES_PLATAFORMA: Record<CorPlataforma, { label: string; variaveis: Record<string, string> }> = {
  rosa: { label: "Rosa", variaveis: {} },
  azul: {
    label: "Azul",
    variaveis: {
      "--primary": "oklch(0.58 0.19 250)",
      "--primary-glow": "oklch(0.70 0.17 245)",
      "--pink-accent": "oklch(0.62 0.18 248)",
      "--ring": "oklch(0.58 0.19 250)",
      "--chart-1": "oklch(0.58 0.19 250)",
      "--accent": "oklch(0.92 0.04 250)",
    },
  },
};
