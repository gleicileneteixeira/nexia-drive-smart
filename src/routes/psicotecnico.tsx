import { createFileRoute, Link } from "@tanstack/react-router";
import { GateAcesso } from "@/components/GateAcesso";
import { triggerRatingPrompt } from "@/components/RatingPrompt";
import { useEffect, useRef, useState, useCallback, useMemo, Fragment, type TouchEvent as ReactTouchEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { fetchLibraryItems } from "@/lib/library";
import {
  Brain,
  Eye,
  Timer,
  Shapes,
  Target,
  Map as MapIcon,
  ArrowRight,
  RotateCcw,
  Trophy,
  ArrowLeft,
  Volume2,
  VolumeX,
  Check,
  X,
  Play,
  Pause,
} from "lucide-react";
import memoriaImg from "@/assets/psico-memoria.png";
import { rotasExplicacaoAudio } from "@/assets/rotasExplicacaoAudio";
import { isValidAnswer } from "@/utils/textMatcher";
import { COMPLETE_MEMORY_ELEMENTS } from "@/data/psicotecnico";
import { RaciocinioLogicoView } from "@/components/RaciocinioLogicoView";
import { AtencaoSetas } from "@/components/AtencaoSetas";
import { AtencaoDifusaPlacas } from "@/components/AtencaoDifusaPlacas";
import { MemoriaPalavrasCircular } from "@/components/MemoriaPalavrasCircular";

export const Route = createFileRoute("/psicotecnico")({
  validateSearch: (search: Record<string, unknown>): { test?: string } => {
    const test = typeof search.test === "string" ? search.test : undefined;
    return { test };
  },
  component: () => (<GateAcesso recurso="psicotecnico" titulo="Psicotécnico"><PsicoPage /></GateAcesso>),
  head: () => ({
    meta: [
      { title: "Simulador Psicotécnico DETRAN — CNH Fora da Caixinha" },
      {
        name: "description",
        content:
          "Treine os testes do exame psicotécnico do DETRAN: atenção, memória rápida e raciocínio lógico (com níveis de treino e prova oficial MIG).",
      },
    ],
  }),
});

type Stage =
  | "hub"
  | "atencao"
  | "setas"
  | "difusa"
  | "memoria"
  | "memoria_imagem"
  | "memoria_palavras"
  | "logico"
  | "result";

interface ScoreMap {
  atencao?: { correct: number; total: number };
  memoria?: { items: number };
  logico?: { correct: number; total: number };
}

// ===================== Speech (audio explicativo) =====================
export function useSpeech() {
  // Regra dela: som/narração sempre começa fechado; a pessoa abre se quiser.
  // Sem persistência: trocar de tela/questão nunca reabre o áudio sozinho.
  const [enabled, setEnabledState] = useState(false);
  const setEnabled = useCallback(
    (next: boolean | ((v: boolean) => boolean)) => {
      setEnabledState((prev) => {
        const value = typeof next === "function" ? next(prev) : next;
        if (!value) {
          try {
            window.speechSynthesis.cancel();
          } catch {}
        }
        return value;
      });
    },
    [],
  );
  const speak = useCallback(
    (text: string) => {
      if (typeof window === "undefined") return;
      try {
        window.speechSynthesis.cancel();
        if (!enabled) return;
        const u = new SpeechSynthesisUtterance(text);
        u.lang = "pt-BR";
        u.rate = 1.03;
        u.pitch = 1;
        window.speechSynthesis.speak(u);
      } catch {}
    },
    [enabled],
  );
  const stop = useCallback(() => {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }, []);
  return useMemo(() => ({ enabled, setEnabled, speak, stop }), [enabled, speak, stop]);
}

// ===================== HUB =====================
function PsicoPage() {
  const { test } = Route.useSearch();
  const initialStage: Stage =
    test === "atencao" ||
    test === "setas" ||
    test === "difusa" ||
    test === "memoria" ||
    test === "memoria_imagem" ||
    test === "memoria_palavras" ||
    test === "logico"
      ? test
      : "hub";
  const [stage, setStage] = useState<Stage>(initialStage);
  // Link direto (?test=logico etc.) com a página já montada também abre:
  // sem isto, clicar no card do MIG já estando no Psicotécnico não mudava nada.
  useEffect(() => {
    if (initialStage !== "hub") setStage(initialStage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [test]);
  const [scores, setScores] = useState<ScoreMap>({});
  const speech = useSpeech();

  useEffect(() => () => speech.stop(), [speech]);

  function go(next: Stage) {
    speech.stop();
    setStage(next);
  }

  // Dispara pedido de avaliação 2s após terminar a avaliação psicotécnica completa
  useEffect(() => {
    if (stage === "result") {
      const t = setTimeout(() => triggerRatingPrompt("simulado-done"), 2000);
      return () => clearTimeout(t);
    }
  }, [stage]);

  const isGameStage =
    stage === "atencao" ||
    stage === "setas" ||
    stage === "difusa" ||
    stage === "memoria" ||
    stage === "memoria_imagem" ||
    stage === "memoria_palavras";

  // Provas de grade/arena ocupam toda a largura da tela; memória e demais
  // telas continuam em coluna centralizada (leitura confortável).
  const isFullBleedStage =
    stage === "atencao" || stage === "setas" || stage === "difusa" || stage === "memoria_palavras";

  return (
    <div
      className={`mx-auto w-full ${
        isFullBleedStage ? "max-w-none px-2 sm:px-4" : "max-w-4xl px-4"
      } ${isGameStage ? "py-2 md:py-3" : "py-6 md:py-10"}`}
    >
      {stage !== "logico" &&
        stage !== "atencao" &&
        stage !== "setas" &&
        stage !== "difusa" &&
        stage !== "memoria" &&
        stage !== "memoria_imagem" &&
        stage !== "memoria_palavras" && (
        <div className="flex items-start justify-between gap-3 mb-6 flex-wrap">
          <div>
            {stage !== "hub" && (
              <button
                onClick={() => go("hub")}
                className="inline-flex items-center gap-2 px-3 py-2 mb-3 rounded-lg glass text-xs font-medium hover:bg-accent/30 transition-colors"
              >
                <ArrowLeft className="h-4 w-4" /> Voltar
              </button>
            )}
            <p className="text-xs uppercase tracking-widest text-primary-glow font-semibold flex items-center gap-2">
              <Brain className="h-4 w-4" /> Psicotécnico
            </p>
            <h1 className="text-2xl md:text-3xl font-display font-bold mt-1">
              Simulador <span className="gradient-text">Psicotécnico</span> DETRAN
            </h1>
            <p className="text-xs text-muted-foreground mt-1">
              Os testes oficiais do Detran. Treine antes do dia da avaliação.
            </p>
          </div>
          <button
            onClick={() => speech.setEnabled((v) => !v)}
            className="px-3 py-2 rounded-xl glass text-xs flex items-center gap-2"
          >
            {speech.enabled ? (
              <Volume2 className="h-4 w-4 text-primary" />
            ) : (
              <VolumeX className="h-4 w-4 text-muted-foreground" />
            )}
            {speech.enabled ? "Áudio ligado" : "Áudio mudo"}
          </button>
        </div>
      )}

      {stage === "hub" && (
        <Hub
          onPick={(s) => {
            go(s);
          }}
          scores={scores}
          speech={speech}
        />
      )}

      {stage === "atencao" && (
        <Atencao
          speech={speech}
          onDone={(r) => {
            setScores((s) => ({ ...s, atencao: r }));
            go("memoria");
          }}
        />
      )}
      {stage === "setas" && <AtencaoSetas onBack={() => go("hub")} />}
      {stage === "difusa" && <AtencaoDifusaPlacas onBack={() => go("hub")} />}
      {stage === "memoria" && (
        <Memoria
          speech={speech}
          onDone={(r) => {
            setScores((s) => ({ ...s, memoria: r }));
            go("logico");
          }}
        />
      )}
      {stage === "memoria_imagem" && (
        <Memoria
          speech={speech}
          onDone={(r) => {
            setScores((s) => ({ ...s, memoria: r }));
            go("hub");
          }}
        />
      )}
      {stage === "memoria_palavras" && (
        <MemoriaPalavrasCircular
          speech={speech}
          onBack={() => go("hub")}
          onDone={(acertos) => {
            setScores((s) => ({ ...s, memoria: { items: acertos } }));
            go("hub");
          }}
        />
      )}
      {stage === "logico" && <RaciocinioLogicoView onBack={() => go("hub")} />}
      {stage === "result" && (
        <Result
          scores={scores}
          onRestart={() => {
            setScores({});
            go("hub");
          }}
        />
      )}
    </div>
  );
}

// ===================== HUB CARDS =====================
const TESTS: {
  id: Stage;
  title: string;
  desc: string;
  icon: typeof Brain;
  accent: string;
}[] = [
  {
    id: "atencao",
    title: "TEACO - ROTAS",
    desc: "Siga as rotas e marque a figura correspondente.",
    icon: Eye,
    accent: "from-warning to-destructive",
  },
  {
    id: "setas",
    title: "TEACO - SETA",
    desc: "Encontre os símbolos-alvo em uma grade de setas e distratores.",
    icon: Target,
    accent: "from-primary-glow to-success",
  },
  {
    id: "difusa",
    title: "TEACO - DIFUSA",
    desc: "Circule placas numeradas de 01 a 50 na ordem crescente.",
    icon: MapIcon,
    accent: "from-emerald-500 to-primary",
  },
  {
    id: "memoria_imagem",
    title: "TEPIC-M - imagem",
    desc: "Memorize uma cena e liste o máximo de objetos.",
    icon: Eye,
    accent: "from-destructive to-warning",
  },
  {
    id: "memoria_palavras",
    title: "TEPIC-M - palavras",
    desc: "Memorize palavras-alvo e circule-as em uma folha com distratores.",
    icon: Shapes,
    accent: "from-warning to-primary",
  },
  {
    id: "logico",
    title: "Raciocínio Lógico",
    desc: "Prova Oficial MIG — imagens do teste Detran.",
    icon: Shapes,
    accent: "from-primary-glow to-primary",
  },
];

function Hub({
  onPick,
  speech,
}: {
  onPick: (s: Stage) => void;
  scores: ScoreMap;
  speech: ReturnType<typeof useSpeech>;
}) {
  useEffect(() => {
    speech.speak(
      "Bem-vindo ao simulador psicotécnico do DETRAN. Você fará três testes: atenção, memória rápida e raciocínio lógico. Toque em começar para iniciar.",
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4">
      <div className="glass rounded-3xl p-6 shadow-card">
        <p className="text-sm text-muted-foreground">
          A avaliação completa leva cerca de <strong>6 minutos</strong>. Antes de cada teste, um
          áudio explica o que fazer. Vamos juntos.
        </p>
        <button
          onClick={() => onPick("atencao")}
          className="mt-4 inline-flex items-center gap-2 px-5 py-3 rounded-xl gradient-primary text-primary-foreground font-semibold shadow-glow"
        >
          <Play className="h-4 w-4" /> Começar do início
        </button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {TESTS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => onPick(t.id)}
              className="text-left glass rounded-2xl p-5 hover:bg-accent/30 transition-all hover:-translate-y-0.5 hover:shadow-glow"
            >
              <div
                className={`w-11 h-11 rounded-xl bg-gradient-to-br ${t.accent} flex items-center justify-center mb-3 shadow-card`}
              >
                <Icon className="h-5 w-5 text-primary-foreground" />
              </div>
              <p className="font-semibold">{t.title}</p>
              <p className="text-xs text-muted-foreground mt-1">{t.desc}</p>
            </button>
          );
        })}
      </div>
      <Link
        to="/"
        className="block text-center text-xs text-muted-foreground hover:text-foreground"
      >
        ← Voltar ao início
      </Link>
    </div>
  );
}

// ===================== TEST 2: ATENÇÃO CONCENTRADA =====================

// Simbolos da FOLHA dela (a mesma do exemplo/treino da explicacao):
// glifinhos pequenos, pretos e bem variados dentro da minhoca azul -
// carinha, ⊥, Ω, lua, estrela cheia, letras, numeros e sinais.
// Nada dos desenhos antigos grandes e cinzentos (estrela vazada,
// losango partido, quadrado com ponto, triangulos, setas) no Rotas.
const ROTAS_SIMBOLOS_FOLHA = [
  "⊥", "★", "☺", "Ω", "☾", "✦", "✳", "♪", "Ψ", "Φ",
  "F", "A", "H", "b", "d", "N", "Z", "D", "P", "K",
  "3", "4", "7", "6", "1", "9", "+", "✚", "⊃", "⊂",
  "⊢", "⊣", "△", "◇", "∩", "∪", "⊙", "◎", "◉", "╳",
  "♆", "⚑", "✂", "‡", "⌘", "☎", "♟", "~", "§", "¤",
] as const;

type SymbolId = (typeof ROTAS_SIMBOLOS_FOLHA)[number];

interface GameSymbol {
  id: SymbolId;
  render: (size?: number) => React.ReactNode;
}

// Glifo pequeno e preto, igual ao da folha; o alvo de clique continua
// sendo o quadradinho inteiro ao redor dele (confortavel no celular).
function glifoFolha(simbolo: SymbolId, size = 21) {
  return (
    <span
      aria-hidden="true"
      className="select-none leading-none text-zinc-900"
      style={{
        fontSize: size,
        fontWeight: 700,
        fontFamily: "Georgia, 'Times New Roman', 'Noto Sans Symbols 2', 'Segoe UI Symbol', sans-serif",
      }}
    >
      {simbolo}
    </span>
  );
}

const SYMBOL_REGISTRY: Record<SymbolId, GameSymbol> = Object.fromEntries(
  ROTAS_SIMBOLOS_FOLHA.map((simbolo) => [
    simbolo,
    { id: simbolo, render: (size = 21) => glifoFolha(simbolo, size) },
  ]),
) as Record<SymbolId, GameSymbol>;

// Web Audio API Synthesizer
class SoundSynth {
  private ctx: AudioContext | null = null;

  private init() {
    if (!this.ctx && typeof window !== "undefined") {
      try {
        this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      } catch {}
    }
  }

  playSuccess() {
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      this.playTone(523.25, 0.1, 0.04, now);
      this.playTone(659.25, 0.12, 0.04, now + 0.08);
    } catch {}
  }

  playFailure() {
    this.init();
    if (!this.ctx) return;
    try {
      this.playTone(130, 0.25, 0.06, this.ctx.currentTime, "sawtooth");
    } catch {}
  }

  playCountdownTick() {
    this.init();
    if (!this.ctx) return;
    try {
      this.playTone(850, 0.05, 0.02, this.ctx.currentTime);
    } catch {}
  }

  playCountdownStart() {
    this.init();
    if (!this.ctx) return;
    try {
      this.playTone(1050, 0.3, 0.04, this.ctx.currentTime);
    } catch {}
  }

  playWarningBeep() {
    this.init();
    if (!this.ctx) return;
    try {
      this.playTone(600, 0.12, 0.03, this.ctx.currentTime);
    } catch {}
  }

  playTargetChange() {
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      this.playTone(400, 0.12, 0.03, now, "sine");
      this.playTone(600, 0.12, 0.03, now + 0.08, "sine");
      this.playTone(800, 0.18, 0.03, now + 0.16, "sine");
    } catch {}
  }

  private playTone(
    freq: number,
    duration: number,
    volume: number,
    startTime: number,
    type: OscillatorType = "sine",
  ) {
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);
      gain.gain.setValueAtTime(volume, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + duration);
    } catch {}
  }
}

const synth = new SoundSynth();

// Teste Rotas: a MESMA folha nos tres niveis, muda so a funcao.
// Nivel 1 - Atencao Concentrada: UMA imagem, do inicio ate o fim da folha.
// Nivel 2 - Atencao Dividida: DUAS imagens SEGUIDAS, um PAR em sequencia
//   (⊥ coladinho no ★, nessa ordem, seguindo a rota), ate o fim.
//   Nao sao duas imagens soltas: ⊥ sozinho, ★ sozinha e o par invertido
//   ★⊥ NAO valem. So marca as duas figuras do par ⊥★.
// Nivel 3 - Atencao Alternada: UMA imagem, mas no meio ela TROCA - aparece
//   um novo simbolo circulado dentro da rota, abandona o anterior e marca
//   so os identicos ao novo circulado dali para frente.
// Secoes de ~15 voltas existem so para a troca do nivel 3; nos niveis 1 e 2
// o alvo e o mesmo em todas as secoes (sem novo circulado no meio).
const SECTION_SIZE = 15;
const ROTAS_COLS = 24;
const SECTION_SYMBOLS: Record<number, SymbolId[][]> = {
  1: [["⊥"], ["⊥"], ["⊥"]],
  2: [
    ["⊥", "★"],
    ["⊥", "★"],
    ["⊥", "★"],
  ],
  3: [["⊥"], ["★"], ["☺"]],
};

const ROTAS_NIVEIS: Record<1 | 2 | 3, { nome: string; resumo: string }> = {
  1: { nome: "Atenção Concentrada", resumo: "Uma imagem só, do início até o fim da folha." },
  2: { nome: "Atenção Dividida", resumo: "Duas imagens seguidas, nessa ordem: ⊥★. Só vale o par coladinho, até o fim da folha." },
  3: { nome: "Atenção Alternada", resumo: "Uma imagem, mas no meio troca: novo circulado, abandona a anterior." },
};

interface SymbolCell {
  id: SymbolId;
  row: number;
  col: number;
  uniqueKey: string;
  sectionTargets: SymbolId[];
  // Alvo ja resolvido na geracao da folha. No nivel 2 (Dividida) so e
  // true nas duas figuras do par seguido ⊥★; ⊥/★ soltos e ★⊥ invertido
  // ficam false. Nos niveis 1 e 3, true = simbolo igual ao circulado.
  ehAlvo: boolean;
}

interface ClickResult {
  correct: boolean;
  scoreDelta: number;
  timestamp: number;
}

interface HistoryItem {
  date: string;
  level: number;
  hits: number;
  errors: number;
  missed: number;
  omissions?: number;
  grossScore?: number;
  precision: number;
  reactionTime: number;
  score: number;
}

// Duração do Treino de Atenção Concentrada por nível (segundos):
// Nível 1 = 60s · Nível 2 = 120s · Nível 3 = 5 minutos (300s).
const LEVEL_SECONDS: Record<1 | 2 | 3, number> = { 1: 60, 2: 120, 3: 300 };

/** Rótulo amigável da duração ("120 segundos" / "5 minutos (300 segundos)"). */
function levelSecondsLabel(lv: 1 | 2 | 3): string {
  return LEVEL_SECONDS[lv] >= 300 ? "5 minutos (300 segundos)" : `${LEVEL_SECONDS[lv]} segundos`;
}


