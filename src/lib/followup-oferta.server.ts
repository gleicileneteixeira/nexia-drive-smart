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

/**
 * Aviso de fim do sorteio (kit completo 30 dias): faltando até 3 dias,
 * uma vez por data de fim, janela 08h–20h Brasília. Só roda dentro de
 * runFollowupOferta, ou seja: follow-up DESLIGADO = nada dispara.
 * Quem comprou (access_reason pago) nunca recebe.
 */
async function runAvisoFimSorteio(agora: Date): Promise<number> {
  const horaBrasilia = (agora.getUTCHours() + 24 - 3) % 24;
  if (horaBrasilia < 8 || horaBrasilia >= 20) return 0;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { sendWhatsAppSequence } = await import("@/lib/viperconnect");
  const em3Dias = new Date(agora.getTime() + 3 * 24 * 3600_000).toISOString();
  const { data: sorteadas, error } = await supabaseAdmin
    .from("profiles")
    .select("id, display_name, phone, expires_at")
    .eq("access_reason", "sorteio")
    .eq("status", "ativo")
    .gt("expires_at", agora.toISOString())
    .lte("expires_at", em3Dias)
    .limit(100);
  if (error) throw new Error(error.message);
  let enviados = 0;
  for (const p of sorteadas ?? []) {
    if (!p.phone?.trim() || !p.expires_at) continue;
    // Marco único por data de fim: renovou o sorteio, avisa de novo no novo fim.
    const marco = `sorteio-fim-${p.expires_at.slice(0, 10)}`;
    const { error: claimErr } = await supabaseAdmin
      .from("followup_oferta_log").insert({ user_id: p.id, marco, status: "sent" });
    if (claimErr) continue; // já avisada deste fim
    const primeiro = (p.display_name ?? "").trim().split(/\s+/)[0] || "aluna";
    const fimLabel = new Date(p.expires_at).toLocaleDateString("pt-BR");
    try {
      await sendWhatsAppSequence({
        to: p.phone, name: p.display_name ?? "",
        body:
          `Oi, ${primeiro}! 💖 Seu kit completo de sorteio da CNH Fora da Caixinha termina em ${fimLabel}.\n\n` +
          `Não perde seu ritmo de estudos! Garante seu acesso vitalício e continua com simulados, material, pré-teste e ainda entra no grupo de estudos, sem prazo para acabar. 🚗💨`,
      });
      enviados++;
    } catch (e: any) {
      await supabaseAdmin.from("followup_oferta_log").delete().eq("user_id", p.id).eq("marco", marco);
      await supabaseAdmin.from("followup_oferta_log")
        .insert({ user_id: p.id, marco: `${marco}-falha-${Date.now()}`, status: "falhou", erro: String(e?.message ?? e).slice(0, 300) });
    }
  }
  return enviados;
}

/** Execução automática (agendador). Não envia se followupAtivo=false. */
export async function runFollowupOferta(agora = new Date()) {
  const cfg = await lerConfig();
  if (!cfg.followupAtivo) return { enviados: 0, motivo: "desligado" };
  // Botão de emergência (Gestão de fluxos): nasce desligado e para só
  // follow-up/recuperação, sem desligar os outros disparos.
  const { supabaseAdmin: sbGestao } = await import("@/integrations/supabase/client.server");
  const { data: gestao } = await sbGestao.from("app_settings").select("value")
    .eq("key", "gestao_potente_fluxos").maybeSingle();
  let emergenciaLigada = false;
  try { emergenciaLigada = JSON.parse(gestao?.value ?? "{}").followupRecuperacaoAtivo === true; } catch { emergenciaLigada = false; }
  if (!emergenciaLigada) return { enviados: 0, motivo: "followup-recuperacao-desligado-emergencia" };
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
  enviados += await runAvisoFimSorteio(agora);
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

/**
 * Alertas da Central (só leitura, super admin):
 * - sorteioVencendo: kit de sorteio ativo vencendo em até 7 dias
 *   (o aviso automático no WhatsApp sai faltando 3 dias; aqui ela vê antes).
 * - pendentesRecuperacao: pendente de pagamento, sem compra, COM telefone
 *   — ou seja, dá para chamar no WhatsApp para recuperar a venda.
 * Nada é enviado nem alterado aqui.
 */
export const alertasCentralRecuperacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const agora = new Date();
    const em7Dias = new Date(agora.getTime() + 7 * 24 * 3600_000).toISOString();

    const { data: sorteios, error: sortErr } = await supabaseAdmin
      .from("profiles")
      .select("expires_at")
      .eq("access_reason", "sorteio")
      .eq("status", "ativo")
      .gt("expires_at", agora.toISOString())
      .lte("expires_at", em7Dias)
      .order("expires_at", { ascending: true })
      .limit(500);
    if (sortErr) throw new Error(sortErr.message);

    const { data: pendentes, error: pendErr } = await supabaseAdmin
      .from("profiles")
      .select("phone, access_reason")
      .eq("status", "pendente_pagamento")
      .limit(1000);
    if (pendErr) throw new Error(pendErr.message);
    const pendentesRecuperacao = (pendentes ?? []).filter(
      (p) => p.phone?.trim() && p.access_reason !== "pago",
    ).length;

    return {
      sorteioVencendo: (sorteios ?? []).length,
      sorteioProximoFim: sorteios?.[0]?.expires_at ?? null,
      pendentesRecuperacao,
    };
  });
