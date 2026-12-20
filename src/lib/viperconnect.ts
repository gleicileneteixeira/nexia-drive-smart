// Integração ViperConnect / Uno API para envio de mensagens de boas-vindas via WhatsApp.
// Tudo roda no servidor (service_role) para nunca expor o token ao cliente.

interface ViperConnectSettings {
  api_url: string;
  token: string;
  instance_id: string;
  welcome_enabled: string;
  welcome_message: string;
  welcome_media_url: string;
  /** Liga/desliga a mensagem final com os dados de acesso (usuário). */
  access_enabled: string;
  /** Texto da mensagem final de acesso ({email} é resolvido no envio). */
  access_message: string;
  /** JID do grupo de alunos (opcional — sem ele, resolve pelo nome). */
  group_jid: string;
}

const VIPER_KEYS = [
  "viperconnect_api_url",
  "viperconnect_token",
  "viperconnect_instance_id",
  "viperconnect_welcome_enabled",
  "viperconnect_welcome_message",
  "viperconnect_welcome_media_url",
  "viperconnect_welcome_access_enabled",
  "viperconnect_welcome_access_message",
  "viperconnect_group_jid",
] as const;

/**
 * Mensagem FINAL da boas-vindas: usuário + como recuperar a senha.
 * A senha original é guardada em hash (não é possível lê-la), então o texto
 * orienta que é a criada no cadastro e oferece a palavra-chave "SENHA"
 * (fluxo de reset já existente). Usa só quebra simples (\n) para sair como
 * UMA mensagem — o split de caixas acontece apenas em linha em branco.
 */
export const WELCOME_ACCESS_DEFAULT =
  "🔐 *Seus dados de acesso* — tire um print e guarde!\n👤 Usuário: seu CPF ou e-mail cadastrado\n🔒 Senha: a que você criou no cadastro\n⚠️ Esqueceu? Toque em *Resgatar minha senha* na tela de login que enviamos um código para o seu WhatsApp cadastrado.";

export async function getViperConnectSettings(): Promise<ViperConnectSettings> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("system_settings")
    .select("key, value")
    .in("key", VIPER_KEYS as unknown as string[]);
  if (error) throw new Error(error.message);
  const map = Object.fromEntries((data ?? []).map((r) => [r.key, r.value ?? ""]));
  return {
    api_url: map.viperconnect_api_url ?? "",
    token: map.viperconnect_token ?? "",
    instance_id: map.viperconnect_instance_id ?? "",
    welcome_enabled: map.viperconnect_welcome_enabled ?? "false",
    welcome_message:
      map.viperconnect_welcome_message ??
      "Olá {nome}! Seja muito bem-vindo(a) à CNH Fora da Caixinha. Seu acesso já está liberado! 🚀",
    welcome_media_url: map.viperconnect_welcome_media_url ?? "",
    // Nascem LIGADOS por padrão: a mensagem de acesso vai sempre que há e-mail.
    access_enabled: map.viperconnect_welcome_access_enabled ?? "true",
    access_message: map.viperconnect_welcome_access_message || WELCOME_ACCESS_DEFAULT,
    // JID do grupo de alunos (ex.: "1203630...@g.us"). Vazio = resolve pelo nome.
    group_jid: map.viperconnect_group_jid ?? "",
  };
}

// Normaliza um número de telefone para o formato esperado pela API (dígitos, com DDI 55).
export function normalizePhone(raw: string): string {
  let digits = (raw || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10) digits = "55" + digits; // fixo sem DDI
  if (digits.length === 11 && !digits.startsWith("55")) digits = "55" + digits;
  return digits;
}

export interface DispatchResult {
  ok: boolean;
  status?: number;
  error?: string;
}

/** Primeiro nome com capitalização normal (o cadastro guarda em MAIÚSCULAS). */
function primeiroNome(display: string | null | undefined): string {
  const first = (display || "").trim().split(/\s+/)[0] || "";
  if (!first) return "aluno(a)";
  const low = first.toLowerCase();
  return low.charAt(0).toUpperCase() + low.slice(1);
}

// Envio genérico no contrato OFICIAL ViperConnect (formato WhatsApp Cloud API):
//   POST {api_url}/v15.0/{SESSAO}/messages
//   Header: Authorization: Bearer <UNOAPI_AUTH_TOKEN>
//   Body: { messaging_product, to, type, text/image }
// Fonte: guia oficial de mensagens + solução de problemas do ViperConnect.
export interface SendWhatsAppArgs {
  /** WhatsApp do destinatário (qualquer formato — normalizado p/ dígitos c/ DDI). */
  to: string;
  /** Texto da mensagem (ou legenda, se houver imagem). */
  body: string;
  /** URL pública de imagem (opcional — envia como imagem com legenda). */
  imageUrl?: string;
  /** Sessão remetente (número conectado). Padrão: a salva nas configurações. */
  session?: string;
}

