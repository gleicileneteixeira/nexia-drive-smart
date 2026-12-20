/**
 * PdfLivrinhoFeed — PDF no Feed de Aprendizado como livrinho vivo.
 *
 * Prévia (no card do Feed): as folhas viram sozinhas em loop leve, sem som.
 *   - Pausa fora da tela (IntersectionObserver), ao passar o mouse/tocar,
 *     com a aba oculta e para quem prefere movimento reduzido.
 *   - Só renderiza as primeiras `maxPreviewPages` páginas, em baixa
 *     resolução, para o Feed não pesar com vários PDFs.
 * Clique/toque: abre grandão em tela cheia (livrinho), com setinhas
 *   anterior/próxima, teclado ←/→/Esc, swipe, contador de página e
 *   fechar fácil (X grande, Esc ou clique no fundo).
 *
 * Páginas: usa `pageImages` se vierem prontas; senão renderiza o `pdfUrl`
 * com pdf.js (pdfjs-dist, já usado no projeto pelo PdfFlipbook), via
 * import dinâmico para não pesar o bundle inicial do Feed. Se a
 * renderização falhar, o fullscreen cai para o PDF em iframe.
 *
 * Download / marca d'água: este componente NÃO baixa o arquivo direto.
 * Quem baixa é o pai, pela prop `onDownload`, que deve chamar o fluxo
 * existente `baixarArquivo(item.url, nomeArquivoPdf(item.title))`
 * (@/lib/download) — é ele que gera a cópia baixada com a marca d'água
 * clarinha (CNH FORA DA CAIXINHA + nome + e-mail + código do aluno) só
 * na cópia, sem mexer no original. Prévia e fullscreen não têm marca.
 * Sem `onDownload`, nenhum botão de baixar aparece.
 *
 * Pago/bloqueado: com `locked`, não busca nem renderiza página nenhuma
 * (só capa + cadeado) e o clique chama `onLockedClick` — mesma regra
 * atual do Feed (premium não abre nem toca inline).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { narrarTextoPdf, pararNarracaoPdf } from "@/lib/narracao-pdf";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Lock,
  Maximize,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
  ImagePlus,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

export interface PdfLivrinhoFeedProps {
  title: string;
  /** URL do PDF (R2/Storage). Ignorada se `pageImages` vier preenchido. */
  pdfUrl?: string;
  /** Páginas já renderizadas como imagens (data URL ou URL), em ordem. */
  pageImages?: string[];
  /** Capa mostrada enquanto carrega / se der erro / se estiver bloqueado. */
  coverUrl?: string | null;
  /** Conteúdo pago: não renderiza páginas, clique chama onLockedClick. */
  locked?: boolean;
  onLockedClick?: () => void;
  /** Download pelo fluxo existente (com marca d'água na cópia). */
  onDownload?: () => void;
  /** Folhas virando sozinhas na prévia. Padrão: true. */
  autoPlay?: boolean;
  /** Tempo de cada folha na prévia, em ms. Padrão: 2800. */
  intervalMs?: number;
  /** Quantas páginas a prévia renderiza/loopa. Padrão: 10. */
  maxPreviewPages?: number;
  className?: string;
  /** Logo/volantinho CNH Fora da Caixinha (canto inferior esquerdo do livrinho aberto). */
  brandLogoUrl?: string;
  /** Narração JÁ EXISTENTE da plataforma (motor do PdfReader, em
   * @/lib/narracao-pdf): o botão de som só liga/desliga; o componente
   * extrai o texto da página e avisa o pai, que narra com o motor
   * existente e chama `aoTerminarPagina` no fim (vira a página).
   * Sem a prop, o próprio componente usa o mesmo motor. */
  onNarrationToggle?: (
    enabled: boolean,
    pageIndex: number,
    pageText: string,
    aoTerminarPagina: () => void,
  ) => void;
  /** Abre já grandão (página do leitor / modal do cronograma). */
  defaultOpen?: boolean;
  /** Sem prévia no card: só o livrinho aberto (fechar chama onClose). */
  somenteAberto?: boolean;
  onClose?: () => void;
  /** Página inicial, 1-based (ex.: meta do cronograma). */
  initialPage?: number;
  /** Tenta narrar ao abrir (abertura dirigida do cronograma). Padrão:
   *  som fechado, como decidido para o Feed. */
  autoStartNarration?: boolean;
  /** Ocultar/Privado (super admin): privado só ela vê; aluna não vê nem por link.
   * O servidor TEM que barrar também (campo is_private + checagem/RLS) — ver SQL local. */
  isPrivate?: boolean;
  isSuperAdmin?: boolean;
  onTogglePrivate?: (nextPrivate: boolean) => void;
  /** Excluir post/PDF (super admin, com confirmação). Pai apaga no servidor
   * (item + arquivo) e bloqueia acesso da aluna; aqui só confirma e avisa. */
  onDelete?: () => void;
  /** Capa própria (super admin): file = trocar capa (sobe e grava
   *  cover_url); null = voltar à capa do PDF/post. "Manter capa atual"
   *  não chama — nada muda. Sem coverUrl, a prévia usa a 1ª página. */
  onChangeCover?: (file: File | null) => void;
}

