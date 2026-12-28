export const RESGATE_CODIGO_VALIDADE_MIN = 10;
export const RESGATE_MAX_TENTATIVAS = 5;
export const RESGATE_MAX_ENVIOS_HORA = 3;
export const RESGATE_COOLDOWN_SEG = 60;

export type LoginInput =
  | { tipo: "email"; email: string }
  | { tipo: "cpf"; cpf: string }
  | { tipo: "invalido" };

/** E-mail é direto; CPF só sem @ e com exatamente 11 dígitos. */
export function classificarLogin(raw: string | null | undefined): LoginInput {
  const input = (raw ?? "").trim().toLowerCase();
  if (!input) return { tipo: "invalido" };
  if (input.includes("@")) {
    const email = input.replace(/^https?:\/\//i, "").replace(/^\/+|\/+$/g, "").trim();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      ? { tipo: "email", email }
      : { tipo: "invalido" };
  }
  const cpf = input.replace(/\D/g, "");
  return cpf.length === 11 ? { tipo: "cpf", cpf } : { tipo: "invalido" };
}

export type IdentificadorResgate =
  | { tipo: "email"; email: string }
  | { tipo: "telefone"; telefone: string }
  | { tipo: "invalido" };

/**
 * Resgate pede UM dado só: e-mail OU WhatsApp, nunca os dois.
 * Com @ é e-mail; sem @, telefone com DDD (10/11 dígitos, aceita 55 na frente).
 */
export function classificarIdentificadorResgate(
  raw: string | null | undefined,
): IdentificadorResgate {
  const input = (raw ?? "").trim().toLowerCase();
  if (!input) return { tipo: "invalido" };
  if (input.includes("@")) {
    const login = classificarLogin(input);
    return login.tipo === "email" ? { tipo: "email", email: login.email } : { tipo: "invalido" };
  }
  let d = input.replace(/\D/g, "");
  if (d.startsWith("0")) d = d.slice(1);
  if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
  return d.length === 10 || d.length === 11
    ? { tipo: "telefone", telefone: d }
    : { tipo: "invalido" };
}

export function somenteDigitos(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\D/g, "");
}

/** Compara WhatsApp salvo/digitado com ou sem 55, zero inicial e nono dígito. */
export function telefonesBatem(a: string | null | undefined, b: string | null | undefined): boolean {
  const variantes = (raw: string | null | undefined) => {
    let d = somenteDigitos(raw);
    if (d.startsWith("0")) d = d.slice(1);
    if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
    const out = new Set<string>();
    if (d.length === 10 || d.length === 11) out.add(d);
    if (d.length === 11 && d[2] === "9") out.add(d.slice(0, 2) + d.slice(3));
    if (d.length === 10) out.add(d.slice(0, 2) + "9" + d.slice(2));
    return out;
  };
  const va = variantes(a);
  for (const v of variantes(b)) if (va.has(v)) return true;
  return false;
}

export type EstadoCodigo = "ok" | "expirado" | "bloqueado" | "usado" | "ausente";

export function estadoCodigo(
  row: { expires_at: string; attempts: number; used_at: string | null } | null | undefined,
  agora = new Date(),
): EstadoCodigo {
  if (!row) return "ausente";
  if (row.used_at) return "usado";
  if (row.attempts >= RESGATE_MAX_TENTATIVAS) return "bloqueado";
  if (new Date(row.expires_at).getTime() <= agora.getTime()) return "expirado";
  return "ok";
}

export function podeEnviarCodigo(enviosUltimaHora: Date[], agora = new Date()): boolean {
  if (enviosUltimaHora.length >= RESGATE_MAX_ENVIOS_HORA) return false;
  const ultimo = enviosUltimaHora[0];
  return !ultimo || agora.getTime() - ultimo.getTime() >= RESGATE_COOLDOWN_SEG * 1000;
}
