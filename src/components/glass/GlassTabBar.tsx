import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { NavItem } from "./nav";

/**
 * Barra de baixo — surpresa aprovada por ela (2026-12-20).
 * Cápsula rosa ESCURO bem saturado e opaco (2026-12-20: ela achou a
 * barra apagada — translúcida lavava no tema claro e os nomes sumiam).
 * Fundo opaco derivado de --primary (rosa escuro; azul escuro no tema
 * azul), nomes brancos em negrito com contorno escuro, ícone sobre
 * disquinho branco sólido — legível no claro e no escuro.
 * Com 6 itens (Início + 5 categorias na inicial/Toxicológico/Feed,
 * 2026-12-21) entra o modo compacto: respiro lateral menor, disquinho
 * um pouco menor e nome INTEIRO sem cortar (Psicotécnico/Toxicológico
 * passam uns pixels do espacinho, por cima do vão dos vizinhos de nome
 * curto, sem encostar neles) — nada de "Psicotécn…" nem fonte miúda.
 * A bolha espelhada viaja por dentro até o item
 * clicado, esticando de leve no caminho, e levanta o ícone evidenciando,
 * com pílula branca do nome e faísca dourada. Nome do selecionado é ÚNICO (2026-12-21): só o da pílula que sobe junto do ícone; o nome de baixo dele some (invisível, mantendo o lugar para nada pular), os outros continuam legíveis. Barra menor (2026-12-25: estava gorda e atrapalhava), no jeito profissional escolhido por ela: NÃO some por ficar parada; sai suavemente ao rolar para baixo lendo e volta inteira ao rolar para cima ou tocar/levar o mouse para a faixa de baixo; nunca some nem encolhe com diálogo aberto, campo focado ou interação na própria barra. No simulado em andamento ela já some no celular pelo AppShell (evento nexia:simulado-questao). Diálogos ficam acima dela (z-[120] contra z-[80] da barra). Ícones ricos coloridos,
 * nunca fininhos/cinza. Só a barra de baixo muda; topo intacto.
 * Respeita prefers-reduced-motion (motion-safe).
 */
export interface GlassTabBarProps {
  items: NavItem[];
  activeId: string | null;
  onTab: (item: NavItem) => void;
  compactaSimulado?: boolean;
}

