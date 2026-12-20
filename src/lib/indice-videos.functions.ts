import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  agregarDiarias,
  agregarPeriodo,
  validarPeriodo,
  fonteVideoQuestao,
  inicioJanela,
  normalizarVideoQuestao,
  type EstatisticaQuestao,
  type FonteVideoQuestao,
  type JanelaErradas,
  type PeriodoErradas,
  type VinculoVideoQuestao,
} from "@/lib/indice-videos";

/**
 * Ranking "Erradas" + índice de vídeos — SOMENTE super admin.
 * Agregados de outras alunas nunca vão para conta comum: a checagem
 * é no servidor, pelo e-mail da super admin, antes de qualquer leitura.
 * Consulta limitada: servidor agrega contadores e devolve só o topo
 * (300); o navegador nunca varre histórico.
 */

async function requireSuperAdmin(context: { userId: string }): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
  const { data: u } = await supabaseAdmin.auth.admin.getUserById(context.userId);
  if (u?.user?.email !== SUPER_ADMIN_EMAIL) throw new Error("Acesso negado.");
}

export interface IndiceVideosResposta {
  janela: JanelaErradas | "personalizado";
  periodo: PeriodoErradas | null;
  /** false = tabela do período ainda não criada (SQL pendente). */
  tabelaPeriodoPronta: boolean;
  tabelaVideoPronta: boolean;
  stats: EstatisticaQuestao[];
  videosFeitos: string[];
  videos: VinculoVideoQuestao[];
}

export const getIndiceVideos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { janela?: JanelaErradas; periodo?: PeriodoErradas | null }) => d)
  .handler(async ({ data, context }): Promise<IndiceVideosResposta> => {
    await requireSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Padrão dela: Hoje. Ela troca para 7/30 dias ou personalizado
    // (De/Até) quando quiser — nada foi tirado, 15 segue aceito.
    const periodo = validarPeriodo(data.periodo);
    const janela: JanelaErradas = data.janela === 7 || data.janela === 15 || data.janela === 30 ? data.janela : 1;

    let stats: EstatisticaQuestao[] = [];
    let tabelaPeriodoPronta = true;
    const desde = periodo ? periodo.inicio : inicioJanela(janela);
    const ate = periodo ? periodo.fim : new Date().toISOString().slice(0, 10);
    const linhas: Array<{ question_id: string; dia: string; acertos: number; erros: number }> = [];
    const PAGE = 1000;
    for (let from = 0; ; from += PAGE) {
      const { data: rows, error } = await (supabaseAdmin as any)
        .from("question_answer_daily")
        .select("question_id, dia, acertos, erros")
        .gte("dia", desde)
        .lte("dia", ate)
        .range(from, from + PAGE - 1);
      if (error) {
        tabelaPeriodoPronta = false;
        break;
      }
      linhas.push(...(rows ?? []));
      if (!rows || rows.length < PAGE) break;
    }
    stats = periodo ? agregarPeriodo(linhas, periodo, 300) : agregarDiarias(linhas, janela, new Date(), 300);

    const { data: marcas, error: marcaErro } = await (supabaseAdmin as any)
      .from("question_video_marks")
      .select("question_id, video_feito, video_url, video_source")
      .limit(1000);
    const videos: VinculoVideoQuestao[] = marcaErro ? [] : (marcas ?? [])
      .map((m: any) => {
        const url = normalizarVideoQuestao(m.video_url);
        return url ? { question_id: m.question_id, video_url: url, video_source: fonteVideoQuestao(url, m.video_source) } : null;
      })
      .filter(Boolean);

    return {
      janela: periodo ? "personalizado" : janela,
      periodo,
      tabelaPeriodoPronta,
      tabelaVideoPronta: !marcaErro,
      stats,
      videosFeitos: marcaErro ? [] : (marcas ?? []).filter((m: any) => m.video_feito).map((m: any) => m.question_id),
      videos,
    };
  });

export const setVideoFeito = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { questionId: string; feito: boolean }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("question_video_marks")
      .upsert(
        {
          question_id: data.questionId,
          video_feito: data.feito,
          feito_em: data.feito ? new Date().toISOString() : null,
          updated_by: context.userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "question_id" },
      );
    if (error) {
      throw new Error(
        "Tabela de marcação de vídeo ainda não existe — cole o SQL do índice de vídeos uma vez.",
      );
    }
    return { ok: true };
  });

