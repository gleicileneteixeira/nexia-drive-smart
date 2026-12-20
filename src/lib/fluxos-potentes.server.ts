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
  renderTexto, validarTexto, chaveDisparo, escolherRemetente, digitosNumero,
  origemFilaPessoa, referenciaFila, escolherCandidatoFila, podeEnviarFilaAgora,
  proximaOrigemFila, dentroJanelaEnvio,
  type ConfigGestao, type PessoaKanban, type ColunaId, type EventoCampanha, type RemetenteWhatsApp,
  type OrigemFila, type Fluxo, type ColunaKanban,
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

async function enviadosHojePorRemetente(agora = new Date()): Promise<Record<string, number>> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("gestao_fluxo_log")
    .select("remetente_id, created_at").eq("status", "enviado").not("remetente_id", "is", null).limit(5000);
  if (error) return {}; // migration pendente: aviso já aparece em listarPessoas
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
  const out: Record<string, number> = {};
  for (const l of data ?? []) {
    if (!l.remetente_id || !l.created_at) continue;
    if (new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(l.created_at)) !== hoje) continue;
    out[l.remetente_id] = (out[l.remetente_id] ?? 0) + 1;
  }
  return out;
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
    const naFila = pessoas.filter((p) => {
      const { coluna } = colunaAtual(p, agora);
      return (coluna === "leads" || coluna === "pendentes") && p.telefone.trim();
    });
    const origens = naFila.map((p) => origemFilaPessoa(cfg, p, agora));
    return {
      config: cfg, avisos,
      filaResumo: {
        atrasados: origens.filter((o) => o === "atrasado").length,
        hoje: origens.filter((o) => o === "hoje").length,
        foraDos15Dias: origens.filter((o) => o === null).length,
        proximaOrigem: proximaOrigemFila(cfg.ultimoTipoFila),
        ultimoTipoFila: cfg.ultimoTipoFila, ultimoEnvioFilaEm: cfg.ultimoEnvioFilaEm,
        intervaloMinutos: cfg.intervaloFilaMinutos, alternada: cfg.filaAlternada,
      },
      pessoas: pessoas.map((p) => ({ ...p, ...colunaAtual(p, agora),
        diasParado: diasParadoPendente(p, agora), minutosNaColuna: minutosNaColuna(p, agora) })),
      enviadosHojePorRemetente: await enviadosHojePorRemetente(agora),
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

async function apiWhatsAppFuncionando(remetente?: RemetenteWhatsApp): Promise<{ ok: boolean; erro?: string }> {
  try {
    const { getViperConnectSettings } = await import("@/lib/viperconnect");
    const cfgApi: any = await getViperConnectSettings();
    const sessao = remetente ? digitosNumero(remetente.numero) : cfgApi.instance_id;
    if (!cfgApi.api_url || !cfgApi.token || !sessao || digitosNumero(String(sessao)).length < 10)
      return { ok: false, erro: "API WhatsApp não configurada (URL, token ou sessão do número remetente)." };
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
  marco: string, tipo: string, texto: string,
  rodizio?: { cfg: ConfigGestao; enviadosHojePorRemetente: Record<string, number>;
    origemFila?: OrigemFila; agora?: Date }): Promise<ResultadoEnvio> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Rodízio: só número ativo, principal protegido, teto por número.
  let remetente: RemetenteWhatsApp | undefined;
  if (rodizio) {
    const escolhido = escolherRemetente(rodizio.cfg, rodizio.enviadosHojePorRemetente);
    if ("pode" in escolhido) {
      await supabaseAdmin.from("gestao_fluxo_log").insert({ pessoa_id: pessoa.id, fluxo_id: fluxoId,
        marco: `${marco}-pausado-${Date.now()}`, tipo, status: "pausado", detalhe: escolhido.motivo });
      return "pausado"; // sem número elegível: fila espera, pessoa continua nela
    }
    remetente = escolhido;
  }
  // Antes de cada envio: API caiu = pausa fila, sem reservar/queimar tentativa.
  const saude = await apiWhatsAppFuncionando(remetente);
  if (!saude.ok) {
    await supabaseAdmin.from("gestao_fluxo_log").insert({ pessoa_id: pessoa.id, fluxo_id: fluxoId,
      marco: `${marco}-pausado-${Date.now()}`, tipo, status: "pausado", detalhe: saude.erro });
    return "pausado";
  }
  // Reserva atômica PENDENTE: só vira enviado após confirmação da API.
  // detalhe guarda a origem da fila alternada (atrasado/hoje) para a
  // alternância sobreviver a reinício — só conta com status enviado.
  const { error: claim } = await supabaseAdmin.from("gestao_fluxo_log")
    .insert({ chave, pessoa_id: pessoa.id, fluxo_id: fluxoId, marco, tipo, status: "pendente",
      detalhe: rodizio?.origemFila ? `fila:${rodizio.origemFila}` : null,
      remetente_id: remetente?.id ?? null });
  if (claim) {
    // Já existe reserva: enviado = duplicado de verdade; pendente =
    // aguardando confirmação, pessoa NÃO sai da fila nem perde a vez.
    const { data: existente } = await supabaseAdmin.from("gestao_fluxo_log")
      .select("status").eq("chave", chave).maybeSingle();
    return existente?.status === "pendente" ? "pausado" : "duplicado";
  }
  try {
    const { sendWhatsAppSequence } = await import("@/lib/viperconnect");
    const res: any = await sendWhatsAppSequence({ to: pessoa.telefone, name: pessoa.nome,
      session: remetente ? digitosNumero(remetente.numero) : undefined,
      body: renderTexto(texto, { nome: pessoa.nome, link: LINK }) });
    if (!res?.ok || !res?.sent) throw new Error(res?.error ?? "API não confirmou o envio.");
    // Só sai da fila (vira enviado) depois da confirmação da API.
    await supabaseAdmin.from("gestao_fluxo_log").update({ status: "enviado" }).eq("chave", chave);
    if (rodizio && remetente) {
      rodizio.enviadosHojePorRemetente[remetente.id] =
        (rodizio.enviadosHojePorRemetente[remetente.id] ?? 0) + 1;
      rodizio.cfg.ultimoRemetenteId = remetente.id;
      // Fila alternada: a vez só avança e o relógio dos 30min só
      // começa DEPOIS da confirmação. Pausado/falhou não mexe aqui.
      if (rodizio.origemFila) {
        rodizio.cfg.ultimoTipoFila = rodizio.origemFila;
        rodizio.cfg.ultimoEnvioFilaEm = (rodizio.agora ?? new Date()).toISOString();
      }
      await gravarConfig(rodizio.cfg);
    }
    return "enviado";
  } catch (e: any) {
    // Falhou: sai a reserva, continua pendente para retry na próxima rodada.
    await supabaseAdmin.from("gestao_fluxo_log").delete().eq("chave", chave);
    await supabaseAdmin.from("gestao_fluxo_log").insert({ pessoa_id: pessoa.id, fluxo_id: fluxoId,
      marco: `${marco}-falha-${Date.now()}`, tipo, status: "falhou", remetente_id: remetente?.id ?? null,
      detalhe: `${rodizio?.origemFila ? `fila:${rodizio.origemFila} ` : ""}${String(e?.message ?? e)}`.slice(0, 300) });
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
          pessoa, plano.fluxo.id, `coluna-${data.destino}`, "recebido", texto,
          { cfg, enviadosHojePorRemetente: await enviadosHojePorRemetente() })) === "enviado";
    }
    return { ok: true, motivo: plano.motivo, disparou };
  });

