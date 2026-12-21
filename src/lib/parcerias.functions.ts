import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Parcerias — endpoints do Super Admin (só ela).
// Pix automático DESLIGADO: repasse confirmado fica "a_pagar".
// Ligar exige aprovação dela na tela + PARCERIAS_PIX_AUTOMATICO=1
// no servidor. Sem as duas, nenhum Pix sai.

const TIPOS_PIX = ["cpf", "cnpj", "email", "telefone", "aleatoria"] as const;
const CHAVE_CONFIG = "parcerias_config";

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

async function requireSuperAdmin(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
  const { data: u } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (u?.user?.email !== SUPER_ADMIN_EMAIL) throw new Error("Acesso negado.");
}

async function lerConfig(supabase: any): Promise<{ pixAutomaticoAprovado: boolean }> {
  const { data } = await supabase.from("app_settings").select("value").eq("key", CHAVE_CONFIG).maybeSingle();
  try {
    const cfg = data?.value ? JSON.parse(data.value) : null;
    return { pixAutomaticoAprovado: cfg?.pixAutomaticoAprovado === true };
  } catch { return { pixAutomaticoAprovado: false }; }
}

export const adminListarParcerias = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireSuperAdmin(context.userId);
    const supabase = await db();
    const { data: parcerias, error } = await supabase.from("parcerias")
      .select("*").order("created_at", { ascending: true }).limit(200);
    if (error) throw new Error(`Parcerias não carregaram (SQL colado no Supabase?): ${error.message}`);
    const { data: vendas, error: vErr } = await supabase.from("parceria_vendas")
      .select("*").order("created_at", { ascending: false }).limit(500);
    if (vErr) throw new Error(vErr.message);
    const cfg = await lerConfig(supabase);
    return {
      pixAutomaticoAprovado: cfg.pixAutomaticoAprovado,
      pixAutomaticoVariavelLigada: process.env.PARCERIAS_PIX_AUTOMATICO === "1",
      parcerias: (parcerias ?? []).map((p: any) => ({
        id: p.id, nome: p.nome, celular: p.celular ?? "", chavePix: p.chave_pix ?? "",
        chavePixTipo: (p.chave_pix_tipo ?? "telefone") as typeof TIPOS_PIX[number],
        tipoValor: p.tipo_valor as "percentual" | "fixo",
        percentual: p.percentual ?? null, valorFixoCentavos: p.valor_fixo_centavos ?? null,
        escopo: p.escopo as "todas" | "link", codigoLink: p.codigo_link ?? "",
        ativa: !!p.ativa, criadaEm: p.created_at ?? null,
      })),
      vendas: (vendas ?? []).map((v: any) => ({
        id: v.id, parceriaId: v.parceria_id, data: v.created_at,
        valorPagoCentavos: v.valor_pago_centavos,
        brutoCentavos: v.repasse_bruto_centavos ?? v.repasse_centavos,
        taxaCentavos: v.taxa_centavos ?? 0,
        liquidoCentavos: v.repasse_centavos,
        status: v.status as string, origem: v.origem ?? null, pagoEm: v.pago_em ?? null,
        erroEnvio: v.erro_envio ?? null, envioId: v.envio_id ?? null,
        efiStatus: v.efi_status ?? null, efiConsultadoEm: v.efi_consultado_em ?? null,
        mensagemStatus: v.mensagem_status ?? null, mensagemErro: v.mensagem_erro ?? null,
        mensagemEnviadaEm: v.mensagem_enviada_em ?? null,
      })),
    };
  });

const parceriaSchema = z.object({
  id: z.string().uuid().optional(),
  nome: z.string().trim().min(2).max(120),
  celular: z.string().trim().max(30).optional().default(""),
  chavePix: z.string().trim().max(160).optional().default(""),
  chavePixTipo: z.enum(TIPOS_PIX).optional().default("telefone"),
  tipoValor: z.enum(["percentual", "fixo"]),
  percentual: z.number().min(0.01).max(100).nullable().optional(),
  valorFixoCentavos: z.number().int().min(1).max(1000000).nullable().optional(),
  escopo: z.enum(["todas", "link"]),
  codigoLink: z.string().trim().max(80).optional().default(""),
});

