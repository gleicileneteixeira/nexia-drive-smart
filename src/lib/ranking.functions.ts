import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export interface UserPointsRankingEntry {
  userId: string;
  displayName: string;
  points: number;
  isCurrentUser: boolean;
}

type LinhaRanking = { user_id: string; display_name: string; total_points: number | string };

function mapear(data: LinhaRanking[] | null | undefined, userId: string): UserPointsRankingEntry[] {
  return (data ?? []).map((entry) => ({
    userId: entry.user_id,
    displayName: entry.display_name,
    points: Number(entry.total_points),
    isCurrentUser: entry.user_id === userId,
  }));
}

/** Segunda-feira (início da semana) em Brasília, como YYYY-MM-DD. */
function inicioSemanaBrasilia(): string {
  const agora = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const dia = agora.getDay(); // 0 dom .. 6 sáb
  const volta = dia === 0 ? 6 : dia - 1;
  agora.setDate(agora.getDate() - volta);
  const y = agora.getFullYear();
  const m = String(agora.getMonth() + 1).padStart(2, "0");
  const d = String(agora.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Ranking semanal lido direto de historico_ranking no servidor.
 * Não depende de função SQL colada no Supabase: se a RPC não existir
 * (era o "ranking não carrega"), a leitura direta resolve.
 */
async function rankingDireto(userId: string): Promise<UserPointsRankingEntry[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const inicio = inicioSemanaBrasilia();
  const { data: historico, error } = await (supabaseAdmin as any)
    .from("historico_ranking")
    .select("user_id, pontuacao_dia")
    .gte("data", inicio)
    .limit(5000);
  if (error) throw new Error(`Não foi possível carregar o ranking: ${error.message}`);

  const pontos = new Map<string, number>();
  for (const linha of historico ?? []) {
    pontos.set(linha.user_id, (pontos.get(linha.user_id) ?? 0) + Number(linha.pontuacao_dia ?? 0));
  }
  const ids = [...pontos.entries()].filter(([, p]) => p > 0).map(([id]) => id);
  if (!ids.length) return [];

  const { data: perfis } = await (supabaseAdmin as any)
    .from("profiles")
    .select("id, display_name, status")
    .in("id", ids);
  const nomePorId = new Map<string, string>();
  for (const p of perfis ?? []) {
    if (p.status && p.status !== "ativo") continue;
    nomePorId.set(p.id, (p.display_name ?? "").trim() || "Aluno");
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
  .handler(async ({ context }) => {
    const { data, error } = await (context.supabase as any).rpc("get_ranking_semanal");
    if (!error && data) return mapear(data, context.userId);
    return rankingDireto(context.userId);
  });

export const fetchUserPointsRanking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // A tela mostra o ranking da semana (pontos gravados por dia);
    // a RPC antiga de total não é mais o caminho principal.
    const semanal = await (context.supabase as any).rpc("get_ranking_semanal");
    if (!semanal.error && semanal.data) return mapear(semanal.data, context.userId);
    try {
      return await rankingDireto(context.userId);
    } catch {
      const { data, error } = await context.supabase.rpc("get_user_points_ranking");
      if (error) throw new Error(`Não foi possível carregar o ranking: ${error.message}`);
      return mapear(data as LinhaRanking[] | null, context.userId);
    }
  });

/**
 * Grava os pontos do simulado concluído direto no servidor,
 * sem depender da RPC registrar_pontos_ranking existir no banco.
 */
export const registrarPontosRanking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { pontos: number; aprovado?: boolean; gabaritado?: boolean }) => d)
  .handler(async ({ context, data }) => {
    const pontos = Math.max(0, Math.min(1000, Math.floor(Number(data.pontos) || 0)));
    if (!pontos) return { ok: true };
    const hoje = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
    const dia = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existente } = await (supabaseAdmin as any)
      .from("historico_ranking")
      .select("id, pontuacao_dia, simulados_aprovados_hoje, simulados_gabaritados_hoje")
      .eq("user_id", context.userId)
      .eq("data", dia)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (existente) {
      const { error } = await (supabaseAdmin as any)
        .from("historico_ranking")
        .update({
          pontuacao_dia: Number(existente.pontuacao_dia ?? 0) + pontos,
          simulados_aprovados_hoje: Number(existente.simulados_aprovados_hoje ?? 0) + (data.aprovado ? 1 : 0),
          simulados_gabaritados_hoje: Number(existente.simulados_gabaritados_hoje ?? 0) + (data.gabaritado ? 1 : 0),
        })
        .eq("id", existente.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await (supabaseAdmin as any).from("historico_ranking").insert({
        user_id: context.userId,
        data: dia,
        pontuacao_dia: pontos,
        simulados_aprovados_hoje: data.aprovado ? 1 : 0,
        simulados_gabaritados_hoje: data.gabaritado ? 1 : 0,
      });
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });
