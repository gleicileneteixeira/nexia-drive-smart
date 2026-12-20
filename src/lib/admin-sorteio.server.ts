// Sorteio/presente da live: kit completo por 30 dias, NÃO vitalício.
// Diferente de alterarPacoteUsuario (Pix conferido = pago + vitalício),
// aqui: access_reason="sorteio", expires_at = hoje + 30 dias e
// NENHUMA venda/pagamento é registrado. Ao vencer, isProfileExpired
// fecha o acesso e a pessoa volta para a oferta (conversão).
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function requireSuperAdmin(context: { supabase: any; userId: string }) {
  const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (isAdmin === true) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
  const { data: u } = await supabaseAdmin.auth.admin.getUserById(context.userId);
  if (u?.user?.email !== SUPER_ADMIN_EMAIL) throw new Error("Acesso negado.");
}

// Kit do sorteio = kit completo SEM o grupo do WhatsApp (decisão dela:
// grupo não expira sozinho e ela não quer ter que tirar a pessoa depois).
export const RECURSOS_KIT_SORTEIO = ["simulado", "feed", "material", "pre-teste"];
export const DIAS_SORTEIO = 30;

/** Fim do sorteio: 30 dias a partir de agora, no fim do dia (Brasília). */
export function fimSorteio(agora = new Date()): Date {
  const fim = new Date(agora.getTime() + DIAS_SORTEIO * 24 * 3600_000);
  // 23:59:59 em America/Sao_Paulo (UTC-3, sem horário de verão).
  fim.setUTCHours(23 + 3, 59, 59, 0);
  return fim;
}

/**
 * Concede o kit completo de sorteio/presente por 30 dias.
 * Travas: nunca rebaixa quem já pagou (vitalício) nem encurta um
 * acesso que já vale por mais tempo. Não cria venda nem pagamento.
 */
export const concederSorteioKit30 = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {
    userId: string;
    /** Motivo editável: "Vencedora do sorteio", "Mais toques na live" ou outro texto dela. */
    motivo?: string;
    /** Mensagem de boas-vindas já conferida/editada na prévia. */
    mensagem?: string;
    /** Só envia se ela aprovar na tela (marcado). Padrão: não disparar. */
    enviarMensagem?: boolean;
  }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile, error: profErr } = await supabaseAdmin
      .from("profiles")
      .select("display_name, phone, access_reason, status, expires_at")
      .eq("id", data.userId)
      .maybeSingle();
    if (profErr) throw new Error(profErr.message);
    if (!profile) throw new Error("Usuário não encontrado.");

    // Quem pagou é vitalício: sorteio não pode rebaixar compradora.
    if (profile.access_reason === "pago") {
      throw new Error("Esta pessoa já pagou (acesso vitalício). Sorteio de 30 dias não foi aplicado para não rebaixar o acesso dela.");
    }
    const { data: compra } = await supabaseAdmin
      .from("pix_transactions")
      .select("txid")
      .eq("user_id", data.userId)
      .eq("status", "CONCLUIDA")
      .limit(1)
      .maybeSingle();
    if (compra) {
      throw new Error("Esta pessoa já tem compra concluída registrada. Sorteio de 30 dias não foi aplicado para não rebaixar o acesso dela.");
    }

    const fim = fimSorteio();
    if (profile.expires_at && new Date(profile.expires_at) > fim) {
      throw new Error(
        `O acesso atual dela já vale até ${new Date(profile.expires_at).toLocaleDateString("pt-BR")}, depois do fim do sorteio. Nada foi alterado para não encurtar o acesso.`,
      );
    }

    const motivo = (data.motivo ?? "").trim().slice(0, 120) || "Vencedora do sorteio";

    // Kit completo na plataforma (origem sorteio + motivo, sem venda).
    const { error: entErr } = await supabaseAdmin.from("user_entitlements").upsert(
      RECURSOS_KIT_SORTEIO.map((recurso) => ({ user_id: data.userId, recurso, origem: `sorteio: ${motivo}`.slice(0, 160) })),
      { onConflict: "user_id,recurso" },
    );
    if (entErr) {
      if (/user_entitlements|relation|schema cache/i.test(entErr.message)) {
        throw new Error("A tabela de pacotes ainda não existe no banco — cole o SQL da oferta no Supabase antes de conceder sorteio.");
      }
      throw new Error(entErr.message);
    }

    const { error: updErr } = await supabaseAdmin
      .from("profiles")
      .update({
        status: "ativo",
        access_status: "active",
        access_reason: "sorteio",
        expires_at: fim.toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.userId);
    if (updErr) throw new Error(updErr.message);

    // Sem grupo do WhatsApp no sorteio: nada a adicionar/remover.

    // Boas-vindas no WhatsApp: SÓ se ela aprovou na prévia (marcou o
    // envio). Sem aprovação, nada dispara. Falha não desfaz o sorteio.
    let whatsapp: "enviado" | "sem-telefone" | "falhou" | "nao-aprovado" = "nao-aprovado";
    let whatsappErro: string | null = null;
    if (data.enviarMensagem === true) {
      const phone = (profile.phone ?? "").trim();
      const body = (data.mensagem ?? "").trim();
      if (!phone) whatsapp = "sem-telefone";
      else if (!body) { whatsapp = "falhou"; whatsappErro = "Mensagem vazia na prévia."; }
      else {
        try {
          const { sendWhatsAppMessage } = await import("@/lib/viperconnect");
          const res = await sendWhatsAppMessage({ to: phone, body });
          if (res.ok) whatsapp = "enviado";
          else { whatsapp = "falhou"; whatsappErro = res.error ?? "envio recusado"; }
        } catch (e) {
          whatsapp = "falhou";
          whatsappErro = e instanceof Error ? e.message : String(e);
        }
      }
    }

    return { ok: true, expiresAt: fim.toISOString(), dias: DIAS_SORTEIO, motivo, whatsapp, whatsappErro };
  });
