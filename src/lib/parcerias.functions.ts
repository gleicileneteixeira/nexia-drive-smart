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
        id: p.id, nome: p.nome, chavePix: p.chave_pix ?? "",
        chavePixTipo: (p.chave_pix_tipo ?? "telefone") as typeof TIPOS_PIX[number],
        tipoValor: p.tipo_valor as "percentual" | "fixo",
        percentual: p.percentual ?? null, valorFixoCentavos: p.valor_fixo_centavos ?? null,
        escopo: p.escopo as "todas" | "link", codigoLink: p.codigo_link ?? "",
        ativa: !!p.ativa,
      })),
      vendas: (vendas ?? []).map((v: any) => ({
        id: v.id, parceriaId: v.parceria_id, data: v.created_at,
        valorPagoCentavos: v.valor_pago_centavos,
        brutoCentavos: v.repasse_bruto_centavos ?? v.repasse_centavos,
        taxaCentavos: v.taxa_centavos ?? 0,
        liquidoCentavos: v.repasse_centavos,
        status: v.status as string, origem: v.origem ?? null, pagoEm: v.pago_em ?? null,
        erroEnvio: v.erro_envio ?? null,
      })),
    };
  });

const parceriaSchema = z.object({
  id: z.string().uuid().optional(),
  nome: z.string().trim().min(2).max(120),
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
    const linha = {
      nome: data.nome, chave_pix: data.chavePix.trim() || null,
      chave_pix_tipo: data.chavePixTipo, tipo_valor: data.tipoValor,
      percentual: data.tipoValor === "percentual" ? data.percentual : null,
      valor_fixo_centavos: data.tipoValor === "fixo" ? data.valorFixoCentavos : null,
      escopo: data.escopo,
      codigo_link: data.escopo === "link" ? data.codigoLink.trim().toLowerCase() : null,
    };
    const query = data.id
      ? supabase.from("parcerias").update(linha).eq("id", data.id)
      : supabase.from("parcerias").insert({ ...linha, ativa: true });
    const { error } = await query;
    if (error) throw new Error(`Não foi possível salvar a parceria: ${error.message}`);
    return { ok: true };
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
    if (error) throw new Error(error.message);
    return { ok: true, pixAutomaticoAprovado: data.aprovado };
  });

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
    if (r.ok) {
      await supabase.from("parceria_vendas")
        .update({ status: "paga", pago_em: new Date().toISOString(), envio_id: idEnvio, erro_envio: null })
        .eq("id", venda.id).eq("status", "a_pagar");
      return { ok: true, status: "paga" };
    }
    // Falhou/processando: continua a_pagar, erro visível, nada marcado pago.
    await supabase.from("parceria_vendas")
      .update({ envio_id: idEnvio, erro_envio: r.erro ?? "Falha no envio." }).eq("id", venda.id);
    throw new Error(r.erro ?? "Falha no envio do Pix. Repasse continua a pagar.");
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