/**
 * Rodada do agendador (mesmo que chama follow-up/fila, 10–15min).
 * FILA ALTERNADA (padrão): 1 atrasado dos últimos 15 dias + 1 do
 * dia, alternando, UM envio a cada 30min, janela 08h–20h Brasília.
 * Limpa o atraso sem deixar quem chegou hoje esfriar. A vez só
 * avança e o relógio só começa após a confirmação da API: pausado
 * (API caiu/sem número no rodízio) ou falhou = pessoa continua na
 * fila, na mesma vez, para a próxima rodada. Rodízio de números
 * com principal protegido e teto por número/dia em enviarComDedupe.
 * Qualquer trava fechada = não envia e diz o motivo.
 */
async function pausaAntiBan(cfg: ConfigGestao) {
  await new Promise((r) => setTimeout(r, cfg.intervaloSegundos * 1000));
}
interface CandidatoEnvio {
  pessoa: PessoaKanban; origem: OrigemFila; referenciaEm: string;
  fluxo: Fluxo; coluna: ColunaKanban; chave: string; marco: string;
  tipo: string; texto: string;
}
function montarCandidatos(cfg: ConfigGestao, pessoas: PessoaKanban[],
  logs: any[], agora: Date): { candidatos: CandidatoEnvio[]; bloqueios: string[] } {
  const candidatos: CandidatoEnvio[] = []; const bloqueios: string[] = [];
  const chaves = logs.map((l) => l.chave);
  for (const p of pessoas) {
    if (!p.telefone.trim()) continue;
    const { coluna: colId } = colunaAtual(p, agora);
    if (colId !== "leads" && colId !== "pendentes") continue;
    const origem = origemFilaPessoa(cfg, p, agora);
    if (cfg.filaAlternada && !origem) continue; // fora dos 15 dias: não entra
    const referenciaEm = referenciaFila(p);
    if (colId === "pendentes") {
      // Cadência dia0/1/3/7 (para ao comprar/responder/sair).
      const marcos = logs.filter((l) => l.pessoa_id === p.id).map((l) => l.marco);
      const devido = marcoRecuperacaoDevido(p, marcos, agora);
      if (!("marco" in devido)) continue;
      const fluxo = cfg.fluxos.find((f) => f.id === "recuperacao-pendente");
      const col = cfg.colunas.find((c) => c.id === "pendentes");
      const bloco = fluxo?.blocos.filter((b) => b.tipo === "mensagem")
        [["dia0", "dia1", "dia3", "dia7"].indexOf(devido.marco)];
      if (!fluxo || !col || !bloco?.texto) continue;
      const v = podeDisparar(cfg, fluxo, bloco.texto, col, agora);
      if (!v.pode) { bloqueios.push(v.motivo); continue; }
      candidatos.push({ pessoa: p, origem: origem ?? "hoje", referenciaEm, fluxo,
        coluna: col, chave: chaveDisparo(p.id, fluxo.id, devido.marco),
        marco: devido.marco, tipo: "recuperacao", texto: bloco.texto });
      continue;
    }
    // Lead parado X tempo na coluna: primeira mensagem do fluxo.
    const parado = disparoParadoDevido(cfg, p, chaves, agora);
    if ("fluxo" in parado) {
      const diario = podeEnviarDiario(parado.fluxo.destino, null, agora);
      if (!diario.pode) { bloqueios.push(diario.motivo); continue; }
      candidatos.push({ pessoa: p, origem: origem ?? "hoje", referenciaEm,
        fluxo: parado.fluxo, coluna: parado.coluna, chave: parado.chave,
        marco: `parado-${parado.coluna.id}`, tipo: "followup",
        texto: primeiroTexto(parado.fluxo) });
    } else if (parado.motivo && !/Parado há|Já disparou|Fora da fila|Fora do backfill/.test(parado.motivo)) {
      bloqueios.push(parado.motivo);
    }
  }
  candidatos.sort((a, b) => a.referenciaEm.localeCompare(b.referenciaEm));
  return { candidatos, bloqueios };
}

