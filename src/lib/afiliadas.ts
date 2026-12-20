// Afiliadas — lógica pura (sem rede, sem pagamento).
// Regras fechadas com ela (2026-12-20):
// - link próprio ?ref=CODIGO; atribuição vale 30 dias (primeiro clique válido manda)
// - clicar em suporte NÃO rouba nem apaga a atribuição
// - comissão 15% sobre o valor REALMENTE pago (base R$ 29,90 -> R$ 4,49;
//   fora da janela, 15% do valor da oferta vigente, ex. R$ 54,70 -> R$ 8,21)
// - Pix automático só após pagamento confirmado e com aprovação dela antes de ligar
// - travas: auto-compra, reembolso, duplicidade, afiliada inativa

export const COMISSAO_PCT = 15;
export const ATRIBUICAO_DIAS = 30;
export const VALOR_BASE_CENTAVOS = 2990;

export type Atribuicao = { codigo: string; clicadoEm: string; expiraEm: string };
export type StatusComissao =
  | "aguardando_confirmacao" | "a_pagar" | "paga"
  | "bloqueada_auto_compra" | "cancelada_reembolso" | "cancelada" | "duplicada" | "bloqueada_inativa";

export function gerarCodigo(nome: string, sufixo: string): string {
  const base = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "afiliada";
  const suf = sufixo.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 6);
  return suf ? `${base}-${suf}` : base;
}

export function linkAfiliada(origem: string, codigo: string): string {
  return `${origem.replace(/\/$/, "")}/?ref=${encodeURIComponent(codigo)}`;
}

/** Primeiro clique válido manda por 30 dias. Clique em suporte nunca altera. */
export function registrarClique(
  atual: Atribuicao | null,
  novoCodigo: string | null,
  agora: Date,
  tipo: "link" | "suporte" = "link",
): Atribuicao | null {
  if (tipo === "suporte") return atual; // suporte não rouba
  if (atual && new Date(atual.expiraEm) > agora) return atual; // 30d vigentes
  if (!novoCodigo) return atual && new Date(atual.expiraEm) > agora ? atual : null;
  const expira = new Date(agora.getTime() + ATRIBUICAO_DIAS * 864e5);
  return { codigo: novoCodigo, clicadoEm: agora.toISOString(), expiraEm: expira.toISOString() };
}

export function atribuicaoValida(a: Atribuicao | null, agora: Date): boolean {
  return !!a && new Date(a.expiraEm) > agora;
}

/** 15% do valor realmente pago, em centavos, arredondado. */
export function comissaoCentavos(valorPagoCentavos: number): number {
  if (!Number.isFinite(valorPagoCentavos) || valorPagoCentavos <= 0) return 0;
  return Math.round((valorPagoCentavos * COMISSAO_PCT) / 100);
}

const soDigitos = (s?: string | null) => (s ?? "").replace(/\D/g, "");
const normEmail = (s?: string | null) => (s ?? "").trim().toLowerCase();

export type VendaAfiliada = {
  transacaoId: string;
  valorPagoCentavos: number;
  pagamentoConfirmado: boolean;
  reembolsado?: boolean;
  compradora: { email?: string | null; cpf?: string | null; telefone?: string | null };
  afiliada: { email?: string | null; cpf?: string | null; telefone?: string | null; ativa: boolean; aprovada: boolean };
  transacoesJaComissionadas?: string[];
};

/** Decide o status da comissão. Nunca paga aqui — só classifica. */
export function avaliarComissao(v: VendaAfiliada): { status: StatusComissao; comissaoCentavos: number; motivo: string } {
  const valor = comissaoCentavos(v.valorPagoCentavos);
  if (v.reembolsado) return { status: "cancelada_reembolso", comissaoCentavos: 0, motivo: "Compra reembolsada: comissão cancelada (se já paga, entra como desconto da próxima)." };
  if ((v.transacoesJaComissionadas ?? []).includes(v.transacaoId))
    return { status: "duplicada", comissaoCentavos: 0, motivo: "Transação já comissionada." };
  const autoCompra =
    (normEmail(v.compradora.email) && normEmail(v.compradora.email) === normEmail(v.afiliada.email)) ||
    (soDigitos(v.compradora.cpf).length === 11 && soDigitos(v.compradora.cpf) === soDigitos(v.afiliada.cpf)) ||
    (soDigitos(v.compradora.telefone).length >= 10 && soDigitos(v.compradora.telefone) === soDigitos(v.afiliada.telefone));
  if (autoCompra) return { status: "bloqueada_auto_compra", comissaoCentavos: 0, motivo: "Compradora é a própria afiliada (e-mail/CPF/telefone iguais)." };
  if (!v.afiliada.ativa || !v.afiliada.aprovada)
    return { status: "bloqueada_inativa", comissaoCentavos: 0, motivo: "Afiliada inativa ou ainda não aprovada." };
  if (!v.pagamentoConfirmado)
    return { status: "aguardando_confirmacao", comissaoCentavos: valor, motivo: "Só libera após a Efí confirmar o pagamento." };
  return { status: "a_pagar", comissaoCentavos: valor, motivo: "Pagamento confirmado: pronta para Pix (com o automático ligado e aprovado)." };
}

export const fmtBRL = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export type VendaPainelAfiliada = {
  id: string; data: string; compradoraNome?: string | null;
  valorPagoCentavos: number; comissaoCentavos: number;
  status: StatusComissao; pagoEm?: string | null;
};

/** Resumo que a afiliada vê no painel dela. A receber = confirmado aguardando Pix. */
export function resumoPainelAfiliada(vendas: VendaPainelAfiliada[]) {
  const soma = (status: StatusComissao[]) =>
    vendas.filter((v) => status.includes(v.status)).reduce((s, v) => s + v.comissaoCentavos, 0);
  return {
    vendasConfirmadas: vendas.filter((v) => ["a_pagar", "paga"].includes(v.status)).length,
    aReceberCentavos: soma(["a_pagar"]),
    aguardandoConfirmacaoCentavos: soma(["aguardando_confirmacao"]),
    jaPagoCentavos: soma(["paga"]),
    canceladoCentavos: soma(["cancelada", "cancelada_reembolso", "bloqueada_auto_compra", "bloqueada_inativa", "duplicada"]),
  };
}

export const ROTULO_STATUS_COMISSAO: Record<StatusComissao, string> = {
  aguardando_confirmacao: "Aguardando confirmação do pagamento",
  a_pagar: "A receber",
  paga: "Pago no seu Pix",
  bloqueada_auto_compra: "Não vale: compra da própria afiliada",
  cancelada_reembolso: "Cancelada: compra reembolsada",
  cancelada: "Cancelada: compra não concluída",
  duplicada: "Duplicada",
  bloqueada_inativa: "Bloqueada: cadastro inativo ou não aprovado",
};

/** Mostra só primeiro nome da compradora no painel da afiliada. */
export function nomeCurto(nome?: string | null): string {
  return (nome ?? "").trim().split(/\s+/)[0] || "Aluna";
}
