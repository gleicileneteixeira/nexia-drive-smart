import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  getQuestionBank,
  shuffleOptions,
  PRE_TESTE_IDS,
  CATEGORY_LABELS,
  INCIDENCE_META,
  type Question,
  type Category,
} from "@/data/questions";
import { PRE_TESTE_TOTAL, PRE_TESTE_PASS_SCORE } from "@/lib/pre-teste";
import { SUPER_ADMIN_EMAIL } from "@/lib/library";
import { useVerComoUsuaria } from "@/lib/ver-como";
import { normalizePhone } from "@/lib/viperconnect";
import { Placa } from "@/components/Placa";
import { OptionImage } from "@/components/OptionImage";
import { VideoExplainerButton } from "@/components/VideoExplainerButton";
import { useAuth } from "@/hooks/use-auth";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  X,
  Lightbulb,
  AlertTriangle,
  Scale,
  Brain,
  RotateCcw,
  ListChecks,
  MessageCircle,
  Loader2,
  ClipboardCheck,
} from "lucide-react";

// Pré-teste por link: banco fixo de 90 questões (PRE_TESTE_IDS), cada tentativa
// sorteia 30 delas, sem repetir. NÃO aparece em nenhum menu, aba ou tela do
// app — só abre quem tem o link com o código certo.
// Regra de resultado: quem abre pelo link NÃO vê o resultado na tela — a tela
// final só avisa que o resultado foi enviado, e o resultado completo (acertos,
// se passou, erradas com as certas) vai só pelo WhatsApp cadastrado.
// EXCEÇÃO: a super admin logada vê o resultado normal na tela ao final
// (acertos, se passou, erradas com as certas), como nos outros simulados,
// sem precisar do WhatsApp. Este componente NÃO usa localStorage nem dispara
// avaliação/popups, para não interferir em nada do simulado real.

const CATEGORY_HOOKS: Record<Category, string> = {
  legislacao: "Pense na sigla CTB → Código de Trânsito Brasileiro: toda regra nasce de um artigo. Ligue a resposta a uma imagem de placa + número do artigo.",
  placas: "Formato + cor = função. Triângulo amarelo → advertência (avisa). Círculo vermelho → proibição (proíbe). Retângulo azul → indicação (informa).",
  "direcao-defensiva": "Regra do 3S: Ver, Prever, Rever. Antes de agir, olhe, imagine o pior cenário e confira de novo. A resposta certa quase sempre é a mais cautelosa.",
  "primeiros-socorros": "Prioridade PAS: Proteger, Avisar, Socorrer — nessa ordem. Nunca movimente vítima com suspeita de fratura na coluna.",
  infracoes: "Ligue à mão: 3 pontos (leve), 4 (média), 5 (grave), 7 (gravíssima). Multiplicador só aparece em gravíssimas 'especiais' (álcool, racha, celular).",
  "meio-ambiente": "Poluir = punir. Fumaça preta, buzina desnecessária e descarte irregular caem como infração ambiental. Associe à imagem de um cano soltando fumaça.",
  mecanica: "Antes de girar a chave, faça o 'ABC': Água (radiador), Bateria e Combustível. Pneu e óleo entram no check semanal.",
  prioridade: "Ordem de prioridade em cruzamento sem sinalização: 1) veículo na rotatória; 2) trilhos (trem/VLT); 3) quem vem pela direita.",
  cidadania: "Cidadania no trânsito: respeite vagas reservadas, pedestres e o direito de todos — quem autoriza é a credencial, não a pressa nem a vaga livre.",
};

function getMemoryHook(q: Question): string {
  if (q.memoryHook) return q.memoryHook;
  if (q.tip) return q.tip;
  return CATEGORY_HOOKS[q.category];
}

/**
 * Sorteia 30 questões do banco do pré-teste, sem repetir e sem cair duas
 * do mesmo `group` (variantes do mesmo fato nunca juntas, igual ao
 * simulado geral). Se o banco um dia ficar pequeno demais para fechar 30
 * respeitando os grupos, completa com as restantes para nunca travar.
 */
function drawPreTeste(): Question[] {
  const byId = new Map(getQuestionBank().map((q) => [q.id, q]));
  const ids = [...PRE_TESTE_IDS];
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const picked: Question[] = [];
  const usedGroups = new Set<string>();
  const skipped: Question[] = [];
  for (const id of ids) {
    if (picked.length >= PRE_TESTE_TOTAL) break;
    const q = byId.get(id);
    if (!q) continue;
    if (q.group && usedGroups.has(q.group)) {
      skipped.push(q);
      continue;
    }
    if (q.group) usedGroups.add(q.group);
    picked.push(q);
  }
  for (const q of skipped) {
    if (picked.length >= PRE_TESTE_TOTAL) break;
    picked.push(q);
  }
  return picked.map(shuffleOptions);
}

