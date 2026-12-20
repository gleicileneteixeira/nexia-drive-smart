import { useState, useEffect, useCallback } from "react";
import { themes, type ThemeName, STORAGE_THEME_KEY, DEFAULT_THEME, CORES_PLATAFORMA, STORAGE_COR_KEY, type CorPlataforma } from "@/lib/themes";

function getStoredTheme(): ThemeName {
  if (typeof window === "undefined") return DEFAULT_THEME;
  try {
    const stored = localStorage.getItem(STORAGE_THEME_KEY);
    if (stored === "light") return "light";
    if (stored === "dark" || stored === "rosa" || stored === "azul") return "dark";
  } catch {}
  return DEFAULT_THEME;
}

export function getStoredCor(): CorPlataforma {
  try { return localStorage.getItem(STORAGE_COR_KEY) === "azul" ? "azul" : "rosa"; } catch { return "rosa"; }
}
export function applyCor(cor: CorPlataforma) {
  const root = document.documentElement;
  root.dataset.cor = cor;
  // Carrinho de dicas acompanha a cor (imagem rosa -> azul por matiz)
  let style = document.getElementById("nexia-cor-css") as HTMLStyleElement | null;
  if (!style) { style = document.createElement("style"); style.id = "nexia-cor-css"; document.head.appendChild(style); }
  style.textContent = cor === "azul"
    ? 'html[data-cor="azul"] img[alt*="arrinho" i]{filter:hue-rotate(105deg) saturate(1.1)}'
    : "";
}
function applyTheme(themeName: ThemeName) {
  const theme = themes[themeName];
  if (!theme) return;

  const root = document.documentElement;
  root.dataset.theme = themeName;
  root.style.colorScheme = themeName;
  Object.entries(theme.variables).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });
  const cor = getStoredCor();
  Object.entries(CORES_PLATAFORMA[cor].variaveis).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });
  applyCor(cor);

  // Update meta theme-color
  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor) {
    metaThemeColor.setAttribute("content", themeName === "light" ? "#f8fafc" : "#111827");
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeName>(getStoredTheme);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const stored = getStoredTheme();
    setThemeState(stored);
    applyTheme(stored);
    setIsLoaded(true);
  }, []);

  const setTheme = useCallback((newTheme: ThemeName) => {
    setThemeState(newTheme);
    localStorage.setItem(STORAGE_THEME_KEY, newTheme);
    applyTheme(newTheme);

    // Dispatch event for other components to react
    window.dispatchEvent(new CustomEvent("nexia:theme:change", { detail: { theme: newTheme } }));
  }, []);

  const toggleTheme = useCallback(() => {
    const newTheme = theme === "dark" ? "light" : "dark";
    setTheme(newTheme);
  }, [theme, setTheme]);

  const [cor, setCorState] = useState<CorPlataforma>(getStoredCor);
  const setCor = useCallback((nova: CorPlataforma) => {
    setCorState(nova);
    try { localStorage.setItem(STORAGE_COR_KEY, nova); } catch {}
    applyTheme(getStoredTheme());
    window.dispatchEvent(new CustomEvent("nexia:cor:change", { detail: { cor: nova } }));
  }, []);
  useEffect(() => {
    const onCor = () => setCorState(getStoredCor());
    window.addEventListener("nexia:cor:change", onCor);
    return () => window.removeEventListener("nexia:cor:change", onCor);
  }, []);
  const currentTheme = themes[theme];

  return {
    theme,
    setTheme,
    toggleTheme,
    currentTheme,
    isLoaded,
    themes,
    cor,
    setCor,
  };
}