// Folha de Respostas - ROTA C: exemplo, treino e gabarito.
// O simbolo circulado no inicio da rota e o alvo das tres etapas.
const ROTAS_ALVO = "⊥";
// Folha ROTA A dela: quando aparece um novo simbolo CIRCULADO durante o
// caminho, abandona o anterior e marca o novo, identico ao circulado.
// No exemplo, a troca e na 3a volta: o circulado passa a ser a estrela.
const ROTAS_EXEMPLO_NOVO_ALVO = "★";
const ROTAS_EXEMPLO_LINHA_TROCA = 2;
const ROTAS_EXEMPLO: string[][] = [
  ["◉","⊥","╳","★","✳","☾","A","3","♆","b","★","☺","♟","✦","☾","⊥","✳","★","✚","1"],
  ["△","⊥","★","✳","♆","b","★","1","6","⊥","✚","★","✂","★","4","⊥","F","⊥"],
  ["⊃","★","⊥","☺","✚","♆","7","⊙","⊥","☾","⊥","4","⊙","⊥","☾","⊥"],
];
// Nivel 2 (Dividida): o alvo e o PAR seguido ⊥★, nessa ordem, seguindo a
// rota. No exemplo o par de referencia vem circulado juntinho no inicio;
// ⊥ sozinho, ★ sozinha e ★⊥ invertido aparecem de pegadinha e NAO sao
// marcados. As linhas estao na ordem da rota (volta par E->D, volta
// impar D->E, como o desenho ja inverte a exibicao).
const ROTAS_PAR_DIVIDIDA = ["⊥", "★"] as const;
const ROTAS_EXEMPLO_DIVIDIDA: string[][] = [
  ["⊥","★","╳","★","⊥","☾","⊥","★","3","★","⊥","☺","♟","⊥","★","✳"],
  ["△","⊥","★","✳","♆","★","⊥","1","6","⊥","★","✚","★","4","⊥","F"],
  ["⊃","★","⊥","☺","⊥","★","7","⊙","⊥","☾","⊥","★","⊙","★","☾","⊥"],
];
const ROTAS_TREINO_DIVIDIDA: string[][] = [
  ["△","⊥","★","⊚","Ω","★","⊥","H","~","⊥","★","⊃","✦","♪","⊥","★","⊃","Ω","★","⊥","✦"],
  ["⊥","★","⊢","Ω","☾","★","⊥","‡","♪","✂","⊥","★","Ω","☾","✂","Φ","♟","★","☎","⊥","♟"],
  ["☎","Φ","⊥","★","⊣","♪","★","⊥","✦","♆","⊃","☎","⊥","★","✦","⚑","Φ","✂","Ω","★","⊥"],
  ["★","♪","⊥","★"],
];
const ROTAS_TREINO: string[][] = [
  ["△","★","⊥","⊚","Ω","✚","⊥","H","~","⊥","⊃","✦","♪","⊥","★","⊃","Ω","⊥","★","✦","⊥"],
  ["⊥","⊢","Ω","☾","‡","♪","✂","⊥","Ω","☾","✂","Φ","♟","★","☎","⊥","♟","☾","⌘","◎","☎"],
  ["☎","Φ","⊥","⊣","♪","✦","♆","⊃","☎","★","✦","⊥","⚑","Φ","✂","Ω","★","⊥","✦","⊃","⊥"],
  ["★","♪","Φ","★"],
];

// Caminho da minhoca UNIDA, igual em tudo (explicacao do inicio,
// treino, folha do teste e gabarito): uma faixa azul continua que vai
// numa volta, faz a curva na ponta e volta na volta de baixo, sem
// perna curvada do lado e sem linhas separadas. E a mesma conta que a
// folha durante o teste ja usava (computeSnakePath abaixo chama esta).
function caminhoMinhoca(
  positions: Array<{ y: number; h: number }>,
  width: number,
): string {
  if (positions.length === 0 || width === 0) return "";
  const centers = positions.map((pos) => pos.y + pos.h / 2);
  const band = positions[0].h;
  const maxDy = Math.max(band, ...centers.slice(1).map((cy, i) => cy - centers[i]));
  const pad = Math.ceil(maxDy / 2 + band / 2 + 4);
  const left = pad;
  const right = Math.max(left + 1, width - pad);
  let d = `M ${left} ${centers[0]}`;
  centers.forEach((cy, i) => {
    d += i % 2 === 0 ? ` H ${right}` : ` H ${left}`;
    if (i < centers.length - 1) {
      const r = (centers[i + 1] - cy) / 2;
      d += i % 2 === 0
        ? ` A ${r} ${r} 0 0 1 ${right} ${centers[i + 1]}`
        : ` A ${r} ${r} 0 0 0 ${left} ${centers[i + 1]}`;
    }
  });
  return d;
}

