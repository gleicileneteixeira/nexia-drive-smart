// Gestão potente — servidor. Reaproveita os padrões existentes:
// requireSuperAdmin (followup-oferta/whatsapp-fila), app_settings,
// sendWhatsAppSequence (viperconnect, delay padrão 3s) e a reserva
// atômica por unique (followup_oferta_log) para nunca duplicar.
// DISPARO NASCE DESLIGADO em três níveis: geral, fluxo e coluna.
// Sem aprovação inicial dela (quem + texto) nada sai.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  parseConfigGestao, colunaAtual, diasParadoPendente, minutosNaColuna,
  disparoParadoDevido, marcoRecuperacaoDevido, planoMovimentoManual,
  podeDisparar, podeEnviarDiario, metricasCampanha, primeiroTexto, ritmoAntiBan,
  renderTexto, validarTexto, chaveDisparo,
  type ConfigGestao, type PessoaKanban, type ColunaId, type EventoCampanha,
} from "@/lib/fluxos-potentes";

const CHAVE_CONFIG = "gestao_potente_fluxos";
const LINK = "https://nexia-drive-simulado.vercel.app";

async function requireSuperAdmin(context: { supabase: any; userId: string }) {
  const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (isAdmin === true) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
  const { data: u } = await supabaseAdmin.auth.admin.getUserById(context.userId);
  if (u?.user?.email !== SUPER_ADMIN_EMAIL) throw new Error("Acesso negado.");
}
async function lerConfig(): Promise<ConfigGestao> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("app_settings").select("value").eq("key", CHAVE_CONFIG).maybeSingle();
  return parseConfigGestao(data?.value ? JSON.parse(data.value) : null);
}
async function gravarConfig(cfg: ConfigGestao) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("app_settings")
    .upsert([{ key: CHAVE_CONFIG, value: JSON.stringify(cfg) }], { onConflict: "key" });
  if (error) throw new Error(error.message);
}

/** Pessoas classificadas: profiles + pix (ATIVA=pendente, CONCLUIDA=comprou)
 *  + movimento manual + quem já respondeu (log). Tabela nova ausente =
 *  segue sem manual/resposta, com aviso — nunca inventa dado. */
async function listarPessoas(): Promise<{ pessoas: PessoaKanban[]; avisos: string[] }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const avisos: string[] = [];
  const { data: profiles, error } = await supabaseAdmin.from("profiles")
    .select("id, display_name, phone, email, access_reason, status, expires_at, created_at")
    .order("created_at", { ascending: false }).limit(1000);
  if (error) throw new Error(error.message);
  const { data: pix } = await supabaseAdmin.from("pix_transactions")
    .select("user_id, status, created_at").order("created_at", { ascending: false }).limit(2000);
  const comprou = new Set<string>(); const pendenteDesde = new Map<string, string>();
  for (const t of pix ?? []) {
    if (t.status === "CONCLUIDA") comprou.add(t.user_id);
    if (t.status === "ATIVA" && !pendenteDesde.has(t.user_id)) pendenteDesde.set(t.user_id, t.created_at);
  }
  const manual = new Map<string, { coluna: ColunaId; entrou_em: string }>();
  const { data: manuais, error: errManual } = await supabaseAdmin.from("gestao_kanban_manual").select("pessoa_id, coluna, entrou_em");
  if (errManual) avisos.push("Tabela gestao_kanban_manual ainda não criada (colar a migration). Movimento manual indisponível.");
  for (const m of manuais ?? []) manual.set(m.pessoa_id, m);
  const respondeu = new Map<string, string>();
  const { data: resp, error: errLog } = await supabaseAdmin.from("gestao_fluxo_log")
    .select("pessoa_id, created_at").eq("tipo", "respondido").order("created_at", { ascending: false });
  if (errLog) avisos.push("Tabela gestao_fluxo_log ainda não criada (colar a migration). Sem log/dedupe/campanha até lá.");
  for (const r of resp ?? []) if (r.pessoa_id && !respondeu.has(r.pessoa_id)) respondeu.set(r.pessoa_id, r.created_at);

  const pessoas = (profiles ?? []).map((p: any): PessoaKanban => ({
    id: p.id, nome: p.display_name ?? "—", telefone: p.phone ?? "", email: p.email ?? "",
    accessReason: p.access_reason ?? null, expiresAt: p.expires_at ?? null,
    createdAt: p.created_at,
    pixPendenteDesde: comprou.has(p.id) ? null : (pendenteDesde.get(p.id) ?? null),
    comprou: comprou.has(p.id), respondeuEm: respondeu.get(p.id) ?? null,
    colunaManual: manual.get(p.id)?.coluna ?? null,
    entrouNaColunaEm: manual.get(p.id)?.entrou_em ?? null,
  }));
  return { pessoas, avisos };
}

