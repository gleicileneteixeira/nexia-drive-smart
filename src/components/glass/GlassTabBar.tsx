import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { NavItem } from "./nav";

/**
 * Barra de baixo — surpresa aprovada por ela (2026-12-20).
 * Cápsula de vidro espelhado rosa (fundo borrado através, reflexo
 * diagonal, borda clara). A bolha espelhada viaja por dentro até o item
 * clicado, esticando de leve no caminho, e levanta o ícone evidenciando,
 * com pílula branca do nome e faísca dourada. Ícones ricos coloridos,
 * nunca fininhos/cinza. Só a barra de baixo muda; topo intacto.
 * Respeita prefers-reduced-motion (motion-safe).
 */
export interface GlassTabBarProps {
  items: NavItem[];
  activeId: string | null;
  onTab: (item: NavItem) => void;
}

export function GlassTabBar({ items, activeId, onTab }: GlassTabBarProps) {
  const activeIndex = items.findIndex((item) => item.id === activeId);
  const activeItem = activeIndex >= 0 ? items[activeIndex] : undefined;
  const ActiveIcon = activeItem?.icon;
  const slot = items.length > 0 ? 100 / items.length : 100;
  const center = activeIndex >= 0 ? slot * (activeIndex + 0.5) : 50;

  // Estica a bolha enquanto ela viaja (líquida), depois assenta.
  const prevIndex = useRef(activeIndex);
  const [viajando, setViajando] = useState(false);
  useEffect(() => {
    if (prevIndex.current !== activeIndex && activeIndex >= 0) {
      setViajando(true);
      const t = setTimeout(() => setViajando(false), 420);
      prevIndex.current = activeIndex;
      return () => clearTimeout(t);
    }
    prevIndex.current = activeIndex;
  }, [activeIndex]);

  return (
    <nav
      aria-label="Navegação principal"
      className="fixed bottom-4 left-1/2 z-50 w-[calc(100%-24px)] max-w-xl -translate-x-1/2 overflow-visible pt-5"
    >
      <div className="relative h-[60px] w-full overflow-visible">
        {/* Cápsula de vidro espelhado */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-full border border-white/50"
          style={{
            background:
              "linear-gradient(135deg, rgba(255,255,255,0.34) 0%, rgba(244,114,182,0.30) 38%, rgba(190,24,93,0.42) 100%)",
            backdropFilter: "blur(18px) saturate(175%)",
            WebkitBackdropFilter: "blur(18px) saturate(175%)",
            boxShadow:
              "inset 0 1px 0 rgba(255,255,255,0.65), inset 0 -10px 22px rgba(131,24,67,0.28), 0 14px 36px rgba(131,24,67,0.38)",
          }}
        >
          <div
            className="absolute -inset-y-8 left-[12%] w-1/3 rotate-[18deg] bg-gradient-to-r from-transparent via-white/45 to-transparent"
            aria-hidden
          />
          <div
            className="absolute -inset-y-8 right-[6%] w-1/6 rotate-[18deg] bg-gradient-to-r from-transparent via-white/25 to-transparent"
            aria-hidden
          />
        </div>

        {/* Itens */}
        <div className="absolute inset-0 z-10 flex px-2">
          {items.map((item, index) => {
            const Icon = item.icon;
            const active = activeIndex === index;
            return (
              <button
                key={`${item.id}-${item.label}`}
                type="button"
                onClick={() => {
                  if (!item.soon) onTab(item);
                }}
                disabled={item.soon}
                aria-label={item.soon ? `${item.label} (em breve)` : item.label}
                title={item.soon ? "Em breve" : undefined}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-0.5 pb-1.5 leading-none",
                  item.soon && "cursor-not-allowed opacity-50",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex h-7 w-7 items-center justify-center transition-all duration-300",
                    active
                      ? "-translate-y-2 scale-50 opacity-0"
                      : "translate-y-0 scale-100 opacity-100",
                  )}
                >
                  <Icon className="h-7 w-7 drop-shadow-[0_2px_5px_rgba(131,24,67,0.45)]" />
                </span>
                <span
                  className={cn(
                    "max-w-full truncate px-0.5 text-center text-[8px] font-bold leading-none transition-all duration-300 sm:text-[10px]",
                    active
                      ? "scale-110 text-white drop-shadow-[0_1px_4px_rgba(131,24,67,0.8)]"
                      : "text-pink-100/95 drop-shadow-[0_1px_3px_rgba(131,24,67,0.65)]",
                  )}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Bolha espelhada que viaja e levanta o ícone */}
        {ActiveIcon && activeItem && (
          <span
            aria-hidden
            className="pointer-events-none absolute -top-5 z-20 flex -translate-x-1/2 flex-col items-center motion-safe:transition-[left] motion-safe:duration-[620ms] motion-safe:ease-[cubic-bezier(0.34,1.35,0.64,1)]"
            style={{ left: `${center}%` }}
          >
            <span
              className={cn(
                "relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-white/85 transition-transform duration-300",
                viajando ? "scale-x-125 scale-y-90" : "scale-100",
              )}
              style={{
                background:
                  "radial-gradient(ellipse at 30% 18%, rgba(255,255,255,0.95) 0%, rgba(253,242,248,0.88) 34%, rgba(244,114,182,0.72) 72%, rgba(190,24,93,0.88) 100%)",
                backdropFilter: "blur(10px) saturate(180%)",
                WebkitBackdropFilter: "blur(10px) saturate(180%)",
                boxShadow:
                  "0 10px 24px rgba(131,24,67,0.5), inset 0 2px 6px rgba(255,255,255,0.9), inset 0 -8px 14px rgba(131,24,67,0.35)",
              }}
            >
              <span className="absolute left-[8px] top-[5px] h-3 w-5 rounded-full bg-white/80 blur-[3px]" />
              <ActiveIcon className="relative z-10 h-8 w-8 drop-shadow-[0_2px_5px_rgba(131,24,67,0.4)]" />
              {!viajando && (
                <span className="absolute -right-1.5 -top-1.5 text-[13px] leading-none text-amber-300 motion-safe:animate-ping">
                  ✦
                </span>
              )}
              <span className="absolute -right-1 -top-1 text-[11px] leading-none text-amber-300 drop-shadow">
                ✦
              </span>
            </span>
            <span className="-mt-1 rounded-full bg-white px-2 py-0.5 text-[9px] font-extrabold leading-none text-pink-700 shadow-[0_4px_12px_rgba(131,24,67,0.45)]">
              {activeItem.label}
            </span>
          </span>
        )}
      </div>
    </nav>
  );
}