export async function sendWhatsAppMessage({ to, body, imageUrl, session }: SendWhatsAppArgs): Promise<DispatchResult> {
  const s = await getViperConnectSettings();

  if (!s.api_url || !s.token) {
    return { ok: false, error: "ViperConnect não configurado (URL ou token ausente). Ajuste em Admin → Configurações → WhatsApp." };
  }
  // {SESSAO} = número do WhatsApp conectado (só dígitos, com DDI 55).
  const sessionDigits = normalizePhone(session ?? s.instance_id);
  if (sessionDigits.length < 10) {
    return { ok: false, error: "Sessão do WhatsApp não configurada (número da sessão)." };
  }
  const dest = normalizePhone(to);
  if (dest.length < 10) return { ok: false, error: "Número de destino inválido." };

  const endpoint = `${s.api_url.replace(/\/$/, "")}/v15.0/${sessionDigits}/messages`;
  // Guia oficial (solução de problemas): 401 se resolve com "Bearer TOKEN".
  const auth = s.token.trim().toLowerCase().startsWith("bearer ")
    ? s.token.trim()
    : `Bearer ${s.token.trim()}`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: auth,
  };
  const payload: Record<string, unknown> = imageUrl
    ? { messaging_product: "whatsapp", to: dest, type: "image", image: { link: imageUrl, caption: body } }
    : { messaging_product: "whatsapp", to: dest, type: "text", text: { body } };

  try {
    // Timeout: sem ele, uma API lenta trava a chamada e o painel nunca responde
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text().catch(() => "");
    if (!res.ok) {
      console.error("Erro ViperConnect:", res.status, text);
      return { ok: false, status: res.status, error: `Falha ${res.status}: ${text.slice(0, 200)}` };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro de rede";
    console.error("Erro ao chamar ViperConnect:", msg);
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: false, error: "Tempo esgotado na API (25s). Tente de novo." };
    }
    return { ok: false, error: msg };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MENSAGENS AUTOMÁTICAS (templates configuráveis no painel admin)
// Cada template: liga/desliga + texto (com {nome}) + mídia opcional.
// Chaves em system_settings: wa_<tipo>_enabled | wa_<tipo>_message | wa_<tipo>_media_url
// ─────────────────────────────────────────────────────────────────────────────
export type WaTemplateKey = "reset" | "reminder" | "billing" | "abandoned";

export interface WaTemplate {
  enabled: boolean;
  message: string;
  media_url: string;
  /** Segundos entre cada parte (mensagem fragmentada). Padrão 3. */
  delay_sec: number;
}

export const WA_TEMPLATE_META: Record<WaTemplateKey, { title: string; description: string }> = {
  reset: {
    title: "Reset de senha",
    description: "Reset manual do admin: gera senha temporária e envia no WhatsApp (use {senha} e {email} no texto).",
  },
  reminder: {
    title: "Lembrete de estudo",
    description: "Alunos com meta do cronograma pendente no dia.",
  },
  billing: {
    title: "Cobrança e acesso",
    description: "Acesso pendente de pagamento ou expirado.",
  },
  abandoned: {
    title: "Cadastro sem pagamento",
    description: "Cadastrou mas não pagou dentro do prazo (só contas recentes).",
  },
};

export const WA_DEFAULT_MESSAGES: Record<WaTemplateKey, string> = {
  reset: "Olá {nome}! Tudo bem? 🔑\n\nSegue sua senha temporária da CNH Fora da Caixinha:\n\n👤 Usuário: seu CPF ou e-mail cadastrado ({email})\n🔒 Senha temporária: *{senha}*\n\nEntre com ela e crie uma nova senha em seguida. Depois, seu login é CPF ou e-mail cadastrado + a senha que você criou.",
  reminder: "Olá {nome}! 📚 Sua meta de leitura de hoje na CNH Fora da Caixinha está te esperando. Bora manter o ritmo? 💪",
  billing: "Olá {nome}! ⚠️ Seu acesso à CNH Fora da Caixinha está pendente de pagamento ou expirado. Regularize para continuar estudando. Qualquer dúvida, chama aqui! 💳",
  abandoned: "Olá {nome}! 👋 Vimos que você criou sua conta na CNH Fora da Caixinha mas ainda não concluiu o pagamento. Sua vaga continua reservada! Precisa de ajuda? Chama aqui. 🚀",
};

const WA_DEFAULTS: Record<WaTemplateKey, { message: string }> = {
  reset: { message: WA_DEFAULT_MESSAGES.reset },
  reminder: { message: WA_DEFAULT_MESSAGES.reminder },
  billing: { message: WA_DEFAULT_MESSAGES.billing },
  abandoned: { message: WA_DEFAULT_MESSAGES.abandoned },
};

