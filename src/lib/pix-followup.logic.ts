// Follow-up inteligente de pagamento Pix pendente — LÓGICA PURA (sem I/O).
//
// Regras definidas pela usuária (2026-12-10):
//   • Só cobranças Pix PENDENTES (status ATIVA), criadas há até 7 dias.
//   • No máximo 3 tentativas por cobrança:
//       1ª — 20 min após a cobrança ser criada;
//       2ª — 6 h depois da 1ª tentativa ENVIADA;
//       3ª — 2 dias depois da 2ª tentativa ENVIADA.
//   • Parar quando: pagar, cancelar/expirar a cobrança, ou acabarem as 3 tentativas.
//   • Não mandar de madrugada: só das 08h às 20h (horário de Brasília).
//     O que cair fora da janela é adiado para as 08h da manhã seguinte.
//
// Tudo que é número está em PIX_FOLLOWUP_CONFIG no topo — para mudar a
// régua, muda-se ali (e o teste em scripts/test-pix-followup.cjs cobre).
//
// Este arquivo NÃO importa nada (nem Supabase, nem ViperConnect): a decisão
// é testável sem banco e sem rede. A orquestração (buscar, enviar, gravar)
// vive em pix-followup.server.ts.

export const PIX_FOLLOWUP_CONFIG = {
  /** Tentativas por cobrança. */
  maxAttempts: 3,
  /** Janela: só cobranças criadas há até N dias entram na régua. */
  windowDays: 7,
  /** Atrasos entre tentativas (a 1ª conta da criação da cobrança; as demais
   *  contam do ENVIO da tentativa anterior). */
  attemptDelaysMs: [
    20 * 60 * 1000, // 1ª: 20 minutos após criar a cobrança
    6 * 60 * 60 * 1000, // 2ª: 6 horas depois da 1ª
    2 * 24 * 60 * 60 * 1000, // 3ª: 2 dias depois da 2ª
  ] as const,
  /** Janela de envio (horário de Brasília). Fora dela, adia para as 08h. */
  quietStartHour: 20, // a partir das 20h não manda
  quietEndHour: 8, // volta a mandar às 08h
  timezone: "America/Sao_Paulo",
  /**
   * Margem de segurança do código Pix: a cobrança Efí expira em 60 min.
   * Só inclui o código copia-e-cola na mensagem se faltarem mais que
   * (60 - 55) = 5 min de validade — evita mandar código prestes a expirar.
   * Depois disso a mensagem usa o link do checkout (novo código).
   */
  codeValidMs: 55 * 60 * 1000,
} as const;

export type FollowupAttemptNumber = 1 | 2 | 3;

export interface FollowupTxLike {
  txid: string;
  user_id: string;
  status: string;
  plan_type: string;
  amount: number;
  pix_copia_e_cola: string | null;
  created_at: string;
}

export interface FollowupProfileLike {
  phone: string | null;
  display_name: string | null;
  status: string | null;
}

export interface FollowupAttemptLike {
  attempt: number;
  status: string; // 'sent' | 'sending' | 'failed'
  sent_at: string | null;
}

export type FollowupDecision =
  | {
      action: "send";
      attempt: FollowupAttemptNumber;
      /** true = inclui o código Pix; false = usa o link do checkout. */
      includeCode: boolean;
      dueAt: Date;
    }
  | {
      action: "skip";
      reason: "not-due" | "no-phone" | "superseded" | "deferred-quiet";
      dueAt?: Date;
    }
  | {
      action: "stop";
      reason: "paid" | "cancelled" | "window-ended" | "attempts-done";
    };

// ── Horário de Brasília ──────────────────────────────────────────────────

function spParts(d: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: PIX_FOLLOWUP_CONFIG.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour") % 24,
    minute: get("minute"),
    second: get("second"),
  };
}

/** Offset de Brasília em ms (negativo: UTC-3). Calculado via Intl (sem DST fixo). */
function spOffsetMs(d: Date): number {
  const p = spParts(d);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - d.getTime();
}

export function isQuietHour(d: Date): boolean {
  const h = spParts(d).hour;
  return h >= PIX_FOLLOWUP_CONFIG.quietStartHour || h < PIX_FOLLOWUP_CONFIG.quietEndHour;
}

/**
 * Próximo instante em que pode enviar: o próprio instante, se estiver na
 * janela (08h–20h de Brasília); senão, as 08h da manhã seguinte (ou de hoje,
 * se ainda não passou das 08h).
 */
export function nextSendableTime(d: Date): Date {
  const p = spParts(d);
  if (p.hour >= PIX_FOLLOWUP_CONFIG.quietEndHour && p.hour < PIX_FOLLOWUP_CONFIG.quietStartHour) {
    return d;
  }
  const targetDay = p.hour >= PIX_FOLLOWUP_CONFIG.quietStartHour ? p.day + 1 : p.day;
  const wall = Date.UTC(p.year, p.month - 1, targetDay, PIX_FOLLOWUP_CONFIG.quietEndHour, 0, 0);
  return new Date(wall - spOffsetMs(new Date(wall)));
}

// ── Decisão ──────────────────────────────────────────────────────────────

