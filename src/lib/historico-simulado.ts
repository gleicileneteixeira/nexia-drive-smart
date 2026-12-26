import { supabase } from "@/integrations/supabase/client";

/**
 * Histórico profissional de repetição do simulado (decisão 2026-12-25).
 *
 * Cada resposta registrada guarda: questão, fato (group), chave do
 * enunciado, DATA, NÚMERO do simulado da pessoa e se acertou. Fonte de
 * verdade local (offline) + sincronização com a tabela
 * `simulado_historico_questoes` no Supabase (se a tabela não existir,
 * segue só local — mesma degradação silenciosa da revisão espaçada;
 * SQL em workspace/your_files/.../COLAR-NO-SUPABASE-HISTORICO-SIMULADO.sql).
 *
 * Descansos (distância em simulados E tempo, o que demorar mais):
 *   acertou ......... volta depois de 10 simulados E 7 dias
 *   errou ........... no geral depois de 5 simulados E 3 dias
 *                     (antes disso quem cuida é o Zere Suas Erradas)
 *   mesmo fato ...... outra variante barrada nos 3 simulados seguintes
 *   par certa/casca . nunca junto nem no seguinte; aqui 3 simulados
 *                     OU 48h, o que demorar mais (as duas versões)
 *   mesmo enunciado . outro id conta como questão exata (chave)
 * Reservatório esgotou: reusar a MAIS ANTIGA, no máximo 3 repetidas
 * por prova (emergência só se nem assim fechar 30).
 * Simulado abandonado não queima inédita: só entra no histórico o que
 * foi respondido, e o número só avança ao registrar a prova.
 */

export interface EntradaHistorico {
  qid: string;
  group: string | null;
  chave: string; // chave do enunciado (mesmo enunciado, outro id = exata)
  data: number; // epoch ms da resposta
  numero: number; // nº do simulado da pessoa (1, 2, 3…)
  acertou: boolean;
  casca: boolean; // questão de par certa/casca
}

export interface HistoricoSimulado {
  numeroAtual: number; // último simulado registrado (0 = nenhum)
  entradas: EntradaHistorico[];
  provasRegistradas: string[]; // ids de prova já contados (não conta 2x)
}

export const DESCANSO = {
  acertouSimulados: 10,
  acertouDias: 7,
  errouSimulados: 5,
  errouDias: 3,
  fatoSimulados: 3,
  cascaSimulados: 3,
  cascaHoras: 48,
  maxRepetidasPorProva: 3,
} as const;

const DAY = 86_400_000;
const key = (userId?: string) => `nexia:simulado:historico:v1:${userId ?? "anon"}`;

export function carregarHistorico(userId?: string): HistoricoSimulado {
  const vazio: HistoricoSimulado = { numeroAtual: 0, entradas: [], provasRegistradas: [] };
  if (typeof window === "undefined") return vazio;
  try {
    const raw = window.localStorage.getItem(key(userId));
    if (!raw) return vazio;
    const p = JSON.parse(raw) as HistoricoSimulado;
    return {
      numeroAtual: Number(p.numeroAtual ?? 0),
      entradas: Array.isArray(p.entradas) ? p.entradas : [],
      provasRegistradas: Array.isArray(p.provasRegistradas) ? p.provasRegistradas : [],
    };
  } catch {
    return vazio;
  }
}

function salvarHistorico(h: HistoricoSimulado, userId?: string): void {
  if (typeof window === "undefined") return;
  try {
    // Teto de armazenamento: guarda as 6.000 respostas mais recentes
    // (200 simulados) — descanso máximo é 10 simulados/7 dias.
    const enxuto = { ...h, entradas: h.entradas.slice(-6000), provasRegistradas: h.provasRegistradas.slice(-300) };
    window.localStorage.setItem(key(userId), JSON.stringify(enxuto));
  } catch { /* modo privado */ }
}

export interface Descansos {
  /** Ids em descanso (questão exata ou par casca) — trava dura. */
  excluirIds: string[];
  /** Chaves de enunciado em descanso (mesmo enunciado, outro id). */
  excluirChaves: string[];
  /** Fatos (group) barrados: mesmo fato 3 simulados + par casca. */
  excluirGroups: string[];
  /** Já vistas com descanso vencido, da mais antiga para a mais nova. */
  reusaveisMaisAntigas: string[];
  /** Número do próximo simulado da pessoa. */
  proximoNumero: number;
}

