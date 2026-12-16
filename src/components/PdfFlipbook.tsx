import { forwardRef, useCallback, useEffect, useRef, useState } from "react";
// @ts-ignore - react-pageflip lacks complete types
import HTMLFlipBook from "react-pageflip";
import * as pdfjsLib from "pdfjs-dist";
import { Loader2, AlertCircle, RefreshCw, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Maximize, Minimize } from "lucide-react";
import { Button } from "./ui/button";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

const FlipPage = forwardRef<HTMLDivElement, { src: string; alt: string }>(
  ({ src, alt }, ref) => (
    <div ref={ref} className="bg-white overflow-hidden shadow-md select-none">
      <img src={src} alt={alt} className="w-full h-full object-contain pointer-events-none" draggable={false} />
    </div>
  ),
);
FlipPage.displayName = "FlipPage";

/** Livrinho (flipbook) do PDF dentro da plataforma: arrastar/clicar vira a
 *  página, zoom, tela cheia, celular uma página / computador duas. */
export function PdfFlipbook({ url, title }: { url: string; title?: string }) {
  const [pages, setPages] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(0);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [full, setFull] = useState(false);
  const [size, setSize] = useState({ w: 400, h: 560 });
  const [aspect, setAspect] = useState(1.414);
  const [tentativa, setTentativa] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<any>(null);

  useEffect(() => {
    let active = true;
    setLoading(true); setError(null); setPages([]); setProgress(0); setPage(0); setZoom(1);
    (async () => {
      try {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error("download");
        const data = await resp.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data }).promise;
        if (!active) return;
        setTotal(pdf.numPages);
        const p1 = await pdf.getPage(1);
        const v1 = p1.getViewport({ scale: 1 });
        if (active) setAspect(v1.height / v1.width);
        const escala = window.innerWidth < 700 ? 1.25 : 1.6;
        const imgs: string[] = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          if (!active) return;
          const pg = await pdf.getPage(i);
          const vp = pg.getViewport({ scale: escala });
          const canvas = document.createElement("canvas");
          canvas.width = vp.width; canvas.height = vp.height;
          const ctx = canvas.getContext("2d");
          if (!ctx) continue;
          await pg.render({ canvasContext: ctx, viewport: vp }).promise;
          imgs.push(canvas.toDataURL("image/jpeg", 0.85));
          if (active) setProgress(i);
        }
        if (active) { setPages(imgs); setLoading(false); }
      } catch (e) {
        console.error("PdfFlipbook:", e);
        if (active) { setError("Não foi possível abrir o livrinho. Tente de novo ou abra em PDF normal."); setLoading(false); }
      }
    })();
    return () => { active = false; };
  }, [url, tentativa]);

  useEffect(() => {
    const update = () => {
      const el = containerRef.current;
      if (!el) return;
      const cw = el.clientWidth;
      const ch = full ? window.innerHeight - 90 : Math.max(420, window.innerHeight - 220);
      let w = cw < 700 ? cw - 12 : Math.min(Math.floor(cw / 2), 560);
      if (w * aspect > ch) w = Math.floor(ch / aspect);
      w = Math.max(240, w);
      setSize({ w, h: Math.floor(w * aspect) });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [aspect, full]);

  useEffect(() => {
    const onFs = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const flip = useCallback((dir: 1 | -1) => {
    const api = bookRef.current?.pageFlip?.();
    if (dir > 0) api?.flipNext(); else api?.flipPrev();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") flip(1);
      if (e.key === "ArrowLeft") flip(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flip]);

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void containerRef.current?.requestFullscreen?.();
  };

  if (loading) return (
    <div className="flex flex-col items-center justify-center p-12 min-h-[400px] glass rounded-3xl max-w-md mx-auto space-y-4">
      <Loader2 className="h-12 w-12 animate-spin text-primary" />
      <p className="font-display font-bold">Preparando seu livrinho…</p>
      {total > 0 && <p className="text-xs text-muted-foreground">Página {progress} de {total}</p>}
      {total > 0 && <div className="w-full bg-secondary/50 rounded-full h-2 overflow-hidden"><div className="bg-primary h-2 transition-all" style={{ width: `${(progress / total) * 100}%` }} /></div>}
    </div>
  );

  if (error) return (
    <div className="flex flex-col items-center justify-center p-8 text-center glass rounded-3xl max-w-md mx-auto space-y-4">
      <AlertCircle className="h-10 w-10 text-destructive" />
      <p className="text-sm text-muted-foreground">{error}</p>
      <Button onClick={() => setTentativa((t) => t + 1)} className="gap-2"><RefreshCw className="h-4 w-4" /> Tentar novamente</Button>
    </div>
  );

  return (
    <div ref={containerRef} className={`w-full flex flex-col items-center select-none ${full ? "bg-background justify-center h-full" : ""}`}>
      <div className="overflow-auto max-w-full" style={{ maxHeight: full ? "calc(100dvh - 70px)" : undefined }}>
        <div style={{ transform: `scale(${zoom})`, transformOrigin: "top center", transition: "transform .25s" }}>
          {/* @ts-ignore react-pageflip types */}
          <HTMLFlipBook
            ref={bookRef}
            width={size.w} height={size.h} size="fixed"
            minWidth={240} maxWidth={1120} minHeight={320} maxHeight={1500}
            showCover usePortrait mobileScrollSupport maxShadowOpacity={0.4}
            flippingTime={650} drawShadow
            onFlip={(e: any) => setPage(e.data ?? 0)}
            className="shadow-2xl"
          >
            {pages.map((src, i) => <FlipPage key={i} src={src} alt={`${title ?? "Página"} ${i + 1}`} />)}
          </HTMLFlipBook>
        </div>
      </div>
      <div className="flex items-center gap-2 mt-3 glass rounded-full px-3 py-1.5">
        <button type="button" aria-label="Página anterior" onClick={() => flip(-1)} className="p-1.5 hover:text-primary"><ChevronLeft className="h-5 w-5" /></button>
        <span className="text-xs font-mono min-w-16 text-center">{Math.min(page + 1, pages.length)} / {pages.length}</span>
        <button type="button" aria-label="Próxima página" onClick={() => flip(1)} className="p-1.5 hover:text-primary"><ChevronRight className="h-5 w-5" /></button>
        <button type="button" aria-label="Diminuir zoom" onClick={() => setZoom((z) => Math.max(1, +(z - 0.3).toFixed(2)))} className="p-1.5 hover:text-primary"><ZoomOut className="h-5 w-5" /></button>
        <button type="button" aria-label="Aumentar zoom" onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.3).toFixed(2)))} className="p-1.5 hover:text-primary"><ZoomIn className="h-5 w-5" /></button>
        <button type="button" aria-label="Tela cheia" onClick={toggleFull} className="p-1.5 hover:text-primary">{full ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}</button>
      </div>
      <p className="text-[11px] text-muted-foreground mt-2">Arraste ou clique na pontinha da página para virar 📖</p>
    </div>
  );
}
