import { useEffect, useMemo, useRef, useState, type ReactNode, type TouchEvent as ReactTouchEvent } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  RotateCcw,
  Check,
  X,
  ImageOff,
  Timer,
  Lightbulb,
  Search,
} from "lucide-react";
import { type MIGQuestion } from "@/data/raciocinioLogicoMIG";

type Answer = "A" | "B" | "C" | "D";
const OPTIONS: Answer[] = ["A", "B", "C", "D"];
const PASSING_SCORE = 20; // mínimo de 20 acertos (de 28) para aprovação no MIG

export function RaciocinioMIGQuiz({
  mode,
  questions,
  timeLimit = 300,
  onFinish,
  onHub,
  isAdminPreview = false,
  fullscreen = false,
  headerStart,
  headerEnd,
}: {
  mode: "treino" | "prova";
  questions: MIGQuestion[];
  timeLimit?: number;
  onFinish: () => void;
  onHub: () => void;
  isAdminPreview?: boolean;
  /** Janela grande (modal do admin): imagem ocupa todo o espaço livre e
   *  as alternativas A–D ficam enfileiradas numa linha só. */
  fullscreen?: boolean;
  /** Ícones da tela mãe (voltar/áudio) na MESMA linha do título:
      no celular o topo inteiro é uma linha só, sem "Níveis". */
  headerStart?: ReactNode;
  headerEnd?: ReactNode;
}) {
  const STORAGE_KEY = `mig_session_${mode}`;

  const restoreSession = () => {
    if (isAdminPreview) return null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw) as {
        index: number;
        answers: Record<number, Answer>;
        timeLeft: number;
      };
      if (typeof s?.index !== "number" || typeof s?.answers !== "object") return null;
      return s;
    } catch {
      return null;
    }
  };

  const savedSession = restoreSession();

  const [index, setIndex] = useState(
    savedSession ? Math.min(savedSession.index, questions.length - 1) : 0,
  );
  const [answers, setAnswers] = useState<Record<number, Answer>>(
    savedSession ? (savedSession.answers as Record<number, Answer>) : {},
  );
  const [finished, setFinished] = useState(false);
  const [timeLeft, setTimeLeft] = useState(
    savedSession ? savedSession.timeLeft : timeLimit,
  );
  const [pageInput, setPageInput] = useState("");
  const [showDica, setShowDica] = useState(false);
  const [showResposta, setShowResposta] = useState(false);
  const toqueDeslizeRef = useRef<{ x: number; y: number; quando: number } | null>(null);
  const suprimirCliqueAteRef = useRef(0);
  // Aluna, treino e super admin: respondeu, vê na hora.
  // Acertou = verde sólido + explicação. Errou = vermelho sólido na
  // escolhida, verde sólido na correta + explicação do porquê.
  const showFeedback = true;

  // Persiste o progresso para retomada após troca de aba/navegação
  useEffect(() => {
    if (isAdminPreview || finished) {
      if (!isAdminPreview) localStorage.removeItem(STORAGE_KEY);
      return;
    }
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ index, answers, timeLeft }),
    );
  }, [index, answers, timeLeft, finished, isAdminPreview, STORAGE_KEY]);

  const q = questions[index];
  const total = questions.length;
  const selected = answers[q.id];
  const isLast = index === total - 1;
  const answered = !!selected;

  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  // Cronômetro global de prova (desativado no modo admin de divulgação)
  useEffect(() => {
    if (finished || isAdminPreview) return;
    if (timeLeft <= 0) {
      setFinished(true);
      onFinishRef.current();
      return;
    }
    const id = setTimeout(
      () => setTimeLeft((t) => Math.max(0, t - 1)),
      1000,
    );
    return () => clearTimeout(id);
  }, [timeLeft, finished, isAdminPreview, onFinishRef]);

  const setAnswer = (a: Answer) => {
    if (answered) return;
    setAnswers((prev) => ({ ...prev, [q.id]: a }));
    // No preview do admin (live) NÃO avança sozinho: o gabarito fica na
    // tela até ela clicar em Próxima (ou apertar Enter/seta), para dar
    // tempo de todo mundo ver a resposta.
  };

  const next = () => {
    if (isLast) {
      setFinished(true);
      onFinishRef.current();
      return;
    }
    setIndex((i) => Math.min(total - 1, i + 1));
  };

  const prev = () => setIndex((i) => Math.max(0, i - 1));

  const goToPage = (num: number) => {
    const n = Math.max(1, Math.min(total, num));
    setIndex(n - 1);
    setPageInput("");
  };

  const restart = () => {
    setAnswers({});
    setIndex(0);
    setFinished(false);
    setTimeLeft(timeLimit);
  };

  useEffect(() => {
    setShowDica(false);
    setShowResposta(false);
  }, [index]);

  // Teclado: ← volta, → avança (só depois de responder, igual ao ›),
  // Enter avança e A–D respondem na janela grande. Digitando no campo
  // de página ou com Ctrl/Alt/Cmd: nada acontece.
  useEffect(() => {
    if (finished) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (e.key === "ArrowLeft" && index > 0) { e.preventDefault(); prev(); return; }
      if ((e.key === "Enter" || e.key === "ArrowRight") && answered) {
        e.preventDefault();
        if (isAdminPreview && isLast) { setFinished(true); onFinishRef.current(); return; }
        next();
        return;
      }
      if (!fullscreen) return;
      const letter = e.key.toUpperCase();
      if ((OPTIONS as string[]).includes(letter)) setAnswer(letter as Answer);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullscreen, finished, answered, index, isAdminPreview, isLast, q.id]);

  // Deslize horizontal no celular: só bem de lado (>=64px e o dobro do
  // vertical); clique suprimido p/ não marcar quadradinho sem querer.
  const deslizeInicio = (e: ReactTouchEvent) => {
    if (e.touches.length !== 1) { toqueDeslizeRef.current = null; return; }
    const t = e.target as HTMLElement | null;
    if (t && t.closest('input, textarea, select, [contenteditable="true"], [data-sem-deslize]')) { toqueDeslizeRef.current = null; return; }
    const toque = e.touches[0];
    toqueDeslizeRef.current = { x: toque.clientX, y: toque.clientY, quando: Date.now() };
  };
  const deslizeFim = (e: ReactTouchEvent) => {
    const inicio = toqueDeslizeRef.current;
    toqueDeslizeRef.current = null;
    if (!inicio || e.changedTouches.length !== 1 || finished) return;
    const toque = e.changedTouches[0];
    const dx = toque.clientX - inicio.x;
    const dy = toque.clientY - inicio.y;
    if (Date.now() - inicio.quando > 700) return;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 2) return;
    suprimirCliqueAteRef.current = Date.now() + 350;
    if (dx < 0 && answered) {
      if (isAdminPreview && isLast) { setFinished(true); onFinishRef.current(); return; }
      next();
    }
    if (dx > 0 && index > 0) prev();
  };
  const cliqueAposDeslize = (e: { preventDefault: () => void; stopPropagation: () => void }) => {
    if (Date.now() < suprimirCliqueAteRef.current) { e.preventDefault(); e.stopPropagation(); }
  };

  if (finished) {
    return (
      <div className={fullscreen ? "h-full overflow-y-auto pr-1" : undefined}>
        <ResultView
          mode={mode}
          questions={questions}
          answers={answers}
          onRestart={restart}
          onHub={onHub}
        />
      </div>
    );
  }

  return (
    <div className={fullscreen ? "relative flex h-full min-h-0 flex-col" : "relative flex h-[calc(100dvh-6.75rem)] min-h-[460px] flex-col sm:h-[calc(100dvh-8.25rem)] sm:min-h-[520px]"}>
      {/* Sem topo: o número da questão já está na folhinha desenhada,
          então saíram "Questão X" e "X/28" e a linha que eles ocupavam.
          Ícones compactos flutuando nos cantos, sem roubar altura da
          imagem: voltar à esquerda; dica/tempo/áudio à direita. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-2 p-1.5 text-xs text-muted-foreground [&>*]:pointer-events-auto">
        {headerStart ?? <span />}
        <span className="flex items-center gap-1.5">
          {showFeedback && q.dica && (
            <button
              type="button"
              onClick={() => setShowDica((s) => !s)}
              aria-label={showDica ? "Esconder a dica" : "Ver a dica de como achar a resposta"}
              title="Dica: como entender e achar a resposta"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-all active:scale-95 ${
                showDica
                  ? "border-amber-400 bg-amber-400/25 text-amber-500 shadow-[0_0_16px_rgba(251,191,36,0.55)]"
                  : "border-amber-400/50 bg-amber-400/10 text-amber-500 hover:bg-amber-400/20"
              }`}
            >
              <Lightbulb className="h-4 w-4" />
            </button>
          )}
          {!isAdminPreview && (
            <span className="inline-flex h-8 items-center gap-1 rounded-full bg-background/70 px-2 font-semibold backdrop-blur" title="Tempo restante">
              <Timer className={`h-4 w-4 ${timeLeft <= 10 ? "text-destructive animate-pulse" : "text-primary"}`} />
              <span className={`font-display font-bold ${timeLeft <= 10 ? "text-destructive" : "text-foreground"}`}>{timeLeft}s</span>
            </span>
          )}
          {isAdminPreview && (
            <span className="hidden items-center sm:flex" title="Ir para a questão">
              <input type="number" min={1} max={total} value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && pageInput) goToPage(Number(pageInput)); }}
                onBlur={() => { if (pageInput) goToPage(Number(pageInput)); }}
                placeholder="#" aria-label="Ir para a questão número"
                className="h-8 w-11 rounded-full border border-border/30 bg-background/70 text-center text-xs font-semibold text-foreground backdrop-blur placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary" />
            </span>
          )}
          {headerEnd}
        </span>
      </div>
      {/* Progresso fininho colado na borda de cima, sem ocupar altura */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[3px] w-full overflow-hidden bg-secondary/60">
        <motion.div
          className="h-full gradient-primary"
          initial={false}
          animate={{ width: `${((index + 1) / total) * 100}%` }}
          transition={{ type: "spring", stiffness: 200, damping: 25 }}
        />
      </div>

      {/* Palco: imagem nova grande no centro aproveitando a altura,
          setinhas nas laterais e resposta clicando no próprio
          quadradinho A–D desenhado (sem bolinhas embaixo).
          Coordenadas % valem para as imagens desenho-limpo 1080x1500
          (alternativas 2x2 na parte de baixo); trocar imageUrl junto. */}
      <div onTouchStart={deslizeInicio} onTouchEnd={deslizeFim} onTouchCancel={() => { toqueDeslizeRef.current = null; }} onClickCapture={cliqueAposDeslize} className="relative flex min-h-0 flex-1 items-center justify-center">
        <button type="button" onClick={prev} disabled={index === 0}
          aria-label="Questão anterior" title="Questão anterior (seta ← do teclado)"
          className="absolute left-0 top-1/2 z-20 flex h-14 w-10 -translate-y-1/2 items-center justify-center rounded-full glass text-4xl font-black leading-none transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 sm:h-16 sm:w-12">
          ‹
        </button>
        <AnimatePresence mode="wait">
          <motion.div key={q.id}
            initial={{ opacity: 0, x: 48 }} animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -48 }} transition={{ duration: 0.3, ease: "easeInOut" }}
            className="relative h-full max-w-[calc(100%-1rem)] sm:max-w-[calc(100%-7rem)]">
            <MIGImage url={q.imageUrl} title={q.title} />
            {OPTIONS.map((opt) => {
              const isSelected = selected === opt;
              const isCorrect = q.correctAnswer === opt;
              const centro = (q.centros ?? {
                A: { x: 34.25, y: 68 }, B: { x: 65.25, y: 68 },
                C: { x: 34.25, y: 89 }, D: { x: 65.25, y: 89 },
              })[opt];
              const pos = { left: `${centro.x - 13.75}%`, top: `${centro.y - 9.5}%` };
              let ring = "hover:ring-4 hover:ring-pink-400/70 focus-visible:ring-4 focus-visible:ring-pink-500";
              if (answered && isCorrect) ring = "ring-4 ring-[#16a34a] shadow-[0_0_24px_rgba(34,197,94,0.8)]";
              else if (answered && isSelected) ring = "ring-4 ring-[#dc2626] shadow-[0_0_24px_rgba(220,38,38,0.7)]";
              else if (answered) ring = "opacity-60";
              return (
                <button key={opt} type="button" onClick={() => setAnswer(opt)} disabled={answered}
                  aria-label={`Alternativa ${opt}${answered && isCorrect ? ", resposta correta" : answered && isSelected ? ", sua resposta, errada" : ""}`}
                  title={`Alternativa ${opt}`}
                  style={pos}
                  className={`absolute h-[19%] w-[27.5%] rounded-2xl transition-all active:scale-[0.98] ${ring}`}>
                  {answered && isCorrect && (
                    <span className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-[#16a34a] text-white shadow">
                      <Check className="h-4 w-4" strokeWidth={3.5} aria-hidden="true" />
                    </span>
                  )}
                  {answered && isSelected && !isCorrect && (
                    <span className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-[#dc2626] text-white shadow">
                      <X className="h-4 w-4" strokeWidth={3.5} aria-hidden="true" />
                    </span>
                  )}
                </button>
              );
            })}
            {/* O "?" fica no lugar até responder. Depois de marcar,
                certa ou errada, a figura da alternativa correta
                PREENCHE o quadradinho do "?" para o padrão aparecer
                completo na matriz. O recorte vem da própria imagem
                desenho-limpo (interior do quadradinho correto, sem
                letra/borda). Posição padrão = meio de cima (Q17);
                questão com "?" em outro lugar passa `interrogacao`
                ({left, top, width?, height?} em %, left/top = centro)
                nos dados. */}
            {answered && showFeedback && (() => {
              const celula = (q as { interrogacao?: { left: number; top: number; width?: number; height?: number } }).interrogacao;
              // Medidas do desenho-limpo 1080×1500: célula da matriz
              // 272×300px. Não esticar o recorte da alternativa até
              // preencher essa célula: isso deixava a figura correta
              // maior que as demais. A mesma figura mede cerca de
              // 94px nas alternativas e 100px na matriz; por isso a
              // imagem inteira entra só com escala uniforme de 1,06,
              // sem deformar, centrada no quadradinho do "?".
              const largura = celula?.width ?? 25.19;
              const altura = celula?.height ?? 20;
              const escalaFigura = 1.06;
              const centroAlternativa = (q.centros ?? {
                A: { x: 35.14, y: 67.23 },
                B: { x: 64.77, y: 67.3 },
                C: { x: 35.14, y: 86.77 },
                D: { x: 64.77, y: 86.7 },
              })[q.correctAnswer];
              // Só o interior do quadradinho correto, sem letra nem
              // borda da alternativa vazando para dentro do "?".
              const recorte = {
                x: centroAlternativa.x - 10.1,
                y: centroAlternativa.y - 7.4,
                w: 20.2,
                h: 14.8,
              };
              return (
                <motion.div
                  role="img"
                  aria-label={`Quadradinho completado com a figura da alternativa correta ${q.correctAnswer}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.35, ease: "easeOut" }}
                  style={{
                    left: `${(celula?.left ?? 49.95) - largura / 2}%`,
                    top: `${(celula?.top ?? 21.17) - altura / 2}%`,
                    width: `${largura}%`,
                    height: `${altura}%`,
                  }}
                  className="pointer-events-none absolute z-10 overflow-hidden rounded-2xl bg-white ring-4 ring-[#16a34a] shadow-[0_0_24px_rgba(34,197,94,0.55)]"
                >
                  <div
                    aria-hidden="true"
                    style={{
                      width: `${(recorte.w * escalaFigura * 100) / largura}%`,
                      height: `${(recorte.h * escalaFigura * 100) / altura}%`,
                    }}
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden bg-white"
                  >
                    <img
                      src={q.imageUrl}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                      style={{
                        width: `${10000 / recorte.w}%`,
                        maxWidth: "none",
                        left: `${(-recorte.x / recorte.w) * 100}%`,
                        top: `${(-recorte.y / recorte.h) * 100}%`,
                      }}
                      className="absolute h-auto select-none"
                    />
                  </div>
                </motion.div>
              );
            })()}
            {/* A lupa NÃO fica no "?" (ali entra a figura correta):
                ela flutua no canto de baixo, fora das alternativas.
                Nada abre sozinho; clicou, abre a explicação. */}
            {answered && showFeedback && !showResposta && (
              <button type="button" onClick={() => setShowResposta(true)}
                aria-label="Ver a explicação da resposta" title="Ver a explicação"
                className="absolute bottom-1 right-1 z-20 grid h-11 w-11 place-items-center rounded-full bg-pink-600 text-white shadow-[0_0_0_5px_rgba(219,39,119,0.25),0_10px_30px_rgba(219,39,119,0.55)] transition-all hover:scale-105 active:scale-95 sm:h-12 sm:w-12">
                <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-full bg-pink-500/40" />
                <Search className="relative h-5 w-5 sm:h-6 sm:w-6" strokeWidth={2.75} aria-hidden="true" />
              </button>
            )}
          </motion.div>
        </AnimatePresence>
        <button type="button"
          onClick={() => { if (isAdminPreview && isLast) { setFinished(true); onFinishRef.current(); return; } next(); }}
          disabled={!answered}
          aria-label={isLast ? "Ver resultado" : "Próxima questão"}
          title={isLast ? "Ver resultado (seta → do teclado)" : "Próxima questão (seta → do teclado)"}
          className="absolute right-0 top-1/2 z-20 flex h-14 w-10 -translate-y-1/2 items-center justify-center rounded-full gradient-primary text-4xl font-black leading-none text-primary-foreground shadow-glow transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 sm:h-16 sm:w-12">
          ›
        </button>
      </div>

      {/* Dica da lampadazinha — ensina como achar, sem entregar a letra */}
      {showDica && q.dica && (
        <div
          className={`rounded-2xl border border-amber-400/50 bg-amber-400/10 p-3 text-left text-sm ${
            "absolute inset-x-3 top-12 z-30 mx-auto max-w-xl bg-background/95 shadow-2xl backdrop-blur"
          }`}
        >
          <p className="flex items-center gap-1.5 text-xs font-bold text-amber-500">
            <Lightbulb className="h-4 w-4" /> Dica de como achar
          </p>
          <p className="mt-1 text-foreground">{q.dica}</p>
        </div>
      )}

      {/* Explicação em janelinha sobre a imagem, só quando clica na
          lupa do canto depois de responder. Fechar no × volta para a
          imagem marcada; ‹ volta e › avança aqui dentro também. */}
      {answered && showFeedback && showResposta && (
        <div
          role="dialog" aria-label="Resposta da questão" data-sem-deslize
          className={`absolute left-1/2 top-1/2 z-40 max-h-[70dvh] w-[min(24rem,calc(100%-1rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border-2 p-3 text-left text-xs font-semibold shadow-2xl backdrop-blur sm:right-14 ${
            selected === q.correctAnswer
              ? "border-[#16a34a] bg-background/95 text-[#15803d]"
              : "border-[#dc2626] bg-background/95 text-[#b91c1c]"
          }`}
        >
          <div className="flex items-center gap-1.5">
            <span className="min-w-0 flex-1 truncate">
              {selected === q.correctAnswer ? "✓ Resposta correta!" : <>✗ Gabarito: <span className="inline-flex items-center gap-1 rounded-full bg-[#16a34a] px-2 py-0.5 font-black text-white"><Check className="h-3.5 w-3.5" strokeWidth={3.5} aria-hidden="true" />Alternativa {q.correctAnswer}</span></>}
            </span>
            <button type="button" onClick={prev} disabled={index === 0} aria-label="Questão anterior" title="Voltar (seta ←)" className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border bg-background text-lg font-black text-foreground transition hover:border-pink-400 disabled:opacity-40">‹</button>
            <button type="button" onClick={() => { if (isAdminPreview && isLast) { setFinished(true); onFinishRef.current(); return; } next(); }} aria-label={isLast ? "Ver resultado" : "Próxima questão"} title="Próxima (seta →)" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-pink-600 text-lg font-black text-white transition hover:bg-pink-700">›</button>
            <button type="button" onClick={() => setShowResposta(false)} aria-label="Fechar resposta" title="Fechar" className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border bg-background text-foreground transition hover:border-pink-400"><X className="h-4 w-4" aria-hidden="true" /></button>
          </div>
          <p className="mt-1.5 text-sm font-medium leading-relaxed text-foreground">
            {q.justification ??
              "No Teste de Atenção Concentrada, observe a relação lógica entre as figuras para identificar o padrão correto."}
          </p>
        </div>
      )}

    </div>
  );
}

// ===================== IMAGE =====================
function MIGImage({ url, title }: { url: string; title: string }) {
  const [errored, setErrored] = useState(false);
  if (errored) {
    return (
      <div className="flex h-full w-[min(72dvh,92vw)] flex-col items-center justify-center gap-2 rounded-3xl bg-white text-muted-foreground">
        <ImageOff className="h-10 w-10" />
        <p className="px-4 text-center text-xs">Não foi possível carregar a imagem de “{title}”.</p>
      </div>
    );
  }
  return (
    <img src={url} alt={title} loading="lazy" onError={() => setErrored(true)}
      className="h-full w-auto max-w-full rounded-[1.4rem] bg-white object-contain shadow-card" />
  );
}

// ===================== RESULT =====================
function ResultView({
  mode,
  questions,
  answers,
  onRestart,
  onHub,
}: {
  mode: "treino" | "prova";
  questions: MIGQuestion[];
  answers: Record<number, Answer>;
  onRestart: () => void;
  onHub: () => void;
}) {
  const official = useMemo(
    () => questions.filter((q) => !q.isExample),
    [questions],
  );
  const officialTotal = official.length;
  const officialCorrect = official.filter(
    (q) => answers[q.id] === q.correctAnswer,
  ).length;
  const pct =
    officialTotal > 0
      ? Math.round((officialCorrect / officialTotal) * 100)
      : 0;
  const passMin = PASSING_SCORE;
  const isPassed = officialCorrect >= passMin;

  return (
    <div className="space-y-5">
      <div className="glass rounded-3xl p-6 md:p-8 shadow-card text-center">
        <div className="w-16 h-16 mx-auto rounded-full bg-primary/20 flex items-center justify-center text-3xl mb-3 shadow-glow">
          🏆
        </div>
        <div
          className={`text-4xl font-display font-black mt-2 ${
            isPassed ? "text-success" : "text-destructive"
          }`}
        >
          {isPassed ? "Aprovado! 🎉" : "Reprovado ❌"}
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          {mode === "prova"
            ? "Prova Oficial MIG concluída."
            : "Treino concluído."}
        </p>
        <p className="text-4xl font-display font-black gradient-text mt-4">
          {officialCorrect}
          <span className="text-xl opacity-70">/{officialTotal}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          Acertos em questões oficiais ({pct}%) · mínimo p/ aprovação: {passMin} acertos
        </p>
      </div>

      {/* Relatório detalhado */}
      <div className="glass rounded-3xl p-4 md:p-6 shadow-card">
        <h3 className="font-display font-bold text-sm mb-3">Relatório de Respostas</h3>
        <div className="space-y-2">
          {questions.map((q) => {
            const userAnswer = answers[q.id];
            const isCorrect = userAnswer === q.correctAnswer;
            const wasAnswered = !!userAnswer;
            return (
              <div
                key={q.id}
                className={`flex items-center gap-3 p-2 rounded-xl border text-sm ${
                  !wasAnswered
                    ? "border-border/30 bg-white/5"
                    : isCorrect
                      ? "border-2 border-[#16a34a] bg-[#16a34a]/15"
                      : "border-destructive/40 bg-destructive/5"
                }`}
              >
                <img
                  src={q.imageUrl}
                  alt={q.title}
                  className="w-10 h-10 rounded-lg object-cover bg-black/20 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-xs truncate">{q.title}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {wasAnswered
                      ? `Sua: ${userAnswer} · Gabarito: ${q.correctAnswer}`
                      : "Não respondida"}
                  </p>
                  {q.justification && (
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                      💡 {q.justification}
                    </p>
                  )}
                </div>
                <span className={`text-xs font-bold shrink-0 ${!wasAnswered ? "text-muted-foreground" : isCorrect ? "text-success" : "text-destructive"}`}>
                  {!wasAnswered ? "—" : isCorrect ? "✓" : "✗"}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex gap-2 flex-wrap">
        <button
          onClick={onRestart}
          className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl gradient-primary text-primary-foreground font-semibold shadow-glow active:scale-95 transition-transform"
        >
          <RotateCcw className="h-4 w-4" /> Refazer Teste
        </button>
        <button
          onClick={onHub}
          className="px-4 py-3 rounded-xl glass text-xs font-semibold flex items-center gap-2"
        >
          Próximo Teste ➔
        </button>
      </div>
    </div>
  );
}