const FLIP_MS = 720;

type Flip = { from: number; to: number; dir: 1 | -1 };

export function PdfLivrinhoFeed({
  title,
  pdfUrl,
  pageImages,
  coverUrl,
  locked = false,
  onLockedClick,
  onDownload,
  autoPlay = true,
  intervalMs = 2800,
  maxPreviewPages = 10,
  className = "",
  brandLogoUrl = "https://pub-1731db1b52e84fc39536d65b347a9b0d.r2.dev/images/logo/logo.png",
  onNarrationToggle,
  defaultOpen = false,
  somenteAberto = false,
  onClose,
  initialPage,
  autoStartNarration = false,
  isPrivate = false,
  isSuperAdmin = false,
  onTogglePrivate,
  onDelete,
  onChangeCover,
}: PdfLivrinhoFeedProps) {
  const hasImages = !!pageImages && pageImages.length > 0;
  const [pages, setPages] = useState<(string | undefined)[]>(
    hasImages ? [...pageImages!] : [],
  );
  const [total, setTotal] = useState(hasImages ? pageImages!.length : 0);
  const [aspect, setAspect] = useState(1.414); // altura / largura (A4)
  const [loading, setLoading] = useState(!hasImages && !!pdfUrl && !locked);
  const [error, setError] = useState(false);
  const [index, setIndex] = useState(Math.max(0, (initialPage ?? 1) - 1));
  const [flip, setFlip] = useState<Flip | null>(null);
  const [flipOn, setFlipOn] = useState(false);
  const [open, setOpen] = useState(defaultOpen && !locked);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  // Livrinho aberto (estilo Heyzine, sem a marca deles):
  const [wide, setWide] = useState(false); // computador: duas páginas; celular: uma
  const [zoom, setZoom] = useState(1);
  const [soundOn, setSoundOn] = useState(autoStartNarration); // narração começa FECHADA (salvo abertura dirigida)
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [capaAberta, setCapaAberta] = useState(false);
  const [drag, setDrag] = useState<{ dir: 1 | -1; progress: number } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ x: number; w: number } | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const pdfRef = useRef<any>(null);
  const renderedRef = useRef<Set<number>>(new Set(hasImages ? pageImages!.map((_, i) => i) : []));
  const renderingFullRef = useRef(false);
  const flipTimer = useRef<number | undefined>(undefined);
  const touchX = useRef<number | null>(null);
  const textoCacheRef = useRef<Map<number, string>>(new Map());
  const pulosVaziosRef = useRef(0);

  const previewCount = Math.max(0, Math.min(total, maxPreviewPages));
  useEffect(() => {
    if (total > 0 && index > total - 1) setIndex(total - 1);
  }, [total, index]);
  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  /* ---------- renderização das páginas (pdf.js, padrão do PdfFlipbook) ---------- */

  const renderRange = useCallback(
    async (from: number, to: number, scale: number, alive: () => boolean) => {
      const pdf = pdfRef.current;
      if (!pdf) return;
      for (let i = from; i <= to; i++) {
        if (!alive()) return;
        if (renderedRef.current.has(i)) continue;
        const pg = await pdf.getPage(i + 1);
        const vp = pg.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = vp.width;
        canvas.height = vp.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) continue;
        await pg.render({ canvasContext: ctx, viewport: vp }).promise;
        renderedRef.current.add(i);
        const img = canvas.toDataURL("image/jpeg", 0.82);
        if (alive())
          setPages((prev) => {
            const next = [...prev];
            next[i] = img;
            return next;
          });
      }
    },
    [],
  );

  useEffect(() => {
    if (hasImages || !pdfUrl || locked) return;
    let alive = true;
    setLoading(true);
    setError(false);
    (async () => {
      try {
        // @ts-ignore - pdfjs-dist já é dependência do projeto (PdfFlipbook)
        const pdfjsLib: any = await import("pdfjs-dist");
        try {
          // @ts-ignore - worker do Vite, mesmo padrão do PdfFlipbook
          const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
          pdfjsLib.GlobalWorkerOptions.workerSrc = worker.default;
        } catch {
          /* sem worker explícito o pdf.js usa o fallback dele */
        }
        const resp = await fetch(pdfUrl);
        if (!resp.ok) throw new Error("download");
        const data = await resp.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data }).promise;
        if (!alive) return;
        pdfRef.current = pdf;
        setTotal(pdf.numPages);
        const p1 = await pdf.getPage(1);
        const v1 = p1.getViewport({ scale: 1 });
        if (alive && v1.width > 0) setAspect(v1.height / v1.width);
        // Prévia leve: só as primeiras páginas, resolução baixa.
        await renderRange(0, Math.min(pdf.numPages, maxPreviewPages) - 1, 1.0, () => alive);
        if (alive) setLoading(false);
      } catch (e) {
        console.error("PdfLivrinhoFeed:", e);
        if (alive) {
          setError(true);
          setLoading(false);
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfUrl, locked]);

  // Ao abrir grandão, renderiza o restante das páginas (resolução maior).
  useEffect(() => {
    if (!open || hasImages || !pdfRef.current || renderingFullRef.current) return;
    if (renderedRef.current.size >= total) return;
    renderingFullRef.current = true;
    let alive = true;
    void renderRange(0, total - 1, 1.5, () => alive).finally(() => {
      renderingFullRef.current = false;
    });
    return () => {
      alive = false;
    };
  }, [open, total, hasImages, renderRange]);

  /* ---------- virar folha ---------- */

  const go = useCallback(
    (to: number, dir: 1 | -1) => {
      if (flip || to === index || to < 0 || to >= Math.max(total, 1)) return;
      if (!pages[to] && !pages[index]) return;
      setFlip({ from: index, to, dir });
      setFlipOn(false);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => setFlipOn(true)),
      );
      window.clearTimeout(flipTimer.current);
      flipTimer.current = window.setTimeout(() => {
        setIndex(to);
        setFlip(null);
        setFlipOn(false);
      }, FLIP_MS);
    },
    [flip, index, total, pages],
  );

  const step = wide && open ? (index === 0 ? 1 : 2) : 1;
  const next = useCallback(() => go(Math.min(index + step, Math.max(total - 1, 0)), 1), [go, index, step, total]);
  const prev = useCallback(() => go(Math.max(index - (wide && open && index > 1 ? 2 : 1), 0), -1), [go, index, wide, open]);

  /* computador = duas páginas lado a lado; celular = uma página legível */
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 900px)");
    const apply = () => setWide(mq.matches);
    apply();
    mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, []);

  /* Narração existente (motor do PdfReader): som fechado até ativar;
     extrai o texto da página do próprio pdf.js já carregado e entrega
     ao pai (onNarrationToggle) ou narra direto com o mesmo motor.
     Fim natural da página vira a folha e narra a próxima. */
  useEffect(() => {
    if (!soundOn || !open || locked) return;
    let vivo = true;
    const aoTerminarPagina = () => {
      if (!vivo) return;
      if (index < total - 1) next();
      else setSoundOn(false);
    };
    (async () => {
      let texto = textoCacheRef.current.get(index) ?? "";
      if (!texto && pdfRef.current) {
        try {
          const pg = await pdfRef.current.getPage(index + 1);
          const tc = await pg.getTextContent();
          const itens = (tc.items as any[])
            .filter((it) => typeof it?.str === "string" && it.str.trim())
            .map((it) => ({ str: it.str as string, x: it.transform?.[4] ?? 0, y: it.transform?.[5] ?? 0, eol: !!it.hasEOL }));
          // Ordem de leitura: de cima para baixo, esquerda→direita na linha.
          itens.sort((a, b) => (Math.abs(a.y - b.y) > 5 ? b.y - a.y : a.x - b.x));
          texto = itens.map((it) => it.str + (it.eol ? "\n" : " ")).join("").replace(/\s+/g, " ").trim();
          textoCacheRef.current.set(index, texto);
        } catch { /* sem texto: trata como página vazia abaixo */ }
      }
      if (!vivo) return;
      if (!texto || texto.length < 3) {
        // Página sem texto (capa/imagem): pula igual ao PdfReader (máx. 5).
        if (index < total - 1 && pulosVaziosRef.current < 5) {
          pulosVaziosRef.current += 1;
          window.setTimeout(() => { if (vivo) next(); }, 800);
        } else {
          pulosVaziosRef.current = 0;
          setSoundOn(false);
        }
        return;
      }
      pulosVaziosRef.current = 0;
      if (onNarrationToggle) onNarrationToggle(true, index, texto, aoTerminarPagina);
      else narrarTextoPdf(texto, { onEnd: aoTerminarPagina });
    })();
    return () => {
      vivo = false;
      if (onNarrationToggle) onNarrationToggle(false, index, "", () => {});
      else pararNarracaoPdf();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soundOn, open, index, total, locked]);

  const toggleFullscreen = () => {
    const el = stageRef.current?.parentElement;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void el.requestFullscreen?.().catch(() => {});
  };

  /* ---------- prévia automática: só na tela, sem hover/toque ---------- */

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => setVisible(entries[0]?.isIntersecting ?? false),
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (
      !autoPlay || locked || open || paused || !visible || reducedMotion ||
      previewCount < 2 || flip
    )
      return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      const to = (index + 1) % previewCount;
      if (pages[to]) go(to, 1);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [autoPlay, locked, open, paused, visible, reducedMotion, previewCount, flip, index, pages, go, intervalMs]);

  /* ---------- fullscreen: teclado + trava rolagem do fundo ---------- */

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
      else if (e.key === "Escape") closeBook();
    };
    window.addEventListener("keydown", onKey);
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = oldOverflow;
    };
  }, [open, next, prev]);

  const openBook = () => {
    if (locked) {
      onLockedClick?.();
      return;
    }
    setOpen(true);
  };

  const closeBook = () => {
    setSoundOn(false); // narração desliga ao fechar
    pararNarracaoPdf();
    setZoom(1);
    setOpen(false);
    onClose?.();
    // Volta a prévia para uma página dentro do loop dela.
    if (previewCount > 0 && index >= previewCount) setIndex(0);
  };

  /* ---------- desenho da folha (prévia e fullscreen) ---------- */

  const renderBook = (big: boolean) => {
    const spread = big && wide && index > 0;
    const under = flip ? (flip.dir > 0 ? flip.to : flip.from) : index;
    const leafFront = flip ? (flip.dir > 0 ? flip.from : flip.to)
      : drag ? index : null;
    const leafAngle = drag
      ? (drag.dir > 0 ? -180 * drag.progress : -180 + 180 * drag.progress)
      : flip
        ? flip.dir > 0 ? (flipOn ? -180 : 0) : (flipOn ? 0 : -180)
        : 0;
    const turning = !!flip || !!drag;
    const pageImg = (i: number, half: boolean) =>
      pages[i] ? (
        <img key={i} src={pages[i]} alt={`${title} — página ${i + 1}`}
          className="absolute top-0 h-full object-contain bg-white pointer-events-none"
          style={{ left: half ? "50%" : 0, width: half ? "50%" : "100%" }} draggable={false} />
      ) : (
        <div key={i} className="absolute top-0 h-full flex flex-col items-center justify-center gap-2 text-muted-foreground bg-white"
          style={{ left: half ? "50%" : 0, width: half ? "50%" : "100%" }}>
          <Loader2 className="h-8 w-8 animate-spin" />
          <span className="text-xs">Preparando página {i + 1}…</span>
        </div>
      );
    return (
      <div
        className="relative bg-white select-none"
        style={{
          aspectRatio: spread ? `${2 / aspect}` : `${1 / aspect}`,
          width: big
            ? spread
              ? `min(96vw, calc((100dvh - 170px) * ${2 / aspect}))`
              : `min(94vw, calc((100dvh - 170px) / ${aspect}))`
            : "min(100%, 330px)",
          maxHeight: big ? "calc(100dvh - 170px)" : 470,
          margin: "0 auto",
          borderRadius: big ? 6 : 14,
          overflow: "visible",
          boxShadow: big ? "0 18px 55px rgba(0,0,0,.35)" : "0 14px 36px rgba(0,0,0,.28)",
          perspective: 1600,
          transform: big && zoom !== 1 ? `scale(${zoom})` : undefined,
          transition: "transform .25s ease",
          cursor: big ? (drag ? "grabbing" : "grab") : undefined,
          touchAction: big ? "none" : undefined,
        }}
        onPointerDown={big ? (e) => {
          if (flip) return;
          const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
          dragStart.current = { x: e.clientX, w: rect.width };
          (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
        } : undefined}
        onPointerMove={big ? (e) => {
          const st = dragStart.current;
          if (!st) return;
          const dx = e.clientX - st.x;
          if (Math.abs(dx) < 6 && !drag) return;
          const dir = dx < 0 ? 1 : -1;
          if ((dir > 0 && index >= total - 1) || (dir < 0 && index <= 0)) return;
          setDrag({ dir: dir as 1 | -1, progress: Math.min(1, Math.abs(dx) / (st.w * 0.55)) });
        } : undefined}
        onPointerUp={big ? () => {
          const d = drag;
          dragStart.current = null;
          setDrag(null);
          if (!d) return;
          if (d.progress > 0.32) { if (d.dir > 0) next(); else prev(); }
        } : undefined}
        onPointerCancel={big ? () => { dragStart.current = null; setDrag(null); } : undefined}
      >
        <div className="absolute inset-0 overflow-hidden bg-white" style={{ borderRadius: big ? 6 : 14 }}>
          {!big && coverUrl && index === 0 && !flip && !drag ? (
            /* Capa própria escolhida pela super admin: primeira folha da
               prévia. Sem capa própria, vale a 1ª página do PDF. */
            <img src={coverUrl} alt={title} className="absolute inset-0 w-full h-full object-cover pointer-events-none" draggable={false} />
          ) : spread ? <>{pageImg(under, false)}{pageImg(Math.min(under + 1, total - 1), true)}</>
            : pages[under] || !(coverUrl && under === 0) ? pageImg(under, false)
            : <img src={coverUrl!} alt={title} className="absolute inset-0 w-full h-full object-cover pointer-events-none" draggable={false} />}
        </div>

        {/* folha virando: rotação 3D + curvatura (sombra/gradiente) + sombra projetada */}
        {turning && leafFront !== null && pages[leafFront] && (
          <>
            <div className="absolute top-0 h-full pointer-events-none" aria-hidden
              style={{
                left: spread ? "50%" : 0, width: spread ? "50%" : "100%",
                transformOrigin: "left center",
                transform: `rotateY(${leafAngle}deg)`,
                filter: "blur(14px)", opacity: 0.35, background: "#000", zIndex: 1,
              }} />
            <div className="absolute top-0 h-full pointer-events-none"
              style={{
                left: spread ? "50%" : 0, width: spread ? "50%" : "100%",
                transformOrigin: "left center",
                transform: `rotateY(${leafAngle}deg) skewY(${Math.sin((Math.abs(leafAngle) * Math.PI) / 180) * 1.6}deg)`,
                transition: drag ? "none" : `transform ${FLIP_MS}ms cubic-bezier(.35,.1,.25,1)`,
                transformStyle: "preserve-3d", zIndex: 2,
              }}>
              <img src={pages[leafFront]} alt=""
                className="absolute inset-0 w-full h-full object-contain bg-white"
                style={{ backfaceVisibility: "hidden" }} draggable={false} />
              <div className="absolute inset-0 pointer-events-none" aria-hidden
                style={{ backfaceVisibility: "hidden",
                  background: "linear-gradient(90deg, rgba(0,0,0,.28), rgba(0,0,0,.04) 35%, rgba(255,255,255,.35) 70%, rgba(0,0,0,.18))" }} />
              <div className="absolute inset-0" aria-hidden
                style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)",
                  background: "linear-gradient(100deg, #e8e2ea 0%, #fdfbfc 55%, #efe9f1 100%)" }} />
            </div>
          </>
        )}

        {/* lombada / sombra da dobra */}
        <div className="absolute inset-y-0 pointer-events-none" aria-hidden
          style={{ left: spread ? "calc(50% - 14px)" : 0, width: 28, zIndex: 3,
            background: spread
              ? "linear-gradient(90deg, transparent, rgba(0,0,0,.22) 50%, transparent)"
              : "linear-gradient(90deg, rgba(0,0,0,.20), rgba(0,0,0,.05) 55%, transparent)" }} />
      </div>
    );
  };

  if (isPrivate && !isSuperAdmin) return null;

  const showCoverOnly = locked || (error && !pages[0]) || (!loading && total === 0 && !pages[0]);

  return (
    <>
      {!somenteAberto && (
      <div
        ref={rootRef}
        role="button"
        tabIndex={0}
        aria-label={locked ? `${title} (conteúdo premium)` : `Abrir livrinho: ${title}`}
        onClick={openBook}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openBook();
          }
        }}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onTouchStart={() => setPaused(true)}
        onTouchEnd={() => setPaused(false)}
        className={`group relative block rounded-2xl overflow-hidden cursor-pointer bg-gradient-to-br from-primary/20 to-primary-glow/20 px-3 py-4 ${className}`}
      >
        {showCoverOnly ? (
          <div
            className="relative mx-auto overflow-hidden bg-white"
            style={{ width: "min(100%, 330px)", aspectRatio: `${1 / aspect}`, maxHeight: 470, borderRadius: 14, boxShadow: "0 14px 36px rgba(0,0,0,.28)" }}
          >
            {coverUrl ? (
              <img src={coverUrl} alt={title} className="absolute inset-0 w-full h-full object-cover" />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                <BookOpen className="h-16 w-16 text-primary/50" />
              </div>
            )}
            {locked && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/60 text-white text-xs font-semibold">
                  <Lock className="h-3.5 w-3.5" /> Conteúdo premium
                </span>
              </div>
            )}
          </div>
        ) : (
          renderBook(false)
        )}

        {loading && !locked && (
          <span className="absolute bottom-12 left-3 z-20 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-black/60 text-white text-[11px] font-medium">
            <Loader2 className="h-3 w-3 animate-spin" /> Preparando livrinho…
          </span>
        )}
        {!locked && previewCount > 0 && (
          <span className="absolute top-14 right-3 px-2 py-1 rounded-lg bg-black/55 text-white text-[11px] font-mono">
            {Math.min(index + 1, previewCount)} / {total}
          </span>
        )}
        {!locked && (
          <span className="absolute bottom-3 left-3 px-2 py-1 rounded-lg bg-black/60 text-white text-xs font-medium flex items-center gap-1">
            <BookOpen className="h-3 w-3" /> Toque para ler
          </span>
        )}
        {isSuperAdmin && (
          <span className="absolute top-14 left-3 z-20 flex items-center gap-2">
            {isPrivate && (
              <span className="px-2 py-1 rounded-lg bg-pink-600 text-white text-[11px] font-bold flex items-center gap-1">
                <EyeOff className="h-3 w-3" /> Privado — só você vê
              </span>
            )}
            <button type="button"
              aria-label={isPrivate ? "Tornar visível para as alunas" : "Ocultar das alunas (privado)"}
              title={isPrivate ? "Privado: clique para mostrar" : "Ocultar/Privado: só você vê"}
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); onTogglePrivate?.(!isPrivate); }}
              className="p-2 rounded-full bg-black/55 text-white backdrop-blur-md border border-white/10 hover:bg-black/80 cursor-pointer">
              {isPrivate ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
            {onDelete && !confirmDelete && (
              <button type="button" aria-label="Excluir post/PDF" title="Excluir (pede confirmação)"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); setConfirmDelete(true); }}
                className="p-2 rounded-full bg-black/55 text-white backdrop-blur-md border border-white/10 hover:bg-red-600 cursor-pointer">
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            {onDelete && confirmDelete && (
              <span className="flex items-center gap-1.5 bg-white rounded-full shadow px-2 py-1"
                onClick={(e) => e.stopPropagation()}>
                <span className="text-[11px] font-bold text-red-600">Excluir mesmo?</span>
                <button type="button" className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[11px] font-bold cursor-pointer"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setConfirmDelete(false); onDelete(); }}>
                  Sim, excluir
                </button>
                <button type="button" className="px-2 py-0.5 rounded-full bg-neutral-200 text-neutral-700 text-[11px] font-bold cursor-pointer"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setConfirmDelete(false); }}>
                  Não
                </button>
              </span>
            )}
            {onChangeCover && !capaAberta && (
              <button type="button" aria-label="Capa do post: trocar ou manter" title="Capa: trocar ou manter a atual"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); setCapaAberta(true); }}
                className="p-2 rounded-full bg-black/55 text-white backdrop-blur-md border border-white/10 hover:bg-black/80 cursor-pointer">
                <ImagePlus className="h-4 w-4" />
              </button>
            )}
            {onChangeCover && capaAberta && (
              <span className="flex flex-wrap items-center gap-1.5 bg-white rounded-2xl shadow px-2 py-1.5 max-w-[78vw]"
                onClick={(e) => e.stopPropagation()}>
                <label className="px-2.5 py-1 rounded-full bg-pink-600 text-white text-[11px] font-bold cursor-pointer">
                  Trocar capa
                  <input type="file" accept="image/*" className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      setCapaAberta(false);
                      if (f) onChangeCover(f);
                    }} />
                </label>
                <button type="button" className="px-2.5 py-1 rounded-full bg-neutral-200 text-neutral-700 text-[11px] font-bold cursor-pointer"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setCapaAberta(false); }}>
                  Manter capa atual
                </button>
                {coverUrl && (
                  <button type="button" className="px-2.5 py-1 rounded-full bg-neutral-100 text-neutral-600 text-[11px] font-semibold cursor-pointer"
                    title="Apaga a capa própria e volta a capa do PDF"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); setCapaAberta(false); onChangeCover(null); }}>
                    Usar capa do PDF
                  </button>
                )}
              </span>
            )}
          </span>
        )}
        {!locked && onDownload && (
          <button
            type="button"
            aria-label={`Baixar ${title} em PDF`}
            title="Baixar PDF"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDownload();
            }}
            className="absolute bottom-3 right-3 z-30 p-2 rounded-full bg-black/45 text-white/80 backdrop-blur-md border border-white/10 hover:bg-black/75 hover:text-white transition-colors cursor-pointer"
          >
            <Download className="h-4 w-4" />
          </button>
        )}
      </div>
      )}

      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex flex-col"
            style={{ background: "linear-gradient(135deg,#f2f2f2,#e4e4e4)" }}
            role="dialog" aria-modal="true" aria-label={`Livrinho: ${title}`}
          >
            {/* topo: título na caixinha branca (esq.) · zoom/tela cheia/áudio (dir.) */}
            <div className="flex items-start justify-between gap-3 px-3 pt-3 sm:px-5">
              <p className="bg-white rounded-md shadow-sm px-4 py-3 text-base sm:text-lg text-neutral-800 max-w-[62vw] truncate">
                {title}
              </p>
              <div className="flex items-center gap-1 bg-white rounded-md shadow-sm px-2 py-1.5">
                <button type="button" aria-label={zoom > 1 ? "Diminuir zoom" : "Aumentar zoom"} title="Zoom"
                  onClick={() => setZoom((z) => (z >= 2 ? 1 : z + 0.5))}
                  className="p-2 rounded hover:bg-neutral-100 text-neutral-800 cursor-pointer">
                  {zoom > 1 ? <ZoomOut className="h-6 w-6" /> : <ZoomIn className="h-6 w-6" />}
                </button>
                <button type="button" aria-label="Tela cheia" title="Tela cheia"
                  onClick={toggleFullscreen}
                  className="p-2 rounded hover:bg-neutral-100 text-neutral-800 cursor-pointer">
                  <Maximize className="h-6 w-6" />
                </button>
                <button type="button" aria-label={soundOn ? "Desligar narração" : "Ligar narração"}
                  title={soundOn ? "Narração ligada" : "Narração desligada"}
                  onClick={() => setSoundOn((v) => !v)}
                  className="p-2 rounded hover:bg-neutral-100 text-neutral-800 cursor-pointer">
                  {soundOn ? <Volume2 className="h-6 w-6" /> : <VolumeX className="h-6 w-6" />}
                </button>
                <button type="button" aria-label="Fechar livrinho" title="Fechar (Esc)"
                  onClick={closeBook}
                  className="p-2 rounded hover:bg-neutral-100 text-neutral-800 cursor-pointer">
                  <X className="h-6 w-6" />
                </button>
              </div>
            </div>

            {/* palco: PDF no meio, arrastar com a mãozinha vira a página */}
            <div ref={stageRef}
              className="relative flex-1 flex items-center justify-center px-3 pb-1 min-h-0 overflow-hidden">
              {error || total === 0 ? (
                pdfUrl ? (
                  <iframe src={pdfUrl} title={title}
                    className="w-full h-full max-w-3xl rounded bg-white border-0 shadow" />
                ) : (
                  <p className="text-neutral-600 text-sm">Não foi possível abrir o livrinho.</p>
                )
              ) : (
                renderBook(true)
              )}

              {/* botão baixar ao lado do livro: cópia com marca d'água clarinha */}
              {onDownload && (
                <button type="button" aria-label={`Baixar ${title} em PDF`}
                  title="Baixar PDF (com marca d'água clarinha)"
                  onClick={onDownload}
                  className="absolute right-3 sm:right-6 bottom-16 z-10 flex flex-col items-center gap-1 bg-white rounded-xl shadow-md px-3 py-2.5 text-neutral-800 hover:bg-pink-50 cursor-pointer">
                  <Download className="h-6 w-6 text-pink-600" />
                  <span className="text-[11px] font-semibold">Baixar</span>
                </button>
              )}

              {/* nosso logo/volantinho onde ficava a marca do exemplo */}
              <div className="absolute left-3 sm:left-6 bottom-14 z-10 flex items-center gap-2 pointer-events-none">
                {brandLogoUrl && <img src={brandLogoUrl} alt="" className="h-12 w-12 object-contain" />}
                <span className="leading-tight text-neutral-800">
                  <span className="block font-bold text-sm">CNH</span>
                  <span className="block text-sm">Fora da Caixinha</span>
                </span>
              </div>
            </div>

            {/* embaixo: setinhas + barrinha de progresso + contador */}
            <div className="flex items-center justify-center gap-3 px-4 pb-5 pt-1">
              <button type="button" aria-label="Página anterior" onClick={prev}
                disabled={index <= 0}
                className="p-2.5 rounded-full bg-white shadow text-neutral-800 hover:bg-pink-50 disabled:opacity-35 disabled:pointer-events-none cursor-pointer">
                <ChevronLeft className="h-6 w-6" />
              </button>
              <div className="w-[min(46vw,520px)]">
                <div className="h-1.5 rounded-full bg-neutral-300 overflow-hidden" aria-hidden>
                  <div className="h-full rounded-full bg-neutral-600 transition-all duration-300"
                    style={{ width: total > 0 ? `${((index + 1) / total) * 100}%` : "0%" }} />
                </div>
              </div>
              <button type="button" aria-label="Próxima página" onClick={next}
                disabled={index >= total - 1}
                className="p-2.5 rounded-full bg-white shadow text-neutral-800 hover:bg-pink-50 disabled:opacity-35 disabled:pointer-events-none cursor-pointer">
                <ChevronRight className="h-6 w-6" />
              </button>
              {total > 0 && (
                <span className="text-sm font-mono text-neutral-600">{index + 1} / {total}</span>
              )}
            </div>
            <p className="pb-3 -mt-3 text-center text-[11px] text-neutral-500">
              Arraste com a mãozinha para virar · ← → também vira · Esc fecha
            </p>
          </div>,
          document.body,
        )}
    </>
  );
}
