/**
 * Índice de questões para vídeos + ranking "Erradas" (2026-12-20).
 *
 * Principal: ranking curto das mais erradas dos últimos 30 dias
 * (padrão dela), com agregados diários (`question_answer_daily`).
 * Filtros leves de 7 e 15 dias usam a mesma tabela —
 * nunca varrer histórico pesado no navegador: o servidor agrega e
 * devolve só o topo. Sem dado real no período: "sem registro",
 * nenhum número inventado. Tabelas são Postgres comum, migram junto.
 */

export type JanelaErradas = 1 | 7 | 15 | 30;

/** Período personalizado (De/Até), datas YYYY-MM-DD inclusive. */
export interface PeriodoErradas { inicio: string; fim: string }

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Valida De/Até: formato, ordem e teto de 366 dias. Null = inválido. */
export function validarPeriodo(periodo: PeriodoErradas | null | undefined): PeriodoErradas | null {
  if (!periodo || !DATA_RE.test(periodo.inicio) || !DATA_RE.test(periodo.fim)) return null;
  const ini = Date.parse(periodo.inicio + 'T00:00:00Z');
  const fim = Date.parse(periodo.fim + 'T00:00:00Z');
  if (!Number.isFinite(ini) || !Number.isFinite(fim) || fim < ini) return null;
  if ((fim - ini) / 86400000 > 365) return null;
  // Rejeita data inexistente (ex.: 2026-02-31 vira março no parse).
  if (new Date(ini).toISOString().slice(0,10) !== periodo.inicio) return null;
  if (new Date(fim).toISOString().slice(0,10) !== periodo.fim) return null;
  return { inicio: periodo.inicio, fim: periodo.fim };
}

export interface EstatisticaQuestao {
  question_id: string;
  acertos: number;
  erros: number;
  respostas: number;
  /** Alunas distintas (só no ranking acumulado; null no diário). */
  alunos: number | null;
  pctErro: number;
}

export interface LinhaDiaria {
  question_id: string;
  dia: string; // YYYY-MM-DD
  acertos: number;
  erros: number;
}

/** Data inicial (inclusive) da janela de N dias, em YYYY-MM-DD. */
export function inicioJanela(dias: JanelaErradas, agora: Date = new Date()): string {
  const d = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - (dias - 1));
  return d.toISOString().slice(0, 10);
}

export function dentroDaJanela(dia: string, dias: JanelaErradas, agora: Date = new Date()): boolean {
  return dia >= inicioJanela(dias, agora) && dia <= agora.toISOString().slice(0, 10);
}

function pct(erros: number, respostas: number): number {
  return respostas > 0 ? Math.round((erros / respostas) * 1000) / 10 : 0;
}

/** Agrega linhas diárias só da janela escolhida e ordena o ranking. */
export function agregarDiarias(
  linhas: LinhaDiaria[],
  dias: JanelaErradas,
  agora: Date = new Date(),
  limite = 300,
): EstatisticaQuestao[] {
  const mapa = new Map<string, { acertos: number; erros: number }>();
  for (const l of linhas) {
    if (!dentroDaJanela(l.dia, dias, agora)) continue;
    const cur = mapa.get(l.question_id) ?? { acertos: 0, erros: 0 };
    cur.acertos += Math.max(0, l.acertos || 0);
    cur.erros += Math.max(0, l.erros || 0);
    mapa.set(l.question_id, cur);
  }
  return ordenarRanking(
    [...mapa.entries()].map(([question_id, v]) => ({
      question_id,
      acertos: v.acertos,
      erros: v.erros,
      respostas: v.acertos + v.erros,
      alunos: null,
      pctErro: pct(v.erros, v.acertos + v.erros),
    })),
    limite,
  );
}

