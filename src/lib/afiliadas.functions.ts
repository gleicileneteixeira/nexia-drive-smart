import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { gerarCodigo, nomeCurto, type StatusComissao } from "@/lib/afiliadas";

// Indique e ganhe — endpoints autenticados.
// Afiliada só vê/mexe no cadastro dela (user_id da sessão, nunca do corpo).
// Pix automático DESLIGADO: comissão confirmada fica "a_pagar" até ela
// pagar manual e marcar paga no admin, ou aprovar ligar o automático.

const TIPOS_PIX = ["cpf", "cnpj", "email", "telefone", "aleatoria"] as const;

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

function mapearAfiliada(a: any) {
  return {
    nome: a.nome, email: a.email ?? "", telefone: a.telefone ?? "", cpf: a.cpf ?? "",
    chavePix: a.chave_pix, chavePixTipo: (a.chave_pix_tipo ?? "telefone") as typeof TIPOS_PIX[number],
    bancoNome: a.banco_nome ?? "", codigo: a.codigo,
    ativa: !!a.ativa, aprovada: !!a.aprovada,
  };
}

export const meuPainelAfiliada = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabase = await db();
    const { data: afiliada, error } = await supabase.from("afiliadas")
      .select("*").eq("user_id", context.userId).maybeSingle();
    if (error) throw new Error(`Não foi possível carregar seu painel: ${error.message}`);
    if (!afiliada) return { afiliada: null, vendas: [] };
    const { data: vendas, error: vErr } = await supabase.from("afiliada_vendas")
      .select("*").eq("afiliada_id", afiliada.id)
      .order("created_at", { ascending: false }).limit(200);
    if (vErr) throw new Error(`Não foi possível carregar suas vendas: ${vErr.message}`);
    return {
      afiliada: mapearAfiliada(afiliada),
      vendas: (vendas ?? []).map((v: any) => ({
        id: v.id, data: v.created_at,
        compradoraNome: nomeCurto(v.compradora_nome),
        valorPagoCentavos: v.valor_pago_centavos,
        comissaoCentavos: v.comissao_centavos,
        status: v.status as StatusComissao, pagoEm: v.pago_em ?? null,
      })),
    };
  });

const cadastroSchema = z.object({
  nome: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  telefone: z.string().trim().min(10).max(20),
  cpf: z.string().trim().max(20).optional().default(""),
  chavePix: z.string().trim().min(3).max(160),
  chavePixTipo: z.enum(TIPOS_PIX),
  bancoNome: z.string().trim().max(80).optional().default(""),
});

export const cadastrarAfiliada = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => cadastroSchema.parse(data))
  .handler(async ({ data, context }) => {
    const supabase = await db();
    const { data: existente } = await supabase.from("afiliadas")
      .select("*").eq("user_id", context.userId).maybeSingle();
    const base = {
      user_id: context.userId, nome: data.nome, email: data.email.toLowerCase(),
      telefone: data.telefone, cpf: data.cpf || null,
      chave_pix: data.chavePix, chave_pix_tipo: data.chavePixTipo,
      banco_nome: data.bancoNome || null,
    };
    if (existente) {
      const { data: atualizada, error } = await supabase.from("afiliadas")
        .update(base).eq("id", existente.id).select("*").single();
      if (error) throw new Error(`Não foi possível salvar: ${error.message}`);
      return { afiliada: mapearAfiliada(atualizada) };
    }
    // Nasce aprovada e ativa: ela anunciou, a pessoa gera o link e já vale.
    // Desativar continua na mão da Gleicy, no Super Admin.
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const codigo = gerarCodigo(data.nome, Math.random().toString(36).slice(2, 8));
      const { data: criada, error } = await supabase.from("afiliadas")
        .insert({ ...base, codigo, ativa: true, aprovada: true }).select("*").single();
      if (!error) return { afiliada: mapearAfiliada(criada) };
      if (!/codigo|duplicate|unique/i.test(error.message ?? "")) {
        throw new Error(`Não foi possível gerar seu link: ${error.message}`);
      }
    }
    throw new Error("Não foi possível gerar seu link. Tente de novo.");
  });

export const salvarChavePixAfiliada = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({
    chavePix: z.string().trim().min(3).max(160),
    chavePixTipo: z.enum(TIPOS_PIX),
    bancoNome: z.string().trim().max(80).optional().default(""),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const supabase = await db();
    const { data: atualizada, error } = await supabase.from("afiliadas")
      .update({ chave_pix: data.chavePix, chave_pix_tipo: data.chavePixTipo, banco_nome: data.bancoNome || null })
      .eq("user_id", context.userId).select("id");
    if (error) throw new Error(`Não foi possível salvar a chave Pix: ${error.message}`);
    if (!atualizada?.length) throw new Error("Cadastro de afiliada não encontrado.");
    return { ok: true };
  });

// ---- Super Admin: lista real, ativar/desativar, marcar comissão paga ----
export const adminListarAfiliadas = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireSuperAdmin(context.userId);
    const supabase = await db();
    const { data: afiliadas, error } = await supabase.from("afiliadas")
      .select("*").order("created_at", { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    const { data: vendas, error: vErr } = await supabase.from("afiliada_vendas")
      .select("*").order("created_at", { ascending: false }).limit(500);
    if (vErr) throw new Error(vErr.message);
    return {
      afiliadas: (afiliadas ?? []).map((a: any) => ({ id: a.id, ...mapearAfiliada(a) })),
      vendas: (vendas ?? []).map((v: any) => ({
        id: v.id, afiliadaId: v.afiliada_id, data: v.created_at,
        compradoraNome: nomeCurto(v.compradora_nome),
        valorPagoCentavos: v.valor_pago_centavos,
        comissaoCentavos: v.comissao_centavos,
        status: v.status as StatusComissao, pagoEm: v.pago_em ?? null,
      })),
    };
  });

export const adminAlternarAfiliada = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ id: z.string().uuid(), ativa: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.userId);
    const supabase = await db();
    const { error } = await supabase.from("afiliadas")
      .update({ ativa: data.ativa, aprovada: true }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminMarcarComissaoPaga = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ vendaId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.userId);
    const supabase = await db();
    const { data: atualizada, error } = await supabase.from("afiliada_vendas")
      .update({ status: "paga", pago_em: new Date().toISOString() })
      .eq("id", data.vendaId).eq("status", "a_pagar").select("id");
    if (error) throw new Error(error.message);
    if (!atualizada?.length) throw new Error("Comissão não está aguardando pagamento.");
    return { ok: true };
  });