export const WA_TEMPLATE_KEYS = [
  "wa_reset_enabled",
  "wa_reset_message",
  "wa_reset_media_url",
  "wa_reminder_enabled",
  "wa_reminder_message",
  "wa_reminder_media_url",
  "wa_billing_enabled",
  "wa_billing_message",
  "wa_billing_media_url",
  "wa_abandoned_enabled",
  "wa_abandoned_message",
  "wa_abandoned_media_url",
  "wa_abandoned_hours",
  "wa_reset_delay_sec",
  "wa_reminder_delay_sec",
  "wa_billing_delay_sec",
  "wa_abandoned_delay_sec",
] as const;

export interface WaTemplates {
  templates: Record<WaTemplateKey, WaTemplate>;
  /** Horas após o cadastro para cobrar quem não pagou (padrão 48 = 2 dias). */
  abandoned_hours: number;
}

export async function getWaTemplates(): Promise<WaTemplates> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("system_settings")
    .select("key, value")
    .in("key", WA_TEMPLATE_KEYS as unknown as string[]);
  const map = Object.fromEntries((data ?? []).map((r) => [r.key, r.value ?? ""]));
  const build = (k: WaTemplateKey): WaTemplate => {
    const delay = parseInt(map[`wa_${k}_delay_sec`] ?? "", 10);
    const raw = map[`wa_${k}_enabled`];
    return {
      // Reset nasce LIGADO por padrão (só desliga se gravado "false"); demais nascem desligadas
      enabled: k === "reset" ? raw !== "false" : raw === "true",
      message: map[`wa_${k}_message`] || WA_DEFAULTS[k].message,
      media_url: map[`wa_${k}_media_url`] ?? "",
      delay_sec: Number.isFinite(delay) && delay >= 0 ? delay : 3,
    };
  };
  const hours = parseInt(map.wa_abandoned_hours ?? "", 10);
  return {
    templates: { reset: build("reset"), reminder: build("reminder"), billing: build("billing"), abandoned: build("abandoned") },
    abandoned_hours: Number.isFinite(hours) && hours > 0 ? hours : 48,
  };
}

/** Saudação conforme o horário de Brasília (para o placeholder {saudacao}). */
export function saudacaoBrasilia(now: Date = new Date()): string {
  const hourStr = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "numeric",
    hour12: false,
  }).format(now);
  const h = parseInt(hourStr, 10);
  if (h >= 5 && h < 12) return "Bom dia";
  if (h >= 12 && h < 18) return "Boa tarde";
  return "Boa noite";
}

