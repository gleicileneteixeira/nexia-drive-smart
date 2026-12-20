import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { classificarMetodoPagamento, type MetodoPagamento } from "@/lib/metodo-pagamento";

export const adminResetUserPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({
      userId: z.string().uuid(),
      newPassword: z.string().min(6).max(72),
    }).parse(data)
  )
  .handler(async ({ data, context }) => {
    // Verify caller is admin
    const { data: isAdmin, error: roleErr } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleErr) throw new Error("Falha ao verificar permissões.");
    if (!isAdmin) throw new Error("Acesso negado.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
      password: data.newPassword,
    });
    if (error) throw new Error(error.message);

    // Unblock user — the admin just set the password, user can log in immediately
    await supabaseAdmin
      .from("profiles")
      .update({
        access_status: "active",
        needs_new_password: false,
      })
      .eq("id", data.userId);

    return { ok: true };
  });

export type SalesReportProfile = {
  id: string;
  display_name: string | null;
  email: string | null;
  phone: string | null;
  status: string | null;
  access_reason: string | null;
};

export type SalesReportRow = {
  id: string;
  user_id: string;
  amount: number | null;
  plan_type: string | null;
  status: string;
  created_at: string;
  updated_at: string | null;
  metodo_pagamento: MetodoPagamento;
  acesso_liberado: boolean | null;
  mensagem_compra: "enviada" | "pendente" | "falhou" | "sem_registro";
  mensagem_compra_em: string | null;
};

export type SalesReportRegistration = {
  id: string;
  created_at: string;
};

export const getSalesReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin, error: roleErr } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleErr) throw new Error("Falha ao verificar permissões.");
    if (!isAdmin) throw new Error("Acesso negado.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Método explícito quando a coluna já existe; antes do SQL, cai
    // para os campos antigos e classifica só com prova no registro.
    let consulta = await supabaseAdmin
      .from("pix_transactions")
      .select("id, user_id, amount, plan_type, status, created_at, updated_at, txid, pix_copia_e_cola, metodo_pagamento")
      .eq("status", "CONCLUIDA")
      .order("created_at", { ascending: false });
    if (consulta.error && /metodo_pagamento|schema cache|column/i.test(consulta.error.message)) {
      consulta = await supabaseAdmin
        .from("pix_transactions")
        .select("id, user_id, amount, plan_type, status, created_at, updated_at, txid, pix_copia_e_cola")
        .eq("status", "CONCLUIDA")
        .order("created_at", { ascending: false }) as typeof consulta;
    }
    if (consulta.error) throw new Error(consulta.error.message);

    const transacoes = (consulta.data ?? []) as any[];

    // Cadastros: só id + created_at de TODOS os profiles (payload leve, sem
    // nome/e-mail/telefone de quem não comprou). Serve aos picos de horário
    // de cadastro e à taxa de conversão por coorte. Busca sempre, mesmo sem
    // vendas no período.
    const { data: regs, error: regErr } = await supabaseAdmin
      .from("profiles")
      .select("id, created_at")
      .order("created_at", { ascending: false });
    if (regErr) throw new Error(regErr.message);
    const registrations = (regs ?? []) as SalesReportRegistration[];

    if (transacoes.length === 0) {
      return { sales: [] as SalesReportRow[], profiles: [] as SalesReportProfile[], registrations };
    }

    const ids = Array.from(new Set(transacoes.map((s) => s.user_id)));
    // Em lotes de 100: com centenas de compradores, um único .in() gera uma
    // URL gigante que o Supabase rejeita — e nome/telefone viravam "—".
    const profs: SalesReportProfile[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const { data: lote, error: profErr } = await supabaseAdmin
        .from("profiles")
        .select("id, display_name, email, phone, status, access_reason")
        .in("id", ids.slice(i, i + 100));
      if (profErr) throw new Error(profErr.message);
      profs.push(...((lote ?? []) as SalesReportProfile[]));
    }

    // Mensagem de compra: a fila guarda 1 linha por pessoa+tipo.
    // Sem linha/tabela = sem_registro (nunca afirmar que enviou).
    const mensagemPorUsuario = new Map<string, { status: string; enviado_em: string | null }>();
    for (let i = 0; i < ids.length; i += 100) {
      const { data: fila } = await supabaseAdmin
        .from("whatsapp_fila")
        .select("user_id, status, enviado_em")
        .eq("tipo", "boas_vindas")
        .in("user_id", ids.slice(i, i + 100));
      for (const f of (fila ?? []) as any[]) mensagemPorUsuario.set(f.user_id, f);
    }
    const perfilPorId = new Map(profs.map((p) => [p.id, p]));
    const sales: SalesReportRow[] = transacoes.map((tx) => {
      const perfil = perfilPorId.get(tx.user_id);
      const fila = mensagemPorUsuario.get(tx.user_id);
      return {
        id: tx.id,
        user_id: tx.user_id,
        amount: tx.amount,
        plan_type: tx.plan_type,
        status: tx.status,
        created_at: tx.created_at,
        updated_at: tx.updated_at ?? null,
        metodo_pagamento: classificarMetodoPagamento(tx),
        // Acesso provado pelo perfil atual; sem perfil, não afirmar.
        acesso_liberado: perfil
          ? perfil.status === "ativo" && perfil.access_reason === "pago"
          : null,
        mensagem_compra: !fila
          ? "sem_registro"
          : fila.status === "enviado"
            ? "enviada"
            : fila.status === "falhou"
              ? "falhou"
              : "pendente",
        mensagem_compra_em: fila?.enviado_em ?? null,
      };
    });

    return {
      sales,
      profiles: profs,
      registrations,
    };
  });
