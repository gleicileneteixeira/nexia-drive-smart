import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export interface UserPointsRankingEntry {
  userId: string;
  displayName: string;
  points: number;
  isCurrentUser: boolean;
}

/**
 * Ranking semanal (segunda a domingo, Brasília) lido e gravado DIRETO
 * em historico_ranking pelo servidor (service_role).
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

/** Segunda-feira (início da semana) e a segunda seguinte, em Brasília. */
function semanaBrasilia(): { inicio: string; fimExclusivo: string } {
  const agora = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const dia = agora.getDay(); // 0 dom .. 6 sáb
  const volta = dia === 0 ? 6 : dia - 1;
  const segunda = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - volta);
  const proximaSegunda = new Date(segunda.getFullYear(), segunda.getMonth(), segunda.getDate() + 7);
  const fmt = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  return { inicio: fmt(segunda), fimExclusivo: fmt(proximaSegunda) };
}

async function rankingDireto(userId: string): Promise<UserPointsRankingEntry[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { inicio, fimExclusivo } = semanaBrasilia();

  // Lê a semana inteira em páginas de 1000 (sem corte silencioso).
  const pontos = new Map<string, number>();
  const PAGINA = 1000;
  for (let de = 0; ; de += PAGINA) {
    const { data: historico, error } = await (supabaseAdmin as any)
      .from("historico_ranking")
      .select("user_id, pontuacao_dia")
      .gte("data", inicio)
      .lt("data", fimExclusivo)
      .order("data", { ascending: true })
      .order("user_id", { ascending: true })
      .range(de, de + PAGINA - 1);
    if (error) {
      throw new Error(`Não foi possível carregar o ranking (historico_ranking): ${causa(error)}`);
    }
    for (const linha of historico ?? []) {
      if (!linha.user_id) continue;
      pontos.set(linha.user_id, (pontos.get(linha.user_id) ?? 0) + Number(linha.pontuacao_dia ?? 0));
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
      isCurrentUser: id === userId,
    }))
    .sort((a, b) => b.points - a.points || a.userId.localeCompare(b.userId))
    .slice(0, 10);
}

export const fetchRankingSemanal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => rankingDireto(context.userId));

export const fetchUserPointsRanking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => rankingDireto(context.userId));

/**
 * Grava os pontos do simulado concluído direto no servidor.
 * Qualquer falha sobe com a causa — quem chama mostra na tela,
 * nunca engole em silêncio.
 */
export const registrarPontosRanking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { pontos: number; aprovado?: boolean; gabaritado?: boolean }) => d)
  .handler(async ({ context, data }) => {
    const pontos = Math.max(0, Math.min(1000, Math.floor(Number(data.pontos) || 0)));
    if (!pontos) return { ok: true, pontos: 0 };
    const dia = hojeBrasilia();

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existente, error: erroBusca } = await (supabaseAdmin as any)
      .from("historico_ranking")
      .select("id, pontuacao_dia, simulados_aprovados_hoje, simulados_gabaritados_hoje")
      .eq("user_id", context.userId)
      .eq("data", dia)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (erroBusca) {
      throw new Error(`Não foi possível gravar os pontos do ranking (historico_ranking): ${causa(erroBusca)}`);
    }

    if (existente) {
      const { error } = await (supabaseAdmin as any)
        .from("historico_ranking")
        .update({
          pontuacao_dia: Number(existente.pontuacao_dia ?? 0) + pontos,
          simulados_aprovados_hoje: Number(existente.simulados_aprovados_hoje ?? 0) + (data.aprovado ? 1 : 0),
          simulados_gabaritados_hoje: Number(existente.simulados_gabaritados_hoje ?? 0) + (data.gabaritado ? 1 : 0),
        })
        .eq("id", existente.id);
      if (error) {
        throw new Error(`Não foi possível gravar os pontos do ranking (historico_ranking): ${causa(error)}`);
      }
    } else {
      const { error } = await (supabaseAdmin as any).from("historico_ranking").insert({
        user_id: context.userId,
        data: dia,
        pontuacao_dia: pontos,
        simulados_aprovados_hoje: data.aprovado ? 1 : 0,
        simulados_gabaritados_hoje: data.gabaritado ? 1 : 0,
      });
      if (error) {
        throw new Error(`Não foi possível gravar os pontos do ranking (historico_ranking): ${causa(error)}`);
      }
    }
    return { ok: true, pontos };
  });
