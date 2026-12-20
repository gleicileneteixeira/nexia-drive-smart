// Método de pagamento explícito da compra.
//
// A tabela histórica chama-se pix_transactions, mas hoje guarda Pix,
// cartão e baixa manual. Compra nova grava metodo_pagamento; compra
// antiga só é classificada quando o próprio registro prova o método:
// card_<chargeId> = cartão, manual-/baixa-manual = manual e
// pix_copia_e_cola real = Pix. Sem prova: "nao_registrado", sem chute.

export type MetodoPagamento = "pix" | "cartao" | "manual" | "nao_registrado";

export type RegistroPagamento = {
  metodo_pagamento?: string | null;
  txid?: string | null;
  pix_copia_e_cola?: string | null;
};

export function classificarMetodoPagamento(tx: RegistroPagamento): MetodoPagamento {
  const explicito = String(tx.metodo_pagamento ?? "").trim().toLowerCase();
  if (explicito === "pix" || explicito === "cartao" || explicito === "manual") {
    return explicito;
  }
  const txid = String(tx.txid ?? "");
  if (txid.startsWith("card_")) return "cartao";
  if (txid.startsWith("manual-") || tx.pix_copia_e_cola === "baixa-manual") return "manual";
  if (tx.pix_copia_e_cola) return "pix";
  return "nao_registrado";
}

export const METODO_PAGAMENTO_LABEL: Record<MetodoPagamento, string> = {
  pix: "Pix",
  cartao: "Cartão",
  manual: "Manual",
  nao_registrado: "Não registrado",
};

function colunaMetodoAusente(error: unknown): boolean {
  const msg = String((error as { message?: unknown })?.message ?? error ?? "");
  return /metodo_pagamento|schema cache|column .* does not exist/i.test(msg);
}

/**
 * Insere a transação já com o método. Antes do SQL da coluna nova,
 * tenta de novo sem ela para o checkout não quebrar; depois do SQL,
 * o método fica gravado explicitamente em toda compra nova.
 */
export async function inserirTransacaoPagamento(
  supabaseAdmin: any,
  linha: Record<string, unknown>,
  metodo: Exclude<MetodoPagamento, "nao_registrado">,
): Promise<{ error: any }> {
  const primeira = await supabaseAdmin
    .from("pix_transactions")
    .insert({ ...linha, metodo_pagamento: metodo });
  if (!primeira.error || !colunaMetodoAusente(primeira.error)) return primeira;
  return supabaseAdmin.from("pix_transactions").insert(linha);
}

const ITEM_LABEL: Record<string, string> = {
  kit: "Kit completo",
  simulado: "Simulador",
  material: "Material",
  grupo: "Grupo",
};

/** plan_type da oferta ("oferta:simulado+material") em texto legível. */
export function pacotePagamentoLabel(planType: string | null | undefined): string {
  if (!planType) return "—";
  if (planType === "6_months") return "Kit completo";
  if (planType === "1_month") return "1 mês (legado)";
  if (planType === "3_months") return "3 meses (legado)";
  if (planType.startsWith("oferta:")) {
    const itens = planType.slice(7).split("+").filter(Boolean);
    return itens.map((i) => ITEM_LABEL[i] ?? i).join(" + ") || "—";
  }
  return planType;
}
