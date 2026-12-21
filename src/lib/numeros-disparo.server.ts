// Números de disparo — consultar a API WhatsApp (ViperConnect) e
// adicionar número por QR. Token/URL saem das configurações salvas
// no servidor (getViperConnectSettings), nunca do navegador.
// Consultar/adicionar NÃO liga disparo nem número: novo entra
// desligado, principal final 47 protegido fora do rodízio.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { digitosNumero, mesclarSessoesApi, parseConfigGestao, type SessaoApiWhatsApp } from "@/lib/fluxos-potentes";

async function requireSuperAdmin(context: { supabase: any; userId: string }) {
  const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (isAdmin === true) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
  const { data: u } = await supabaseAdmin.auth.admin.getUserById(context.userId);
  if (u?.user?.email !== SUPER_ADMIN_EMAIL) throw new Error("Acesso negado.");
}

async function apiConfig() {
  const { getViperConnectSettings } = await import("@/lib/viperconnect");
  const cfg: any = await getViperConnectSettings();
  const base = String(cfg?.api_url ?? "").replace(/\/$/, "");
  if (!base || !cfg?.token)
    throw new Error("API WhatsApp não configurada: falta URL ou token nas configurações. Nada foi alterado.");
  return { base, token: String(cfg.token) };
}

async function chamarApi(base: string, token: string, caminho: string, init: RequestInit = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 12000);
  let res: Response;
  try {
    res = await fetch(`${base}${caminho}`, {
      ...init, signal: ctl.signal,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    });
  } catch (e: any) {
    throw new Error(`API WhatsApp não respondeu (${String(e?.message ?? e).slice(0, 160)}). Nada foi alterado.`);
  } finally { clearTimeout(t); }
  const text = await res.text().catch(() => "");
  if (!res.ok) throw new Error(`API respondeu ${res.status}: ${text.slice(0, 200)}`);
  try { return text ? JSON.parse(text) : null; }
  catch { throw new Error("Resposta inválida da API WhatsApp."); }
}

/** Consulta GET /sessions, mescla nos remetentes e salva.
 *  Final 47 = padrão conectado/principal protegido. Número novo
 *  entra DESLIGADO; desconectado sai do rodízio (escolherRemetente). */
export const consultarNumerosApi = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireSuperAdmin(context);
    const { base, token } = await apiConfig();
    const json: any = await chamarApi(base, token, "/sessions");
    const arr: any[] = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : [];
    const sessoes: SessaoApiWhatsApp[] = arr.map((s) => ({
      numero: digitosNumero(String(s.display_phone_number ?? s.phone ?? s.number ?? s.id ?? "")),
      status: String(s.status ?? s.state ?? ""),
      nome: String(s.label ?? s.name ?? ""),
    })).filter((s) => s.numero.length >= 10);
    if (!sessoes.length) throw new Error("A API respondeu, mas sem nenhuma sessão/número. Confira a API e tente de novo.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.from("app_settings").select("value")
      .eq("key", "gestao_potente_fluxos").maybeSingle();
    const cfg = parseConfigGestao(data?.value ? JSON.parse(data.value) : null);
    cfg.remetentes = mesclarSessoesApi(cfg.remetentes, sessoes);
    const { error } = await supabaseAdmin.from("app_settings")
      .upsert([{ key: "gestao_potente_fluxos", value: JSON.stringify(cfg) }], { onConflict: "key" });
    if (error) throw new Error(`Consultou a API, mas não salvou: ${error.message}`);
    return { remetentes: cfg.remetentes,
      conectados: cfg.remetentes.filter((r) => r.statusApi === "conectado").length,
      total: cfg.remetentes.length };
  });

/** Adicionar número por QR: registra a sessão (connectionType
 *  qrcode) e devolve a página da sessão da API, onde o QR aparece
 *  para escanear com o celular. Depois de escanear, ela toca em
 *  "Consultar API" e o número entra DESLIGADO na lista. */
export const registrarNumeroQr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { numero: string; nome?: string }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context);
    const numero = digitosNumero(data.numero);
    if (numero.length < 12) throw new Error("Digite o número com DDD e código do país (ex.: 55 31 9....).");
    const { base, token } = await apiConfig();
    await chamarApi(base, token, `/v15.0/${numero}/register`, {
      method: "POST",
      body: JSON.stringify({ provider: "zapo", connectionType: "qrcode",
        zapoWebClientProfile: "default", label: data.nome?.trim() || "Número de disparo" }),
    });
    return { numero, qrUrl: `${base}/session/${numero}` };
  });