export const carregarGestao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireSuperAdmin(context);
    const cfg = await lerConfig();
    const { pessoas, avisos } = await listarPessoas();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: eventos } = await supabaseAdmin.from("gestao_fluxo_log")
      .select("tipo, status, detalhe, fluxo_id, marco, created_at")
      .order("created_at", { ascending: false }).limit(1000);
    const agora = new Date();
    return {
      config: cfg, avisos,
      pessoas: pessoas.map((p) => ({ ...p, ...colunaAtual(p, agora),
        diasParado: diasParadoPendente(p, agora), minutosNaColuna: minutosNaColuna(p, agora) })),
      campanha: metricasCampanha((eventos ?? []) as { tipo: EventoCampanha }[]),
      ultimosEventos: eventos ?? [],
    };
  });

export const salvarConfigGestao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { config: ConfigGestao }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context);
    const cfg = parseConfigGestao(data.config); // normaliza delays/travas
    await gravarConfig(cfg);
    return { ok: true, disparoGeral: cfg.disparoGeral };
  });

/** Aprovação inicial dela: quem recebe + textos exatos do fluxo. */
export const aprovarFluxo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { fluxoId: string; quem: string; aprovadoPor: string }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context);
    if (!data.quem.trim()) throw new Error("Diga quem recebe antes de aprovar.");
    const cfg = await lerConfig();
    const fluxo = cfg.fluxos.find((f) => f.id === data.fluxoId);
    if (!fluxo) throw new Error("Fluxo não encontrado.");
    const textos = fluxo.blocos.filter((b) => b.tipo === "mensagem" && b.texto).map((b) => b.texto!);
    for (const t of textos) { const v = validarTexto(t); if (!v.pode) throw new Error(v.motivo); }
    fluxo.aprovacao = { aprovadoPor: data.aprovadoPor, aprovadoEm: new Date().toISOString(),
      textoAprovado: textos[0] ?? "", textosAprovados: textos, quemAprovado: data.quem };
    await gravarConfig(cfg);
    return { ok: true };
  });

/** Testar comigo: SÓ para o número de teste dela, texto conferido na
 *  tela. Não passa pelo geral de propósito (é teste, 1 número, dela)
 *  e fica registrado como 'teste' — nunca vai para aluna. */
export const testarComigo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { texto: string; conferi: boolean }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context);
    const cfg = await lerConfig();
    if (!cfg.numeroTeste.trim()) throw new Error("Cadastre seu número de teste primeiro.");
    if (!data.conferi) throw new Error("Confirme que conferiu o texto.");
    const v = validarTexto(data.texto); if (!v.pode) throw new Error(v.motivo);
    const { sendWhatsAppSequence } = await import("@/lib/viperconnect");
    await sendWhatsAppSequence({ to: cfg.numeroTeste, name: "", body: data.texto });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("gestao_fluxo_log").insert({ tipo: "teste", status: "enviado", detalhe: data.texto.slice(0, 300) });
    return { ok: true, para: cfg.numeroTeste };
  });

