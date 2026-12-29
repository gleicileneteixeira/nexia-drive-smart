import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type TouchEvent as ReactTouchEvent } from "react";
import { useAuth } from "@/hooks/use-auth";
import { SUPER_ADMIN_EMAIL } from "@/lib/library";
import { useVerComoUsuaria } from "@/lib/ver-como";
import { AnimatePresence, motion } from "framer-motion";
import {
  getRandomizedQuestions,
  getRealExamQuestions,
  getEspelhoSimuladoQuestions,
  getStateSimuladoQuestions,
  ESTADOS_UF,
  ESTADO_NOME,
  type EstadoUF,
  getAdaptiveReplacement,
  adaptiveTopicOf,
  getQuestionBank,
  chaveSorteio,
  identidadePlaca,
  ehPlacaComImagem,
  ehQuatroPlacas,
  eixoDeCategoria,
  OFFICIAL_EXAM_PASS_SCORE,
  CATEGORY_LABELS,
  MATERIAIS_ESTUDO,
  MATERIAL_ESTUDO_LABELS,
  materialDaQuestao,
  contarMateriais,
  isMaterialEstudoId,
  type MaterialEstudoId,
  type Question,
  type Category,
} from "@/data/questions";
import { registerAnswer, scheduleReviewSync, reviewStats, getReviewState } from "@/lib/review";
import { carregarHistorico, calcularDescansos, registrarProvaHistorico, carregarHistoricoServidor, DESCANSO } from "@/lib/historico-simulado";
import { useServerFn } from "@tanstack/react-start";
import { getIndiceVideos, registrarRespostasDiarias, getVideosQuestoes, setVideoQuestao } from "@/lib/indice-videos.functions";
import { registrarPontosRanking } from "@/lib/ranking.functions";
import { uploadVideoQuestao } from "@/lib/upload-video-questao";
import { embedVideoQuestao, normalizarVideoQuestao, type JanelaErradas } from "@/lib/indice-videos";
import {
  Check,
  X,
  MessageCircle,
  ArrowRight,
  AlertTriangle,
  BookOpen,
  Scale,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  Brain,
  Sparkles,
  ListChecks,
  Clock,
  Flag,
  Play,
  Upload,
  Loader2,
  Video,
  Power,
  Zap,
} from "lucide-react";
import { Placa } from "@/components/Placa";
import { PlacasHub, type ModoPlacas } from "@/routes/placas";
import { ImagemPlacaSemNome, ehPlacaSemNome } from "@/components/ImagemPlacaSemNome";
import { OptionImage } from "@/components/OptionImage";
import { PlacaAlternativaImagem } from "@/components/PlacaAlternativaImagem";
import { VideoExplainerButton } from "@/components/VideoExplainerButton";
import { triggerRatingPrompt } from "@/components/RatingPrompt";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { registrarSimuladoConcluido, registrarSimuladoIniciado } from "@/lib/simulados-concluidos";
import { analogiaDoDiaADia, explicacaoPopular, paragrafosPopulares, palavraDificilDaQuestao } from "@/lib/explicacao-popular";
import { registrarNotaSimulado, prontidaoDoAluno } from "@/lib/prontidao";
import { ScoreProntidaoCard } from "@/components/ScoreProntidao";
import { PreTesteConvitePopup } from "@/components/PreTesteConvitePopup";
import { GateAcesso } from "@/components/GateAcesso";
import { useAcessoOferta } from "@/lib/entitlements";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/simulado")({
  component: () => (<GateAcesso recurso="teorico" titulo="Simulado do Teórico"><SimuladoPage /></GateAcesso>),
  validateSearch: (search: Record<string, unknown>) => ({
    categoria: typeof search.categoria === "string" ? (search.categoria as string) : undefined,
    assunto: typeof search.assunto === "string" ? (search.assunto as string) : undefined,
    modo: typeof search.modo === "string" ? (search.modo as string) : undefined,
    // Hub de Placas dentro do Simulador: ?placas=catalogo|quatro|uma|misto|simulado|adaptativo
    placas: typeof search.placas === "string" ? (search.placas as string) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Simulado Inteligente — CNH Fora da Caixinha" },
      {
        name: "description",
        content:
          "Simulado dinâmico com questões que rotacionam e priorizam o que mais cai no DETRAN.",
      },
    ],
  }),
});

const TOTAL = 30;
const STORAGE_KEY = "nexia:simulado:v3";
const SEEN_KEY = "nexia:simulado:seen:v1"; // legado (global do aparelho)
// Histórico POR USUÁRIA: questões vistas e placas que já caíram. Placa não
// repete para a mesma aluna até caírem todas as outras do tipo (rotação no
// sorteio); outra conta no mesmo aparelho tem o histórico dela.
const seenKey = (userId?: string) =>
  userId ? `nexia:simulado:seen:v2:${userId}` : SEEN_KEY;
const placasVistasKey = (userId?: string) =>
  `nexia:simulado:placas-vistas:v1:${userId ?? "anon"}`;
const SESSION_SEEN_KEY = "nexia:simulado:session:v1";
// Par certa/casca (regra dela): nunca no mesmo simulado NEM no seguinte.
// Guarda os groups de par casca do último simulado/rodada da pessoa; o
// próximo sorteio barra as duas versões desses fatos.
const ultimoParCascaKey = (userId?: string) =>
  `nexia:simulado:ultimo-par-casca:v1:${userId ?? "anon"}`;
function loadUltimoParCasca(userId?: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(ultimoParCascaKey(userId));
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch { return []; }
}
function saveUltimoParCasca(qs: Question[], userId?: string) {
  if (typeof window === "undefined") return;
  const groups = [...new Set(qs.filter((q) => q.casca && q.group).map((q) => q.group as string))];
  try { window.localStorage.setItem(ultimoParCascaKey(userId), JSON.stringify(groups)); } catch {}
}
// Ids barrados no próximo simulado: as duas versões dos pares casca que
// caíram no simulado anterior (mesmo group, id diferente).
function idsParCascaAnterior(userId?: string): string[] {
  const groups = new Set(loadUltimoParCasca(userId));
  if (!groups.size) return [];
  return getQuestionBank().filter((q) => q.group && groups.has(q.group)).map((q) => q.id);
}
const LETTERS = ['A', 'B', 'C', 'D'];