export const adminSalvarParceria = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => parceriaSchema.parse(data))
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.userId);
    if (data.tipoValor === "percentual" && !(data.percentual && data.percentual > 0))
      throw new Error("Informe a porcentagem da parceria.");
    if (data.tipoValor === "fixo" && !(data.valorFixoCentavos && data.valorFixoCentavos > 0))
      throw new Error("Informe o valor fixo por venda.");
    if (data.escopo === "link" && !data.codigoLink.trim())
      throw new Error("Informe o código do link do parceiro (?ref=codigo).");
    const supabase = await db();
    const linha: any = {
      nome: data.nome, celular: data.celular.trim() || null,
      chave_pix: data.chavePix.trim() || null,
      chave_pix_tipo: data.chavePixTipo, tipo_valor: data.tipoValor,
      percentual: data.tipoValor === "percentual" ? data.percentual : null,
      valor_fixo_centavos: data.tipoValor === "fixo" ? data.valorFixoCentavos : null,
      escopo: data.escopo,
      codigo_link: data.escopo === "link" ? data.codigoLink.trim().toLowerCase() : null,
    };
    const executar = (dados: any) => data.id
      ? supabase.from("parcerias").update(dados).eq("id", data.id).select("id")
      : supabase.from("parcerias").insert({ ...dados, ativa: true }).select("id");
    let { data: salvo, error } = await executar(linha);
    let aviso: string | null = null;
    // Antes do SQL novo a coluna celular pode não existir: salva o resto e
    // avisa na tela, em vez de perder o cadastro inteiro sem explicação.
    if (error && /celular|schema cache|column/i.test(error.message)) {
      const { celular: _celular, ...semCelular } = linha;
      ({ data: salvo, error } = await executar(semCelular));
      if (!error) aviso = "Parceria salva, mas o celular ainda não gravou: falta rodar o SQL novo das parcerias no Supabase.";
    }
    if (error) throw new Error(/permission denied|grant|row-level|rls/i.test(error.message)
      ? `Não salvou: o banco negou permissão na tabela parcerias (${error.message}). Rode o SQL COLAR-NO-SUPABASE-PARCERIAS-RELATORIO-EFI-MENSAGEM-2026-12-21.sql no Supabase e tente de novo — o formulário ficou preenchido.`
      : `Não foi possível salvar a parceria: ${error.message}`);
    if (!salvo?.length) throw new Error("Não foi possível salvar a parceria: o banco não confirmou a gravação (confira permissão/GRANT da tabela parcerias).");
    return { ok: true, aviso };
  });

export const adminAlternarParceria = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ id: z.string().uuid(), ativa: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.userId);
    const supabase = await db();
    const { error } = await supabase.from("parcerias").update({ ativa: data.ativa }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminMarcarRepassePago = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ vendaId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.userId);
    const supabase = await db();
    const { data: atualizada, error } = await supabase.from("parceria_vendas")
      .update({ status: "paga", pago_em: new Date().toISOString() })
      .eq("id", data.vendaId).eq("status", "a_pagar").select("id");
    if (error) throw new Error(error.message);
    if (!atualizada?.length) throw new Error("Repasse não está aguardando pagamento.");
    return { ok: true };
  });

/** Aprovação dela na tela para o Pix automático (trava 1 de 2). */
export const adminAprovarPixAutomaticoParcerias = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ aprovado: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.userId);
    const supabase = await db();
    const { error } = await supabase.from("app_settings").upsert(
      [{ key: CHAVE_CONFIG, value: JSON.stringify({ pixAutomaticoAprovado: data.aprovado }) }],
      { onConflict: "key" });
    if (error) throw new Error(/permission denied|grant|row-level|rls/i.test(error.message)
      ? `Pix automático não alterou: o banco negou permissão em app_settings (${error.message}). Rode o SQL das parcerias no Supabase e tente de novo.`
      : error.message);
    return { ok: true, pixAutomaticoAprovado: data.aprovado };
  });


