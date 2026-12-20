// Parcerias — grava o repasse de cada parceiro na venda e confirma
// quando a Efí confirma o pagamento (webhook/polling/cartão) ou na
// baixa manual conferida por ela. Só venda DA PLATAFORMA gera repasse:
// depósito de outra coisa na conta Efí nunca entra aqui.
// Taxa de envio Pix (1,19%, mín. R$ 0,50) descontada do repasse:
// Yasmim R$ 5,00 brutos -> recebe R$ 4,50. Automático DESLIGADO:
// confirmado fica "a_pagar", nenhum Pix sai daqui.
import { avaliarRepasse, type Parceria } from "./parcerias";

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

function mapearParceria(p: any): Parceria & { id: string } {
  return {
    id: p.id, nome: p.nome, chavePix: p.chave_pix ?? "",
    tipoValor: p.tipo_valor, percentual: p.percentual ?? undefined,
    valorFixoCentavos: p.valor_fixo_centavos ?? undefined,
    escopo: p.escopo, codigoLink: p.codigo_link ?? undefined,
    ativa: !!p.ativa,
  };
}

/** Na criação da cobrança (Pix/cartão): repasse pendente por parceiro no escopo. */
export async function registrarRepassesParceriasPendentes(args: {
  ref?: unknown; transacaoId: string; valorCentavos: number; origem?: string;
}): Promise<void> {
  if (!args.transacaoId || !(args.valorCentavos > 0)) return;
  try {
    const supabase = await db();
    const { data: parcerias, error } = await supabase.from("parcerias").select("*").eq("ativa", true);
    if (error) { console.error("Parcerias: não listou parcerias (SQL colado?):", error.message); return; }
    const refCodigo = typeof args.ref === "string" && args.ref.trim() ? args.ref.trim().toLowerCase() : null;
    for (const linha of parcerias ?? []) {
      const p = mapearParceria(linha);
      const r = avaliarRepasse(p, {
        transacaoId: args.transacaoId, valorPagoCentavos: Math.round(args.valorCentavos),
        pagamentoConfirmado: false, refCodigo, origem: args.origem,
      });
      if (r.status === "fora_do_escopo" || r.brutoCentavos <= 0) continue;
      const { error: insErr } = await supabase.from("parceria_vendas").upsert({
        parceria_id: p.id, transacao_id: args.transacaoId,
        valor_pago_centavos: Math.round(args.valorCentavos),
        repasse_bruto_centavos: r.brutoCentavos, taxa_centavos: r.taxaCentavos,
        repasse_centavos: r.liquidoCentavos,
        status: r.status === "sem_chave_pix" ? "sem_chave_pix" : "aguardando_confirmacao",
        origem: args.origem ?? null, ref_codigo: refCodigo,
      }, { onConflict: "parceria_id,transacao_id", ignoreDuplicates: true });
      if (insErr) console.error(`Parcerias: repasse ${p.nome}/${args.transacaoId} NÃO gravado:`, insErr.message);
    }
  } catch (err) {
    // Repasse nunca quebra a compra de quem pagou; erro fica no log.
    console.error("Parcerias: falha ao registrar repasses pendentes:", err);
  }
}

/** Efí confirmou (ou baixa manual conferida): pendente -> a_pagar.
 *  Venda confirmada sem linha pendente (ex.: manual, ou parceria criada
 *  depois da cobrança) gera a linha já a_pagar — idempotente. */
export async function confirmarRepassesParcerias(args: {
  transacaoId: string; valorCentavos?: number; ref?: unknown; origem?: string;
}): Promise<void> {
  try {
    const supabase = await db();
    const { data: existentes } = await supabase.from("parceria_vendas")
      .select("id, status").eq("transacao_id", args.transacaoId);
    for (const v of existentes ?? []) {
      if (v.status === "aguardando_confirmacao" || v.status === "sem_chave_pix") {
        const { error } = await supabase.from("parceria_vendas")
          .update({ status: "a_pagar" }).eq("id", v.id).eq("status", v.status);
        if (error) console.error(`Parcerias: repasse ${args.transacaoId} não confirmado:`, error.message);
      }
    }
    if ((existentes ?? []).length > 0 || !(args.valorCentavos && args.valorCentavos > 0)) return;
    // Sem pendente: cria direto confirmado (manual / parceria nova).
    const { data: parcerias, error } = await supabase.from("parcerias").select("*").eq("ativa", true);
    if (error) { console.error("Parcerias: não listou parcerias (SQL colado?):", error.message); return; }
    const refCodigo = typeof args.ref === "string" && args.ref.trim() ? args.ref.trim().toLowerCase() : null;
    for (const linha of parcerias ?? []) {
      const p = mapearParceria(linha);
      const r = avaliarRepasse(p, {
        transacaoId: args.transacaoId, valorPagoCentavos: Math.round(args.valorCentavos),
        pagamentoConfirmado: true, refCodigo, origem: args.origem,
      });
      if (r.status === "fora_do_escopo" || r.brutoCentavos <= 0) continue;
      const { error: insErr } = await supabase.from("parceria_vendas").upsert({
        parceria_id: p.id, transacao_id: args.transacaoId,
        valor_pago_centavos: Math.round(args.valorCentavos),
        repasse_bruto_centavos: r.brutoCentavos, taxa_centavos: r.taxaCentavos,
        repasse_centavos: r.liquidoCentavos, status: "a_pagar",
        origem: args.origem ?? null, ref_codigo: refCodigo,
      }, { onConflict: "parceria_id,transacao_id", ignoreDuplicates: true });
      if (insErr) console.error(`Parcerias: repasse confirmado ${p.nome}/${args.transacaoId} NÃO gravado:`, insErr.message);
    }
  } catch (err) {
    console.error("Parcerias: falha ao confirmar repasses:", err);
  }
}

/** Cobrança cancelada/recusada: repasse pendente cancela, nunca paga. */
export async function cancelarRepassesParcerias(transacaoId: string): Promise<void> {
  try {
    const supabase = await db();
    await supabase.from("parceria_vendas")
      .update({ status: "cancelada", repasse_centavos: 0 })
      .eq("transacao_id", transacaoId).eq("status", "aguardando_confirmacao");
  } catch (err) {
    console.error("Parcerias: falha ao cancelar repasses:", err);
  }
}