/** Agrega linhas diárias só do período personalizado De/Até. */
export function agregarPeriodo(
  linhas: LinhaDiaria[],
  periodo: PeriodoErradas,
  limite = 300,
): EstatisticaQuestao[] {
  const valido = validarPeriodo(periodo);
  if (!valido) return [];
  const mapa = new Map<string, { acertos: number; erros: number }>();
  for (const l of linhas) {
    if (l.dia < valido.inicio || l.dia > valido.fim) continue;
    const cur = mapa.get(l.question_id) ?? { acertos: 0, erros: 0 };
    cur.acertos += Math.max(0, l.acertos || 0);
    cur.erros += Math.max(0, l.erros || 0);
    mapa.set(l.question_id, cur);
  }
  return ordenarRanking(
    [...mapa.entries()].map(([question_id, v]) => ({
      question_id,
      acertos: v.acertos,
      erros: v.erros,
      respostas: v.acertos + v.erros,
      alunos: null,
      pctErro: pct(v.erros, v.acertos + v.erros),
    })),
    limite,
  );
}

/**
 * Ordem do ranking: mais erros primeiro (volume real do que derruba),
 * desempate por taxa de erro e respostas. Questão com 1 erro em 1
 * resposta não passa na frente de questão com dezenas de erros.
 */
export function ordenarRanking(
  stats: EstatisticaQuestao[],
  limite = 300,
): EstatisticaQuestao[] {
  return [...stats]
    .filter((s) => s.erros > 0)
    .sort((a, b) => b.erros - a.erros || b.pctErro - a.pctErro || b.respostas - a.respostas)
    .slice(0, limite);
}

export interface QuestaoIndice {
  id: string;
  statement: string;
  material: string | null;
  preTeste: boolean;
  /** Cai muito na prova (incidência altíssima/alta do banco). */
  prova: boolean;
  stat: EstatisticaQuestao | null;
  videoFeito: boolean;
  videoUrl: string | null;
  videoSource: FonteVideoQuestao | null;
}

export type FonteVideoQuestao = "upload" | "link";

export interface VinculoVideoQuestao {
  question_id: string;
  video_url: string;
  video_source: FonteVideoQuestao;
}

/** Só https e fontes de vídeo conhecidas (upload R2/arquivo ou link social). */
export function normalizarVideoQuestao(url: string | null | undefined): string | null {
  const bruto = (url ?? "").trim();
  if (!bruto) return null;
  try {
    const u = new URL(bruto);
    if (u.protocol !== "https:") return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const arquivo = /\.(mp4|webm|mov|m4v)$/i.test(u.pathname);
    const social = host === "youtu.be" || host.endsWith("youtube.com") ||
      host === "tiktok.com" || host.endsWith(".tiktok.com") ||
      host === "instagram.com" || host.endsWith(".instagram.com");
    if (!arquivo && !social) return null;
    return u.toString();
  } catch { return null; }
}

export function fonteVideoQuestao(url: string, source?: string | null): FonteVideoQuestao {
  if (source === "upload" || source === "link") return source;
  try {
    const u = new URL(url);
    return /\.(mp4|webm|mov|m4v)$/i.test(u.pathname) ? "upload" : "link";
  } catch { return "link"; }
}

export function temVideoQuestao(v: VinculoVideoQuestao | null | undefined): boolean {
  return Boolean(v && normalizarVideoQuestao(v.video_url));
}

export function aplicarVinculoVideo(
  mapa: Map<string, VinculoVideoQuestao>, vinculo: VinculoVideoQuestao,
): Map<string, VinculoVideoQuestao> {
  const url = normalizarVideoQuestao(vinculo.video_url);
  const novo = new Map(mapa);
  if (!url) { novo.delete(vinculo.question_id); return novo; }
  novo.set(vinculo.question_id, { ...vinculo, video_url: url, video_source: fonteVideoQuestao(url, vinculo.video_source) });
  return novo;
}

export function removerVinculoVideo(
  mapa: Map<string, VinculoVideoQuestao>, questionId: string,
): Map<string, VinculoVideoQuestao> {
  const novo = new Map(mapa); novo.delete(questionId); return novo;
}