export function decideFollowUp(input: {
  tx: FollowupTxLike;
  profile: FollowupProfileLike | null;
  /** Tentativas já ENVIADAS (status 'sent'), ordenadas por attempt. */
  attempts: FollowupAttemptLike[];
  /** true quando existe outra cobrança ATIVA mais recente do mesmo usuário. */
  hasNewerCharge: boolean;
  now: Date;
}): FollowupDecision {
  const { tx, profile, attempts, hasNewerCharge, now } = input;
  const createdAt = new Date(tx.created_at).getTime();
  const nowMs = now.getTime();

  // 1. Pagou? (transação concluída OU perfil ativo por outra cobrança.)
  if (tx.status === "CONCLUIDA" || profile?.status === "ativo") {
    return { action: "stop", reason: "paid" };
  }
  // 2. Cobrança não está mais ativa (recusada/cancelada/removida).
  if (tx.status !== "ATIVA") {
    return { action: "stop", reason: "cancelled" };
  }
  // 3. Janela de 7 dias acabou.
  if (nowMs - createdAt > PIX_FOLLOWUP_CONFIG.windowDays * 24 * 60 * 60 * 1000) {
    return { action: "stop", reason: "window-ended" };
  }
  // 4. As 3 tentativas já foram.
  const sent = attempts.filter((a) => a.status === "sent");
  if (sent.length >= PIX_FOLLOWUP_CONFIG.maxAttempts) {
    return { action: "stop", reason: "attempts-done" };
  }
  // 5. O usuário gerou outra cobrança mais recente — a antiga está superada.
  if (hasNewerCharge) {
    return { action: "skip", reason: "superseded" };
  }
  // 6. Sem telefone não há como avisar (não consome tentativa).
  if (!profile?.phone?.trim()) {
    return { action: "skip", reason: "no-phone" };
  }

  // 7. Próxima tentativa e quando ela vence.
  const nextAttempt = (sent.length + 1) as FollowupAttemptNumber;
  const delay = PIX_FOLLOWUP_CONFIG.attemptDelaysMs[nextAttempt - 1];
  const baseMs =
    nextAttempt === 1
      ? createdAt
      : new Date(sent[sent.length - 1].sent_at ?? tx.created_at).getTime();
  const rawDue = new Date(baseMs + delay);
  const due = nextSendableTime(rawDue);
  if (nowMs < due.getTime()) {
    return {
      action: "skip",
      reason: due.getTime() !== rawDue.getTime() ? "deferred-quiet" : "not-due",
      dueAt: due,
    };
  }

  // 8. Código Pix só na 1ª tentativa e só dentro da validade (55 min).
  const includeCode =
    nextAttempt === 1 && nowMs - createdAt < PIX_FOLLOWUP_CONFIG.codeValidMs;
  return { action: "send", attempt: nextAttempt, includeCode, dueAt: due };
}

// ── Mensagens (rascunho — a usuária aprova o texto antes de publicar) ────
// Placeholders: {nome} (primeiro nome), {codigo} (Pix copia-e-cola),
// {link} (checkout para gerar novo código), {valor} (R$ do plano).

export const FOLLOWUP_MESSAGES: Record<
  "attempt1_code" | "attempt1_link" | "attempt2" | "attempt3",
  string
> = {
  attempt1_code:
    "Olá {nome}! 👋 Você gerou o Pix do CNH Fora da Caixinha, mas o pagamento ainda não chegou aqui. Copia o código abaixo e paga — ele expira 1 hora depois de gerado:\n\n{codigo}\n\nPix de R$ {valor}. Qualquer dúvida, chama aqui!",
  attempt1_link:
    "Olá {nome}! 👋 Você gerou o Pix do CNH Fora da Caixinha, mas o pagamento ainda não chegou aqui. O código anterior expirou — gera um novo aqui e conclui em 1 minuto:\n\n{link}\n\nPix de R$ {valor}. Qualquer dúvida, chama aqui!",
  attempt2:
    "Olá {nome}! Seu acesso ao CNH Fora da Caixinha continua pendente. O código Pix anterior expirou, mas é só gerar um novo aqui e concluir em 1 minuto:\n\n{link}\n\nPix de R$ {valor}. Precisa de ajuda? Chama aqui!",
  attempt3:
    "Olá {nome}! Último lembrete 🙂 Seu acesso ao CNH Fora da Caixinha ainda está pendente. Garante sua vaga aqui:\n\n{link}\n\nPix de R$ {valor}. Se não quiser mais, é só ignorar esta mensagem — não vamos mais te incomodar por isso.",
};

export function pickFollowupMessage(attempt: FollowupAttemptNumber, includeCode: boolean): string {
  if (attempt === 1) return includeCode ? FOLLOWUP_MESSAGES.attempt1_code : FOLLOWUP_MESSAGES.attempt1_link;
  if (attempt === 2) return FOLLOWUP_MESSAGES.attempt2;
  return FOLLOWUP_MESSAGES.attempt3;
}

/** Nome amigável do plano (1_month / 3_months / 6_months). */
export function planLabel(planType: string): string {
  if (planType === "1_month") return "mensal";
  if (planType === "3_months") return "trimestral";
  if (planType === "6_months") return "semestral";
  return planType;
}

export function formatBrl(amount: number): string {
  return amount.toFixed(2).replace(".", ",");
}