const fmtBRLServer = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

async function atualizarVenda(supabase: any, vendaId: string, dados: any, somenteAPagar = false) {
  const executar = (d: any) => {
    let q = supabase.from("parceria_vendas").update(d).eq("id", vendaId);
    if (somenteAPagar) q = q.eq("status", "a_pagar");
    return q.select("id");
  };
  let { data, error } = await executar(dados);
  if (error && /efi_status|efi_consultado_em|mensagem_|schema cache|column/i.test(error.message)) {
    const core = { ...dados };
    delete core.efi_status; delete core.efi_consultado_em;
    delete core.mensagem_status; delete core.mensagem_erro; delete core.mensagem_enviada_em;
    ({ data, error } = await executar(core));
  }
  if (error) throw new Error(error.message);
  return data;
}

function celularParceiro(parceria: any): string {
  const bruto = String(parceria?.celular || (parceria?.chave_pix_tipo === "telefone" ? parceria?.chave_pix : "") || "");
  let digitos = bruto.replace(/\D/g, "");
  if (digitos.length === 10 || digitos.length === 11) digitos = `55${digitos}`;
  return digitos.length >= 12 && digitos.length <= 13 ? digitos : "";
}

/** Só chama depois de a Efí confirmar REALIZADO. Falha de mensagem não desfaz pagamento. */
async function enviarMensagemRepasse(supabase: any, venda: any, parceria: any) {
  const celular = celularParceiro(parceria);
  if (!celular) {
    await atualizarVenda(supabase, venda.id, {
      mensagem_status: "sem-celular",
      mensagem_erro: "Parceiro sem celular cadastrado para avisar do repasse.",
    }).catch(() => {});
    return { mensagem: "sem-celular", mensagemErro: "Parceiro sem celular cadastrado para avisar do repasse." };
  }
  const primeiroNome = String(parceria.nome || "").trim().split(/\s+/)[0] || "parceiro";
  const body = `Oi, ${primeiroNome}! 💖 Seu repasse da parceria CNH Fora da Caixinha caiu no Pix: *${fmtBRLServer(venda.repasse_centavos)}* ` +
    `(repasse de ${fmtBRLServer(venda.repasse_bruto_centavos ?? venda.repasse_centavos)} menos taxa de envio de ${fmtBRLServer(venda.taxa_centavos ?? 0)}), ` +
    `referente à venda de ${fmtBRLServer(venda.valor_pago_centavos)}. Obrigada pela parceria! 🚗💨`;
  try {
    const { sendWhatsAppMessage } = await import("@/lib/viperconnect");
    const res = await sendWhatsAppMessage({ to: celular, body });
    if (!res.ok) throw new Error(res.error ?? "envio recusado");
    await atualizarVenda(supabase, venda.id, {
      mensagem_status: "enviada", mensagem_erro: null,
      mensagem_enviada_em: new Date().toISOString(),
    }).catch(() => {});
    return { mensagem: "enviada", mensagemErro: null };
  } catch (e) {
    const mensagemErro = e instanceof Error ? e.message : String(e);
    await atualizarVenda(supabase, venda.id, {
      mensagem_status: "falhou", mensagem_erro: mensagemErro,
    }).catch(() => {});
    return { mensagem: "falhou", mensagemErro };
  }
}