/** Quebra o texto em partes: cada parágrafo (linha em branco) = 1 mensagem. */
export function splitMessageParts(body: string): string[] {
  const parts = (body || "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  return parts.length > 0 ? parts : [body];
}

/**
 * Formato salvo no banco: JSON com a lista de caixas (["msg1", "msg2"]).
 * Textos antigos (texto corrido) caem no legado: divisão por linha em branco.
 */
export function parseStoredMessage(stored: string): string[] {
  const s = (stored || "").trim();
  if (!s) return [stored];
  if (s.startsWith("[")) {
    try {
      const arr: unknown = JSON.parse(s);
      if (Array.isArray(arr) && arr.every((x) => typeof x === "string")) {
        const clean = (arr as string[]).map((p) => p.trim()).filter((p) => p.length > 0);
        if (clean.length > 0) return clean;
      }
    } catch {
      /* não é JSON — segue o legado */
    }
  }
  return splitMessageParts(s);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Envia o texto em sequência (mensagens fragmentadas), com intervalo entre
 * cada parte. Resolve {nome}, {saudacao} e vars extras em todas as partes.
 */
export async function sendWhatsAppSequence({
  to,
  body,
  name,
  imageUrl,
  session,
  delaySec = 3,
  vars,
  parts,
}: {
  to: string;
  body: string;
  name: string;
  imageUrl?: string;
  session?: string;
  delaySec?: number;
  vars?: Record<string, string>;
  /** Lista explícita de mensagens (das caixinhas) — quando presente, NÃO divide por linha em branco. */
  parts?: string[];
}): Promise<DispatchResult & { sent: boolean; parts: number; sentParts: number }> {
  const saudacao = saudacaoBrasilia();
  const resolve = (text: string) => {
    let out = text.replace(/\{nome\}/gi, primeiroNome(name)).replace(/\{saudacao\}/gi, saudacao);
    for (const [vk, vv] of Object.entries(vars ?? {})) {
      out = out.split(`{${vk}}`).join(vv);
    }
    return out;
  };
  const source = parts && parts.length ? parts : splitMessageParts(body);
  const resolved = source.map((p) => resolve(p).trim()).filter((p) => p.length > 0);
  if (resolved.length === 0) {
    return { ok: false, sent: false, parts: 0, sentParts: 0, error: "Mensagem vazia." };
  }
  const waitMs = Math.max(0, Math.min(60, delaySec)) * 1000;
  let sent = 0;
  let lastError: string | undefined;
  let lastStatus: number | undefined;
  for (let i = 0; i < resolved.length; i++) {
    if (i > 0 && waitMs > 0) await sleep(waitMs);
    // Imagem (se houver) vai na primeira parte, como legenda
    const res = await sendWhatsAppMessage({
      to,
      body: resolved[i],
      imageUrl: i === 0 ? imageUrl : undefined,
      session,
    });
    lastStatus = res.status;
    if (res.ok) {
      sent++;
    } else {
      lastError = res.error;
      console.error(`ViperConnect parte ${i + 1}/${resolved.length}:`, res.status, res.error);
    }
  }
  if (sent === 0) return { ok: false, sent: false, parts: resolved.length, sentParts: 0, status: lastStatus, error: lastError };
  return { ok: sent === resolved.length, sent: true, parts: resolved.length, sentParts: sent, status: lastStatus, error: sent === resolved.length ? undefined : lastError };
}

/**
 * Envia um template para um número. Placeholders: {nome} (primeiro nome) +
 * vars extras (ex.: {senha} no reset). Retorna {sent:false} (sem erro) quando
 * o template está desligado — o chamador decide se isso é esperado.
 */
export async function sendWaTemplate(
  to: string,
  name: string,
  key: WaTemplateKey,
  opts?: { force?: boolean; vars?: Record<string, string>; session?: string }
): Promise<DispatchResult & { sent: boolean; parts: number; sentParts: number }> {
  const { templates } = await getWaTemplates();
  const t = templates[key];
  if (!t.enabled && !opts?.force) {
    return { ok: true, sent: false, parts: 0, sentParts: 0, error: "Template desativado no painel." };
  }
  const res = await sendWhatsAppSequence({
    to,
    body: t.message || WA_DEFAULTS[key].message,
    name,
    imageUrl: t.media_url || undefined,
    session: opts?.session,
    delaySec: t.delay_sec,
    vars: opts?.vars,
    parts: parseStoredMessage(t.message || WA_DEFAULTS[key].message),
  });
  return res;
}
export async function dispatchViperConnectWelcome(
  phone: string,
  name: string,
  opts?: {
    /** E-mail de login do aluno — habilita a mensagem final de dados de acesso. */
    email?: string;
  }
): Promise<DispatchResult & { sentParts?: number; parts?: number }> {
  const s = await getViperConnectSettings();

  if (s.welcome_enabled !== "true") {
    return { ok: false, error: "Envio de boas-vindas desativado nas configurações." };
  }

  // Mesmo motor dos templates: a mensagem salva no banco é a lista de caixas
  // em JSON (["msg1", "msg2"]) — cada item sai como mensagem individual
  // separada pelo loop interno (for...of), com pequeno intervalo entre elas.
  const parts = parseStoredMessage(s.welcome_message || "Olá {nome}!");
  const email = (opts?.email ?? "").trim();
  // ÚLTIMA mensagem: dados de acesso (usuário + orientação de senha).
  // Só entra quando há e-mail — sem login não há o que informar.
  if (s.access_enabled === "true" && email) {
    parts.push(...parseStoredMessage(s.access_message || WELCOME_ACCESS_DEFAULT));
  }
  // Convite do grupo (Mão na Roda) junto da boas-vindas de quem pagou —
  // a adição automática nem sempre funciona, então o convite vai na
  // mensagem e a pessoa entra clicando. O link é o mesmo do popup da
  // plataforma (app_settings.whatsapp_group_link, editável no admin).
  // Quem é "liberado" não recebe boas-vindas, logo não recebe o convite.
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("app_settings")
      .select("value")
      .eq("key", "whatsapp_group_link")
      .maybeSingle();
    const groupLink = (row?.value ?? "").trim();
    if (groupLink) {
      parts.push(
        `🎉 E tem mais, {nome}: quem compra entra no nosso grupo exclusivo de alunos no WhatsApp, o *Mão na Roda*! Se você ainda não entrou, é só clicar aqui: ${groupLink}`,
      );
    }
  } catch {
    /* sem link configurado — a boas-vindas segue sem o convite */
  }
  const res = await sendWhatsAppSequence({
    to: phone,
    body: s.welcome_message || "Olá {nome}!",
    name,
    imageUrl: s.welcome_media_url || undefined,
    delaySec: 1,
    parts,
    vars: email ? { email } : undefined,
  });
  return res;
}


// ─────────────────────────────────────────────────────────────────────────────
// FILA DE REENVIO — API caiu, ninguém fica sem boas-vindas/grupo.
// Tabela whatsapp_fila (migration 20261216120000): 1 linha por pessoa+tipo
// (unique) = nunca duplica. Falhou -> status pendente, SEM reagendamento
// fixo: o agendador chama POST /api/whatsapp/fila a cada poucos minutos
// (mesmo segredo do follow-up Pix), testa se a API está online e só então
// reenvia os pendentes — API caída não queima tentativa de ninguém.
// Máx. 12 tentativas com a API online ->
// status falhou (admin vê no painel e pode reenviar na mão).
// Sem a tabela (migration ainda não colada): envia direto, como antes.
// ─────────────────────────────────────────────────────────────────────────────
export type FilaTipo = "boas_vindas" | "grupo";
const FILA_MAX_TENTATIVAS = 12;

async function filaSupabase() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Reserva a linha da fila. Retorna null se já enviado/processando ou sem tabela. */
async function filaReservar(userId: string, tipo: FilaTipo): Promise<{ id: string; tentativas: number } | "enviado" | "sem-tabela" | null> {
  try {
    const db = await filaSupabase();
    const { data: existente } = await db.from("whatsapp_fila").select("id,status,tentativas,atualizado_em").eq("user_id", userId).eq("tipo", tipo).maybeSingle();
    if (existente?.status === "enviado") return "enviado";
    if (existente?.status === "processando" && Date.now() - new Date(existente.atualizado_em).getTime() < 10 * 60_000) return null;
    if (!existente) {
      const { data, error } = await db.from("whatsapp_fila").insert({ user_id: userId, tipo, status: "processando", tentativas: 1 }).select("id,tentativas").single();
      if (error) {
        if (/whatsapp_fila|relation|schema cache/i.test(error.message)) return "sem-tabela";
        return null; // corrida: outra chamada reservou
      }
      return data;
    }
    const { data, error } = await db.from("whatsapp_fila")
      .update({ status: "processando", tentativas: (existente.tentativas ?? 0) + 1, atualizado_em: new Date().toISOString() })
      .eq("id", existente.id).neq("status", "enviado").select("id,tentativas").single();
    if (error) return null;
    return data;
  } catch { return "sem-tabela"; }
}

async function filaFinalizar(id: string, ok: boolean, tentativas: number, erro?: string) {
  try {
    const db = await filaSupabase();
    const agora = new Date();
    if (ok) {
      await db.from("whatsapp_fila").update({ status: "enviado", enviado_em: agora.toISOString(), ultimo_erro: erro ?? null, atualizado_em: agora.toISOString() }).eq("id", id);
    } else if (tentativas >= FILA_MAX_TENTATIVAS) {
      await db.from("whatsapp_fila").update({ status: "falhou", ultimo_erro: erro ?? "Falha no envio.", atualizado_em: agora.toISOString() }).eq("id", id);
    } else {
      await db.from("whatsapp_fila").update({ status: "pendente", ultimo_erro: erro ?? "Falha no envio.", proxima_tentativa: null, atualizado_em: agora.toISOString() }).eq("id", id);
    }
  } catch (e) { console.error("Fila WhatsApp: finalizar falhou:", e); }
}

/** API online? Qualquer resposta HTTP = servidor de pé; rede/timeout = caída. */
export async function apiWhatsAppOnline(): Promise<boolean> {
  try {
    const s = await getViperConnectSettings();
    if (!s.api_url || !s.token) return false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      await fetch(s.api_url.replace(/\/$/, ""), { method: "GET", signal: controller.signal });
      return true;
    } finally { clearTimeout(timer); }
  } catch { return false; }
}