async function apiWhatsAppFuncionando(): Promise<{ ok: boolean; erro?: string }> {
  try {
    const { getViperConnectSettings } = await import("@/lib/viperconnect");
    const cfgApi: any = await getViperConnectSettings();
    if (!cfgApi.api_url || !cfgApi.token || !cfgApi.instance_id)
      return { ok: false, erro: "API WhatsApp não configurada (URL, token ou sessão)." };
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
    try { await fetch(cfgApi.api_url, { method: "GET", signal: ctl.signal }); }
    finally { clearTimeout(t); }
    return { ok: true }; // respondeu HTTP = API de pé
  } catch (e: any) {
    return { ok: false, erro: `API WhatsApp caiu/sem resposta: ${String(e?.message ?? e).slice(0, 200)}` };
  }
}
type ResultadoEnvio = "enviado" | "pausado" | "falhou" | "duplicado";
async function enviarComDedupe(chave: string, pessoa: PessoaKanban, fluxoId: string,
  marco: string, tipo: string, texto: string): Promise<ResultadoEnvio> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Antes de cada envio: API caiu = pausa fila, sem reservar/queimar tentativa.
  const saude = await apiWhatsAppFuncionando();
  if (!saude.ok) {
    await supabaseAdmin.from("gestao_fluxo_log").insert({ pessoa_id: pessoa.id, fluxo_id: fluxoId,
      marco: `${marco}-pausado-${Date.now()}`, tipo, status: "pausado", detalhe: saude.erro });
    return "pausado";
  }
  // Reserva atômica PENDENTE: só vira enviado após confirmação da API.
  const { error: claim } = await supabaseAdmin.from("gestao_fluxo_log")
    .insert({ chave, pessoa_id: pessoa.id, fluxo_id: fluxoId, marco, tipo, status: "pendente" });
  if (claim) return "duplicado";
  try {
    const { sendWhatsAppSequence } = await import("@/lib/viperconnect");
    const res: any = await sendWhatsAppSequence({ to: pessoa.telefone, name: pessoa.nome,
      body: renderTexto(texto, { nome: pessoa.nome, link: LINK }) });
    if (!res?.ok || !res?.sent) throw new Error(res?.error ?? "API não confirmou o envio.");
    await supabaseAdmin.from("gestao_fluxo_log").update({ status: "enviado" }).eq("chave", chave);
    return "enviado";
  } catch (e: any) {
    // Falhou: sai a reserva, continua pendente para retry na próxima rodada.
    await supabaseAdmin.from("gestao_fluxo_log").delete().eq("chave", chave);
    await supabaseAdmin.from("gestao_fluxo_log").insert({ pessoa_id: pessoa.id, fluxo_id: fluxoId,
      marco: `${marco}-falha-${Date.now()}`, tipo, status: "falhou", detalhe: String(e?.message ?? e).slice(0, 300) });
    return "falhou";
  }
}

/** Mover manual: ela confirma na tela → grava override e aciona o
 *  fluxo da coluna destino SOMENTE se todas as travas passarem. */
export const moverManual = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { pessoaId: string; destino: ColunaId; confirmado: boolean }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context);
    const cfg = await lerConfig();
    const { pessoas } = await listarPessoas();
    const pessoa = pessoas.find((p) => p.id === data.pessoaId);
    if (!pessoa) throw new Error("Pessoa não encontrada.");
    const plano = planoMovimentoManual(cfg, pessoa, data.destino, data.confirmado);
    if (!plano.pode) throw new Error(plano.motivo);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("gestao_kanban_manual")
      .upsert([{ pessoa_id: pessoa.id, coluna: data.destino, entrou_em: new Date().toISOString() }], { onConflict: "pessoa_id" });
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("gestao_fluxo_log").insert({ pessoa_id: pessoa.id, tipo: "movimento",
      status: "registrado", detalhe: `manual → ${data.destino}` });
    let disparou = false;
    if (plano.fluxo && plano.coluna && pessoa.telefone.trim()) {
      const texto = primeiroTexto(plano.fluxo);
      if (podeDisparar(cfg, plano.fluxo, texto, plano.coluna).pode)
        disparou = (await enviarComDedupe(chaveDisparo(pessoa.id, plano.fluxo.id, `coluna-${data.destino}`),
          pessoa, plano.fluxo.id, `coluna-${data.destino}`, "recebido", texto)) === "enviado";
    }
    return { ok: true, motivo: plano.motivo, disparou };
  });

/**
 * Rodada do agendador (mesmo que chama follow-up/fila, 10–15min):
 * tempo parado em Lead/Pendente + cadência de recuperação
 * dia0/1/3/7. Backfill 15 dias na 1ª rodada, depois contínuo.
 * Qualquer trava fechada = não envia e diz o motivo.
 */