async function confirmarRealizadoEfi(supabase: any, venda: any, parceria: any, idEnvio: string) {
  const atualizada = await atualizarVenda(supabase, venda.id, {
    status: "paga", pago_em: new Date().toISOString(), envio_id: idEnvio,
    erro_envio: null, efi_status: "REALIZADO", efi_consultado_em: new Date().toISOString(),
  }, true);
  if (!atualizada?.length) throw new Error("Repasse não está aguardando pagamento; nada foi marcado de novo.");
  const msg = await enviarMensagemRepasse(supabase, venda, parceria);
  return { ok: true, status: "paga", efiStatus: "REALIZADO", ...msg };
}

/** Envia UM repasse a_pagar via Efí. Só com aprovação + variável ligadas. */
export const adminEnviarRepasseParceria = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ vendaId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.userId);
    const supabase = await db();
    const cfg = await lerConfig(supabase);
    if (!cfg.pixAutomaticoAprovado)
      throw new Error("Pix automático não aprovado na tela. Nada foi enviado.");
    if (process.env.PARCERIAS_PIX_AUTOMATICO !== "1")
      throw new Error("Variável PARCERIAS_PIX_AUTOMATICO não está ligada no servidor. Nada foi enviado.");
    const { data: venda } = await supabase.from("parceria_vendas")
      .select("*").eq("id", data.vendaId).maybeSingle();
    if (!venda || venda.status !== "a_pagar") throw new Error("Repasse não está aguardando pagamento.");
    const { data: parceria } = await supabase.from("parcerias")
      .select("*").eq("id", venda.parceria_id).maybeSingle();
    if (!parceria?.chave_pix) throw new Error("Parceiro sem chave Pix cadastrada. Nada foi enviado.");
    const { enviarPixEfi } = await import("@/lib/parcerias-pix.server");
    const idEnvio = String(venda.id).replace(/-/g, "");
    const r = await enviarPixEfi({
      idEnvio, chaveDestino: parceria.chave_pix,
      valorCentavos: venda.repasse_centavos,
      descricao: `Repasse parceria ${parceria.nome} - CNH Fora da Caixinha`,
    });
    if (r.ok) return confirmarRealizadoEfi(supabase, venda, parceria, idEnvio);
    // Aceitou/processando não é sucesso: consulta a Efí pelo idEnvio.
    if (r.status) {
      const { consultarPixEfi } = await import("@/lib/parcerias-pix.server");
      const c = await consultarPixEfi(idEnvio);
      if (c.realizado) return confirmarRealizadoEfi(supabase, venda, parceria, idEnvio);
      const erro = c.erro ?? `Efí ainda não realizou o Pix (${c.status ?? r.status}). Repasse continua a pagar.`;
      await atualizarVenda(supabase, venda.id, {
        envio_id: idEnvio, erro_envio: erro, efi_status: c.status ?? r.status,
        efi_consultado_em: new Date().toISOString(),
      });
      throw new Error(erro);
    }
    // Falhou: continua a_pagar, erro visível, nada marcado pago.
    await atualizarVenda(supabase, venda.id, { envio_id: idEnvio, erro_envio: r.erro ?? "Falha no envio." });
    throw new Error(r.erro ?? "Falha no envio do Pix. Repasse continua a pagar.");
  });


/** Consulta a Efí sem enviar dinheiro. Só REALIZADO marca paga e avisa o parceiro. */
export const adminConsultarRepasseParceria = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ vendaId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.userId);
    const supabase = await db();
    const { data: venda } = await supabase.from("parceria_vendas")
      .select("*").eq("id", data.vendaId).maybeSingle();
    if (!venda) throw new Error("Repasse não encontrado.");
    if (venda.status === "paga") return { ok: true, status: "paga", efiStatus: venda.efi_status ?? "REALIZADO", mensagem: venda.mensagem_status ?? null, mensagemErro: venda.mensagem_erro ?? null };
    if (venda.status !== "a_pagar") throw new Error(`Repasse está como ${venda.status}; consulta não marca pagamento.`);
    const { data: parceria } = await supabase.from("parcerias")
      .select("*").eq("id", venda.parceria_id).maybeSingle();
    const idEnvio = venda.envio_id || String(venda.id).replace(/-/g, "");
    const { consultarPixEfi } = await import("@/lib/parcerias-pix.server");
    const c = await consultarPixEfi(idEnvio);
    if (c.realizado) return confirmarRealizadoEfi(supabase, venda, parceria, idEnvio);
    const erro = c.erro ?? `Efí ainda não realizou o Pix (${c.status ?? "sem status"}). Repasse continua a pagar.`;
    await atualizarVenda(supabase, venda.id, {
      envio_id: idEnvio, erro_envio: erro, efi_status: c.status ?? null,
      efi_consultado_em: new Date().toISOString(),
    });
    throw new Error(erro);
  });