/** Passada do agendador: API online -> reenvia pendentes. Idempotente. */
export async function processarFilaWhatsApp(limite = 30) {
  if (!(await apiWhatsAppOnline())) {
    return { ok: true, apiOnline: false, processados: 0, enviados: 0, reagendados: 0 };
  }
  const db = await filaSupabase();
  const { data: pendentes, error } = await db.from("whatsapp_fila")
    .select("id,user_id,tipo,tentativas")
    .eq("status", "pendente")
    .order("criado_em", { ascending: true }).limit(limite);
  if (error) return { ok: false, apiOnline: true, erro: error.message, processados: 0, enviados: 0, reagendados: 0 };
  let enviados = 0, reagendados = 0;
  for (const item of pendentes ?? []) {
    // Reivindica: só processa quem conseguir virar processando.
    const { data: claim } = await db.from("whatsapp_fila")
      .update({ status: "processando", tentativas: item.tentativas + 1, atualizado_em: new Date().toISOString() })
      .eq("id", item.id).eq("status", "pendente").select("id,tentativas").maybeSingle();
    if (!claim) continue;
    const ok = item.tipo === "grupo"
      ? ["added", "already", "invite_sent"].includes(await addBuyerToGroupDireto(item.user_id))
      : await enviarBoasVindasDireto(item.user_id);
    await filaFinalizar(item.id, ok, claim.tentativas, ok ? undefined : "Envio recusado com API online — volta para a fila.");
    if (ok) enviados++;
    else {
      reagendados++;
      // Caiu de novo no meio: para a passada, o resto espera a API voltar.
      if (!(await apiWhatsAppOnline())) break;
    }
  }
  return { ok: true, apiOnline: true, processados: enviados + reagendados, enviados, reagendados };
}