// Faixa continua atras das voltas: mede cada volta marcada com
// data-minhoca-volta e desenha a minhoca inteira de uma vez so,
// igual a folha do teste. As voltas em si ficam transparentes.
function MinhocaUnida({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const caixaRef = useRef<HTMLDivElement | null>(null);
  const [desenho, setDesenho] = useState<{ d: string; altura: number; faixa: number }>({
    d: "",
    altura: 0,
    faixa: 44,
  });
  useEffect(() => {
    const caixa = caixaRef.current;
    if (!caixa) return;
    const medir = () => {
      const voltas = Array.from(
        caixa.querySelectorAll<HTMLElement>("[data-minhoca-volta]"),
      );
      if (voltas.length === 0) return;
      const caixaRect = caixa.getBoundingClientRect();
      const positions = voltas.map((volta) => {
        const rect = volta.getBoundingClientRect();
        return { y: rect.top - caixaRect.top, h: rect.height };
      });
      setDesenho({
        d: caminhoMinhoca(positions, caixa.clientWidth),
        altura: caixa.scrollHeight,
        faixa: positions[0]?.h ?? 44,
      });
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(caixa);
    return () => observador.disconnect();
  }, [children]);
  return (
    <div ref={caixaRef} className={`relative ${className}`}>
      {desenho.d && (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-0 w-full"
          style={{ height: desenho.altura || "100%" }}
        >
          <path
            d={desenho.d}
            stroke="#7dd3fc"
            strokeWidth={desenho.faixa + 3}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={desenho.d}
            stroke="#bae6fd"
            strokeWidth={desenho.faixa}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      <div className="relative z-10 flex flex-col gap-1 sm:gap-1.5">{children}</div>
    </div>
  );
}

function Atencao({
  speech,
  onDone,
}: {
  speech: ReturnType<typeof useSpeech>;
  onDone: (r: { correct: number; total: number }) => void;
}) {
  const [phase, setPhase] = useState<"mode_select" | "explicacao" | "intro" | "get_ready" | "playing" | "result">(
    "mode_select",
  );
  const [level, setLevel] = useState<1 | 2 | 3>(1);
  const [timeRemaining, setTimeRemaining] = useState(60);
  const [activeTargets, setActiveTargets] = useState<SymbolId[]>([]);
  const [symbolsGrid, setSymbolsGrid] = useState<SymbolCell[][]>([]);
  const [clickedCells, setClickedCells] = useState<Record<string, ClickResult>>({});
  const [hits, setHits] = useState(0);
  const [errors, setErrors] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [score, setScore] = useState(0);
  const [focusCell, setFocusCell] = useState({ row: 0, col: 0 });
  const [etapaExplicacao, setEtapaExplicacao] = useState<1 | 2 | 3>(1);
  const [treinoMarcados, setTreinoMarcados] = useState<Record<string, boolean>>({});
  const [audioExplicacaoAberto, setAudioExplicacaoAberto] = useState(false);
  const [gabaritoFiltro, setGabaritoFiltro] = useState<"todos" | "erros_omissoes">("todos");
  const [avisoGirarAberto, setAvisoGirarAberto] = useState(false);
  const audioExplicacaoRef = useRef<HTMLAudioElement | null>(null);
  const toqueDeslizeRef = useRef<{ x: number; y: number; quando: number } | null>(null);
  const suprimirCliqueAteRef = useRef(0);

  // Game loops / timing
  const [readyCountdown, setReadyCountdown] = useState(3);

  // Reaction times & analytics
  const [reactionTimes, setReactionTimes] = useState<number[]>([]);
  const [lastActionTime, setLastActionTime] = useState<number>(0);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [currentSection, setCurrentSection] = useState(0);

  // SVG worm path measurement
  const gridScrollRef = useRef<HTMLDivElement>(null);
  const rowElRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const [rowPositions, setRowPositions] = useState<Array<{ y: number; h: number }>>([]);
  const [gridWidth, setGridWidth] = useState(0);

  // Measure row positions after render
  useEffect(() => {
    const container = gridScrollRef.current;
    if (!container || symbolsGrid.length === 0) return;

    const positions: Array<{ y: number; h: number }> = [];
    const containerRect = container.getBoundingClientRect();

    for (let i = 0; i < symbolsGrid.length; i++) {
      const rowEl = rowElRefs.current.get(i);
      if (rowEl) {
        const rect = rowEl.getBoundingClientRect();
        positions.push({
          y: rect.top - containerRect.top + container.scrollTop,
          h: rect.height,
        });
      }
    }

    setRowPositions(positions);
    setGridWidth(container.clientWidth);
  }, [symbolsGrid, clickedCells, phase]);

  // Load local score history on load
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("nexia:atencao_history");
        if (stored) {
          setHistory(JSON.parse(stored));
        }
      } catch {}
    }
  }, []);

  useEffect(() => {
    if (phase !== "explicacao") {
      audioExplicacaoRef.current?.pause();
      setAudioExplicacaoAberto(false);
    }
  }, [phase]);

  // Explicação só no início (fase "explicacao", com áudio fechado).
  // Na folha de teste não há explicação, lupa, popup nem "Ache ?".

  // Setup ready countdown
  useEffect(() => {
    if (phase !== "get_ready") return;
    synth.playCountdownTick();
    const id = setInterval(() => {
      setReadyCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          startGame();
          return 3;
        }
        synth.playCountdownTick();
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [phase]);

  // Main playing loops (timer, target switcher, alarm beeps)
  useEffect(() => {
    if (phase !== "playing") return;

    const gameTimer = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(gameTimer);
          endGame();
          return 0;
        }

        const nextTime = prev - 1;

        if (nextTime <= 10) {
          synth.playWarningBeep();
        }

        return nextTime;
      });
    }, 1000);

    return () => clearInterval(gameTimer);
  }, [phase, level]);

  // Compute current section from last clicked row
  const lastClickedCell = useMemo(() => {
    let maxRow = -1;
    let maxCol = -1;
    for (const key of Object.keys(clickedCells)) {
      const [r, c] = key.split("-").map(Number);
      if (r > maxRow || (r === maxRow && c > maxCol)) {
        maxRow = r;
        maxCol = c;
      }
    }
    return { row: maxRow, col: maxCol };
  }, [clickedCells]);

  const lastClickedRow = lastClickedCell.row;

  const activeSection = useMemo(() => {
    return Math.min(
      Math.floor(Math.max(0, lastClickedRow) / SECTION_SIZE),
      (SECTION_SYMBOLS[level]?.length ?? 1) - 1,
    );
  }, [lastClickedRow, level]);

  // Compute SVG snake path from measured row positions
  const computeSnakePath = useCallback(
    (positions: Array<{ y: number; h: number }>, width: number) =>
      caminhoMinhoca(positions, width),
    [],
  );

  const snakePathD = useMemo(
    () => computeSnakePath(rowPositions, gridWidth),
    [computeSnakePath, rowPositions, gridWidth],
  );

  // Initialize and start game session
  const startGame = () => {
    synth.playCountdownStart();
    const duration = LEVEL_SECONDS[level];
    setTimeRemaining(duration);

    const initialTargets = SECTION_SYMBOLS[level][0];
    setActiveTargets(initialTargets);

    // Mesma folha nos tres niveis: mesmo tamanho, muda so a funcao.
    const rows = 45;
    const cols = ROTAS_COLS;

    // Distracoes = todos os glifos da folha; o alvo entra repetido no
    // sorteio para aparecer na mesma frequencia de antes (~1 em 12),
    // senao ele sumiria no meio de 50 desenhos diferentes.
    const poolDaVolta = (alvos: SymbolId[]): SymbolId[] => [
      ...ROTAS_SIMBOLOS_FOLHA,
      ...alvos.flatMap((alvo) => [alvo, alvo, alvo] as SymbolId[]),
    ];
    const newGrid: SymbolCell[][] = [];
    if (level === 2) {
      // Dividida = par seguido ⊥★. A folha e montada na ORDEM DA ROTA
      // (volta par esquerda->direita, volta impar direita->esquerda) e
      // so depois vira grade. Plantamos pares de verdade e pegadinhas
      // (⊥ sozinho, ★ sozinha, ★⊥ invertido) sempre dentro da mesma
      // volta, sem criar par ⊥★ por acidente: vizinho de pegadinha
      // nunca fecha a sequencia. O resto e distrator sem ⊥ nem ★.
      const [parA, parB] = ROTAS_PAR_DIVIDIDA;
      const distratores = ROTAS_SIMBOLOS_FOLHA.filter(
        (simbolo) => simbolo !== parA && simbolo !== parB,
      );
      const sorteiaDistrator = () =>
        distratores[Math.floor(Math.random() * distratores.length)];
      type Casa = { id: SymbolId; ehAlvo: boolean };
      const sequencia: Casa[] = Array.from({ length: rows * cols }, () => ({
        id: sorteiaDistrator(),
        ehAlvo: false,
      }));
      const livre = (pos: number) =>
        pos >= 0 && pos < sequencia.length && !sequencia[pos].ehAlvo &&
        sequencia[pos].id !== parA && sequencia[pos].id !== parB;
      // Um par a cada ~36 casas (~30 pares na folha A4 densa de 1080): as figuras
      // do par aparecem na mesma frequencia de alvo dos outros niveis.
      for (let base = 0; base + 36 <= sequencia.length; base += 36) {
        const voltaDoPar = Math.floor(base / cols);
        let inicioPar = base + 2 + Math.floor(Math.random() * 5);
        // Par inteiro dentro da mesma volta (nao atravessa a curva).
        if (Math.floor(inicioPar / cols) !== voltaDoPar || inicioPar % cols > cols - 2) {
          inicioPar = voltaDoPar * cols + 2;
        }
        if (livre(inicioPar) && livre(inicioPar + 1)) {
          sequencia[inicioPar] = { id: parA, ehAlvo: true };
          sequencia[inicioPar + 1] = { id: parB, ehAlvo: true };
        }
        // Pegadinhas do bloco: invertido ★⊥, ⊥ sozinho e ★ sozinha,
        // longe do par e sem fechar ⊥★ com o vizinho.
        const pegadinhas: Array<[number, SymbolId[]]> = [
          [base + 10 + Math.floor(Math.random() * 3), [parB, parA]],
          [base + 16 + Math.floor(Math.random() * 3), [parA]],
          [base + 20 + Math.floor(Math.random() * 3), [parB]],
        ];
        for (const [pos, figuras] of pegadinhas) {
          const cabeNaVolta =
            Math.floor(pos / cols) === Math.floor((pos + figuras.length - 1) / cols);
          if (!cabeNaVolta) continue;
          if (figuras.every((_, i) => livre(pos + i))) {
            figuras.forEach((figura, i) => {
              sequencia[pos + i] = { id: figura, ehAlvo: false };
            });
          }
        }
      }
      for (let r = 0; r < rows; r++) {
        const rowCells: SymbolCell[] = [];
        for (let ordem = 0; ordem < cols; ordem++) {
          const casa = sequencia[r * cols + ordem];
          // Volta impar e lida da direita para a esquerda: a casa de
          // ordem 0 fica na coluna visual da direita.
          const c = r % 2 === 0 ? ordem : cols - 1 - ordem;
          rowCells[c] = {
            id: casa.id,
            row: r,
            col: c,
            uniqueKey: `${r}-${c}`,
            sectionTargets: [...ROTAS_PAR_DIVIDIDA],
            ehAlvo: casa.ehAlvo,
          };
        }
        newGrid.push(rowCells);
      }
    } else {
      for (let r = 0; r < rows; r++) {
        const sectionIdx = Math.floor(r / SECTION_SIZE);
        const cellSectionTargets = SECTION_SYMBOLS[level]?.[sectionIdx] ?? [];
        const rowCells: SymbolCell[] = [];
        for (let c = 0; c < cols; c++) {
          const pool = poolDaVolta(cellSectionTargets);
          const randId = pool[Math.floor(Math.random() * pool.length)];
          rowCells.push({
            id: randId,
            row: r,
            col: c,
            uniqueKey: `${r}-${c}`,
            sectionTargets: cellSectionTargets,
            ehAlvo: cellSectionTargets.includes(randId),
          });
        }
        newGrid.push(rowCells);
      }
    }

    setSymbolsGrid(newGrid);
    setClickedCells({});
    setHits(0);
    setErrors(0);
    setCombo(0);
    setMaxCombo((m) => Math.max(m, 0));
    setScore(0);
    setReactionTimes([]);
    setLastActionTime(Date.now());
    setCurrentSection(0);
    setFocusCell({ row: 0, col: 0 });
    setPhase("playing");
  };

  const endGame = () => {
    setPhase("result");
    speech.speak("Treino finalizado. Confira seus resultados.");

    // Save results to history
    const finalReport = calculateFinalReport();
    const newRecord: HistoryItem = {
      date: new Date().toLocaleDateString("pt-BR", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }),
      level,
      hits: finalReport.acertos,
      errors: finalReport.erros,
      missed: finalReport.omissoes,
      omissions: finalReport.omissoes,
      grossScore: finalReport.pontuacaoBruta,
      precision: finalReport.precision,
      reactionTime: finalReport.avgReactionTime,
      score: finalReport.pontuacaoBruta,
    };

    setHistory((prev) => {
      const updated = [newRecord, ...prev].slice(0, 10);
      try {
        localStorage.setItem("nexia:atencao_history", JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  // Rolagem automática e suave da folha: conforme a pessoa vai
  // terminando a linha (volta da rota), a folha anda sozinha e já
  // mostra a linha seguinte — sem barra de rolagem manual aparecendo
  // e sem centralizar/pular a cada clique. Só rola para baixo quando
  // a linha atual desce demais na tela; marcando nas primeiras linhas,
  // a folha fica paradinha.
  const rolarFolhaParaLinha = useCallback((linha: number, terminandoLinha = false) => {
    const container = gridScrollRef.current;
    const rowEl = rowElRefs.current.get(linha);
    if (!container || !rowEl) return;
    const containerRect = container.getBoundingClientRect();
    const topoDaLinha = (el: HTMLDivElement) =>
      el.getBoundingClientRect().top - containerRect.top + container.scrollTop;

    // Linha escondida em cima (voltou para conferir): desce a folha
    // só o bastante para ela aparecer abaixo do cronômetro.
    const topoAtual = topoDaLinha(rowEl);
    if (topoAtual < container.scrollTop + 64) {
      container.scrollTo({ top: Math.max(0, topoAtual - 64), behavior: "smooth" });
      return;
    }

    // Terminando a volta, já mira na linha seguinte: ela sobe para
    // ~42% da tela e as próximas linhas aparecem embaixo, prontas.
    const linhaAlvo = terminandoLinha
      ? Math.min(linha + 1, rowElRefs.current.size - 1)
      : linha;
    const alvoEl = rowElRefs.current.get(linhaAlvo) ?? rowEl;
    const destino = topoDaLinha(alvoEl) - container.clientHeight * 0.42;
    if (destino > container.scrollTop + 4) {
      container.scrollTo({ top: destino, behavior: "smooth" });
    }
  }, []);

  // Evaluate individual symbol click
  const handleCellClick = (cell: SymbolCell) => {
    if (clickedCells[cell.uniqueKey]) return;
    setFocusCell({ row: cell.row, col: cell.col });

    // Validation uses ONLY the cell's own sectionTargets — no global state dependency
    const isActiveTarget = cell.ehAlvo;
    const now = Date.now();
    const rt = (now - lastActionTime) / 1000;
    setLastActionTime(now);

    let pointsEarned = 0;
    let nextCombo = 0;

    if (isActiveTarget) {
      synth.playSuccess();
      setHits((h) => h + 1);
      nextCombo = combo + 1;
      setCombo(nextCombo);
      setMaxCombo((m) => Math.max(m, nextCombo));

      pointsEarned = 1;
      setScore((s) => s + pointsEarned);
      setReactionTimes((times) => [...times, rt]);
    } else {
      synth.playFailure();
      setErrors((e) => e + 1);
      setCombo(0);
      pointsEarned = -1;
      setScore((s) => s + pointsEarned);
    }

    setClickedCells((prev) => ({
      ...prev,
      [cell.uniqueKey]: {
        correct: isActiveTarget,
        scoreDelta: pointsEarned,
        timestamp: now,
      },
    }));

    // Update active section/targets for header display
    const cellSection = Math.floor(cell.row / SECTION_SIZE);
    if (cellSection !== activeSection) {
      setCurrentSection(cellSection);
      setActiveTargets(SECTION_SYMBOLS[level][cellSection]);
    }

    // Rolagem automática: só anda quando a pessoa está terminando a
    // volta (últimas casas da linha, seguindo o sentido da minhoca:
    // volta par esquerda→direita, volta ímpar direita→esquerda) ou
    // quando a linha marcada já desceu demais na tela.
    const colsDaLinha = symbolsGrid[cell.row]?.length ?? ROTAS_COLS;
    const posicaoNaVolta = cell.row % 2 === 0 ? cell.col : colsDaLinha - 1 - cell.col;
    rolarFolhaParaLinha(cell.row, posicaoNaVolta >= colsDaLinha - 5);
  };


  const rolarTrecho = useCallback((direcao: 1 | -1) => {
    const container = gridScrollRef.current;
    if (!container) return;
    container.scrollBy({ top: direcao * container.clientHeight * 0.82, behavior: "smooth" });
  }, []);

  // Teclado no mesmo padrão do MIG: setas andam pelos quadradinhos,
  // Enter/Espaco marca o quadradinho focado. Sem explicação durante o teste.
  useEffect(() => {
    if (phase !== "playing") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      const cols = ROTAS_COLS;
      if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        setFocusCell((f) => {
          const next = { ...f };
          if (e.key === "ArrowLeft") next.col = Math.max(0, f.col - 1);
          if (e.key === "ArrowRight") next.col = Math.min(cols - 1, f.col + 1);
          if (e.key === "ArrowUp") next.row = Math.max(0, f.row - 1);
          if (e.key === "ArrowDown") next.row = Math.min(Math.max(0, symbolsGrid.length - 1), f.row + 1);
          rolarFolhaParaLinha(next.row);
          return next;
        });
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        const cell = symbolsGrid[focusCell.row]?.[focusCell.col];
        if (cell && !clickedCells[cell.uniqueKey]) { e.preventDefault(); handleCellClick(cell); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, level, symbolsGrid, focusCell, clickedCells, rolarFolhaParaLinha]);

  // Deslize bem de lado no celular: esquerda avanca um trecho da rota,
  // direita volta um trecho; clique suprimido para não marcar sem querer.
  const deslizeInicio = (e: ReactTouchEvent) => {
    if (e.touches.length !== 1) { toqueDeslizeRef.current = null; return; }
    const toque = e.touches[0];
    toqueDeslizeRef.current = { x: toque.clientX, y: toque.clientY, quando: Date.now() };
  };
  const deslizeFim = (e: ReactTouchEvent) => {
    const inicio = toqueDeslizeRef.current;
    toqueDeslizeRef.current = null;
    if (!inicio || e.changedTouches.length !== 1 || phase !== "playing") return;
    const toque = e.changedTouches[0];
    const dx = toque.clientX - inicio.x;
    const dy = toque.clientY - inicio.y;
    if (Date.now() - inicio.quando > 700) return;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 2) return;
    suprimirCliqueAteRef.current = Date.now() + 350;
    rolarTrecho(dx < 0 ? 1 : -1);
  };
  const cliqueAposDeslize = (e: { preventDefault: () => void; stopPropagation: () => void }) => {
    if (Date.now() < suprimirCliqueAteRef.current) { e.preventDefault(); e.stopPropagation(); }
  };

  // Correcao igual a folha (imagens de avaliacao que ela mandou):
  //  Acertos (A)  = figuras marcadas dentro dos espacos do alvo
  //                 (identicas ao circulado da secao).
  //  Erros (E)    = figuras marcadas fora dos espacos do alvo.
  //  Omissoes (O) = figuras-alvo que deveriam ter sido marcadas e nao
  //                 foram, contadas SO ate onde a pessoa chegou: a
  //                 ultima marcacao feita quando o tempo acabou (na
  //                 folha, os 2 minutos). Alvo depois da ultima
  //                 marcacao NAO conta omissao.
  //  Pontuacao bruta = A - (E + O).
  // A posicao na rota segue a minhoca: volta par esquerda->direita,
  // volta impar direita->esquerda.
  const calculateFinalReport = () => {
    const posicaoNaRota = (row: number, col: number, cols: number) =>
      row * cols + (row % 2 === 0 ? col : cols - 1 - col);

    let ultimaPosicao = -1;
    let ultimaMarcacao: { row: number; col: number } | null = null;
    for (const key of Object.keys(clickedCells)) {
      const [r, c] = key.split("-").map(Number);
      const cols = symbolsGrid[r]?.length ?? 10;
      const pos = posicaoNaRota(r, c, cols);
      if (pos > ultimaPosicao) {
        ultimaPosicao = pos;
        ultimaMarcacao = { row: r, col: c };
      }
    }

    let acertos = 0;
    let erros = 0;
    let omissoes = 0;
    for (let r = 0; r < symbolsGrid.length; r++) {
      const row = symbolsGrid[r];
      if (!row) continue;
      for (const cell of row) {
        const ehAlvo = cell.ehAlvo;
        const marcado = !!clickedCells[cell.uniqueKey];
        if (marcado && ehAlvo) acertos++;
        else if (marcado && !ehAlvo) erros++;
        else if (
          ehAlvo &&
          ultimaPosicao >= 0 &&
          posicaoNaRota(cell.row, cell.col, row.length) <= ultimaPosicao
        ) {
          omissoes++;
        }
      }
    }

    const pontuacaoBruta = acertos - (erros + omissoes);
    const totalAlvosAteUltimaMarcacao = acertos + omissoes;
    const totalClicks = acertos + erros;
    const precision = totalClicks > 0 ? Math.round((acertos / totalClicks) * 100) : 0;
    const avgReactionTime =
      reactionTimes.length > 0
        ? parseFloat((reactionTimes.reduce((a, b) => a + b, 0) / reactionTimes.length).toFixed(2))
        : 0;

    return {
      acertos,
      erros,
      omissoes,
      pontuacaoBruta,
      totalAlvosAteUltimaMarcacao,
      ultimaMarcacao,
      ultimaPosicao,
      // compatibilidade com telas/historico antigos
      totalTargetInstances: totalAlvosAteUltimaMarcacao,
      missed: omissoes,
      precision,
      avgReactionTime,
    };
  };

  const report = calculateFinalReport();

  // Antes do teste real: se o aparelho estiver em pé (celular na
  // vertical), mostra o aviso animado para virar na horizontal — a
  // folha A4 densa rende bem melhor deitada. No computador ou já na
  // horizontal, não aparece nada e o teste começa direto.
  const comecarTesteReal = () => {
    const emPe =
      typeof window !== "undefined" &&
      window.matchMedia("(orientation: portrait)").matches &&
      window.matchMedia("(pointer: coarse)").matches &&
      Math.min(window.innerWidth, window.innerHeight) < 900;
    if (emPe) {
      setAvisoGirarAberto(true);
    } else {
      setPhase("get_ready");
    }
  };

  return (
    <div className="space-y-4">
      {/* Mode / Level Selection */}
      {phase === "mode_select" && (
        <div className="glass rounded-3xl p-6 md:p-8 space-y-6 text-center max-w-xl mx-auto shadow-glow">
          <div className="w-16 h-16 mx-auto rounded-full bg-success/20 flex items-center justify-center text-3xl">
            🎯
          </div>
          <h2 className="text-xl md:text-2xl font-display font-bold">
            Teste Rotas · Atenção
          </h2>
          <p className="text-xs md:text-sm text-muted-foreground leading-relaxed">
            É a mesma folha nos três níveis, muda só a função: no nível 1 você procura uma
            imagem até o fim, no nível 2 procura duas imagens seguidas (o par ⊥★) até o fim e no nível 3 a imagem
            troca no meio do caminho.
          </p>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <button
              onClick={() => {
                setLevel(1);
                setEtapaExplicacao(1); setTreinoMarcados({}); setPhase("explicacao");
              }}
              className="glass p-4 rounded-2xl hover:bg-accent/20 hover:scale-[1.02] transition-all text-left flex flex-col justify-between h-36"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-success uppercase">Nível 1</span>
                  <span className="text-[10px] font-semibold text-muted-foreground">
                    ⏱ 60 segundos
                  </span>
                </div>
                <h3 className="font-bold text-sm mt-1">Atenção Concentrada</h3>
              </div>
              <p className="text-[10px] text-muted-foreground">
                Uma imagem só, do início até o fim da folha.
              </p>
            </button>
            <button
              onClick={() => {
                setLevel(2);
                setEtapaExplicacao(1); setTreinoMarcados({}); setPhase("explicacao");
              }}
              className="glass p-4 rounded-2xl hover:bg-accent/20 hover:scale-[1.02] transition-all text-left flex flex-col justify-between h-36"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-warning uppercase">Nível 2</span>
                  <span className="text-[10px] font-semibold text-muted-foreground">
                    ⏱ 120 segundos
                  </span>
                </div>
                <h3 className="font-bold text-sm mt-1">Atenção Dividida</h3>
              </div>
              <p className="text-[10px] text-muted-foreground">
                Duas imagens seguidas, nessa ordem: ⊥★. Só vale o par coladinho, até o fim da folha.
              </p>
            </button>
            <button
              onClick={() => {
                setLevel(3);
                setEtapaExplicacao(1); setTreinoMarcados({}); setPhase("explicacao");
              }}
              className="glass p-4 rounded-2xl hover:bg-accent/20 hover:scale-[1.02] transition-all text-left flex flex-col justify-between h-36"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-destructive uppercase">Nível 3</span>
                  <span className="text-[10px] font-semibold text-muted-foreground">
                    ⏱ 5 minutos
                  </span>
                </div>
                <h3 className="font-bold text-sm mt-1">Atenção Alternada</h3>
              </div>
              <p className="text-[10px] text-muted-foreground">
                Uma imagem, mas no meio troca: novo circulado, abandona a anterior.
              </p>
            </button>
          </div>

          <button
            onClick={() => onDone({ correct: 0, total: 0 })}
            className="text-xs text-muted-foreground hover:text-foreground mt-4 block mx-auto underline"
          >
            Pular Teste de Atenção
          </button>
        </div>
      )}


      {phase === "explicacao" && (() => {
        const linhas = level === 2
          ? (etapaExplicacao === 1 ? ROTAS_EXEMPLO_DIVIDIDA : ROTAS_TREINO_DIVIDIDA)
          : (etapaExplicacao === 1 ? ROTAS_EXEMPLO : ROTAS_TREINO);
        // Explicacao de cada nivel, so no inicio, na mesma folha:
        // 1 Concentrada: so o ⊥, ate o fim. 2 Dividida: o PAR seguido
        // ⊥★ (so as duas figuras coladinhas, nessa ordem), ate o fim.
        // 3 Alternada: comeca no ⊥ e, no novo circulado, troca para o ★.
        const alvosDaVolta = (modo: "exemplo" | "treino" | "gabarito", r: number): string[] => {
          if (level === 1) return [ROTAS_ALVO];
          if (level === 2) return [ROTAS_ALVO, ROTAS_EXEMPLO_NOVO_ALVO];
          const linhaTroca = modo === "exemplo" ? ROTAS_EXEMPLO_LINHA_TROCA : 2;
          return r >= linhaTroca ? [ROTAS_EXEMPLO_NOVO_ALVO] : [ROTAS_ALVO];
        };
        // Alvo casa a casa da explicacao/treino/gabarito. No nivel 2 so
        // vale o par seguido ⊥★ na ordem da rota: a casa e alvo se e o
        // ⊥ com ★ logo depois, ou o ★ com ⊥ logo antes. ⊥/★ soltos e
        // ★⊥ invertido nao sao alvo.
        const ehAlvoExplicacao = (r: number, c: number): boolean => {
          const simbolo = linhas[r]?.[c];
          if (!simbolo) return false;
          if (level !== 2) return alvosDaVolta("treino", r).includes(simbolo);
          const [parA, parB] = ROTAS_PAR_DIVIDIDA;
          const anterior = c > 0 ? linhas[r][c - 1] : linhas[r - 1]?.[linhas[r - 1].length - 1];
          const seguinte = c < linhas[r].length - 1 ? linhas[r][c + 1] : linhas[r + 1]?.[0];
          return (simbolo === parA && seguinte === parB) || (simbolo === parB && anterior === parA);
        };
        const marcados = Object.keys(treinoMarcados).filter((k) => treinoMarcados[k]);
        const acertosTreino = marcados.filter((k) => {
          const [r, c] = k.split("-").map(Number);
          return ehAlvoExplicacao(r, c);
        }).length;
        const errosTreino = marcados.length - acertosTreino;
        // Mesma correcao da folha no treino: omissao so ate a ultima
        // marcacao (posicao na rota, seguindo a minhoca); alvo depois
        // dela nao conta. Pontuacao bruta = A - (E + O).
        const posicaoTreino = (r: number, c: number) =>
          linhas.slice(0, r).reduce((acc, linha) => acc + linha.length, 0) + c;
        const ultimaPosicaoTreino = marcados.reduce((max, k) => {
          const [r, c] = k.split("-").map(Number);
          return Math.max(max, posicaoTreino(r, c));
        }, -1);
        const omissoesTreino = linhas.reduce(
          (acc, linha, r) =>
            acc +
            linha.filter(
              (_simbolo, c) =>
                ehAlvoExplicacao(r, c) &&
                !treinoMarcados[`${r}-${c}`] &&
                ultimaPosicaoTreino >= 0 &&
                posicaoTreino(r, c) <= ultimaPosicaoTreino,
            ).length,
          0,
        );
        const pontuacaoBrutaTreino = acertosTreino - (errosTreino + omissoesTreino);
        const renderRota = (modo: "exemplo" | "treino" | "gabarito") => (
          <div className="relative overflow-hidden rounded-[2rem] bg-white px-2 py-3 text-zinc-900 sm:px-4 sm:py-4">
            {/* Rota minhoca continua: uma faixa so. Vai esquerda -> direita,
                faz a curva na ponta, volta direita -> esquerda, curva de novo... */}
            <MinhocaUnida className="px-1 py-2 sm:px-2">
              {linhas.map((linha, r) => (
                <div key={r} data-minhoca-volta className={`relative flex h-8 items-center justify-between gap-0.5 px-4 sm:h-9 sm:gap-1 sm:px-6 ${r % 2 === 1 ? "flex-row-reverse" : ""}`}>
                  {r === 0 && <span className="absolute -top-3 left-1 z-20 rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-black tracking-wide text-white shadow">INÍCIO</span>}
                  {r === linhas.length - 1 && <span className="absolute -bottom-3 right-1 z-20 rounded-full bg-pink-700 px-2 py-0.5 text-[10px] font-black tracking-wide text-white shadow">FIM</span>}
                  {linha.map((simbolo, c) => {
                    const chave = `${r}-${c}`;
                    const ehAlvo = ehAlvoExplicacao(r, c);
                    // Referencia circulada DENTRO da rota, igual a folha dela,
                    // no proprio simbolo: nivel 1 so o ⊥ do inicio; nivel 2 o
                    // PAR ⊥★ do inicio circulado juntinho; nivel 3 o ⊥ do inicio e, mais
                    // embaixo, o novo ★ circulado. Sem faixa nem marcador.
                    const ehReferenciaCirculada = modo === "exemplo" && (
                      (level !== 2 && r === 0 && c === 1) ||
                      (level === 2 && r === 0 && c <= 1) ||
                      (level === 3 && r === ROTAS_EXEMPLO_LINHA_TROCA && c === 1)
                    );
                    // No nivel 2 o circulo abraça o PAR inteiro: metade
                    // esquerda no ⊥, metade direita no ★, um oval so.
                    const metadeParCirculado = level === 2 && ehReferenciaCirculada
                      ? (c === 0 ? "h-7 w-full rounded-l-full border-2 border-r-0 border-zinc-800 bg-white/70 sm:h-8" : "h-7 w-full rounded-r-full border-2 border-l-0 border-zinc-800 bg-white/70 sm:h-8")
                      : "";
                    const simboloExibido = simbolo;
                    const marcadoUsuario = !!treinoMarcados[chave];
                    const mostrarMarca = modo === "treino" ? marcadoUsuario : ehAlvo;
                    const conteudo = (
                      <>
                        <span className={`grid place-items-center text-[13px] font-bold leading-none text-zinc-900 sm:text-[15px] ${metadeParCirculado || (ehReferenciaCirculada ? "h-7 w-7 rounded-full border-2 border-zinc-800 bg-white/70 sm:h-8 sm:w-8" : "")}`} aria-label={ehReferenciaCirculada ? (level === 2 ? "Par de referência circulado juntinho: ⊥ seguido de ★. Marque só os pares ⊥★ coladinhos, nessa ordem." : `Símbolo de referência circulado: ${simboloExibido}. Dali para frente, marque os idênticos a ele.`) : undefined}>{simboloExibido}</span>
                        {mostrarMarca && !ehReferenciaCirculada && (
                          <span aria-hidden="true" className={`absolute h-[135%] w-1 rotate-[38deg] rounded-full ${modo === "treino" && !ehAlvo ? "bg-red-500" : "bg-sky-600"}`} />
                        )}
                        {modo === "gabarito" && marcadoUsuario && !ehAlvo && (
                          <span aria-hidden="true" className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-red-500 text-[11px] font-black text-white">×</span>
                        )}
                      </>
                    );
                    return modo === "treino" ? (
                      <button
                        key={chave}
                        type="button"
                        onClick={() => setTreinoMarcados((prev) => ({ ...prev, [chave]: !prev[chave] }))}
                        aria-label={`Quadradinho ${simbolo}${marcadoUsuario ? ", marcado" : ""}`}
                        aria-pressed={marcadoUsuario}
                        className="relative z-10 grid h-8 min-w-0 flex-1 place-items-center rounded-full transition hover:bg-white/80 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-pink-500 sm:h-9"
                      >
                        {conteudo}
                      </button>
                    ) : (
                      <span key={chave} className="relative z-10 grid h-8 min-w-0 flex-1 place-items-center sm:h-9">{conteudo}</span>
                    );
                  })}
                </div>
              ))}
            </MinhocaUnida>
          </div>
        );
        return (
          <div className="relative mx-auto w-full max-w-6xl rounded-[2rem] bg-white p-4 text-zinc-900 shadow-card sm:p-7">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-center font-serif text-lg font-bold text-sky-700 sm:text-left">Folha de Respostas – ROTA C · Nível {level} · {ROTAS_NIVEIS[level].nome}</p>
                <p className="mt-1 text-xs font-black uppercase tracking-wide text-pink-600">Etapa {etapaExplicacao} de 3</p>
              </div>
              {level === 3 && (<button
                type="button"
                onClick={() => {
                  const audio = audioExplicacaoRef.current;
                  if (!audio) return;
                  if (audioExplicacaoAberto) {
                    audio.pause();
                    setAudioExplicacaoAberto(false);
                  } else {
                    void audio.play();
                    setAudioExplicacaoAberto(true);
                  }
                }}
                aria-label={audioExplicacaoAberto ? "Fechar áudio da explicação" : "Abrir áudio da explicação em voz natural"}
                title={audioExplicacaoAberto ? "Fechar áudio" : "Ouvir explicação em voz natural"}
                className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-3 text-xs font-bold shadow transition active:scale-95 ${audioExplicacaoAberto ? "bg-pink-600 text-white" : "bg-zinc-100 text-zinc-700"}`}
              >
                {audioExplicacaoAberto ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
                <span className="hidden sm:inline">{audioExplicacaoAberto ? "Áudio aberto" : "Áudio fechado"}</span>
              </button>)}
              <audio
                ref={audioExplicacaoRef}
                src={rotasExplicacaoAudio}
                preload="none"
                onEnded={() => setAudioExplicacaoAberto(false)}
              />
            </div>

            {etapaExplicacao === 1 && (
              <>
                <p className="mt-4 font-serif text-base leading-relaxed sm:text-xl">
                  <b>INSTRUÇÕES:</b> Esta folha mostra um desenho com um caminho trilhado em zigue-zague.{" "}
                  {level === 1 && "Você deverá marcar todos os símbolos idênticos ao circulado no início da rota, do começo até o fim da folha. É uma imagem só, ela não troca."}
                  {level === 2 && "Você deverá marcar o par de imagens seguidas circulado juntinho no início da rota: o ⊥ coladinho no ★, nessa ordem. Só vale quando as duas vêm uma atrás da outra, do começo até o fim da folha. ⊥ sozinho, ★ sozinha ou o par invertido ★⊥ não valem."}
                  {level === 3 && "Você deverá marcar todos os símbolos idênticos ao circulado no início da rota. Quando aparecer um novo símbolo circulado durante o caminho, você deverá abandonar o anterior e começar a marcar o novo símbolo, idêntico a esse circulado."}
                </p>
                <p className="mt-3 font-serif text-base sm:text-xl">Veja o exemplo:</p>
              </>
            )}
            {etapaExplicacao === 2 && (
              <p className="mt-4 font-serif text-base leading-relaxed sm:text-xl">
                Execute o treino. Veja o desenho logo abaixo, com a rota em azul.{" "}
                {level === 1 && "Temos o símbolo circulado. Marque todos os idênticos a ele que aparecem no caminho, até o fim, conforme o exemplo."}
                {level === 2 && "Temos o par circulado juntinho: ⊥ seguido de ★. Marque as duas figuras de cada par ⊥★ coladinho que aparecer no caminho, até o fim, conforme o exemplo. Imagem solta ou par invertido não marca."}
                {level === 3 && "Temos o símbolo circulado. Marque todos os idênticos que aparecem no caminho e, quando aparecer o novo circulado, abandone o anterior e marque só os idênticos ao novo, conforme o exemplo."}
              </p>
            )}
            {etapaExplicacao === 3 && (
              <p className="mt-4 font-serif text-base leading-relaxed sm:text-xl">Confira no gabarito a seguir seus acertos.</p>
            )}

            <div className="mt-4 flex items-center gap-3">
              {level !== 2 && (
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-[3px] border-zinc-800 bg-white text-4xl font-black" aria-label="Símbolo circulado no início da rota">{ROTAS_ALVO}</span>
              )}
              {level === 2 && (
                <span className="grid h-14 shrink-0 place-items-center rounded-full border-[3px] border-zinc-800 bg-white px-4 text-4xl font-black" aria-label="Par circulado juntinho no início da rota: ⊥ seguido de ★">{ROTAS_PAR_DIVIDIDA[0]}{ROTAS_PAR_DIVIDIDA[1]}</span>
              )}
              <span className="text-sm font-semibold text-zinc-600">
                {level === 1 && "Símbolo circulado no início da rota: marque todos os idênticos a ele, até o fim da folha."}
                {level === 2 && "Par circulado juntinho no início da rota: procure o ⊥ coladinho no ★, nessa ordem, e marque as duas figuras do par. ⊥ sozinho, ★ sozinha ou ★⊥ invertido não vale."}
                {level === 3 && "Símbolo circulado no início da rota: marque todos os idênticos a ele, até aparecer o novo circulado."}
              </span>
            </div>
            {level === 3 && (
              <p className="mt-2 text-xs font-semibold leading-snug text-zinc-600">Mais embaixo, dentro da própria rota, aparece outro símbolo circulado, do mesmo jeitinho do início. Dali para frente, marque só os idênticos a esse novo circulado; o anterior não vale mais.</p>
            )}
            <div className="mt-3">{renderRota(etapaExplicacao === 1 ? "exemplo" : etapaExplicacao === 2 ? "treino" : "gabarito")}</div>

            {etapaExplicacao === 2 && (
              <p className="mt-3 text-sm font-bold text-zinc-700">Marcados: {marcados.length} · toque de novo para desmarcar.</p>
            )}
            {etapaExplicacao === 3 && (
              <>
                <div className="mt-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                  <div className="rounded-2xl bg-green-50 p-3"><p className="text-2xl font-black text-green-700">{acertosTreino}</p><p className="text-xs font-bold">Acertos (A)</p></div>
                  <div className="rounded-2xl bg-red-50 p-3"><p className="text-2xl font-black text-red-700">{errosTreino}</p><p className="text-xs font-bold">Erros (E)</p></div>
                  <div className="rounded-2xl bg-amber-50 p-3"><p className="text-2xl font-black text-amber-700">{omissoesTreino}</p><p className="text-xs font-bold">Omissões (O)</p></div>
                  <div className="rounded-2xl bg-sky-50 p-3"><p className="text-2xl font-black text-sky-700">{pontuacaoBrutaTreino}</p><p className="text-xs font-bold">Pontuação bruta</p></div>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-zinc-700">
                  Como é avaliado: <b>Acertos</b> são as figuras marcadas dentro do alvo (idênticas ao circulado);{" "}
                  <b>Erros</b> são as marcadas fora do alvo; <b>Omissões</b> são os alvos que deveriam ter sido marcados e não foram —{" "}
                  contados <b>só até a sua última marcação</b>. O que ficou depois dela não conta.{" "}
                  <b>Pontuação bruta = {acertosTreino} − ({errosTreino} + {omissoesTreino}) = {pontuacaoBrutaTreino}.</b>
                </p>
                <p className="mt-4 font-serif text-base italic sm:text-lg">Alguma dúvida? Pergunte ao avaliador ou aguarde um novo aviso antes de virar a folha.</p>
              </>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => etapaExplicacao === 1 ? setPhase("mode_select") : setEtapaExplicacao((e) => (e - 1) as 1 | 2 | 3)}
                className="inline-flex items-center gap-2 rounded-full bg-zinc-100 px-4 py-3 text-sm font-bold transition active:scale-95"
              >
                ‹ {etapaExplicacao === 1 ? "Voltar" : "Etapa anterior"}
              </button>
              <span className="flex gap-1.5" aria-label={`Etapa ${etapaExplicacao} de 3`}>
                {[1,2,3].map((n) => <span key={n} className={`h-2.5 w-8 rounded-full ${n <= etapaExplicacao ? "bg-pink-600" : "bg-zinc-200"}`} />)}
              </span>
              {etapaExplicacao < 3 ? (
                <button type="button" onClick={() => setEtapaExplicacao((e) => (e + 1) as 1 | 2 | 3)} className="inline-flex items-center gap-2 rounded-full bg-pink-600 px-5 py-3 text-sm font-black text-white shadow-glow transition active:scale-95">
                  {etapaExplicacao === 1 ? "Execute o treino" : "Confira o gabarito"} ›
                </button>
              ) : (
                <button type="button" onClick={comecarTesteReal} className="inline-flex items-center gap-2 rounded-full bg-pink-600 px-5 py-3 text-sm font-black text-white shadow-glow transition active:scale-95">
                  Começar o teste ›
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Aviso animado antes do teste real: virar o aparelho na
          horizontal para o melhor desempenho na folha. Só aparece
          com o celular em pé; fechar volta para o gabarito do
          treino, sem começar o teste. */}
      {avisoGirarAberto && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-zinc-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Aconselhamos virar o aparelho na horizontal para o melhor desempenho"
          onClick={() => setAvisoGirarAberto(false)}
        >
          <style>{`
            @keyframes rotas-girar-aparelho {
              0%, 18% { transform: rotate(0deg); }
              55%, 82% { transform: rotate(-90deg); }
              100% { transform: rotate(0deg); }
            }
            @keyframes rotas-seta-girar {
              0%, 18% { opacity: 0.25; transform: rotate(0deg); }
              55%, 82% { opacity: 1; transform: rotate(-24deg); }
              100% { opacity: 0.25; transform: rotate(0deg); }
            }
            @media (prefers-reduced-motion: reduce) {
              .rotas-aparelho-animado, .rotas-seta-animada { animation: none !important; }
            }
          `}</style>
          <div
            className="relative w-full max-w-sm rounded-[2rem] bg-white p-6 text-center text-zinc-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setAvisoGirarAberto(false)}
              aria-label="Fechar aviso"
              title="Fechar"
              className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full bg-zinc-100 text-zinc-700 transition active:scale-95"
            >
              <X className="h-5 w-5" />
            </button>

            {/* Desenho em movimento: o aparelho gira de em pé para
                deitado, com a folhinha da rota dentro da tela. */}
            <div className="relative mx-auto grid h-44 w-44 place-items-center" aria-hidden="true">
              <svg className="rotas-seta-animada absolute inset-0 h-full w-full text-pink-600" style={{ animation: "rotas-seta-girar 2.6s ease-in-out infinite" }} viewBox="0 0 176 176" fill="none">
                <path d="M140 44a62 62 0 1 0 12 58" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeDasharray="2 10" />
                <path d="M152 82v22h-22" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <div
                className="rotas-aparelho-animado relative h-32 w-[4.25rem] rounded-[1.1rem] border-[5px] border-zinc-900 bg-sky-50 shadow-lg"
                style={{ animation: "rotas-girar-aparelho 2.6s ease-in-out infinite" }}
              >
                <span className="absolute left-1/2 top-1.5 h-1.5 w-8 -translate-x-1/2 rounded-full bg-zinc-900" />
                <span className="absolute inset-x-2 top-6 space-y-1.5">
                  <span className="block h-2.5 rounded-full bg-sky-300" />
                  <span className="ml-3 block h-2.5 rounded-full bg-sky-200" />
                  <span className="block h-2.5 rounded-full bg-sky-300" />
                  <span className="ml-3 block h-2.5 rounded-full bg-sky-200" />
                  <span className="block h-2.5 rounded-full bg-sky-300" />
                </span>
                <span className="absolute bottom-1.5 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full border-2 border-zinc-900" />
              </div>
            </div>

            <h3 className="mt-1 text-xl font-black leading-tight">Vire o aparelho na horizontal 📱↔️</h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600">
              Para o <b>melhor desempenho</b> no Teste Rotas, aconselhamos fazer o teste
              com o aparelho <b>deitado, na horizontal</b>: a folha fica maior e os
              símbolos, mais fáceis de marcar.
            </p>
            <button
              type="button"
              onClick={() => { setAvisoGirarAberto(false); setPhase("get_ready"); }}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-pink-600 px-5 py-3.5 text-sm font-black text-white shadow-glow transition active:scale-95"
            >
              Entendi, começar o teste ›
            </button>
            <button
              type="button"
              onClick={() => setAvisoGirarAberto(false)}
              className="mt-2 text-xs font-bold text-zinc-500 underline"
            >
              Fechar e voltar
            </button>
          </div>
        </div>
      )}

      {/* Intro Instructions Panel */}
      {phase === "intro" && (
        <div className="glass rounded-3xl p-6 md:p-8 space-y-6 max-w-xl mx-auto shadow-glow text-left">
          <TestHeader
            title={`Nível ${level} · ${ROTAS_NIVEIS[level].nome}`}
            subtitle="Pronto para começar"
          />
          <ul className="space-y-2 mb-4">
            <li className="text-xs md:text-sm flex items-start gap-2 p-3 rounded-xl bg-secondary/40 border border-border">
              <span className="text-primary font-bold">•</span>
              <span>
                Você terá <strong>{levelSecondsLabel(level)}</strong> para completar o teste.
              </span>
            </li>
          </ul>

          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => setPhase("get_ready")}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl gradient-primary text-primary-foreground font-semibold shadow-glow animate-pulse cursor-pointer"
            >
              <Play className="h-4 w-4" /> [COMEÇAR]
            </button>
            <button
              onClick={() => setPhase("mode_select")}
              className="px-4 py-3 rounded-xl glass text-xs font-semibold cursor-pointer"
            >
              Voltar ao Níveis
            </button>
          </div>
        </div>
      )}

      {/* Countdown Panel */}
      {phase === "get_ready" && (
        <div className="glass rounded-3xl p-10 space-y-6 text-center max-w-md mx-auto shadow-glow flex flex-col items-center justify-center min-h-[350px]">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Prepare-se...
          </span>

          <motion.div
            key={readyCountdown}
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 300, damping: 15 }}
            className="text-6xl font-display font-black text-primary"
          >
            {readyCountdown}
          </motion.div>
        </div>
      )}

      {/* Active Game Loop Screen */}
      {phase === "playing" && (
        <div
          onTouchStart={deslizeInicio}
          onTouchEnd={deslizeFim}
          onTouchCancel={() => { toqueDeslizeRef.current = null; }}
          onClickCapture={cliqueAposDeslize}
          className="relative mx-auto flex h-[calc(100dvh-6.75rem)] min-h-[460px] w-full flex-col sm:h-[calc(100dvh-8.25rem)] sm:min-h-[520px] sm:max-w-[800px]"
        >
          {/* Folha de teste limpa, igual à folha dela: sem explicação
              durante, sem lupa/popup e sem "Ache ?". A referência é só
              o símbolo circulado dentro da própria rota. Só o tempo
              (e acertos/erros no desktop) flutua no cantinho. */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-2 p-1.5 [&>*]:pointer-events-auto">
            <div />
            <div className="flex items-center gap-1.5 text-[11px] font-semibold">
              <span className="inline-flex h-9 items-center gap-1 rounded-full bg-background/80 px-2.5 shadow backdrop-blur" title="Tempo restante">
                <Timer className={`h-4 w-4 ${timeRemaining <= 10 ? "animate-pulse text-destructive" : "text-primary"}`} />
                <span className={`font-display font-bold ${timeRemaining <= 10 ? "text-destructive" : "text-foreground"}`}>
                  {Math.floor(timeRemaining / 60)}:{(timeRemaining % 60).toString().padStart(2, "0")}
                </span>
              </span>
              <span className="hidden h-9 items-center gap-2 rounded-full bg-background/80 px-2.5 shadow backdrop-blur sm:inline-flex" title="Acertos e erros">
                <span className="text-success-glow">✓ <b>{hits}</b></span>
                <span className="text-destructive-glow">✗ <b>{errors}</b></span>
              </span>
            </div>
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[3px] bg-secondary/60">
            <div className="h-full gradient-primary transition-all" style={{ width: `${Math.min(100, Math.max(0, ((lastClickedRow + 1) / Math.max(1, symbolsGrid.length)) * 100))}%` }} />
          </div>

          {/* Grade grandona ocupando a tela; quadradinhos clicaveis. */}
          <div className="mx-auto min-h-0 w-full flex-1 glass rounded-3xl p-1.5 shadow-glow bg-background/25 sm:max-w-[720px] sm:p-2">
            <div ref={gridScrollRef} className="relative flex h-full flex-col gap-1 overflow-y-auto overscroll-contain rounded-2xl border border-zinc-200 bg-white px-1 pb-10 pt-12 shadow-[inset_0_0_0_1px_rgba(0,0,0,0.03),0_18px_45px_rgba(0,0,0,0.10)] select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-1.5 sm:px-3">
              {/* SVG worm path overlay */}
              {snakePathD && (
                <svg
                  className="absolute inset-0 w-full pointer-events-none z-0"
                  style={{ height: gridScrollRef.current?.scrollHeight || "100%" }}
                >
                  {/* Rota minhoca continua: uma faixa so, ligando as voltas
                      com curva nas pontas (contorno + faixa azul clara).
                      Sem sombreamento verde de acompanhamento: onde a
                      pessoa ja passou quem mostra sao as marcacoes
                      (circulo/r risco azul no acerto, vermelho no erro). */}
                  <path
                    d={snakePathD}
                    stroke="#7dd3fc"
                    strokeWidth={(rowPositions[0]?.h ?? 44) + 3}
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={snakePathD}
                    stroke="#bae6fd"
                    strokeWidth={rowPositions[0]?.h ?? 44}
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
              {(() => {
                let lastSectionIdx = -1;
                const seenSections = new Set<number>();
                return symbolsGrid.map((row, rowIndex) => {
                  const isPastSection = level === 3 && Math.floor(rowIndex / SECTION_SIZE) < activeSection;
                  const sectionIdx = Math.floor(rowIndex / SECTION_SIZE);
                  const sectionTargets = SECTION_SYMBOLS[level]?.[sectionIdx] ?? [];

                  const isNewSection = sectionIdx > 0 && sectionIdx !== lastSectionIdx && !seenSections.has(sectionIdx);
                  if (sectionIdx !== lastSectionIdx) {
                    lastSectionIdx = sectionIdx;
                    seenSections.add(sectionIdx);
                  }

                  // Referencia circulada DENTRO da rota, igual a folha dela:
                  // nivel 1 so no inicio (uma imagem ate o fim); nivel 2
                  // so no inicio, o PAR ⊥★ circulado juntinho num oval
                  // so; nivel 3 tambem mais embaixo, quando o
                  // simbolo muda. E uma posicao da rota (nao clicavel, nao
                  // conta), com circulo fino. Sem faixa nem marcador escrito.
                  const mostrarReferencia = rowIndex === 0 || (level === 3 && isNewSection);
                  const referenciaNaEntrada = rowIndex % 2 === 0; // volta vai E->D: entrada a esquerda; volta D->E: entrada a direita
                  const referenciasCirculadas = !mostrarReferencia ? null : level === 2 ? (
                    <span
                      key={`referencia-par-${rowIndex}`}
                      role="img"
                      aria-label="Par circulado juntinho no início da rota: ⊥ seguido de ★. Marque só os pares ⊥★ coladinhos, nessa ordem."
                      title="Par circulado juntinho: ⊥ seguido de ★"
                      style={{ gridColumn: "span 2" }}
                      className="relative z-20 mx-auto flex aspect-[2/1] w-full min-w-0 items-center justify-center gap-1 rounded-full border-[3px] border-zinc-800 bg-white/80"
                    >
                      <span className="flex scale-[0.82] items-center justify-center sm:scale-100">{SYMBOL_REGISTRY[ROTAS_PAR_DIVIDIDA[0]]?.render(19)}</span>
                      <span className="flex scale-[0.82] items-center justify-center sm:scale-100">{SYMBOL_REGISTRY[ROTAS_PAR_DIVIDIDA[1]]?.render(19)}</span>
                    </span>
                  ) : sectionTargets.map((tid) => (
                    <span
                      key={`referencia-${rowIndex}-${tid}`}
                      role="img"
                      aria-label={rowIndex === 0 ? "Símbolo circulado no início da rota" : "Novo símbolo circulado na rota"}
                      title={rowIndex === 0 ? "Símbolo circulado no início da rota" : "Novo símbolo circulado na rota"}
                      className="relative z-20 mx-auto flex h-7 w-full min-w-0 items-center justify-center rounded-full border-2 border-zinc-800 bg-white/80 sm:h-8"
                    >
                      <span className="flex scale-[0.82] items-center justify-center sm:scale-100">{SYMBOL_REGISTRY[tid]?.render(19)}</span>
                    </span>
                  ));
                  return (
                    <Fragment key={rowIndex}>
                      <div
                        ref={(el) => { if (el) rowElRefs.current.set(rowIndex, el); else rowElRefs.current.delete(rowIndex); }}
                        className={`relative z-10 flex items-center gap-0.5 rounded-full bg-transparent px-3 py-0.5 transition-opacity duration-300 sm:gap-1 sm:px-5 sm:py-0.5 ${
                          isPastSection ? "opacity-35" : ""
                        }`}
                      >
                        {rowIndex === 0 && <span className="absolute -top-2 left-3 z-20 rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-black tracking-wide text-white shadow">INÍCIO</span>}
                        {rowIndex === symbolsGrid.length - 1 && <span className={`absolute -bottom-2 z-20 rounded-full bg-pink-700 px-2 py-0.5 text-[10px] font-black tracking-wide text-white shadow ${rowIndex % 2 === 0 ? "right-3" : "left-3"}`}>FIM</span>}
                        <div
                          className="grid w-full items-center gap-x-0.5 gap-y-0 sm:gap-x-1"
                          style={{ gridTemplateColumns: `repeat(${row.length + (mostrarReferencia ? sectionTargets.length : 0)}, minmax(0, 1fr))` }}
                        >
                          {referenciaNaEntrada && referenciasCirculadas}
                          {row.map((cell) => {
                            const result = clickedCells[cell.uniqueKey];
                            const isClicked = !!result;
                            const isCorrect = result?.correct;

                            const symSize = 16;

                            return (
                              <button
                                key={cell.uniqueKey}
                                onClick={() => handleCellClick(cell)}
                                aria-label={`Quadradinho linha ${cell.row + 1}, coluna ${cell.col + 1}${isClicked ? (isCorrect ? ", marcado correto" : ", marcado errado") : ""}`}
                                className={`relative mx-auto flex h-7 w-full min-w-0 cursor-pointer items-center justify-center rounded-full border-2 transition-all sm:h-8 ${focusCell.row === cell.row && focusCell.col === cell.col && !isClicked ? "ring-4 ring-pink-500/80 " : ""}${
                                  isClicked
                                    ? isCorrect
                                      ? "border-success bg-success/20 shadow-success-glow"
                                      : "border-destructive bg-destructive/20 shadow-destructive-glow animate-shake"
                                    : "border-transparent bg-transparent hover:bg-white/80 hover:border-primary/40 active:scale-90"
                                }`}
                                disabled={isClicked}
                              >
                                <span className="flex scale-[0.82] items-center justify-center sm:scale-100">{SYMBOL_REGISTRY[cell.id]?.render(symSize)}</span>
                                {isClicked && (
                                  <span aria-hidden="true" className={`pointer-events-none absolute h-[135%] w-1 rotate-[38deg] rounded-full ${isCorrect ? "bg-sky-600" : "bg-red-500"}`} />
                                )}

                              {/* Float indicator badge */}
                              {isClicked && (
                                <motion.span
                                  initial={{ opacity: 1, y: 0, scale: 0.8 }}
                                  animate={{ opacity: 0, y: -25, scale: 1.1 }}
                                  transition={{ duration: 0.65, ease: "easeOut" }}
                                  className={`absolute text-[10px] font-bold pointer-events-none ${
                                    isCorrect ? "text-success-glow" : "text-destructive-glow"
                                  }`}
                                >
                                  {result.scoreDelta > 0
                                    ? `+${result.scoreDelta}`
                                    : result.scoreDelta}
                                </motion.span>
                              )}
                            </button>
                          );
                        })}
                          {!referenciaNaEntrada && referenciasCirculadas}
                      </div>
                      </div>
                    </Fragment>
                );
              });
              })()}
            </div>
          </div>

        </div>
      )}

      {/* Game Report/Result Dashboard */}
      {phase === "result" && (
        <div className="glass rounded-3xl p-6 md:p-8 max-w-4xl mx-auto shadow-glow space-y-6">
          <div className="text-center">
            <div className="w-16 h-16 mx-auto rounded-full bg-primary/20 flex items-center justify-center text-3xl mb-3 shadow-glow">
              🏆
            </div>
            <h2 className="text-2xl font-display font-bold">Treino Finalizado!</h2>
            <p className="text-muted-foreground text-xs mt-1">
              Nível {level} · {ROTAS_NIVEIS[level].nome} — corrigido igual à folha.
            </p>
          </div>

          {/* Pontuacao bruta em destaque: A - (E + O) */}
          <div className="rounded-3xl border-2 border-primary/40 bg-primary/10 p-5 text-center">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Pontuação bruta
            </span>
            <p className="mt-1 font-display text-5xl font-black text-primary-glow">
              {report.pontuacaoBruta}
            </p>
            <p className="mt-2 text-sm font-semibold">
              {report.acertos} acertos − ({report.erros} erros + {report.omissoes} omissões) ={" "}
              {report.pontuacaoBruta}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-success/40 bg-success/10 p-4 text-center">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Acertos (A)
              </span>
              <p className="mt-1 font-display text-2xl font-black text-success-glow">{report.acertos}</p>
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                {level === 2 ? "Figuras marcadas dos pares ⊥★ coladinhos, nessa ordem." : "Marcadas dentro do alvo, idênticas ao circulado."}
              </p>
            </div>
            <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-center">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Erros (E)
              </span>
              <p className="mt-1 font-display text-2xl font-black text-destructive-glow">{report.erros}</p>
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                Marcadas fora do alvo.
              </p>
            </div>
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-center">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Omissões (O)
              </span>
              <p className="mt-1 font-display text-2xl font-black text-amber-500">{report.omissoes}</p>
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                Alvos que deveriam ter sido marcados e não foram.
              </p>
            </div>
          </div>

          <div className="space-y-2 rounded-2xl bg-secondary/40 p-4 text-sm leading-relaxed">
            <p>
              <b>Até onde conta:</b>{" "}
              {report.ultimaMarcacao
                ? `só até a sua última marcação (volta ${report.ultimaMarcacao.row + 1} da rota), que é onde você chegou quando o tempo acabou.`
                : "você não fez nenhuma marcação, então não há omissão para contar."}{" "}
              Alvo depois da última marcação <b>não</b> conta como omissão.
            </p>
            <p>
              <b>Alvos até a última marcação:</b> {report.totalAlvosAteUltimaMarcacao} (
              {report.acertos} marcados + {report.omissoes} omitidos).
            </p>
            <p className="text-muted-foreground">
              Precisão das marcações: {report.precision}% · reação média: {report.avgReactionTime}s.
              A folha não traz nota de corte aqui, então o resultado é a pontuação bruta, sem inventar aprovado/reprovado.
            </p>
          </div>

          {/* Gabarito na folha: onde a pessoa errou, omitiu e acertou */}
          <div className="space-y-3 rounded-3xl border-2 border-sky-300/60 bg-white/70 p-4 dark:bg-black/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-lg font-black">Gabarito — onde você errou e omitiu</h3>
              <div className="flex gap-1 rounded-full bg-secondary/60 p-1 text-xs font-bold">
                <button onClick={() => setGabaritoFiltro("todos")} className={`rounded-full px-3 py-1.5 cursor-pointer ${gabaritoFiltro === "todos" ? "bg-sky-600 text-white shadow" : ""}`}>Folha toda</button>
                <button onClick={() => setGabaritoFiltro("erros_omissoes")} className={`rounded-full px-3 py-1.5 cursor-pointer ${gabaritoFiltro === "erros_omissoes" ? "bg-red-600 text-white shadow" : ""}`}>Só erros e omissões</button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px] font-bold">
              <span className="rounded-full bg-sky-100 px-2.5 py-1 text-sky-800">╱ risco azul = acerto ({report.acertos})</span>
              <span className="rounded-full bg-red-100 px-2.5 py-1 text-red-800">✗ vermelho = erro, marcou fora do alvo ({report.erros})</span>
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-800">◌ amarelo = omissão, era alvo e não marcou ({report.omissoes})</span>
              <span className="rounded-full bg-zinc-200 px-2.5 py-1 text-zinc-600">apagadinho = depois da última marcação, não conta</span>
            </div>
            <div className="max-h-[65vh] overflow-y-auto pr-1 scrollbar-thin">
              <MinhocaUnida className="px-1 py-2">
              {symbolsGrid.map((row, rowIndex) => {
                const sectionIdx = Math.floor(rowIndex / SECTION_SIZE);
                const sectionTargets = SECTION_SYMBOLS[level]?.[sectionIdx] ?? [];
                const mostrarReferencia = rowIndex === 0 || (level === 3 && rowIndex % SECTION_SIZE === 0);
                const referenciaNaEntrada = rowIndex % 2 === 0;
                const referencias = !mostrarReferencia ? null : level === 2 ? (
                  <span key={`gab-ref-par-${rowIndex}`} title="Par circulado juntinho de referência: ⊥ seguido de ★" className="relative z-20 flex h-7 w-12 shrink-0 items-center justify-center gap-0.5 rounded-full border-2 border-zinc-800 bg-white">
                    {SYMBOL_REGISTRY[ROTAS_PAR_DIVIDIDA[0]]?.render(15)}
                    {SYMBOL_REGISTRY[ROTAS_PAR_DIVIDIDA[1]]?.render(15)}
                  </span>
                ) : sectionTargets.map((tid) => (
                  <span key={`gab-ref-${rowIndex}-${tid}`} title="Símbolo circulado de referência" className="relative z-20 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-zinc-800 bg-white">
                    {SYMBOL_REGISTRY[tid]?.render(15)}
                  </span>
                ));
                return (
                  <div key={`gab-${rowIndex}`} data-minhoca-volta className="relative flex h-8 items-center gap-0.5 px-3 sm:px-5">
                    <span className="w-7 shrink-0 text-[10px] font-black text-sky-800 dark:text-sky-200">
                      {rowIndex + 1} {rowIndex % 2 === 0 ? "→" : "←"}
                    </span>
                    {referenciaNaEntrada && referencias}
                    <div className="grid w-full min-w-0 items-center gap-x-0.5" style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}>
                      {row.map((cell) => {
                        const cols = row.length;
                        const pos = cell.row * cols + (cell.row % 2 === 0 ? cell.col : cols - 1 - cell.col);
                        const ehAlvo = cell.ehAlvo;
                        const marcado = !!clickedCells[cell.uniqueKey];
                        const tipo = marcado && ehAlvo ? "acerto" : marcado ? "erro" : ehAlvo && report.ultimaPosicao >= 0 && pos <= report.ultimaPosicao ? "omissao" : ehAlvo ? "depois" : "neutro";
                        const ehUltima = report.ultimaMarcacao?.row === cell.row && report.ultimaMarcacao?.col === cell.col;
                        const apagado = gabaritoFiltro === "erros_omissoes" && tipo !== "erro" && tipo !== "omissao";
                        return (
                          <span
                            key={`gab-${cell.uniqueKey}`}
                            title={tipo === "acerto" ? "Acerto" : tipo === "erro" ? "Erro: você marcou fora do alvo" : tipo === "omissao" ? "Omissão: era alvo e você não marcou" : tipo === "depois" ? "Alvo depois da última marcação: não conta" : undefined}
                            className={`relative mx-auto flex h-7 w-full min-w-0 items-center justify-center rounded-full ${apagado ? "opacity-20 grayscale" : ""} ${
                              tipo === "erro" ? "border-[3px] border-red-600 bg-red-200/80" :
                              tipo === "omissao" ? "border-[3px] border-dashed border-amber-500 bg-amber-200/80" :
                              tipo === "acerto" ? "border-2 border-sky-600 bg-white/70" :
                              tipo === "depois" ? "opacity-40" : ""
                            } ${ehUltima ? "ring-4 ring-pink-500" : ""}`}
                          >
                            {SYMBOL_REGISTRY[cell.id]?.render(13)}
                            {tipo === "acerto" && <span aria-hidden="true" className="pointer-events-none absolute h-[135%] w-1 rotate-[38deg] rounded-full bg-sky-600" />}
                            {tipo === "erro" && <span aria-hidden="true" className="pointer-events-none absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-black text-white">✗</span>}
                            {tipo === "omissao" && <span aria-hidden="true" className="pointer-events-none absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[10px] font-black text-white">!</span>}
                            {ehUltima && <span className="pointer-events-none absolute -bottom-2 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-pink-600 px-1.5 text-[8px] font-black text-white">última</span>}
                          </span>
                        );
                      })}
                    </div>
                    {!referenciaNaEntrada && referencias}
                  </div>
                );
              })}
              </MinhocaUnida>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Segue a rota igual uma minhoca: volta ímpar da esquerda para a direita, volta par da direita para a esquerda.
              {level === 3 ? " No nível 3, quando aparece um novo símbolo circulado, o alvo troca dali para frente." : ""}
              {level === 2 ? " No nível 2, só vale o par seguido ⊥★, nessa ordem: ⊥ sozinho, ★ sozinha ou ★⊥ invertido é erro se marcar." : ""}
            </p>
          </div>

          {/* Historical progression log */}
          {history.length > 1 && (
            <div className="bg-black/10 p-4 rounded-2xl border border-border/10 space-y-2">
              <h4 className="text-xs font-bold text-muted-foreground uppercase flex items-center gap-1.5">
                📈 Histórico de Evolução
              </h4>
              <div className="max-h-36 overflow-y-auto space-y-1.5 scrollbar-thin">
                {history.map((record, index) => (
                  <div
                    key={index}
                    className="flex justify-between items-center text-xs p-2 rounded bg-black/25"
                  >
                    <span className="text-[10px] text-muted-foreground">{record.date}</span>
                    <span className="font-semibold">Nível {record.level} · {ROTAS_NIVEIS[record.level as 1 | 2 | 3]?.nome ?? ""}</span>
                    <span className="text-success-glow">{record.hits} acertos</span>
                    <span className="font-bold">{record.grossScore ?? record.score} bruta</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => {
                onDone({ correct: report.acertos, total: report.totalAlvosAteUltimaMarcacao });
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl gradient-primary text-primary-foreground font-semibold shadow-glow animate-pulse cursor-pointer"
            >
              Concluir Teste e Avançar <ArrowRight className="h-4 w-4" />
            </button>

            <button
              onClick={() => setPhase("mode_select")}
              className="px-4 py-3 rounded-xl glass text-xs font-semibold cursor-pointer"
            >
              Refazer Exercício
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ===================== TEST 3: MEMÓRIA RÁPIDA =====================

function Memoria({
  speech,
  onDone,
}: {
  speech: ReturnType<typeof useSpeech>;
  onDone: (r: { items: number }) => void;
}) {
  const MEM_SECS = 60;
  const WRITE_SECS = 120;
  const [phase, setPhase] = useState<"intro" | "memorize" | "write" | "done">("intro");
  const [time, setTime] = useState(MEM_SECS);
  const [text, setText] = useState("");

  const score = useMemo(() => {
    const items = text
      .split(/[\n,;]+/)
      .map((x) => x.trim())
      .filter(Boolean);
    // Cada elemento da imagem pontua no máximo 1 vez, mesmo que o aluno
    // escreva sinônimos (ex: "casa" e "residencia").
    let hits = 0;
    for (const element of COMPLETE_MEMORY_ELEMENTS) {
      if (items.some((userItem) => isValidAnswer(userItem, element.aliases))) {
        hits++;
      }
    }
    return hits;
  }, [text]);

  useEffect(() => {
    if (phase === "intro")
      speech.speak(
        "Teste de Memória Rápida. Dica para você ter uma boa pontuação neste teste: não tente memorizar os desenhos de forma individual, faça o agrupamento por elementos. Por exemplo, ao memorizar uma casa, não grave apenas o conceito de casa, mas sim todos os seus componentes: casa, janela, telhado, caminho, chaminé e fumaça.",
      );
  }, [phase, speech]);

  useEffect(() => {
    if (phase !== "memorize" && phase !== "write") return;
    if (time <= 0) {
      if (phase === "memorize") {
        speech.speak("Tempo! Agora escreva tudo que lembrar.");
        setPhase("write");
        setTime(WRITE_SECS);
      } else {
        setPhase("done");
        speech.speak("Tempo encerrado.");
      }
      return;
    }
    const id = setTimeout(() => setTime((t) => t - 1), 1000);
    return () => clearTimeout(id);
  }, [phase, time, speech]);

  function finish() {
    onDone({ items: score });
  }

  function restart() {
    speech.stop();
    setText("");
    setTime(MEM_SECS);
    setEtapaExplicacao(1); setTreinoMarcados({}); setPhase("explicacao");
  }

  return (
    <div className="glass rounded-3xl p-5 md:p-6 shadow-card">
      <TestHeader title="2/3 · Memória Rápida" subtitle="Memorize e liste o máximo de objetos" />
      {phase === "intro" && (
        <Intro
          bullets={[
            "Você verá uma cena por 30 segundos.",
            "Memorize o maior número de objetos possível.",
            "Depois, terá 60 segundos para escrever a lista.",
            "Separe os itens por vírgula ou por linha.",
          ]}
          onStart={() => {
            speech.stop();
            setText("");
            setTime(MEM_SECS);
            setPhase("memorize");
          }}
          speech={speech}
          replayText="Memorize a cena por trinta segundos. Depois liste tudo que conseguir lembrar."
        />
      )}
      {phase === "memorize" && (
        <div>
          <div className="flex items-center justify-between mb-2 text-sm">
            <span className="font-semibold">Memorize agora</span>
            <span
              className={`font-display text-lg ${
                time <= 5 ? "text-destructive" : "text-foreground"
              }`}
            >
              {time}s
            </span>
          </div>
          <div className="rounded-2xl bg-white border border-border overflow-hidden flex justify-center p-2">
            <img
              src={memoriaImg}
              alt="Cena para memorizar"
              className="w-full max-w-4xl max-h-[70vh] object-contain rounded-xl"
            />
          </div>
          <button onClick={() => setTime(0)} className="mt-3 px-4 py-2 rounded-xl glass text-sm">
            Já memorizei →
          </button>
        </div>
      )}
      {phase === "write" && (
        <div>
          <div className="flex items-center justify-between mb-2 text-sm">
            <span className="font-semibold">Escreva o que lembrar</span>
            <span
              className={`font-display text-lg ${
                time <= 5 ? "text-destructive" : "text-foreground"
              }`}
            >
              {time}s
            </span>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="ex: casa, árvore, carro, balão..."
            className="w-full h-48 p-4 rounded-2xl bg-background/60 border border-border text-sm leading-relaxed"
          />
          <button onClick={() => setTime(0)} className="mt-3 px-4 py-2 rounded-xl glass text-sm">
            Terminei →
          </button>
        </div>
      )}
      {phase === "done" && (
        <DoneNext
          summary={`Objetos lembrados: ${score} · ${score >= 12 ? "Aprovado" : "Reprovado"} (Mínimo: 12)`}
          onNext={finish}
          onRestart={restart}
          status={score >= 12 ? "success" : "danger"}
          nextLabel="Próximo Teste"
        />
      )}
    </div>
  );
}

// ===================== TEST 4: RACIOCÍNIO LÓGICO =====================
type LogOpt = { key: string; render: () => React.ReactNode };
type LogQuestion = {
  question: string;
  prompt?: () => React.ReactNode;
  options: LogOpt[];
  correct: string;
  explain: string;
};

type ShapeKind = "triangle" | "square" | "circle" | "diamond" | "star" | "pentagon";

// Paleta de referência (azul-marinho, verde, amarelo mostarda, vermelho tijolo)
const NAVY = "#1e2a5e";
const GRN = "#3aa455";
const YLW = "#e8a93a";
const RED = "#c8392e";
const BLU = NAVY; // compat

function CShape({
  kind,
  size = 64,
  color = NAVY,
  rotate = 0,
}: {
  kind: ShapeKind;
  size?: number;
  color?: string;
  rotate?: number;
}) {
  const t = `rotate(${rotate} 20 20)`;
  return (
    <svg width={size} height={size} viewBox="0 0 40 40">
      <g transform={t}>
        {kind === "circle" && <circle cx="20" cy="20" r="15" fill={color} />}
        {kind === "square" && <rect x="6" y="6" width="28" height="28" fill={color} />}
        {kind === "triangle" && <polygon points="20,5 35,33 5,33" fill={color} />}
        {kind === "diamond" && <polygon points="20,3 37,20 20,37 3,20" fill={color} />}
        {kind === "star" && (
          <polygon
            points="20,4 24,15 36,15 26,22 30,34 20,27 10,34 14,22 4,15 16,15"
            fill={color}
          />
        )}
        {kind === "pentagon" && <polygon points="20,4 36,16 30,34 10,34 4,16" fill={color} />}
      </g>
    </svg>
  );
}

const tri = (key: string, color = NAVY) => (
  <CShape key={key} kind="triangle" size={64} color={color} />
);
const sq = (key: string, color = NAVY) => (
  <CShape key={key} kind="square" size={64} color={color} />
);
const ci = (key: string, color = NAVY) => (
  <CShape key={key} kind="circle" size={64} color={color} />
);
const di = (key: string, color = NAVY) => (
  <CShape key={key} kind="diamond" size={64} color={color} />
);
const st = (key: string, color = NAVY) => <CShape key={key} kind="star" size={64} color={color} />;

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex gap-1 justify-center items-center flex-wrap">{children}</div>;
}

function Arrow({
  dir,
  size = 56,
  color = NAVY,
  rotate,
}: {
  dir?: "up" | "right" | "down" | "left";
  size?: number;
  color?: string;
  rotate?: number;
}) {
  const rot = rotate !== undefined ? rotate : { up: -90, right: 0, down: 90, left: 180 }[dir || "right"];
  return (
    <svg width={size} height={size} viewBox="0 0 40 40">
      <g transform={`rotate(${rot} 20 20)`}>
        {/* Seta cheia estilo bloco */}
        <polygon points="4,15 22,15 22,8 36,20 22,32 22,25 4,25" fill={color} />
      </g>
    </svg>
  );
}

function Dots({ n }: { n: number }) {
  const arr = Array.from({ length: n });
  const cols = Math.min(n, 4);
  return (
    <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {arr.map((_, i) => (
        <span key={i} className="block w-3 h-3 rounded-full" style={{ background: NAVY }} />
      ))}
    </div>
  );
}

function Grid2x2({ fill, color = NAVY }: { fill: Array<0 | 1 | 2 | 3>; color?: string }) {
  const cell = (i: 0 | 1 | 2 | 3) => {
    const x = i % 2 === 0 ? 4 : 33;
    const y = i < 2 ? 4 : 33;
    return fill.includes(i) ? (
      <rect key={i} x={x} y={y} width="27" height="27" fill={color} />
    ) : null;
  };
  return (
    <svg width="72" height="72" viewBox="0 0 64 64">
      <rect x="1" y="1" width="62" height="62" fill="none" stroke="#bfc4d1" strokeWidth="1.5" />
      <line x1="32" y1="1" x2="32" y2="63" stroke="#bfc4d1" strokeWidth="1.5" />
      <line x1="1" y1="32" x2="63" y2="32" stroke="#bfc4d1" strokeWidth="1.5" />
      {([0, 1, 2, 3] as const).map(cell)}
    </svg>
  );
}

// Célula da matriz 2x2 estilo psicotécnico
type MCell =
  | { type: "shape"; kind: ShapeKind; color?: string; rotate?: number }
  | { type: "arrow"; dir?: "up" | "right" | "down" | "left"; color?: string }
  | { type: "custom"; render: () => React.ReactNode }
  | { type: "q" }
  | { type: "empty" };

function MatrixCell({ c }: { c: MCell }) {
  return (
    <div
      className="aspect-square bg-white flex items-center justify-center p-1 overflow-hidden [&>svg]:h-[82%] [&>svg]:w-[82%]"
      style={{ border: "1.5px solid #9aa0ad" }}
    >
      {c.type === "shape" && (
        <CShape kind={c.kind} color={c.color ?? NAVY} rotate={c.rotate ?? 0} size={78} />
      )}
      {c.type === "arrow" && <Arrow dir={c.dir} color={c.color ?? NAVY} size={68} />}
      {c.type === "custom" && c.render()}
      {c.type === "q" && <span className="text-5xl font-light text-zinc-400">?</span>}
    </div>
  );
}

function Matrix2x2({ cells }: { cells: [MCell, MCell, MCell, MCell] }) {
  return (
    <div className="mx-auto grid w-full max-w-[280px] grid-cols-2 gap-2 sm:max-w-[340px] lg:max-w-[420px]">
      {cells.map((c, i) => (
        <MatrixCell key={i} c={c} />
      ))}
    </div>
  );
}

function Matrix2x3({ cells }: { cells: MCell[] }) {
  return (
    <div className="mx-auto grid w-full max-w-[400px] grid-cols-3 gap-2 sm:max-w-[480px] lg:max-w-[600px]">
      {cells.map((c, i) => (
        <MatrixCell key={i} c={c} />
      ))}
    </div>
  );
}

function Matrix3x3({ cells }: { cells: MCell[] }) {
  return (
    <div className="mx-auto grid w-full max-w-[360px] grid-cols-3 gap-2 sm:max-w-[440px] lg:max-w-[540px]">
      {cells.map((c, i) => (
        <MatrixCell key={i} c={c} />
      ))}
    </div>
  );
}

// Helper: opção como célula única (mesmo estilo)
const optShape =
  (kind: ShapeKind, color = NAVY) =>
  () => (
    <div
      className="aspect-square w-full flex items-center justify-center bg-white [&>svg]:h-[88%] [&>svg]:w-[88%]"
      style={{ border: "1.5px solid #9aa0ad" }}
    >
      <CShape kind={kind} color={color} size={68} />
    </div>
  );

const optArrow =
  (dir: "up" | "right" | "down" | "left", color = NAVY) =>
  () => (
    <div
      className="aspect-square w-full flex items-center justify-center bg-white [&>svg]:h-[86%] [&>svg]:w-[86%]"
      style={{ border: "1.5px solid #9aa0ad" }}
    >
      <Arrow dir={dir} color={color} size={60} />
    </div>
  );

const optCustom =
  (render: () => React.ReactNode) =>
  () => (
    <div
      className="aspect-square w-full flex items-center justify-center bg-white p-1 overflow-hidden"
      style={{ border: "1.5px solid #9aa0ad" }}
    >
      {render()}
    </div>
  );

// Helpers para montar células da matriz
const sC = (kind: ShapeKind, color = NAVY, rotate = 0): MCell => ({
  type: "shape",
  kind,
  color,
  rotate,
});

const aC = (dir: "up" | "right" | "down" | "left", color = NAVY): MCell => ({
  type: "arrow",
  dir,
  color,
});

const Q: MCell = { type: "q" };

// Helpers para rendering complexo na Fase 3 e 4
const renderShapes = (kind: ShapeKind, color: string, count: number) => () => {
  const gridCols = count <= 3 ? count : count === 4 ? 2 : 3;
  return (
    <div
      className="grid gap-1 justify-items-center items-center"
      style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: count }).map((_, idx) => (
        <CShape key={idx} kind={kind} color={color} size={28} />
      ))}
    </div>
  );
};

const renderSemicircle = (dir: "left" | "right" | "up" | "down", color = NAVY) => () => {
  let d = "";
  if (dir === "left") d = "M20,5 A15,15 0 0,0 20,35 Z";
  if (dir === "right") d = "M20,5 A15,15 0 0,1 20,35 Z";
  if (dir === "up") d = "M5,20 A15,15 0 0,1 35,20 Z";
  if (dir === "down") d = "M5,20 A15,15 0 0,0 35,20 Z";
  return (
    <svg width="68" height="68" viewBox="0 0 40 40">
      <path d={d} fill={color} />
    </svg>
  );
};

const renderSquareCorners = (corners: ("TL" | "TR" | "BL" | "BR")[], color = NAVY) => () => {
  return (
    <svg width="68" height="68" viewBox="0 0 40 40">
      {corners.includes("TL") && <rect x="6" y="6" width="14" height="14" fill={color} />}
      {corners.includes("TR") && <rect x="20" y="6" width="14" height="14" fill={color} />}
      {corners.includes("BL") && <rect x="6" y="20" width="14" height="14" fill={color} />}
      {corners.includes("BR") && <rect x="20" y="20" width="14" height="14" fill={color} />}
    </svg>
  );
};

const renderDoubleDots = (pos: "horizontal" | "vertical", color1: string, color2: string) => () => {
  return (
    <svg width="68" height="68" viewBox="0 0 40 40">
      {pos === "horizontal" ? (
        <>
          <circle cx="12" cy="20" r="6" fill={color1} />
          <circle cx="28" cy="20" r="6" fill={color2} />
        </>
      ) : (
        <>
          <circle cx="20" cy="12" r="6" fill={color1} />
          <circle cx="20" cy="28" r="6" fill={color2} />
        </>
      )}
    </svg>
  );
};

const renderDoubleShapes = (
  pos: "horizontal" | "vertical",
  kind1: ShapeKind,
  color1: string,
  kind2: ShapeKind,
  color2: string
) => () => {
  return (
    <div className={`flex gap-2 items-center justify-center ${pos === "vertical" ? "flex-col" : "flex-row"}`}>
      <CShape kind={kind1} color={color1} size={30} />
      <CShape kind={kind2} color={color2} size={30} />
    </div>
  );
};

const renderSemicircleArc = (dir: "left" | "right" | "up" | "down", color = NAVY) => () => {
  let d = "";
  if (dir === "left") d = "M20,5 A15,15 0 0,0 20,35";
  if (dir === "right") d = "M20,5 A15,15 0 0,1 20,35";
  if (dir === "up") d = "M5,20 A15,15 0 0,1 35,20";
  if (dir === "down") d = "M5,20 A15,15 0 0,0 35,20";
  return (
    <svg width="68" height="68" viewBox="0 0 40 40">
      <path d={d} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
};

const renderOverlay = (parts: ("circle" | "square" | "horiz" | "vert" | "diag")[], color = NAVY) => () => {
  return (
    <svg width="68" height="68" viewBox="0 0 40 40">
      {parts.includes("circle") && <circle cx="20" cy="20" r="14" fill="none" stroke={color} strokeWidth="3" />}
      {parts.includes("square") && <rect x="6" y="6" width="28" height="28" fill="none" stroke={color} strokeWidth="3" />}
      {parts.includes("horiz") && <line x1="6" y1="20" x2="34" y2="20" stroke={color} strokeWidth="3" />}
      {parts.includes("vert") && <line x1="20" y1="6" x2="20" y2="34" stroke={color} strokeWidth="3" />}
      {parts.includes("diag") && <line x1="6" y1="6" x2="34" y2="34" stroke={color} strokeWidth="3" />}
    </svg>
  );
};

const renderSubtraction = (shape: "circle" | "square" | "triangle" | "none", hasLine: boolean, color = NAVY) => () => {
  return (
    <svg width="68" height="68" viewBox="0 0 40 40">
      {shape === "circle" && <circle cx="20" cy="20" r="14" fill="none" stroke={color} strokeWidth="3" />}
      {shape === "square" && <rect x="6" y="6" width="28" height="28" fill="none" stroke={color} strokeWidth="3" />}
      {shape === "triangle" && <polygon points="20,6 34,32 6,32" fill="none" stroke={color} strokeWidth="3" />}
      {hasLine && <line x1="20" y1="6" x2="20" y2="32" stroke={color} strokeWidth="3" />}
    </svg>
  );
};

const renderCornerDots = (corner: "TL" | "TR" | "BL" | "BR", color1 = NAVY, color2 = RED) => () => {
  const coords = {
    TL: [{ cx: 10, cy: 10 }, { cx: 20, cy: 10 }],
    TR: [{ cx: 30, cy: 10 }, { cx: 20, cy: 10 }],
    BR: [{ cx: 30, cy: 30 }, { cx: 20, cy: 30 }],
    BL: [{ cx: 10, cy: 30 }, { cx: 20, cy: 30 }],
  }[corner];
  return (
    <svg width="68" height="68" viewBox="0 0 40 40">
      <circle cx={coords[0].cx} cy={coords[0].cy} r="4" fill={color1} />
      <circle cx={coords[1].cx} cy={coords[1].cy} r="4" fill={color2} />
    </svg>
  );
};

const renderThreeDots = (colors: string[]) => () => {
  return (
    <svg width="68" height="68" viewBox="0 0 40 40">
      <circle cx="20" cy="10" r="4" fill={colors[0]} />
      <circle cx="20" cy="20" r="4" fill={colors[1]} />
      <circle cx="20" cy="30" r="4" fill={colors[2]} />
    </svg>
  );
};

const renderNestedShapes = (outer: ShapeKind, inner: ShapeKind, color = NAVY) => () => {
  return (
    <svg width="68" height="68" viewBox="0 0 40 40">
      {/* Outer shape (drawn larger and with outline only) */}
      {outer === "circle" && <circle cx="20" cy="20" r="15" fill="none" stroke={color} strokeWidth="2.5" />}
      {outer === "square" && <rect x="5" y="5" width="30" height="30" fill="none" stroke={color} strokeWidth="2.5" />}
      {outer === "triangle" && <polygon points="20,5 35,32 5,32" fill="none" stroke={color} strokeWidth="2.5" />}
      
      {/* Inner shape (drawn smaller and filled) */}
      {inner === "circle" && <circle cx="20" cy="20" r="6" fill={color} />}
      {inner === "square" && <rect x="14" y="14" width="12" height="12" fill={color} />}
      {inner === "triangle" && <polygon points="20,13 27,25 13,25" fill={color} />}
    </svg>
  );
};

// FASE 1 (Q1-5): Matrizes 2x2 Simples
const LOG_QUESTIONS: LogQuestion[] = [
  {
    question: "Observe a matriz e descubra a figura que completa o conjunto:",
    prompt: () => <Matrix2x2 cells={[sC("diamond"), sC("diamond"), sC("diamond"), Q]} />,
    options: [
      { key: "A", render: optShape("circle") },
      { key: "B", render: optShape("diamond") },
      { key: "C", render: optShape("square") },
      { key: "D", render: optShape("diamond", GRN) },
    ],
    correct: "B",
    explain: "Todas as células contêm o mesmo losango azul; a quarta segue o padrão.",
  },
  {
    question: "Qual figura completa a matriz?",
    prompt: () => (
      <Matrix2x2 cells={[sC("circle", RED), sC("circle", NAVY), sC("circle", RED), Q]} />
    ),
    options: [
      { key: "A", render: optShape("circle", RED) },
      { key: "B", render: optShape("circle", NAVY) },
      { key: "C", render: optShape("circle", GRN) },
      { key: "D", render: optShape("circle", YLW) },
    ],
    correct: "B",
    explain: "1ª coluna = vermelho, 2ª coluna = azul. Falta o círculo azul na segunda coluna.",
  },
  {
    question: "Qual figura completa a matriz?",
    prompt: () => <Matrix2x2 cells={[sC("triangle"), sC("square"), sC("triangle"), Q]} />,
    options: [
      { key: "A", render: optShape("triangle") },
      { key: "B", render: optShape("circle") },
      { key: "C", render: optShape("square") },
      { key: "D", render: optShape("diamond") },
    ],
    correct: "C",
    explain: "Cada linha contém triângulo seguido de quadrado. Falta o quadrado na segunda linha.",
  },
  {
    question: "Qual figura completa a matriz?",
    prompt: () => <Matrix2x2 cells={[sC("circle"), sC("triangle"), Q, sC("triangle")]} />,
    options: [
      { key: "A", render: optShape("square") },
      { key: "B", render: optShape("circle") },
      { key: "C", render: optShape("triangle") },
      { key: "D", render: optShape("diamond") },
    ],
    correct: "B",
    explain: "A 1ª coluna tem círculos, a 2ª tem triângulos. Falta o círculo embaixo.",
  },
  {
    question: "Qual seta completa a matriz de inversão?",
    prompt: () => <Matrix2x2 cells={[aC("left"), aC("right"), aC("left"), Q]} />,
    options: [
      { key: "A", render: optArrow("left") },
      { key: "B", render: optArrow("right") },
      { key: "C", render: optArrow("up") },
      { key: "D", render: optArrow("down") },
    ],
    correct: "B",
    explain: "A seta inverte a direção horizontalmente na linha (esquerda para direita). Falta a seta para a direita.",
  },
  // FASE 2 (Q6-10): Matrizes 2x3 — Permutação de 3 atributos
  {
    question: "Na linha 2, qual cor completa a sequência? (Cada cor aparece uma vez por linha)",
    prompt: () => (
      <Matrix2x3 cells={[sC("circle", NAVY), sC("circle", GRN), sC("circle", YLW), sC("circle", GRN), sC("circle", YLW), Q]} />
    ),
    options: [
      { key: "A", render: optShape("circle", NAVY) },
      { key: "B", render: optShape("circle", GRN) },
      { key: "C", render: optShape("circle", YLW) },
      { key: "D", render: optShape("circle", RED) },
    ],
    correct: "A",
    explain: "Cada linha contém azul, verde e amarelo em permutação. Na linha 2 falta azul.",
  },
  {
    question: "Qual forma completa a sequência na linha 2? (Cada forma aparece uma vez por linha)",
    prompt: () => (
      <Matrix2x3 cells={[sC("triangle"), sC("square"), sC("circle"), sC("circle"), sC("triangle"), Q]} />
    ),
    options: [
      { key: "A", render: optShape("circle") },
      { key: "B", render: optShape("triangle") },
      { key: "C", render: optShape("square") },
      { key: "D", render: optShape("diamond") },
    ],
    correct: "C",
    explain: "Cada linha tem triângulo, quadrado e círculo. Na linha 2 falta o quadrado.",
  },
  {
    question: "Qual seta completa a sequência na linha 2?",
    prompt: () => (
      <Matrix2x3 cells={[aC("up"), aC("right"), aC("down"), aC("down"), aC("up"), Q]} />
    ),
    options: [
      { key: "A", render: optArrow("up") },
      { key: "B", render: optArrow("right") },
      { key: "C", render: optArrow("down") },
      { key: "D", render: optArrow("left") },
    ],
    correct: "B",
    explain: "Cada linha tem cima, direita e baixo. Na linha 2 falta a direita.",
  },
  {
    question: "Qual combinação de cor e forma completa a matriz?",
    prompt: () => (
      <Matrix2x3 cells={[
        sC("triangle", NAVY), sC("square", GRN), sC("circle", YLW),
        sC("square", YLW), sC("circle", NAVY), Q
      ]} />
    ),
    options: [
      { key: "A", render: optShape("triangle", NAVY) },
      { key: "B", render: optShape("triangle", GRN) },
      { key: "C", render: optShape("square", NAVY) },
      { key: "D", render: optShape("circle", GRN) },
    ],
    correct: "B",
    explain: "Cada linha contém triângulo, quadrado e círculo associados a azul, verde e amarelo de forma permutada. Falta o triângulo verde.",
  },
  {
    question: "A linha 2 é o espelho da linha 1. Qual figura completa a sequência?",
    prompt: () => (
      <Matrix2x3 cells={[sC("diamond", RED), sC("diamond", NAVY), sC("diamond", GRN), sC("diamond", GRN), sC("diamond", NAVY), Q]} />
    ),
    options: [
      { key: "A", render: optShape("diamond", RED) },
      { key: "B", render: optShape("diamond", NAVY) },
      { key: "C", render: optShape("diamond", GRN) },
      { key: "D", render: optShape("diamond", YLW) },
    ],
    correct: "A",
    explain: "A linha 2 espelha a linha 1: verde, azul, vermelho. Falta o diamante vermelho.",
  },
  // FASE 3 (Q11-20): Proporção, Contagem e Rotação Angular
  {
    question: "As setas giram 90 graus no sentido horário. Qual completa?",
    prompt: () => <Matrix2x2 cells={[aC("up"), aC("right"), aC("down"), Q]} />,
    options: [
      { key: "A", render: optArrow("up") },
      { key: "B", render: optArrow("right") },
      { key: "C", render: optArrow("down") },
      { key: "D", render: optArrow("left") },
    ],
    correct: "D",
    explain: "Cima -> direita -> baixo -> esquerda (giro de 90 graus no sentido horário).",
  },
  {
    question: "Analise a proporção numérica de objetos. Qual grupo completa?",
    prompt: () => (
      <Matrix2x2 cells={[
        { type: "custom", render: renderShapes("triangle", NAVY, 3) },
        { type: "custom", render: renderShapes("square", GRN, 6) },
        { type: "custom", render: renderShapes("triangle", NAVY, 2) },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: optCustom(renderShapes("square", GRN, 4)) },
      { key: "B", render: optCustom(renderShapes("square", GRN, 3)) },
      { key: "C", render: optCustom(renderShapes("triangle", GRN, 4)) },
      { key: "D", render: optCustom(renderShapes("square", GRN, 2)) },
    ],
    correct: "A",
    explain: "A proporção é de 1 triângulo para 2 quadrados. Como temos 2 triângulos embaixo, precisamos de 4 quadrados verdes.",
  },
  {
    question: "A figura gira 45 graus a cada passo. Qual completa?",
    prompt: () => (
      <Matrix2x2 cells={[sC("diamond", NAVY, 0), sC("diamond", NAVY, 45), sC("diamond", NAVY, 90), Q]} />
    ),
    options: [
      { key: "A", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><CShape kind="diamond" color={NAVY} size={68} rotate={135} /></div> },
      { key: "B", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><CShape kind="diamond" color={NAVY} size={68} rotate={180} /></div> },
      { key: "C", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><CShape kind="diamond" color={NAVY} size={68} rotate={225} /></div> },
      { key: "D", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><CShape kind="diamond" color={NAVY} size={68} rotate={270} /></div> },
    ],
    correct: "A",
    explain: "0° -> 45° -> 90° -> 135°. Cada etapa gira 45 graus no sentido horário.",
  },
  {
    question: "Analise a proporção de multiplicação de objetos. Qual grupo completa?",
    prompt: () => (
      <Matrix2x2 cells={[
        { type: "custom", render: renderShapes("star", YLW, 1) },
        { type: "custom", render: renderShapes("star", YLW, 3) },
        { type: "custom", render: renderShapes("circle", RED, 2) },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: optCustom(renderShapes("circle", RED, 6)) },
      { key: "B", render: optCustom(renderShapes("circle", RED, 4)) },
      { key: "C", render: optCustom(renderShapes("star", YLW, 6)) },
      { key: "D", render: optCustom(renderShapes("circle", RED, 8)) },
    ],
    correct: "A",
    explain: "A segunda célula tem o triplo de objetos da primeira. A quarta deve ter o triplo da terceira (2 círculos * 3 = 6 círculos vermelhos).",
  },
  {
    question: "A seta rotaciona em eixos de 90 graus. Qual completa?",
    prompt: () => (
      <Matrix2x2 cells={[
        { type: "custom", render: () => <Arrow rotate={45} color={NAVY} size={68} /> },
        { type: "custom", render: () => <Arrow rotate={135} color={NAVY} size={68} /> },
        { type: "custom", render: () => <Arrow rotate={225} color={NAVY} size={68} /> },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><Arrow rotate={315} color={NAVY} size={60} /></div> },
      { key: "B", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><Arrow rotate={45} color={NAVY} size={60} /></div> },
      { key: "C", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><Arrow rotate={270} color={NAVY} size={60} /></div> },
      { key: "D", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><Arrow rotate={180} color={NAVY} size={60} /></div> },
    ],
    correct: "A",
    explain: "As setas estão girando 90 graus no sentido horário: 45° -> 135° -> 225° -> 315°.",
  },
  {
    question: "Observe a contagem de elementos por linha. Qual completa?",
    prompt: () => (
      <Matrix2x3 cells={[
        { type: "custom", render: renderShapes("circle", NAVY, 1) },
        { type: "custom", render: renderShapes("circle", NAVY, 2) },
        { type: "custom", render: renderShapes("circle", NAVY, 3) },
        { type: "custom", render: renderShapes("triangle", NAVY, 2) },
        { type: "custom", render: renderShapes("triangle", NAVY, 3) },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: optCustom(renderShapes("triangle", NAVY, 4)) },
      { key: "B", render: optCustom(renderShapes("triangle", NAVY, 3)) },
      { key: "C", render: optCustom(renderShapes("triangle", NAVY, 5)) },
      { key: "D", render: optCustom(renderShapes("circle", NAVY, 4)) },
    ],
    correct: "A",
    explain: "A quantidade de elementos aumenta em 1 a cada coluna. A linha 2 começa com 2 triângulos, passa para 3 e deve terminar com 4.",
  },
  {
    question: "A forma gira e muda de cor de acordo com o ângulo. Qual completa?",
    prompt: () => (
      <Matrix2x2 cells={[sC("triangle", NAVY, 0), sC("triangle", GRN, 90), sC("triangle", YLW, 180), Q]} />
    ),
    options: [
      { key: "A", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><CShape kind="triangle" color={RED} size={68} rotate={270} /></div> },
      { key: "B", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><CShape kind="triangle" color={NAVY} size={68} rotate={270} /></div> },
      { key: "C", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><CShape kind="triangle" color={GRN} size={68} rotate={270} /></div> },
      { key: "D", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><CShape kind="triangle" color={YLW} size={68} rotate={270} /></div> },
    ],
    correct: "A",
    explain: "A cor muda (azul -> verde -> amarelo -> vermelho) à medida que o triângulo gira 90 graus no sentido horário. Falta o triângulo vermelho rotacionado em 270°.",
  },
  {
    question: "A quantidade de objetos é reduzida de forma proporcional. Qual completa?",
    prompt: () => (
      <Matrix2x2 cells={[
        { type: "custom", render: renderShapes("square", NAVY, 4) },
        { type: "custom", render: renderShapes("square", NAVY, 2) },
        { type: "custom", render: renderShapes("circle", RED, 8) },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: optCustom(renderShapes("circle", RED, 4)) },
      { key: "B", render: optCustom(renderShapes("circle", RED, 2)) },
      { key: "C", render: optCustom(renderShapes("circle", RED, 6)) },
      { key: "D", render: optCustom(renderShapes("square", NAVY, 4)) },
    ],
    correct: "A",
    explain: "A quantidade de elementos cai pela metade na segunda coluna. 8 círculos vermelhos divididos por 2 resulta em 4 círculos vermelhos.",
  },
  {
    question: "As setas realizam uma inversão no eixo diagonal (180 graus). Qual completa?",
    prompt: () => (
      <Matrix2x2 cells={[
        { type: "custom", render: () => <Arrow rotate={45} color={NAVY} size={68} /> },
        { type: "custom", render: () => <Arrow rotate={225} color={NAVY} size={68} /> },
        { type: "custom", render: () => <Arrow rotate={315} color={NAVY} size={68} /> },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><Arrow rotate={135} color={NAVY} size={60} /></div> },
      { key: "B", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><Arrow rotate={315} color={NAVY} size={60} /></div> },
      { key: "C", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><Arrow rotate={45} color={NAVY} size={60} /></div> },
      { key: "D", render: () => <div className="aspect-square w-full flex items-center justify-center bg-white" style={{ border: "1.5px solid #9aa0ad" }}><Arrow rotate={225} color={NAVY} size={60} /></div> },
    ],
    correct: "A",
    explain: "A diagonal superior-direita (45°) inverte para a inferior-esquerda (225°). A diagonal superior-esquerda (315°) deve inverter para a inferior-direita (135°).",
  },
  {
    question: "Observe o aumento de itens por coluna e a troca de forma. Qual completa?",
    prompt: () => (
      <Matrix2x3 cells={[
        { type: "custom", render: renderShapes("square", NAVY, 1) },
        { type: "custom", render: renderShapes("circle", NAVY, 2) },
        { type: "custom", render: renderShapes("triangle", NAVY, 3) },
        { type: "custom", render: renderShapes("square", NAVY, 2) },
        { type: "custom", render: renderShapes("circle", NAVY, 3) },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: optCustom(renderShapes("triangle", NAVY, 4)) },
      { key: "B", render: optCustom(renderShapes("triangle", NAVY, 3)) },
      { key: "C", render: optCustom(renderShapes("circle", NAVY, 4)) },
      { key: "D", render: optCustom(renderShapes("square", NAVY, 3)) },
    ],
    correct: "A",
    explain: "A segunda linha tem N+1 elementos correspondentes da primeira. A última coluna tem triângulos, portanto precisamos de 4 triângulos (3 + 1).",
  },
  // FASE 4 (Q21-30): Geometria Complementar e Pares
  {
    question: "Duas formas se unem para formar um círculo completo. Qual completa o par?",
    prompt: () => (
      <Matrix2x2 cells={[
        { type: "custom", render: renderSemicircle("left", NAVY) },
        { type: "custom", render: renderSemicircle("right", NAVY) },
        { type: "custom", render: renderSemicircle("up", NAVY) },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: optCustom(renderSemicircle("down", NAVY)) },
      { key: "B", render: optCustom(renderSemicircle("up", NAVY)) },
      { key: "C", render: optCustom(renderSemicircle("left", NAVY)) },
      { key: "D", render: optCustom(() => <CShape kind="circle" color={NAVY} size={50} />) },
    ],
    correct: "A",
    explain: "As metades esquerda e direita formam o círculo na primeira linha. Embaixo, a metade superior se completa com a metade inferior.",
  },
  {
    question: "As peças se encaixam para formar um quadrado completo. Qual completa o par?",
    prompt: () => (
      <Matrix2x2 cells={[
        { type: "custom", render: renderSquareCorners(["TL", "BR"], NAVY) },
        { type: "custom", render: renderSquareCorners(["TR", "BL"], NAVY) },
        { type: "custom", render: renderSquareCorners(["TL", "TR"], NAVY) },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: optCustom(renderSquareCorners(["BL", "BR"], NAVY)) },
      { key: "B", render: optCustom(renderSquareCorners(["TL", "TR"], NAVY)) },
      { key: "C", render: optCustom(renderSquareCorners(["TL", "BR"], NAVY)) },
      { key: "D", render: optCustom(() => <CShape kind="square" color={NAVY} size={50} />) },
    ],
    correct: "A",
    explain: "As diagonais opostas formam o quadrado em cima. Embaixo, a metade superior precisa da metade inferior (cantos inferior-esquerdo e inferior-direito) para completar o quadrado.",
  },
  {
    question: "Dois elementos trocam de posição e cor no espaço. Qual completa o par?",
    prompt: () => (
      <Matrix2x2 cells={[
        { type: "custom", render: renderDoubleDots("horizontal", NAVY, RED) },
        { type: "custom", render: renderDoubleDots("horizontal", RED, NAVY) },
        { type: "custom", render: renderDoubleDots("vertical", GRN, YLW) },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: optCustom(renderDoubleDots("vertical", YLW, GRN)) },
      { key: "B", render: optCustom(renderDoubleDots("vertical", GRN, YLW)) },
      { key: "C", render: optCustom(renderDoubleDots("horizontal", YLW, GRN)) },
      { key: "D", render: optCustom(renderDoubleDots("horizontal", NAVY, RED)) },
    ],
    correct: "A",
    explain: "O par inverte a posição e as cores na segunda célula. Verde em cima / amarelo embaixo torna-se amarelo em cima / verde embaixo.",
  },
  {
    question: "As formas duplas rotacionam no sentido anti-horário. Qual completa?",
    prompt: () => (
      <Matrix2x2 cells={[
        { type: "custom", render: renderDoubleShapes("horizontal", "triangle", NAVY, "circle", GRN) },
        { type: "custom", render: renderDoubleShapes("vertical", "triangle", NAVY, "circle", GRN) },
        { type: "custom", render: renderDoubleShapes("horizontal", "star", YLW, "diamond", RED) },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: optCustom(renderDoubleShapes("vertical", "star", YLW, "diamond", RED)) },
      { key: "B", render: optCustom(renderDoubleShapes("vertical", "diamond", RED, "star", YLW)) },
      { key: "C", render: optCustom(renderDoubleShapes("horizontal", "star", YLW, "diamond", RED)) },
      { key: "D", render: optCustom(renderDoubleShapes("horizontal", "diamond", RED, "star", YLW)) },
    ],
    correct: "A",
    explain: "A orientação muda de horizontal para vertical mantendo a ordem relativa de rotação anti-horária de 90° (elemento da esquerda vai para cima).",
  },
  {
    question: "Os arcos circulares são complementares. Qual completa o semicírculo?",
    prompt: () => (
      <Matrix2x2 cells={[
        { type: "custom", render: renderSemicircleArc("up", NAVY) },
        { type: "custom", render: renderSemicircleArc("down", NAVY) },
        { type: "custom", render: renderSemicircleArc("left", NAVY) },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: optCustom(renderSemicircleArc("right", NAVY)) },
      { key: "B", render: optCustom(renderSemicircleArc("left", NAVY)) },
      { key: "C", render: optCustom(renderSemicircleArc("up", NAVY)) },
      { key: "D", render: optCustom(renderSemicircleArc("down", NAVY)) },
    ],
    correct: "A",
    explain: "O arco superior é complementado pelo arco inferior na primeira linha. Embaixo, o arco esquerdo se complementa com o direito.",
  },
  {
    question: "Observe a sobreposição lógica de linhas (Célula 3 = Célula 1 + Célula 2). Qual completa?",
    prompt: () => (
      <Matrix3x3 cells={[
        { type: "custom", render: renderOverlay(["horiz"]) },
        { type: "custom", render: renderOverlay(["vert"]) },
        { type: "custom", render: renderOverlay(["horiz", "vert"]) },
        { type: "custom", render: renderOverlay(["circle"]) },
        { type: "custom", render: renderOverlay(["horiz", "vert"]) },
        { type: "custom", render: renderOverlay(["circle", "horiz", "vert"]) },
        { type: "custom", render: renderOverlay(["square"]) },
        { type: "custom", render: renderOverlay(["diag"]) },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: optCustom(renderOverlay(["square", "diag"])) },
      { key: "B", render: optCustom(renderOverlay(["square", "horiz", "vert"])) },
      { key: "C", render: optCustom(renderOverlay(["diag"])) },
      { key: "D", render: optCustom(renderOverlay(["square"])) },
    ],
    correct: "A",
    explain: "A terceira célula de cada linha é a soma/sobreposição das duas primeiras. A última célula deve ser o quadrado com a linha diagonal dentro.",
  },
  {
    question: "Observe a subtração lógica de formas (Célula 3 = Célula 1 - Célula 2). Qual completa?",
    prompt: () => (
      <Matrix3x3 cells={[
        { type: "custom", render: renderSubtraction("circle", true) },
        { type: "custom", render: renderSubtraction("circle", false) },
        { type: "custom", render: renderSubtraction("none", true) },
        { type: "custom", render: renderSubtraction("square", true) },
        { type: "custom", render: renderSubtraction("none", true) },
        { type: "custom", render: renderSubtraction("square", false) },
        { type: "custom", render: renderSubtraction("triangle", true) },
        { type: "custom", render: renderSubtraction("none", true) },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: optCustom(renderSubtraction("triangle", false)) },
      { key: "B", render: optCustom(renderSubtraction("triangle", true)) },
      { key: "C", render: optCustom(renderSubtraction("none", true)) },
      { key: "D", render: optCustom(renderSubtraction("square", false)) },
    ],
    correct: "A",
    explain: "A terceira célula subtrai os traços comuns ou específicos da segunda célula em relação à primeira. Triângulo com linha menos linha resulta no triângulo vazio.",
  },
  {
    question: "Dois elementos se movem no sentido horário pelas pontas do grid. Qual completa?",
    prompt: () => (
      <Matrix3x3 cells={[
        { type: "custom", render: renderCornerDots("TL") },
        { type: "custom", render: renderCornerDots("TR") },
        { type: "custom", render: renderCornerDots("BR") },
        { type: "custom", render: renderCornerDots("TR") },
        { type: "custom", render: renderCornerDots("BR") },
        { type: "custom", render: renderCornerDots("BL") },
        { type: "custom", render: renderCornerDots("BR") },
        { type: "custom", render: renderCornerDots("BL") },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: optCustom(renderCornerDots("TL")) },
      { key: "B", render: optCustom(renderCornerDots("TR")) },
      { key: "C", render: optCustom(renderCornerDots("BR")) },
      { key: "D", render: optCustom(renderCornerDots("BL")) },
    ],
    correct: "A",
    explain: "As bolinhas movem-se um canto por vez no sentido horário (TL -> TR -> BR). Na última linha, BR -> BL -> TL (superior esquerdo).",
  },
  {
    question: "Três elementos realizam uma permutação circular vertical. Qual completa?",
    prompt: () => (
      <Matrix3x3 cells={[
        { type: "custom", render: renderThreeDots([NAVY, GRN, RED]) },
        { type: "custom", render: renderThreeDots([GRN, RED, NAVY]) },
        { type: "custom", render: renderThreeDots([RED, NAVY, GRN]) },
        { type: "custom", render: renderThreeDots([GRN, RED, NAVY]) },
        { type: "custom", render: renderThreeDots([RED, NAVY, GRN]) },
        { type: "custom", render: renderThreeDots([NAVY, GRN, RED]) },
        { type: "custom", render: renderThreeDots([RED, NAVY, GRN]) },
        { type: "custom", render: renderThreeDots([NAVY, GRN, RED]) },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: optCustom(renderThreeDots([GRN, RED, NAVY])) },
      { key: "B", render: optCustom(renderThreeDots([RED, NAVY, GRN])) },
      { key: "C", render: optCustom(renderThreeDots([NAVY, GRN, RED])) },
      { key: "D", render: optCustom(renderThreeDots([NAVY, RED, GRN])) },
    ],
    correct: "A",
    explain: "Em cada linha, as bolinhas sobem uma posição ciclicamente. Na última linha: vermelho-azul-verde torna-se azul-verde-vermelho e depois verde-vermelho-azul.",
  },
  {
    question: "Analise a matriz de pares e formas internas complementares. Qual completa?",
    prompt: () => (
      <Matrix3x3 cells={[
        { type: "custom", render: renderNestedShapes("triangle", "circle") },
        { type: "custom", render: renderNestedShapes("triangle", "square") },
        { type: "custom", render: renderNestedShapes("triangle", "triangle") },
        { type: "custom", render: renderNestedShapes("circle", "square") },
        { type: "custom", render: renderNestedShapes("circle", "triangle") },
        { type: "custom", render: renderNestedShapes("circle", "circle") },
        { type: "custom", render: renderNestedShapes("square", "triangle") },
        { type: "custom", render: renderNestedShapes("square", "circle") },
        Q
      ]} />
    ),
    options: [
      { key: "A", render: optCustom(renderNestedShapes("square", "square")) },
      { key: "B", render: optCustom(renderNestedShapes("square", "circle")) },
      { key: "C", render: optCustom(renderNestedShapes("square", "triangle")) },
      { key: "D", render: optCustom(renderNestedShapes("circle", "square")) },
    ],
    correct: "A",
    explain: "A forma externa é constante por linha (triângulos, círculos, quadrados). A forma interna segue a permutação (círculo, quadrado, triângulo). Falta o quadrado com quadrado interno.",
  },
];

export function Logico({
  speech,
  onDone,
  timeLimit = 120,
}: {
  speech: ReturnType<typeof useSpeech>;
  onDone: (r: { correct: number; total: number }) => void;
  timeLimit?: number;
}) {
  const [phase, setPhase] = useState<"intro" | "running" | "done">("intro");
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [validated, setValidated] = useState(false);
  const [correct, setCorrect] = useState(0);
  const [time, setTime] = useState(timeLimit);

  useEffect(() => {
    if (phase === "intro")
      speech.speak(
        "Teste de raciocínio lógico. Você tem 5 minutos. Olhe as figuras geométricas e escolha a alternativa correta o mais rápido que puder.",
      );
  }, [phase, speech]);

  useEffect(() => {
    if (phase !== "running") return;
    if (time <= 0) {
      setPhase("done");
      speech.speak("Tempo encerrado.");
      return;
    }
    const id = setTimeout(() => setTime((t) => t - 1), 1000);
    return () => clearTimeout(id);
  }, [phase, time, speech]);

  const q = LOG_QUESTIONS[i];

  // Embaralha as figuras mas re-etiqueta A-B-C-D pela posição na tela
  // e recalcula o gabarito — letra sempre em ordem, correção segue a figura.
  const { opts: shuffledOptions, correctKey } = useMemo(() => {
    const arr = [...q.options];
    for (let j = arr.length - 1; j > 0; j--) {
      const k = Math.floor(Math.random() * (j + 1));
      [arr[j], arr[k]] = [arr[k], arr[j]];
    }
    const LETTERS = ["A", "B", "C", "D"];
    const correctIdx = arr.findIndex((o) => o.key === q.correct);
    const opts = arr.map((o, idx) => ({ key: LETTERS[idx], render: o.render }));
    return { opts, correctKey: LETTERS[correctIdx] };
  }, [i]);

  function next() {
    setPicked(null);
    setValidated(false);
    if (i + 1 >= LOG_QUESTIONS.length) {
      setPhase("done");
    } else {
      setI(i + 1);
    }
  }

  return (
    <div className="glass rounded-3xl p-5 md:p-6 shadow-card">
      <TestHeader
        title="3/3 · Raciocínio Lógico"
        subtitle="Figuras geométricas — encontre o padrão"
      />
      {phase === "intro" && (
        <Intro
          bullets={[
            `${LOG_QUESTIONS.length} questões de figuras, padrões e sequências.`,
            "Cada pergunta tem 4 alternativas (A, B, C, D).",
            "Modo treino: ao errar, mostramos a explicação do padrão.",
            "Analise lados, posição, cor e rotação com calma.",
          ]}
          onStart={() => {
            speech.stop();
            setI(0);
            setCorrect(0);
            setPicked(null);
            setValidated(false);
            setTime(timeLimit);
            setPhase("running");
          }}
          speech={speech}
          replayText="Escolha a alternativa correta para cada pergunta de figuras geométricas."
        />
      )}
      {phase === "running" && (
        <div>
          <div className="flex justify-between items-center text-sm font-semibold mb-3 bg-secondary/30 border border-border/20 px-4 py-2.5 rounded-2xl flex-wrap gap-2">
            <div>
              Questão <span className="text-primary-glow font-bold">{i + 1}</span>/{LOG_QUESTIONS.length}
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="text-success-glow">
                Acertos: <span className="font-bold">{correct}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <Timer className={`h-4 w-4 ${time <= 10 ? "text-destructive animate-pulse" : "text-primary"}`} />
                <span className={`font-display font-bold ${time <= 10 ? "text-destructive" : "text-foreground"}`}>
                  {time}s
                </span>
              </span>
            </div>
          </div>
          <p className="text-base md:text-lg font-medium mb-4">{q.question}</p>
          {q.prompt && <div className="mb-5">{q.prompt()}</div>}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {shuffledOptions.map((opt) => {
              const isPicked = picked === opt.key;
              const isCorrectOpt = opt.key === correctKey;
              let cls = "border-border hover:border-indigo-400";
              if (!validated && isPicked) {
                cls = "border-indigo-500 bg-indigo-500/10 shadow-[0_0_12px_rgba(99,102,241,0.35)]";
              } else if (validated) {
                if (isCorrectOpt) cls = "border-green-500 bg-green-500/10 shadow-[0_0_12px_rgba(34,197,94,0.30)]";
                else if (isPicked) cls = "border-red-500 bg-red-500/10 shadow-[0_0_12px_rgba(239,68,68,0.30)]";
                else cls = "border-border";
              }
              return (
                <button
                  key={opt.key}
                  disabled={validated}
                  onClick={() => {
                    if (validated) return;
                    setPicked(opt.key);
                    if (opt.key === correctKey) setCorrect((c) => c + 1);
                    setValidated(true);
                  }}
                  className={`rounded-2xl border-2 p-4 flex flex-col items-center gap-2 transition-all bg-white ${cls} disabled:cursor-default`}
                >
                  <span className="self-start text-xs font-bold text-zinc-700">{opt.key}</span>
                  {opt.render()}
                </button>
              );
            })}
          </div>
          <AnimatePresence>
            {validated && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`mt-4 p-4 rounded-2xl border ${
                  picked === correctKey
                    ? "border-green-500/40 bg-green-500/5"
                    : "border-red-500/40 bg-red-500/5"
                }`}
              >
                <p
                  className={`text-sm font-semibold ${
                    picked === correctKey ? "text-green-600" : "text-red-600"
                  }`}
                >
                  {picked === correctKey
                    ? "✓ Resposta correta!"
                    : `✗ Resposta incorreta. A alternativa correta era a ${correctKey}.`}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{q.explain}</p>
                <button
                  onClick={next}
                  className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-xl gradient-primary text-primary-foreground text-sm font-semibold"
                >
                  {i + 1 >= LOG_QUESTIONS.length ? "Ver resultado" : "Próxima"}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
      {phase === "done" && (
        <DoneNext
          summary={`${correct}/${LOG_QUESTIONS.length} acertos lógicos · ${correct >= 21 ? "Aprovado" : "Reprovado"} (Mínimo: 21)`}
          onNext={() => onDone({ correct, total: LOG_QUESTIONS.length })}
          status={correct >= 21 ? "success" : "danger"}
        />
      )}
    </div>
  );
}

// ===================== Shared components =====================
function TestHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-4">
      <p className="text-xs uppercase tracking-widest text-primary-glow font-semibold">{title}</p>
      <h2 className="text-xl font-display font-bold">{subtitle}</h2>
    </div>
  );
}

function Intro({
  bullets,
  onStart,
  speech,
  replayText,
}: {
  bullets: string[];
  onStart: () => void;
  speech: ReturnType<typeof useSpeech>;
  replayText: string;
}) {
  return (
    <div>
      <ul className="space-y-2 mb-4">
        {bullets.map((b, i) => (
          <li
            key={i}
            className="text-sm flex items-start gap-2 p-3 rounded-xl bg-secondary/40 border border-border"
          >
            <span className="text-primary font-bold">•</span>
            <span>{b}</span>
          </li>
        ))}
      </ul>
      <div className="flex gap-2 flex-wrap">
        <button
          onClick={onStart}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl gradient-primary text-primary-foreground font-semibold shadow-glow"
        >
          <Play className="h-4 w-4" /> Iniciar
        </button>
        <button
          onClick={() => speech.speak(replayText)}
          className="inline-flex items-center gap-2 px-4 py-3 rounded-xl glass text-sm"
        >
          <Volume2 className="h-4 w-4" /> Ouvir novamente
        </button>
      </div>
    </div>
  );
}

function DoneNext({
  summary,
  onNext,
  onRestart,
  status,
  nextLabel = "Continuar",
}: {
  summary: string;
  onNext: () => void;
  onRestart?: () => void;
  status?: "success" | "danger";
  nextLabel?: string;
}) {
  const isDanger = status === "danger";
  return (
    <div className="text-center py-6">
      {isDanger ? (
        <X className="h-10 w-10 text-destructive mx-auto" />
      ) : (
        <Check className="h-10 w-10 text-success mx-auto" />
      )}
      <p className="mt-2 font-semibold">{summary}</p>
      {onRestart ? (
        <div className="mt-4 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={onRestart}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-secondary text-secondary-foreground font-semibold cursor-pointer hover:bg-secondary/80 transition-colors"
          >
            <RotateCcw className="h-4 w-4" /> Refazer Teste
          </button>
          <button
            onClick={onNext}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl gradient-primary text-primary-foreground font-semibold shadow-glow cursor-pointer"
          >
            {nextLabel} <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <button
          onClick={onNext}
          className="mt-4 inline-flex items-center gap-2 px-5 py-3 rounded-xl gradient-primary text-primary-foreground font-semibold shadow-glow cursor-pointer"
        >
          {nextLabel} <ArrowRight className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

function Result({ scores, onRestart }: { scores: ScoreMap; onRestart: () => void }) {
  return (
    <div className="glass rounded-3xl p-6 md:p-8 shadow-glow">
      <div className="text-center">
        <div className="w-20 h-20 mx-auto rounded-full gradient-primary flex items-center justify-center mb-4 shadow-glow">
          <Trophy className="h-10 w-10 text-primary-foreground" />
        </div>
        <h2 className="text-2xl font-display font-bold">Avaliação Psicotécnica Concluída</h2>
        <p className="text-muted-foreground mt-1">Veja seu desempenho em cada teste.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-6">
        <ResultCard
          title="Atenção"
          lines={[`Acertos: ${scores.atencao?.correct ?? 0}/${scores.atencao?.total ?? 0}`]}
        />
        <ResultCard
          title="Memória rápida"
          lines={[`Objetos lembrados: ${scores.memoria?.items ?? 0}`]}
          status={(scores.memoria?.items ?? 0) >= 12 ? "success" : "danger"}
          requiredText="Mínimo exigido: 12 objetos"
        />
        <ResultCard
          title="Raciocínio lógico"
          lines={[`Acertos: ${scores.logico?.correct ?? 0}/${scores.logico?.total ?? 0}`]}
          status={scores.logico ? ((scores.logico.correct ?? 0) >= 21 ? "success" : "danger") : undefined}
          requiredText="Mínimo exigido: 21 acertos (70%)"
        />
      </div>

      <div className="flex gap-2 mt-6">
        <button
          onClick={onRestart}
          className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl gradient-primary text-primary-foreground font-semibold shadow-glow"
        >
          <RotateCcw className="h-4 w-4" /> Refazer avaliação
        </button>
        <Link
          to="/"
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl glass font-semibold"
        >
          Início
        </Link>
      </div>
    </div>
  );
}

function ResultCard({
  title,
  lines,
  status,
  requiredText,
}: {
  title: string;
  lines: string[];
  status?: "success" | "danger";
  requiredText?: string;
}) {
  return (
    <div className="rounded-2xl border border-border bg-secondary/30 p-5 flex items-center justify-between gap-4">
      <div className="space-y-1">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">{title}</p>
        <div className="space-y-0.5">
          {lines.map((l, i) => (
            <p key={i} className="text-sm font-semibold">
              {l}
            </p>
          ))}
        </div>
        {requiredText && (
          <p className="text-xs text-muted-foreground mt-1">{requiredText}</p>
        )}
      </div>
      {status && (
        <span
          className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold ${
            status === "success"
              ? "bg-success/20 border border-success/40 text-success"
              : "bg-destructive/20 border border-destructive/40 text-destructive"
          }`}
        >
          {status === "success" ? (
            <>
              <Check className="h-3 w-3" /> Aprovado
            </>
          ) : (
            <>
              <X className="h-3.5 w-3.5" /> Reprovado
            </>
          )}
        </span>
      )}
    </div>
  );
}
