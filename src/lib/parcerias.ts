// Parcerias (Super Admin) — lógica pura, sem rede e sem pagamento.
// Pedido dela (2026-12-20): cadastrar parceiro com nome + Pix +
// porcentagem OU valor fixo, valendo para TODAS as vendas ou só para
// as vendas do link dele. Exemplo real: Yasmim recebe R$ 5,00 fixos
// de TODAS as vendas (live, vídeo, site — qualquer origem).
// Quem manda o Pix é o sistema, via Efí, só depois que a Efí confirma
// a compra — e o automático nasce DESLIGADO, ligando só com aprovação
// dela na tela + variável no servidor (mesma trava do Indique e ganhe).

export type TipoValorParceria = "percentual" | "fixo";
export type EscopoParceria = "todas" | "link";

export type Parceria = {
  nome: string;
  chavePix: string; // qualquer conta/banco; vazio = ainda não cadastrou
  tipoValor: TipoValorParceria;
  percentual?: number; // ex.: 10 = 10% do valor realmente pago
  valorFixoCentavos?: number; // ex.: 500 = R$ 5,00 por venda
  escopo: EscopoParceria;
  codigoLink?: string; // obrigatório quando escopo = "link" (?ref=codigo)
  ativa: boolean;
};

export type VendaParaParceria = {
  transacaoId: string;
  valorPagoCentavos: number;
  pagamentoConfirmado: boolean;
  reembolsado?: boolean;
  refCodigo?: string | null; // link de onde a venda veio, se veio
  origem?: string; // live | video | site | whatsapp... (não limita escopo "todas")
};

export type StatusRepasse =
  | "a_pagar" | "aguardando_confirmacao" | "fora_do_escopo"
  | "cancelado_reembolso" | "duplicado" | "bloqueado_inativo" | "sem_chave_pix";

/** Quanto o parceiro ganha nesta venda, em centavos. */
export function valorRepasseCentavos(p: Parceria, valorPagoCentavos: number): number {
  if (!Number.isFinite(valorPagoCentavos) || valorPagoCentavos <= 0) return 0;
  if (p.tipoValor === "fixo") {
    const fixo = Math.max(0, Math.round(p.valorFixoCentavos ?? 0));
    return Math.min(fixo, valorPagoCentavos); // nunca repassa mais do que entrou
  }
  const pct = Math.min(100, Math.max(0, p.percentual ?? 0));
  return Math.round((valorPagoCentavos * pct) / 100);
}

/**
 * Taxa que a Efí cobra para ENVIAR o Pix (cash-out): 1,19% com
 * mínimo de R$ 0,50. Decisão dela (2026-12-20): a taxa é descontada
 * do repasse — Yasmim ganha R$ 5,00, taxa R$ 0,50, recebe R$ 4,50;
 * da conta dela saem os R$ 5,00 redondos.
 */
export function taxaEnvioPixCentavos(brutoCentavos: number): number {
  if (!Number.isFinite(brutoCentavos) || brutoCentavos <= 0) return 0;
  return Math.min(brutoCentavos, Math.max(50, Math.round(brutoCentavos * 0.0119)));
}
export function liquidoRepasseCentavos(brutoCentavos: number): number {
  return Math.max(0, Math.round(brutoCentavos) - taxaEnvioPixCentavos(brutoCentavos));
}

/** A venda entra na parceria? "todas" = qualquer origem; "link" = só o link dele. */
export function vendaNoEscopo(p: Parceria, v: VendaParaParceria): boolean {
  if (p.escopo === "todas") return true;
  return !!p.codigoLink && !!v.refCodigo && v.refCodigo === p.codigoLink;
}

/** Classifica o repasse. Nunca paga aqui — só decide e calcula. */
export function avaliarRepasse(
  p: Parceria,
  v: VendaParaParceria,
  transacoesJaRepassadas: string[] = [],
): { status: StatusRepasse; valorCentavos: number; brutoCentavos: number; taxaCentavos: number; liquidoCentavos: number; motivo: string } {
  const valor = valorRepasseCentavos(p, v.valorPagoCentavos);
  const extra0 = { brutoCentavos: 0, taxaCentavos: 0, liquidoCentavos: 0 };
  const extra = { brutoCentavos: valor, taxaCentavos: taxaEnvioPixCentavos(valor), liquidoCentavos: liquidoRepasseCentavos(valor) };
  if (!vendaNoEscopo(p, v))
    return { status: "fora_do_escopo", valorCentavos: 0, ...extra0, motivo: "Venda não veio do link deste parceiro." };
  if (v.reembolsado)
    return { status: "cancelado_reembolso", valorCentavos: 0, ...extra0, motivo: "Compra reembolsada: repasse cancelado (se já pago, desconta do próximo)." };
  if (transacoesJaRepassadas.includes(v.transacaoId))
    return { status: "duplicado", valorCentavos: 0, ...extra0, motivo: "Esta venda já gerou repasse para este parceiro." };
  if (!p.ativa)
    return { status: "bloqueado_inativo", valorCentavos: 0, ...extra0, motivo: "Parceria desativada." };
  if (!p.chavePix.trim())
    return { status: "sem_chave_pix", valorCentavos: valor, ...extra, motivo: "Falta cadastrar a chave Pix do parceiro: fica a receber, não sai Pix." };
  if (!v.pagamentoConfirmado)
    return { status: "aguardando_confirmacao", valorCentavos: valor, ...extra, motivo: "Só libera após a Efí confirmar o pagamento." };
  return { status: "a_pagar", valorCentavos: valor, ...extra, motivo: "Pagamento confirmado: pronto para Pix (com o automático ligado e aprovado por ela)." };
}

/**
 * Soma de TODOS os repasses de uma venda (parcerias + Indique e ganhe).
 * Serve de trava/alerta: parceiro de todas as vendas + afiliada do link
 * podem cair na mesma venda — ela precisa ver quanto sobra.
 */
export function totalRepassesCentavos(valoresCentavos: number[]): number {
  return valoresCentavos.reduce((s, v) => s + Math.max(0, v), 0);
}

export const fmtBRL = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Texto curto da regra, para bater o olho na lista. */
export function rotuloRegra(p: Parceria): string {
  const valor = p.tipoValor === "fixo"
    ? `${fmtBRL(p.valorFixoCentavos ?? 0)} fixos por venda`
    : `${p.percentual ?? 0}% de cada venda`;
  const escopo = p.escopo === "todas" ? "todas as vendas" : `só do link ?ref=${p.codigoLink ?? ""}`;
  return `${valor} · ${escopo}`;
}
