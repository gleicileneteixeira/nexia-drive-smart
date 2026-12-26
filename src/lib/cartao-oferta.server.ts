// Cartão 1x na oferta: confirmação e liberação ÚNICAS, usadas pela
// criação, pela consulta de status e pelo webhook — as três liberam
// exatamente igual ao Pix confirmado (perfil ativo/vitalício,
// entitlements só dos itens comprados, boas-vindas e grupo só para
// quem comprou kit/grupo).
//
// Regra de segurança (mesma do Pix seguro): só libera com a cobrança
// confirmada DIRETO na Efí como "paid" E com o total da cobrança >=
// valor do pedido gravado no servidor (tx.amount, já com
// kit/material/grupo/código da live). Aviso forjado, status vindo do
// navegador ou cobrança de valor menor NÃO liberam.
//
// Ordem igual ao /api/pix/status atual: a transação só é marcada
// CONCLUIDA DEPOIS de o perfil estar ativado e conferido. Se a
// ativação falhar, volta ATIVA + liberacaoPendente (retryável pelo
// polling/webhook) — nunca sucesso falso. Boas-vindas/grupo saem uma
// única vez: só quem vence a reivindicação atômica da transação
// (update ... status != CONCLUIDA) envia; polling + webhook juntos
// não duplicam. Reparo (tx já CONCLUIDA) reativa perfil e
// entitlements sem repetir boas-vindas, igual ao Pix.

import { getCardCharge } from "@/lib/efi-card.server";
import { getPlanDays } from "@/lib/subscription";

/** Decisão pura de liberação (testável sem Efí/banco). */
export function podeLiberarCartao(params: {
  efiStatus: string;
  totalCobradoCentavos: number;
  esperadoCentavos: number;
}): boolean {
  return (
    params.efiStatus === "paid" &&
    Number.isFinite(params.totalCobradoCentavos) &&
    params.esperadoCentavos > 0 &&
    params.totalCobradoCentavos >= params.esperadoCentavos
  );
}

export type ResultadoConfirmacao =
  | { status: "CONCLUIDA" }
  | { status: "CANCELADA" }
  | { status: "ATIVA"; liberacaoPendente?: boolean };

type TxCartao = {
  status: string;
  user_id: string;
  plan_type: string | null;
  amount: number;
  created_at?: string | null;
};

/** Ativa o perfil e CONFERE (erro ou 0 linhas = não ativou). */
async function ativarPerfilCartao(tx: TxCartao, txid: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const days = getPlanDays(tx.plan_type ?? "6_months", tx.amount);
  // Expiração contada da criação da cobrança, igual ao Pix: reparar
  // depois não estende o prazo (vitalício nos planos/oferta atuais).
  const base = tx.created_at ? new Date(tx.created_at) : new Date();
  const expires = new Date(base);
  expires.setDate(expires.getDate() + days);
  const { data: perfilAtivado, error: perfilErr } = await supabaseAdmin
    .from("profiles")
    .update({
      status: "ativo",
      expires_at: expires.toISOString(),
      access_reason: "pago",
      updated_at: new Date().toISOString(),
    })
    .eq("id", tx.user_id)
    .select("id");
  if (perfilErr || !perfilAtivado?.length) {
    console.error(
      `Cartão: tx ${txid} paga na Efí, perfil NÃO ativado:`,
      perfilErr ?? "perfil não encontrado",
    );
    return false;
  }
  return true;
}

/**
 * Confirma a cobrança card_<chargeId> na Efí e, se paga pelo valor
 * inteiro do pedido, libera o acesso. Idempotente.
 */