/** Reenvia só o aviso ao parceiro de repasse já confirmado REALIZADO/pago. */
export const adminReenviarMensagemRepasse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ vendaId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.userId);
    const supabase = await db();
    const { data: venda } = await supabase.from("parceria_vendas")
      .select("*").eq("id", data.vendaId).maybeSingle();
    if (!venda || venda.status !== "paga") throw new Error("Só reenvia aviso de repasse já pago/confirmado.");
    if (venda.mensagem_status === "enviada") return { ok: true, mensagem: "enviada", mensagemErro: null };
    const { data: parceria } = await supabase.from("parcerias")
      .select("*").eq("id", venda.parceria_id).maybeSingle();
    const msg = await enviarMensagemRepasse(supabase, venda, parceria);
    if (msg.mensagem !== "enviada") throw new Error(msg.mensagemErro ?? "Mensagem não enviada.");
    return { ok: true, ...msg };
  });

/** Relatório por data (Brasília) para baixar em CSV na tela. */
export const adminRelatorioParcerias = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({
    inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    fim: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    parceriaId: z.string().uuid().optional(),
  }).parse(data))
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.userId);
    if (data.inicio > data.fim) throw new Error("Data inicial maior que a data final.");
    const supabase = await db();
    let q = supabase.from("parceria_vendas").select("*")
      .gte("created_at", `${data.inicio}T00:00:00-03:00`)
      .lte("created_at", `${data.fim}T23:59:59.999-03:00`)
      .order("created_at", { ascending: true }).limit(5000);
    if (data.parceriaId) q = q.eq("parceria_id", data.parceriaId);
    const { data: vendas, error } = await q;
    if (error) throw new Error(`Relatório não carregou: ${error.message}`);
    const { data: parcerias } = await supabase.from("parcerias").select("id,nome");
    const nomes = new Map((parcerias ?? []).map((p: any) => [p.id, p.nome]));
    return { linhas: (vendas ?? []).map((v: any) => ({
      data: v.created_at, parceiro: nomes.get(v.parceria_id) ?? "Parceiro",
      valorPagoCentavos: v.valor_pago_centavos,
      brutoCentavos: v.repasse_bruto_centavos ?? v.repasse_centavos,
      taxaCentavos: v.taxa_centavos ?? 0, liquidoCentavos: v.repasse_centavos,
      status: v.status, origem: v.origem ?? "", pagoEm: v.pago_em ?? "",
      envioId: v.envio_id ?? "", efiStatus: v.efi_status ?? "",
      mensagemStatus: v.mensagem_status ?? "", erro: v.erro_envio ?? v.mensagem_erro ?? "",
    })) };
  });

/** Baixa manual conferida por ela também gera repasse (todas as vendas). */
export const adminRegistrarRepasseManual = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({
    transacaoId: z.string().min(3).max(120),
    valorCentavos: z.number().int().min(1).max(10000000),
  }).parse(data))
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.userId);
    const { confirmarRepassesParcerias } = await import("@/lib/parcerias-venda.server");
    await confirmarRepassesParcerias({
      transacaoId: data.transacaoId, valorCentavos: data.valorCentavos, origem: "manual",
    });
    return { ok: true };
  });
