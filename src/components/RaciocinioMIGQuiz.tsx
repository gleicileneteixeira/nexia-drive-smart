import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Check,
  X,
  ImageOff,
  Timer,
  Lightbulb,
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
  const [zoomed, setZoomed] = useState(false);
  const [showDica, setShowDica] = useState(false);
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
    setZoomed(false);
    setShowDica(false);
  }, [index]);

  // Teclas A–D respondem na janela grande (sem atrapalhar o campo de página)
  useEffect(() => {
    if (!fullscreen || finished) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if ((e.key === "Enter" || e.key === "ArrowRight") && answered) {
        e.preventDefault();
        next();
        return;
      }
      const letter = e.key.toUpperCase();
      if ((OPTIONS as string[]).includes(letter)) setAnswer(letter as Answer);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullscreen, finished, answered, q.id]);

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
    <div className={fullscreen ? "relative flex h-full min-h-0 flex-col gap-2" : "space-y-4"}>
      {/* Progress + timer */}
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">{q.title}</span>
        <span className="flex items-center gap-2">
          {showFeedback && q.dica && (
            <button
              type="button"
              onClick={() => setShowDica((s) => !s)}
              aria-label={showDica ? "Esconder a dica" : "Ver a dica de como achar a resposta"}
              title="Dica: como entender e achar a resposta"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-all active:scale-95 ${
                showDica
                  ? "border-amber-400 bg-amber-400/25 text-amber-500 shadow-[0_0_16px_rgba(251,191,36,0.55)]"
                  : "border-amber-400/50 bg-amber-400/10 text-amber-500 hover:bg-amber-400/20"
              }`}
            >
              <Lightbulb className="h-4 w-4" />
              Dica
            </button>
          )}
          <span>
            {index + 1} / {total}
          </span>
        </span>
      </div>
      <div className={`${fullscreen ? "h-1.5" : "h-2"} w-full rounded-full bg-secondary overflow-hidden`}>
        <motion.div
          className="h-full gradient-primary"
          initial={false}
          animate={{ width: `${((index + 1) / total) * 100}%` }}
          transition={{ type: "spring", stiffness: 200, damping: 25 }}
        />
      </div>
      {!isAdminPreview && (
        <div className="flex items-center justify-end gap-1.5 text-xs font-semibold">
          <Timer
            className={`h-4 w-4 ${
              timeLeft <= 10 ? "text-destructive animate-pulse" : "text-primary"
            }`}
          />
          <span
            className={`font-display font-bold ${
              timeLeft <= 10 ? "text-destructive" : "text-foreground"
            }`}
          >
            {timeLeft}s
          </span>
        </div>
      )}

      {/* Image com animação de virada de página */}
      <AnimatePresence mode="wait">
        <motion.div
          key={q.id}
          initial={{ opacity: 0, x: 48, rotateY: 12 }}
          animate={{ opacity: 1, x: 0, rotateY: 0 }}
          exit={{ opacity: 0, x: -48, rotateY: -12 }}
          transition={{ duration: 0.35, ease: "easeInOut" }}
          className={`glass rounded-3xl shadow-card [transform-style:preserve-3d] ${
            fullscreen ? "flex min-h-0 flex-1 overflow-hidden p-1" : "p-4"
          }`}
          style={{ perspective: 1000 }}
          onClick={fullscreen ? () => setZoomed((z) => !z) : undefined}
          title={fullscreen ? (zoomed ? "Clique para voltar ao tamanho normal" : "Clique para ampliar a imagem") : undefined}
        >
          <MIGImage url={q.imageUrl} title={q.title} fill={fullscreen} zoomed={zoomed} />
        </motion.div>
      </AnimatePresence>

      {/* Options — na janela grande, A–D enfileiradas numa linha só */}
      <div className={fullscreen ? "grid grid-cols-4 gap-2 sm:gap-3" : "grid grid-cols-2 gap-3"}>
        {OPTIONS.map((opt) => {
          const isSelected = selected === opt;
          let cls = fullscreen
            ? "border-2 border-border bg-secondary hover:border-primary/60"
            : "border-border/30 bg-white/5 hover:bg-white/10 hover:border-primary/40";
          if (answered) {
            if (showFeedback) {
              const isCorrect = q.correctAnswer === opt;
              if (isCorrect)
                // Correta em verde SÓLIDO e bem destacado: na live o
                // verde clarinho (bg-success/20) sumia no recorte.
                cls =
                  "border-4 border-[#15803d] bg-[#16a34a] text-white scale-[1.03] z-10 shadow-[0_0_0_4px_rgba(34,197,94,0.45),0_0_32px_rgba(34,197,94,0.85)]";
              else if (isSelected)
                cls =
                  "border-4 border-[#b91c1c] bg-[#dc2626] text-white scale-[1.03] z-10 shadow-[0_0_0_4px_rgba(220,38,38,0.4),0_0_32px_rgba(220,38,38,0.75)]";
              else cls = "border-border/20 bg-white/5 opacity-60";
            } else {
              if (isSelected) cls = "border-primary bg-white/10";
              else cls = "border-border/20 bg-white/5 opacity-60";
            }
          }
          return (
            <button
              key={opt}
              onClick={() => setAnswer(opt)}
              disabled={answered}
              className={`flex items-center gap-2 sm:gap-3 rounded-2xl border transition-all active:scale-95 ${
                fullscreen ? "justify-center px-2 py-4 sm:px-4" : "px-4 py-4"
              } ${cls}`}
            >
              <span
                className={`shrink-0 rounded-lg flex items-center justify-center font-display font-bold ${
                  answered && showFeedback && q.correctAnswer === opt
                    ? "bg-white text-[#15803d]"
                    : answered && showFeedback && isSelected
                      ? "bg-white text-[#b91c1c]"
                      : "bg-black/30"
                } ${fullscreen ? "w-14 h-14 text-3xl" : "w-8 h-8"}`}
              >
                {opt}
              </span>
              <span className={`font-bold ${fullscreen ? "text-lg md:text-xl" : "text-sm"}`}>
                Alternativa {opt}
              </span>
              {answered && showFeedback && q.correctAnswer === opt && (
                <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-black uppercase tracking-wide text-[#15803d]">
                  <Check className="h-4 w-4" strokeWidth={3.5} aria-hidden="true" />
                  Correta
                </span>
              )}
              {answered && showFeedback && isSelected && q.correctAnswer !== opt && (
                <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-black uppercase tracking-wide text-[#b91c1c]">
                  <X className="h-4 w-4" strokeWidth={3.5} aria-hidden="true" />
                  Errada
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Dica da lampadazinha — ensina como achar, sem entregar a letra */}
      {showDica && q.dica && (
        <div
          className={`rounded-2xl border border-amber-400/50 bg-amber-400/10 p-3 text-left text-sm ${
            fullscreen
              ? "absolute inset-x-3 bottom-28 z-10 mx-auto max-w-xl bg-background/95 shadow-2xl backdrop-blur"
              : ""
          }`}
        >
          <p className="flex items-center gap-1.5 text-xs font-bold text-amber-500">
            <Lightbulb className="h-4 w-4" /> Dica de como achar
          </p>
          <p className="mt-1 text-foreground">{q.dica}</p>
        </div>
      )}

      {/* Feedback — verde/vermelho + explicação (treino e admin/live) */}
      {answered && showFeedback && (
        <div
          className={`rounded-2xl p-3 text-center text-xs font-semibold border ${
            fullscreen
              ? "pointer-events-none absolute inset-x-3 bottom-28 z-10 mx-auto max-w-xl bg-background/95 shadow-2xl backdrop-blur"
              : ""
          } ${
            selected === q.correctAnswer
              ? "border-2 border-[#16a34a] bg-[#16a34a]/15 text-[#15803d]"
              : "border-2 border-[#dc2626] bg-[#dc2626]/12 text-[#b91c1c]"
          }`}
        >
          {selected === q.correctAnswer ? (
            "✓ Resposta correta!"
          ) : (
            <>
              ✗ Gabarito:{" "}
              <span className="inline-flex items-center gap-1 rounded-full bg-[#16a34a] px-2 py-0.5 font-black text-white">
                <Check className="h-3.5 w-3.5" strokeWidth={3.5} aria-hidden="true" />
                Alternativa {q.correctAnswer}
              </span>
            </>
          )}
          <p className="mt-1 text-sm font-medium leading-relaxed text-foreground">
            {q.justification ??
              "No Teste de Atenção Concentrada, observe a relação lógica entre as figuras para identificar o padrão correto."}
          </p>
        </div>
      )}

      {/* Navegação: admin tem input de página e botão Próxima (ritmo da live) */}
      <div className="flex items-center justify-between gap-3 pt-1">
        {isAdminPreview ? (
          <>
            <button
              onClick={prev}
              disabled={index === 0}
              className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl glass text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ArrowLeft className="h-4 w-4" /> Anterior
            </button>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Ir p/</span>
              <input
                type="number"
                min={1}
                max={total}
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && pageInput) goToPage(Number(pageInput));
                }}
                onBlur={() => { if (pageInput) goToPage(Number(pageInput)); }}
                placeholder="#"
                className="w-14 h-9 rounded-lg border border-border/30 bg-white/5 text-center text-xs font-semibold text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <span className="text-xs text-muted-foreground">/ {total}</span>
            </div>
            {isLast && answered && (
              <button
                onClick={() => { setFinished(true); onFinishRef.current(); }}
                className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl gradient-primary text-primary-foreground text-xs font-semibold shadow-glow active:scale-95 transition-transform"
              >
                Ver Resultado
              </button>
            )}
            {!isLast && (
              <button
                onClick={next}
                disabled={!answered}
                className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl gradient-primary text-primary-foreground text-xs font-semibold shadow-glow active:scale-95 transition-transform disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Próxima <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </>
        ) : (
          <>
            <button
              onClick={prev}
              disabled={index === 0}
              className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl glass text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ArrowLeft className="h-4 w-4" /> Anterior
            </button>
            <button
              onClick={next}
              disabled={!answered}
              className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl gradient-primary text-primary-foreground text-xs font-semibold shadow-glow active:scale-95 transition-transform disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isLast ? "Ver Resultado" : "Próxima ➔"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      {!fullscreen && (
        <p className="text-center text-[10px] text-muted-foreground">
          {isAdminPreview
            ? "Clique na resposta para ver o gabarito. Ele fica na tela até você clicar em Próxima. A lampadazinha mostra a dica de como achar."
            : mode === "treino"
              ? "Não achou? Toca na lampadazinha que a dica te ensina como achar. Ao responder, você vê na hora se acertou e o porquê."
              : "Respondeu, você vê na hora: verde se acertou, vermelho se errou, com a explicação do porquê."}
        </p>
      )}
    </div>
  );
}

// ===================== IMAGE =====================
function MIGImage({
  url,
  title,
  fill = false,
  zoomed = false,
}: {
  url: string;
  title: string;
  fill?: boolean;
  zoomed?: boolean;
}) {
  const [errored, setErrored] = useState(false);
  if (errored) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 text-muted-foreground ${
          fill ? "h-full w-full" : "py-16"
        }`}
      >
        <ImageOff className="h-10 w-10" />
        <p className="text-xs">Não foi possível carregar a imagem de “{title}”.</p>
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={title}
      loading="lazy"
      onError={() => setErrored(true)}
      className={
        fill
          ? `h-full w-full min-h-0 object-contain rounded-2xl bg-black/30 transition-transform duration-300 ${
              zoomed ? "scale-[1.7] cursor-zoom-out" : "cursor-zoom-in"
            }`
          : "w-full max-h-[60vh] object-contain rounded-2xl bg-black/30"
      }
    />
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