// Dispara a boas-vindas para um comprador a partir do userId.
// Chamado por TODOS os caminhos que confirmam pagamento Pix (webhook EFI,
// polling do checkout e reconciliação), para que a mensagem não dependa de
// um único caminho de confirmação. Nunca lança: falha vira log.
async function enviarBoasVindasDireto(userId: string): Promise<boolean> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("phone, display_name, email")
      .eq("id", userId)
      .maybeSingle();

    if (!profile?.phone) {
      console.warn(`Boas-vindas não enviada para ${userId}: telefone ausente no perfil.`);
      return false;
    }

    // E-mail de login: perfil; se o perfil não tiver, cai no login (auth).
    let email = (profile.email ?? "").trim();
    if (!email) {
      try {
        const { data: auth } = await supabaseAdmin.auth.admin.getUserById(userId);
        email = (auth?.user?.email ?? "").trim();
      } catch {
        /* sem login no auth — segue sem e-mail (mensagem de acesso não entra) */
      }
    }

    const name = profile.display_name || profile.email || "aluno(a)";
    const res = await dispatchViperConnectWelcome(profile.phone, name, { email });
    if (!res.ok && !(res.sentParts && res.sentParts > 0)) {
      console.warn(`Boas-vindas ViperConnect não enviada para ${userId}: ${res.error}`);
      return false;
    }
    // Envio parcial conta como enviado: reenviar duplicaria as partes que foram.
    console.log(`Boas-vindas ViperConnect enviada para ${userId}.`);
    return true;
  } catch (err) {
    console.error("Erro ao disparar boas-vindas ViperConnect:", err);
    return false;
  }
}

/** Boas-vindas com fila: falhou (API caída) fica reagendado, sem duplicar. */
export async function sendPixWelcomeForUser(userId: string): Promise<void> {
  const reserva = await filaReservar(userId, "boas_vindas");
  if (reserva === "enviado" || reserva === null) return;
  if (reserva === "sem-tabela") { await enviarBoasVindasDireto(userId); return; }
  const ok = await enviarBoasVindasDireto(userId);
  await filaFinalizar(reserva.id, ok, reserva.tentativas, ok ? undefined : "Boas-vindas não enviada — reagendada.");
}

// ─────────────────────────────────────────────────────────────────────────────
// GRUPO DE WHATSAPP — adição automática após pagamento aprovado
// Grupo: "Mão na Roda". A conta conectada é admin do grupo.
// Chamado sempre que alguém PAGA: webhook, confirmação do checkout
// (receivePixConfirmation, por polling) e ativação manual "pago"
// (Pix por fora). Quem ganha acesso "liberado" (sorteio/trial) NÃO
// passa por aqui: fica só com o simulado, sem grupo.
// Endpoints ViperConnect (formato WhatsApp Cloud API, Bearer token):
//   GET  /v15.0/{sessao}/groups                          → lista grupos
//   GET  /v15.0/{sessao}/groups/{groupJid}/participants  → participantes
//   POST /v15.0/{sessao}/groups/{groupJid}/participants  → adiciona
//   GET  /v15.0/{sessao}/groups/{groupJid}/invite_link   → link de convite
// Atenção: as rotas de grupo exigem UNOAPI_META_GROUPS_ENABLED=true na
// instância; desligada, devolvem 404. E o POST de adicionar existe no código
// e nos testes do ViperConnect, mas não está no openapi.yaml oficial —
// precisa de 1 teste real na instância dela antes de confiar 100%.
// ─────────────────────────────────────────────────────────────────────────────

export const GROUP_NAME = "Mão na Roda";

interface ViperGroup {
  jid?: string;
  id?: string;
  subject?: string;
  participantsCount?: number;
  participants_count?: number;
}

interface ViperGroupParticipant {
  jid?: string;
  wa_id?: string;
  id?: string;
  user_id?: string;
  name?: string;
  is_admin?: boolean;
}

function viperAuth(token: string): string {
  const t = token.trim();
  return t.toLowerCase().startsWith("bearer ") ? t : `Bearer ${t}`;
}

interface ViperFetchResult {
  ok: boolean;
  status: number;
  text: string;
  json: any;
}

