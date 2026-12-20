// Follow-up da oferta 3h — servidor (painel + execução automática).
// DESLIGADO por padrão (config.followupAtivo). Agendador externo chama
// runFollowupOferta a cada 10–15min (mesmo do follow-up Pix).
// Duas chamadas: 15min após o cadastro e faltando 1h15 para acabar.
// Unique user+marco = nunca duplicar;
// janela de envio 08h–20h Brasília; para ao comprar.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parseConfig, marcoDevido, textoFollowup, horasRestantes, type ConfigOferta } from "@/lib/oferta-24h";

async function requireSuperAdmin(context: { supabase: any; userId: string }) {
  const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (isAdmin === true) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
  const { data: u } = await supabaseAdmin.auth.admin.getUserById(context.userId);
  if (u?.user?.email !== SUPER_ADMIN_EMAIL) throw new Error("Acesso negado.");
}
async function lerConfig(): Promise<ConfigOferta> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("app_settings").select("value").eq("key", "oferta_24h").maybeSingle();
  return parseConfig(data?.value ? JSON.parse(data.value) : null);
}

/** Painel Super Admin: quem recebeu, marco, horário e status. */
export const listarFollowupOferta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { limit?: number }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: logs, error } = await supabaseAdmin
      .from("followup_oferta_log")
      .select("user_id, marco, status, erro, created_at")
      .order("created_at", { ascending: false })
      .limit(Math.min(500, data.limit ?? 200));
    if (error) throw new Error(error.message);
    const ids = [...new Set((logs ?? []).map((l: any) => l.user_id))];
    const { data: profiles } = ids.length
      ? await supabaseAdmin.from("profiles").select("id, display_name, phone, email").in("id", ids)
      : { data: [] };
    const porId = new Map((profiles ?? []).map((p: any) => [p.id, p]));
    return (logs ?? []).map((l: any) => ({
      nome: porId.get(l.user_id)?.display_name ?? "—",
      telefone: porId.get(l.user_id)?.phone ?? "",
      marco: l.marco, status: l.status, erro: l.erro, horario: l.created_at,
    }));
  });

/** Execução automática (agendador). Não envia se followupAtivo=false. */
export async function runFollowupOferta(agora = new Date()) {
  const cfg = await lerConfig();
  if (!cfg.followupAtivo) return { enviados: 0, motivo: "desligado" };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { sendWhatsAppSequence } = await import("@/lib/viperconnect");
  const desde = new Date(agora.getTime() - cfg.janelaHoras * 3600_000).toISOString();
  const { data: profiles, error } = await supabaseAdmin
    .from("profiles")
    .select("id, display_name, phone, access_reason, status, created_at")
    .gte("created_at", desde).limit(500);
  if (error) throw new Error(error.message);
  let enviados = 0;
  for (const p of profiles ?? []) {
    if (!p.phone?.trim() || p.access_reason === "pago") continue; // comprou = para
    const { data: logs } = await supabaseAdmin
      .from("followup_oferta_log").select("marco").eq("user_id", p.id).eq("status", "sent");
    const marco = marcoDevido(p.created_at, cfg, (logs ?? []).map((l: any) => l.marco), false, agora);
    if (!marco) continue;
    // Reserva atômica (unique user+marco): dois jobs nunca duplicam.
    const { error: claimErr } = await supabaseAdmin
      .from("followup_oferta_log").insert({ user_id: p.id, marco, status: "sent" });
    if (claimErr) continue;
    try {
      await sendWhatsAppSequence({
        to: p.phone, name: p.display_name ?? "",
        body: textoFollowup(p.display_name ?? "", horasRestantes(p.created_at, cfg, agora), cfg, marco),
      });
      enviados++;
    } catch (e: any) {
      // Falhou: apaga a reserva para tentar de novo, sem queimar o marco.
      await supabaseAdmin.from("followup_oferta_log").delete().eq("user_id", p.id).eq("marco", marco);
      await supabaseAdmin.from("followup_oferta_log")
        .insert({ user_id: p.id, marco: `${marco}-falha-${Date.now()}`, status: "falhou", erro: String(e?.message ?? e).slice(0, 300) });
    }
  }
  return { enviados };
}

/** Status visível no painel: última execução, erro e próxima esperada. */
export const statusFollowupOferta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireSuperAdmin(context);
    const cfg = await lerConfig();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("followup_execucoes")
      .select("executado_em, status, enviados, detalhe")
      .order("executado_em", { ascending: false }).limit(1);
    if (error) return { ligado: cfg.followupAtivo, ultima: null, aviso: "Agendador nunca executou (tabela de execuções ausente ou vazia)." };
    const ultima = data?.[0] ?? null;
    return {
      ligado: cfg.followupAtivo,
      ultima,
      proximaEsperada: ultima ? new Date(new Date(ultima.executado_em).getTime() + 15 * 60_000).toISOString() : null,
      aviso: !cfg.followupAtivo ? "Follow-up DESLIGADO no interruptor acima."
        : !ultima ? "Ligado, mas o agendador nunca chamou o endpoint."
        : null,
    };
  });