/** Player leve: arquivo direto, embed muted ou link externo de reserva. */
export function embedVideoQuestao(url: string): { tipo: "arquivo" | "iframe" | "externo"; src: string } {
  const limpa = normalizarVideoQuestao(url) ?? url;
  try {
    const u = new URL(limpa);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (/\.(mp4|webm|mov|m4v)$/i.test(u.pathname)) return { tipo: "arquivo", src: limpa };
    let yt: string | null = null;
    if (host === "youtu.be") yt = u.pathname.split("/").filter(Boolean)[0] ?? null;
    else if (host.endsWith("youtube.com")) {
      yt = u.searchParams.get("v");
      const partes = u.pathname.split("/").filter(Boolean);
      if (!yt && (partes[0] === "shorts" || partes[0] === "embed")) yt = partes[1] ?? null;
    }
    if (yt) return { tipo: "iframe", src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(yt)}?autoplay=1&mute=1&playsinline=1&rel=0` };
    const tt = u.pathname.match(/\/video\/(\d+)/);
    if ((host === "tiktok.com" || host.endsWith(".tiktok.com")) && tt) {
      return { tipo: "iframe", src: `https://www.tiktok.com/embed/v2/${tt[1]}?autoplay=1&muted=1` };
    }
    const ig = u.pathname.match(/^\/(reel|p)\/([^/]+)/);
    if ((host === "instagram.com" || host.endsWith(".instagram.com")) && ig) {
      return { tipo: "iframe", src: `https://www.instagram.com/${ig[1]}/${ig[2]}/embed/` };
    }
  } catch { /* cai no externo */ }
  return { tipo: "externo", src: limpa };
}

/**
 * Monta o índice para vídeos: ranking das mais erradas primeiro;
 * questões de prova/pré-teste sem dado no período entram depois,
 * marcadas sem registro. Filtro por material opcional. Lista curta.
 */
export function montarIndiceVideos(
  questoes: Array<{
    id: string;
    statement: string;
    material: string | null;
    preTeste: boolean;
    prova: boolean;
  }>,
  stats: EstatisticaQuestao[],
  videosFeitos: Set<string>,
  materialFiltro: string | null = null,
  limite = 30,
  vinculos: Map<string, VinculoVideoQuestao> = new Map(),
): QuestaoIndice[] {
  const statPorId = new Map(stats.map((s) => [s.question_id, s]));
  const base = questoes
    .filter((q) => !materialFiltro || q.material === materialFiltro)
    .map((q) => {
      const vinculo = vinculos.get(q.id);
      const videoUrl = vinculo ? normalizarVideoQuestao(vinculo.video_url) : null;
      return {
        ...q,
        stat: statPorId.get(q.id) ?? null,
        // Anexar vídeo marca feito automaticamente.
        videoFeito: videosFeitos.has(q.id) || Boolean(videoUrl),
        videoUrl,
        videoSource: videoUrl ? fonteVideoQuestao(videoUrl, vinculo?.video_source) : null,
      };
    });
  const comDado = ordenarRanking(
    base.filter((q) => q.stat).map((q) => q.stat as EstatisticaQuestao),
    Number.MAX_SAFE_INTEGER,
  )
    .map((s) => base.find((q) => q.id === s.question_id) as QuestaoIndice)
    .filter(Boolean);
  const semDadoProva = base
    .filter((q) => !q.stat && (q.preTeste || q.prova))
    .sort((a, b) => Number(b.preTeste) - Number(a.preTeste));
  return [...comDado, ...semDadoProva].slice(0, limite);
}

/** Alterna a marcação de vídeo feito (pura, para teste e UI otimista). */
export function alternarVideoFeito(feitos: Set<string>, questionId: string): Set<string> {
  const novo = new Set(feitos);
  if (novo.has(questionId)) novo.delete(questionId);
  else novo.add(questionId);
  return novo;
}