/** Chamada genérica às rotas do ViperConnect (mesmo auth/timeout do envio). */
async function viperFetch(path: string, init?: RequestInit): Promise<ViperFetchResult> {
  const s = await getViperConnectSettings();
  if (!s.api_url || !s.token) {
    throw new Error("ViperConnect não configurado (URL ou token ausente).");
  }
  // {SESSAO} = número do WhatsApp conectado (só dígitos, com DDI 55).
  const sessionDigits = normalizePhone(s.instance_id);
  if (sessionDigits.length < 10) {
    throw new Error("Sessão do WhatsApp não configurada (número da sessão).");
  }
  const endpoint = `${s.api_url.replace(/\/$/, "")}/v15.0/${sessionDigits}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(endpoint, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: viperAuth(s.token),
        ...(init?.headers ?? {}),
      },
      signal: controller.signal,
    });
    const text = await res.text().catch(() => "");
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* corpo não-JSON */
    }
    return { ok: res.ok, status: res.status, text, json };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolve o JID do grupo pelo nome. Se houver viperconnect_group_jid em
 * system_settings, usa ele direto (sem listar grupos).
 */
export async function resolveGroupJid(groupName: string = GROUP_NAME): Promise<string | null> {
  const s = await getViperConnectSettings();
  const override = (s.group_jid ?? "").trim();
  if (override) return override;
  let res: ViperFetchResult;
  try {
    res = await viperFetch("/groups");
  } catch (err) {
    console.error("ViperConnect: listar grupos falhou:", err);
    return null;
  }
  if (!res.ok) {
    console.error(`ViperConnect: listar grupos falhou (${res.status}):`, res.text.slice(0, 200));
    return null;
  }
  const groups: ViperGroup[] = Array.isArray(res.json?.groups) ? res.json.groups : [];
  // Formato Meta usa `id`; formato legado usa `jid`.
  const found = groups.find((g) => (g.subject ?? "").trim() === groupName.trim());
  const jid = found?.jid ?? found?.id ?? null;
  if (!jid) {
    console.warn(`ViperConnect: grupo "${groupName}" não encontrado entre ${groups.length} grupos.`);
  }
  return jid;
}

/** Confere se um telefone já é participante do grupo (idempotência). */
export async function isGroupParticipant(groupJid: string, phone: string): Promise<boolean> {
  const target = normalizePhone(phone);
  let res: ViperFetchResult;
  try {
    res = await viperFetch(`/groups/${encodeURIComponent(groupJid)}/participants`);
  } catch (err) {
    console.error("ViperConnect: listar participantes falhou:", err);
    return false;
  }
  if (!res.ok) {
    console.error(`ViperConnect: listar participantes falhou (${res.status}):`, res.text.slice(0, 200));
    return false;
  }
  const list: ViperGroupParticipant[] = Array.isArray(res.json?.participants) ? res.json.participants : [];
  return list.some((p) => {
    for (const raw of [p.wa_id, p.jid, p.id]) {
      if (!raw) continue;
      const digits = raw.replace(/\D/g, "");
      // Compara exato ou por sufixo (jid pode vir sem DDI).
      if (digits && (digits === target || digits.endsWith(target) || target.endsWith(digits))) return true;
    }
    return false;
  });
}

/** Lista os telefones dos participantes do grupo (só dígitos, sem normalizar). */
export async function listGroupParticipantPhones(groupJid: string): Promise<Set<string> | null> {
  let res: ViperFetchResult;
  try {
    res = await viperFetch(`/groups/${encodeURIComponent(groupJid)}/participants`);
  } catch (err) {
    console.error("ViperConnect: listar participantes falhou:", err);
    return null;
  }
  if (!res.ok) {
    console.error(`ViperConnect: listar participantes falhou (${res.status}):`, res.text.slice(0, 200));
    return null;
  }
  const list: ViperGroupParticipant[] = Array.isArray(res.json?.participants) ? res.json.participants : [];
  const phones = new Set<string>();
  for (const p of list) {
    for (const raw of [p.wa_id, p.jid, p.id]) {
      if (!raw) continue;
      const digits = raw.replace(/\D/g, "");
      if (digits) phones.add(digits);
    }
  }
  return phones;
}

export interface AddGroupParticipantResult {
  /** HTTP 2xx da API. */
  ok: boolean;
  /** O número voltou em `added`. */
  added: boolean;
  /** O número voltou em `failed` (ou não voltou em `added`). */
  failed: boolean;
  status?: number;
  error?: string;
}

/** Adiciona um participante ao grupo — só wa_id (o servidor resolve o LID). */
export async function addGroupParticipant(groupJid: string, phone: string): Promise<AddGroupParticipantResult> {
  const waId = normalizePhone(phone);
  if (waId.length < 10) {
    return { ok: false, added: false, failed: true, error: "Número inválido." };
  }
  let res: ViperFetchResult;
  try {
    res = await viperFetch(`/groups/${encodeURIComponent(groupJid)}/participants`, {
      method: "POST",
      body: JSON.stringify({ participants: [{ wa_id: waId }] }),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro de rede";
    console.error("ViperConnect: adicionar ao grupo falhou:", msg);
    return { ok: false, added: false, failed: true, error: msg };
  }
  if (!res.ok) {
    console.error(`ViperConnect: adicionar ao grupo falhou (${res.status}):`, res.text.slice(0, 200));
    return { ok: false, added: false, failed: true, status: res.status, error: `Falha ${res.status}: ${res.text.slice(0, 200)}` };
  }
  const added: unknown[] = Array.isArray(res.json?.added) ? res.json.added : [];
  const failed: unknown[] = Array.isArray(res.json?.failed) ? res.json.failed : [];
  const digitsOf = (x: unknown) => String(x).replace(/\D/g, "");
  const inAdded = added.some((x) => digitsOf(x) === waId);
  const inFailed = failed.some((x) => digitsOf(x) === waId);
  return { ok: true, added: inAdded, failed: inFailed || !inAdded, status: res.status };
}

/** Pega o link de convite do grupo (fallback quando a adição direta falha). */
export async function getGroupInviteLink(groupJid: string): Promise<string | null> {
  let res: ViperFetchResult;
  try {
    res = await viperFetch(`/groups/${encodeURIComponent(groupJid)}/invite_link`);
  } catch (err) {
    console.error("ViperConnect: link de convite falhou:", err);
    return null;
  }
  if (!res.ok) {
    console.error(`ViperConnect: link de convite falhou (${res.status}):`, res.text.slice(0, 200));
    return null;
  }
  const link = res.json?.invite_link ?? res.json?.inviteLink ?? null;
  return typeof link === "string" && link.startsWith("http") ? link : null;
}

export type AddBuyerToGroupResult = "added" | "already" | "invite_sent" | "invite_failed" | "skipped" | "error";

/**
 * Adiciona um comprador ao grupo "Mão na Roda" após pagamento aprovado.
 * Chamado SOMENTE pelo webhook de pagamento — nunca lança: qualquer falha
 * vira log e o webhook segue (o acesso pago nunca é bloqueado por isto).
 * Idempotente: se já é participante, não faz nada (webhook reenviado não
 * adiciona duas vezes). Se a adição direta falha (ex.: privacidade da
 * pessoa bloqueia), envia o link de convite no WhatsApp para ela entrar
 * sozinha.
 */
async function addBuyerToGroupDireto(userId: string): Promise<AddBuyerToGroupResult> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("phone, display_name")
      .eq("id", userId)
      .maybeSingle();

    const phone = (profile?.phone ?? "").trim();
    if (!phone) {
      console.warn(`Grupo: usuário ${userId} sem telefone no perfil — não adicionado.`);
      return "skipped";
    }

    const groupJid = await resolveGroupJid();
    if (!groupJid) {
      console.warn(`Grupo: JID do grupo "${GROUP_NAME}" não resolvido — não adicionado.`);
      return "error";
    }

    if (await isGroupParticipant(groupJid, phone)) {
      console.log(`Grupo: ${userId} já é participante do grupo — nada a fazer.`);
      return "already";
    }

    const add = await addGroupParticipant(groupJid, phone);
    if (add.added) {
      console.log(`Grupo: ${userId} adicionado ao grupo "${GROUP_NAME}".`);
      return "added";
    }

    // Adição direta falhou: manda o link de convite no WhatsApp.
    console.warn(`Grupo: adição direta falhou para ${userId} — enviando link de convite.`);
    const link = await getGroupInviteLink(groupJid);
    if (!link) {
      console.error(`Grupo: não foi possível obter o link de convite para ${userId}.`);
      return "invite_failed";
    }
    const res = await sendWhatsAppMessage({
      to: phone,
      body: `Olá ${primeiroNome(profile?.display_name)}! 👋\n\nSeu acesso à CNH Fora da Caixinha já está liberado — e você também faz parte do nosso grupo de alunos no WhatsApp, o *${GROUP_NAME}*. Entra por aqui:\n\n${link}\n\nTe vejo lá! 🚀`,
    });
    if (!res.ok) {
      console.error(`Grupo: link de convite não enviado para ${userId}: ${res.error}`);
      return "invite_failed";
    }
    console.log(`Grupo: link de convite enviado para ${userId}.`);
    return "invite_sent";
  } catch (err) {
    console.error("Grupo: erro ao adicionar comprador ao grupo:", err);
    return "error";
  }
}

/** Grupo com fila: API caída reagenda; já enviado/adicionado não repete. */
export async function addBuyerToGroup(userId: string): Promise<AddBuyerToGroupResult> {
  const reserva = await filaReservar(userId, "grupo");
  if (reserva === "enviado") return "already";
  if (reserva === null) return "error";
  if (reserva === "sem-tabela") return addBuyerToGroupDireto(userId);
  const resultado = await addBuyerToGroupDireto(userId);
  const ok = ["added", "already", "invite_sent"].includes(resultado);
  await filaFinalizar(reserva.id, ok, reserva.tentativas, ok ? undefined : `Grupo: ${resultado} — reagendado.`);
  return resultado;
}