export async function rodarGestaoPotente(agora = new Date()) {
  const cfg = await lerConfig();
  const filaVazia = { atrasados: 0, hoje: 0,
    proximaOrigem: proximaOrigemFila(cfg.ultimoTipoFila) as OrigemFila,
    intervaloMinutos: cfg.intervaloFilaMinutos };
  if (!cfg.disparoGeral)
    return { enviados: 0, motivo: "Interruptor geral DESLIGADO.", fila: filaVazia };
  if (!dentroJanelaEnvio(cfg, agora))
    return { enviados: 0, fila: filaVazia,
      motivo: `Fora da janela ${cfg.horaInicio}h–${cfg.horaFim}h (Brasília). Fila espera.` };
  const { pessoas } = await listarPessoas();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: logs } = await supabaseAdmin.from("gestao_fluxo_log")
    .select("chave, pessoa_id, marco, tipo, detalhe, created_at")
    .eq("status", "enviado").not("chave", "is", null)
    .order("created_at", { ascending: false }).limit(5000);
  const enviados = logs ?? [];
  const hojeSP = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
  let enviadosHoje = enviados.filter((l: any) => l.created_at &&
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(l.created_at)) === hojeSP).length;
  const rodizio = { cfg, enviadosHojePorRemetente: await enviadosHojePorRemetente(agora) };
  const { candidatos, bloqueios } = montarCandidatos(cfg, pessoas, enviados, agora);
  const atrasados = candidatos.filter((c) => c.origem === "atrasado").length;
  const doDia = candidatos.length - atrasados;

  // Último CONFIRMADO manda na alternância e no relógio dos 30min.
  // Log (detalhe "fila:atrasado|hoje") vence a config: sobrevive a
  // reinício e a envio manual recente também conta no anti-ban.
  const ultimoLogFila = enviados.find((l: any) =>
    typeof l.detalhe === "string" && l.detalhe.startsWith("fila:"));
  const ultimoTipo: OrigemFila | null = ultimoLogFila
    ? (ultimoLogFila.detalhe === "fila:hoje" ? "hoje" : "atrasado")
    : cfg.ultimoTipoFila;
  const ultimoEnvioLog = enviados.find((l: any) =>
    ["followup", "recuperacao", "recebido"].includes(l.tipo))?.created_at ?? null;
  const ultimoEnvioEm = [cfg.ultimoEnvioFilaEm, ultimoEnvioLog]
    .filter(Boolean).sort().at(-1) ?? null;
  const fila = { atrasados, hoje: doDia,
    proximaOrigem: proximaOrigemFila(ultimoTipo),
    intervaloMinutos: cfg.intervaloFilaMinutos };

  const fecharBackfillSeLimpo = async (atrasadosRestantes: number) => {
    if (!cfg.primeiraRodadaFeita && atrasadosRestantes === 0) {
      cfg.primeiraRodadaFeita = true; cfg.ativadoEm = agora.toISOString();
      await gravarConfig(cfg);
    }
  };

  if (cfg.filaAlternada) {
    const ritmo = ritmoAntiBan(cfg, 0, enviadosHoje); // teto diário total
    if (!ritmo.pode) return { enviados: 0, motivo: ritmo.motivo, fila, bloqueios: [...new Set(bloqueios)] };
    const podeAgora = podeEnviarFilaAgora(cfg, ultimoEnvioEm, agora);
    if (!podeAgora.pode)
      return { enviados: 0, motivo: podeAgora.motivo, fila,
        proximoEnvioEm: podeAgora.proximoEnvioEm, bloqueios: [...new Set(bloqueios)] };
    const escolhido = escolherCandidatoFila(candidatos, ultimoTipo);
    if (!escolhido) {
      await fecharBackfillSeLimpo(0);
      return { enviados: 0, fila,
        motivo: "Fila vazia: nenhum atrasado (15 dias) nem pessoa de hoje devendo mensagem.",
        bloqueios: [...new Set(bloqueios)] };
    }
    const r = await enviarComDedupe(escolhido.chave, escolhido.pessoa, escolhido.fluxo.id,
      escolhido.marco, escolhido.tipo, escolhido.texto,
      { ...rodizio, origemFila: escolhido.origem, agora });
    if (r !== "enviado") {
      // Pausado/falhou/duplicado: ninguém sai da fila, a vez não muda.
      const motivo = r === "pausado"
        ? "Fila pausada (API caiu, sem número ativo no rodízio/teto, ou aguardando confirmação): ninguém queimou tentativa."
        : r === "falhou" ? "Envio falhou: pessoa continua na fila para a próxima rodada."
        : "Já enviado antes (sem duplicar): sai da fila na próxima leitura.";
      return { enviados: 0, motivo, fila, bloqueios: [...new Set([...bloqueios, motivo])] };
    }
    const restantes = { atrasados: atrasados - (escolhido.origem === "atrasado" ? 1 : 0),
      hoje: doDia - (escolhido.origem === "hoje" ? 1 : 0) };
    await fecharBackfillSeLimpo(restantes.atrasados);
    return { enviados: 1, bloqueios: [...new Set(bloqueios)],
      fila: { ...restantes, origemEnviada: escolhido.origem,
        proximaOrigem: proximaOrigemFila(escolhido.origem),
        intervaloMinutos: cfg.intervaloFilaMinutos },
      proximoEnvioEm: new Date(agora.getTime() + cfg.intervaloFilaMinutos * 60_000).toISOString() };
  }

  // Sem alternância (desligada por ela): lote pequeno antigo.
  let enviadosRodada = 0;
  for (const c of candidatos) {
    const ritmo = ritmoAntiBan(cfg, enviadosRodada, enviadosHoje);
    if (!ritmo.pode) { bloqueios.push(ritmo.motivo); break; }
    const r = await enviarComDedupe(c.chave, c.pessoa, c.fluxo.id, c.marco, c.tipo, c.texto, rodizio);
    if (r === "pausado") { bloqueios.push("Fila pausada (API caiu ou sem número ativo no teto): ninguém queimou tentativa."); break; }
    if (r === "enviado") { enviadosRodada++; enviadosHoje++; await pausaAntiBan(cfg); }
  }
  await fecharBackfillSeLimpo(atrasados);
  return { enviados: enviadosRodada, fila, bloqueios: [...new Set(bloqueios)] };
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
