import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export interface UserPointsRankingEntry {
  userId: string;
  displayName: string;
  points: number;
  /** Melhor pontuação (maior acertos num simulado) no período. */
  bestCorrect: number;
  bestTotal: number;
  /** Soma de todos os acertos no período (pontos = acertos × 10). */
  totalCorrect: number;
  simulados: number;
  stars: number;
  isCurrentUser: boolean;
}

/** Períodos consultáveis do ranking (desenho dela: só diário/semanal, sem mensal). */
export type RankingPeriodo = "dia" | "semana";

/**
 * Ranking por período consultável — diário (hoje, pela MELHOR
 * pontuação do dia) e semanal (segunda a domingo, pela SOMA dos
 * acertos da semana), sempre em Brasília. Sem mensal, conforme o
 * desenho dela. Lido e gravado DIRETO em historico_ranking pelo
 * servidor (service_role). A gravação continua diária (uma linha
 * por dia); só a leitura muda o intervalo e o critério.
 *
 * Correção 2026-12-21 — por que o PR #39 continuava "quebrado":
 * 1. A leitura chamava antes a RPC get_ranking_semanal. Se ela existisse
 *    e voltasse vazia ([]), o código devolvia vazio na hora e nunca
 *    tentava a leitura direta. Se ela não existisse, caía na direta —
 *    mas qualquer erro da direta (ex.: permission denied sem GRANT
 *    para service_role, o mesmo furo das afiliadas) era ENGOLIDO pelo
 *    catch e trocado pelo erro da RPC antiga get_user_points_ranking,
 *    escondendo a causa de verdade.
 * 2. A busca dos nomes em profiles ignorava o erro: se ela falhasse,
 *    o ranking voltava [] em silêncio ("Ainda não há pontos...").
 * 3. A gravação ignorava o erro da consulta do dia e o simulado
 *    engolia qualquer falha com .catch(() => {}): ponto não gravado
 *    e ninguém ficava sabendo.
 *
 * Agora: um caminho só (direto no servidor, sem depender de RPC
 * colada no Supabase) e TODO erro sobe com a causa, para aparecer
 * na tela com "Tentar de novo" — nunca tela vazia silenciosa.
 * Se o erro for permission denied, falta colar o SQL de GRANTs
 * (COLAR-NO-SUPABASE-RANKING-HISTORICO-GRANTS-2026-12-21.sql).
 */

type ErroSupabase = { message?: string; code?: string } | null | undefined;

function causa(erro: ErroSupabase): string {
  const msg = erro?.message?.trim() || "erro desconhecido";
  return erro?.code ? `${msg} (código ${erro.code})` : msg;
}