/**
 * Alimenta o agregado diário leve (7/15 dias) ao concluir simulado.
 * Só contadores por questão/dia, sem dado pessoal. Se a tabela/função
 * ainda não existir, devolve ok:false sem quebrar a conclusão.
 */
export const registrarRespostasDiarias = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { respostas: Array<{ question_id: string; correct: boolean }> }) => d)
  .handler(async ({ data }) => {
    const respostas = (data.respostas ?? []).slice(0, 60);
    if (!respostas.length) return { ok: true };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).rpc("registrar_respostas_diarias", {
      p_respostas: respostas,
    });
    return { ok: !error };
  });

const SQL_VIDEO_MSG =
  "Tabela de vídeo da questão ainda não está pronta — cole uma vez o SQL do índice de vídeos. Nada foi salvo.";

/**
 * Postar/substituir/remover o vídeo de explicação de uma questão.
 * Só super admin. Anexar marca feito automaticamente; remover só
 * desfaz o vínculo (não apaga o arquivo do R2).
 */
export const setVideoQuestao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { questionId: string; videoUrl: string | null; videoSource?: FonteVideoQuestao }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context);
    const url = data.videoUrl ? normalizarVideoQuestao(data.videoUrl) : null;
    if (data.videoUrl && !url) {
      throw new Error("Link de vídeo inválido. Use upload de arquivo ou link https do YouTube, TikTok ou Instagram.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("question_video_marks")
      .upsert(
        {
          question_id: data.questionId,
          video_feito: Boolean(url),
          feito_em: url ? new Date().toISOString() : null,
          video_url: url,
          video_source: url ? fonteVideoQuestao(url, data.videoSource) : null,
          updated_by: context.userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "question_id" },
      );
    if (error) throw new Error(SQL_VIDEO_MSG);
    return { ok: true, videoUrl: url };
  });

async function requireAcessoSimulado(context: { userId: string }): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
  const { data: u } = await supabaseAdmin.auth.admin.getUserById(context.userId);
  if (u?.user?.email === SUPER_ADMIN_EMAIL) return;
  const { data: perfil } = await (supabaseAdmin as any)
    .from("profiles")
    .select("status, access_reason, access_status")
    .eq("id", context.userId)
    .maybeSingle();
  if (!perfil || perfil.access_status === "blocked" || perfil.status === "bloqueado") {
    throw new Error("Acesso negado.");
  }
  const { data: itens } = await (supabaseAdmin as any)
    .from("user_entitlements")
    .select("recurso")
    .eq("user_id", context.userId);
  if (Array.isArray(itens) && itens.length > 0) {
    if (!itens.some((i: any) => i.recurso === "simulado")) throw new Error("Acesso negado.");
    return;
  }
  // Legado pago / liberação manual sem linha de entitlement.
  const motivo = String(perfil.access_reason ?? "");
  if (perfil.status !== "ativo" || !["pago", "manual", "legado", "liberado"].includes(motivo)) {
    throw new Error("Acesso negado.");
  }
}

/**
 * Vídeos das questões do simulado atual, só para quem tem acesso ao
 * simulado (mesma regra de compra). Sem SQL: lista vazia, sem play.
 */
export const getVideosQuestoes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { questionIds: string[] }) => d)
  .handler(async ({ data, context }): Promise<{ videos: VinculoVideoQuestao[]; tabelaPronta: boolean }> => {
    await requireAcessoSimulado(context);
    const ids = [...new Set((data.questionIds ?? []).filter(Boolean))].slice(0, 60);
    if (!ids.length) return { videos: [], tabelaPronta: true };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await (supabaseAdmin as any)
      .from("question_video_marks")
      .select("question_id, video_url, video_source")
      .in("question_id", ids)
      .not("video_url", "is", null);
    if (error) return { videos: [], tabelaPronta: false };
    const videos = (rows ?? [])
      .map((m: any) => {
        const url = normalizarVideoQuestao(m.video_url);
        return url ? { question_id: m.question_id, video_url: url, video_source: fonteVideoQuestao(url, m.video_source) } : null;
      })
      .filter(Boolean) as VinculoVideoQuestao[];
    return { videos, tabelaPronta: true };
  });