export type AdminCentralReport = {
  transactions: Array<{
    id: string;
    user_id: string;
    amount: number | null;
    plan_type: string | null;
    status: string;
    created_at: string;
    metodo_pagamento: MetodoPagamento;
    acesso_liberado: boolean | null;
    mensagem_compra: "enviada" | "pendente" | "falhou" | "sem_registro";
  }>;
  profiles: Array<{
    id: string;
    created_at: string;
    status: string | null;
    access_status: string | null;
    access_reason: string | null;
    expires_at: string | null;
    como_conheceu: string | null;
  }>;
};

/**
 * Dados mínimos da Central do super admin. Não devolve nome, e-mail,
 * telefone, CPF nem dado de cartão: só contagens e estados.
 */
export const getAdminCentralReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminCentralReport> => {
    const { data: isAdmin, error: roleErr } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleErr) throw new Error("Falha ao verificar permissões.");
    if (!isAdmin) throw new Error("Acesso negado.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let txQuery = await supabaseAdmin
      .from("pix_transactions")
      .select("id, user_id, amount, plan_type, status, created_at, txid, pix_copia_e_cola, metodo_pagamento")
      .order("created_at", { ascending: false });
    if (txQuery.error && /metodo_pagamento|schema cache|column/i.test(txQuery.error.message)) {
      txQuery = await supabaseAdmin
        .from("pix_transactions")
        .select("id, user_id, amount, plan_type, status, created_at, txid, pix_copia_e_cola")
        .order("created_at", { ascending: false }) as typeof txQuery;
    }
    if (txQuery.error) throw new Error(txQuery.error.message);
    const txs = (txQuery.data ?? []) as any[];

    let profileQuery = await supabaseAdmin
      .from("profiles")
      .select("id, created_at, status, access_status, access_reason, expires_at, como_conheceu")
      .order("created_at", { ascending: false });
    if (profileQuery.error && /como_conheceu|schema cache|column/i.test(profileQuery.error.message)) {
      profileQuery = await supabaseAdmin
        .from("profiles")
        .select("id, created_at, status, access_status, access_reason, expires_at")
        .order("created_at", { ascending: false }) as typeof profileQuery;
    }
    if (profileQuery.error) throw new Error(profileQuery.error.message);
    const profiles = ((profileQuery.data ?? []) as any[]).map((p) => ({
      id: p.id,
      created_at: p.created_at,
      status: p.status ?? null,
      access_status: p.access_status ?? null,
      access_reason: p.access_reason ?? null,
      expires_at: p.expires_at ?? null,
      como_conheceu: p.como_conheceu ?? null,
    }));
    const profileById = new Map(profiles.map((p) => [p.id, p]));

    const paidIds = Array.from(new Set(txs.filter((t) => t.status === "CONCLUIDA").map((t) => t.user_id)));
    const messageByUser = new Map<string, string>();
    for (let i = 0; i < paidIds.length; i += 100) {
      const { data: fila } = await supabaseAdmin
        .from("whatsapp_fila")
        .select("user_id, status")
        .eq("tipo", "boas_vindas")
        .in("user_id", paidIds.slice(i, i + 100));
      for (const row of (fila ?? []) as any[]) messageByUser.set(row.user_id, row.status);
    }

    return {
      profiles,
      transactions: txs.map((tx) => {
        const profile = profileById.get(tx.user_id);
        const messageStatus = messageByUser.get(tx.user_id);
        return {
          id: tx.id,
          user_id: tx.user_id,
          amount: tx.amount,
          plan_type: tx.plan_type,
          status: tx.status,
          created_at: tx.created_at,
          metodo_pagamento: classificarMetodoPagamento(tx),
          acesso_liberado: profile
            ? profile.status === "ativo" && profile.access_reason === "pago"
            : null,
          mensagem_compra: !messageStatus
            ? "sem_registro"
            : messageStatus === "enviado"
              ? "enviada"
              : messageStatus === "falhou"
                ? "falhou"
                : "pendente",
        };
      }),
    };
  });