// Balão/cartinha da resposta comentada NUNCA derruba a página (erro dela
// 2026-12-21: clicou e caiu em "Esta página não carregou"). Questão salva
// de versão antiga ou vinda de override pode trazer campo faltando ou em
// formato torto (explicação que não é texto, correctIndex fora das
// alternativas, vídeo inválido): tudo passa por estes guardas e, se ainda
// assim algo quebrar, a caixinha mostra a causa em vez da tela de erro.
function textoSeguro(valor: unknown): string {
  return typeof valor === "string" ? valor.trim() : "";
}
function popularSeguro(valor: unknown): string {
  const texto = textoSeguro(valor);
  if (!texto) return "";
  try { return explicacaoPopular(texto); } catch { return texto; }
}
// Caixinha do gabarito (pedido dela, 2026-12-22): sem rótulo
// "Só você · Gabarito escondido" — ela sabe que só ela vê, porque arrasta
// a tela para o lado na live; se um dia mostrar para as pessoas, esse
// texto não pode aparecer. Fica só "4/30", a resposta e a explicação
// em linguagem de professora: simples como para uma criança de 5 anos,
// sem parecer infantil. Termo técnico continua (a prova cobra ele), com
// o sinônimo do dia a dia do lado, entre parênteses.
function explicacaoProfessora(valor: unknown): string {
  let texto = popularSeguro(valor);
  if (!texto) return "";
  for (let i = 0; i < 3; i++) texto = texto
    // A resposta já aparece em verde logo acima: não repetir "Correta letra D:".
    .replace(/^(?:✅\s*)?(?:a\s+)?(?:resposta\s+)?correta\s+(?:é\s+)?(?:a\s+)?(?:letra|alternativa)\s*[A-D](?:\s*\([^)]*\))?\s*(?:[:\-–—]|,\s*(?=pois\b))\s*/i, "")
    .replace(/^(?:✅\s*)?gabarito\s*(?:[:\-–—]\s*)?(?:é\s+)?(?:a\s+)?(?:letra\s*)?[A-D]\s*(?:[:\-–—]\s*)?/i, "")
    .replace(/^(?:✅\s*)?(?:a\s+)?(?:(?:letra|alternativa)\s*)?[A-D]\s+(?:está\s+correta|é\s+a\s+resposta)\s*(?:[:\-–—]|,\s*(?=pois\b))\s*/i, "")
    // Juridiquês que não ajuda a entender: "O parágrafo único do art. 35
    // define deslocamento lateral como..." vira "Na lei (art. 35),
    // deslocamento lateral é...".
    .replace(/^(?:o|a)\s+(?:parágrafo\s+único\s+do\s+)?(?:art\.?|artigo)\s*([\dº°]+)\s+define\s+(.+?)\s+como\s+/i, "Na lei (art. $1), $2 é ")
    .replace(/\bparágrafo\s+único\s+do\s+(art\.?|artigo)\s*/gi, "$1 ")
    // Sinônimo direto entre parênteses, sem o "quer dizer:" toda vez.
    .replace(/\(quer dizer:\s*/g, "(")
    .replace(/\s+/g, " ")
    .trim();
  // Termo técnico sem sinônimo na explicação ganha o do dia a dia do lado.
  const sinonimos: Array<[RegExp, string]> = [
    [/\bdeslocamento lateral\b(?!\s*\()/i, "deslocamento lateral (mover o veículo para o lado)"],
  ];
  for (const [padrao, comSinonimo] of sinonimos) {
    texto = texto.replace(padrao, comSinonimo);
  }
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
function opcoesSeguras(q: Question): string[] {
  return Array.isArray(q?.options) ? q.options.map((o) => textoSeguro(o)) : [];
}
function indiceCorretoSeguro(q: Question): number {
  const opcoes = opcoesSeguras(q);
  const i = typeof q?.correctIndex === "number" ? q.correctIndex : -1;
  return i >= 0 && i < opcoes.length ? i : -1;
}
function explicacaoDaQuestao(q: Question): string {
  return textoSeguro(q?.detailedExplanation) || textoSeguro(q?.explanation) || textoSeguro(q?.tip);
}

class BalaoSeguro extends Component<
  { children: ReactNode; rotulo: string },
  { erro: string | null }
> {
  state = { erro: null as string | null };
  static getDerivedStateFromError(erro: unknown) {
    return { erro: erro instanceof Error && erro.message ? erro.message : "erro inesperado ao abrir a explicação" };
  }
  render() {
    if (this.state.erro) {
      return (
        <div className="rounded-2xl border-2 border-amber-400/70 bg-amber-500/10 p-3.5 text-left" role="alert">
          <p className="text-sm font-black text-foreground">Não consegui abrir a {this.props.rotulo} agora.</p>
          <p className="mt-1 text-xs font-semibold text-muted-foreground">
            Causa: {this.state.erro}. A questão continua aqui — feche a caixinha e siga pela setinha.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

// Modos do simulado: geral (Prova Oficial / Espelho, fiel ao DETRAN),
// inteligente/adaptativo (treino: errar um tema puxa mais dele), por
// categoria, só validadas (Prova Real) ou por estado (estado-MG, ...).
type EstadoSimulado = `estado-${string}`;
type MaterialSimulado = `material-${MaterialEstudoId}`;
type ErradasSimulado = `erradas-${JanelaErradas}`;
type SimMode = "completo" | "adaptativo" | "revisao-turbo" | Category | MaterialSimulado | "prova-real" | EstadoSimulado | ErradasSimulado;

function loadSeen(userId?: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(seenKey(userId));
    if (raw) return JSON.parse(raw) as string[];
    // Migração: o histórico antigo era global do aparelho; a primeira conta
    // que entra herda (é quem vinha fazendo os simulados nele).
    if (userId) {
      const legado = window.localStorage.getItem(SEEN_KEY);
      if (legado) {
        window.localStorage.setItem(seenKey(userId), legado);
        return JSON.parse(legado) as string[];
      }
    }
    return [];
  } catch {
    return [];
  }
}
function saveSeen(ids: string[], userId?: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(seenKey(userId), JSON.stringify(ids));
  } catch {}
}
/** Placas que já caíram para esta usuária (identidades, antiga -> recente). */
function loadPlacasVistas(userId?: string, seenIds: string[] = []): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(placasVistasKey(userId));
    if (raw) return JSON.parse(raw) as string[];
    // Semeia do histórico de questões já vistas: placa que já caiu (ex.:
    // duplo sentido) entra como vista e não volta de cara no próximo.
    const byId = new Map(getQuestionBank().map((q) => [q.id, q]));
    const vistas: string[] = [];
    for (const id of seenIds) {
      const q = byId.get(id);
      const identidade = q && ehPlacaComImagem(q) ? identidadePlaca(q) : null;
      if (!identidade) continue;
      const i = vistas.indexOf(identidade);
      if (i >= 0) vistas.splice(i, 1);
      vistas.push(identidade);
    }
    window.localStorage.setItem(placasVistasKey(userId), JSON.stringify(vistas));
    return vistas;
  } catch {
    return [];
  }
}
function savePlacasVistas(userId: string | undefined, anteriores: string[], fresh: Question[]) {
  if (typeof window === "undefined") return;
  try {
    const vistas = [...anteriores];
    for (const q of fresh) {
      const identidade = ehPlacaComImagem(q) ? identidadePlaca(q) : null;
      if (!identidade) continue;
      const i = vistas.indexOf(identidade);
      if (i >= 0) vistas.splice(i, 1);
      vistas.push(identidade);
    }
    window.localStorage.setItem(placasVistasKey(userId), JSON.stringify(vistas));
  } catch {}
}
function loadSessionSeen(category?: string, userId?: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(SESSION_SEEN_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, string[]>;
    return parsed[`${userId ?? "anon"}:${category ?? "all"}`] ?? [];
  } catch {
    return [];
  }
}
function saveSessionSeen(ids: string[], category?: string, userId?: string) {
  if (typeof window === "undefined") return;
  try {
    const key = `${userId ?? "anon"}:${category ?? "all"}`;
    const raw = window.sessionStorage.getItem(SESSION_SEEN_KEY);
    const existing: Record<string, string[]> = raw ? JSON.parse(raw) : {};
    existing[key] = Array.from(new Set([...(existing[key] ?? []), ...ids]));
    window.sessionStorage.setItem(SESSION_SEEN_KEY, JSON.stringify(existing));
  } catch {}
}
// Questão que aponta para imagem/placa sem trazer imagem não faz sentido
// para a aluna (relato dela, 2026-12-22): sai do sorteio até ganhar imagem
// ou enunciado autossuficiente. Não apaga do banco.
export function questaoSemVisualNecessario(q: Question): boolean {
  const aponta = /na imagem|imagem acima|imagem abaixo|placa abaixo|placa acima|sinaliza[cç][aã]o refere|essa sinaliza[cç][aã]o refere/i.test(q.statement);
  return aponta && !q.image_url && !(q as { placa?: unknown }).placa;
}

// Questão com imagem/placa: enunciado direto, sem referência à imagem
// ("Observe a placa abaixo", "na imagem", "ao lado") — decisão dela
// 2026-12-22. A imagem já está na tela; sobra só a pergunta. Vale também
// para questão custom/override, sem mexer no banco.
export function enunciadoDireto(statement: string): string {
  let t = statement.trim();
  // Frase inteira de apontar para a imagem sai ("Observe a placa abaixo (R-10).")
  t = t.replace(/(?:^|(?<=[.!?])\s*)(?:Observe|Veja|Olhe)\s+(?:a|o)\s+(?:placa|imagem|figura|sinaliza[cç][aã]o)(?:\s+(?:abaixo|acima|ao lado|a seguir))?(?:\s*(?:\([^)]*\)|,\s*[A-Z]-\d+[a-z]?))?\s*[.!?]\s*/gi, "");
  // Referência solta no meio da frase: fica só a placa/imagem
  t = t.replace(/\b(placa|imagem|figura|sinaliza[cç][aã]o)\s+(?:abaixo|acima|ao lado|a seguir)\b/gi, "$1");
  t = t.replace(/^Na imagem,\s*/i, "");
  t = t.replace(/\s+na imagem\b/gi, "");
  t = t.replace(/\s{2,}/g, " ").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : statement;
}

// Zere Suas Erradas (ex-Revisão Turbo; regra dela, 2026-12-22): banco de erradas DA PESSOA.
// Errou em qualquer simulado -> a questão entra/volta para a lista.
// Acertou (na Turbo ou em qualquer simulado) -> sai da lista, lista limpa.
// No estado da repetição espaçada, reps conta acertos seguidos e zera no
// erro: pendente = já errou (err > 0) e a última resposta foi erro
// (reps === 0). Antes a Turbo olhava só err > 0, que é acumulado e nunca
// zera — a lista nunca limpava, mesmo acertando depois.
export function erradasPendentesTurbo(): Question[] {
  return getQuestionBank()
    .filter((q) => !questaoSemVisualNecessario(q))
    .map((q) => ({ q, st: getReviewState(q.id) }))
    .filter((x) => x.st && x.st.err > 0 && x.st.reps === 0)
    .sort((a, b) => (b.st!.lastWrong || b.st!.last) - (a.st!.lastWrong || a.st!.last))
    .map((x) => x.q);
}

function buildFresh(
  mode?: Category | MaterialSimulado | "prova-real" | "adaptativo" | EstadoSimulado,
  userId?: string,
): Question[] {
  const seen = loadSeen(userId);
  const sessionSeen = loadSessionSeen(mode, userId);
  const placasVistas = loadPlacasVistas(userId, seen);
  // Fill/retry enxerga também as placas do lote já sorteado: a mesma placa
  // não volta por outra questão dentro da mesma prova.
  const vistasCom = (qs: Question[]): string[] => [
    ...placasVistas,
    ...qs.map((q) => identidadePlaca(q)).filter((i): i is string => !!i),
  ];
  const parAnterior = idsParCascaAnterior(userId);
  // Repetição profissional: histórico com data/número manda nos descansos
  // (acertou 10 simulados+7d; errou 5+3d; fato 3; casca 3/48h; enunciado
  // igual = exata). Trava dura: nem vaga garantida nem reuso traz.
  const descansos = calcularDescansos(carregarHistorico(userId), getQuestionBank());
  const hard = [...new Set([...descansos.excluirIds, ...parAnterior])];
  const allExcluded = [...seen, ...sessionSeen, ...hard];
  // Groups das perguntas já escolhidas: o fill/retry não pode trazer o
  // mesmo fato com outro enunciado (mesmo group) para a mesma prova.
  const groupsOf = (qs: Question[]): string[] => [
    ...new Set(qs.map((q) => q.group).filter((g): g is string => !!g)),
  ];
  // Placas com imagem já sorteadas: o fill/retry desconta do teto de 3 da
  // prova inteira — sem isso o complemento podia trazer mais 3 placas.
  const placasImgOf = (qs: Question[]): number => qs.filter((q) => ehPlacaComImagem(q)).length;

  let fresh: Question[];
  if (!mode || mode === "adaptativo") {
    // Simulado oficial (espelho) e Inteligente partem do MESMO sorteio
    // BNQ: 30 sorteadas do banco, sem cota fixa por eixo (a distribuição
    // varia a cada sorteio), mix típico de ~15 fáceis / 11 médias /
    // 4 difíceis, 5 a 8 do lote oficial (detran_*) e 20 acertos para passar.
    // A diferença está DURANTE a prova: só o Inteligente adapta (ver next()).
    fresh = getEspelhoSimuladoQuestions({ exclude: allExcluded, excludeHard: hard, excludeGroups: descansos.excluirGroups, excludeStatements: descansos.excluirChaves, placasVistas });
  } else if (mode === "prova-real") {
    // Pool validado (bônus "caiu na prova"): só validadas, sem repetir.
    // Como o pool é limitado, ao esgotar permite repetir SÓ reais da sessão
    // — nunca mistura com as demais (senão quebra a promessa do modo).
    const realPool = getRealExamQuestions();
    fresh = getRandomizedQuestions(TOTAL, {
      questionsList: realPool,
      exclude: allExcluded,
      excludeHard: hard,
      excludeGroups: descansos.excluirGroups,
      excludeStatements: descansos.excluirChaves,
      placasVistas,
    });
    if (fresh.length < TOTAL) {
      // Fill do modo prova-real: o segundo sorteio não pode devolver um
      // enunciado que o primeiro lote já trouxe (mesmo com outro id),
      // nem o mesmo fato com outro enunciado (mesmo group).
      const freshKeys = new Set(fresh.map((q) => chaveSorteio(q)));
      const retry = getRandomizedQuestions(TOTAL, {
        questionsList: realPool,
        exclude: [...sessionSeen, ...hard],
        excludeHard: hard,
        excludeStatements: [...freshKeys, ...descansos.excluirChaves],
        excludeGroups: [...groupsOf(fresh), ...descansos.excluirGroups],
        placasVistas: vistasCom(fresh),
        placasComImagemJaSorteadas: placasImgOf(fresh),
      });
      const ids = new Set(fresh.map((q) => q.id));
      for (const q of retry) {
        if (fresh.length >= TOTAL) break;
        if (!ids.has(q.id) && !freshKeys.has(chaveSorteio(q))) {
          fresh.push(q);
          ids.add(q.id);
          freshKeys.add(chaveSorteio(q));
        }
      }
      fresh = fresh.slice(0, TOTAL);
    }
  } else if (mode.startsWith("estado-")) {
    // Simulado por estado: SÓ as 30 questões do simulado estadual daquele
    // estado (o site usa as mesmas 30 para todos os estados). Como o pool
    // tem exatamente 30, ao esgotar as não vistas reusa só do mesmo estado
    // — nunca mistura com o banco geral (senão quebra a promessa do modo).
    const uf = mode.slice("estado-".length);
    fresh = getStateSimuladoQuestions(uf, { exclude: allExcluded, placasVistas });
    if (fresh.length < TOTAL) {
      const picked = new Set(fresh.map((q) => q.id));
      const reuse = getStateSimuladoQuestions(uf, {
        exclude: [...sessionSeen, ...hard],
        excludeHard: hard,
        excludeStatements: [...fresh.map((q) => chaveSorteio(q)), ...descansos.excluirChaves],
        excludeGroups: [...groupsOf(fresh), ...descansos.excluirGroups],
        placasVistas: vistasCom(fresh),
      });
      for (const q of reuse) {
        if (fresh.length >= TOTAL) break;
        if (!picked.has(q.id)) {
          fresh.push(q);
          picked.add(q.id);
        }
      }
      fresh = fresh.slice(0, TOTAL);
    }
  } else if (mode.startsWith("material-")) {
    // Treino por material (um dos 9 dela): pool só daquele assunto,
    // sem duplicar questão — é o mesmo banco único do Geral.
    const material = mode.slice("material-".length) as MaterialEstudoId;
    const pool = getQuestionBank().filter((q) => materialDaQuestao(q) === material);
    fresh = getRandomizedQuestions(TOTAL, {
      questionsList: pool,
      exclude: allExcluded,
      excludeHard: hard,
      excludeGroups: descansos.excluirGroups,
      excludeStatements: descansos.excluirChaves,
      placasVistas,
    });
    if (fresh.length < TOTAL) {
      const picked = new Set(fresh.map((q) => q.id));
      const reuse = getRandomizedQuestions(TOTAL - fresh.length, {
        questionsList: pool,
        exclude: [...picked, ...hard],
        excludeHard: hard,
        excludeStatements: [...fresh.map((q) => chaveSorteio(q)), ...descansos.excluirChaves],
        excludeGroups: [...groupsOf(fresh), ...descansos.excluirGroups],
        placasVistas: vistasCom(fresh),
      });
      fresh = [...fresh, ...reuse].slice(0, TOTAL);
    }
  } else {
    // Simulado por categoria: NUNCA mistura outras categorias.
    // Se as não vistas acabarem, reusa só da mesma categoria.
    fresh = getRandomizedQuestions(TOTAL, {
      exclude: allExcluded,
      excludeHard: hard,
      excludeGroups: descansos.excluirGroups,
      excludeStatements: descansos.excluirChaves,
      categories: [mode],
      placasVistas,
    });
    if (fresh.length < TOTAL) {
      const picked = new Set(fresh.map((q) => q.id));
      // Fill do modo por categoria: o reuso não devolve um enunciado que
      // o primeiro lote já trouxe (mesmo com outro id), nem o mesmo fato
      // com outro enunciado (mesmo group).
      const reuse = getRandomizedQuestions(TOTAL - fresh.length, {
        exclude: [...picked, ...hard],
        excludeHard: hard,
        categories: [mode],
        excludeStatements: [...fresh.map((q) => chaveSorteio(q)), ...descansos.excluirChaves],
        excludeGroups: [...groupsOf(fresh), ...descansos.excluirGroups],
        placasVistas: vistasCom(fresh),
      });
      fresh = [...fresh, ...reuse].slice(0, TOTAL);
    }
  }

  // Completa 30 só no simulado geral / inteligente / prova-real — nunca no modo de uma categoria.
  if (!mode || mode === "prova-real" || mode === "adaptativo") {
    if (fresh.length < TOTAL) {
      const needed = TOTAL - fresh.length;
      const freshIds = new Set(fresh.map((q) => q.id));
      const remainingPool = getQuestionBank().filter((q) => !freshIds.has(q.id) && !allExcluded.includes(q.id));
      // Fill geral: o sorteio de complemento não devolve um enunciado que
      // o primeiro lote já trouxe (mesmo com outro id), nem o mesmo fato
      // com outro enunciado (mesmo group).
      const fillQuestions = getRandomizedQuestions(needed, {
        questionsList: remainingPool,
        excludeStatements: [...fresh.map((q) => chaveSorteio(q)), ...descansos.excluirChaves],
        excludeGroups: [...groupsOf(fresh), ...descansos.excluirGroups],
        placasVistas: vistasCom(fresh),
        placasComImagemJaSorteadas: placasImgOf(fresh),
      });
      fresh = [...fresh, ...fillQuestions].slice(0, TOTAL);
    }
    if (fresh.length < TOTAL) {
      // Reservatório de inéditas esgotou: reusar a MAIS ANTIGA primeiro,
      // no máximo 3 repetidas por prova — nunca vista recente sorteada.
      // Emergência (nem assim fecha 30): segue pela mais antiga, fora de
      // descanso, para a prova não ficar curta.
      const porId = new Map(getQuestionBank().map((q) => [q.id, q]));
      const seenSet = new Set(seen);
      let repetidas = fresh.filter((q) => seenSet.has(q.id)).length;
      const groupsUsados = new Set([...groupsOf(fresh), ...descansos.excluirGroups]);
      const chavesUsadas = new Set([...fresh.map((q) => chaveSorteio(q)), ...descansos.excluirChaves]);
      const idsUsados = new Set(fresh.map((q) => q.id));
      const candidatas = descansos.reusaveisMaisAntigas
        .map((id) => porId.get(id))
        .filter((q): q is Question => !!q && !idsUsados.has(q.id) && !hard.includes(q.id)
          && !(q.group && groupsUsados.has(q.group)) && !chavesUsadas.has(chaveSorteio(q)));
      for (const q of candidatas) {
        if (fresh.length >= TOTAL || repetidas >= DESCANSO.maxRepetidasPorProva) break;
        fresh.push(q); repetidas++;
        if (q.group) groupsUsados.add(q.group);
        chavesUsadas.add(chaveSorteio(q));
      }
      if (fresh.length < TOTAL) {
        for (const q of candidatas) {
          if (fresh.length >= TOTAL) break;
          if (fresh.some((f) => f.id === q.id)) continue;
          if (q.group && groupsUsados.has(q.group)) continue;
          fresh.push(q);
          if (q.group) groupsUsados.add(q.group);
        }
      }
      fresh = fresh.slice(0, TOTAL);
    }
  }

  // Salva IDs na memória global e na sessão
  const newSeen = Array.from(new Set([...seen, ...fresh.map((q) => q.id)]));
  saveSeen(newSeen, userId);
  saveUltimoParCasca(fresh, userId);
  saveSessionSeen(fresh.map((q) => q.id), mode, userId);
  savePlacasVistas(userId, placasVistas, fresh);
  return fresh.filter((q) => !questaoSemVisualNecessario(q));
}

interface PersistedState {
  questions: Question[];
  index: number;
  selected: number | null;
  answers: (number | null)[]; // index escolhido por questão
  marked?: number[]; // questões marcadas para revisão (visual novo)
  startedAt: number;
  mode?: SimMode;
}

function loadPersisted(): PersistedState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedState;
    if (!parsed?.questions?.length) return null;
    // Se o simulado salvo tiver 7 questões (resquício do teste grátis antigo), limpa e inicia novo de 30
    if (parsed.questions.length === 7) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function savePersisted(state: PersistedState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

function clearPersisted() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

// ---------- Guarde assim, para não esquecer: fallback automático quando a questão não traz um pronto ----------
const CATEGORY_HOOKS: Record<Category, string> = {
  legislacao: "Pensa no CTB como o livro de regras do jogo: toda regra nasce de um artigo. Guarda assim: regra do jogo não se discute, se cumpre.",
  placas: "Formato e cor já contam metade do recado, igual a placa na porta de uma loja: triângulo amarelo avisa, círculo vermelho proíbe, retângulo azul informa.",
  "direcao-defensiva": "É igual a atravessar a rua segurando a mão de uma criança: olha, imagina o que pode dar errado e confere de novo. A resposta certa quase sempre é a mais cuidadosa.",
  "primeiros-socorros": "Guarda a palavrinha PAS: Proteger, Avisar, Socorrer, nessa ordem, igual a panela pegando fogo: primeiro se protege e chama ajuda, só depois mexe.",
  infracoes: "Conta nos dedos: 3 pontos a leve, 4 a média, 5 a grave e 7 a gravíssima. O multiplicador, que multiplica o valor da multa, só aparece nas gravíssimas especiais, como álcool, racha e celular.",
  "meio-ambiente": "Poluir é igual a jogar lixo no quintal do vizinho: fumaça preta, buzina sem necessidade e lixo na via voltam para você em forma de multa.",
  mecanica: "Antes de girar a chave, lembra do ABC: Água do radiador, Bateria e Combustível. Pneu e óleo você confere uma vez por semana, igual a conferir a geladeira antes da feira.",
  prioridade: "Cruzamento sem sinal é igual a porta estreita: primeiro quem já está na rotatória, depois o trem no trilho, e depois quem vem pela sua direita.",
  cidadania: "Boa vizinhança no trânsito: vaga reservada é igual a cadeira guardada para quem precisa. Quem autoriza é a credencial, o cartãozinho no painel, não a pressa.",
};

function getMemoryHook(q: Question): string {
  return textoSeguro(q?.memoryHook) || textoSeguro(q?.tip) || CATEGORY_HOOKS[q?.category] || CATEGORY_HOOKS.legislacao;
}

function fmtTime(s: number): string {
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

// Medidor do autoajuste de densidade em componente próprio: o hook NÃO
// pode ficar no SimuladoPage depois dos retornos condicionais
// (carregando/sem usuária/escolher modo) — o número de hooks mudava
// entre renders e o React derrubava a página inteira para
// "Esta página não carregou" (erro dela em 2026-12-22, PR #55).
// Aqui dentro o useLayoutEffect é sempre chamado, na mesma ordem.
function MedidorDensidadeQuestao(props: {
  ativo: boolean;
  medirKey: string;
  chaveAjuste: string;
  ajusteAtual: number;
  densidade: number;
  permitirCrescer: boolean;
  maxCrescer?: number;
  sobraMinima?: number;
  conteudoRef: { current: HTMLDivElement | null };
  opcoesRef: { current: HTMLDivElement | null };
  cortaramRef: { current: Set<string> };
  onAjuste: (ajuste: { chave: string; valor: number }) => void;
}) {
  const { ativo, medirKey, chaveAjuste, ajusteAtual, densidade, permitirCrescer, maxCrescer = 3, sobraMinima = 48, conteudoRef, opcoesRef, cortaramRef, onAjuste } = props;
  // Degraus que já tentaram voltar a crescer depois da tela assentar
  // (uma tentativa por questão/degrau, para nunca ficar indo e voltando).
  const tentouVoltarRef = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    if (!ativo) return;
    let vivo = true;
    // TAMANHO SEM PULAR (relato dela, 2026-12-22): algumas questões
    // nasciam pequenas e só depois de responder ficavam do tamanho
    // desejado. A primeira medição pode pegar a tela ainda assentando
    // (fonte/imagem carregando, palco se ajeitando) e encolher demais;
    // antes, responder trocava a chave do ajuste, zerava o encolhimento
    // e remedía — daí o pulo. Agora a chave é a MESMA antes e depois de
    // responder (sem pulo) e a medição se repete com a tela assentada,
    // para a questão já nascer no tamanho desejado.
    const medir = (assentado: boolean) => {
      if (!vivo) return;
      const conteudo = conteudoRef.current;
      const opcoes = opcoesRef.current;
      if (!conteudo || !opcoes) return;
      const botoes = Array.from(opcoes.querySelectorAll<HTMLButtonElement>("button"));
      if (botoes.length === 0) return;
      const limite = conteudo.getBoundingClientRect().bottom;
      const zonaEnunciado = conteudo.querySelector<HTMLElement>('[data-zona="enunciado"]');
      const cortou = conteudo.scrollHeight > conteudo.clientHeight + 2
        || (zonaEnunciado !== null && zonaEnunciado.scrollHeight > zonaEnunciado.clientHeight + 2)
        || conteudo.scrollWidth > conteudo.clientWidth + 2
        || botoes.some((b) => b.scrollHeight > b.clientHeight + 2 || b.scrollWidth > b.clientWidth + 2 || b.getBoundingClientRect().bottom > limite + 2);
      if (cortou && densidade < 11) {
        cortaramRef.current.add(`${chaveAjuste}:${densidade}`);
        onAjuste({ chave: chaveAjuste, valor: ajusteAtual + 1 });
        return;
      }
      const sobraNosBotoes = botoes.reduce((soma, b) => {
        const estilo = window.getComputedStyle(b);
        const padding = parseFloat(estilo.paddingTop) + parseFloat(estilo.paddingBottom);
        const conteudoBotao = Math.max(0, ...Array.from(b.children).map((c) => c.getBoundingClientRect().height));
        return soma + Math.max(0, b.clientHeight - conteudoBotao - padding);
      }, 0);
      const candidata = densidade - 1;
      const chaveCandidata = `${chaveAjuste}:${candidata}`;
      // Com a tela assentada, um degrau que "cortou" só na primeira
      // medição pode tentar crescer uma vez; se cortar de verdade,
      // volta a encolher e não tenta de novo (sem vai-e-vem).
      const podeTentarVoltar = assentado && !tentouVoltarRef.current.has(chaveCandidata);
      if (permitirCrescer && !cortou && densidade > 0 && ajusteAtual > -maxCrescer && sobraNosBotoes >= sobraMinima
        && (!cortaramRef.current.has(chaveCandidata) || podeTentarVoltar)) {
        if (cortaramRef.current.has(chaveCandidata)) tentouVoltarRef.current.add(chaveCandidata);
        onAjuste({ chave: chaveAjuste, valor: ajusteAtual - 1 });
      }
    };
    medir(false);
    const raf = window.requestAnimationFrame(() => medir(true));
    const timer = window.setTimeout(() => medir(true), 450);
    document.fonts?.ready.then(() => medir(true)).catch(() => { /* sem fonte: segue */ });
    return () => {
      vivo = false;
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [ativo, medirKey, chaveAjuste, ajusteAtual, densidade, permitirCrescer, maxCrescer, sobraMinima, conteudoRef, opcoesRef, cortaramRef, onAjuste]);
  return null;
}

function SimuladoPage() {
  const { user, profile, loading: authLoading } = useAuth();
  const buscarErradasFn = useServerFn(getIndiceVideos);
  const buscarVideosFn = useServerFn(getVideosQuestoes);
  const registrarDiariasFn = useServerFn(registrarRespostasDiarias);
  const registrarPontosFn = useServerFn(registrarPontosRanking);
  const isSuperReal = user?.email === SUPER_ADMIN_EMAIL;
  const verComoUsuaria = useVerComoUsuaria(isSuperReal);
  const isSuperAdmin = isSuperReal && !verComoUsuaria;
  const acesso = useAcessoOferta(user?.id, profile?.access_reason, isSuperAdmin);
  const navigate = useNavigate();
  const [hydrated, setHydrated] = useState(false);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  // Explicação recolhida por padrão (um toque expande) — economiza espaço na tela
  const [explanationStage, setExplanationStage] = useState<"hidden" | "prompt" | "open">("hidden");
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [showResult, setShowResult] = useState(false);
  const [resumed, setResumed] = useState(false);
  const [marked, setMarked] = useState<number[]>([]);
  const [showGrade, setShowGrade] = useState(false);
  // Super admin no Normal: 1 clique no número mostra a resposta no
  // painel; 2 cliques no mesmo número navega. Usuária final nunca vê
  // resposta/gabarito no painel (cores neutras, clique só navega).
  const [balaoNormal, setBalaoNormal] = useState<number | null>(null);
  const ultimoCliqueNormalRef = useRef<{ indice: number; quando: number } | null>(null);
  // Gabarito lateral (360px) só na live/super admin, no desktop.
  const [showPicker, setShowPicker] = useState(false);
  // Tamanhos da letra (pedido dela, 2026-12-22): só DOIS A lá em
  // cima, junto da bandeira/setinhas/finalizar — nada embaixo.
  // Médio saiu (print dela: cartão esticado com branco estranho).
  // Começa no Normal e a escolha fica lembrada no aparelho.
  // Grande = config atual exata da live, INTOCADO (delimitação
  // fixa, letra máxima, gabarito 360px, cartão ocupando o palco).
  // Normal = tamanho confortável para a usuária final, sem
  // gabarito, cartão com altura do conteúdo e centralizado na
  // vertical do palco — sem espaço branco sobrando embaixo.
  const [tamanhoLetra, setTamanhoLetra] = useState<"normal" | "grande">("normal");
  // Usuária final SEMPRE no Normal, sem opção Grande. Só a super
  // admin escolhe Normal/Grande (Grande é a tela da live dela).
  useEffect(() => {
    if (!isSuperAdmin) { setTamanhoLetra("normal"); return; }
    try {
      const salvo = window.localStorage.getItem("simulado-tamanho-letra");
      // "medio" antigo cai no Normal (opção não existe mais).
      if (salvo === "grande") setTamanhoLetra("grande");
      else if (salvo === "medio") window.localStorage.setItem("simulado-tamanho-letra", "normal");
    } catch { /* sem storage: segue no Normal */ }
  }, [isSuperAdmin]);
  const trocarTamanhoLetra = (t: "normal" | "grande") => {
    if (!isSuperAdmin) return;
    setTamanhoLetra(t);
    try { window.localStorage.setItem("simulado-tamanho-letra", t); } catch { /* idem */ }
  };
  const [videosQuestoes, setVideosQuestoes] = useState<Map<string, string>>(new Map());
  const [videoAberto, setVideoAberto] = useState<{ url: string; titulo: string } | null>(null);
  const [videoAdminAberto, setVideoAdminAberto] = useState(false);
  const [enviandoVideo, setEnviandoVideo] = useState(false);
  const [linkVideo, setLinkVideo] = useState("");
  const salvarVideoFn = useServerFn(setVideoQuestao);
  const [mode, setMode] = useState<SimMode | null>(null);
  const [pendingMode, setPendingMode] = useState<SimMode | null>(null);
  const [switchOpen, setSwitchOpen] = useState(false);
  // Cronômetro do simulado (segundos desde o início)
  const [elapsed, setElapsed] = useState(0);
  // Tela menor/zoom: a altura útil em px CSS cai e a questão precisa
  // descer degraus de densidade, senão a alternativa D corta embaixo
  // (live/comentários). Atualiza ao redimensionar/dar zoom.
  const [viewport, setViewport] = useState({ w: 1280, h: 800, dpr: 1, mouse: true });
  // Autoajuste medido na caixa real (não só estimativa por caracteres):
  // zoom 90% sobra altura em px CSS e a escrita pode crescer; zoom 100%
  // ou tela menor aperta e ela desce degrau até A–D caberem inteiras.
  const conteudoQuestaoRef = useRef<HTMLDivElement | null>(null);
  const toqueDeslizeRef = useRef<{ x: number; y: number; quando: number } | null>(null);
  const suprimirCliqueAteRef = useRef(0);
  const opcoesQuestaoRef = useRef<HTMLDivElement | null>(null);
  const densidadesQueCortaramRef = useRef<Set<string>>(new Set());
  const [ajusteDensidade, setAjusteDensidade] = useState<{ chave: string; valor: number }>({ chave: "", valor: 0 });
  useEffect(() => {
    const medir = () => setViewport({ w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1, mouse: window.matchMedia("(hover: hover) and (pointer: fine)").matches });
    medir();
    window.addEventListener("resize", medir);
    window.addEventListener("orientationchange", medir);
    window.visualViewport?.addEventListener("resize", medir);
    return () => {
      window.removeEventListener("resize", medir);
      window.removeEventListener("orientationchange", medir);
      window.visualViewport?.removeEventListener("resize", medir);
    };
  }, []);
  // Total de simulados finalizados (exibido no resultado)
  const [concluidos, setConcluidos] = useState(0);
  // Momento em que o simulado atual começou (preservado entre saves)
  const startedAtRef = useRef<number>(Date.now());

  // Vídeos de explicação postados pela super admin (vínculo questão→vídeo).
  // Só busca as questões deste simulado; sem vídeo, nenhum play aparece.
  const idsQuestoes = questions.map((q) => q.id).join(",");
  useEffect(() => {
    if (!idsQuestoes || !user) return;
    let vivo = true;
    buscarVideosFn({ data: { questionIds: idsQuestoes.split(",") } })
      .then((r) => {
        if (!vivo) return;
        setVideosQuestoes((antes) => {
          const novo = new Map(antes);
          for (const v of r.videos) novo.set(v.question_id, v.video_url);
          return novo;
        });
      })
      .catch(() => { /* sem acesso/SQL: segue sem play, sem quebrar o simulado */ });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsQuestoes, user?.id]);

  // Registra 1 simulado finalizado (qualquer categoria/modo do teórico).
  // Abandonar no meio NÃO conta — só conclusão (última questão ou finalizar).
  const contarConclusao = () => {
    const { total, marco } = registrarSimuladoConcluido(user?.id, mode ?? "completo");
    setConcluidos(total);
    if (marco) {
      toast.success(`🏁 ${marco} simulados concluídos! Você está voando! 🎉`, {
        duration: 6000,
      });
    }
  };

  // Repetição espaçada: registra as respostas da prova concluída (uma vez só)
  // e agenda a sincronização com o Supabase. Segue a mesma regra do contador:
  // só conta o que foi efetivamente respondido/encerrado.
  const reviewDoneRef = useRef(false);
  function registrarRevisao(
    lista: (number | null)[] = answers,
    qs: Question[] = questions,
  ) {
    if (reviewDoneRef.current) return;
    reviewDoneRef.current = true;
    lista.forEach((a, i) => {
      const q = qs[i];
      if (!q || a === null || a === undefined) return;
      registerAnswer(q.id, a === q.correctIndex);
    });
    scheduleReviewSync(user?.id);
    // Histórico datado/numerado (descansos): só respondidas, número avança
    // uma vez por prova — abandono não queima inédita.
    registrarProvaHistorico(
      user?.id,
      String(startedAtRef.current || Date.now()),
      lista
        .map((a, i) => ({ q: qs[i], a }))
        .filter((x) => x.q && x.a !== null && x.a !== undefined)
        .map((x) => ({
          qid: x.q.id,
          group: x.q.group ?? null,
          chave: chaveSorteio(x.q),
          acertou: x.a === x.q.correctIndex,
          casca: Boolean(x.q.casca),
        })),
    );
    // Agregado diário leve do ranking Erradas (30 dias). O treino da
    // super admin não entra, para não sujar o dado das alunas.
    if (user?.email !== SUPER_ADMIN_EMAIL && !verComoUsuaria) {
      const respostas = lista
        .map((a, i) => ({ q: qs[i], a }))
        .filter((x) => x.q && x.a !== null && x.a !== undefined)
        .map((x) => ({ question_id: x.q.id, correct: x.a === x.q.correctIndex }));
      if (respostas.length) {
        void registrarDiariasFn({ data: { respostas } }).catch(() => {});
      }
    }
  }

  // Score de Prontidão: grava a nota do simulado concluído no histórico
  // (uma vez só — mesma regra/vida útil do registro de revisão).
  const prontidaoSavedRef = useRef(false);
  function salvarNotaProntidao(
    lista: (number | null)[] = answers,
    qs: Question[] = questions,
  ) {
    if (prontidaoSavedRef.current || !qs.length) return;
    prontidaoSavedRef.current = true;
    const acertos = qs.reduce(
      (acc, q, i) =>
        acc + (lista[i] !== null && lista[i] !== undefined && lista[i] === q.correctIndex ? 1 : 0),
      0,
    );
    registrarNotaSimulado(user?.id, (acertos / qs.length) * 100, mode ?? "completo");
    // Ranking semanal: 10 pontos por acerto, gravados no dia (Brasília).
    // Falha aqui aparece na tela com a causa — nunca em silêncio
    // (era assim que o ranking ficava vazio e ninguém sabia o porquê).
    if (user?.id && acertos > 0) {
      void registrarPontosFn({ data: {
        pontos: acertos * 10,
        acertos,
        totalQuestoes: qs.length,
        aprovado: acertos >= Math.ceil(qs.length * 0.7),
        gabaritado: acertos === qs.length,
      } }).catch((err) => {
        toast.error(
          err instanceof Error && err.message
            ? `Seus pontos do ranking não foram gravados: ${err.message}`
            : "Seus pontos do ranking não foram gravados agora.",
        );
      });
    }
  }

  // Dispara pedido de avaliação 2s após terminar o simulado
  useEffect(() => {
    if (!showResult) return;
    const t = setTimeout(() => triggerRatingPrompt("simulado-done"), 2000);
    return () => clearTimeout(t);
  }, [showResult]);

  // Hidrata estado a partir do localStorage
  useEffect(() => {
    const persisted = loadPersisted();
    if (persisted && persisted.questions?.length) {
      setQuestions(persisted.questions);
      setIndex(persisted.index);
      setSelected(persisted.selected);
      setAnswers(persisted.answers);
      setMarked(persisted.marked ?? []);
      setElapsed(persisted.startedAt ? Math.max(0, Math.floor((Date.now() - persisted.startedAt) / 1000)) : 0);
      if (persisted.startedAt) startedAtRef.current = persisted.startedAt;
      setResumed(true);
      setMode(persisted.mode ?? null);
      if (persisted.index >= persisted.questions.length) {
        // estado ainda não aplicado aqui: registra com os dados persistidos
        registrarRevisao(persisted.answers, persisted.questions);
        salvarNotaProntidao(persisted.answers, persisted.questions);
        setShowResult(true);
      }
    } else {
      setShowPicker(true);
    }
    setHydrated(true);
  }, []);

  // Alerta de retomada: avisa e sai sozinho — não precisa ficar na tela
  useEffect(() => {
    if (!resumed) return;
    const t = setTimeout(() => setResumed(false), 5000);
    return () => clearTimeout(t);
  }, [resumed]);

  // Cronômetro: conta enquanto a prova está ativa, pausa no resultado
  useEffect(() => {
    if (!hydrated || !questions.length || showResult) return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [hydrated, questions.length, showResult]);

  // Persiste a cada mudança relevante
  useEffect(() => {
    if (!hydrated || !questions.length) return;
    savePersisted({
      questions,
      index,
      selected,
      answers,
      marked,
      startedAt: startedAtRef.current,
      mode: mode ?? undefined,
    });
  }, [hydrated, questions, index, selected, answers, marked, mode]);

  // Explicação recolhida por padrão: ao trocar de questão, começa fechada
  useEffect(() => {
    setExplanationStage("hidden");
    setVideoAdminAberto(false);
    setLinkVideo("");
  }, [index]);

  // Auto-início via query param (usado pelo banner "Ir p/ Simulado"):
  // modo=completo -> Simulado Geral (30 questões); categoria=X -> Simulado por categoria.
  // Se já existe um simulado salvo para retomar, NÃO auto-inicia — preserva o progresso.
  const search = Route.useSearch();
  // Placas num lugar só, dentro do Simulador: o cartão do ModePicker e o
  // link antigo /placas (redirecionado para ?placas=...) abrem este hub.
  const MODOS_PLACAS: ModoPlacas[] = ["catalogo", "quatro", "uma", "misto", "simulado", "adaptativo"];
  const [placasModo, setPlacasModo] = useState<ModoPlacas | null>(
    MODOS_PLACAS.includes(search.placas as ModoPlacas) ? (search.placas as ModoPlacas) : null,
  );
  const fecharPlacas = () => {
    setPlacasModo(null);
    if (search.placas) navigate({ to: "/simulado", search: {}, replace: true });
  };
  const autoStartedRef = useRef(false);
  // Navegação por teclado (setinhas): o useEffect PRECISA ficar antes
  // dos retornos antecipados (carregando/picker), senão o número de
  // hooks muda ao entrar nas questões e o React derruba a página
  // (erro #310, 2026-12-22). goPrev/next são definidos mais abaixo,
  // então o efeito chama os handlers atuais via ref.
  const navTecladoRef = useRef<{ goPrev: () => void; next: () => void } | null>(null);
  useEffect(() => {
    if (showResult || questions.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable || t.closest('[role="textbox"]'))) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === "ArrowLeft" && index > 0) { e.preventDefault(); navTecladoRef.current?.goPrev(); }
      if (e.key === "ArrowRight" && selected !== null) { e.preventDefault(); navTecladoRef.current?.next(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showResult, questions.length, index, selected, answers]);
  // Celular (mockups dela, 2026-12-24): durante a questão, topo global
  // e menu de baixo somem para a prova aproveitar a tela inteira.
  useEffect(() => {
    const ativa = questions.length > 0 && !showResult;
    window.dispatchEvent(new CustomEvent("nexia:simulado-questao", { detail: ativa }));
    return () => { window.dispatchEvent(new CustomEvent("nexia:simulado-questao", { detail: false })); };
  }, [questions.length, showResult]);
  useEffect(() => {
    if (!hydrated || authLoading || autoStartedRef.current) return;
    const wanted: SimMode | null =
      search.modo === "completo"
        ? "completo"
        : search.modo === "adaptativo"
          ? "adaptativo"
          : search.modo === "revisao-turbo"
            ? "revisao-turbo"
          : search.modo === "prova-real"
            ? "prova-real"
            : typeof search.modo === "string" &&
                search.modo.startsWith("estado-") &&
                (ESTADOS_UF as readonly string[]).includes(search.modo.slice(7))
              ? (search.modo as EstadoSimulado)
              : isSuperAdmin && (search.modo === "erradas-30" || search.modo === "erradas-7" || search.modo === "erradas-15")
              ? (search.modo as ErradasSimulado)
              : isMaterialEstudoId(search.assunto)
                ? (`material-${search.assunto}` as MaterialSimulado)
                : search.categoria && (search.categoria as Category) in CATEGORY_LABELS
                  ? (search.categoria as Category)
                  : null;
    if (!wanted) return;
    autoStartedRef.current = true;
    const saved = loadPersisted();
    const inProgress = !!(saved && saved.questions?.length && saved.index < saved.questions.length);
    if (inProgress && saved.mode !== wanted) {
      setPendingMode(wanted);
      setSwitchOpen(true);
      return;
    }
    if (inProgress) return;
    startWithMode(wanted);
  }, [hydrated, authLoading, search.modo, search.categoria, search.assunto, isSuperAdmin]);

  function simModeLabel(m: SimMode | null): string {
    if (!m || m === "completo") return "Simulado completo (Prova Oficial)";
    if (m === "adaptativo") return "Simulado Inteligente (Adaptativo)";
    if (m === "revisao-turbo") return "Zere Suas Erradas — só as que você errou";
    if (m === "prova-real") return "Prova Real";
    if (m.startsWith("erradas-")) return "Mais erradas";
    if (m.startsWith("material-")) {
      return MATERIAL_ESTUDO_LABELS[m.slice("material-".length) as MaterialEstudoId];
    }
    if (m.startsWith("estado-")) {
      const uf = m.slice("estado-".length) as EstadoUF;
      return `Simulado por estado — ${ESTADO_NOME[uf] ?? uf} (${uf})`;
    }
    return CATEGORY_LABELS[m];
  }

  function hasInProgress(): boolean {
    return questions.length > 0 && !showResult;
  }

  function requestStart(next: SimMode) {
    if (!hasInProgress()) {
      startWithMode(next);
      return;
    }
    if (next === mode) {
      setShowPicker(false);
      setSwitchOpen(false);
      setPendingMode(null);
      return;
    }
    setPendingMode(next);
    setSwitchOpen(true);
  }

  function continueCurrent() {
    setSwitchOpen(false);
    setPendingMode(null);
    setShowPicker(false);
  }

  function finishAndStartNew() {
    if (!pendingMode) {
      setSwitchOpen(false);
      return;
    }
    const next = pendingMode;
    setSwitchOpen(false);
    setPendingMode(null);
    if (hasInProgress()) contarConclusao();
    startWithMode(next);
  }

  async function startWithMode(mode: SimMode) {
    if (mode === "revisao-turbo") {
      // Zere Suas Erradas: SÓ as erradas guardadas da pessoa, mais recentes
      // primeiro, no máximo 30 por rodada. Errou só 2 -> joga só as 2;
      // errou 28 -> joga as 28; mais de 30 guardadas -> joga 30 e o resto
      // espera a próxima rodada. Acertou sai da lista; errou continua.
      const pendentes = erradasPendentesTurbo();
      // Par certa/casca nunca junto: se as duas versões estão erradas
      // guardadas, só uma entra nesta rodada; a outra espera a próxima.
      const groupsRodada = new Set<string>();
      const semParJunto = pendentes.filter((q) => {
        if (!q.group) return true;
        if (groupsRodada.has(q.group)) return false;
        groupsRodada.add(q.group);
        return true;
      });
      const fresh = semParJunto.slice(0, 30);
      if (!fresh.length) {
        toast.info("Sua lista do Zere Suas Erradas está limpa: nenhuma errada guardada. Faça um simulado — as que você errar entram aqui, e as que acertar saem.");
        return;
      }
      toast.info(
        pendentes.length > 30
          ? `Zere Suas Erradas: 30 das suas ${pendentes.length} erradas guardadas. Acertou sai da lista, errou continua.`
          : `Zere Suas Erradas: só as suas ${fresh.length} errada${fresh.length > 1 ? "s" : ""} guardada${fresh.length > 1 ? "s" : ""}. Acertou sai da lista, errou continua.`,
      );
      saveUltimoParCasca(fresh, user?.id);
      clearPersisted();
      reviewDoneRef.current = false;
      prontidaoSavedRef.current = false;
      registrarSimuladoIniciado(user?.id);
      startedAtRef.current = Date.now();
      setQuestions(fresh); setIndex(0); setSelected(null); setAnswers([]); setMarked([]);
      setShowResult(false); setResumed(false); setShowPicker(false); setMode(mode); setElapsed(0);
      savePersisted({ questions: fresh, index: 0, selected: null, answers: [], marked: [], startedAt: startedAtRef.current, mode });
      return;
    }
    if (mode.startsWith("erradas-")) {
      // Só super admin: ranking agregado das alunas nunca abre para conta
      // comum (servidor também barra). Lista curta: no máximo 30.
      if (!isSuperAdmin) {
        toast.error("Mais erradas é só da super admin.");
        return;
      }
      const dias = Number(mode.slice(8)) as JanelaErradas;
      try {
        const res = await buscarErradasFn({ data: { janela: dias } });
        const porId = new Map(getQuestionBank().map((q) => [q.id, q]));
        const fresh = res.stats
          .slice(0, 30)
          .map((st) => porId.get(st.question_id))
          .filter((q): q is Question => Boolean(q));
        if (!fresh.length) {
          toast.info(
            res.tabelaPeriodoPronta
              ? "Sem registro de erros ainda."
              : "Ranking ainda sem registro: falta colar o SQL do índice de vídeos uma vez.",
          );
          return;
        }
        clearPersisted();
        reviewDoneRef.current = false;
        prontidaoSavedRef.current = false;
        registrarSimuladoIniciado(user?.id);
        startedAtRef.current = Date.now();
        setQuestions(fresh);
        setIndex(0);
        setSelected(null);
        setAnswers([]);
        setMarked([]);
        setShowResult(false);
        setResumed(false);
        setShowPicker(false);
        setMode(mode);
        setElapsed(0);
        savePersisted({ questions: fresh, index: 0, selected: null, answers: [], marked: [], startedAt: startedAtRef.current, mode });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Não consegui carregar as Mais erradas.");
      }
      return;
    }
    clearPersisted();
    await carregarHistoricoServidor(user?.id); // descansos valem entre aparelhos
    const fresh = buildFresh(mode === "completo" ? undefined : mode, user?.id);
    if (!fresh.length) return;
    reviewDoneRef.current = false; // nova prova: libera o registro de revisão
    prontidaoSavedRef.current = false; // e a gravação da nota no score de prontidão
    // Conta como INICIADO (retomada de salvo não passa por aqui)
    registrarSimuladoIniciado(user?.id);
    startedAtRef.current = Date.now();
    setQuestions(fresh);
    setIndex(0);
    setSelected(null);
    setAnswers([]);
    setMarked([]);
    setShowResult(false);
    setResumed(false);
    setShowPicker(false);
    setMode(mode);
    setElapsed(0);
    savePersisted({
      questions: fresh,
      index: 0,
      selected: null,
      answers: [],
      marked: [],
      startedAt: startedAtRef.current,
      mode,
    });
  }

  function restart() {
    clearPersisted();
    reviewDoneRef.current = false; // nova prova: libera o registro de revisão
    prontidaoSavedRef.current = false; // e a gravação da nota no score de prontidão
    setQuestions([]);
    setIndex(0);
    setSelected(null);
    setAnswers([]);
    setMarked([]);
    setShowResult(false);
    setResumed(false);
    setShowPicker(true);
    setMode(null);
  }

  if (authLoading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 text-center text-muted-foreground">
        Carregando…
      </div>
    );
  }
  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="glass rounded-3xl p-8 shadow-card">
          <h1 className="text-2xl font-display font-bold mb-2">Cadastre-se para começar</h1>
          <p className="text-sm text-muted-foreground mb-6">
            Para acessar o simulado, crie sua conta com nome, CPF, telefone e vínculo de trabalho.
          </p>
          <Link
            to="/auth"
            className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground shadow"
          >
            Entrar ou criar conta
          </Link>
          <Link
            to="/"
            className="mt-3 inline-flex items-center justify-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para o início
          </Link>
        </div>
      </div>
    );
  }
  if (!hydrated) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 text-center text-muted-foreground">
        Carregando simulado…
      </div>
    );
  }
  if (placasModo) {
    return <PlacasHub modoInicial={placasModo} onVoltar={fecharPlacas} />;
  }
  if (showPicker || !questions.length) {
    return (
      <>
        <ModePicker
          isSuperAdmin={isSuperAdmin}
          onPick={requestStart}
          onPlacas={() => setPlacasModo("catalogo")}
          onBack={hasInProgress() ? continueCurrent : undefined}
        />
<SwitchSimuladoDialog
          open={switchOpen}
          pendingLabel={simModeLabel(pendingMode)}
          currentLabel={simModeLabel(mode)}
          onContinue={continueCurrent}
          onFinishNew={finishAndStartNew}
        />
      </>
    );
  }

  const q = questions[Math.min(index, questions.length - 1)];

  function pick(i: number) {
    if (selected !== null) return;
    setSelected(i);
    // Ver como Usuária: gabarito/cartinha só no resultado final.
    // Ver como Admin (e aluna real): cartinha na hora ao responder.
    setExplanationStage(verComoUsuaria ? "hidden" : "prompt");
  }

  function next() {
    const newAnswers = [...answers];
    newAnswers[index] = selected;
    setAnswers(newAnswers);
    setSelected(null);
    if (index + 1 >= questions.length) {
      setIndex(questions.length); // marca como finalizado
      clearPersisted(); // libera a sessão para futuras escolhas
      registrarRevisao(newAnswers); // repetição espaçada: gravar acertos/erros (Turbo: acertou sai da lista)
      // Turbo é revisão das erradas, não simulado de nota: 2/2 não vira
      // 100% no score de prontidão nem pontos de ranking.
      if (mode !== "revisao-turbo") salvarNotaProntidao(newAnswers);
      contarConclusao();
      setShowResult(true);
    } else {
      // Adaptativo (SÓ no Simulado Inteligente, modo de treino): errou a
      // questão atual -> a próxima questão ainda não respondida é trocada
      // por outra do MESMO tema da questão errada (ex.: errou farol alto ->
      // vem mais iluminação: seta, luz de teto, sistema de iluminação). O
      // modo "completo" (Prova Oficial / Espelho) NÃO adapta: a prova
      // oficial do DETRAN é sorteio puro do banco, sem puxar tema por erro.
      // Cada erro injeta mais uma do tema fraco; acertar não troca nada. A
      // troca preserva eixo, lote oficial e nível difícil (ver
      // getAdaptiveReplacement) e já fica salva no progresso persistido.
      const current = questions[index];
      if (mode === "adaptativo" && selected !== null && selected !== current.correctIndex) {
        let swapAt = -1;
        for (let j = index + 1; j < questions.length; j++) {
          if (newAnswers[j] === null || newAnswers[j] === undefined) {
            swapAt = j;
            break;
          }
        }
        if (swapAt !== -1) {
          const seenAtual = loadSeen(user?.id);
          const placasVistasAtual = loadPlacasVistas(user?.id, seenAtual);
          const replacement = getAdaptiveReplacement(current, {
            excludeIds: [...questions.map((q) => q.id), ...seenAtual, ...idsParCascaAnterior(user?.id), ...calcularDescansos(carregarHistorico(user?.id), getQuestionBank()).excluirIds, ...getQuestionBank().filter((q) => q.group && questions.some((e) => e.group === q.group)).map((q) => q.id)],
            examQuestions: questions,
            replace: questions[swapAt],
            placasVistas: placasVistasAtual,
          });
          if (replacement) {
            saveSeen(Array.from(new Set([...seenAtual, replacement.id])), user?.id);
            savePlacasVistas(user?.id, placasVistasAtual, [replacement]);
            const updated = [...questions];
            updated[swapAt] = replacement;
            setQuestions(updated);
            toast.info(
              `Tema fraco: ${adaptiveTopicOf(current).label} — mais questões desse tema à frente.`,
            );
          }
        }
      }
      setIndex(index + 1);
    }
  }

  function goPrev() {
    if (index <= 0) return;
    // Salva a resposta atual (se houver) e volta exibindo a resposta
    // já registrada em modo de revisão (travada, sem alterar o gabarito).
    const newAnswers = [...answers];
    if (selected !== null) newAnswers[index] = selected;
    const ni = index - 1;
    setAnswers(newAnswers);
    setIndex(ni);
    setSelected(newAnswers[ni] ?? null);
  }

  function goToQuestion(target: number) {
    if (target < 0 || target >= questions.length || target === index) return;
    const newAnswers = [...answers];
    if (selected !== null) newAnswers[index] = selected;
    setAnswers(newAnswers);
    setIndex(target);
    setSelected(newAnswers[target] ?? null);
  }

  navTecladoRef.current = { goPrev, next };

  // Deslize horizontal no celular: só bem de lado (>=64px e o dobro do
  // vertical) p/ não brigar com a rolagem da questão; o clique que o
  // dedo soltaria na alternativa é suprimido p/ não responder sem querer.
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
    if (!inicio || e.changedTouches.length !== 1 || showResult) return;
    const toque = e.changedTouches[0];
    const dx = toque.clientX - inicio.x;
    const dy = toque.clientY - inicio.y;
    if (Date.now() - inicio.quando > 700) return;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 2) return;
    suprimirCliqueAteRef.current = Date.now() + 350;
    if (dx < 0 && selected !== null) next();
    if (dx > 0 && index > 0) goPrev();
  };
  const cliqueAposDeslize = (e: ReactTouchEvent | { preventDefault: () => void; stopPropagation: () => void }) => {
    if (Date.now() < suprimirCliqueAteRef.current) { e.preventDefault(); e.stopPropagation(); }
  };

  const score = answers.reduce<number>(
    (acc, a, i) => acc + (a !== null && a !== undefined && a === questions[i]?.correctIndex ? 1 : 0),
    0,
  );

  const handleFinishEarly = () => {
    const confirmExit = window.confirm("Deseja realmente finalizar este simulado?");
    if (!confirmExit) return;
    // LIMPA o cache de sessão salva para liberar a escolha de outro simulado
    clearPersisted();
    registrarRevisao(); // repetição espaçada: gravar acertos/erros (Turbo: acertou sai da lista)
    if (mode !== "revisao-turbo") salvarNotaProntidao(); // Zere Suas Erradas não grava nota de prontidão
    contarConclusao();
    setShowResult(true);
  };

  // Fonte se ajusta ao tamanho da pergunta e da tela: curta = grande
  // (live); longa = menor, para caber sem barra de rolagem.
  const questaoQuatroPlacas = q ? ehQuatroPlacas(q) : false;
  // 4 placas: nome das alternativas fica escondido até responder, então
  // não conta para encolher a fonte do enunciado.
  const totalChars = q
    ? q.statement.length + (questaoQuatroPlacas ? 40 : q.options.reduce((a, o) => a + o.length, 0))
    : 0;
  const ehMaisErradas = Boolean(mode?.startsWith("erradas-"));
  // Mais erradas é simulado de live: mesma tela, fonte um degrau maior.
  // TAMANHO FIXO ÚNICO do simulado (regra dela): com imagem/placa ou só
  // escrita, o palco é sempre o mesmo; quem se ajusta dentro é a questão
  // (fonte/espaço), nunca o simulado mudando de tamanho.
  // Densidade interna: questão grande encolhe fonte E espaçamento para
  // caber inteira no palco fixo, sem rolagem e sem cortar alternativa.
  // Pesa enunciado, soma das alternativas e a alternativa mais longa
  // (uma alternativa gigante corta mesmo com total pequeno).
  const maiorAlternativa = q && !questaoQuatroPlacas
    ? Math.max(0, ...q.options.map((o) => o.length))
    : 0;
  const pesoQuestao = totalChars + maiorAlternativa * 1.6 + (q ? q.statement.length * 0.35 : 0);
  // Questão grande: fonte ainda menor e espaços menores, mesma
  // dificuldade/texto/gabarito — só a apresentação encolhe para caber
  // inteira no palco fixo, sem rolagem e sem cortar alternativa.
  // Limiares recalibrados em 2026-12-21 (print da live, Mecânica
  // básica Q1: enunciado de 5 linhas + alternativas de 2 linhas e a D
  // cortada embaixo): na coluna estreita da live o peso antigo caía só
  // na densidade 3 e não bastava. Agora a questão desce de degrau mais
  // cedo, para a D aparecer inteira sem rolagem no computador/live.
  const densidadeBase = pesoQuestao < 220 ? 0
    : pesoQuestao < 340 ? 1
    : pesoQuestao < 480 ? 2
    : pesoQuestao < 640 ? 3
    : pesoQuestao < 820 ? 4
    : pesoQuestao < 1050 ? 5
    : pesoQuestao < 1400 ? 6
    : 7;
  // Computador/live em tela baixa ou com zoom (altura CSS menor) e
  // coluna estreita (largura perto do lg): desce degraus extras para
  // A–D caberem inteiras acima dos comentários, sem rolagem. Celular
  // não entra aqui: lá a rolagem interna já resolve.
  // Zoom 90%: innerWidth/innerHeight em px CSS CRESCEM (a tela parece
  // maior) e a densidade relaxava — por isso a D cortava mesmo no 90%.
  // Medir pelo tamanho fisico (CSS x devicePixelRatio): 90% e 100% dao
  // a mesma altura real, a densidade nao relaxa no zoom.
  const larguraFisica = viewport.w * viewport.dpr;
  const alturaFisica = viewport.h * viewport.dpr;
  const desktopOuZoom = viewport.w >= 1024 || (viewport.mouse && viewport.w >= 768);
  const bonusTela = desktopOuZoom
    ? (alturaFisica < 560 ? 4 : alturaFisica < 640 ? 3 : alturaFisica < 720 ? 2 : alturaFisica < 820 ? 1 : 0)
      + (alturaFisica < 900 ? 1 : 0)
      + (larguraFisica < 1180 ? 1 : 0)
      // Zoom alto derruba a largura CSS abaixo do lg: a placa volta
      // para dentro do cartao e come altura — desce mais um degrau
      // para A-D continuarem inteiras sem rolagem.
      + (viewport.w < 1024 ? 1 : 0)
    : 0;
  // Celular com placa/imagem (referencia dela): placa grande E A-D
  // cabendo na tela sem espremer. Desce 1-2 degraus so no celular
  // (fonte/padding menores, alternativa continua >=52px de toque);
  // rolagem interna so aparece na questao longa de verdade.
  // Celular (2026-12-29, relato dela: letra pequena): nenhum bônus
  // preventivo encolhendo por ter imagem. A questão nasce no maior
  // degrau estimado e o medidor só desce se algo cortar de verdade.
  const bonusCelular = 0;
  // Escrita grande é prioridade na live: super admin no desktop começa
  // um degrau maior (fonte/espaço). Se a D ameaçar cortar, o autoajuste
  // medido abaixo desce degrau até A-D caberem inteiras acima dos
  // comentários — escrita o maior possível sem cortar nada.
  const bonusEscritaLive = desktopOuZoom ? -1 : 0; // desktop/live: letra maior, autoajuste desce se cortar
  // Normal herda o degrau confortável que era do Médio (+2) SÓ no
  // computador. No celular a usuária é sempre Normal; aplicar +2 lá
  // era o freio que deixava a letra pequena (relato dela).
  const degrausTamanhoLetra = desktopOuZoom && tamanhoLetra !== "grande" ? 2 : 0;
  const densidadeEstimada = Math.max(0, Math.min(11, densidadeBase + bonusTela + bonusCelular + bonusEscritaLive + degrausTamanhoLetra));
  // SEM "aberta/respondida" na chave: responder NÃO pode trocar a
  // chave nem zerar o ajuste, senão a questão nasce pequena e pula
  // para o tamanho desejado só depois de responder (relato dela).
  const chaveAjuste = `${tamanhoLetra}:${q?.id ?? "sem-questao"}:${Math.round(larguraFisica / 40)}x${Math.round(alturaFisica / 40)}:${q?.image_url || q?.placa || questaoQuatroPlacas ? "visual" : "texto"}`;
  const ajusteAtual = ajusteDensidade.chave === chaveAjuste ? ajusteDensidade.valor : 0;
  const densidade = Math.max(0, Math.min(11, densidadeEstimada + ajusteAtual));
  const telaBaixa = desktopOuZoom && alturaFisica < 760;
  // Desktop (lg): enunciado e alternativas um degrau maiores, usando
  // o espaço ganho do topo compacto/gabarito; celular e md intactos.
  // Se a D ameaçar cortar, o autoajuste medido desce a densidade.
  // Enunciado um pouco menor que as opções para sobrar altura para elas. A-D usam UMA unica classe (optClass) em qualquer
  // situacao - desktop, celular, live e zoom: nenhuma alternativa
  // encolhe sozinha, todas ficam legiveis e no mesmo tamanho entre si.
  // Piso legivel das opcoes: 12px no celular e 12,5px no computador,
  // mesmo na densidade maxima; quem cede espaco antes e o enunciado,
  // os respiros e a imagem, nunca uma opcao isolada.
  const normalDesktop = tamanhoLetra === "normal" && desktopOuZoom;
  const stmtClass = normalDesktop
    ? ["text-[27px] md:text-[28px] lg:text-[30px]", "text-[24px] md:text-[22px] lg:text-[28px]", "text-[21px] md:text-[19px] lg:text-[26px]", "text-[19px] md:text-[17px] lg:text-[24px]", "text-[17px] md:text-[15.5px] lg:text-[22px]", "text-[15.5px] md:text-[14.5px] lg:text-[20px]", "text-[14.5px] md:text-[13.5px] lg:text-[19px]", "text-[13.5px] md:text-[13px] lg:text-[18px]", "text-[12.5px] md:text-[12.5px] lg:text-[17px]", "text-xs md:text-[12.5px] lg:text-[16px]", "text-[11.5px] md:text-xs lg:text-[15px]", "text-[11.5px] md:text-xs lg:text-[15px]"][densidade]
    : ehMaisErradas
    ? ["text-[28px] md:text-[34px] lg:text-[36px]", "text-[22px] md:text-[28px] lg:text-[30px]", "text-[19px] md:text-[23px] lg:text-[25px]", "text-[17px] md:text-[19px] lg:text-[21px]", "text-[14.5px] md:text-[17px] lg:text-[18.5px]", "text-[13.5px] md:text-[15.5px] lg:text-[17px]", "text-[12.5px] md:text-[14.5px] lg:text-[16px]", "text-xs md:text-[13.5px] lg:text-[15px]", "text-[11.5px] md:text-[13px] lg:text-[14px]", "text-[11.5px] md:text-[12.5px] lg:text-[13.5px]", "text-[11.5px] md:text-xs lg:text-[13px]", "text-[11.5px] md:text-xs lg:text-[13px]"][densidade]
    : ["text-[27px] md:text-[28px] lg:text-[40px]", "text-[24px] md:text-[22px] lg:text-[32px]", "text-[21px] md:text-[19px] lg:text-[28px]", "text-[20px] md:text-[17px] lg:text-[25px]", "text-[18px] md:text-[15.5px] lg:text-[22px]", "text-[16.5px] md:text-[14.5px] lg:text-[20px]", "text-[15.5px] md:text-[13.5px] lg:text-[18.5px]", "text-[14.5px] md:text-[13px] lg:text-[16px]", "text-[13.5px] md:text-[12.5px] lg:text-[15px]", "text-[13px] md:text-[12.5px] lg:text-[14px]", "text-[12.5px] md:text-xs lg:text-[13.5px]", "text-[12.5px] md:text-xs lg:text-[13px]"][densidade];
  const optClass = normalDesktop
    ? ["text-[20px] md:text-xl lg:text-[20px]", "text-[18.5px] md:text-lg lg:text-[19px]", "text-[17px] md:text-base lg:text-[18px]", "text-base md:text-[15.5px] lg:text-[17.5px]", "text-[15px] md:text-[14.5px] lg:text-[17px]", "text-sm md:text-[13.5px] lg:text-[16.5px]", "text-[13.5px] md:text-[13px] lg:text-[16px]", "text-[13px] md:text-[12.5px] lg:text-[15.5px]", "text-[12.5px] md:text-[12.5px] lg:text-[15px]", "text-[12.5px] md:text-[12.5px] lg:text-[14.5px]", "text-xs md:text-[12.5px] lg:text-[14px]", "text-xs md:text-[12.5px] lg:text-[13.5px]"][densidade]
    : ehMaisErradas
    ? ["text-xl md:text-2xl lg:text-[26px]", "text-lg md:text-xl lg:text-[22px]", "text-base md:text-lg lg:text-[20px]", "text-[15px] md:text-base lg:text-[18px]", "text-sm md:text-[15px] lg:text-[16.5px]", "text-[13px] md:text-sm lg:text-[15.5px]", "text-[12.5px] md:text-[13px] lg:text-[14.5px]", "text-[12.5px] md:text-[12.5px] lg:text-[14px]", "text-[12.5px] md:text-[12.5px] lg:text-[14px]", "text-xs md:text-[12.5px] lg:text-[13.5px]", "text-xs md:text-[12.5px] lg:text-[13.5px]", "text-xs md:text-[12.5px] lg:text-[13.5px]"][densidade]
    : ["text-[20px] md:text-xl lg:text-[32px]", "text-[18.5px] md:text-lg lg:text-[29px]", "text-[17px] md:text-base lg:text-[26px]", "text-[16.5px] md:text-[15.5px] lg:text-[24px]", "text-[15.5px] md:text-[14.5px] lg:text-[21px]", "text-[14.5px] md:text-[13.5px] lg:text-[19.5px]", "text-[14.5px] md:text-[13px] lg:text-[18px]", "text-[14px] md:text-[12.5px] lg:text-[16px]", "text-[13.5px] md:text-[12.5px] lg:text-[15px]", "text-[13px] md:text-[12.5px] lg:text-[14px]", "text-[12.5px] md:text-[12.5px] lg:text-[13.5px]", "text-[12.5px] md:text-[12.5px] lg:text-[13px]"][densidade];
  const stmtLeading = densidade >= 6 ? "leading-[1.22]" : densidade >= 4 ? "leading-[1.28]" : densidade >= 2 ? "leading-[1.36]" : "leading-[1.45]";
  const optLeading = densidade >= 6 ? "leading-[1.2]" : densidade >= 4 ? "leading-[1.26]" : densidade >= 2 ? "leading-[1.34]" : "leading-[1.45]";
  // Só o respiro ENTRE alternativas. A margem de cima do bloco é fixa
  // (mt-[21px] no contêiner): é a faixinha reservada da pílula da
  // categoria. Antes a margem encolhia com a densidade (até 2px) e a
  // pílula suspensa caía sobre a última linha do enunciado, ilegível.
  const optGapClass = ["gap-2 max-lg:gap-1.5 md:gap-3", "gap-1.5 md:gap-2.5", "gap-1.5 md:gap-2", "gap-1.5 md:gap-1.5", "gap-1.5 md:gap-1.5", "gap-1 md:gap-1", "gap-1 md:gap-1", "gap-0.5 md:gap-1", "gap-0.5 md:gap-0.5", "gap-0.5 md:gap-0.5", "gap-0.5 md:gap-0.5", "gap-0.5 md:gap-0.5"][densidade];
  const optPadClass = ["px-4 py-3 max-lg:px-3 max-lg:py-2 md:px-[18px] md:py-3.5", "px-4 py-2.5 max-lg:px-3 max-lg:py-1.5 md:px-[18px] md:py-3", "px-3.5 py-2 max-lg:px-3 max-lg:py-1.5 md:px-4 md:py-2.5", "px-3 py-1.5 max-lg:py-1 md:px-3.5 md:py-2", "px-3 py-1 max-lg:py-1 md:px-3.5 md:py-1.5", "px-2.5 py-1 max-lg:py-0.5 md:px-3 md:py-1", "px-2.5 py-0.5 md:px-3 md:py-1", "px-2 py-0.5 md:px-2.5 md:py-0.5", "px-2 py-0.5 md:px-2.5 md:py-0.5", "px-2 py-0 md:px-2.5 md:py-0.5", "px-2 py-0 md:px-2 md:py-0.5", "px-1.5 py-0 md:px-2 md:py-0"][densidade];
  const optMinHClass = densidade >= 8 ? "min-h-[40px]" : densidade >= 5 ? "min-h-[44px]" : "min-h-[48px]";
  const letraClass = densidade >= 6
    ? "w-7 h-7 md:w-7 md:h-7 text-xs md:text-xs"
    : densidade >= 4
      ? "w-8 h-8 md:w-8 md:h-8 text-sm md:text-sm"
      : densidade >= 2
        ? "w-9 h-9 md:w-9 md:h-9 text-sm"
        : "w-10 h-10 max-lg:w-9 max-lg:h-9 md:w-10 md:h-10 text-base md:text-base";
  // No celular, a imagem aproveita a largura útil da tela (altura pela
  // largura, não fixa pequena): questão longa reduz um pouco, mas sem
  // virar selinho no meio com sobra dos lados. A rolagem interna do
  // cartão alcança A–D inteiras, então imagem maior não corta a D.
  // Altura tambem limitada pela altura da tela (dvh): em celular baixo
  // a placa continua grande, mas nao empurra a D para fora; em celular
  // alto ela cresce pela largura. Questao longa reduz e rola por dentro.
  // Flexivel: placa/imagem o maior possivel (teto por largura/altura da
  // tela), encolhendo ate o minimo para A-D caberem sem rolar; so a
  // questao longa passa do minimo e usa a rolagem interna.
  // Zona fixa da imagem no celular COM imagem (25% da area da
  // questao): quem manda na altura e a zona, nao um min-h solto.
  // Sem imagem a zona some no celular e a distribuicao muda:
  // enunciado 32%, respostas o resto — sem faixa vazia.
  const imgMobileClass = "max-lg:min-h-0";
  // Placa/imagem quadrada com teto pela MESMA caixa do celular: sem
  // isto, em questao longa (densidade alta) a placa continuava com
  // 32dvh e o overflow-hidden cortava a parte de baixo dela. No
  // desktop o teto e pela altura da tela (zoom/tela baixa): a placa
  // encolhe inteira, nunca corta.
  const tetoVisualClass = [
    "w-[min(40vw,17dvh,170px)]", "w-[min(39vw,16.5dvh,164px)]", "w-[min(38vw,16dvh,158px)]",
    "w-[min(37vw,15.5dvh,152px)]", "w-[min(36vw,15dvh,146px)]", "w-[min(35vw,14.5dvh,140px)]",
    "w-[min(34vw,14dvh,136px)]", "w-[min(33vw,13.5dvh,130px)]", "w-[min(32vw,13dvh,126px)]",
    "w-[min(31vw,12.5dvh,122px)]", "w-[min(30vw,12dvh,118px)]", "w-[min(29vw,11.5dvh,114px)]",
  ][densidade];
  const tetoVisualDesktopClass = "lg:w-[min(100%,18rem,calc(100dvh-14rem))]";
  // Normal no computador com imagem (2026-12-26): a placa/cena usa a
  // coluna da esquerda inteira — largura da coluna ou altura livre do
  // cartão, o que for menor — sem selinho no meio nem sobra dos lados.
  // Só Normal: o teto da Grande/live acima não muda.
  const tetoVisualNormalClass = "lg:w-[min(100%,calc(100dvh-17rem),560px)] lg:max-h-full";
  // Placa SVG tem tamanho fixo em px: encolhe com a densidade/tela.
  const tamanhoPlacaSvg = Math.round(Math.max(96, Math.min(
    230, viewport.h * (desktopOuZoom ? 0.36 : 0.165), viewport.w * 0.6,
    [256, 248, 232, 216, 200, 184, 172, 164, 156, 148, 140, 132][densidade] - 32,
  )));
  // Imagem dentro da alternativa tambem encolhe na densidade alta,
  // senao ela sozinha estoura o botao e corta a D.
  const optImgClass = densidade >= 6
    ? "[&_img]:max-h-10 md:[&_img]:max-h-12"
    : densidade >= 4
      ? "[&_img]:max-h-12 md:[&_img]:max-h-14"
      : "";
  // Cartão/topo/ações também compactam nas questões grandes.
  const cardPadClass = densidade >= 6 ? "p-2.5 sm:p-3 lg:p-3" : densidade >= 4 ? "p-3 sm:p-4 lg:p-3.5" : "p-3 sm:p-5 lg:p-3";
  const conteudoPbClass = densidade >= 6 ? "pb-1.5 md:pb-2" : densidade >= 4 ? "pb-2.5 md:pb-3" : "pb-4 md:pb-5 lg:pb-2";
  const topoMbClass = densidade >= 6 ? "mb-1.5 md:mb-2 lg:mb-1" : densidade >= 4 ? "mb-2 md:mb-2.5 lg:mb-1" : "mb-3 md:mb-4 lg:mb-1";
  const acoesClass = densidade >= 6 ? "mt-2 pt-2" : densidade >= 4 ? "mt-2 pt-2 lg:mt-2.5 lg:pt-2.5" : "mt-2 pt-2 lg:mt-2 lg:pt-2";

  // Autoajuste medido: ver MedidorDensidadeQuestao (renderizado no JSX
  // da questão). Hook aqui, depois dos retornos condicionais, derrubava
  // a página com "Rendered more hooks than during the previous render".
  const videoAtual = q ? normalizarVideoQuestao(videosQuestoes.get(q.id) ?? q.video_url) : null;
  async function gravarVideoQuestao(url: string | null, fonte?: "upload" | "link") {
    if (!q) return;
    await salvarVideoFn({ data: { questionId: q.id, videoUrl: url, videoSource: fonte } });
    setVideosQuestoes((antes) => {
      const novo = new Map(antes);
      if (url) novo.set(q.id, url); else novo.delete(q.id);
      return novo;
    });
  }
  async function carregarVideoQuestao(file: File | undefined) {
    if (!file || !q) return;
    if (!file.type.startsWith("video/") && !/\.(mp4|webm|mov|m4v)$/i.test(file.name)) {
      toast.error("Escolha o corte de vídeo da live (MP4, WebM ou MOV)."); return;
    }
    setEnviandoVideo(true);
    try {
      const url = await uploadVideoQuestao(file, q.id);
      await gravarVideoQuestao(url, "upload");
      toast.success(videoAtual ? "Vídeo substituído nesta questão." : "Vídeo postado nesta questão. A aluna vê o play ao lado da cartinha.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não consegui carregar o vídeo.");
    } finally { setEnviandoVideo(false); }
  }
  async function salvarLinkVideoQuestao() {
    const url = normalizarVideoQuestao(linkVideo);
    if (!url) { toast.error("Cole um link https do YouTube, TikTok ou Instagram."); return; }
    setEnviandoVideo(true);
    try {
      await gravarVideoQuestao(url, "link");
      setLinkVideo("");
      toast.success("Vídeo postado nesta questão.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não consegui salvar o link.");
    } finally { setEnviandoVideo(false); }
  }
  async function removerVideoQuestao() {
    if (!window.confirm("Remover o vídeo desta questão? O arquivo não é apagado, só sai o vínculo.")) return;
    setEnviandoVideo(true);
    try {
      await gravarVideoQuestao(null);
      toast.success("Vínculo removido. O arquivo continua guardado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não consegui remover o vídeo.");
    } finally { setEnviandoVideo(false); }
  }

  const botoesTamanhoLetra = (compacto = false) => !isSuperAdmin ? null : (
    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-pink-300/70 bg-background/80 p-0.5" role="group" aria-label="Tamanho da letra">
      {([
        { valor: "normal", rotulo: "Normal", glyph: compacto ? "text-[12px]" : "text-[13px]" },
        { valor: "grande", rotulo: "Grande", glyph: compacto ? "text-[16px]" : "text-[17px]" },
      ] as const).map((t) => (
        <button
          key={t.valor}
          type="button"
          onClick={() => trocarTamanhoLetra(t.valor)}
          aria-pressed={tamanhoLetra === t.valor}
          aria-label={`Tamanho ${t.rotulo}`}
          title={t.rotulo}
          className={`grid ${compacto ? "h-7 w-7" : "h-8 w-8"} place-items-center rounded-full font-black leading-none transition ${t.glyph} ${tamanhoLetra === t.valor ? "bg-pink-600 text-white shadow-sm" : "text-foreground hover:text-pink-600"}`}
        >
          A
        </button>
      ))}
    </span>
  );

  const progress =
    ((Math.min(index, questions.length) + (selected !== null ? 1 : 0)) /
      questions.length) *
    100;
  const respondidas = questions.filter(
    (_, i) => (answers[i] !== null && answers[i] !== undefined) || (i === index && selected !== null),
  ).length;
  const marcadaAtual = marked.includes(index);
  const toggleMarked = () =>
    setMarked((m) => (m.includes(index) ? m.filter((i) => i !== index) : [...m, index]));
  // Opção 2 (decisão dela): com imagem, computador = imagem na esquerda
  // e pergunta/alternativas na direita (espaço direcionado, organizado);
  // celular empilha compacto. Sem imagem: hasVisual=false, pergunta
  // ocupa a largura útil, sem lateral vazia.
  const hasVisual = Boolean(q?.image_url || q?.placa || questaoQuatroPlacas);
  // Normal desktop com imagem: enunciado no topo em largura toda e,
  // embaixo, imagem grande à esquerda + A-D à direita, ocupando a
  // altura livre do cartão (sem empurrar/cortar alternativa).
  const normalDesktopVisual = normalDesktop && hasVisual;
  // Aluna vê só placa/imagem + questão. Painel de números acertou/errou
  // é só da super admin na live (isSuperAdmin já exclui Ver como Usuária).
  const mostrarPainelNumeros = isSuperAdmin && tamanhoLetra === "grande";
  // Desktop (pedido dela): com imagem, placa à esquerda e questão +
  // opções LARGAS à direita; sem imagem, nada de lateral vazia com logo
  // roubando o meio — questão + opções crescem até encostar no gabarito.
  // O gabarito é uma coluna lateral de 360px (era 204px, depois
  // 240px e 320px; em 2026-12-22 ela pediu só um pouquinho maior
  // que 320px, perto dos 363px do print, mantendo linhas juntinhas),
  // só na live/super admin. Alargar o
  // gabarito empurra a pergunta para a esquerda, para dentro do
  // recorte da live. Usuária (e Ver como Usuária) não tem coluna de
  // gabarito: questão ocupa toda a largura que sobra.
  const gabaritoLateralMinimo = mostrarPainelNumeros;
  // Cartão da questão (decisão dela, versão desktop/live): NÃO cresce
  // para baixo nem para a direita — a borda direita fica fixa junto do
  // gabarito de 360px. Questão longa na live: a IMAGEM da esquerda
  // encolhe (28% -> 24% -> 20%) antes da letra e o cartão só ganha
  // largura para a ESQUERDA, para a escrita ficar visível e larga.
  // 4 placas não encolhem: ali a imagem É a alternativa.
  const colunaImagemLiveClass = questaoQuatroPlacas || densidade <= 3
    ? "lg:grid-cols-[minmax(260px,28%)_minmax(0,1fr)_360px]"
    : densidade <= 6
      ? "lg:grid-cols-[minmax(230px,24%)_minmax(0,1fr)_360px]"
      : "lg:grid-cols-[minmax(200px,20%)_minmax(0,1fr)_360px]";
  // Normal (referências dela): uma coluna só — enunciado no topo,
  // placa no meio inline, A-D empilhadas em lista limpa.
  // Grande: palco da live exatamente como está.
  // Normal (2026-12-26, preferência final dela): painel lateral
  // FIXO também para a usuária — mesma largura com e sem imagem,
  // para aluna e super admin, sem ficar mexendo de lá para cá
  // entre uma questão e outra. A imagem aproveita o espaço que
  // sobra no cartão (coluna da esquerda, teto pela altura livre).
  const gradePalcoClass = tamanhoLetra === "normal"
    ? "lg:grid-cols-[minmax(0,1fr)_clamp(260px,24vw,330px)] lg:items-start"
    : hasVisual
    ? gabaritoLateralMinimo
      ? colunaImagemLiveClass
      : densidade <= 3
        ? "lg:grid-cols-[minmax(280px,30%)_minmax(0,1fr)]"
        : densidade <= 6
          ? "lg:grid-cols-[minmax(240px,26%)_minmax(0,1fr)]"
          : "lg:grid-cols-[minmax(210px,22%)_minmax(0,1fr)]"
    : gabaritoLateralMinimo
      ? "lg:grid-cols-[minmax(0,1fr)_360px]"
      : "lg:grid-cols-[minmax(0,1fr)]";
  const visualQuestao = questaoQuatroPlacas && q ? (
    // 4 placas A-D na lateral (computador) / 2x2 compacto (celular):
    // clicar na placa seleciona a alternativa; nome só depois de responder.
    <div className={`grid max-h-full grid-cols-2 gap-2 lg:gap-3 ${tetoVisualClass} lg:w-[min(100%,calc(100dvh-15rem))] lg:max-w-full`}>
      {q.options.map((rotulo, i) => {
        const img = q.option_images?.[i];
        const tarja = q.option_tarjas?.[i];
        const estado =
          selected === null
            ? "border-border hover:border-pink-400"
            : i === q.correctIndex
              ? "border-[#22c55e] ring-2 ring-[#22c55e]/50"
              : i === selected
                ? "border-[#f87171] ring-2 ring-[#f87171]/50"
                : "border-border opacity-70";
        return (
          <button
            key={i}
            type="button"
            disabled={selected !== null}
            onClick={() => pick(i)}
            aria-label={`Placa da alternativa ${LETTERS[i]}`}
            className={`relative min-h-0 overflow-hidden rounded-2xl border-2 bg-white p-1.5 text-center transition ${selected === null ? "cursor-pointer" : "cursor-default"} ${estado}`}
          >
            <span className="absolute -left-1 -top-1 z-10 flex h-6 w-6 items-center justify-center rounded-md bg-pink-600 text-xs font-black text-white ring-2 ring-white">
              {LETTERS[i]}
            </span>
            {img && (
              <PlacaAlternativaImagem src={img} tarja={tarja} alt={`Placa da alternativa ${LETTERS[i]}`} />
            )}
            {selected !== null && (
              <span className="mt-0.5 block text-[11px] font-bold leading-tight text-slate-800">{rotulo}</span>
            )}
          </button>
        );
      })}
    </div>
  ) : q?.image_url ? (
    q.image_url.includes("/cenas/") ? (
      // Cena: ocupa a lateral esquerda inteira no computador.
      <img
        src={q.image_url}
        alt="cena da questão"
        className="h-full max-h-full w-full max-w-full rounded-2xl border border-border object-contain"
      />
    ) : ehPlacaSemNome(q.image_url) ? (
      // 1 placa turística/serviço: grande, tarja cobrindo o nome.
      <span className={`block aspect-square max-h-full max-w-full rounded-2xl bg-white p-2 max-lg:max-h-full ${tetoVisualClass} ${tamanhoLetra === "normal" ? tetoVisualNormalClass : tetoVisualDesktopClass}`}>
        <ImagemPlacaSemNome src={q.image_url} alt="placa de atrativo turístico" preencher />
      </span>
    ) : (
      // 1 placa: grande na lateral, escala dinâmica sem cortar.
      <span className={`block aspect-square max-h-full max-w-full rounded-2xl bg-white p-2 max-lg:max-h-full ${tetoVisualClass} ${tamanhoLetra === "normal" ? tetoVisualNormalClass : tetoVisualDesktopClass}`}>
        <PlacaAlternativaImagem src={q.image_url} alt="placa da questão" />
      </span>
    )
  ) : q?.placa ? (
    <Placa id={q.placa} size={normalDesktop ? Math.round(Math.max(180, Math.min(520, viewport.h * 0.54, viewport.w * 0.36))) : tamanhoPlacaSvg} />
  ) : null;

  return (
    <div
      className={`relative mx-auto w-full max-w-[min(97vw,1540px)] overflow-x-clip lg:overflow-visible bg-background text-foreground px-3 md:px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:pb-3 ${telaBaixa ? "md:pt-2 lg:pt-1.5" : "md:pt-6 lg:pt-2"} ${mostrarPainelNumeros ? "lg:pb-[clamp(48px,9dvh,96px)]" : ""} flex flex-col ${
        showResult
          ? "min-h-[calc(100dvh-8.5rem)] overflow-y-auto lg:min-h-[calc(100dvh-3.5rem)]"
          : telaBaixa ? "h-[100dvh] overflow-hidden lg:h-[calc(100dvh-1rem)]" : "h-[100dvh] overflow-hidden lg:h-[calc(100dvh-1.5rem)]"
      }`}
    >
      {/* Desktop/live (decisão dela): SEM segunda faixa duplicada.
          A primeira linha global já diz Simulados; Kit/logo, simulado
          completo, contagem repetida e seta somem daqui. Contagem uma
          vez e Finalizar moram na linha da categoria do cartão, sem
          roubar altura. Altura ganha vai para letra maior da
          pergunta/A-D. No celular o topo segue como aprovado. */}
      {!showResult && questions.length > 0 && (
        <div className="shrink-0 lg:hidden">
          <div className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center">
            <img src="/icons/icon.svg" alt="CNH Fora da Caixinha" className="h-9 w-9 rounded-full border-2 border-pink-500 object-contain p-0.5" />
            <span className="mx-auto rounded-full bg-[#E61C6E] px-7 py-1 text-xl font-black tabular-nums text-white shadow-sm">{Math.min(index + 1, questions.length)}/{questions.length}</span>
            <button type="button" onClick={handleFinishEarly} aria-label="Finalizar" title="Finalizar" className="grid h-10 w-10 place-items-center justify-self-end rounded-full border-2 border-pink-500 text-pink-500 transition active:bg-pink-600 active:text-white"><Power className="h-5 w-5" /></button>
          </div>
          <div className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-pink-500/25" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-[#E61C6E] transition-[width] duration-300" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}
      <div className={`flex flex-nowrap items-center gap-2 sm:gap-3 rounded-2xl border border-border bg-card px-2.5 sm:px-3 ${telaBaixa ? "py-1.5 lg:py-1" : "py-1.5 lg:py-1"} text-card-foreground shadow-sm shrink-0 lg:mb-1.5 ${!showResult && questions.length > 0 ? "hidden" : ""}`}>
        <button
          onClick={() => navigate({ to: "/app" })}
          aria-label="Voltar"
          className="inline-flex items-center justify-center h-9 w-9 lg:h-8 lg:w-8 rounded-xl border border-border bg-background text-foreground hover:text-pink-600 transition-colors shrink-0"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <span className="flex items-center gap-2 min-w-0 lg:hidden">
          <img src="/icons/icon.svg" alt="" aria-hidden="true" className="h-9 w-9 shrink-0 object-contain" />
          <span className="hidden leading-none sm:block">
            <span className="block text-[15px] font-black tracking-tight">Kit CNH</span>
            <span className="block text-[11px] font-semibold text-muted-foreground">Fora da Caixinha</span>
          </span>
        </span>
        {!showResult && questions.length > 0 && (
          <>
            <span className="hidden lg:inline-flex max-w-[16rem] truncate rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wide text-muted-foreground">
              {simModeLabel(mode)} • Primeira habilitação
            </span>
            <span className="ml-auto shrink-0 rounded-full bg-[#E61C6E] px-2.5 py-1.5 lg:py-1 text-xs font-black uppercase tracking-wide text-white shadow-sm sm:px-4 sm:py-2 sm:text-sm lg:text-xs">Questão {Math.min(index + 1, questions.length)} de {questions.length}</span>
            <button type="button" onClick={toggleMarked} aria-pressed={marcadaAtual} aria-label={marcadaAtual ? "Questão marcada para revisão — tocar para desmarcar" : "Marcar questão para revisão"} title={marcadaAtual ? "Marcada para revisão" : "Marcar para revisão"} className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border transition lg:hidden ${marcadaAtual ? "border-amber-400 bg-amber-400 text-amber-950" : "border-border bg-background text-foreground hover:border-amber-400 hover:text-amber-600"}`}><Flag className={`h-4 w-4 ${marcadaAtual ? "fill-amber-950" : ""}`} aria-hidden="true" /></button>
            <span className="lg:hidden">{botoesTamanhoLetra(true)}</span>
            <button
              type="button"
              onClick={handleFinishEarly}
              className="shrink-0 rounded-xl bg-pink-600 px-2.5 py-2 lg:py-1.5 text-[11px] font-extrabold text-white shadow-sm transition hover:bg-pink-700 sm:px-4 sm:text-sm lg:text-xs"
            >
              Finalizar Simulado
            </button>
          </>
        )}
      </div>
      {!showResult && questions.length > 0 && !desktopOuZoom && (
        <div className="hidden" aria-hidden="true">
          <span className="flex flex-1 items-center justify-between">
            {questions.map((_, i) => (
              <span
                key={i}
                className={`h-1.5 w-1.5 rounded-full ${
                  i === index
                    ? "scale-150 bg-pink-600 ring-2 ring-pink-300"
                    : marked.includes(i)
                      ? "bg-amber-400"
                      : (answers[i] !== null && answers[i] !== undefined) || (i === index && selected !== null)
                        ? "bg-pink-500"
                        : "bg-muted-foreground/30"
                }`}
              />
            ))}
          </span>
          <span className="shrink-0 text-xs font-black tabular-nums">
            Questão {Math.min(index + 1, questions.length)} de {questions.length}
          </span>
        </div>
      )}

      {/* Banner de retomada */}
      <AnimatePresence>
        {resumed && !showResult && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm"
          >
            <span className="flex items-center gap-2">
              <RotateCcw className="h-4 w-4 text-primary-glow" />
              Você voltou de onde parou. Bora terminar! 🚦
            </span>
            <button
              onClick={() => setResumed(false)}
              className="text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              ok
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {!showResult && questions.length > 0 && (
        <div className="fixed left-[300px] top-[10px] z-[90] hidden items-center gap-1.5 rounded-full border border-pink-300/70 bg-pink-500/15 px-2 py-1 shadow-lg backdrop-blur-xl lg:flex" aria-label="Controles do simulado">
          {/* Informações do simulado moram nesta linha de cima, junto da
              casinha/lupa — nunca dentro do quadro da questão. */}
          <span className="hidden max-w-[13rem] truncate px-1 text-[11px] font-extrabold uppercase tracking-wide text-muted-foreground xl:block" title={simModeLabel(mode)}>
            {simModeLabel(mode)}
          </span>
          <button type="button" onClick={goPrev} disabled={index <= 0} aria-label="Questão anterior" title="Questão anterior (seta ← do teclado)" className="grid h-8 w-8 place-items-center rounded-full bg-background/80 text-foreground transition hover:text-pink-600 disabled:opacity-40"><ChevronLeft className="h-5 w-5" /></button>
          <span className="min-w-12 text-center text-sm font-black tabular-nums">{Math.min(index + 1, questions.length)}/{questions.length}</span>
          <button type="button" onClick={next} disabled={selected === null} aria-label={index + 1 >= questions.length ? "Ver resultado" : "Próxima questão"} title={index + 1 >= questions.length ? "Ver resultado (seta → do teclado)" : "Próxima questão (seta → do teclado)"} className="grid h-8 w-8 place-items-center rounded-full bg-pink-600 text-white transition hover:bg-pink-700 disabled:opacity-50"><ChevronRight className="h-5 w-5" /></button>
          {/* Revisão é só símbolo, sem escrita ocupando espaço: mora aqui
              na linha de cima, perto do desligar/finalizar — fora do
              quadro da questão. */}
          <button type="button" onClick={toggleMarked} aria-pressed={marcadaAtual} aria-label={marcadaAtual ? "Questão marcada para revisão — tocar para desmarcar" : "Marcar questão para revisão"} title={marcadaAtual ? "Marcada para revisão" : "Marcar para revisão"} className={`grid h-8 w-8 place-items-center rounded-full border transition ${marcadaAtual ? "border-amber-400 bg-amber-400 text-amber-950" : "border-border bg-background/80 text-foreground hover:border-amber-400 hover:text-amber-600"}`}><Flag className={`h-4 w-4 ${marcadaAtual ? "fill-amber-950" : ""}`} aria-hidden="true" /></button>
          {botoesTamanhoLetra()}
          <button type="button" onClick={handleFinishEarly} aria-label="Finalizar" title="Finalizar" className="grid h-8 w-8 place-items-center rounded-full border border-pink-400/70 bg-background/80 text-pink-600 transition hover:bg-pink-600 hover:text-white"><Power className="h-4 w-4" /></button>
        </div>
      )}
      {!showResult ? (
        <>
        <MedidorDensidadeQuestao
          ativo={Boolean(q) && !showResult}
          medirKey={`${q?.id ?? ""}:${index}:${viewport.w}x${viewport.h}@${viewport.dpr}`}
          chaveAjuste={chaveAjuste}
          ajusteAtual={ajusteAtual}
          densidade={densidade}
          permitirCrescer={tamanhoLetra === "grande" || !desktopOuZoom}
          maxCrescer={desktopOuZoom ? 3 : 8}
          sobraMinima={desktopOuZoom ? 48 : 12}
          conteudoRef={conteudoQuestaoRef}
          opcoesRef={opcoesQuestaoRef}
          cortaramRef={densidadesQueCortaramRef}
          onAjuste={setAjusteDensidade}
        />
        <div className={`grid flex-1 min-h-0 gap-2.5 lg:gap-5 ${tamanhoLetra === "grande" ? "lg:items-stretch" : "items-center lg:items-stretch"} ${gradePalcoClass}`}>
          {/* Coluna da imagem só quando há imagem/placa. Sem imagem no
              desktop, a questão toma o meio inteiro (sem lateral vazia). */}
          {hasVisual && tamanhoLetra === "grande" && (
          <aside className="relative hidden min-h-0 min-w-0 lg:flex lg:flex-col rounded-[24px] border border-border bg-card p-3 text-card-foreground shadow-[0_18px_40px_-24px_rgba(15,23,42,0.35)]">
            {/* Imagem no MEIO vertical da coluna (pedido dela): legenda
                absoluta embaixo para nao empurrar a imagem para cima. */}
            <div className="flex h-full flex-1 min-h-0 items-center justify-center overflow-hidden">
              {visualQuestao}
            </div>
            <p className="absolute inset-x-3 bottom-3 z-10 text-center text-xs font-semibold text-muted-foreground [@media(max-height:640px)]:hidden">
              {`Imagem da questão ${Math.min(index + 1, questions.length)}`}
              {q.image_url && (
                <>
                  {" · "}
                  <a href={q.image_url} target="_blank" rel="noreferrer" className="font-bold text-pink-600 underline underline-offset-2 dark:text-pink-300">
                    ampliar
                  </a>
                </>
              )}
            </p>
          </aside>
          )}
          <main onTouchStart={deslizeInicio} onTouchEnd={deslizeFim} onTouchCancel={() => { toqueDeslizeRef.current = null; }} onClickCapture={cliqueAposDeslize} className={`flex min-w-0 max-w-full min-h-0 flex-col lg:pr-1 ${tamanhoLetra === "normal" ? "mx-auto w-full max-w-[880px] max-h-full lg:mx-0 lg:h-full lg:max-w-none" : ""}`}>
            <AnimatePresence mode="wait">
              <motion.div
                key={index}
                initial={{ opacity: 0, x: 30 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -30 }}
                transition={{ duration: 0.25 }}
                className={tamanhoLetra === "grande"
                  ? `relative h-full w-full max-w-full min-h-0 rounded-[24px] border border-border bg-card text-card-foreground ${cardPadClass} mt-0 flex flex-col overflow-hidden shadow-[0_18px_40px_-24px_rgba(15,23,42,0.35)]`
                  : `relative h-auto max-h-full w-full max-w-full min-h-0 text-foreground mt-0 flex flex-col overflow-hidden px-1 py-2 sm:px-2 lg:h-full lg:rounded-[24px] lg:border lg:border-border lg:bg-card lg:text-card-foreground lg:p-6 xl:p-8 lg:shadow-[0_18px_40px_-24px_rgba(15,23,42,0.35)]`}
              >
                {/* ÁREA DE CONTEÚDO (enunciado + imagem + alternativas):
                    CELULAR rola por dentro (arrastar com o dedo alcança as
                    alternativas); COMPUTADOR/LIVE sem rolagem, tamanho fixo
                    e questão cabendo como aprovado. */}
                <div ref={conteudoQuestaoRef} className={`flex min-h-0 flex-1 flex-col overflow-hidden ${conteudoPbClass} ${normalDesktopVisual ? "lg:grid lg:grid-cols-[minmax(260px,38%)_minmax(0,1fr)] xl:grid-cols-[minmax(320px,42%)_minmax(0,1fr)] lg:grid-rows-[auto_minmax(0,1fr)] lg:[grid-template-areas:'enunciado_enunciado'_'imagem_respostas'] lg:gap-x-6" : ""}`}>
                  {/* Topo do cartão: selo da categoria à esquerda, contador à direita */}
                  {/* ESPACOS no celular (decisao dela 2026-12-24):
                      COM imagem: fixos — enunciado 23%, imagem 25%,
                      respostas o resto (52%) da area da questao,
                      ninguem pega pedaco do espaco do outro.
                      SEM imagem: a distribuicao e OUTRA — nao sobra
                      faixa vazia reservada; enunciado cresce para
                      32% e as respostas ficam com o resto (~68%),
                      letra maior (sem o bonus de densidade da
                      imagem). A letra se ajusta dentro de cada
                      espaco (densidade). */}
                  <div data-zona="enunciado" className={`${topoMbClass} relative flex shrink-0 flex-wrap items-start gap-2 max-lg:mb-0 ${hasVisual ? "max-lg:max-h-[23%]" : "max-lg:max-h-[32%]"} max-lg:overflow-hidden ${normalDesktopVisual ? "lg:[grid-area:enunciado]" : ""}`}>
                    <span className="group relative hidden">
                      Questão {Math.min(index + 1, questions.length)} de {questions.length}
                      {isSuperAdmin && (
                        <span className="pointer-events-none absolute left-0 top-[calc(100%+8px)] z-40 hidden max-h-64 w-[min(18rem,calc(100vw-4rem))] overflow-hidden rounded-2xl border border-amber-400/50 bg-background p-4 text-left normal-case tracking-normal shadow-2xl group-hover:block">
                          <span className="block text-xs font-bold uppercase tracking-wide text-amber-500">{index + 1}/{questions.length}</span>
                          <span className="mt-1 block break-words text-sm font-bold text-success [overflow-wrap:anywhere]">{LETTERS[q.correctIndex]}) {q.options[q.correctIndex]}</span>
                          <span className="mt-2 block break-words text-sm font-medium leading-relaxed text-foreground/90 [overflow-wrap:anywhere]">{explicacaoProfessora(q.tip) || explicacaoProfessora(q.explanation) || "Sem explicação cadastrada nesta questão."}</span>
                        </span>
                      )}
                    </span>
                    <h2 className={`order-last min-h-0 w-full min-w-0 max-w-full shrink-0 break-words [overflow-wrap:anywhere] font-extrabold text-foreground lg:order-none lg:w-auto lg:flex-1 lg:basis-0 lg:pr-2 ${stmtLeading} ${stmtClass}`}>
                      {enunciadoDireto(q.statement)}
                    </h2>
                    {/* Desktop/live: dentro do quadro fica só a categoria/tipo
                        da questão (e a imagem, quando houver). O nome do modo
                        — ex.: “Simulado completo (Prova Oficial)” — não entra
                        aqui: ocupava espaço da pergunta sem ajudar na live. */}
                    {/* Dentro do quadro: SÓ câmera/vídeo e balãozinho da
                        resposta comentada — e só DEPOIS de marcar uma
                        opção (certa ou errada). Antes de marcar, nenhum
                        dos dois aparece. Revisão/bandeira saiu daqui:
                        mora na linha de cima, perto do desligar. */}
                    {selected !== null && !verComoUsuaria && (
                    <span className="ml-auto flex shrink-0 items-center gap-2 max-lg:absolute max-lg:right-0 max-lg:top-0 max-lg:z-30 lg:ml-0">
                      {(isSuperAdmin || videoAtual) && (
                        <button type="button"
                          onClick={() => isSuperAdmin ? setVideoAdminAberto((v) => !v) : videoAtual && setVideoAberto({ url: videoAtual, titulo: q.statement })}
                          aria-label={isSuperAdmin ? (videoAtual ? "Vídeo da questão: substituir ou ver" : "Carregar vídeo da questão") : "Ver resposta em vídeo"}
                          title={isSuperAdmin ? (videoAtual ? "Vídeo postado — substituir ou ver" : "Carregar vídeo cortado da live") : "Ver resposta em vídeo"}
                          className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border transition ${videoAtual ? "border-emerald-400/70 bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/30 dark:text-emerald-300" : "border-border bg-background text-foreground hover:border-pink-400"}`}>
                          <Video className="h-5 w-5" aria-hidden="true" />
                        </button>
                      )}
                      <button type="button" onClick={() => setExplanationStage("open")} aria-label="Entenda essa questão" title="Entenda essa questão"
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-pink-400/70 bg-pink-500/15 text-pink-600 transition hover:bg-pink-500/30 dark:text-pink-300">
                        <MessageCircle className="h-5 w-5 fill-pink-500 text-pink-600 dark:fill-pink-400 dark:text-pink-300" />
                      </button>
                      <button type="button" onClick={handleFinishEarly}
                        className="hidden shrink-0 rounded-xl bg-pink-600 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-pink-700">
                        Finalizar Simulado
                      </button>
                    </span>
                    )}
                  </div>

                  {isSuperAdmin && selected !== null && videoAdminAberto && (
                    <div className={`mb-4 rounded-2xl border border-pink-300/60 bg-pink-500/5 p-3 text-sm ${normalDesktopVisual ? "lg:col-span-2" : ""}`}>
                      <p className="font-extrabold">{videoAtual ? "▶ Vídeo postado nesta questão" : "Sem vídeo nesta questão"}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">Corte da live explicando a correta: carrega aqui e a aluna vê o play ao lado da cartinha.</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-pink-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-pink-700">
                          {enviandoVideo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                          {videoAtual ? "Substituir vídeo" : "Carregar vídeo"}
                          <input type="file" accept="video/*,.mp4,.webm,.mov,.m4v" className="hidden" disabled={enviandoVideo}
                            onChange={(e) => { void carregarVideoQuestao(e.target.files?.[0]); e.target.value = ""; }} />
                        </label>
                        {videoAtual && (
                          <>
                            <button type="button" onClick={() => setVideoAberto({ url: videoAtual, titulo: q.statement })}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/70 bg-emerald-500/15 px-3 py-2 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                              <Play className="h-4 w-4" /> Ver vídeo
                            </button>
                            <button type="button" disabled={enviandoVideo} onClick={() => void removerVideoQuestao()}
                              className="rounded-xl border border-border bg-background px-3 py-2 text-xs font-extrabold text-destructive">
                              Remover
                            </button>
                          </>
                        )}
                      </div>
                      <div className="mt-2 flex gap-2">
                        <input value={linkVideo} onChange={(e) => setLinkVideo(e.target.value)}
                          placeholder="ou cole o link do vídeo (YouTube, TikTok, Instagram)"
                          className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2 text-xs" />
                        <button type="button" disabled={enviandoVideo} onClick={() => void salvarLinkVideoQuestao()}
                          className="shrink-0 rounded-xl border border-border bg-background px-3 py-2 text-xs font-extrabold">Salvar link</button>
                      </div>
                    </div>
                  )}

                  {/* Imagem da questão: no celular dentro do cartão (referência);
                      no computador na coluna da esquerda, sem duplicar na tela */}
                  <div
                    data-zona="imagem"
                    aria-hidden={!hasVisual || undefined}
                    className={tamanhoLetra === "grande"
                      ? hasVisual
                        ? `mt-1.5 flex w-full flex-none ${imgMobileClass} items-center justify-center overflow-hidden max-lg:mt-0 max-lg:max-h-[25%] max-lg:shrink lg:hidden`
                        : `hidden w-full flex-none items-center justify-center overflow-hidden`
                      : hasVisual
                        ? `mb-0 mt-3 flex w-full flex-none ${imgMobileClass} items-center justify-center overflow-hidden max-lg:mt-0 max-lg:max-h-[25%] max-lg:shrink lg:mb-0 lg:mt-0 lg:h-auto lg:min-h-0 lg:self-stretch lg:[grid-area:imagem]`
                        : `hidden w-full flex-none items-center justify-center overflow-hidden`}
                  >
                    {hasVisual ? visualQuestao : (
                      <img src="/icons/icon.svg" alt="" aria-hidden="true" className="hidden h-24 object-contain opacity-25 lg:block" />
                    )}
                  </div>

                  {/* Options — botões de vidro bem espaçados */}
                  {/* mt-[21px] fixo = faixinha reservada da pílula da
                      categoria (18px) + respiro. Nunca encolhe com a
                      densidade: a pílula mora NESSA faixa, entre o
                      enunciado/imagem e a alternativa A, sem cobrir
                      escrita nenhuma. No Grande as alternativas
                      flex-1 absorvem; o medidor de densidade enxerga
                      a faixa e ajusta a letra se precisar. */}
                  <div ref={opcoesQuestaoRef} data-zona="respostas" className={`${optGapClass} relative mt-[21px] flex min-h-0 flex-1 flex-col lg:min-h-0 ${tamanhoLetra === "grande" ? "lg:flex-1 lg:justify-between" : "lg:flex-none lg:justify-start"} ${normalDesktopVisual ? "lg:[grid-area:respostas] lg:self-start" : ""}`}>
                    {/* Categoria em pílula rosinha no meio da faixinha
                        reservada, logo acima da alternativa A. Fundo
                        quase sólido: não há letra atrás para preservar,
                        então ela lê limpa nos dois temas. */}
                    <span
                      title={(() => { const m = materialDaQuestao(q); return m ? MATERIAL_ESTUDO_LABELS[m] : "Sem classificação"; })()}
                      className="pointer-events-none absolute -top-[20px] left-1/2 z-20 inline-flex h-[18px] max-w-[70%] -translate-x-1/2 items-center truncate rounded-full border border-pink-300/70 bg-pink-100/95 px-2.5 text-[10px] font-extrabold leading-none text-pink-700 shadow-sm dark:border-pink-400/50 dark:bg-pink-500/25 dark:text-pink-100 lg:text-[11px]"
                    >
                      <span className="truncate">{(() => { const m = materialDaQuestao(q); return m ? MATERIAL_ESTUDO_LABELS[m] : "Sem classificação"; })()}</span>
                    </span>
                    {q.options.map((opt, i) => {
                      const isSel = selected === i;
                      const isCorrect = i === q.correctIndex;
                      const reveal = selected !== null && !verComoUsuaria;
                      const state = !reveal
                        ? "idle"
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
                          aria-pressed={isSel}
                          className={`flex ${optMinHClass} max-lg:min-h-0 max-lg:flex-1 lg:min-h-0 lg:shrink ${tamanhoLetra === "grande" ? "lg:flex-1" : "lg:flex-none"} w-full text-left ${optPadClass} rounded-[18px] lg:rounded-[16px] border-[1.5px] transition-colors duration-150 flex items-center ${densidade >= 6 ? "gap-2" : densidade >= 4 ? "gap-2.5" : "gap-3 md:gap-3.5"} shadow-none ${
                            state === "correct"
                              ? "border-[#22c55e] bg-[#dcfce7] text-[#052e16]"
                              : state === "wrong"
                                ? "border-[#f87171] bg-[#fee2e2] text-[#450a0a]"
                                : state === "muted"
                                  ? "border-border bg-muted/60 text-foreground"
                                  : "border-[#eadfe9] bg-background text-foreground hover:border-pink-400 hover:bg-primary/10"
                          } ${isSel ? "ring-1 ring-pink-500" : ""} ${selected === null ? "cursor-pointer" : "cursor-default"}`}
                        >
                          <div
                            className={`shrink-0 ${letraClass} rounded-full lg:rounded-[10px] flex items-center justify-center font-extrabold border ${
                              state === "correct"
                                ? "bg-[#16a34a] text-[#ffffff] border-[#16a34a]"
                                : state === "wrong"
                                  ? "bg-[#e11d48] text-[#ffffff] border-[#e11d48]"
                                  : isSel
                                  ? "bg-pink-600 border-pink-600 text-white"
                                  : "bg-muted border-muted text-foreground"
                            }`}
                          >
                            {LETTERS[i]}
                          </div>
                          <span className={`min-w-0 flex-1 break-words [overflow-wrap:anywhere] font-bold ${optLeading} ${optClass} ${optImgClass}`}>
                            {!questaoQuatroPlacas && q.option_images?.[i] && <OptionImage src={q.option_images[i]!} />}
                            {questaoQuatroPlacas && !reveal ? `Placa ${LETTERS[i]}` : opt}
                          </span>
                          {state === "correct" && <Check className="mt-1 h-5 w-5 shrink-0 text-[#15803d]" aria-hidden="true" />}
                          {state === "wrong" && <X className="mt-1 h-5 w-5 shrink-0 text-[#b91c1c]" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>

                </div>


                {/* Explicação flutuante NO MEIO do cartão, sobre as alternativas
                    A-D, sem ultrapassar as bordas (recorte da live). X fecha e
                    revela o verde/vermelho; o botão abre o porquê ali mesmo. */}
                {videoAberto && (
                  <VideoQuestaoModal video={videoAberto} onClose={() => setVideoAberto(null)} />
                )}
                {selected !== null && !verComoUsuaria && selected === q.correctIndex && explanationStage !== "hidden" && (
                  <Confetes key={`confetes-${index}`} />
                )}
                {selected !== null && !verComoUsuaria && explanationStage !== "hidden" && (
                  <ExplicacaoFlutuante
                    q={q}
                    selected={selected}
                    stage={explanationStage}
                    onOpen={() => setExplanationStage("open")}
                    onClose={() => setExplanationStage("hidden")}
                  />
                )}

                {tamanhoLetra === "normal" && (
                <div className="mt-4 hidden shrink-0 items-center gap-3 lg:flex">
                  <button type="button" onClick={goPrev} disabled={index <= 0}
                    className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded-full border border-border bg-background px-5 text-sm font-extrabold text-foreground transition hover:border-pink-400 disabled:opacity-40">
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Anterior
                  </button>
                  <button type="button" onClick={next} disabled={selected === null}
                    className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-pink-600 px-5 text-sm font-extrabold text-white shadow-sm transition hover:bg-pink-700 disabled:opacity-50">
                    {index + 1 >= questions.length ? "Ver resultado" : "Responder"} <Check className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                )}
                {/* Ações da questão — só setinhas ‹ ›, sem Anterior/Próxima
                    escritos; revisão virou ícone no topo do cartão. */}
                <div className="mt-1 flex shrink-0 items-center justify-between lg:hidden">
                  <button
                    type="button"
                    onClick={goPrev}
                    disabled={index <= 0}
                    aria-label="Questão anterior"
                    title="Questão anterior (seta ← do teclado)"
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-border bg-background text-foreground transition disabled:opacity-40"
                  >
                    <ChevronLeft className="h-8 w-8" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={next}
                    disabled={selected === null}
                    aria-label={index + 1 >= questions.length ? "Ver resultado" : "Próxima questão"}
                    title={index + 1 >= questions.length ? "Ver resultado (seta → do teclado)" : "Próxima questão (seta → do teclado)"}
                    className={`grid h-12 shrink-0 place-items-center rounded-full bg-[#E61C6E] text-white shadow-sm transition disabled:opacity-50 ${index + 1 >= questions.length ? "px-6 text-base font-extrabold" : "w-20"}`}
                  >
                    {index + 1 >= questions.length ? "Ver resultado" : <ChevronRight className="h-8 w-8" aria-hidden="true" />}
                  </button>
                </div>
              </motion.div>
            </AnimatePresence>
          </main>
          {tamanhoLetra === "normal" && (
          <aside className="hidden min-h-0 min-w-0 flex-col rounded-[24px] border border-border bg-card p-4 text-card-foreground shadow-[0_18px_40px_-24px_rgba(15,23,42,0.35)] lg:flex xl:p-5" aria-label="Painel de navegação do simulado">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">Tempo</p>
                <p className="text-lg font-black tabular-nums">{String(Math.floor(elapsed / 60)).padStart(2, "0")}:{String(elapsed % 60).padStart(2, "0")}</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">Questão</p>
                <p className="text-lg font-black tabular-nums">{Math.min(index + 1, questions.length)} <span className="text-sm font-bold text-muted-foreground">/ {questions.length}</span></p>
              </div>
            </div>
            <p className="mb-2 mt-4 text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">Navegação</p>
            <div className="grid grid-cols-5 gap-2">
              {questions.map((questaoNav, i) => {
                const resp = i === index && selected !== null ? selected : answers[i];
                const respondida = resp !== null && resp !== undefined;
                const acertou = respondida && resp === questaoNav.correctIndex;
                const atual = i === index;
                const clicarNumeroNormal = () => {
                  if (!isSuperAdmin) { goToQuestion(i); return; }
                  const agora = Date.now();
                  const ultimo = ultimoCliqueNormalRef.current;
                  if (ultimo && ultimo.indice === i && agora - ultimo.quando <= 400) {
                    ultimoCliqueNormalRef.current = null;
                    setBalaoNormal(i);
                    goToQuestion(i);
                    return;
                  }
                  ultimoCliqueNormalRef.current = { indice: i, quando: agora };
                  setBalaoNormal(i);
                };
                return (
                  <button key={i} type="button" onClick={clicarNumeroNormal}
                    aria-label={`Questão ${i + 1}${atual ? " (atual)" : !respondida ? " (falta)" : isSuperAdmin ? (acertou ? " (acertou)" : " (errou)") : " (respondida)"}`}
                    aria-current={atual || undefined}
                    className={`relative grid h-10 place-items-center rounded-[10px] border text-sm font-extrabold tabular-nums transition ${atual ? "border-pink-600 bg-pink-600 text-white" : !respondida ? "border-border bg-muted/50 text-muted-foreground hover:border-pink-400 hover:text-foreground" : !isSuperAdmin ? "border-pink-400/60 bg-pink-500/15 text-pink-700 dark:text-pink-300" : acertou ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "border-rose-500/60 bg-rose-500/15 text-rose-700 dark:text-rose-300"}`}>
                    {i + 1}
                    {marked.includes(i) && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
            {isSuperAdmin && balaoNormal !== null && questions[balaoNormal] && (
              <div className="mt-3 rounded-2xl border border-amber-400/50 bg-background p-3 text-left">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-amber-500">Questão {balaoNormal + 1} · resposta</p>
                <p className="mt-1 break-words text-sm font-bold text-success [overflow-wrap:anywhere]">{LETTERS[questions[balaoNormal].correctIndex]}) {questions[balaoNormal].options[questions[balaoNormal].correctIndex]}</p>
                <p className="mt-1 break-words text-xs font-medium leading-relaxed text-foreground/90 [overflow-wrap:anywhere]">{explicacaoProfessora(questions[balaoNormal].tip) || explicacaoProfessora(questions[balaoNormal].explanation) || "Sem explicação cadastrada nesta questão."}</p>
                <p className="mt-1 text-[11px] font-semibold text-muted-foreground">2 cliques no número volta para a questão.</p>
              </div>
            )}
            <div className={`mt-4 grid gap-1 text-center text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground ${isSuperAdmin ? "grid-cols-4" : "grid-cols-3"}`}>
              {isSuperAdmin ? (<>
              <span><span className="mx-auto mb-1 block h-2 w-2 rounded-full bg-emerald-500" />Acertou</span>
              <span><span className="mx-auto mb-1 block h-2 w-2 rounded-full bg-rose-500" />Errou</span>
              </>) : (
              <span><span className="mx-auto mb-1 block h-2 w-2 rounded-full bg-pink-400" />Respondida</span>
              )}
              <span><span className="mx-auto mb-1 block h-2 w-2 rounded-full bg-pink-600" />Atual</span>
              <span><span className="mx-auto mb-1 block h-2 w-2 rounded-full bg-muted-foreground/50" />Falta</span>
            </div>
          </aside>
          )}
          {/* Gabarito lateral de 360px, só live/super admin, com
              ou sem imagem: questão + opções crescem até encostar nele.
              Usuária não renderiza esta coluna. */}
          {gabaritoLateralMinimo && (
          <aside className="hidden min-h-0 min-w-0 lg:block" aria-label="Gabarito lateral da live">
            <QuestionNavigation
              questions={questions}
              answers={answers}
              currentIndex={index}
              currentSelected={selected}
              marked={marked}
              onNavigate={goToQuestion}
              showGabaritoHover={isSuperAdmin}
              compacto
            />
          </aside>
          )}
        </div>
        {mostrarPainelNumeros && !desktopOuZoom && (
        <div className="mt-2 shrink-0 lg:hidden">
          <button
            type="button"
            onClick={() => setShowGrade((v) => !v)}
            aria-expanded={showGrade}
            className="flex w-full items-center justify-between gap-2 rounded-2xl border border-border bg-card px-4 py-2 text-left text-xs font-bold text-card-foreground shadow-sm"
          >
            <span>
              Ver grade de questões ({Math.min(index + 1, questions.length)}/{questions.length} · {respondidas} respondidas, {marked.length} revisão)
            </span>
            {showGrade ? <ChevronUp className="h-5 w-5 shrink-0" aria-hidden="true" /> : <ChevronDown className="h-5 w-5 shrink-0" aria-hidden="true" />}
          </button>
          {showGrade && (
            <div className="mt-2">
              <QuestionNavigation
                questions={questions}
                answers={answers}
                currentIndex={index}
                marked={marked}
                currentSelected={selected}
                onNavigate={goToQuestion}
                showGabaritoHover={isSuperAdmin}
              />
            </div>
          )}
        </div>
        )}
        </>
      ) : (
        <AnimatePresence>
          <ResultScreen
            questions={questions}
            answers={answers}
            score={score}
            elapsed={elapsed}
            concluidos={concluidos}
            onRestart={restart}
            turboRestantes={mode === "revisao-turbo" ? erradasPendentesTurbo().length : null}
          />
        </AnimatePresence>
      )}
      {/* Convite ao pré-teste: simulado geral de 30 com 25+ acertos */}
      {showResult &&
        !acesso.carregando && acesso.preTeste &&
        questions.length === 30 &&
        score >= 25 &&
        (!mode || mode === "completo" || mode === "prova-real") && (
          <PreTesteConvitePopup score={score} total={questions.length} />
        )}
      <SwitchSimuladoDialog
        open={switchOpen}
        pendingLabel={simModeLabel(pendingMode)}
        currentLabel={simModeLabel(mode)}
        onContinue={continueCurrent}
        onFinishNew={finishAndStartNew}
      />
    </div>
  );
}

function SwitchSimuladoDialog({
  open,
  pendingLabel,
  currentLabel,
  onContinue,
  onFinishNew,
}: {
  open: boolean;
  pendingLabel: string;
  currentLabel: string;
  onContinue: () => void;
  onFinishNew: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onContinue(); }}>
      <DialogContent className="sm:max-w-md glass border-border/40">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">Simulado em andamento</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground leading-relaxed">
            Você tem um simulado em andamento ({currentLabel}). Deseja continuar ou finalizar e começar um novo ({pendingLabel})?
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 pt-2">
          <button
            type="button"
            onClick={onContinue}
            className="w-full h-11 rounded-xl font-bold gradient-primary text-primary-foreground shadow-glow"
          >
            Continuar o atual
          </button>
          <button
            type="button"
            onClick={onFinishNew}
            className="w-full h-11 rounded-xl font-medium border border-border bg-secondary/50 hover:bg-secondary"
          >
            Finalizar e começar o novo
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function VideoQuestaoModal({ video, onClose }: { video: { url: string; titulo: string }; onClose: () => void }) {
  const player = embedVideoQuestao(video.url);
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-3" role="dialog" aria-label="Resposta em vídeo" onClick={onClose}>
      <div className="w-full max-w-lg rounded-3xl border border-border bg-card p-4 text-card-foreground shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex shrink-0 items-start justify-between gap-3">
          <p className="flex items-center gap-2 text-base font-black"><Play className="h-5 w-5 fill-emerald-500 text-emerald-600" /> Resposta em vídeo</p>
          <button type="button" onClick={onClose} aria-label="Fechar vídeo" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border bg-secondary transition hover:bg-accent">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{video.titulo}</p>
        <div className="mt-3 overflow-hidden rounded-2xl bg-black">
          {player.tipo === "arquivo" ? (
            <video src={player.src} controls muted autoPlay playsInline className="max-h-[65dvh] w-full" />
          ) : player.tipo === "iframe" ? (
            <iframe src={player.src} title="Vídeo de explicação da questão" className="aspect-video w-full" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
          ) : (
            <a href={player.src} target="_blank" rel="noreferrer" className="block px-4 py-10 text-center text-sm font-bold text-white underline">Abrir o vídeo</a>
          )}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Som começa fechado — toque no alto-falante do vídeo para ouvir.</p>
      </div>
    </div>
  );
}

function QuestionNavigation({
  questions,
  answers,
  currentIndex,
  currentSelected = null,
  marked = [],
  onNavigate,
  showGabaritoHover = false,
  compacto = false,
}: {
  questions: Question[];
  answers: (number | null)[];
  currentIndex: number;
  currentSelected?: number | null;
  marked?: number[];
  onNavigate: (target: number) => void;
  /** Só super admin (live): passar o mouse mostra gabarito + explicação simples. */
  showGabaritoHover?: boolean;
  /** Coluna lateral da live (360px): linhas juntas, respiro mínimo entre botões, sem esticar para preencher a altura; espaço ganho vai para o comentário. */
  compacto?: boolean;
}) {
  const respondidas = questions.filter((_, i) => answers[i] !== null && answers[i] !== undefined).length;
  const [balao, setBalao] = useState<number | null>(null);
  const respostaDe = (i: number) => (i === currentIndex && currentSelected !== null ? currentSelected : answers[i]);
  const podeVerBalao = (i: number) => showGabaritoHover || (respostaDe(i) !== null && respostaDe(i) !== undefined);
  const questaoBalao = balao !== null && podeVerBalao(balao) ? questions[balao] : null;
  // 1 clique no número: mostra resposta/dica no quadradinho embaixo,
  // sem sair da questão atual. 2 cliques no MESMO número (até 400ms):
  // volta para aquela questão, mantendo a dica aberta. Cliques em
  // números diferentes nunca viram navegação.
  const ultimoCliqueRef = useRef<{ indice: number; quando: number } | null>(null);
  const clicarNumero = (questionIndex: number) => {
    const agora = Date.now();
    const ultimo = ultimoCliqueRef.current;
    if (ultimo && ultimo.indice === questionIndex && agora - ultimo.quando <= 400) {
      ultimoCliqueRef.current = null;
      if (podeVerBalao(questionIndex)) setBalao(questionIndex);
      onNavigate(questionIndex);
      return;
    }
    ultimoCliqueRef.current = { indice: questionIndex, quando: agora };
    setBalao(podeVerBalao(questionIndex) ? questionIndex : null);
  };
  return (
    <section className={`flex h-full min-h-0 flex-col overflow-hidden rounded-[24px] border border-border bg-card text-card-foreground shadow-[0_18px_40px_-24px_rgba(15,23,42,0.35)] ${compacto ? "p-3" : "p-3.5"}`}>
      <div className="shrink-0">
        <p className={compacto ? "mb-2 text-sm font-black" : "mb-3 text-sm font-black"}>{compacto ? `Gabarito · ${questions.length}` : `Painel de Navegação (${questions.length} Questões)`}</p>
        <div className={compacto ? "grid auto-rows-[44px] grid-cols-5 gap-1" : "grid grid-cols-6 gap-2"}>
          {questions.map((question, questionIndex) => {
            const isCurrent = questionIndex === currentIndex;
            const answer = answers[questionIndex];
            const isAnswered = answer !== null && answer !== undefined;
            const isCorrect = isAnswered && answer === question.correctIndex;
            const status = isCurrent
              ? "Atual"
              : !isAnswered
                ? "Falta"
                : isCorrect
                  ? "Acertou"
                  : "Errou";
            const isMarked = marked.includes(questionIndex);
            const statusClass = isCurrent
              ? "border-pink-600 bg-pink-600 text-white ring-2 ring-pink-300"
              : isAnswered
                ? isCorrect
                  ? "border-transparent bg-[#22c55e] text-white"
                  : "border-transparent bg-[#e11d48] text-white"
                : isMarked
                  ? "border-amber-400 bg-amber-100 text-amber-900 dark:bg-amber-400/20 dark:text-amber-200"
                  : "border-border bg-background text-foreground hover:border-pink-400";

            const btn = (
              <button
                key={question.id}
                type="button"
                onClick={() => clicarNumero(questionIndex)}
                aria-label={`Questão ${questionIndex + 1}: ${status}${isMarked ? ", marcada para revisão" : ""}. Um clique mostra a dica, dois cliques voltam para esta questão`}
                aria-current={isCurrent ? "step" : undefined}
                className={`relative w-full rounded-[10px] border font-bold transition ${compacto ? "h-11 text-base" : "aspect-square min-h-10 text-sm"} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${statusClass}`}
              >
                {questionIndex + 1}
                {isMarked && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-white bg-amber-400" aria-hidden="true" />}
              </button>
            );
            return btn;
          })}
        </div>
      </div>

      {/* Gabarito ESTÁTICO dentro do quadrado/painel dos números: área
          reservada no fluxo do painel (não flutua, não cobre números nem
          rodapé, não vaza do palco e não arrasta a tela da live). A
          caixinha é curta e a rolagem é só dentro dela. */}
      <div
        className={`flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-hidden rounded-2xl border-2 border-pink-400/60 bg-card text-left [overflow-wrap:anywhere] ${compacto ? "mt-2 p-3" : "mt-3 min-h-[132px] max-h-[300px] p-3.5"}`}
        role={questaoBalao && balao !== null ? "dialog" : undefined}
        aria-label={questaoBalao && balao !== null ? `Resposta comentada da questão ${balao + 1}` : undefined}
      >
        {questaoBalao && balao !== null ? (
          <>
            <div className="flex min-w-0 shrink-0 items-start justify-between gap-2">
              <p className="min-w-0 break-words text-xs font-black uppercase tracking-wide text-pink-600 [overflow-wrap:anywhere] dark:text-pink-300">{balao + 1}/{questions.length}</p>
              <button type="button" onClick={() => setBalao(null)} aria-label="Fechar explicação" className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-border bg-background"><X className="h-4 w-4" /></button>
            </div>
            <div className="min-h-0 min-w-0 max-w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-contain break-words pr-1 [overflow-wrap:anywhere]">
              <BalaoSeguro rotulo="resposta comentada">
                {indiceCorretoSeguro(questaoBalao) >= 0 ? (
                  <p className="mt-1.5 text-sm font-black text-success">✅ {LETTERS[indiceCorretoSeguro(questaoBalao)]}) {opcoesSeguras(questaoBalao)[indiceCorretoSeguro(questaoBalao)]}</p>
                ) : (
                  <p className="mt-1.5 text-sm font-black text-amber-600 dark:text-amber-300">⚠️ Gabarito não cadastrado nesta questão.</p>
                )}
                {(textoSeguro(questaoBalao.tip) || explicacaoDaQuestao(questaoBalao)) ? (
                  <TextoPopular texto={explicacaoProfessora(textoSeguro(questaoBalao.tip) || explicacaoDaQuestao(questaoBalao))} className="mt-2 text-sm font-medium leading-relaxed text-foreground" />
                ) : (
                  <p className="mt-2 rounded-xl bg-muted/60 px-3 py-2 text-xs font-semibold text-muted-foreground">Esta questão ainda não tem explicação cadastrada — por isso o balão veio vazio, sem erro.</p>
                )}
                {textoSeguro(questaoBalao.memoryHook) && <p className="mt-2 text-xs font-semibold text-muted-foreground">🧠 {popularSeguro(questaoBalao.memoryHook)}</p>}
                {textoSeguro(questaoBalao.legalBase) && <p className="mt-2 text-xs text-muted-foreground"><span className="font-bold text-foreground">Onde está na lei: </span>{popularSeguro(questaoBalao.legalBase)}</p>}
              </BalaoSeguro>
            </div>
          </>
        ) : compacto ? (
          // Desktop/live: sem clique, caixinha limpa e sem escrita.
          // Gabarito/dica só aparecem quando ela clica num número.
          <span className="sr-only">Clique num número para ver a resposta e a explicação.</span>
        ) : (
          <p className="text-xs font-semibold text-muted-foreground">Clique num número para ver aqui a resposta e a explicação.</p>
        )}
      </div>

      <div className={`flex shrink-0 flex-wrap gap-x-3 gap-y-1 border-t border-border font-semibold text-muted-foreground ${compacto ? "mt-2 pt-2 text-xs" : "mt-4 pt-3 text-xs"}`}>
        <span>✓ {respondidas} Respondidas</span>
        <span>⚑ {marked.length} Revisão</span>
        <span>◷ {Math.max(0, questions.length - respondidas)} Pendentes</span>
      </div>
      {!compacto && (
      <div className="mt-2 flex shrink-0 flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#22c55e]" /> Acertou</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#e11d48]" /> Errou</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-pink-600" /> Atual</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Revisão</span>
      </div>
      )}
    </section>
  );
}


function ExplicacaoFlutuante({ q, selected, stage, onOpen, onClose }: {
  q: Question;
  selected: number;
  stage: "prompt" | "open";
  onOpen: () => void;
  onClose: () => void;
}) {
  const correct = selected === q.correctIndex;
  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-3 md:p-6">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        role="dialog"
        aria-label={correct ? "Parabéns, você acertou" : "Você errou"}
        className="pointer-events-auto flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-3xl border-2 border-pink-400/60 bg-card p-4 text-center text-card-foreground shadow-2xl md:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-pink-400 to-fuchsia-600 text-2xl shadow-glow" aria-hidden="true">
            {correct ? "🥳" : "😢"}
            <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-warning text-[11px] font-black text-black">?</span>
          </span>
          <p className="min-w-0 flex-1 pt-2 text-base font-black leading-snug text-foreground md:text-lg">
            {correct ? "Parabéns, você acertou! 🎉" : "Você errou 😢"}
          </p>
          <button type="button" onClick={onClose} aria-label="Fechar explicação"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border bg-secondary text-foreground transition hover:bg-accent">
            <X className="h-4 w-4" />
          </button>
        </div>

        {stage === "prompt" ? (
          <>
            <p className="mt-2 text-sm font-medium text-foreground">
              {correct
                ? "Quer ver por que você acertou, bem simples?"
                : "Quer ver por que você errou, bem simples?"}
            </p>
            <button type="button" onClick={onOpen}
              className="mt-3 w-full rounded-xl gradient-primary py-2.5 text-sm font-bold text-primary-foreground shadow-glow">
              {correct ? "Veja por que você acertou" : "Veja por que você errou"}
            </button>
          </>
        ) : (
          <div className="mt-3 min-h-0 overflow-y-auto overscroll-contain pr-1 text-left">
            <p className="mb-2 flex items-center gap-2 text-base font-black text-foreground">
              <MessageCircle className="h-5 w-5 shrink-0 fill-pink-500 text-pink-600" /> Entenda essa questão
            </p>
            <BalaoSeguro rotulo="resposta comentada"><DetailedFeedback q={q} selected={selected} /></BalaoSeguro>
            <button type="button" onClick={onClose}
              className="mt-4 w-full rounded-xl gradient-primary py-2.5 text-sm font-bold text-primary-foreground shadow-glow">
              Entendi, voltar para a questão
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
}

function Confetes() {
  const pecas = Array.from({ length: 42 }, (_, i) => i);
  const cores = ["#ec4899", "#22c55e", "#eab308", "#38bdf8", "#a855f7", "#ffffff"];
  return (
    <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden rounded-[24px]" aria-hidden="true">
      {pecas.map((i) => (
        <motion.span key={i}
          initial={{ y: -30, left: `${(i * 37) % 100}%`, opacity: 1, rotate: 0 }}
          animate={{ y: 640, opacity: [1, 1, 0], rotate: 540 + i * 20 }}
          transition={{ duration: 1.8 + (i % 7) * 0.18, delay: (i % 10) * 0.05, ease: "easeIn" }}
          className="absolute top-0 block h-2.5 w-1.5 rounded-sm"
          style={{ backgroundColor: cores[i % cores.length] }} />
      ))}
    </div>
  );
}

// Explicação em linguagem popular: termo difícil do CTB com o significado
// entre parênteses e parágrafos curtos, para a leitura fluir.
function TextoPopular({ texto, className }: { texto: string | null | undefined; className?: string }) {
  let paragrafos: string[] = [];
  try { paragrafos = paragrafosPopulares(textoSeguro(texto)); } catch { paragrafos = textoSeguro(texto) ? [textoSeguro(texto)] : []; }
  return (
    <div className={`min-w-0 max-w-full break-words [overflow-wrap:anywhere] ${className ?? ""}`}>
      {paragrafos.map((paragrafo, i) => (
        <p key={i} className={i > 0 ? "mt-2" : undefined}>{paragrafo}</p>
      ))}
    </div>
  );
}

function PensaAssim({ q }: { q: Question }) {
  return (
    <div className="mt-3 min-w-0 max-w-full overflow-hidden rounded-xl border border-border/60 bg-background/40 p-3 break-words [overflow-wrap:anywhere]">
      <p className={`text-[11px] uppercase tracking-widest font-bold mb-1 text-primary`}>
        🚗 Agora que entendemos, imagina o seguinte
      </p>
      <p className="text-[15px] font-medium leading-relaxed text-foreground">
        {(() => { try { return analogiaDoDiaADia({ statement: textoSeguro(q?.statement), explanation: explicacaoDaQuestao(q), category: textoSeguro(q?.category) || "legislacao" }); } catch { return "Pensa na regra com calma: a alternativa certa é a que a lei manda, não a que parece mais fácil."; } })()}
      </p>
    </div>
  );
}

function DetailedFeedback({
  q,
  selected,
}: {
  q: Question;
  selected: number;
}) {
  const indiceCorreto = indiceCorretoSeguro(q);
  const correct = indiceCorreto >= 0 && selected === indiceCorreto;
  const explicacao = explicacaoDaQuestao(q);
  const palavra = (() => { try { return palavraDificilDaQuestao(textoSeguro(q?.statement)); } catch { return null; } })();
  const videoUrl = textoSeguro(q?.video_url);
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`min-w-0 max-w-full overflow-hidden break-words p-3 [overflow-wrap:anywhere] md:p-4 rounded-2xl border ${
        correct
          ? "border-success/30 bg-success/5"
          : "border-destructive/30 bg-destructive/5"
      }`}
    >
      <p className="text-sm font-semibold mb-2 flex items-center gap-2">
        <Lightbulb className="h-4 w-4 text-warning" />
        {correct ? "Vamos simplificar? Você acertou — vou te mostrar o porquê, bem devagar:" : "Vamos simplificar? Você errou, sem problema — vou te mostrar o porquê, bem devagar:"}
      </p>

      {indiceCorreto >= 0 ? (
        <p className="text-sm font-medium mb-2">
          ✅ A resposta certa é:{" "}
          <span className="text-success font-bold">{LETTERS[indiceCorreto]}) {opcoesSeguras(q)[indiceCorreto]}</span>
        </p>
      ) : (
        <p className="text-sm font-bold mb-2 text-amber-600 dark:text-amber-300">⚠️ Gabarito não cadastrado nesta questão.</p>
      )}

      {palavra && (
        <p className="mb-3 rounded-xl border border-pink-300/50 bg-pink-500/10 p-3 text-[15px] font-medium leading-relaxed text-foreground">
          💡 Primeiro, vamos entender a palavra “{palavra.palavra}”: {palavra.querDizer}.
        </p>
      )}
      {explicacao ? (
        <TextoPopular texto={explicacao} className="text-[15px] font-medium text-foreground leading-relaxed" />
      ) : (
        <p className="rounded-xl bg-muted/60 px-3 py-2 text-sm font-semibold text-muted-foreground">Esta questão ainda não tem explicação cadastrada — por isso a caixinha veio sem o porquê, sem erro.</p>
      )}
      <PensaAssim q={q} />
      {/^https:\/\//i.test(videoUrl) && (
        <div className="mt-3">
          <VideoExplainerButton url={videoUrl} />
        </div>
      )}

      {q.legalBase && (
        <p className="text-xs mt-3 flex items-start gap-2 text-muted-foreground">
          <Scale className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>
            <span className="font-semibold text-foreground">Onde está na lei: </span>
            {popularSeguro(q.legalBase)}
          </span>
        </p>
      )}

      {q.commonMistake && (
        <p className="text-xs mt-2 flex items-start gap-2 text-destructive">
          <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>
            <span className="font-semibold">Cuidado com a pegadinha: </span>
            {popularSeguro(q.commonMistake)}
          </span>
        </p>
      )}

      <div className="mt-3 min-w-0 max-w-full overflow-hidden rounded-xl border border-pink-accent/30 bg-pink-accent/10 p-3 break-words [overflow-wrap:anywhere]">
        <p className="text-[11px] uppercase tracking-widest text-pink-accent font-bold flex items-center gap-1.5 mb-1">
          <Brain className="h-3.5 w-3.5" /> Macete Fora da Caixinha
        </p>
        <p className="text-[15px] font-medium text-foreground leading-relaxed">
          {popularSeguro(getMemoryHook(q))}
        </p>
      </div>
    </motion.div>
  );
}

function ModePicker({ onPick, onBack, onPlacas, isSuperAdmin = false }: { onPick: (m: SimMode) => void; onBack?: () => void; onPlacas?: () => void; isSuperAdmin?: boolean }) {
  const [uf, setUf] = useState<EstadoUF>("MG");
  // Navegação exata pelos 9 materiais dela, com contagem real do banco
  // único (mesma questão do Geral, sem duplicar). Placas/quiz e Geral
  // continuam nos cartões acima.
  const contagem = useMemo(() => contarMateriais(getQuestionBank()), []);
  // Zere Suas Erradas: quantas erradas a pessoa tem guardadas agora.
  const turboPendentes = useMemo(() => erradasPendentesTurbo().length, []);
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:py-10">
      <div className="flex items-center justify-between mb-6 gap-3">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Continuar o atual
          </button>
        ) : (
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar
        </Link>
        )}
        <p className="text-xs uppercase tracking-widest text-primary-glow font-semibold">
          Simulado Inteligente
        </p>
      </div>

      <h1 className="text-2xl md:text-3xl font-display font-bold text-center">
        Escolha o tipo de simulado
      </h1>
      <p className="text-sm text-muted-foreground text-center mt-1 mb-6">
        Formato oficial, treino inteligente ou por matéria.
      </p>

      <button
        onClick={() => onPick("completo")}
        className="w-full text-left rounded-2xl border border-primary/40 bg-primary/10 p-5 shadow-glow hover:bg-primary/15 transition-colors"
      >
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-primary/20 flex items-center justify-center shrink-0">
            <Sparkles className="h-5 w-5 text-primary-glow" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[10px] uppercase tracking-widest text-primary-glow font-bold">
              Recomendado · Prova Oficial / Espelho
            </p>
            <p className="font-display font-bold text-lg">Iniciar Simulado</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              30 questões como no DETRAN. 20 acertos para passar.
            </p>
          </div>
          <ArrowRight className="h-5 w-5 text-primary-glow mt-2 shrink-0" />
        </div>
      </button>

      <button
        onClick={() => onPick("adaptativo")}
        className="w-full text-left rounded-2xl border border-primary/40 bg-primary/10 p-5 shadow-glow hover:bg-primary/15 transition-colors mt-3"
      >
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-primary/20 flex items-center justify-center shrink-0">
            <Brain className="h-5 w-5 text-primary-glow" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[10px] uppercase tracking-widest text-primary-glow font-bold">
              Treino · Diferencial CNH Fora da Caixinha
            </p>
            <p className="font-display font-bold text-lg">Simulado Inteligente (Adaptativo)</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              30 questões que perseguem seu ponto fraco até você dominar.
            </p>
          </div>
          <ArrowRight className="h-5 w-5 text-primary-glow mt-2 shrink-0" />
        </div>
      </button>

      <button
        onClick={() => onPick("revisao-turbo")}
        className="w-full text-left rounded-2xl border border-amber-400/50 bg-amber-400/10 p-5 hover:bg-amber-400/15 transition-colors mt-3"
      >
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-400/20 flex items-center justify-center shrink-0">
            <Zap className="h-5 w-5 text-amber-500" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[10px] uppercase tracking-widest text-amber-600 font-bold">Jogo · Zere a sua lista</p>
            <p className="font-display font-bold text-lg">Zere Suas Erradas</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {turboPendentes === 0
                ? "Sua lista está limpa: nenhuma errada guardada. Errou num simulado, entra aqui; acertou, sai."
                : turboPendentes > 30
                  ? `Você tem ${turboPendentes} erradas guardadas — joga 30 por vez. Acertou sai da lista, errou continua.`
                  : `Você tem ${turboPendentes} errada${turboPendentes > 1 ? "s" : ""} guardada${turboPendentes > 1 ? "s" : ""} — joga só ${turboPendentes > 1 ? "essas" : "essa"}. Acertou sai da lista, errou continua.`}
            </p>
          </div>
          <ArrowRight className="h-5 w-5 text-amber-500 mt-2 shrink-0" />
        </div>
      </button>

      <div className="mt-6">
        <p className="text-xs uppercase tracking-widest text-muted-foreground font-semibold flex items-center gap-1.5 mb-1">
          🌎 Ou treine por estado
        </p>
        <p className="text-xs text-muted-foreground mb-3">
          As 30 questões do simulado estadual. 20 acertos para passar.
        </p>
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={uf}
            onChange={(e) => setUf(e.target.value as EstadoUF)}
            aria-label="Escolha o estado"
            className="h-11 flex-1 rounded-2xl border border-border bg-background px-3 text-sm font-medium"
          >
            {ESTADOS_UF.map((u) => (
              <option key={u} value={u}>
                {u} — {ESTADO_NOME[u]}
              </option>
            ))}
          </select>
          <button
            onClick={() => onPick(`estado-${uf}`)}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow hover:bg-primary/90 transition-colors"
          >
            Iniciar simulado de {ESTADO_NOME[uf]}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-2">
        <Link to="/mais-caem" className="text-left rounded-2xl border border-primary/40 bg-primary/10 p-4 hover:bg-primary/15 transition-colors">
          <div className="text-2xl mb-1">🔥</div>
          <p className="text-sm font-semibold leading-tight">Questões que mais caem</p>
        </Link>
        <button type="button" onClick={onPlacas} className="text-left rounded-2xl border border-primary/40 bg-primary/10 p-4 hover:bg-primary/15 transition-colors">
          <div className="text-2xl mb-1">🚸</div>
          <p className="text-sm font-semibold leading-tight">Placas</p>
          <p className="text-xs text-muted-foreground mt-0.5">Estudar, quiz de 4, quiz de 1 e misto — tudo aqui</p>
        </button>
      </div>

      <div className="mt-6">
        <p className="text-xs uppercase tracking-widest text-muted-foreground font-semibold flex items-center gap-1.5 mb-3">
          <ListChecks className="h-3.5 w-3.5" /> Ou treine por material
        </p>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
          {MATERIAIS_ESTUDO.map((m) => (
            <button
              key={m.id}
              onClick={() => onPick(`material-${m.id}`)}
              className="text-left rounded-2xl border border-border bg-background/40 p-4 hover:border-primary/40 hover:bg-primary/5 transition-colors"
            >
              <div className="text-2xl mb-1">{m.icon}</div>
              <p className="text-sm font-semibold leading-tight">{m.label}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {contagem.porMaterial[m.id].toLocaleString("pt-BR")} questões
              </p>
            </button>
          ))}
        </div>
        {isSuperAdmin && (
          <div className="mt-2 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold leading-tight">❌ Mais erradas</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Simulado para live · só super admin · até 30 questões
                </p>
              </div>
              <button
                type="button"
                onClick={() => onPick("erradas-30")}
                className="h-9 px-4 rounded-full text-xs font-semibold border border-destructive/40 bg-background/60 hover:bg-destructive/10 transition-colors"
              >
                Abrir Mais erradas
              </button>
            </div>
          </div>
        )}
        {contagem.semClassificacao.length > 0 && (
          <p className="text-xs text-muted-foreground mt-2">
            {contagem.semClassificacao.length} questão(ões) sem classificação aguardando revisão no admin — continuam no Geral.
          </p>
        )}
      </div>
    </div>
  );
}