async function pausaAntiBan(cfg: ConfigGestao) {
  await new Promise((r) => setTimeout(r, cfg.intervaloSegundos * 1000));
}
export async function rodarGestaoPotente(agora = new Date()) {
  const cfg = await lerConfig();
  if (!cfg.disparoGeral) return { enviados: 0, motivo: "Interruptor geral DESLIGADO." };
  const { pessoas } = await listarPessoas();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: logs } = await supabaseAdmin.from("gestao_fluxo_log")
    .select("chave, pessoa_id, marco, created_at").eq("status", "enviado").not("chave", "is", null).limit(5000);
  const hojeSP = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
  let enviadosHoje = (logs ?? []).filter((l: any) => l.created_at &&
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(l.created_at)) === hojeSP).length;
  const chaves = (logs ?? []).map((l: any) => l.chave);
  let enviados = 0; const bloqueios: string[] = [];

  for (const p of pessoas) {
    const ritmo = ritmoAntiBan(cfg, enviados, enviadosHoje);
    if (!ritmo.pode) { bloqueios.push(ritmo.motivo); break; }
    if (!p.telefone.trim()) continue;
    const { coluna } = colunaAtual(p, agora);
    // Pendente: cadência dia0/1/3/7 (para ao comprar/responder).
    if (coluna === "pendentes") {
      const marcos = (logs ?? []).filter((l: any) => l.pessoa_id === p.id).map((l: any) => l.marco);
      const devido = marcoRecuperacaoDevido(p, marcos, agora);
      if ("marco" in devido) {
        const fluxo = cfg.fluxos.find((f) => f.id === "recuperacao-pendente");
        const col = cfg.colunas.find((c) => c.id === "pendentes");
        const bloco = fluxo?.blocos.filter((b) => b.tipo === "mensagem")
          [["dia0", "dia1", "dia3", "dia7"].indexOf(devido.marco)];
        if (fluxo && col && bloco?.texto) {
          const v = podeDisparar(cfg, fluxo, bloco.texto, col, agora);
          if (!v.pode) { bloqueios.push(v.motivo); continue; }
          const r = await enviarComDedupe(chaveDisparo(p.id, fluxo.id, devido.marco), p, fluxo.id, devido.marco, "recuperacao", bloco.texto);
          if (r === "pausado") { bloqueios.push("API WhatsApp caiu: fila pausada, ninguém queimou tentativa."); break; }
          if (r === "enviado") { enviados++; enviadosHoje++; await pausaAntiBan(cfg); }
          continue;
        }
      }
    }
    // Lead/Pendente parado X tempo: primeira mensagem da coluna.
    const parado = disparoParadoDevido(cfg, p, chaves, agora);
    if ("fluxo" in parado) {
      const diario = podeEnviarDiario(parado.fluxo.destino, null, agora);
      if (!diario.pode) { bloqueios.push(diario.motivo); continue; }
      const r = await enviarComDedupe(parado.chave, p, parado.fluxo.id,
        `parado-${parado.coluna.id}`, coluna === "pendentes" ? "recuperacao" : "followup",
        primeiroTexto(parado.fluxo));
      if (r === "pausado") { bloqueios.push("API WhatsApp caiu: fila pausada, ninguém queimou tentativa."); break; }
      if (r === "enviado") { enviados++; enviadosHoje++; await pausaAntiBan(cfg); }
    }
  }
  if (!cfg.primeiraRodadaFeita) { // fecha o backfill: daqui em diante, contínuo
    cfg.primeiraRodadaFeita = true; cfg.ativadoEm = agora.toISOString();
    await gravarConfig(cfg);
  }
  return { enviados, bloqueios: [...new Set(bloqueios)] };
}

/** Eventos do funil vindos do site/WhatsApp (clique, qualificação,
 *  oferta, resposta, parou). Sem evento registrado, a campanha
 *  mostra estado vazio — dado nunca é inventado. */
export const registrarEventoCampanha = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { tipo: EventoCampanha; pessoaId?: string; detalhe?: string }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("gestao_fluxo_log").insert({
      tipo: data.tipo, pessoa_id: data.pessoaId ?? null, status: "registrado",
      detalhe: (data.detalhe ?? "").slice(0, 300) });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