export function GlassTabBar({ items, activeId, onTab, compactaSimulado = false }: GlassTabBarProps) {
  const activeIndex = items.findIndex((item) => item.id === activeId);
  const activeItem = activeIndex >= 0 ? items[activeIndex] : undefined;
  const ActiveIcon = activeItem?.icon;
  // 6+ itens (inicial com Início): modo compacto, sem apertar os nomes.
  const compacto = items.length >= 6;
  // Centro real do item, descontando o respiro lateral da fileira
  // (px-1 compacto / px-2 normal), para a bolha parar bem em cima.
  const respiro = compacto ? 4 : 8;
  const center =
    activeIndex >= 0
      ? `calc(${respiro}px + (100% - ${respiro * 2}px) * ${(activeIndex + 0.5) / items.length})`
      : "50%";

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


  // Jeito profissional: a barra NÃO some por ficar parada. Ao rolar
  // para baixo lendo ela sai suavemente; ao rolar para cima ou
  // tocar/levar o mouse para a faixa de baixo, volta inteira.
  // Nunca some nem encolhe com diálogo aberto, campo focado/teclado
  // aberto ou interação na própria barra.
  const [visivel, setVisivel] = useState(true);
  const visivelRef = useRef(true);
  const mostrar = (v: boolean) => { visivelRef.current = v; setVisivel(v); };
  const interagindoBarra = useRef(false);
  useEffect(() => {
    mostrar(true);
    const bloqueado = () => {
      if (interagindoBarra.current) return true;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return true;
      const el = document.activeElement as HTMLElement | null;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
    };
    // Direção da rolagem com folga, para não piscar em rolagem curta.
    let ultimoY: number | null = null;
    let acumulado = 0;
    const rolou = (y: number) => {
      if (bloqueado()) { mostrar(true); ultimoY = y; acumulado = 0; return; }
      if (y < 40) { mostrar(true); ultimoY = y; acumulado = 0; return; }
      if (ultimoY === null) { ultimoY = y; return; }
      const delta = y - ultimoY;
      ultimoY = y;
      if ((delta > 0) !== (acumulado > 0)) acumulado = 0;
      acumulado += delta;
      if (acumulado > 24) { mostrar(false); acumulado = 0; }
      else if (acumulado < -12) { mostrar(true); acumulado = 0; }
    };
    const scroll = (e: Event) => {
      const alvo = e.target as HTMLElement | Document | null;
      const y = !alvo || alvo === document
        ? window.scrollY
        : (alvo as HTMLElement).scrollTop ?? window.scrollY;
      if (typeof y === "number") rolou(y);
    };
    const wheel = (e: WheelEvent) => {
      if (bloqueado()) { mostrar(true); return; }
      if (e.deltaY > 8) mostrar(false);
      else if (e.deltaY < -8) mostrar(true);
    };
    const faixaDeBaixo = (clientY: number) => clientY > window.innerHeight - 120;
    const pointer = (e: PointerEvent) => { if (faixaDeBaixo(e.clientY)) mostrar(true); };
    const toque = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t && faixaDeBaixo(t.clientY)) mostrar(true);
    };
    const mouse = (e: MouseEvent) => { if (faixaDeBaixo(e.clientY)) mostrar(true); };
    const foco = () => { if (bloqueado()) mostrar(true); };
    // Diálogo abrindo com a barra fora: ela volta na hora.
    const observador = new MutationObserver(() => { if (bloqueado()) mostrar(true); });
    observador.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("scroll", scroll, { passive: true, capture: true });
    window.addEventListener("wheel", wheel, { passive: true });
    window.addEventListener("pointerdown", pointer, { passive: true });
    window.addEventListener("touchstart", toque, { passive: true });
    window.addEventListener("mousemove", mouse, { passive: true });
    window.addEventListener("focusin", foco, { passive: true });
    return () => {
      observador.disconnect();
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("pointerdown", pointer);
      window.removeEventListener("touchstart", toque);
      window.removeEventListener("mousemove", mouse);
      window.removeEventListener("focusin", foco);
    };
  }, [activeId]);

  return (
    <nav
      aria-label="Navegação principal"
      aria-hidden={!visivel}
      onPointerEnter={() => { interagindoBarra.current = true; visivelRef.current = true; setVisivel(true); }}
      onPointerLeave={() => { interagindoBarra.current = false; }}
      onFocus={() => { interagindoBarra.current = true; visivelRef.current = true; setVisivel(true); }}
      onBlur={() => { interagindoBarra.current = false; }}
      style={{ transform: `translate(-50%, ${visivel ? "0" : "calc(100% + 24px)"})`, opacity: visivel ? 1 : 0 }}
      className={cn("fixed bottom-2 left-1/2 z-[80] w-[calc(100%-24px)] max-w-xl overflow-visible pt-3 transition-[transform,opacity] duration-300 motion-reduce:transition-none", !visivel && "pointer-events-none", compactaSimulado && "lg:bottom-2 lg:max-w-md lg:pt-2")}
    >
      <div className={cn("relative h-[48px] w-full overflow-visible", compactaSimulado && "lg:h-[40px]")}>
        {/* Cápsula de vidro espelhado */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
          style={{
            background:
              "linear-gradient(135deg, color-mix(in oklab, var(--primary) 78%, #000) 0%, color-mix(in oklab, var(--primary) 92%, #000) 45%, color-mix(in oklab, var(--primary) 62%, #000) 100%)",
            border: "2px solid rgba(255,255,255,0.9)",
            boxShadow:
              "inset 0 2px 0 rgba(255,255,255,0.45), inset 0 -12px 22px rgba(0,0,0,0.35), 0 16px 38px rgba(0,0,0,0.45)",
            backdropFilter: compactaSimulado ? "blur(14px) saturate(190%)" : undefined,
            WebkitBackdropFilter: compactaSimulado ? "blur(14px) saturate(190%)" : undefined,
          }}
        >
          <div
            className="absolute -inset-y-8 left-[12%] w-1/3 rotate-[18deg] bg-gradient-to-r from-transparent via-white/25 to-transparent"
            aria-hidden
          />
          <div
            className="absolute -inset-y-8 right-[6%] w-1/6 rotate-[18deg] bg-gradient-to-r from-transparent via-white/15 to-transparent"
            aria-hidden
          />
        </div>

        {/* Itens */}
        <div className={cn("absolute inset-0 z-10 flex", compacto ? "px-1" : "px-2")}>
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
                tabIndex={visivel ? undefined : -1}
                aria-label={item.soon ? `${item.label} (em breve)` : item.label}
                title={item.soon ? "Em breve" : undefined}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-0 pb-1 leading-none",
                  item.soon && "cursor-not-allowed opacity-70",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex items-center justify-center rounded-full transition-all duration-300",
                    compacto ? "h-6 w-6" : "h-7 w-7",
                    compactaSimulado && "lg:h-5 lg:w-5",
                    active
                      ? "-translate-y-2 scale-50 opacity-0"
                      : "translate-y-0 scale-100 opacity-100",
                  )}
                  style={{
                    background: "#ffffff",
                    border: "2px solid rgba(255,255,255,0.95)",
                    boxShadow: "0 4px 12px rgba(0,0,0,0.45), inset 0 -3px 6px rgba(0,0,0,0.12)",
                  }}
                >
                  <Icon className={cn("saturate-[1.25] drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]", compacto ? "h-[18px] w-[18px]" : "h-[22px] w-[22px]", compactaSimulado && "lg:h-[15px] lg:w-[15px]")} />
                </span>
                <span
                  className={cn(
                    "text-center text-[9px] font-extrabold leading-none transition-all duration-300 sm:text-[10px]",
                    compacto
                      ? // Nome inteiro, sem cortar: passa sobre o vão do
                        // vizinho curto, sem encostar no nome dele.
                        "whitespace-nowrap px-0 tracking-tight"
                      : "max-w-full truncate px-0.5 tracking-wide",
                    active && "opacity-0", // nome único: o do selecionado é só o da pílula de cima
                  )}
                  style={{
                    color: "#ffffff",
                    WebkitTextStroke: "0.4px rgba(0,0,0,0.55)",
                    textShadow:
                      "0 1px 0 rgba(0,0,0,0.85), 0 -1px 0 rgba(0,0,0,0.55), 1px 0 0 rgba(0,0,0,0.55), -1px 0 0 rgba(0,0,0,0.55), 0 3px 6px rgba(0,0,0,0.6)",
                  }}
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
            className="pointer-events-none absolute -top-4 z-20 flex -translate-x-1/2 flex-col items-center motion-safe:transition-[left] motion-safe:duration-[620ms] motion-safe:ease-[cubic-bezier(0.34,1.35,0.64,1)]"
            style={{ left: center }}
          >
            <span
              className={cn(
                "relative flex h-10 w-10 items-center justify-center rounded-full transition-transform duration-300",
                compactaSimulado && "lg:h-8 lg:w-8",
                viajando ? "scale-x-125 scale-y-90" : "scale-100",
              )}
              style={{
                background:
                  "radial-gradient(ellipse at 30% 18%, #ffffff 0%, #ffffff 42%, color-mix(in oklab, var(--primary) 45%, #fff) 78%, color-mix(in oklab, var(--primary) 80%, #000) 100%)",
                border: "3px solid #ffffff",
                backdropFilter: "blur(10px) saturate(180%)",
                WebkitBackdropFilter: "blur(10px) saturate(180%)",
                boxShadow:
                  "0 12px 28px rgba(0,0,0,0.55), inset 0 2px 6px rgba(255,255,255,0.95), inset 0 -8px 14px rgba(0,0,0,0.25)",
              }}
            >
              <span className="absolute left-[8px] top-[5px] h-3 w-5 rounded-full bg-white/80 blur-[3px]" />
              <ActiveIcon className={cn("relative z-10 h-6 w-6", compactaSimulado && "lg:h-5 lg:w-5") + "  saturate-[1.25] drop-shadow-[0_2px_3px_rgba(0,0,0,0.4)]"} />
              {!viajando && (
                <span className="absolute -right-1.5 -top-1.5 text-[13px] leading-none text-amber-300 motion-safe:animate-ping">
                  ✦
                </span>
              )}
              <span className="absolute -right-1 -top-1 text-[11px] leading-none text-amber-300 drop-shadow">
                ✦
              </span>
            </span>
            <span
              className="-mt-1 rounded-full px-2 py-0.5 text-[9px] font-extrabold leading-none tracking-wide"
              style={{
                background: "#ffffff",
                color: "color-mix(in oklab, var(--primary) 72%, #000)",
                border: "2px solid color-mix(in oklab, var(--primary) 72%, #000)",
                boxShadow: "0 5px 14px rgba(0,0,0,0.5)",
              }}
            >
              {activeItem.label}
            </span>
          </span>
        )}
      </div>
    </nav>
  );
}