function ResultScreen({
  questions,
  answers,
  score,
  elapsed,
  concluidos,
  onRestart,
  turboRestantes = null,
}: {
  questions: Question[];
  answers: (number | null)[];
  score: number;
  elapsed: number;
  concluidos: number;
  onRestart: () => void;
  // Zere Suas Erradas: quantas erradas continuam guardadas depois da rodada
  // (null = não é Turbo). Registro já foi feito antes desta tela abrir.
  turboRestantes?: number | null;
}) {
  const { user } = useAuth();
  const [tab, setTab] = useState<"resumo" | "erradas" | "todas">("resumo");
  const total = questions.length;
  const errors = useMemo(
    () =>
      questions
        .map((q, i) => ({ q, i, picked: answers[i] }))
        .filter((x) => x.picked === null || x.picked !== x.q.correctIndex),
    [questions, answers],
  );
  const accuracy = Math.round((score / total) * 100);

  const errorPct = 100 - accuracy;
  const ehTurbo = turboRestantes !== null;
  // Turbo pode ter 2, 28 ou 30 questões: "aprovado" é limpar a rodada,
  // não o mínimo de 20 da prova oficial.
  const approved = ehTurbo ? score === total : score >= OFFICIAL_EXAM_PASS_SCORE;
  // Repetição espaçada: o registro já foi feito antes de abrir esta tela.
  const review = useMemo(() => reviewStats(), []);
  // Score de prontidão: a nota deste simulado já foi gravada pelo componente
  // pai antes de abrir esta tela — é só ler o histórico atualizado.
  const prontidao = useMemo(() => prontidaoDoAluno(user?.id), [user?.id]);

  // Desempenho por eixo (5 blocos oficiais da distribuição)
  const byCategory = useMemo(() => {
    const map = new Map<string, { right: number; total: number }>();
    questions.forEach((q, i) => {
      const key = eixoDeCategoria(q.category);
      const cur = map.get(key) ?? { right: 0, total: 0 };
      cur.total += 1;
      if (answers[i] !== null && answers[i] !== undefined && answers[i] === q.correctIndex) {
        cur.right += 1;
      }
      map.set(key, cur);
    });
    return Array.from(map.entries())
      .map(([eixo, v]) => ({
        cat: eixo,
        label: eixo,
        pct: Math.round((v.right / v.total) * 100),
        right: v.right,
        total: v.total,
      }))
      .sort((a, b) => b.pct - a.pct);
  }, [questions, answers]);

  const best = byCategory[0];
  const worst = byCategory[byCategory.length - 1];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="glass rounded-3xl p-6 md:p-8 shadow-glow"
    >
      <div className="text-center">
        <div
          className={`w-20 h-20 mx-auto rounded-full flex items-center justify-center mb-4 shadow-glow ${
            approved ? "bg-success" : "bg-destructive"
          }`}
        >
          {approved ? (
            <Check className="h-10 w-10 text-success-foreground" />
          ) : (
            <X className="h-10 w-10 text-destructive-foreground" />
          )}
        </div>
        <span
          className={`inline-block text-xs font-bold uppercase tracking-widest px-3 py-1 rounded-full mb-3 ${
            approved
              ? "bg-success/15 text-success border border-success/40"
              : "bg-destructive/15 text-destructive border border-destructive/40"
          }`}
        >
          {ehTurbo
            ? approved
              ? "⚡ Lista limpa nesta rodada"
              : "⚡ Zere Suas Erradas"
            : `${approved ? "Aprovado" : "Não aprovado"} · Mínimo ${OFFICIAL_EXAM_PASS_SCORE} acertos (66,7%)`}
        </span>
        <h2 className="text-3xl font-display font-bold">
          {score}/{total}{" "}
          <span className="text-lg text-muted-foreground">({accuracy}%)</span>
        </h2>
        {concluidos > 0 && (
          <p className="text-xs font-semibold text-primary-glow mt-1">
            🏁 Este foi seu {concluidos}º simulado concluído!
          </p>
        )}
        <p className="text-muted-foreground mt-1">
          {ehTurbo
            ? `Você eliminou ${score} da sua lista${errors.length > 0 ? ` e ${errors.length} continua${errors.length > 1 ? "m" : ""} guardada${errors.length > 1 ? "s" : ""} para a próxima rodada` : ""}. No total, ${turboRestantes} errada${turboRestantes === 1 ? "" : "s"} guardada${turboRestantes === 1 ? "" : "s"}${turboRestantes === 0 ? " — lista limpa! 🎉" : ""}.`
            : approved
              ? "Você atingiu a nota mínima para a prova teórica. Siga praticando para garantir!"
              : "Você ficou abaixo dos 20 acertos exigidos (66,7%). Revise as erradas abaixo e tente de novo."}
        </p>
      </div>

      {/* Métricas */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-6">
        <MetricCard label="Acertos" value={`${score} (${accuracy}%)`} accent="success" />
        <MetricCard label="Erros" value={`${errors.length} (${errorPct}%)`} accent="destructive" />
        <MetricCard label="Tempo" value={fmtTime(elapsed)} accent="primary" />
        <MetricCard label="Aproveitamento" value={`${accuracy}%`} accent="primary" />
        <MetricCard label="Status" value={approved ? "Aprovado" : "Reprovado"} accent={approved ? "success" : "destructive"} />
      </div>

      {/* Score de Prontidão: janela dos últimos 5 simulados */}
      <ScoreProntidaoCard resultado={prontidao} className="mt-4" showCTA={false} />

      {/* Repetição espaçada: o que volta no próximo simulado */}
      {review.total > 0 && (
        <div className="mt-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 flex items-start gap-3">
          <span className="text-xl leading-none">🔁</span>
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-widest text-primary-glow font-semibold">
              Repetição espaçada
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {review.due > 0
                ? `${review.due} questão${review.due > 1 ? "ões" : ""} com revisão vencida já entram no próximo simulado${
                    review.wrongRecent > 0 ? ` — das últimas, ${review.wrongRecent} você errou nos últimos dias` : ""
                  }.`
                : "Nada vencido agora: suas revisões aparecem sozinhas quando chegar a hora."}
              {review.mastered > 0 &&
                ` ${review.mastered} já estão dominadas: voltam só de vez em quando pra revisar.`}
            </p>
          </div>
        </div>
      )}

      {/* Melhor / Pior desempenho */}
      {byCategory.length > 1 && (
        <div className="grid md:grid-cols-2 gap-3 mt-3">
          <div className="rounded-2xl border border-success/30 bg-success/5 p-4">
            <p className="text-[10px] uppercase tracking-widest text-success/90 font-semibold">
              Melhor desempenho
            </p>
            <p className="text-lg font-display font-bold mt-1">{best.label}</p>
            <p className="text-xs text-muted-foreground">
              {best.right}/{best.total} acertos · {best.pct}%
            </p>
          </div>
          <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
            <p className="text-[10px] uppercase tracking-widest text-destructive/90 font-semibold">
              Pior desempenho — foque aqui
            </p>
            <p className="text-lg font-display font-bold mt-1">{worst.label}</p>
            <p className="text-xs text-muted-foreground">
              {worst.right}/{worst.total} acertos · {worst.pct}%
            </p>
          </div>
        </div>
      )}

      {/* Breakdown completo por eixo */}
      {byCategory.length > 0 && (
        <div className="mt-3 rounded-2xl border border-border bg-background/30 p-4 space-y-2">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">
            Desempenho por eixo
          </p>
          {byCategory.map((c) => (
            <div key={c.cat} className="flex items-center gap-3">
              <span className="text-xs w-40 shrink-0 truncate">{c.label}</span>
              <div className="flex-1 h-2 rounded-full bg-secondary overflow-hidden">
                <div
                  className={`h-full ${
                    c.pct >= 70 ? "bg-success" : c.pct >= 50 ? "bg-warning" : "bg-destructive"
                  }`}
                  style={{ width: `${c.pct}%` }}
                />
              </div>
              <span className="text-xs font-semibold w-20 text-right">
                {c.right}/{c.total} ({c.pct}%)
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Tabs */}
      <div className="mt-6 flex gap-2 border-b border-border">
        {[
          { id: "resumo", label: "Resumo" },
          { id: "erradas", label: `Erradas (${errors.length})` },
          { id: "todas", label: "Todas" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === t.id
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Conteúdo das tabs */}
      <div className="mt-4">
        {tab === "resumo" && (
          <p className="text-sm text-muted-foreground">
            {errors.length === 0 ? (
              <>🎉 Gabaritou! Não há questões para revisar nesta rodada.</>
            ) : (
              <>
                Você errou {errors.length} questão{errors.length > 1 ? "ões" : ""}.
                Clique em <span className="font-semibold text-foreground">Erradas</span>{" "}
                para revisar cada uma com explicação detalhada, base legal e a
                pegadinha que costuma derrubar candidatos.
              </>
            )}
          </p>
        )}

        {tab === "erradas" && (
          <div className="space-y-3">
            {errors.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhuma errada — parabéns! 🏆
              </p>
            ) : (
              errors.map(({ q, i, picked }) => (
                <ReviewCard
                  key={q.id}
                  index={i}
                  q={q}
                  picked={picked ?? null}
                  defaultOpen={errors.length <= 3}
                />
              ))
            )}
          </div>
        )}

        {tab === "todas" && (
          <div className="space-y-3">
            {questions.map((q, i) => (
              <ReviewCard
                key={q.id}
                index={i}
                q={q}
                picked={answers[i] ?? null}
                defaultOpen={false}
              />
            ))}
          </div>
        )}
      </div>

      <div className="mt-6 grid gap-2">
        <button
          onClick={onRestart}
          className="w-full px-5 py-3 rounded-xl gradient-primary text-primary-foreground font-semibold shadow-glow"
        >
          Treinar mais um simulado
        </button>
        <Link
          to="/"
          className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-border bg-secondary/50 text-foreground font-semibold hover:bg-accent/30 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para o início
        </Link>
      </div>
    </motion.div>
  );
}

function MetricCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: number | string;
  accent: "success" | "destructive" | "primary";
}) {
  const cls =
    accent === "success"
      ? "border-success/30 bg-success/10 text-success"
      : accent === "destructive"
        ? "border-destructive/30 bg-destructive/10 text-destructive"
        : "border-primary/30 bg-primary/10 text-primary-glow";
  return (
    <div className={`rounded-2xl border p-4 text-center ${cls}`}>
      <p className="text-2xl font-display font-bold">{value}</p>
      <p className="text-xs uppercase tracking-wide opacity-80 mt-0.5">{label}</p>
    </div>
  );
}

function ReviewCard({
  q,
  index,
  picked,
  defaultOpen,
}: {
  q: Question;
  index: number;
  picked: number | null;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const correct = picked !== null && picked === q.correctIndex;
  const skipped = picked === null;

  return (
    <div
      className={`rounded-2xl border ${
        correct
          ? "border-success/30 bg-success/5"
          : "border-destructive/30 bg-destructive/5"
      }`}
    >
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-start gap-3 p-4 text-left"
      >
        <div
          className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold ${
            correct
              ? "bg-success text-success-foreground"
              : "bg-destructive text-destructive-foreground"
          }`}
        >
          {correct ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs text-muted-foreground mb-1">
            Questão {index + 1} · {CATEGORY_LABELS[q.category]} · cód. <span className="select-all font-mono">{q.id}</span>
          </p>
          <p className="text-sm font-medium line-clamp-2">{enunciadoDireto(q.statement)}</p>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 mt-2 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="h-4 w-4 mt-2 text-muted-foreground shrink-0" />
        )}
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 space-y-3 border-t border-border/50 pt-3">
              {ehQuatroPlacas(q) ? (
              <div className="grid grid-cols-2 gap-2 pt-2 sm:grid-cols-4">
                {q.options.map((rotulo, i) => (
                  <div key={i} className={`rounded-xl border-2 bg-white p-1.5 text-center ${i === q.correctIndex ? "border-[#22c55e]" : i === picked ? "border-[#f87171]" : "border-border"}`}>
                    {q.option_images?.[i] && (
                      <PlacaAlternativaImagem src={q.option_images[i] as string} tarja={q.option_tarjas?.[i]} alt={rotulo} />
                    )}
                    <p className="mt-0.5 text-[11px] font-bold leading-tight text-slate-800">{LETTERS[i]}) {rotulo}</p>
                  </div>
                ))}
              </div>
            ) : (q.image_url ?? q.imagem_revisao_url) ? (
              <div className="flex justify-center pt-2">
                {ehPlacaSemNome((q.image_url ?? q.imagem_revisao_url)!) ? (<ImagemPlacaSemNome src={(q.image_url ?? q.imagem_revisao_url)!} alt="placa de atrativo turístico" className="max-w-[120px]" />) : (<img src={(q.image_url ?? q.imagem_revisao_url)!} alt={(q.image_url ?? q.imagem_revisao_url)!.includes("/cenas/") ? "cena da questão" : "placa da questão"} className={(q.image_url ?? q.imagem_revisao_url)!.includes("/cenas/") ? "w-full max-w-[420px] rounded-xl" : "max-w-[120px]"} />)}
              </div>
            ) : q.placa ? (
              <div className="flex justify-center pt-2">
                <Placa id={q.placa} size={120} />
              </div>
            ) : null}
              {!skipped && !correct && (
                <p className="text-sm">
                  <span className="text-destructive font-semibold">Sua resposta: </span>
                  <span className="text-foreground/80">{q.options[picked!]}</span>
                </p>
              )}
              {skipped && (
                <p className="text-sm text-muted-foreground italic">
                  Você não respondeu esta questão.
                </p>
              )}
              <p className="text-sm">
                <span className="text-success font-semibold">Correta: </span>
                <span className="text-foreground/90">{q.options[q.correctIndex]}</span>
              </p>

              <div className="rounded-xl border border-border/60 bg-background/40 p-3">
                <p className="text-xs uppercase tracking-wide text-primary-glow font-semibold mb-1 flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5" /> Explicação detalhada
                </p>
                <TextoPopular
                  texto={explicacaoDaQuestao(q)}
                  className="text-[15px] text-foreground leading-relaxed"
                />
                <PensaAssim q={q} />
                <div className="mt-3">
                  <VideoExplainerButton url={q.video_url} />
                </div>
              </div>

              {q.legalBase && (
                <p className="text-xs flex items-start gap-2 text-muted-foreground">
                  <Scale className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <span>
                    <span className="font-semibold text-foreground/80">Onde está na lei: </span>
                    {popularSeguro(q.legalBase)}
                  </span>
                </p>
              )}

              {q.commonMistake && (
                <p className="text-xs flex items-start gap-2 text-destructive">
                  <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <span>
                    <span className="font-semibold">Cuidado com a pegadinha: </span>
                    {popularSeguro(q.commonMistake)}
                  </span>
                </p>
              )}

              <div className="rounded-xl border border-pink-accent/30 bg-pink-accent/10 p-3">
                <p className="text-[11px] uppercase tracking-widest text-pink-accent font-bold flex items-center gap-1.5 mb-1">
                  <Brain className="h-3.5 w-3.5" /> Macete Fora da Caixinha
                </p>
                <p className="text-[15px] text-foreground leading-relaxed">
                  {popularSeguro(getMemoryHook(q))}
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
