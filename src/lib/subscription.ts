// Acesso VITALÍCIO para quem paga o plano completo (decisão 2026-12-14):
// 100 anos na prática = nunca vence para o aluno.
export const VITALICIO_DAYS = 36500;

const PLAN_DAYS: Record<string, number> = {
  "1_month": 30,
  "3_months": 90,
  "6_months": VITALICIO_DAYS,
  "1_year": VITALICIO_DAYS,
};

export function getPlanDays(planType: string, amount?: number): number {
  let days = PLAN_DAYS[planType] ?? 365;
  if (planType === "1_month" && amount === 19.90) {
    days = 60;
  }
  if (planType.startsWith("oferta:")) days = VITALICIO_DAYS;
  if (amount === 29.9 || amount === 29.90) {
    days = VITALICIO_DAYS;
  }
  return days;
}

export function getExpiryDate(planType: string, amount?: number): Date {
  const days = getPlanDays(planType, amount);
  const expires = new Date();
  expires.setDate(expires.getDate() + days);
  return expires;
}

export function getTrialExpiryDate(): Date {
  const expires = new Date();
  expires.setDate(expires.getDate() + 30);
  return expires;
}

export function isProfileExpired(profile: { status: string; expires_at: string | null; is_migrated?: boolean | null; access_reason?: string | null } | null): boolean {
  if (!profile) return true;
  // Quem já pagou tem acesso vitalício: nunca cai no painel da oferta,
  // mesmo se o status ficou pendente ou a validade antiga venceu no banco.
  if (profile.access_reason === "pago") return false;
  if (profile.status !== "ativo") return true;
  if (!profile.expires_at) return false;
  return new Date(profile.expires_at) < new Date();
}

// Sinal de "já pagou" pelo perfil: motivo pago (vitalício, mesmo com
// status/validade bagunçados no banco) ou acesso ativo dentro da validade
// (exceção/sorteio vigente também não vê oferta enquanto vale).
export function perfilJaPagou(profile: { status: string; expires_at: string | null; access_reason?: string | null } | null): boolean {
  if (!profile) return false;
  if (profile.access_reason === "pago") return true;
  return profile.status === "ativo" && !isProfileExpired(profile);
}

// Compra concluída ainda vale como "já pagou": oferta/kit é vitalício;
// plano antigo só conta dentro dos dias do plano (renovação vencida
// pode ver oferta de novo). Valor zero nunca libera.
export function compraAindaVale(tx: { amount?: number | null; plan_type?: string | null; created_at?: string | null }): boolean {
  if (!tx.amount || tx.amount <= 0) return false;
  const dias = getPlanDays(tx.plan_type ?? "1_month", tx.amount);
  if (dias >= VITALICIO_DAYS) return true;
  const base = tx.created_at ? new Date(tx.created_at).getTime() : Date.now();
  return base + dias * 24 * 60 * 60 * 1000 > Date.now();
}
