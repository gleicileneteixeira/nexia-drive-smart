// Ordem dela (2026-12-16): nome + WhatsApp + e-mail + senha ->
// tela de pagamento -> pagou, cai em "Complete seu cadastro":
// CPF + estado + situação profissional (profissão + fichado sim/não),
// obrigatório p/ continuar. Quem NÃO pagou não é bloqueado:
// oferta/checkout sempre acessíveis.
// Depois de completo: SÓ e-mail editável. Telefone/CPF/fichado/
// profissão/estado travados (telefone só admin altera).

export interface Perfil {
  id: string;
  display_name?: string | null;
  phone?: string | null;
  cpf?: string | null;
  fichado?: boolean | null;
  employment_status?: string | null;
  employment_other?: string | null;
  uf?: string | null;
  etapa_atual?: string | null; // modulos_cnh | psicotecnico | prova_teorica
  perfil_completo_em?: string | null;
  access_reason?: string | null; // 'pago' = já pagou
  entitlements?: string[] | null;
}

export const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];

export function perfilCompleto(p: Perfil | null | undefined): boolean {
  if (!p) return false;
  return Boolean(
    p.cpf && p.cpf.replace(/\D/g, "").length === 11 &&
    p.employment_status && p.uf && UFS.includes(p.uf) && p.etapa_atual,
  );
}

/** Já pagou? Kit legado (access_reason) ou qualquer item comprado. */
export function jaPagou(p: Perfil | null | undefined): boolean {
  return Boolean(p && (p.access_reason === "pago" || (p.entitlements?.length ?? 0) > 0));
}

/** Gate "Complete seu cadastro": SÓ depois de pagar. Não pagou =
 *  nunca bloqueia oferta/checkout. */
export function precisaCompletarCadastro(p: Perfil | null | undefined): boolean {
  return jaPagou(p) && !(perfilCompleto(p) && p?.perfil_completo_em);
}

export type ProximaTela = "pagamento" | "complete-seu-cadastro" | "plataforma";
export function proximaTela(p: Perfil | null | undefined): ProximaTela {
  if (!jaPagou(p)) return "pagamento";
  return precisaCompletarCadastro(p) ? "complete-seu-cadastro" : "plataforma";
}

/** Campos que a aluna pode editar depois de completar: só e-mail. */
export const CAMPOS_EDITAVEIS = ["email"] as const;
export const CAMPOS_TRAVADOS = ["phone", "cpf", "fichado", "employment_status", "employment_other", "uf"] as const;

export { IMAGENS_COMBO } from "@/lib/combo-imagens";