/** Calcula os descansos para o próximo simulado (função pura, testável). */
export function calcularDescansos(
  h: HistoricoSimulado,
  banco: { id: string; group?: string | null; casca?: unknown }[],
  agora: number = Date.now(),
): Descansos {
  const proximoNumero = h.numeroAtual + 1;
  const ultimaPorQid = new Map<string, EntradaHistorico>();
  const ultimaPorChave = new Map<string, EntradaHistorico>();
  for (const e of h.entradas) {
    const a = ultimaPorQid.get(e.qid);
    if (!a || e.data >= a.data) ultimaPorQid.set(e.qid, e);
    const c = ultimaPorChave.get(e.chave);
    if (!c || e.data >= c.data) ultimaPorChave.set(e.chave, e);
  }
  const emDescansoExata = (e: EntradaHistorico): boolean => {
    const distSimulados = proximoNumero - e.numero;
    const distMs = agora - e.data;
    return e.acertou
      ? distSimulados <= DESCANSO.acertouSimulados || distMs < DESCANSO.acertouDias * DAY
      : distSimulados <= DESCANSO.errouSimulados || distMs < DESCANSO.errouDias * DAY;
  };
  const excluirIds = new Set<string>();
  const excluirChaves = new Set<string>();
  for (const e of ultimaPorChave.values()) {
    if (emDescansoExata(e)) excluirChaves.add(e.chave);
  }
  for (const e of ultimaPorQid.values()) {
    if (emDescansoExata(e)) excluirIds.add(e.qid);
  }
  // Fato (group): barrado nos 3 simulados seguintes, qualquer variante.
  // Par casca: 3 simulados ou 48h, o que demorar mais — barra as duas.
  const excluirGroups = new Set<string>();
  for (const e of h.entradas) {
    if (!e.group) continue;
    const distSimulados = proximoNumero - e.numero;
    if (distSimulados <= DESCANSO.fatoSimulados) excluirGroups.add(e.group);
    if (e.casca && (distSimulados <= DESCANSO.cascaSimulados || agora - e.data < DESCANSO.cascaHoras * 3_600_000)) {
      excluirGroups.add(e.group);
    }
  }
  // Par casca em descanso barra também a outra versão por id.
  const groupsCasca = new Set(
    h.entradas.filter((e) => e.casca && e.group && excluirGroups.has(e.group)).map((e) => e.group as string),
  );
  if (groupsCasca.size) {
    for (const q of banco) if (q.group && groupsCasca.has(q.group)) excluirIds.add(q.id);
  }
  // Reusáveis: já vistas, descanso vencido, mais antiga primeiro (LRU).
  const reusaveisMaisAntigas = [...ultimaPorQid.values()]
    .filter((e) => !excluirIds.has(e.qid) && !excluirChaves.has(e.chave))
    .sort((a, b) => a.data - b.data || a.numero - b.numero)
    .map((e) => e.qid);
  return {
    excluirIds: [...excluirIds],
    excluirChaves: [...excluirChaves],
    excluirGroups: [...excluirGroups],
    reusaveisMaisAntigas,
    proximoNumero,
  };
}

/**
 * Registra as respostas de UMA prova concluída e avança o número.
 * `provaId` (ex.: startedAt) evita contar a mesma prova duas vezes.
 * Só questões respondidas entram — abandono não queima inédita.
 */
export function registrarProvaHistorico(
  userId: string | undefined,
  provaId: string,
  respostas: { qid: string; group: string | null; chave: string; acertou: boolean; casca: boolean }[],
  agora: number = Date.now(),
): HistoricoSimulado {
  const h = carregarHistorico(userId);
  if (!respostas.length || h.provasRegistradas.includes(provaId)) return h;
  h.numeroAtual += 1;
  for (const r of respostas) {
    h.entradas.push({ ...r, data: agora, numero: h.numeroAtual });
  }
  h.provasRegistradas.push(provaId);
  salvarHistorico(h, userId);
  void sincronizarHistorico(userId, h, respostas, agora);
  return h;
}

// ---------------------------------------------------------------------------
// Servidor (Supabase): tabela simulado_historico_questoes — histórico com
// data/número não some ao trocar de celular. Silencioso se a tabela ainda
// não existir (rodar o SQL uma vez); local continua valendo.
// ---------------------------------------------------------------------------

async function sincronizarHistorico(
  userId: string | undefined,
  h: HistoricoSimulado,
  respostas: { qid: string; group: string | null; chave: string; acertou: boolean; casca: boolean }[],
  agora: number,
): Promise<void> {
  if (!userId || typeof window === "undefined") return;
  try {
    const rows = respostas.map((r) => ({
      user_id: userId,
      question_id: r.qid,
      grupo: r.group,
      chave_enunciado: r.chave,
      simulado_numero: h.numeroAtual,
      acertou: r.acertou,
      casca: r.casca,
      respondida_em: new Date(agora).toISOString(),
    }));
    await (supabase as any)
      .from("simulado_historico_questoes")
      .upsert(rows, { onConflict: "user_id,simulado_numero,question_id" });
  } catch { /* tabela ausente/offline: só local */ }
}

/** Baixa o histórico do servidor e mescla com o local (antes do sorteio). */
export async function carregarHistoricoServidor(userId?: string): Promise<HistoricoSimulado> {
  const local = carregarHistorico(userId);
  if (!userId || typeof window === "undefined") return local;
  try {
    const { data, error } = await (supabase as any)
      .from("simulado_historico_questoes")
      .select("question_id, grupo, chave_enunciado, simulado_numero, acertou, casca, respondida_em")
      .eq("user_id", userId)
      .order("respondida_em", { ascending: true })
      .limit(6000);
    if (error || !Array.isArray(data) || !data.length) return local;
    const vistas = new Set(local.entradas.map((e) => `${e.numero}:${e.qid}`));
    for (const r of data as Record<string, unknown>[]) {
      const numero = Number(r.simulado_numero ?? 0);
      const qid = String(r.question_id ?? "");
      if (!qid || vistas.has(`${numero}:${qid}`)) continue;
      const dataMs = Date.parse(String(r.respondida_em ?? ""));
      local.entradas.push({
        qid,
        group: (r.grupo as string | null) ?? null,
        chave: String(r.chave_enunciado ?? qid),
        data: Number.isFinite(dataMs) ? dataMs : 0,
        numero,
        acertou: Boolean(r.acertou),
        casca: Boolean(r.casca),
      });
      local.numeroAtual = Math.max(local.numeroAtual, numero);
    }
    local.entradas.sort((a, b) => a.data - b.data);
    salvarHistorico(local, userId);
    return local;
  } catch {
    return local;
  }
}
