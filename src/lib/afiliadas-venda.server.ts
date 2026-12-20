// Indique e ganhe — grava a venda da afiliada no checkout e confirma a
// comissão quando a Efí confirma o pagamento (webhook/polling/cartão).
// Comissão 15% fica "a_pagar" (pendente): Pix automático DESLIGADO,
// nenhum envio acontece aqui. Idempotente por transacao_id (unique).
import { avaliarComissao, comissaoCentavos } from "./afiliadas";

type Compradora = {
  userId: string; nome?: string | null; email?: string | null;
  cpf?: string | null; telefone?: string | null;
};

const codigoValido = (ref: unknown): string | null =>
  typeof ref === "string" && /^[a-z0-9][a-z0-9-]{2,60}$/i.test(ref.trim())
    ? ref.trim().toLowerCase() : null;

/** Na criação da cobrança (Pix/cartão): registra ref + comissão pendente. */
export async function registrarVendaAfiliadaPendente(args: {
  ref: unknown; transacaoId: string; valorCentavos: number; compradora: Compradora;
}): Promise<void> {
  const codigo = codigoValido(args.ref);
  if (!codigo || !args.transacaoId || !(args.valorCentavos > 0)) return;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: afiliada } = await db.from("afiliadas")
      .select("id, user_id, email, cpf, telefone, ativa, aprovada")
      .eq("codigo", codigo).maybeSingle();
    if (!afiliada) { console.warn(`Indique e ganhe: ref ${codigo} sem afiliada, venda sem comissão.`); return; }

    const autoCompra = !!afiliada.user_id && afiliada.user_id === args.compradora.userId;
    const avaliacao = autoCompra
      ? { status: "bloqueada_auto_compra" as const, comissaoCentavos: 0 }
      : avaliarComissao({
          transacaoId: args.transacaoId,
          valorPagoCentavos: args.valorCentavos,
          pagamentoConfirmado: false,
          compradora: args.compradora,
          afiliada,
        });

    const linha: Record<string, unknown> = {
      afiliada_id: afiliada.id,
      transacao_id: args.transacaoId,
      compradora_email: args.compradora.email ?? null,
      compradora_cpf: args.compradora.cpf ?? null,
      compradora_telefone: args.compradora.telefone ?? null,
      compradora_nome: args.compradora.nome ?? null,
      compradora_user_id: args.compradora.userId,
      valor_pago_centavos: Math.round(args.valorCentavos),
      comissao_centavos: avaliacao.comissaoCentavos,
      status: avaliacao.status,
      atribuido_em: new Date().toISOString(),
    };
    let { error } = await db.from("afiliada_vendas")
      .upsert(linha, { onConflict: "transacao_id", ignoreDuplicates: true });
    if (error && /compradora_nome|compradora_user_id/.test(error.message ?? "")) {
      // SQL novo ainda não colado: grava sem as colunas novas, não perde a venda.
      delete linha.compradora_nome; delete linha.compradora_user_id;
      ({ error } = await db.from("afiliada_vendas")
        .upsert(linha, { onConflict: "transacao_id", ignoreDuplicates: true }));
    }
    if (error) console.error(`Indique e ganhe: venda ${args.transacaoId} NÃO gravada:`, error.message);
  } catch (err) {
    // Comissão nunca quebra a compra de quem pagou; erro fica no log.
    console.error("Indique e ganhe: falha ao registrar venda pendente:", err);
  }
}

/** Efí confirmou: aguardando -> a_pagar (15% do valor da transação). */
export async function confirmarComissaoAfiliada(transacaoId: string): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: venda } = await db.from("afiliada_vendas")
      .select("id, status, valor_pago_centavos").eq("transacao_id", transacaoId).maybeSingle();
    if (!venda || venda.status !== "aguardando_confirmacao") return;
    const { error } = await db.from("afiliada_vendas")
      .update({ status: "a_pagar", comissao_centavos: comissaoCentavos(venda.valor_pago_centavos) })
      .eq("id", venda.id).eq("status", "aguardando_confirmacao");
    if (error) console.error(`Indique e ganhe: comissão ${transacaoId} não confirmada:`, error.message);
  } catch (err) {
    console.error("Indique e ganhe: falha ao confirmar comissão:", err);
  }
}

/** Cobrança cancelada/recusada: comissão pendente cancela, nunca paga. */
export async function cancelarComissaoAfiliada(transacaoId: string): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await (supabaseAdmin as any).from("afiliada_vendas")
      .update({ status: "cancelada", comissao_centavos: 0 })
      .eq("transacao_id", transacaoId).eq("status", "aguardando_confirmacao");
  } catch (err) {
    console.error("Indique e ganhe: falha ao cancelar comissão:", err);
  }
}
