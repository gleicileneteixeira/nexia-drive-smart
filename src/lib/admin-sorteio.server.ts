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

// Kit do sorteio = simulado + material/Feed + pré-teste por 30 dias,
// SEM grupo: grupo é só de quem PAGOU o item, ou link manual da Gleice
// fora do aplicativo (ela filtra quem participa). Pré-teste liberado
// para ganhador/exceção sem pagamento (regra dela, 2026-12-25).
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
    /** Mesma tela exceção/personalizada: fim escolhido (ISO). Sem = 30 dias. */
    fimIso?: string;
    /** Recursos ligados na tela. Sem = simulado+feed+material+pré-teste, sem grupo. Grupo é sempre removido aqui. */
    recursos?: string[];
    /** Exceção paga mais barata: valor registrado, nunca vira venda normal. */
    valorPagoCentavos?: number;
    metodoPagamento?: string | null;
    /** Confirmação escrita antiga (grupo); grupo não é mais aceito nesta liberação. */
    confirmouSemPagamento?: boolean;
    /** sorteio_live = atalho 30d; personalizada/outro = mesma tela ajustada. */
    motivoTipo?: string;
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

    const fim = data.fimIso ? new Date(data.fimIso) : fimSorteio();
    if (Number.isNaN(fim.getTime()) || fim <= new Date() || fim.getTime() > Date.now() + 400 * 24 * 3600_000) {
      throw new Error("Data de fim inválida: escolha um fim futuro de até 1 ano.");
    }
    const permitidos = ["simulado", "feed", "material", "pre-teste", "grupo"];
    // Grupo nunca entra por exceção/sorteio, mesmo se a tela mandar:
    // só quem pagou o item, ou a Gleice mandando o link manualmente.
    const recursos = [...new Set((data.recursos?.length ? data.recursos : RECURSOS_KIT_SORTEIO).filter((r) => permitidos.includes(r) && r !== "grupo"))];
    if (!recursos.includes("simulado") && !recursos.includes("material") && !recursos.includes("feed")) {
      throw new Error("Ligue pelo menos simulado ou material/Feed.");
    }
    const valorCentavos = data.valorPagoCentavos ?? 0;
    if (!Number.isInteger(valorCentavos) || valorCentavos < 0 || valorCentavos > 100000) {
      throw new Error("Valor pago inválido: informe em reais ou deixe R$ 0,00 se for grátis.");
    }
    const metodo = data.metodoPagamento ?? null;
    if (valorCentavos > 0 && !["pix_fora_plataforma", "cartao", "dinheiro", "outro"].includes(metodo ?? "")) {
      throw new Error("Exceção paga mais barata: escolha o método do pagamento.");
    }
    if (valorCentavos === 0 && metodo) {
      throw new Error("Sem valor pago é exceção grátis: deixe o método em sem pagamento.");
    }
    if (profile.expires_at && new Date(profile.expires_at) > fim) {
      throw new Error(
        `O acesso atual dela já vale até ${new Date(profile.expires_at).toLocaleDateString("pt-BR")}, depois do fim do sorteio. Nada foi alterado para não encurtar o acesso.`,
      );
    }

    const motivo = (data.motivo ?? "").trim().slice(0, 120) || "Vencedora do sorteio";
    const motivoTipo = ["sorteio_live", "personalizada", "outro"].includes(data.motivoTipo ?? "") ? data.motivoTipo! : "sorteio_live";
    const registro = `excecao:${motivoTipo} ${motivo} | fim ${fim.toISOString()} | ${valorCentavos > 0 ? `valor ${(valorCentavos / 100).toFixed(2)} metodo ${metodo} nao-venda` : "gratis nao-venda"} | por ${context.userId}`.slice(0, 240);
    // Não tirar recurso que ela já tem por exceção registrada anterior;
    // grupo antigo sai sempre (regra nova) e pré-teste antigo sem
    // registro de exceção é o vazamento e sai.
    const { data: atuais } = await supabaseAdmin.from("user_entitlements").select("recurso, origem").eq("user_id", data.userId);
    const perdidos = (atuais ?? []).filter((e: any) => permitidos.includes(e.recurso) && !recursos.includes(e.recurso)
      && e.recurso !== "grupo"
      && !(e.recurso === "pre-teste" && !String(e.origem ?? "").startsWith("excecao:")));
    if (perdidos.length && profile.status === "ativo" && (!profile.expires_at || new Date(profile.expires_at) > new Date())) {
      throw new Error(`Esta liberação tiraria acesso que ela já tem: ${perdidos.map((e: any) => e.recurso).join(", ")}. Nada foi alterado.`);
    }

    // Kit completo na plataforma (origem sorteio + motivo, sem venda).
    const { error: entErr } = await supabaseAdmin.from("user_entitlements").upsert(
      recursos.map((recurso) => ({ user_id: data.userId, recurso, origem: registro })),
      { onConflict: "user_id,recurso" },
    );
    if (entErr) {
      if (/user_entitlements|relation|schema cache/i.test(entErr.message)) {
        throw new Error(`Tabela de liberações (user_entitlements) existe, mas o servidor não conseguiu gravar nela: ${entErr.message}. Confira permissões/GRANT no Supabase.`);
      }
      throw new Error(entErr.message);
    }

    // Desligado na tela sai do banco (grupo sempre desligado aqui).
    const desligados = permitidos.filter((r) => !recursos.includes(r));
    const { error: delErr } = await supabaseAdmin
      .from("user_entitlements")
      .delete()
      .eq("user_id", data.userId)
      .in("recurso", desligados);
    if (delErr && !/user_entitlements|relation|schema cache/i.test(delErr.message)) {
      throw new Error(delErr.message);
    }

    const { error: updErr } = await supabaseAdmin
      .from("profiles")
      .update({
        status: "ativo",
        access_status: "active",
        access_reason: motivoTipo === "sorteio_live" && !data.fimIso && valorCentavos === 0 ? "sorteio" : "excecao",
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

    return { ok: true, expiresAt: fim.toISOString(), dias: DIAS_SORTEIO, motivo, recursos, valorPagoCentavos: valorCentavos, whatsapp, whatsappErro };
  });