/** Data de hoje em Brasília, como YYYY-MM-DD. */
function hojeBrasilia(): string {
  const agora = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const y = agora.getFullYear();
  const m = String(agora.getMonth() + 1).padStart(2, "0");
  const d = String(agora.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const fmtData = (dt: Date) =>
  `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;

/**
 * Intervalo do período em Brasília, fim exclusivo:
 * - dia: hoje até amanhã.
 * - semana: segunda-feira até a segunda seguinte.
 */
function periodoBrasilia(periodo: RankingPeriodo): { inicio: string; fimExclusivo: string } {
  const agora = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  if (periodo === "dia") {
    const amanha = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1);
    return { inicio: fmtData(hoje), fimExclusivo: fmtData(amanha) };
  }
  const dia = agora.getDay(); // 0 dom .. 6 sáb
  const volta = dia === 0 ? 6 : dia - 1;
  const segunda = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - volta);
  const proximaSegunda = new Date(segunda.getFullYear(), segunda.getMonth(), segunda.getDate() + 7);
  return { inicio: fmtData(segunda), fimExclusivo: fmtData(proximaSegunda) };
}

async function rankingDireto(userId: string, periodo: RankingPeriodo): Promise<UserPointsRankingEntry[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { inicio, fimExclusivo } = periodoBrasilia(periodo);

  // Lê o período inteiro em páginas de 1000 (sem corte silencioso).
  const pontos = new Map<string, number>();
  const melhor = new Map<string, { acertos: number; total: number }>();
  const simulados = new Map<string, number>();
  const aprovados = new Map<string, number>();
  const PAGINA = 1000;
  for (let de = 0; ; de += PAGINA) {
    let { data: historico, error } = await (supabaseAdmin as any)
      .from("historico_ranking")
      .select("user_id, pontuacao_dia, maior_acertos_dia, total_questoes_melhor_dia, simulados_dia, simulados_aprovados_hoje")
      .gte("data", inicio)
      .lt("data", fimExclusivo)
      .order("data", { ascending: true })
      .order("user_id", { ascending: true })
      .range(de, de + PAGINA - 1);
    if (error && /maior_acertos_dia|total_questoes_melhor_dia|simulados_dia|column|schema cache/i.test(error.message ?? "")) {
      ({ data: historico, error } = await (supabaseAdmin as any)
        .from("historico_ranking")
        .select("user_id, pontuacao_dia, simulados_aprovados_hoje")
        .gte("data", inicio).lt("data", fimExclusivo)
        .order("data", { ascending: true }).order("user_id", { ascending: true })
        .range(de, de + PAGINA - 1));
    }
    if (error) {
      throw new Error(`Não foi possível carregar o ranking (historico_ranking): ${causa(error)}`);
    }
    for (const linha of historico ?? []) {
      if (!linha.user_id) continue;
      pontos.set(linha.user_id, (pontos.get(linha.user_id) ?? 0) + Number(linha.pontuacao_dia ?? 0));
      const acertosExatos = Number(linha.maior_acertos_dia ?? 0);
      // Dado antigo só tinha pontos acumulados: estima o melhor do dia
      // sem passar de 30, até os novos simulados gravarem o exato.
      const acertos = acertosExatos > 0 ? acertosExatos
        : Math.min(30, Math.floor(Number(linha.pontuacao_dia ?? 0) / 10));
      const total = Number(linha.total_questoes_melhor_dia ?? 0) || 30;
      const atual = melhor.get(linha.user_id);
      if (!atual || acertos > atual.acertos || (acertos === atual.acertos && acertos / total > atual.acertos / atual.total)) {
        melhor.set(linha.user_id, { acertos, total });
      }
      simulados.set(linha.user_id, (simulados.get(linha.user_id) ?? 0) + Math.max(1, Number(linha.simulados_dia ?? 0)));
      aprovados.set(linha.user_id, (aprovados.get(linha.user_id) ?? 0) + Number(linha.simulados_aprovados_hoje ?? 0));
    }
    if (!historico || historico.length < PAGINA) break;
  }

  const ids = [...pontos.entries()].filter(([, p]) => p > 0).map(([id]) => id);
  if (!ids.length) return [];

  // Nomes em lotes de 100 (URL gigante com centenas de ids já quebrou
  // a tela de Compradores). Erro aqui NÃO vira lista vazia: sobe.
  const nomePorId = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const lote = ids.slice(i, i + 100);
    const { data: perfis, error } = await (supabaseAdmin as any)
      .from("profiles")
      .select("id, display_name, status")
      .in("id", lote);
    if (error) {
      throw new Error(`Não foi possível carregar o ranking (profiles): ${causa(error)}`);
    }
    for (const p of perfis ?? []) {
      if (p.status && p.status !== "ativo") continue;
      nomePorId.set(p.id, (p.display_name ?? "").trim() || "Aluno");
    }
  }

  return ids
    .filter((id) => nomePorId.has(id))
    .map((id) => ({
      userId: id,
      displayName: nomePorId.get(id) as string,
      points: pontos.get(id) as number,
      bestCorrect: melhor.get(id)?.acertos ?? 0,
      bestTotal: melhor.get(id)?.total ?? 30,
      // Gravação é pontos = acertos × 10 por simulado, somados no dia:
      // a soma de acertos do período é pontos ÷ 10, sem estimativa.
      totalCorrect: Math.round((pontos.get(id) as number) / 10),
      simulados: simulados.get(id) ?? 1,
      stars: Math.min(5, Math.max(1, aprovados.get(id) ?? 0)),
      isCurrentUser: id === userId,
    }))
    // TODOS ordenados, sem corte em 10/15/25 e sem esconder quem
    // fez menos de 25. Critério dela por período:
    // - diário: MELHOR pontuação do dia primeiro.
    // - semanal: SOMA dos acertos da semana primeiro.
    .sort((a, b) => periodo === "semana"
      ? b.totalCorrect - a.totalCorrect
        || b.bestCorrect - a.bestCorrect
        || b.points - a.points
        || a.userId.localeCompare(b.userId)
      : b.bestCorrect - a.bestCorrect
        || (b.bestCorrect / b.bestTotal) - (a.bestCorrect / a.bestTotal)
        || b.points - a.points
        || a.userId.localeCompare(b.userId));
}

export const fetchRankingSemanal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => rankingDireto(context.userId, "semana"));

export const fetchUserPointsRanking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d?: { periodo?: RankingPeriodo }) => ({
    // Sem período (chamada antiga) cai no diário, aba inicial dela.
    periodo: (d?.periodo === "semana" ? "semana" : "dia") as RankingPeriodo,
  }))
  .handler(async ({ context, data }) => rankingDireto(context.userId, data.periodo));

/**
 * Grava os pontos do simulado concluído direto no servidor.
 * Qualquer falha sobe com a causa — quem chama mostra na tela,
 * nunca engole em silêncio.
 */
export const registrarPontosRanking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { pontos: number; acertos?: number; totalQuestoes?: number; aprovado?: boolean; gabaritado?: boolean }) => d)
  .handler(async ({ context, data }) => {
    const pontos = Math.max(0, Math.min(1000, Math.floor(Number(data.pontos) || 0)));
    if (!pontos) return { ok: true, pontos: 0 };
    const dia = hojeBrasilia();

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existente, error: erroBusca } = await (supabaseAdmin as any)
      .from("historico_ranking")
      .select("id, pontuacao_dia, maior_acertos_dia, total_questoes_melhor_dia, simulados_dia, simulados_aprovados_hoje, simulados_gabaritados_hoje")
      .eq("user_id", context.userId)
      .eq("data", dia)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    let existenteFinal = existente;
    if (erroBusca && /maior_acertos_dia|total_questoes_melhor_dia|simulados_dia|column|schema cache/i.test(erroBusca.message ?? "")) {
      const retry = await (supabaseAdmin as any).from("historico_ranking")
        .select("id, pontuacao_dia, simulados_aprovados_hoje, simulados_gabaritados_hoje")
        .eq("user_id", context.userId).eq("data", dia)
        .order("created_at", { ascending: true }).limit(1).maybeSingle();
      if (retry.error) throw new Error(`Não foi possível gravar os pontos do ranking (historico_ranking): ${causa(retry.error)}`);
      existenteFinal = retry.data;
    } else if (erroBusca) {
      throw new Error(`Não foi possível gravar os pontos do ranking (historico_ranking): ${causa(erroBusca)}`);
    }

    if (existenteFinal) {
      let { error } = await (supabaseAdmin as any)
        .from("historico_ranking")
        .update({
          pontuacao_dia: Number(existenteFinal.pontuacao_dia ?? 0) + pontos,
          maior_acertos_dia: Math.max(Number(existenteFinal.maior_acertos_dia ?? 0), Math.max(0, Math.floor(Number(data.acertos) || 0))),
          total_questoes_melhor_dia: Math.max(0, Math.floor(Number(data.acertos) || 0)) >= Number(existenteFinal.maior_acertos_dia ?? 0)
            ? Math.max(1, Math.floor(Number(data.totalQuestoes) || 30))
            : Number(existenteFinal.total_questoes_melhor_dia ?? 30),
          simulados_dia: Number(existenteFinal.simulados_dia ?? 0) + 1,
          simulados_aprovados_hoje: Number(existenteFinal.simulados_aprovados_hoje ?? 0) + (data.aprovado ? 1 : 0),
          simulados_gabaritados_hoje: Number(existenteFinal.simulados_gabaritados_hoje ?? 0) + (data.gabaritado ? 1 : 0),
        })
        .eq("id", existenteFinal.id);
      if (error && /maior_acertos_dia|total_questoes_melhor_dia|simulados_dia|column|schema cache/i.test(error.message ?? "")) {
        ({ error } = await (supabaseAdmin as any).from("historico_ranking").update({
          pontuacao_dia: Number(existenteFinal.pontuacao_dia ?? 0) + pontos,
          simulados_aprovados_hoje: Number(existenteFinal.simulados_aprovados_hoje ?? 0) + (data.aprovado ? 1 : 0),
          simulados_gabaritados_hoje: Number(existenteFinal.simulados_gabaritados_hoje ?? 0) + (data.gabaritado ? 1 : 0),
        }).eq("id", existenteFinal.id));
      }
      if (error) {
        throw new Error(`Não foi possível gravar os pontos do ranking (historico_ranking): ${causa(error)}`);
      }
    } else {
      let { error } = await (supabaseAdmin as any).from("historico_ranking").insert({
        user_id: context.userId,
        data: dia,
        pontuacao_dia: pontos,
        maior_acertos_dia: Math.max(0, Math.floor(Number(data.acertos) || 0)),
        total_questoes_melhor_dia: Math.max(1, Math.floor(Number(data.totalQuestoes) || 30)),
        simulados_dia: 1,
        simulados_aprovados_hoje: data.aprovado ? 1 : 0,
        simulados_gabaritados_hoje: data.gabaritado ? 1 : 0,
      });
      if (error && /maior_acertos_dia|total_questoes_melhor_dia|simulados_dia|column|schema cache/i.test(error.message ?? "")) {
        ({ error } = await (supabaseAdmin as any).from("historico_ranking").insert({
          user_id: context.userId, data: dia, pontuacao_dia: pontos,
          simulados_aprovados_hoje: data.aprovado ? 1 : 0,
          simulados_gabaritados_hoje: data.gabaritado ? 1 : 0,
        }));
      }
      if (error) {
        throw new Error(`Não foi possível gravar os pontos do ranking (historico_ranking): ${causa(error)}`);
      }
    }
    return { ok: true, pontos };
  });
