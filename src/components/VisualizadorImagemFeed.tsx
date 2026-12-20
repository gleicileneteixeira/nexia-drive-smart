import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Maximize, Minus, Plus, Printer, X } from "lucide-react";

// Visualizador de imagem do Feed (pedido dela em 2026-12-20, print dos
// "Macetes"): a imagem abria ocupando a tela toda e não dava para ler,
// dar zoom, arrastar, rolar, diminuir, imprimir nem baixar.
// Agora: barra de ferramentas sempre visível com botões nomeados
// (Diminuir / % / Aumentar / Ajustar à tela / Tamanho real / Baixar /
// Imprimir / Fechar), arrastar com mouse ou dedo, rodinha do mouse e
// pinça para zoom, clique duplo amplia/volta, teclado + - 0 Esc.
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 4;

function limitarZoom(z: number) {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
}

function nomeArquivo(titulo: string, url: string) {
  const base =
    titulo
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "imagem-feed";
  const ext = (url.split("?")[0].match(/\.(png|jpe?g|webp|gif)$/i)?.[1] || "jpg").toLowerCase();
  return `${base}.${ext}`;
}

export function VisualizadorImagemFeed({
  src,
  title,
  description,
  onClose,
}: {
  src: string;
  title: string;
  description?: string | null;
  onClose: () => void;
}) {
  const [zoom, setZoom] = useState(1); // 1 = ajustada à tela
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [erro, setErro] = useState<string | null>(null);
  const [baixando, setBaixando] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null);
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const ajustar = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    ajustar();
    setErro(null);
  }, [src, ajustar]);

  // Trava a rolagem da página atrás enquanto o visualizador está aberto.
  useEffect(() => {
    const anteriorBody = document.body.style.overflow;
    const anteriorHtml = document.documentElement.style.overflow;
    const y = window.scrollY;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";
    const travarToque = (e: TouchEvent) => { if ((e.target as HTMLElement)?.closest("[data-visualizador]")) e.preventDefault(); };
    document.addEventListener("touchmove", travarToque, { passive: false });
    return () => {
      document.body.style.overflow = anteriorBody;
      document.documentElement.style.overflow = anteriorHtml;
      document.body.style.overscrollBehavior = "";
      document.removeEventListener("touchmove", travarToque);
      window.scrollTo(0, y);
    };
  }, []);

  const aplicarZoom = useCallback((novo: number) => {
    setZoom((atual) => {
      const z = limitarZoom(novo);
      if (z <= 1) setPan({ x: 0, y: 0 });
      return z === atual ? atual : z;
    });
  }, []);

  const tamanhoReal = useCallback(() => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth) return;
    // Largura exibida ajustada (zoom 1) x zoom = largura natural.
    const larguraAjustada = img.getBoundingClientRect().width / zoom;
    if (larguraAjustada > 0) aplicarZoom(img.naturalWidth / larguraAjustada);
  }, [zoom, aplicarZoom]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      else if (e.key === "+" || e.key === "=") aplicarZoom(zoom * 1.25);
      else if (e.key === "-") aplicarZoom(zoom / 1.25);
      else if (e.key === "0") ajustar();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoom, onClose, aplicarZoom, ajustar]);

  function onWheel(e: React.WheelEvent) {
    e.preventDefault();
    aplicarZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
  }

  function onPointerDown(e: React.PointerEvent) {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()];
      pinchRef.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom };
      dragRef.current = null;
    } else if (zoom > 1) {
      dragRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
    }
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [a, b] = [...pointersRef.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchRef.current.dist > 0) {
        aplicarZoom(pinchRef.current.zoom * (dist / pinchRef.current.dist));
      }
      return;
    }
    const drag = dragRef.current;
    if (drag) {
      setPan({ x: drag.panX + (e.clientX - drag.x), y: drag.panY + (e.clientY - drag.y) });
    }
  }

  function onPointerEnd(e: React.PointerEvent) {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (pointersRef.current.size === 0) dragRef.current = null;
  }

  function onDoubleClick() {
    if (zoom > 1) ajustar();
    else aplicarZoom(2.5);
  }

  async function baixar() {
    setBaixando(true);
    setErro(null);
    try {
      const resp = await fetch(src);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nomeArquivo(title, src);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      // Sem permissão de leitura (CORS): abre o original em nova aba,
      // onde dá para salvar com o botão direito / segurar o dedo.
      window.open(src, "_blank", "noopener,noreferrer");
      setErro("Abri a imagem original em outra aba — salve por lá.");
    } finally {
      setBaixando(false);
    }
  }

  function imprimir() {
    const janela = window.open("", "_blank");
    if (!janela) {
      setErro("O navegador bloqueou a janela de impressão. Toque em Baixar e imprima o arquivo.");
      return;
    }
    const tituloSeguro = title.replace(/[<>&"]/g, "");
    const srcSeguro = src.replace(/"/g, "%22");
    janela.document.write(
      `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">` +
        `<title>${tituloSeguro}</title>` +
        `<style>@page{margin:10mm}body{margin:0;text-align:center;font-family:sans-serif}` +
        `h1{font-size:16px}img{max-width:100%;max-height:92vh;object-fit:contain}</style></head>` +
        `<body><h1>${tituloSeguro}</h1><img src="${srcSeguro}" alt="${tituloSeguro}" ` +
        `onload="setTimeout(function(){window.print()},150)"></body></html>`,
    );
    janela.document.close();
  }

  const botao =
    "inline-flex items-center gap-1.5 rounded-full bg-white text-rose-950 text-sm font-bold px-3 py-2 shadow hover:bg-rose-100 active:scale-95 transition cursor-pointer disabled:opacity-50";
  const botaoIcone =
    "inline-flex items-center justify-center w-10 h-10 rounded-full bg-white text-rose-950 shadow hover:bg-rose-100 active:scale-95 transition cursor-pointer disabled:opacity-50";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Imagem: ${title}`}
      data-visualizador className="fixed inset-0 z-[80] flex flex-col bg-rose-950/97 text-white overscroll-none"
    >
      {/* Barra de ferramentas: sempre visível, botões com nome */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 bg-rose-950 border-b border-white/15">
        <p className="min-w-0 flex-1 truncate text-sm md:text-base font-bold" title={title}>
          {title}
        </p>
        <button type="button" className={botaoIcone} onClick={() => aplicarZoom(zoom / 1.25)} disabled={zoom <= ZOOM_MIN} aria-label="Diminuir" title="Diminuir">
          <Minus className="h-5 w-5" />
        </button>
        <span className="min-w-[3.5rem] text-center text-sm font-bold tabular-nums" aria-live="polite">
          {Math.round(zoom * 100)}%
        </span>
        <button type="button" className={botaoIcone} onClick={() => aplicarZoom(zoom * 1.25)} disabled={zoom >= ZOOM_MAX} aria-label="Aumentar" title="Aumentar">
          <Plus className="h-5 w-5" />
        </button>
        <button type="button" className={botao} onClick={ajustar}>
          <Maximize className="h-4 w-4" /> Ajustar à tela
        </button>
        <button type="button" className={botao} onClick={tamanhoReal}>
          Tamanho real
        </button>
        <button type="button" className={botao} onClick={baixar} disabled={baixando}>
          <Download className="h-4 w-4" /> {baixando ? "Baixando…" : "Baixar"}
        </button>
        <button type="button" className={botao} onClick={imprimir}>
          <Printer className="h-4 w-4" /> Imprimir
        </button>
        <button type="button" className={`${botaoIcone} !bg-rose-600 !text-white hover:!bg-rose-500`} onClick={onClose} aria-label="Fechar" title="Fechar">
          <X className="h-5 w-5" />
        </button>
      </div>

      <p className="px-3 py-1.5 text-center text-xs md:text-sm text-rose-100 bg-rose-900/60">
        Arraste para mover · rodinha do mouse ou pinça para zoom · clique duplo amplia e volta
      </p>
      {erro && (
        <p className="px-3 py-1.5 text-center text-sm font-semibold bg-amber-300 text-amber-950" role="alert">
          {erro}
        </p>
      )}

      {/* Palco: imagem ajustada inteira; ampliada, arrasta para rolar */}
      <div
        ref={stageRef}
        className={`relative flex-1 overflow-hidden touch-none select-none ${zoom > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"}`}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onDoubleClick={onDoubleClick}
      >
        <img
          ref={imgRef}
          src={src}
          alt={title}
          draggable={false}
          onError={() => setErro("Não consegui carregar a imagem. Toque em Baixar ou feche e tente de novo.")}
          className="absolute inset-0 m-auto max-w-full max-h-full object-contain"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transition: dragRef.current ? "none" : "transform 160ms ease-out",
          }}
        />
      </div>

      {description?.trim() && (
        <p className="max-h-24 overflow-y-auto px-4 py-2 text-sm text-rose-50 bg-rose-950 border-t border-white/15">
          {description}
        </p>
      )}
    </div>
  );
}