function validWhatsApp(raw: string): boolean {
  const d = normalizePhone(raw);
  return d.length === 12 || d.length === 13;
}

type Phase = "intro" | "quiz" | "done";
type SendStatus = "idle" | "sending" | "sent" | "error";

export function SimuladoPreTeste({ codigo }: { codigo: string }) {
  const { user, profile, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const isSuperReal = user?.email === SUPER_ADMIN_EMAIL;
  // Pré-teste Admin x Usuária: Admin (super logada, Ver como Admin) vê o
  // gabarito na hora — é o de live/divulgação. Usuária (aluna pelo link, ou
  // super em Ver como Usuária) só vê o resultado no final, pelo WhatsApp.
  const verComoUsuaria = useVerComoUsuaria(isSuperReal);
  const isSuper = isSuperReal && !verComoUsuaria;

  // Link válido por 24h: a conferência é no servidor (assinatura + prazo).
  const [linkStatus, setLinkStatus] = useState<"checking" | "valid" | "expired" | "invalid" | "sem-acesso">("checking");
  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    (async () => {
      try {
        const { validatePreTesteCodigo } = await import("@/lib/admin-operations.server");
        const res = await validatePreTesteCodigo({ data: { codigo, userId: user?.id ?? null } });
        if (cancelled) return;
        // Link válido mas não pagou (inclui sorteio): tela de pagamento
        // do kit completo, guardando o retorno para cair aqui depois.
        if (res.status === "valid" && !res.acesso) {
          try { sessionStorage.setItem("nexia:retorno_pre_teste", codigo); } catch { /* segue */ }
          navigate({ to: "/checkout", search: { retornoPreTeste: codigo } as any, replace: true });
          return;
        }
        setLinkStatus(res.status);
      } catch {
        if (!cancelled) setLinkStatus("invalid");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [codigo, user?.id, authLoading, navigate]);

  const [phase, setPhase] = useState<Phase>("intro");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [done, setDone] = useState(false);
  const [sendStatus, setSendStatus] = useState<SendStatus>("idle");
  const [sendError, setSendError] = useState("");
  const sendTriedRef = useRef(false);

  // Pré-preenche nome e WhatsApp do perfil, quando logado.
  const prefilledRef = useRef(false);
  useEffect(() => {
    if (prefilledRef.current) return;
    if (profile) {
      prefilledRef.current = true;
      if (profile.display_name) setName(profile.display_name);
      if (profile.phone) setPhone(profile.phone);
    }
  }, [profile]);

  const score = useMemo(
    () =>
      answers.reduce<number>(
        (acc, a, i) => acc + (a !== null && a !== undefined && a === questions[i]?.correctIndex ? 1 : 0),
        0,
      ),
    [answers, questions],
  );
  const answered = answers.reduce<number>((acc, a) => acc + (a !== null && a !== undefined ? 1 : 0), 0);
  const wrongList = useMemo(
    () =>
      questions
        .map((q, i) => ({ q, picked: answers[i] ?? null }))
        .filter(({ q, picked }) => picked !== null && picked !== q.correctIndex)
        .map(({ q, picked }) => ({
          statement: q.statement,
          correct: q.options[q.correctIndex],
          picked: picked !== null ? q.options[picked] : "",
        })),
    [questions, answers],
  );

  function start() {
    setQuestions(drawPreTeste());
    setIndex(0);
    setSelected(null);
    setAnswers([]);
    setDone(false);
    setSendStatus("idle");
    setSendError("");
    sendTriedRef.current = false;
    setPhase("quiz");
  }

  function pick(i: number) {
    if (selected !== null) return;
    setSelected(i);
  }

  function next() {
    const newAnswers = [...answers];
    newAnswers[index] = selected;
    setAnswers(newAnswers);
    setSelected(null);
    if (index + 1 >= questions.length) {
      setDone(true);
      setPhase("done");
    } else {
      setIndex(index + 1);
    }
  }

  function back() {
    if (index > 0) {
      const prev = index - 1;
      setIndex(prev);
      setSelected(answers[prev] ?? null);
    }
  }

  async function sendResult() {
    if (sendTriedRef.current && sendStatus === "sent") return;
    sendTriedRef.current = true;
    setSendStatus("sending");
    setSendError("");
    try {
      const { sendPreTesteResult } = await import("@/lib/admin-operations.server");
      const res = await sendPreTesteResult({
        data: {
          token: codigo,
          to: phone,
          name: name.trim() || "aluno(a)",
          score,
          total: questions.length,
          wrong: wrongList.map((w) => ({ statement: w.statement, correct: w.correct })),
        },
      });
      if (res?.success) {
        setSendStatus("sent");
      } else {
        throw new Error("Falha ao enviar mensagem.");
      }
    } catch (err) {
      setSendStatus("error");
      setSendError(err instanceof Error ? err.message : "Falha ao enviar mensagem.");
    }
  }

  // Aluno: ao terminar, envia o resultado no WhatsApp (uma vez só).
  // Super admin: vê o resultado na tela — não envia WhatsApp.
  useEffect(() => {
    if (phase === "done" && !isSuper && !sendTriedRef.current) {
      sendResult();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, isSuper]);

  if (linkStatus !== "valid") { // sem-acesso já redirecionou ao checkout
    const expired = linkStatus === "expired";
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="glass rounded-3xl p-8 shadow-card">
          <h1 className="text-xl font-display font-bold mb-2">
            {linkStatus === "checking" ? "Verificando o link…" : expired ? "Este link expirou" : "Link inválido"}
          </h1>
          <p className="text-sm text-muted-foreground mb-6">
            {linkStatus === "checking"
              ? "Um instante."
              : expired
                ? "Este link do pré-teste valia por 24 horas e já venceu. Peça um link novo para quem te enviou."
                : "Este link do pré-teste não existe ou foi alterado. Peça o link atualizado para quem te enviou."}
          </p>
          {linkStatus !== "checking" && (
            <Link
              to="/"
              className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground shadow"
            >
              Voltar ao início
            </Link>
          )}
        </div>
      </div>
    );
  }

  // ── Introdução: identificação p/ envio do resultado (só p/ aluno) ──
  if (phase === "intro") {
    const phoneOk = isSuper || validWhatsApp(phone);
    return (
      <div className="mx-auto max-w-3xl px-4 py-6">
        <div className="glass rounded-3xl p-6 md:p-8 shadow-card text-center">
          <div className="w-16 h-16 mx-auto rounded-full bg-primary/15 flex items-center justify-center mb-4">
            <ClipboardCheck className="h-8 w-8 text-primary-glow" />
          </div>
          <p className="text-xs uppercase tracking-widest text-primary-glow font-semibold">CNH Fora da Caixinha</p>
          <h1 className="text-2xl md:text-3xl font-display font-bold mt-1">{isSuper ? "Pré-teste Admin" : "Pré-teste Usuária"}</h1>
          <p className="text-sm text-muted-foreground mt-2">
            {PRE_TESTE_TOTAL} questões sorteadas do banco do pré-teste, como na prova oficial.
            Mínimo {PRE_TESTE_PASS_SCORE} acertos para passar.
          </p>

          {isSuper ? (
            <p className="text-sm mt-4 rounded-xl border border-primary/30 bg-primary/10 p-3">
              <strong>Pré-teste Admin — para live e divulgação:</strong> gabarito e explicação aparecem na hora, a cada questão, e o resultado completo no final.
            </p>
          ) : (
            <div className="mt-6 text-left space-y-4">
              <div>
                <label htmlFor="pre-teste-nome" className="text-sm font-semibold">
                  Seu nome <span className="text-muted-foreground font-normal">(opcional)</span>
                </label>
                <input
                  id="pre-teste-nome"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Como você quer ser chamado(a)?"
                  className="mt-1 w-full h-11 rounded-2xl border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="pre-teste-whats" className="text-sm font-semibold">
                  WhatsApp para receber o resultado
                </label>
                <input
                  id="pre-teste-whats"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setPhoneTouched(true);
                  }}
                  inputMode="tel"
                  placeholder="(11) 99999-9999"
                  className="mt-1 w-full h-11 rounded-2xl border border-border bg-background px-3 text-sm"
                />
                <p className="text-xs text-muted-foreground mt-1.5">
                  <strong>Pré-teste Usuária:</strong> sem gabarito durante as questões. O resultado e as que você errar chegam no seu WhatsApp só no final.
                </p>
                {phoneTouched && phone.trim() !== "" && !validWhatsApp(phone) && (
                  <p className="text-xs text-destructive mt-1">Confira o número: use DDD + número (ex.: 11999999999).</p>
                )}
              </div>
            </div>
          )}

          <button
            onClick={start}
            disabled={!phoneOk}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl gradient-primary text-primary-foreground font-semibold shadow-glow disabled:opacity-50"
          >
            Iniciar pré-teste <ArrowRight className="h-4 w-4" />
          </button>
          <p className="mt-3 text-center text-xs text-muted-foreground/70 flex items-center justify-center gap-1.5">
            <ListChecks className="h-3.5 w-3.5" /> Pré-teste por link — só quem recebe o link faz
          </p>
        </div>
      </div>
    );
  }

  // ── Tela final: aluno NÃO vê resultado; super admin vê tudo ──
  if (phase === "done" || done) {
    if (isSuper) {
      const passed = score >= PRE_TESTE_PASS_SCORE;
      return (
        <div className="mx-auto max-w-3xl px-4 py-6">
          <div className="glass rounded-3xl p-6 md:p-8 shadow-glow">
            <div className="text-center">
              <div
                className={`w-20 h-20 mx-auto rounded-full flex items-center justify-center mb-4 shadow-glow ${
                  passed ? "bg-success" : "bg-primary"
                }`}
              >
                <Check className="h-10 w-10 text-success-foreground" />
              </div>
              <span className="inline-block text-xs font-bold uppercase tracking-widest px-3 py-1 rounded-full mb-3 bg-primary/15 text-primary-glow border border-primary/40">
                Pré-teste finalizado
              </span>
              <h2 className="text-3xl font-display font-bold">
                {score}/{questions.length}{" "}
                <span className="text-lg text-muted-foreground">({Math.round((score / questions.length) * 100)}%)</span>
              </h2>
              <p className="text-muted-foreground mt-1">
                {passed
                  ? `Aprovado — mínimo ${PRE_TESTE_PASS_SCORE} acertos.`
                  : `Não aprovado — faltaram ${PRE_TESTE_PASS_SCORE - score} acertos (mínimo ${PRE_TESTE_PASS_SCORE}).`}
              </p>
            </div>

            {wrongList.length > 0 && (
              <div className="mt-6 space-y-3">
                <p className="text-sm font-semibold">Questões que você errou ({wrongList.length}):</p>
                {wrongList.map((w, i) => (
                  <div key={i} className="rounded-2xl border border-border bg-secondary/30 p-4">
                    <p className="text-sm font-medium leading-relaxed">{w.statement}</p>
                    <p className="text-sm mt-2">
                      <span className="text-destructive">Sua resposta: {w.picked}</span>
                    </p>
                    <p className="text-sm mt-1">
                      <span className="text-success">Resposta certa: {w.correct}</span>
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-6 grid gap-2">
              <button
                onClick={start}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl gradient-primary text-primary-foreground font-semibold shadow-glow"
              >
                <RotateCcw className="h-4 w-4" /> Refazer pré-teste (novo sorteio)
              </button>
              <Link
                to="/"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-border bg-secondary/50 text-foreground font-semibold hover:bg-accent/30 transition-colors"
              >
                <ArrowLeft className="h-4 w-4" /> Voltar ao início
              </Link>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-3xl px-4 py-6">
        <div className="glass rounded-3xl p-6 md:p-8 shadow-glow text-center">
          <div className="w-20 h-20 mx-auto rounded-full bg-success/15 flex items-center justify-center mb-4">
            <MessageCircle className="h-10 w-10 text-success" />
          </div>
          <h2 className="text-2xl font-display font-bold">Pré-teste finalizado!</h2>
          <p className="text-muted-foreground mt-2">
            Segue o resultado do seu pré-teste no seu WhatsApp.
          </p>
          <p className="text-sm text-muted-foreground mt-1">
            Enviamos o resultado e as questões que você errou, com as respostas certas, para o WhatsApp {phone}.
          </p>

          <div className="mt-5">
            {sendStatus === "sending" && (
              <p className="text-sm inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Enviando no WhatsApp...
              </p>
            )}
            {sendStatus === "sent" && (
              <p className="text-sm text-success font-semibold inline-flex items-center gap-2">
                <Check className="h-4 w-4" /> Resultado enviado no WhatsApp!
              </p>
            )}
            {sendStatus === "error" && (
              <div>
                <p className="text-sm text-destructive">Não conseguimos enviar no WhatsApp agora: {sendError}</p>
                <button
                  onClick={() => {
                    sendTriedRef.current = false;
                    sendResult();
                  }}
                  className="mt-3 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-border bg-secondary/50 text-sm font-semibold hover:bg-accent/30 transition-colors"
                >
                  Tentar enviar novamente
                </button>
              </div>
            )}
          </div>

          <div className="mt-6 grid gap-2">
            <button
              onClick={start}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl gradient-primary text-primary-foreground font-semibold shadow-glow"
            >
              <RotateCcw className="h-4 w-4" /> Fazer novamente (novo sorteio)
            </button>
            <Link
              to="/"
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-border bg-secondary/50 text-foreground font-semibold hover:bg-accent/30 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" /> Voltar ao início
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ── Quiz ──
  const q = questions[Math.min(index, questions.length - 1)];
  if (!q) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 text-center text-muted-foreground">
        Nenhuma questão do pré-teste encontrada.
      </div>
    );
  }
  const incMeta = INCIDENCE_META[q.incidence];
  const progress = ((Math.min(index, questions.length) + (selected !== null ? 1 : 0)) / questions.length) * 100;
  const accPct = answered > 0 ? Math.round((score / answered) * 100) : 0;

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <div className="flex items-center justify-between mb-4 gap-3">
        <button
          onClick={back}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors shrink-0 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Voltar</span>
        </button>
        <div className="text-right">
          <p className="text-xs uppercase tracking-widest text-primary-glow font-semibold">Pré-teste</p>
          <h1 className="text-xl md:text-2xl font-display font-bold">
            Questão {Math.min(index + 1, questions.length)}{" "}
            <span className="text-muted-foreground text-base font-normal">/ {questions.length}</span>
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isSuper ? (
            <>
              <div className="px-3 py-1.5 rounded-xl border border-success/30 bg-success/10 text-center min-w-[78px]">
                <p className="text-[10px] uppercase tracking-wide text-success/80">Acertos</p>
                <p className="text-sm font-display font-bold text-success leading-tight">
                  {score} <span className="text-[10px] opacity-80">({accPct}%)</span>
                </p>
              </div>
              <div className="px-3 py-1.5 rounded-xl border border-destructive/30 bg-destructive/10 text-center min-w-[78px]">
                <p className="text-[10px] uppercase tracking-wide text-destructive/80">Erros</p>
                <p className="text-sm font-display font-bold text-destructive leading-tight">
                  {answered - score} <span className="text-[10px] opacity-80">({answered > 0 ? 100 - accPct : 0}%)</span>
                </p>
              </div>
            </>
          ) : (
            <div className="px-3 py-1.5 rounded-xl border border-border bg-secondary/50 text-center min-w-[78px]">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Respondidas</p>
              <p className="text-sm font-display font-bold leading-tight">
                {answered} <span className="text-[10px] opacity-80">/ {questions.length}</span>
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="h-2 rounded-full bg-secondary overflow-hidden mb-6">
        <motion.div
          className="h-full gradient-primary"
          animate={{ width: `${progress}%` }}
          transition={{ duration: 0.4 }}
        />
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={index}
          initial={{ opacity: 0, x: 30 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -30 }}
          transition={{ duration: 0.25 }}
          className="glass rounded-3xl p-6 md:p-8 shadow-card"
        >
          <div className="flex flex-wrap gap-2 mb-4">
            <span className={`text-xs px-2.5 py-1 rounded-full border ${incMeta.className}`}>
              {incMeta.emoji} {incMeta.label}
            </span>
            <span className="text-xs px-2.5 py-1 rounded-full border border-border bg-secondary/50">
              {CATEGORY_LABELS[q.category]}
            </span>
            {q.trap && (
              <span className="text-xs px-2.5 py-1 rounded-full border border-destructive/30 bg-destructive/10 text-destructive flex items-center gap-1">
                <AlertTriangle className="h-3.5 w-3.5" /> Pegadinha clássica
              </span>
            )}
          </div>

          <h2 className="text-lg md:text-xl font-medium leading-relaxed">{q.statement}</h2>

          {q.image_url ? (
            <div className="mt-5 flex justify-center">
              <img src={q.image_url} alt="ilustração da questão" className="max-w-[170px] rounded-xl" />
            </div>
          ) : q.placa ? (
            <div className="mt-5 flex justify-center">
              <Placa id={q.placa} size={170} />
            </div>
          ) : null}

          <div className="mt-6 space-y-2.5">
            {q.options.map((opt, i) => {
              const isSel = selected === i;
              // Aluno: sem revelar certo/errado — só marca a escolha.
              // Super admin: revela como no espelho.
              const isCorrect = i === q.correctIndex;
              const reveal = isSuper && selected !== null;
              const state = !reveal
                ? isSel
                  ? "selected"
                  : "idle"
                : isCorrect
                  ? "correct"
                  : isSel
                    ? "wrong"
                    : "muted";

              return (
                <button
                  key={i}
                  onClick={() => pick(i)}
                  disabled={selected !== null}
                  className={`w-full text-left p-4 rounded-2xl border transition-all flex items-start gap-3 ${
                    state === "correct"
                      ? "border-success/50 bg-success/10"
                      : state === "wrong"
                        ? "border-destructive/50 bg-destructive/10"
                        : state === "selected"
                          ? "border-primary/60 bg-primary/10"
                          : state === "muted"
                            ? "border-border bg-secondary/30 opacity-60"
                            : "border-border bg-secondary/50 hover:border-primary/40 hover:bg-secondary"
                  } ${selected === null ? "cursor-pointer" : "cursor-default"}`}
                >
                  <div
                    className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center font-semibold text-sm border ${
                      state === "correct"
                        ? "bg-success text-success-foreground border-success"
                        : state === "wrong"
                          ? "bg-destructive text-destructive-foreground border-destructive"
                          : state === "selected"
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background/40 border-border"
                    }`}
                  >
                    {state === "correct" ? (
                      <Check className="h-4 w-4" />
                    ) : state === "wrong" ? (
                      <X className="h-4 w-4" />
                    ) : (
                      String.fromCharCode(65 + i)
                    )}
                  </div>
                  <span className="text-sm md:text-base pt-1 flex items-center gap-2.5">
                    {q.option_images?.[i] && <OptionImage src={q.option_images[i]!} />}
                    {opt}
                  </span>
                </button>
              );
            })}
          </div>

          <AnimatePresence>
            {isSuper && selected !== null && <PreTesteFeedback q={q} selected={selected} />}
          </AnimatePresence>

          {selected !== null && (
            <button
              onClick={next}
              className="mt-5 w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl gradient-primary text-primary-foreground font-semibold shadow-glow"
            >
              {index + 1 >= questions.length
                ? isSuper
                  ? "Ver resultado"
                  : "Finalizar pré-teste"
                : "Próxima"}
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          <p className="mt-3 text-center text-[10px] text-muted-foreground/60">
            cód. <span className="select-all font-mono">{q.id}</span>
          </p>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function PreTesteFeedback({ q, selected }: { q: Question; selected: number }) {
  const correct = selected === q.correctIndex;
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`mt-5 p-5 rounded-2xl border ${
        correct ? "border-success/30 bg-success/5" : "border-destructive/30 bg-destructive/5"
      }`}
    >
      <p className="text-sm font-semibold mb-2 flex items-center gap-2">
        <Lightbulb className="h-4 w-4 text-warning" />
        {correct ? "Mandou bem! Entenda o porquê:" : "Quase! Veja a explicação:"}
      </p>

      <p className="text-sm font-medium mb-2">
        ✅ Resposta correta: <span className="text-success">{q.options[q.correctIndex]}</span>
      </p>

      <p className="text-sm text-foreground/90 leading-relaxed">{q.detailedExplanation ?? q.explanation}</p>
      <div className="mt-3">
        <VideoExplainerButton url={q.video_url} />
      </div>

      {q.legalBase && (
        <p className="text-xs mt-3 flex items-start gap-2 text-muted-foreground">
          <Scale className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>
            <span className="font-semibold text-foreground/80">Base legal: </span>
            {q.legalBase}
          </span>
        </p>
      )}

      {q.commonMistake && (
        <p className="text-xs mt-2 flex items-start gap-2 text-destructive/90">
          <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>
            <span className="font-semibold">Pegadinha: </span>
            {q.commonMistake}
          </span>
        </p>
      )}

      <div className="mt-3 rounded-xl border border-primary/30 bg-primary/10 p-3">
        <p className="text-[11px] uppercase tracking-widest text-primary-glow font-bold flex items-center gap-1.5 mb-1">
          <Brain className="h-3.5 w-3.5" /> Gancho de memória
        </p>
        <p className="text-sm text-foreground/90 leading-relaxed">{getMemoryHook(q)}</p>
      </div>
    </motion.div>
  );
}