export async function confirmarPagamentoCartao(txid: string): Promise<ResultadoConfirmacao> {
  if (!txid.startsWith("card_")) return { status: "ATIVA" };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: tx } = await supabaseAdmin
    .from("pix_transactions")
    .select("status, user_id, plan_type, amount, created_at")
    .eq("txid", txid)
    .single();
  if (!tx) return { status: "ATIVA" };

  let cob;
  try {
    cob = await getCardCharge(txid.replace("card_", ""));
  } catch (err) {
    // Sem confirmação da Efí nada libera; polling/webhook tentam de novo.
    console.error("Cartão: falha ao confirmar na Efí, acesso NÃO liberado:", err);
    return tx.status === "CONCLUIDA"
      ? { status: "ATIVA", liberacaoPendente: true }
      : { status: "ATIVA" };
  }

  const esperadoCentavos = Math.round((Number(tx.amount) || 0) * 100);
  if (!podeLiberarCartao({
    efiStatus: cob.status,
    totalCobradoCentavos: cob.totalCents,
    esperadoCentavos,
  })) {
    if (tx.status === "CONCLUIDA") {
      // Já liberado antes (ex.: estorno/chargeback depois): não
      // deslibera aqui; reparo segue pelo caminho pago abaixo só
      // quando a Efí confirmar pago de novo.
      return { status: "CONCLUIDA" };
    }
    if (cob.status === "paid") {
      // Pago, mas por valor menor que o pedido: NÃO libera e NÃO
      // cancela (dinheiro entrou) — fica em conferência visível.
      console.warn(
        `Cartão NÃO liberado para ${txid}: total na Efí=${cob.totalCents} ` +
          `centavos, esperado=${esperadoCentavos}. Acesso NÃO liberado.`,
      );
      return { status: "ATIVA", liberacaoPendente: true };
    }
    if (cob.status === "canceled" || cob.status === "unpaid") {
      await supabaseAdmin
        .from("pix_transactions")
        .update({ status: "CANCELADA", updated_at: new Date().toISOString() })
        .eq("txid", txid)
        .neq("status", "CONCLUIDA");
      const { cancelarComissaoAfiliada } = await import("@/lib/afiliadas-venda.server");
      await cancelarComissaoAfiliada(txid);
      const { cancelarRepassesParcerias } = await import("@/lib/parcerias-venda.server");
      await cancelarRepassesParcerias(txid);
      return { status: "CANCELADA" };
    }
    return { status: "ATIVA" }; // waiting/análise antifraude
  }

  // Pago pelo valor inteiro: primeiro ativa e confere o perfil.
  if (!(await ativarPerfilCartao(tx, txid))) {
    return { status: "ATIVA", liberacaoPendente: true };
  }

  // Entitlements exatamente dos itens comprados (plan_type da tx:
  // "oferta:simulado+material" etc.; venda simples = kit completo).
  // Upsert idempotente, igual ao Pix; nunca remove o que já tinha.
  try {
    const { registrarCompraOferta } = await import("@/lib/oferta-servidor.server");
    await registrarCompraOferta(tx.user_id, txid, tx.plan_type ?? "6_months");
  } catch (err) {
    // Pago sem entitlement = acesso quebrado: não declarar concluído.
    console.error("Pós-confirmação cartão (entitlements):", err);
    return { status: "ATIVA", liberacaoPendente: true };
  }

  { const { confirmarComissaoAfiliada } = await import("@/lib/afiliadas-venda.server");
    await confirmarComissaoAfiliada(txid); }
  { const { confirmarRepassesParcerias } = await import("@/lib/parcerias-venda.server");
    await confirmarRepassesParcerias({ transacaoId: txid, valorCentavos: Math.round(Number(tx.amount) * 100), origem: "cartao" }); }
  if (tx.status === "CONCLUIDA") return { status: "CONCLUIDA" }; // reparo, sem boas-vindas de novo

  // Reivindica a conclusão uma única vez, já com o perfil ativo:
  // só o vencedor manda boas-vindas/grupo.
  const { data: claimed, error: claimErr } = await supabaseAdmin
    .from("pix_transactions")
    .update({ status: "CONCLUIDA", updated_at: new Date().toISOString() })
    .eq("txid", txid)
    .neq("status", "CONCLUIDA")
    .select("txid");
  if (claimErr) {
    // Perfil já ativo, tx ainda não marcada: retryável, não sucesso falso.
    console.error(`Cartão: perfil ativado, tx ${txid} não marcada:`, claimErr);
    return { status: "ATIVA", liberacaoPendente: true };
  }
  if (claimed?.length) {
    // Boas-vindas/grupo só para kit/grupo, fora do caminho da
    // resposta (WhatsApp caído não prende a tela), igual ao Pix.
    void (async () => {
      try {
        const { itensDoPlanType } = await import("@/lib/oferta-servidor.server");
        const itens = itensDoPlanType(tx.plan_type);
        if (!itens.includes("kit") && !itens.includes("grupo") && !itens.includes("grupo-preteste")) return;
        const viper = await import("@/lib/viperconnect");
        if (typeof viper.sendPixWelcomeForUser === "function") {
          await viper.sendPixWelcomeForUser(tx.user_id);
        }
        if (typeof (viper as any).addBuyerToGroup === "function") {
          await (viper as any).addBuyerToGroup(tx.user_id);
        }
      } catch (err) {
        console.error("Pós-confirmação cartão (boas-vindas/grupo):", err);
      }
    })();
  }
  return { status: "CONCLUIDA" };
}
