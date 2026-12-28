import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabase } from "@/integrations/supabase/client";
import { formatCpf } from "@/lib/cpf";
import { inserirTransacaoPagamento } from "@/lib/metodo-pagamento";
import { classificarLogin, classificarIdentificadorResgate, estadoCodigo, podeEnviarCodigo, telefonesBatem, RESGATE_CODIGO_VALIDADE_MIN } from "@/lib/resgate-senha";

function getAdminAuthHeader(): string | null {
  try {
    const raw = globalThis?.document?.cookie ?? "";
    const m = raw.match(/\b_access_token=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
}

/**
 * E-mail pode ter sido salvo com prefixo https:// colado (cola do navegador
 * ou digitação no admin). Sem limpeza, a mensagem de reset sai com o prefixo
 * e o login/consulta não encontram a conta. Centraliza: trim + remove
 * protocolo/barras + minúsculas.
 */
function cleanEmail(raw: string | null | undefined): string {
  return (raw ?? "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^\/+|\/+$/g, "")
    .trim()
    .toLowerCase();
}

/**
 * CPF pode estar salvo só com dígitos (cadastro novo, que limpa na hora de
 * salvar) ou formatado 000.000.000-00 (conta antiga/migrada). O filtro casa
 * os dois formatos para o login e a recuperação por CPF acharem a conta de
 * qualquer jeito, com ou sem pontos e traço no que a pessoa digitou.
 */
function cpfLookupFilter(inputClean: string, cpfDigits: string): string {
  return `email.eq.${inputClean},cpf.eq.${cpfDigits},cpf.eq.${formatCpf(cpfDigits)}`;
}

/** Login: e-mail direto; CPF só sem @ e com 11 dígitos, salvo com/sem máscara. */
function aplicarFiltroLogin(query: any, rawInput: string): any {
  const login = classificarLogin(rawInput);
  if (login.tipo === "cpf") {
    return query.or(`cpf.eq.${login.cpf},cpf.eq.${formatCpf(login.cpf)}`);
  }
  if (login.tipo === "email") return query.eq("email", login.email);
  return query.eq("email", "__login_invalido__");
}

/**
 * Busca o perfil pelo e-mail limpo. Se a linha estiver salva com o prefixo
 * (dado sujo antigo), encontra pela variação e autocorrige a linha + o login
 * para o e-mail limpo, para a pessoa entrar com o endereço certo.
 */
async function findProfileByEmailClean(
  supabaseAdmin: any,
  columns: string,
  emailClean: string
): Promise<{ data: any; error: any }> {
  const direct = await supabaseAdmin.from("profiles").select(columns).eq("email", emailClean).maybeSingle();
  if (direct.data || direct.error) return direct;
  for (const variant of [`https://${emailClean}`, `http://${emailClean}`]) {
    const r = await supabaseAdmin.from("profiles").select(columns).eq("email", variant).maybeSingle();
    if (r.error) return r;
    if (r.data) {
      await supabaseAdmin.from("profiles").update({ email: emailClean }).eq("id", r.data.id);
      try {
        await supabaseAdmin.auth.admin.updateUserById(r.data.id, { email: emailClean, email_confirm: true });
      } catch {
        /* login pode não existir ainda — applyTempPassword cria */
      }
      return { data: { ...r.data, email: emailClean }, error: null };
    }
  }
  return direct;
}

async function eraseUserEverywhere(supabaseAdmin: any, userId: string) {
  // A lista do admin lê a tabela `profiles`, mas a exclusão antiga apagava
  // só o login (auth) — por isso o toast dizia sucesso e o usuário seguia
  // aparecendo. Aqui apagamos os dados dependentes + perfil + login.
  await supabaseAdmin.from("user_roles").delete().eq("user_id", userId);
  await supabaseAdmin.from("user_progress").delete().eq("user_id", userId);
  await supabaseAdmin.from("estudo_config").delete().eq("user_id", userId);
  await supabaseAdmin.from("cronograma_dias").delete().eq("user_id", userId);
  await supabaseAdmin.from("app_ratings").delete().eq("user_id", userId);
  const { error: profileError } = await supabaseAdmin.from("profiles").delete().eq("id", userId);
  if (profileError) throw new Error(profileError.message);
  const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(userId);
  // Se o login já não existia, a limpeza do perfil já resolveu — não é erro.
  if (authError && !/not found|no user|does not exist/i.test(authError.message)) {
    throw new Error(authError.message);
  }
}

export const deleteUser = createServerFn({ method: "POST" })
  .inputValidator((d: { userId: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await eraseUserEverywhere(supabaseAdmin, data.userId);
    return { ok: true };
  });

export const updateUserProfile = createServerFn({ method: "POST" })
  .inputValidator((d: {
    userId: string;
    display_name?: string | null;
    email?: string | null;
    cpf?: string | null;
    phone?: string | null;
    employment_status?: string | null;
    employment_other?: string | null;
    expires_at?: string | null;
  }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = data.userId;

    const emailClean = cleanEmail(data.email ?? "") || null;
    if (emailClean && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
      throw new Error("E-mail inválido.");
    }
    const cpfRaw = (data.cpf ?? "").trim();
    const cpfDigits = cpfRaw.replace(/\D/g, "");
    const cpfClean = cpfDigits.length === 11 ? cpfDigits : cpfRaw || null;
    const patch = {
      display_name: (data.display_name ?? "").trim() || null,
      cpf: cpfClean,
      email: emailClean,
      phone: (data.phone ?? "").trim() || null,
      employment_status: data.employment_status || null,
      employment_other: data.employment_status === "outro" ? ((data.employment_other ?? "").trim() || null) : null,
      expires_at: data.expires_at ? new Date(data.expires_at).toISOString() : null,
      updated_at: new Date().toISOString(),
    };

    if (emailClean) {
      const { data: current } = await supabaseAdmin.from("profiles").select("email").eq("id", userId).maybeSingle();
      if (current && cleanEmail(current.email ?? "") !== emailClean) {
        const { error: authErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
          email: emailClean,
          email_confirm: true,
        });
        if (authErr) throw new Error(authErr.message.includes("already") ? "Este e-mail já está em uso por outra conta." : authErr.message);
      }
    }

    const { error } = await supabaseAdmin.from("profiles").update(patch).eq("id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const sendPasswordReset = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email: cleanEmail(data.email),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const checkIfEmailExists = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile, error } = await supabaseAdmin
      .from("profiles")
      .select("id, email")
      .eq("email", cleanEmail(data.email))
      .maybeSingle();

    if (error) {
      console.error("Error in checkIfEmailExists server function:", error);
      return { exists: false };
    }
    return { exists: !!profile };
  });

export const checkLegacyAccessSecure = createServerFn({ method: "POST" })
  .inputValidator((d: { input: string }) => d)
  .handler(async ({ data }): Promise<{
    found: boolean;
    isMigratedUser: boolean;
    needsFirstAccess: boolean;
    needsNewPassword: boolean;
    hasAuthAccount: boolean;
    userEmail: string;
  }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let query = aplicarFiltroLogin(supabaseAdmin.from("profiles").select("*"), data.input);

    const { data: profile, error } = await query.maybeSingle();

    if (error || !profile) {
      return { found: false, isMigratedUser: false, needsFirstAccess: false, needsNewPassword: false, hasAuthAccount: false, userEmail: "" };
    }

    // Check if user already has an auth account
    let hasAuthAccount = false;
    try {
      const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(profile.id);
      hasAuthAccount = !!authUser?.user;
    } catch {
      hasAuthAccount = false;
    }

    const isMigratedUser = "is_migrated" in profile ? !!(profile as any).is_migrated : true;

    const needsFirstAccess = "is_first_access" in profile
      ? !!(profile as any).is_first_access
      : true;

    const needsNewPassword = "needs_new_password" in profile
      ? !!(profile as any).needs_new_password
      : true;

    return {
      found: true,
      isMigratedUser,
      needsFirstAccess,
      needsNewPassword,
      hasAuthAccount,
      userEmail: cleanEmail(profile.email || ""),
    };
  });

export const registerLegacyUser = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string; password: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const emailClean = data.email.trim().toLowerCase();

    // 1. Get profile
    const { data: profile, error: profErr } = await supabaseAdmin
      .from("profiles")
      .select("*")
      .eq("email", emailClean)
      .maybeSingle();

    if (profErr || !profile) {
      return { success: false, error: "Cadastro não encontrado." };
    }

    // 2. Check if user already exists in auth.users
    const resCheck = await supabaseAdmin.auth.admin.getUserById(profile.id);
    
    if (resCheck.data?.user) {
      // User already exists, update their password
      const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(profile.id, {
        password: data.password,
      });
      if (updateErr) {
        console.error("Error updating user password:", updateErr);
        return { success: false, error: updateErr.message };
      }
    } else {
      // Create user in auth.users with the exact same ID
      const { error: createError } = await supabaseAdmin.auth.admin.createUser({
        id: profile.id,
        email: emailClean,
        password: data.password,
        email_confirm: true,
        user_metadata: {
          display_name: profile.display_name,
          cpf: profile.cpf,
          phone: profile.phone,
          status: profile.status,
        }
      });

      if (createError) {
        console.error("Error creating auth user:", createError);
        return { success: false, error: createError.message };
      }
    }

    // 3. Update profiles table status
    const { error: updateProfileErr } = await supabaseAdmin
      .from("profiles")
      .update({
        is_first_access: false,
        needs_new_password: false,
        access_status: "active",
        status: "ativo"
      })
      .eq("id", profile.id);

    if (updateProfileErr) {
      console.error("Error updating profile status:", updateProfileErr);
      return { success: false, error: "Erro ao atualizar perfil do usuário." };
    }

    return { success: true };
  });

export const autoConfirmEmail = createServerFn({ method: "POST" })
  .inputValidator((d: { userId: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
      email_confirm: true,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const checkCpfExists = createServerFn({ method: "POST" })
  .inputValidator((d: { cpf: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const cpfDigits = data.cpf.replace(/\D/g, "");
    const { data: row, error } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .or(`cpf.eq.${cpfDigits},cpf.eq.${formatCpf(cpfDigits)}`)
      .maybeSingle();
    if (error) {
      console.error("Error in checkCpfExists:", error);
      return { exists: false };
    }
    return { exists: !!row };
  });

type CreateUserInput = {
  email: string;
  password: string;
  display_name: string;
  cpf: string;
  phone: string | null;
  employment_status: string;
  employment_other: string | null;
  uf?: string | null;
  etapa_atual?: string | null;
  como_conheceu?: string | null;
};

export const createUserWithoutConfirmation = createServerFn({ method: "POST" })
  .inputValidator((d: CreateUserInput) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { isBrazilianUf } = await import("@/lib/brazilian-states");
    if (data.uf != null && !isBrazilianUf(data.uf)) {
      return { success: false, error: "Estado inválido." };
    }
    const emailClean = data.email.trim().toLowerCase();
    // Padronização do banco: CPF e telefone sempre só dígitos, sem máscara.
    const { cleanCpf } = await import("@/lib/cpf");
    const { normalizePhoneDb } = await import("@/lib/phone");
    const cpfDb = cleanCpf(data.cpf ?? "") || null;
    const phoneDb = normalizePhoneDb(data.phone);

    // Creates the user already confirmed. This does NOT send a confirmation
    // email — the account is usable immediately. The DB trigger
    // (handle_new_user) creates the profiles row.
    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: emailClean,
      password: data.password,
      email_confirm: true,
      user_metadata: {
        display_name: data.display_name,
        cpf: cpfDb,
        phone: phoneDb,
        employment_status: data.employment_status,
        employment_other: data.employment_other,
        uf: data.uf ?? null,
        etapa_atual: data.etapa_atual ?? null,
        como_conheceu: data.como_conheceu ?? null,
        status: "pendente_pagamento",
      },
    });

    if (createError) {
      console.error("Error creating user without confirmation:", createError);
      const errorMsg = createError?.message?.toString() || "";

      if (/duplicate|cpf|já.*cadast|already.*regis|existed/i.test(errorMsg)) {
        return { success: false, alreadyRegistered: true, error: "Este CPF ou e-mail já está cadastrado. Faça login." };
      }

      return { success: false, error: errorMsg || "Erro ao conectar ao servidor. Tente novamente mais tarde." };
    }

    const userId = created.user?.id;
    if (userId) {
      const { error: upsertErr } = await supabaseAdmin
        .from("profiles")
        .update({
          cpf: cpfDb,
          phone: phoneDb,
          employment_status: data.employment_status,
          employment_other: data.employment_other,
          uf: data.uf ?? null,
          display_name: data.display_name,
          email: emailClean,
          status: "pendente_pagamento",
          needs_new_password: false,
          is_first_access: false,
        })
        .eq("id", userId);
      if (upsertErr) console.error("Error updating profile after create:", upsertErr);
      // Etapa em update separado: se a coluna ainda não existir
      // (migration pendente), o cadastro não quebra.
      if (data.etapa_atual) {
        const { error: etapaErr } = await supabaseAdmin
          .from("profiles").update({ etapa_atual: data.etapa_atual }).eq("id", userId);
        if (etapaErr) console.warn("etapa_atual não salva (migration?):", etapaErr.message);
      }
      // Como conheceu: update separado, coluna ausente não quebra cadastro.
      const comoOk = ["indicacao","live","tiktok","instagram","google","outro"].includes(data.como_conheceu ?? "");
      if (comoOk) {
        const { error: comoErr } = await supabaseAdmin
          .from("profiles").update({ como_conheceu: data.como_conheceu }).eq("id", userId);
        if (comoErr) console.warn("como_conheceu não salvo (migration?):", comoErr.message);
      }
    }

    return { success: true, userId, email: emailClean };
  });

export const lookupCpfForReset = createServerFn({ method: "POST" })
  .inputValidator((d: { cpf: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const cpfDigits = data.cpf.replace(/\D/g, "");

    const { data: profile, error } = await supabaseAdmin
      .from("profiles")
      .select("id, email, phone")
      .or(`cpf.eq.${cpfDigits},cpf.eq.${formatCpf(cpfDigits)}`)
      .maybeSingle();

    if (error || !profile) {
      return { found: false as const };
    }

    const email = profile.email || "";
    const phone = profile.phone || "";
    const last4Phone = phone.replace(/\D/g, "").slice(-4);

    return {
      found: true as const,
      email,
      last4Phone,
    };
  });

export const lookupPhoneForReset = createServerFn({ method: "POST" })
  .inputValidator((d: { phone: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const phoneDigits = data.phone.replace(/\D/g, "");

    if (phoneDigits.length < 4) {
      return { found: false as const };
    }

    const { data: profiles, error } = await supabaseAdmin
      .from("profiles")
      .select("id, email, phone")
      .like("phone", `%${phoneDigits}`)
      .limit(10);

    if (error || !profiles || profiles.length === 0) {
      return { found: false as const };
    }

    if (profiles.length > 1) {
      return { found: false as const, multiple: true as const };
    }

    const profile = profiles[0];
    const phoneStr = profile.phone || "";
    const last4 = phoneStr.replace(/\D/g, "").slice(-4);

    return {
      found: true as const,
      last4,
      email: profile.email || "",
    };
  });

export const sendMigrationResetEmail = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string; origin: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendEmail } = await import("./mail.server");

    const emailClean = data.email.trim().toLowerCase();

    // 1. Proactively check if the user exists in auth.users by trying to generate link
    let linkData: any = null;
    let linkError: any = null;
    try {
      const res = await supabaseAdmin.auth.admin.generateLink({
        type: "recovery",
        email: emailClean,
        options: {
          redirectTo: `${data.origin}/reset-password`,
        }
      });
      linkData = res.data;
      linkError = res.error;
    } catch (err) {
      linkError = err;
    }

    // 2. If user is not found in auth.users, let's create them using their profile ID
    if (linkError && (linkError.message?.toLowerCase().includes("not found") || linkError.status === 404 || linkError.code === "user_not_found")) {
      console.log(`[Migration] User ${emailClean} not found in auth.users. Proactively migrating from profiles...`);
      
      // Get profile
      const { data: profile, error: profileErr } = await supabaseAdmin
        .from("profiles")
        .select("*")
        .eq("email", emailClean)
        .maybeSingle();

      if (profileErr || !profile) {
        throw new Error(profileErr ? profileErr.message : "Cadastro não encontrado.");
      }

      // Create auth user with the same profile ID to prevent duplicate profile issues
      const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
        id: profile.id,
        email: emailClean,
        password: Math.random().toString(36).slice(-10) + "Aa1!",
        email_confirm: true,
        user_metadata: {
          display_name: profile.display_name,
          cpf: profile.cpf,
          phone: profile.phone,
          status: profile.status,
        }
      });

      if (createError) {
        console.error(`[Migration] Error creating auth user for ${emailClean}:`, createError);
        throw new Error(`Erro ao criar conta de acesso: ${createError.message}`);
      }

      console.log(`[Migration] Successfully created auth user for ${emailClean} with ID ${profile.id}. Retrying recovery link...`);

      // Retry generating recovery link
      const retryResult = await supabaseAdmin.auth.admin.generateLink({
        type: "recovery",
        email: emailClean,
        options: {
          redirectTo: `${data.origin}/reset-password`,
        }
      });

      if (retryResult.error) {
        console.error(`[Migration] Retry generating recovery link failed:`, retryResult.error);
        throw new Error(retryResult.error.message);
      }

      linkData = retryResult.data;
    } else if (linkError) {
      console.error("Error generating recovery link:", linkError);
      throw new Error(linkError.message);
    }

    const resetLink = linkData.properties.action_link;

    // Send email using SMTP configurations
    await sendEmail({
      to: data.email,
      subject: "Atualização de Acesso — Nexia DETRAN",
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
          <h2 style="color: #2563eb; margin-bottom: 20px;">Atualização de Acesso - Nexia DETRAN</h2>
          <p>Olá,</p>
          <p>Atualizamos nossa plataforma para oferecer um sistema mais rápido, seguro e moderno.</p>
          <p>Como importamos sua conta de nossa base de dados anterior, por motivos de segurança você precisa definir uma nova senha para o seu primeiro acesso nesta nova versão.</p>
          <p>Clique no botão abaixo para criar sua senha de acesso:</p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="${resetLink}" style="background-color: #2563eb; color: #ffffff; padding: 12px 28px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block; box-shadow: 0 4px 6px rgba(37, 99, 235, 0.2);">Definir Nova Senha</a>
          </div>
          <p style="font-size: 12px; color: #64748b;">Se o botão não funcionar, copie e cole o seguinte link no seu navegador:</p>
          <p style="font-size: 12px; color: #3b82f6; word-break: break-all;">${resetLink}</p>
          <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 25px 0;" />
          <p style="font-size: 11px; color: #94a3b8; text-align: center;">Esta mensagem foi enviada automaticamente pelo sistema da Nexia DETRAN.</p>
        </div>
      `,
    });

    return { success: true };
  });

export const deactivateUser = createServerFn({ method: "POST" })
  .inputValidator((d: { userId: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        status: "pendente_pagamento",
        expires_at: null,
        access_reason: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.userId);

    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const activateUser = createServerFn({ method: "POST" })
  .inputValidator((d: { userId: string; reason?: string; expiresAt?: string | null }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getExpiryDate, getTrialExpiryDate } = await import("@/lib/subscription");

    let expiresAt: string;

    if (data.reason === "liberado") {
      // Trial gratuito: sempre 30 dias a partir de agora
      expiresAt = data.expiresAt
        ? new Date(data.expiresAt).toISOString()
        : getTrialExpiryDate().toISOString();
    } else {
      // Pago: usar duração do plano contratado (1 ano a partir de agora)
      let planType = "6_months";
      let amount = 0;

      const { data: tx } = await supabaseAdmin
        .from("pix_transactions")
        .select("plan_type, amount")
        .eq("user_id", data.userId)
        .eq("status", "CONCLUIDA")
        .order("created_at", { ascending: false })
        .limit(1)
        .single();

      if (tx?.plan_type) {
        planType = tx.plan_type;
        amount = tx.amount;
      }

      // Se foi passado expiresAt explicitamente e é válido, usar; senão calcular do plano
      if (data.expiresAt) {
        expiresAt = new Date(data.expiresAt).toISOString();
      } else {
        expiresAt = getExpiryDate(planType, amount).toISOString();
      }
    }

    await travarGrupoPreTesteManual(supabaseAdmin, data.userId, data.reason);
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        status: "ativo",
        expires_at: expiresAt,
        access_reason: data.reason ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.userId);

    if (error) throw new Error(error.message);

    // Pago manual (ex.: Pix por fora): mesma regra do pagamento pelo site —
    // boas-vindas e grupo. "Liberado" (sorteio/trial) fica só com o simulado.
    if (data.reason === "pago") {
      try {
        const { sendPixWelcomeForUser, addBuyerToGroup } = await import("@/lib/viperconnect");
        await sendPixWelcomeForUser(data.userId);
        await addBuyerToGroup(data.userId);
      } catch (err) {
        console.error("Ativação manual pago: falha em boas-vindas/grupo (acesso segue):", err);
      }
    }
    return { ok: true, expiresAt };
  });

export const receivePixConfirmation = createServerFn({ method: "POST" })
  .inputValidator((d: { userId: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getPlanDays } = await import("@/lib/subscription");

    const { data: profile, error: profErr } = await supabaseAdmin
      .from("profiles")
      .select("status, expires_at")
      .eq("id", data.userId)
      .maybeSingle();
    if (profErr) throw new Error(profErr.message);
    if (!profile) return { ok: true, activated: false, reason: "no-profile" };

    // Já ativo e não expirado: nada a fazer.
    if (profile.status === "ativo" && profile.expires_at && new Date(profile.expires_at) > new Date()) {
      return { ok: true, activated: false, reason: "already-active" };
    }

    const { data: txList } = await supabaseAdmin
      .from("pix_transactions")
      .select("txid, plan_type, amount, status, created_at")
      .eq("user_id", data.userId)
      .order("created_at", { ascending: false })
      .limit(10);

    if (!txList || txList.length === 0) {
      return { ok: true, activated: false, reason: "no-transaction" };
    }

    // Varre todas as cobranças e ativa na primeira que estiver paga. Isso cobre
    // o caso de o usuário gerar mais de um QR Code (ex.: expirou o primeiro) e
    // ter pago a cobrança anterior à mais recente.
    //
    // IMPORTANTE: o prazo começa na DATA DA TRANSAÇÃO (created_at), não em
    // "agora". Assim, uma cobrança antiga já vencida (ex.: plano pago há 60
    // dias, depois gerou outra cobrança sem pagar) NÃO reativa o acesso de
    // graça. Somente cobranças pagas cuja vigência ainda esteja válida contam.
    let activatedTx: { txid: string; status?: string | null; plan_type?: string | null; amount?: number | null; created_at?: string | null } | null = null;
    let activatesAt: string | null = null;
    const now = Date.now();
    for (const tx of txList) {
      let finalStatus = tx.status;
      if (finalStatus !== "CONCLUIDA") {
        try {
          const { getPixChargeStatus } = await import("@/lib/efi-pay.server");
          // Timeout de 12s: consulta travada na Efí não pode segurar a
          // reconciliação (quem pagou ficava preso na tela da oferta).
          const remote = await Promise.race([
            getPixChargeStatus(tx.txid),
            new Promise<string>((_, reject) =>
              setTimeout(() => reject(new Error("timeout Efí 12s")), 12000)),
          ]);
          if (remote === "CONCLUIDA" || remote === "paid") {
            finalStatus = "CONCLUIDA";
          }
        } catch (efiErr) {
          console.warn("Falha ao consultar status EFI na reconciliação:", (efiErr as Error).message);
        }
      }
      if (finalStatus !== "CONCLUIDA") {
        continue;
      }

      const days = getPlanDays(tx.plan_type ?? "1_month", tx.amount ?? undefined);
      const base = tx.created_at ? new Date(tx.created_at) : new Date();
      const candidateExpiry = new Date(base);
      candidateExpiry.setDate(candidateExpiry.getDate() + days);
      if (candidateExpiry.getTime() <= now) {
        // Pagamento antigo já venceu — não conta para liberação.
        continue;
      }

      activatedTx = tx;
      activatesAt = candidateExpiry.toISOString();
      break;
    }

    if (!activatedTx) {
      return { ok: true, activated: false, reason: "not-paid" };
    }

    const { error: txErr } = await supabaseAdmin
      .from("pix_transactions")
      .update({ status: "CONCLUIDA", updated_at: new Date().toISOString() })
      .eq("user_id", data.userId)
      .eq("txid", activatedTx.txid);
    if (txErr) console.warn("Erro ao marcar transação como CONCLUIDA:", txErr.message);

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        status: "ativo",
        expires_at: activatesAt,
        access_reason: "pago",
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);

    // Boas-vindas: só quando esta reconciliação fez a transição real para
    // CONCLUIDA (se a cobrança já estava concluída, a mensagem já saiu).
    // Entitlements da oferta (kit/material/grupo) também por este caminho.
    try {
      const { registrarCompraOferta } = await import("@/lib/oferta-servidor.server");
      await registrarCompraOferta(data.userId, activatedTx.txid, activatedTx.plan_type ?? "6_months");
    } catch (err) { console.error("Entitlements na reconciliação:", err); }
    if (activatedTx.status !== "CONCLUIDA") {
      const { sendPixWelcomeForUser } = await import("@/lib/viperconnect");
      void sendPixWelcomeForUser(data.userId).catch(() => {});
    }

    // Adição automática ao grupo "Mão na Roda": o checkout confirma o
    // pagamento por aqui (polling na Efí) e o webhook nem sempre chega —
    // sem esta chamada, quem paga por este caminho nunca entra no grupo.
    // Idempotente (checa se já é participante) e nunca quebra a ativação.
    try {
      const { itensDoPlanType } = await import("@/lib/oferta-servidor.server");
      const itens = itensDoPlanType(activatedTx.plan_type);
      if (itens.includes("kit") || itens.includes("grupo")) {
        const { addBuyerToGroup } = await import("@/lib/viperconnect");
        void addBuyerToGroup(data.userId).catch(() => {});
      }
    } catch (err) {
      console.error("Grupo: falha na adição após pagamento (ativação segue):", err);
    }

    return { ok: true, activated: true, expiresAt: activatesAt };
  });

export type GroupMissingUser = { userId: string; name: string; phone: string; paidAt: string };

/**
 * Grupo "Mão na Roda": lista quem pagou nos últimos N dias (padrão 3) e
 * ainda não está no grupo. Só conta quem está com acesso ativo. Serve para
 * recuperar quem pagou antes da correção do polling — o webhook nem sempre
 * chega, e esse caminho não adicionava ninguém.
 */
export const listPaidNotInGroup = createServerFn({ method: "POST" })
  .inputValidator((d: { days?: number }) => d)
  .handler(async ({ data }) => {
    const days = Math.min(30, Math.max(1, Math.floor(data.days ?? 3)));
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: txs, error } = await supabaseAdmin
      .from("pix_transactions")
      .select("user_id, created_at")
      .eq("status", "CONCLUIDA")
      .gte("created_at", cutoff)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    // 1 cobrança por aluno (a mais recente).
    const latest = new Map<string, string>();
    for (const tx of txs ?? []) {
      if (tx.user_id && !latest.has(tx.user_id)) latest.set(tx.user_id, tx.created_at);
    }
    // Quem pagou é access_reason="pago": cobre o pagamento pelo site E o
    // "pago" manual (Pix por fora, sem cobrança no sistema). "Liberado"
    // (sorteio/trial) NÃO entra — fica só com o simulado.
    const { data: manualPaid } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("access_reason", "pago")
      .eq("status", "ativo")
      .gte("updated_at", cutoff);
    const ids = new Set<string>([...latest.keys(), ...(manualPaid ?? []).map((p) => p.id)]);
    if (ids.size === 0) return { totalPaid: 0, inGroup: 0, missing: [] as GroupMissingUser[] };
    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select("id, display_name, phone, status, expires_at, updated_at")
      .in("id", [...ids]);
    const now = Date.now();
    const paid = (profiles ?? []).filter((p) => {
      if (!p.phone?.trim()) return false;
      if (p.status !== "ativo") return false;
      if (p.expires_at && new Date(p.expires_at).getTime() <= now) return false;
      return true;
    });
    const { resolveGroupJid, listGroupParticipantPhones, normalizePhone } = await import("@/lib/viperconnect");
    const groupJid = await resolveGroupJid();
    if (!groupJid) {
      throw new Error("Grupo \"Mão na Roda\" não encontrado no WhatsApp — confira o nome do grupo ou configure o JID em system_settings (viperconnect_group_jid).");
    }
    const members = await listGroupParticipantPhones(groupJid);
    if (!members) {
      throw new Error("Não foi possível listar os participantes do grupo — as rotas de grupo exigem UNOAPI_META_GROUPS_ENABLED=true na instância.");
    }
    const isMember = (phone: string) => {
      if (members.has(phone)) return true;
      for (const m of members) {
        if (m.endsWith(phone) || phone.endsWith(m)) return true;
      }
      return false;
    };
    const missing: GroupMissingUser[] = [];
    let inGroup = 0;
    for (const p of paid) {
      const phone = normalizePhone(p.phone);
      if (isMember(phone)) {
        inGroup++;
        continue;
      }
      missing.push({ userId: p.id, name: p.display_name ?? p.id, phone, paidAt: latest.get(p.id) ?? p.updated_at ?? "" });
    }
    return { totalPaid: paid.length, inGroup, missing };
  });

/** Adiciona uma lista de alunos ao grupo "Mão na Roda" (mesma função do pagamento). */
export const addUsersToGroup = createServerFn({ method: "POST" })
  .inputValidator((d: { userIds: string[] }) => d)
  .handler(async ({ data }) => {
    const { addBuyerToGroup } = await import("@/lib/viperconnect");
    const results: { userId: string; result: string }[] = [];
    for (const userId of data.userIds ?? []) {
      const result = await addBuyerToGroup(userId);
      results.push({ userId, result });
    }
    return { results };
  });

export const registerPixPayment = createServerFn({ method: "POST" })  .inputValidator((d: { userId: string; amount?: number; planType?: string; expiresAt?: string | null }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getExpiryDate } = await import("@/lib/subscription");

    const planType = data.planType && ["1_month", "3_months", "6_months"].includes(data.planType) ? data.planType : "1_month";
    const amount = typeof data.amount === "number" && data.amount > 0 ? data.amount : 19.9;

    const expiresAt = data.expiresAt
      ? new Date(data.expiresAt).toISOString()
      : getExpiryDate(planType, amount).toISOString();

    const txid = `manual-${crypto.randomUUID()}`;

    const { error: txErr } = await inserirTransacaoPagamento(supabaseAdmin, {
        user_id: data.userId,
        txid,
        amount,
        plan_type: planType,
        status: "CONCLUIDA",
        pix_copia_e_cola: "baixa-manual",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, "manual");
    if (txErr) throw new Error("Erro ao registrar pagamento: " + txErr.message);

    const { error: profErr } = await supabaseAdmin
      .from("profiles")
      .update({
        status: "ativo",
        expires_at: expiresAt,
        access_reason: "pago",
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.userId);

    if (profErr) throw new Error("Erro ao ativar usuário: " + profErr.message);

    // Boas-vindas: baixa manual também é confirmação de pagamento.
    const { sendPixWelcomeForUser, addBuyerToGroup } = await import("@/lib/viperconnect");
    await sendPixWelcomeForUser(data.userId);

    // Grupo: baixa manual é pagamento — entra no grupo como qualquer pagante.
    try {
      await addBuyerToGroup(data.userId);
    } catch (err) {
      console.error("Baixa manual: falha ao adicionar ao grupo (acesso segue):", err);
    }

    return { ok: true, txid, expiresAt };
  });

export const checkLoginBlockSecure = createServerFn({ method: "POST" })
  .inputValidator((d: { input: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const query = aplicarFiltroLogin(supabaseAdmin.from("profiles").select("id, access_status"), data.input);

    const { data: profile } = await query.maybeSingle();
    if (!profile) return { blocked: false };

    const isBlocked = profile.access_status === "blocked";
    return { blocked: isBlocked };
  });

export const recordFailedLoginAttempt = createServerFn({ method: "POST" })
  .inputValidator((d: { input: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const query = aplicarFiltroLogin(supabaseAdmin.from("profiles").select("id"), data.input);

    const { data: profile } = await query.maybeSingle();
    if (!profile) return { success: false, attempts: 0, blocked: false };

    const newAttempts = 1;
    const isBlockedNow = false;

    await supabaseAdmin
      .from("profiles")
      .update({
        access_status: "active"
      })
      .eq("id", profile.id);

    return { success: true, attempts: newAttempts, blocked: isBlockedNow };
  });

export const releaseUserAccess = createServerFn({ method: "POST" })
  .inputValidator((d: { userId: string; reason?: string; expiresAt?: string | null }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getExpiryDate } = await import("@/lib/subscription");

    let expiresAt: string | null = null;

    if (data.expiresAt) {
      expiresAt = new Date(data.expiresAt).toISOString();
    } else {
      const { data: profile } = await supabaseAdmin
        .from("profiles")
        .select("status, expires_at")
        .eq("id", data.userId)
        .maybeSingle();

      if (profile?.status !== "ativo") {
        expiresAt = getExpiryDate("6_months").toISOString();
      } else if (profile.expires_at) {
        expiresAt = profile.expires_at;
      }
    }

    await travarGrupoPreTesteManual(supabaseAdmin, data.userId, data.reason);
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        access_status: "active",
        status: "ativo",
        expires_at: expiresAt,
        access_reason: data.reason ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.userId);

    if (error) throw new Error(error.message);

    return { success: true };
  });

export const resetFailedLoginAttempts = createServerFn({ method: "POST" })
  .inputValidator((d: { userId: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin
      .from("profiles")
      .update({
        access_status: "active"
      })
      .eq("id", data.userId);

    return { success: true };
  });

export const bulkReleaseUserAccess = createServerFn({ method: "POST" })
  .inputValidator((data: { userIds: string[]; reason?: string; expiresAt?: string | null }) => data)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getExpiryDate } = await import("@/lib/subscription");
    if (!data.userIds.length) throw new Error("Nenhum usuário selecionado.");

    const expiresAt = data.expiresAt
      ? new Date(data.expiresAt).toISOString()
      : getExpiryDate("6_months").toISOString();

    // Em massa também: ninguém pago é rebaixado e grupo/pré-teste
    // antigos de quem não pagou são apagados, um a um, antes de gravar.
    for (const userId of data.userIds) {
      await travarGrupoPreTesteManual(supabaseAdmin, userId, data.reason);
    }
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        access_status: "active",
        status: "ativo",
        expires_at: expiresAt,
        access_reason: data.reason ?? null,
        updated_at: new Date().toISOString(),
      })
      .in("id", data.userIds);

    if (error) throw new Error(error.message);
    return { ok: true, updated: data.userIds.length };
  });

export const bulkSetExpiry = createServerFn({ method: "POST" })
  .inputValidator((data: { userIds: string[]; expiresAt: string | null }) => data)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!data.userIds.length) throw new Error("Nenhum usuário selecionado.");

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        expires_at: data.expiresAt,
        status: "ativo",
        updated_at: new Date().toISOString(),
      })
      .in("id", data.userIds);

    if (error) throw new Error(error.message);
    return { ok: true, updated: data.userIds.length };
  });

export const bulkExpireUsers = createServerFn({ method: "POST" })
  .inputValidator((data: { userIds: string[] }) => data)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!data.userIds.length) throw new Error("Nenhum usuário selecionado.");

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        status: "pendente_pagamento",
        expires_at: null,
        access_reason: null,
        updated_at: new Date().toISOString(),
      })
      .in("id", data.userIds);

    if (error) throw new Error(error.message);
    return { ok: true, updated: data.userIds.length };
  });

export const bulkBlockUsers = createServerFn({ method: "POST" })
  .inputValidator((data: { userIds: string[] }) => data)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!data.userIds.length) throw new Error("Nenhum usuário selecionado.");

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ access_status: "blocked", updated_at: new Date().toISOString() })
      .in("id", data.userIds);

    if (error) throw new Error(error.message);
    return { ok: true, updated: data.userIds.length };
  });

export const bulkUnblockUsers = createServerFn({ method: "POST" })
  .inputValidator((data: { userIds: string[] }) => data)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!data.userIds.length) throw new Error("Nenhum usuário selecionado.");

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ access_status: "active", updated_at: new Date().toISOString() })
      .in("id", data.userIds);

    if (error) throw new Error(error.message);
    return { ok: true, updated: data.userIds.length };
  });

export const blockUser = createServerFn({ method: "POST" })
  .inputValidator((data: { userId: string }) => data)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ access_status: "blocked", updated_at: new Date().toISOString() })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const unblockUser = createServerFn({ method: "POST" })
  .inputValidator((data: { userId: string }) => data)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ access_status: "active", updated_at: new Date().toISOString() })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const bulkDeleteUsers = createServerFn({ method: "POST" })
  .inputValidator((data: { userIds: string[] }) => data)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!data.userIds.length) throw new Error("Nenhum usuário selecionado.");

    let deleted = 0;
    let lastError: string | null = null;
    for (const id of data.userIds) {
      try {
        await eraseUserEverywhere(supabaseAdmin, id);
        deleted++;
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Erro desconhecido";
      }
    }
    if (lastError) throw new Error("Alguns usuários falharam: " + lastError);
    return { ok: true, deleted };
  });

export const requestPasswordResetSecure = createServerFn({ method: "POST" })
  .inputValidator((d: { input: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendEmail } = await import("@/lib/mail.server");

    const inputClean = cleanEmail(data.input);

    const query = aplicarFiltroLogin(supabaseAdmin.from("profiles").select("id, email, display_name"), data.input);

    const { data: profile, error } = await query.maybeSingle();
    let prof = profile;
    if ((error || !prof) && inputClean.includes("@")) {
      const fb = await findProfileByEmailClean(supabaseAdmin, "id, email, display_name", inputClean);
      if (fb.data) prof = fb.data;
    }
    if (!prof) {
      throw new Error("Não encontramos nenhuma conta com o e-mail ou CPF informado.");
    }

    const email = prof.email;
    if (!email) {
      throw new Error("Esta conta não possui um e-mail cadastrado. Entre em contato com o suporte.");
    }

    // Generate random temporary password (troca obrigatória no 1º acesso)
    const tempPassword = generateTempPassword(8);
    await applyTempPassword(
      { id: prof.id, email: prof.email as string | null, display_name: (prof as any).display_name ?? null },
      tempPassword
    );

    // Send email with nodemailer
    await sendTempPasswordEmail(
      { email: prof.email as string, display_name: (prof as any).display_name ?? null },
      tempPassword
    );

    return { success: true };
  });

/** Gera senha temporária forte (padrão 8 caracteres alfanuméricos). */
function generateTempPassword(len = 8): string {
  const chars = "ABCDEFGHJKLMNOPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz0123456789";
  let s = "";
  for (let i = 0; i < len; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s;
}

/** Grava a temporária como senha atual e marca troca obrigatória no 1º acesso. */
async function applyTempPassword(
  profile: { id: string; email: string | null; display_name: string | null; cpf?: string | null; phone?: string | null },
  temp: string
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // 1. Login existe? Só atualiza a senha.
  try {
    const { data: existing } = await supabaseAdmin.auth.admin.getUserById(profile.id);
    if (existing?.user) {
      const { error: authErr } = await supabaseAdmin.auth.admin.updateUserById(profile.id, {
        password: temp,
      });
      if (authErr) throw new Error("Erro ao atualizar credenciais: " + authErr.message);
    } else {
      await createAuthForProfile(profile, temp);
    }
  } catch (err) {
    // getUserById lança "User not found" quando não há login — cria o acesso.
    if (err instanceof Error && /not found/i.test(err.message)) {
      await createAuthForProfile(profile, temp);
    } else {
      throw err instanceof Error ? err : new Error("Erro ao atualizar credenciais.");
    }
  }
  await supabaseAdmin
    .from("profiles")
    .update({ access_status: "active", needs_new_password: true })
    .eq("id", profile.id);
}

/**
 * Cria a conta de acesso (auth) para um perfil órfão (cadastro sem login —
 * comum em migrados), com o MESMO id, já com a temporária. Se o e-mail já
 * tiver outro login, usa esse login (a pessoa recadastrou).
 */
async function createAuthForProfile(
  profile: { id: string; email: string | null; display_name: string | null; cpf?: string | null; phone?: string | null },
  temp: string
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const loginEmail = cleanEmail(profile.email ?? "");
  if (!loginEmail) {
    throw new Error("Este cadastro não tem login nem e-mail — oriente a pessoa a criar a conta.");
  }
  const { error: createErr } = await supabaseAdmin.auth.admin.createUser({
    id: profile.id,
    email: loginEmail,
    password: temp,
    email_confirm: true,
    user_metadata: {
      display_name: profile.display_name,
      cpf: profile.cpf ?? null,
      phone: profile.phone ?? null,
    },
  });
  if (!createErr) return;
  // E-mail já tem outro login (pessoa recadastrou com outro id): usa ele.
  if (/already|exists|registered|duplicate/i.test(createErr.message)) {
    const other = await findAuthUserByEmail(loginEmail);
    if (other) {
      const { error: updErr } = await supabaseAdmin.auth.admin.updateUserById(other, {
        password: temp,
      });
      if (updErr) throw new Error("Erro ao atualizar credenciais: " + updErr.message);
      return;
    }
  }
  throw new Error("Erro ao criar acesso: " + createErr.message);
}

/** Localiza login pelo e-mail (a API admin só pagina — base pequena, ok). */
async function findAuthUserByEmail(email: string): Promise<string | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const want = cleanEmail(email);
  for (let page = 1; page <= 5; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error || !data?.users?.length) break;
    const hit = data.users.find((u) => cleanEmail(u.email ?? "") === want);
    if (hit) return hit.id;
    if (data.users.length < 1000) break;
  }
  return null;
}

/** E-mail com a senha temporária (mesmo layout do fluxo antigo). */
async function sendTempPasswordEmail(
  profile: { email: string; display_name: string | null },
  tempPassword: string
) {
  const { sendEmail } = await import("@/lib/mail.server");
  const loginEmail = cleanEmail(profile.email);
  const htmlContent = `
      <div style="font-family: sans-serif; max-width: 500px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
        <h2 style="color: #2563eb; margin-top: 0;">Recuperação de Senha — CNH Fora da Caixinha</h2>
        <p>Olá, <strong>${profile.display_name || "Estudante"}</strong>! Tudo bem?</p>
        <p>Recebemos uma solicitação de redefinição de senha para sua conta.</p>
        <p>Segue seus dados de acesso temporário:</p>
        <div style="background: #f1f5f9; padding: 12px; font-size: 14px; border-radius: 6px; margin: 18px 0; border: 1px dashed #cbd5e1; color: #0f172a;">
          <p style="margin: 4px 0;">👤 <strong>Usuário:</strong> seu CPF ou e-mail cadastrado (${loginEmail})</p>
          <p style="margin: 4px 0; font-size: 18px; font-family: monospace; font-weight: bold; letter-spacing: 1px;">🔒 Senha: ${tempPassword}</p>
        </div>
        <p style="color: #64748b; font-size: 12px;">💡 Por segurança, você deverá cadastrar uma nova senha de sua escolha assim que fizer login.</p>
        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <p style="font-size: 11px; color: #94a3b8; margin-bottom: 0;">Se você não solicitou essa alteração, altere sua senha imediatamente.</p>
      </div>
    `;

    await sendEmail({
      to: loginEmail,
      subject: "Sua senha temporária — CNH Fora da Caixinha",
      html: htmlContent,
    });
}

/** WhatsApp com a temporária (template reset, com {senha} e {email}). Retorna se enviou. */
async function sendTempPasswordWhatsApp(
  profile: { phone: string | null; display_name: string | null; email?: string | null },
  temp: string,
  force: boolean,
  session?: string
): Promise<boolean> {
  if (!profile.phone) return false;
  try {
    const { sendWaTemplate } = await import("@/lib/viperconnect");
    const r = await sendWaTemplate(profile.phone, profile.display_name || "aluno(a)", "reset", {
      vars: { senha: temp, email: cleanEmail(profile.email ?? "") },
      force,
      session,
    });
    return r.sent;
  } catch (err) {
    console.error("Falha ao enviar temporária no WhatsApp:", err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * Admin: pesquisa usuários por e-mail, nome, telefone ou CPF (só admin).
 * Busca parcial (contém), limitada aos 8 primeiros.
 */
export const searchProfilesAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { q: string }) => d)
  .handler(async ({ data, context }) => {
    await requireAdminUserId(context);
    const q = (data.q || "").trim();
    if (q.length < 2) return [];
    const digits = q.replace(/\D/g, "");
    const soNumero = !/[a-z]/i.test(q) && digits.length >= 3;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Telefone gravado pode estar formatado "(31) 99177-7947" ou com 55, e a
    // busca pode vir só dígitos, com 55, parênteses, espaço e traço. O ilike
    // direto não casa formatado com só dígitos (e parênteses/vírgula quebram
    // a sintaxe do .or). Padrão com % entre os dígitos casa qualquer máscara;
    // a conferência final abaixo, só dígitos dos dois lados, tira falso positivo.
    const variantes = (d: string): string[] => {
      const semPais =
        (d.length === 12 || d.length === 13) && d.startsWith("55") ? d.slice(2) : d;
      const v = new Set([d, semPais]);
      if (semPais.length === 11 && semPais[2] === "9") {
        v.add(semPais.slice(0, 2) + semPais.slice(3));
      }
      return [...v].filter((x) => x.length >= 3);
    };
    const padraoDigitos = (d: string) => `%${d.split("").join("%")}%`;
    const telefoneCasa = (phone: string | null): boolean => {
      if (!phone) return false;
      const gravado = variantes(phone.replace(/\D/g, ""));
      return variantes(digits).some((buscado) =>
        gravado.some((g) => g.includes(buscado) || (g.length >= 8 && buscado.endsWith(g))),
      );
    };
    // Vírgula/parênteses na busca quebram o .or do PostgREST: tira da parte texto.
    const qTexto = q.replace(/[,()]/g, " ").replace(/\s+/g, " ").trim();
    const ors = soNumero
      ? [
          ...variantes(digits).map((v) => `phone.ilike.${padraoDigitos(v)}`),
          `cpf.ilike.${padraoDigitos(digits)}`,
        ]
      : [
          `display_name.ilike.%${qTexto}%`,
          `email.ilike.%${qTexto}%`,
          `phone.ilike.%${qTexto}%`,
          `cpf.ilike.%${qTexto}%`,
          ...(digits.length >= 3
            ? variantes(digits).map((v) => `phone.ilike.${padraoDigitos(v)}`)
            : []),
        ];
    const { data: rows, error } = await supabaseAdmin
      .from("profiles")
      .select("id, display_name, email, cpf, phone")
      .or(ors.join(","))
      .limit(soNumero ? 200 : 8);
    if (error) throw new Error(error.message);
    const filtradas = soNumero
      ? (rows ?? []).filter(
          (r: any) =>
            telefoneCasa(r.phone ?? null) ||
            (r.cpf ?? "").replace(/\D/g, "").includes(digits),
        )
      : (rows ?? []);
    return filtradas.slice(0, 8).map((r: any) => ({
      id: r.id as string,
      display_name: (r.display_name ?? null) as string | null,
      email: (r.email ?? null) as string | null,
      cpf: (r.cpf ?? null) as string | null,
      phone: (r.phone ?? null) as string | null,
    }));
  });

/*
 * ═══════════════════════════════════════════════════════════════════════════
 * 2ª OPÇÃO FUTURA (desativada por enquanto — NÃO apagar)
 * Verificação tripla de identidade (e-mail + CPF + telefone) para o resgate
 * de senha. Ideia: oferecer como alternativa caso a pessoa marque que NÃO
 * recebeu a mensagem no WhatsApp. Para reativar, basta descomentar o bloco
 * abaixo e voltar a chamá-lo no diálogo "Esqueci minha senha" (auth.tsx).
 * ═══════════════════════════════════════════════════════════════════════════
 *
// Só dígitos (CPF/telefone podem estar salvos com ou sem máscara).
function onlyDigits(v: string | null | undefined): string {
  return (v ?? "").replace(/\D/g, "");
}

// Confere a identidade para recuperação de senha: e-mail + CPF + telefone
// precisam pertencer à MESMA conta. Erro sempre genérico (não revela qual
// campo errou nem se o e-mail existe).
async function findProfileForRecovery(email: string, cpf: string, phone: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const emailClean = email.trim().toLowerCase();
  const cpfD = onlyDigits(cpf);
  const phoneD = onlyDigits(phone);
  if (!emailClean || cpfD.length !== 11 || phoneD.length < 10) {
    throw new Error("Os dados não conferem. Verifique e tente novamente.");
  }
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("id, email, display_name, cpf, phone")
    .eq("email", emailClean)
    .maybeSingle();
  if (!profile || onlyDigits(profile.cpf) !== cpfD || onlyDigits(profile.phone) !== phoneD) {
    throw new Error("Os dados não conferem. Verifique e tente novamente.");
  }
  return profile;
}

export const verifyRecoveryIdentitySecure = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string; cpf: string; phone: string }) => d)
  .handler(async ({ data }) => {
    await findProfileForRecovery(data.email, data.cpf, data.phone);
    return { ok: true };
  });

export const resetPasswordWithIdentitySecure = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string; cpf: string; phone: string; newPassword: string }) => {
    if (!d.newPassword || d.newPassword.length < 6 || d.newPassword.length > 72) {
      throw new Error("A senha deve ter pelo menos 6 caracteres.");
    }
    return d;
  })
  .handler(async ({ data }) => {
    // Revalida tudo aqui (a troca nunca confia só na etapa anterior).
    const profile = await findProfileForRecovery(data.email, data.cpf, data.phone);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: authErr } = await supabaseAdmin.auth.admin.updateUserById(profile.id, {
      password: data.newPassword,
    });
    if (authErr) throw new Error("Erro ao atualizar credenciais: " + authErr.message);
    // Desbloqueia e limpa pendências de primeiro acesso
    await supabaseAdmin
      .from("profiles")
      .update({ access_status: "active", needs_new_password: false, is_first_access: false })
      .eq("id", profile.id);
    return { ok: true };
  });

 * FIM DA 2ª OPÇÃO FUTURA — fim do bloco comentado.
 */

/**
 * Autoatendimento (fluxo atual): só o e-mail. Gera temporária, salva no
 * banco e manda no WhatsApp do cadastro (fallback: e-mail). A pessoa entra
 * com a temporária e troca no 1º acesso. Retorna o final do telefone para
 * exibir na confirmação ("enviada para o final 1234").
 */
export const requestPasswordResetWhatsApp = createServerFn({ method: "POST" })
  // Um dado só: e-mail OU WhatsApp. { email } antigo segue aceito.
  .inputValidator((d: { identificador?: string; email?: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const identificador = (data.identificador ?? data.email ?? "").trim();
    if (!identificador) throw new Error("Informe seu e-mail ou seu WhatsApp com DDD.");
    const profile = await perfilParaResgate(supabaseAdmin, identificador);
    if (!profile) {
      throw new Error("Não encontramos nenhuma conta com este e-mail ou WhatsApp.");
    }
    const temp = generateTempPassword(8);
    await applyTempPassword(
      {
        id: profile.id,
        email: (profile as any).email as string | null,
        display_name: (profile as any).display_name ?? null,
        cpf: (profile as any).cpf ?? null,
        phone: (profile as any).phone ?? null,
      },
      temp
    );
    const phoneDigits = ((profile as any).phone ?? "").replace(/\D/g, "");
    const phoneTail = phoneDigits.slice(-4);
    const sentWa = await sendTempPasswordWhatsApp(
      { phone: profile.phone, display_name: (profile as any).display_name ?? null, email: (profile as any).email ?? null },
      temp,
      false
    );
    if (sentWa) return { ok: true, channel: "whatsapp" as const, phoneTail };
    const email = (profile as any).email as string | null;
    if (email) {
      await sendTempPasswordEmail(
        { email, display_name: (profile as any).display_name ?? null },
        temp
      );
      return { ok: true, channel: "email" as const, phoneTail };
    }
    throw new Error("Não foi possível enviar a nova senha. Fale com o suporte.");
  });

/**
 * Admin: pesquisa o usuário e envia reset — gera temporária, salva no banco
 * e manda no WhatsApp (ação explícita ignora o liga/desliga do template;
 * fallback: e-mail). Troca obrigatória no 1º acesso.
 */
export const adminSendPasswordReset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; sessionPhone?: string }) => d)
  .handler(async ({ data, context }) => {
    await requireAdminUserId(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id, email, display_name, phone")
      .eq("id", data.userId)
      .maybeSingle();
    if (!profile) throw new Error("Usuário não encontrado.");
    // Autocorrige linha salva com prefixo https:// (dado sujo antigo)
    const storedEmail = (profile as any).email as string | null;
    const loginEmail = storedEmail ? cleanEmail(storedEmail) : null;
    if (storedEmail && loginEmail && storedEmail !== loginEmail) {
      await supabaseAdmin.from("profiles").update({ email: loginEmail }).eq("id", profile.id);
      try {
        await supabaseAdmin.auth.admin.updateUserById(profile.id, { email: loginEmail, email_confirm: true });
      } catch {
        /* login pode não existir ainda — applyTempPassword cria */
      }
    }
    const temp = generateTempPassword(8);
    await applyTempPassword(
      {
        id: profile.id,
        email: loginEmail,
        display_name: (profile as any).display_name ?? null,
        phone: (profile as any).phone ?? null,
      },
      temp
    );
    const sentWa = await sendTempPasswordWhatsApp(
      { phone: (profile as any).phone ?? null, display_name: (profile as any).display_name ?? null, email: loginEmail },
      temp,
      true,
      data.sessionPhone || undefined
    );
    if (sentWa) return { ok: true, channel: "whatsapp" as const };
    if (loginEmail) {
      await sendTempPasswordEmail(
        { email: loginEmail, display_name: (profile as any).display_name ?? null },
        temp
      );
      return { ok: true, channel: "email" as const };
    }
    throw new Error("Usuário sem WhatsApp nem e-mail para envio.");
  });

/**
 * Resgate de senha por código. A pessoa informa UM dado só — e-mail OU
 * WhatsApp cadastrado, nunca os dois — e o código vai para o WhatsApp do
 * cadastro (ou para o e-mail, se não houver WhatsApp ou o envio falhar).
 * Saber o dado sozinho nunca libera: só troca a senha quem digitar o
 * código recebido. Resposta do pedido é genérica (não revela se o
 * cadastro existe). Requer a tabela password_rescue_codes.
 */
const RESGATE_MSG_GENERICA =
  "Se o e-mail ou o WhatsApp conferir com o cadastro, enviamos um código para o WhatsApp cadastrado (ou para o e-mail, se não houver WhatsApp). Ele vale por 10 minutos.";

async function hashCodigoResgate(userId: string, codigo: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${userId}:${codigo}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function gerarCodigoResgate(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(n).padStart(6, "0");
}

const COLUNAS_RESGATE = "id, email, display_name, cpf, phone";

/**
 * Acha a conta por UM dado só: e-mail OU WhatsApp.
 * Telefone salvo pode estar formatado, com 55 ou sem o nono dígito: o
 * padrão com % entre os dígitos casa qualquer máscara e a conferência
 * final (telefonesBatem) tira falso positivo. Se o mesmo WhatsApp estiver
 * em mais de uma conta, não escolhe no escuro: retorna null (resposta
 * genérica) para nunca mandar código da conta errada.
 */
async function perfilParaResgate(supabaseAdmin: any, identificadorRaw: string) {
  const id = classificarIdentificadorResgate(identificadorRaw);
  if (id.tipo === "email") {
    const { data: profile } = await findProfileByEmailClean(
      supabaseAdmin,
      COLUNAS_RESGATE,
      id.email,
    );
    return profile ?? null;
  }
  if (id.tipo !== "telefone") return null;
  const variantes = new Set([id.telefone]);
  if (id.telefone.length === 11 && id.telefone[2] === "9") {
    variantes.add(id.telefone.slice(0, 2) + id.telefone.slice(3));
  }
  if (id.telefone.length === 10) {
    variantes.add(id.telefone.slice(0, 2) + "9" + id.telefone.slice(2));
  }
  const achados = new Map<string, any>();
  for (const v of variantes) {
    const padrao = "%" + v.split("").join("%") + "%";
    const { data: rows } = await supabaseAdmin
      .from("profiles")
      .select(COLUNAS_RESGATE)
      .ilike("phone", padrao)
      .limit(20);
    for (const row of rows ?? []) {
      if (telefonesBatem((row as any).phone, id.telefone)) achados.set(row.id, row);
    }
  }
  return achados.size === 1 ? [...achados.values()][0] : null;
}

/** E-mail com o código de resgate (quando não há WhatsApp ou ele falha). */
async function sendRescueCodeEmail(
  profile: { email: string; display_name: string | null },
  codigo: string,
): Promise<boolean> {
  try {
    const { sendEmail } = await import("@/lib/mail.server");
    await sendEmail({
      to: cleanEmail(profile.email),
      subject: "Seu código para resgatar a senha — CNH Fora da Caixinha",
      html: `
      <div style="font-family: sans-serif; max-width: 500px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
        <h2 style="color: #db2777; margin-top: 0;">Resgatar senha — CNH Fora da Caixinha</h2>
        <p>Olá, <strong>${profile.display_name || "Estudante"}</strong>!</p>
        <p>Seu código para criar uma senha nova é:</p>
        <p style="font-size: 28px; font-family: monospace; font-weight: bold; letter-spacing: 6px; text-align: center;">${codigo}</p>
        <p style="color: #64748b; font-size: 12px;">Ele vale por ${RESGATE_CODIGO_VALIDADE_MIN} minutos. Não compartilhe com ninguém. Se você não pediu, ignore este e-mail.</p>
      </div>`,
    });
    return true;
  } catch (err) {
    console.error("Falha ao enviar código de resgate por e-mail:", err instanceof Error ? err.message : err);
    return false;
  }
}

async function garantirTabelaResgate(supabaseAdmin: any) {
  const { error } = await supabaseAdmin.from("password_rescue_codes").select("id").limit(1);
  if (error) {
    throw new Error(
      "O resgate por código ainda não foi ativado no banco de dados. Fale com o suporte para resetar sua senha.",
    );
  }
}

export const requestPasswordRescueCode = createServerFn({ method: "POST" })
  // Um dado só: e-mail OU WhatsApp. { email, phone } antigo: usa o que vier.
  .inputValidator((d: { identificador?: string; email?: string; phone?: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await garantirTabelaResgate(supabaseAdmin);
    const profile = await perfilParaResgate(
      supabaseAdmin,
      data.identificador ?? data.email ?? data.phone ?? "",
    );
    if (!profile) return { ok: true, message: RESGATE_MSG_GENERICA };

    const desde = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data: recentes } = await supabaseAdmin
      .from("password_rescue_codes")
      .select("created_at")
      .eq("user_id", profile.id)
      .gte("created_at", desde)
      .order("created_at", { ascending: false });
    const envios = (recentes ?? []).map((r: any) => new Date(r.created_at));
    if (!podeEnviarCodigo(envios)) return { ok: true, message: RESGATE_MSG_GENERICA };

    const codigo = gerarCodigoResgate();
    const agora = new Date();
    // Invalida códigos anteriores ainda abertos: só o último vale.
    await supabaseAdmin
      .from("password_rescue_codes")
      .update({ used_at: agora.toISOString() })
      .eq("user_id", profile.id)
      .is("used_at", null);
    const { data: row, error: insertError } = await supabaseAdmin
      .from("password_rescue_codes")
      .insert({
        user_id: profile.id,
        code_hash: await hashCodigoResgate(profile.id, codigo),
        expires_at: new Date(agora.getTime() + RESGATE_CODIGO_VALIDADE_MIN * 60 * 1000).toISOString(),
      })
      .select("id")
      .single();
    if (insertError) throw new Error("Não foi possível gerar o código agora. Tente novamente ou fale com o suporte.");

    let enviado = false;
    if ((profile as any).phone) {
      const { sendWhatsAppSequence } = await import("@/lib/viperconnect");
      const envio = await sendWhatsAppSequence({
        to: (profile as any).phone,
        name: (profile as any).display_name || "aluno(a)",
        delaySec: 0,
        body:
          `Olá {nome}! 🔑 Seu código para resgatar a senha da CNH Fora da Caixinha é: *${codigo}*\n` +
          `Ele vale por ${RESGATE_CODIGO_VALIDADE_MIN} minutos. Não compartilhe com ninguém.\n` +
          `Depois de criar a senha nova, seu login é: usuário = CPF ou e-mail cadastrado, senha = a que você criou.`,
      });
      enviado = envio.sent;
    }
    if (!enviado && (profile as any).email) {
      enviado = await sendRescueCodeEmail(
        { email: (profile as any).email, display_name: (profile as any).display_name ?? null },
        codigo,
      );
    }
    if (!enviado) {
      await supabaseAdmin.from("password_rescue_codes").update({ used_at: new Date().toISOString() }).eq("id", row.id);
      throw new Error("Não foi possível enviar o código agora. Tente novamente em alguns minutos ou fale com o suporte.");
    }
    return { ok: true, message: RESGATE_MSG_GENERICA };
  });

export const confirmPasswordRescueCode = createServerFn({ method: "POST" })
  .inputValidator((d: { identificador?: string; email?: string; phone?: string; code: string; newPassword: string }) => {
    if (!d.newPassword || d.newPassword.length < 6 || d.newPassword.length > 72) {
      throw new Error("A senha nova deve ter pelo menos 6 caracteres.");
    }
    return d;
  })
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await garantirTabelaResgate(supabaseAdmin);
    const generico = "Código inválido ou vencido. Peça um novo código e tente de novo.";
    const profile = await perfilParaResgate(
      supabaseAdmin,
      data.identificador ?? data.email ?? data.phone ?? "",
    );
    if (!profile) throw new Error(generico);

    const { data: row } = await supabaseAdmin
      .from("password_rescue_codes")
      .select("id, code_hash, expires_at, attempts, used_at")
      .eq("user_id", profile.id)
      .is("used_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (estadoCodigo(row) !== "ok") throw new Error(generico);

    const codigo = (data.code ?? "").replace(/\D/g, "");
    const hash = await hashCodigoResgate(profile.id, codigo);
    if (codigo.length !== 6 || hash !== row.code_hash) {
      await supabaseAdmin
        .from("password_rescue_codes")
        .update({ attempts: (row.attempts ?? 0) + 1 })
        .eq("id", row.id);
      throw new Error(generico);
    }

    // Código certo: só agora troca a senha (cria o login se for perfil órfão).
    try {
      const { data: existing } = await supabaseAdmin.auth.admin.getUserById(profile.id);
      if (existing?.user) {
        const { error: authErr } = await supabaseAdmin.auth.admin.updateUserById(profile.id, {
          password: data.newPassword,
        });
        if (authErr) throw new Error(authErr.message);
      } else {
        await createAuthForProfile(
          {
            id: profile.id,
            email: (profile as any).email ?? null,
            display_name: (profile as any).display_name ?? null,
            cpf: (profile as any).cpf ?? null,
            phone: (profile as any).phone ?? null,
          },
          data.newPassword,
        );
      }
    } catch (err) {
      if (err instanceof Error && /not found/i.test(err.message)) {
        await createAuthForProfile(
          {
            id: profile.id,
            email: (profile as any).email ?? null,
            display_name: (profile as any).display_name ?? null,
            cpf: (profile as any).cpf ?? null,
            phone: (profile as any).phone ?? null,
          },
          data.newPassword,
        );
      } else {
        throw new Error("Não foi possível trocar a senha agora. Tente novamente ou fale com o suporte.");
      }
    }
    await supabaseAdmin.from("password_rescue_codes").update({ used_at: new Date().toISOString() }).eq("id", row.id);
    await supabaseAdmin
      .from("profiles")
      .update({ access_status: "active", needs_new_password: false, is_first_access: false })
      .eq("id", profile.id);
    return { ok: true };
  });

function pagesPerReadingBlock(v: string | undefined): number {
  switch (v) {
    case "raramente":
    case "lento":
      return 1.5;
    case "as_vezes":
    case "normal":
      return 3;
    case "frequentemente":
    case "rapido":
      return 4.5;
    default:
      return 3;
  }
}

export const gerarCronograma = createServerFn({ method: "POST" })
  .inputValidator((d: { userId: string }) => d)
  .handler(async ({ data }) => {
    const { supabase, supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Verify user exists
    const { data: userProfile, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", data.userId)
      .maybeSingle();

    if (profileError || !userProfile) {
      throw new Error("Usuário não encontrado");
    }

    // Buscar configuração de estudo do usuário
    const { data: config, error: configError } = await supabase
      .from("estudo_config")
      .select("*")
      .eq("user_id", data.userId)
      .maybeSingle();

    if (configError) {
      throw new Error("Erro ao buscar configuração de estudo: " + configError.message);
    }

    // Se não existir configuração, criar default
    let studyConfig = config;
    if (!studyConfig) {
      const today = new Date();
      const provaDate = new Date(today.getFullYear(), 5, 15); // Example: June 15 exam date
      const daysUntilProva = Math.max(1, Math.ceil((provaDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)));

      const defaultTempoDiario = 60; // 1 hour default
      const defaultRitmo = "normal" as const;

      // Calculate reading speed based on habit/ritmo
      const pagesPer15min = pagesPerReadingBlock(defaultRitmo);

      // Total pages = 91 (base book)
      const totalPaginas = 91;
      
      // Check intensive mode condition: total_paginas / dias_ate_prova > 30
      const pagesPerDayNeeded = totalPaginas / daysUntilProva;
      const modoIntensivo = pagesPerDayNeeded > 30;

      // Calculate daily schedule based on mode
      const diasSemana: string[] = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];

      // Generate cronograma_dias
      const cronogramaDatas: any[] = [];
      let paginaAtual = 1;
      let diaAtual = 1;

      for (let d = 0; d < daysUntilProva; d++) {
        const data = new Date();
        data.setDate(today.getDate() + d);
        const dataFormatada = data.toISOString().split('T')[0];

        let paginasHoje = 0;
        let simuladosMeta = 1;
        let tempoLeitura = defaultTempoDiario;
        let tempoSimulado = 30;

        if (modoIntensivo && d < daysUntilProva * 0.6) {
          // First 60% in intensive mode: focus on essentials + 80% time to simulados
          tempoSimulado = 40; // more time for simulados
          tempoLeitura = defaultTempoDiario - tempoSimulado;
          // Essential reading only: Placas, Sinalização, Infrações (~20 pages total)
          const paginasEssenciais = 20;
          paginasHoje = Math.min(paginasEssenciais / diasSemana.length, 3); // limit per day
          simuladosMeta = 2; // 2 simulados in intensive mode
        } else {
          // Normal mode
          const pagesRemaining = totalPaginas - paginaAtual;
          const daysRemaining = daysUntilProva - d;
          const pagesNeededPerDay = pagesRemaining / daysRemaining;

          if (pagesNeededPerDay > 30) {
            // Switch to intensive mid-way
            // modoIntensivo already set above
          }

          // Calculate reading based on habit/ritmo
          const ritmoAtual = studyConfig?.reading_habit || "normal";
          const pagesPerBlock = pagesPerReadingBlock(ritmoAtual);

          // Blocks of 15min in tempoLeitura minutes
          const blocks = Math.floor(tempoLeitura / 15);
          paginasHoje = Math.max(1, Math.min(blocks * pagesPerBlock, pagesNeededPerDay));
          simuladosMeta = 1;
        }

        // Ensure at least 30 min for simulado
        if (tempoLeitura < 30) {
          tempoSimulado = tempoLeitura;
          tempoLeitura = 0;
        } else {
          tempoSimulado = 30;
          tempoLeitura -= 30;
        }

        // Cap pages at remaining
        paginasHoje = Math.min(paginasHoje, Math.max(1, Math.ceil((totalPaginas - paginaAtual) / Math.max(1, daysUntilProva - d))));

        paginaAtual += paginasHoje >= 1 ? paginasHoje : 1;

        cronogramaDatas.push({
          user_id: data.userId,
          dia_numero: diaAtual,
          data_agendada: dataFormatada,
          paginas_leitura: `Pág ${paginaAtual - paginasHoje + 1} a ${paginaAtual}`,
          qtd_simulados_meta: simuladosMeta,
          concluido: false
        });

        diaAtual++;
      }

      // Save configuration
      const { error: insertError } = await supabase
        .from("estudo_config")
        .insert({
          user_id: data.userId,
          exam_date: provaDate,
          no_exam_date: false,
          days_of_week: diasSemana,
          daily_time: defaultTempoDiario,
          reading_habit: defaultRitmo,
          is_intensive_mode: modoIntensivo,
          updated_at: new Date().toISOString()
        });

      if (insertError) {
        throw new Error("Erro ao salvar configuração: " + insertError.message);
      }

      studyConfig = await supabase
        .from("estudo_config")
        .select("*")
        .eq("user_id", data.userId)
        .maybeSingle();
    }

    // Now generate or update the cronograma_dias for this user
    // First, check existing cronograma
    const { data: existingCronograma, error: cronError } = await supabase
      .from("cronograma_dias")
      .select("*")
      .eq("user_id", data.userId);

    if (cronError) {
      throw new Error("Erro ao buscar cronograma existente: " + cronError.message);
    }

    // If already has cronograma, don't overwrite
    if (existingCronograma && existingCronograma.length > 0) {
      return { 
        success: true, 
        message: "Cronograma já existe",
        is_intensive_mode: studyConfig?.is_intensive_mode || false,
        config: studyConfig
      };
    }

    // Insert generated cronograma
    if (studyConfig && studyConfig.id) {
      // Delete existing to regenerate
      await supabase
        .from("cronograma_dias")
        .delete()
        .eq("user_id", data.userId);

      // Re-generate using study config values
      const tempoDiario = studyConfig.daily_time || 60;
      const ritmo = studyConfig.reading_habit || "normal";
      const modoIntensivo = studyConfig.is_intensive_mode || false;
      const dataProva = studyConfig.exam_date ? new Date(studyConfig.exam_date) : new Date();
      const daysUntilProva = Math.max(1, Math.ceil((dataProva.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)));

      const totalPaginas = 91;
      const diasSemana = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];

      const cronogramaDatas: any[] = [];
      let paginaAtual = 1;
      let diaAtual = 1;

      for (let d = 0; d < daysUntilProva; d++) {
        const data = new Date();
        data.setDate(new Date().getDate() + d);
        const dataFormatada = data.toISOString().split('T')[0];

        let paginasHoje = 0;
        let simuladosMeta = 1;
        let tempoLeitura = tempoDiario;
        let tempoSimulado = 30;

        if (modoIntensivo) {
          // Intensive mode: 80% time for simulados, essential reading only
          tempoSimulado = Math.max(30, tempoDiario * 0.8);
          tempoLeitura = tempoDiario - tempoSimulado;
          // Essential: Placas, Sinalização, Infrações ~20 pages total, distributed
          const paginasEssenciais = 20;
          const remainingPages = totalPaginas - paginaAtual;
          paginasHoje = Math.min(Math.ceil(remainingPages / daysUntilProva), 3);
          simuladosMeta = 2;
        } else {
          // Normal mode
          const pagesPerBlock = pagesPerReadingBlock(ritmo);

          const blocks = Math.floor(tempoLeitura / 15);
          paginasHoje = blocks * pagesPerBlock;
          if (paginasHoje > totalPaginas - paginaAtual) {
            paginasHoje = totalPaginas - paginaAtual;
          }
          if (paginasHoje < 1) paginasHoje = 1;
        }

        // Ensure minimum 30min for simulado
        if (tempoLeitura < 30) {
          tempoSimulado = tempoLeitura;
          tempoLeitura = 0;
          paginasHoje = 0;
        } else {
          tempoSimulado = 30;
          tempoLeitura -= 30;
        }

        // Cap at remaining pages
        const remainingPages = totalPaginas - paginaAtual;
        paginasHoje = Math.min(paginasHoje, Math.max(1, remainingPages));

        paginaAtual += paginasHoje;

        cronogramaDatas.push({
          user_id: data.userId,
          dia_numero: diaAtual,
          data_agendada: dataFormatada,
          paginas_leitura: `Pág ${paginaAtual - paginasHoje} a ${paginaAtual}`,
          qtd_simulados_meta: simuladosMeta,
          concluido: false
        });

        diaAtual++;
      }

      // Insert all days
      const { error: insertError } = await supabase
        .from("cronograma_dias")
        .insert(cronogramaDatas);

      if (insertError) {
        throw new Error("Erro ao gerar cronograma: " + insertError.message);
      }
    }

    return { 
      success: true, 
      message: "Cronograma gerado com sucesso",
      is_intensive_mode: studyConfig?.is_intensive_mode || false,
      config: studyConfig
    };
  });

export const calcularRankingDiario = createServerFn({ method: "POST" })
  .inputValidator((d: { userId: string; data: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    
    const targetDate = new Date(data.targetDate).toISOString().split('T')[0];
    
    // Get all simulados completed by users on that date
    // We need to query the simulados table or historical data
    // For now, calculate based on historico_ranking and existing data
    
    // Get ranking for the specific date
    const { data: ranking, error: rankingError } = await supabaseAdmin
      .from("historico_ranking")
      .select("*")
      .eq("data", targetDate)
      .order("pontuacao_dia", { ascending: false });

    if (rankingError) {
      throw new Error("Erro ao calcular ranking: " + rankingError.message);
    }

    // If no ranking exists for this date, calculate from simulados
    if (!ranking || ranking.length === 0) {
      // Calculate from simulados data - we need to get simulados completed today
      // This is a simplified version - real implementation would query question attempts
      const { data: todayRanking, error: calcError } = await supabaseAdmin
        .from("historico_ranking")
        .select("*")
        .gt("data", "2020-01-01") // fallback
        .limit(10);

      if (calcError) {
        throw new Error("Erro ao calcular ranking: " + calcError.message);
      }
      return { ranking: todayRanking || [], calculated: false };
    }

    return { ranking, calculated: true };
  });

// Helper function to check if user has cronograma
async function userHasCronograma(userId: string, supabase: any): Promise<boolean> {
  const { data: cronograma, error } = await supabase
    .from("cronograma_dias")
    .select("id", { count: exact, head: true })
    .eq("user_id", userId);
  
  if (error) return false;
  return (cronograma || 0) > 0;
}

export const gerarTextoRankingWhatsApp = createServerFn({ method: "POST" })
  .inputValidator((d: { data: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    
    const targetDate = data.data ? new Date(data.data).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
    
    // Get top 3 users by score for that date
    const { data: ranking, error: rankingError } = await supabaseAdmin
      .from("historico_ranking")
      .select("user_id, pontuacao_dia, simulados_aprovados_hoje, simulados_gabaritados_hoje")
      .eq("data", targetDate)
      .order("pontuacao_dia", { ascending: false })
      .limit(3);

    if (rankingError) {
      throw new Error("Erro ao gerar ranking: " + rankingError.message);
    }

    if (!ranking || ranking.length === 0) {
      return { texto: "Nenhum dado de ranking disponível para este dia.", copia: false };
    }

    // Get user profiles for display names
    const userIds = ranking.map(r => r.user_id);
    const { data: profiles, error: profilesError } = await supabaseAdmin
      .from("profiles")
      .select("id, display_name")
      .in("id", userIds);

    if (profilesError) {
      throw new Error("Erro ao buscar perfis: " + profilesError.message);
    }

    const profileMap = new Map();
    profiles?.forEach(p => profileMap.set(p.id, p.display_name));

    // Generate formatted text
    let texto = "🏆 *Ranking do Dia* 🏆\n\n";
    
    ranking.forEach((item, index) => {
      const name = profileMap.get(item.user_id) || "Usuário";
      const score = item.pontuacao_dia || 0;
      const aprovados = item.simulados_aprovados_hoje || 0;
      const gabaritados = item.simulados_gabaritados_hoje || 0;
      
      let emoji = "🥉";
      if (index === 0) emoji = "🥇";
      else if (index === 1) emoji = "🥈";
      
      texto += `${emoji} *${index + 1}. ${name}*\n`;
      texto += `   Pontuação: *${score} pts*\n`;
      texto += `   Aprovados (>=80%): *${aprovados}*\n`;
      texto += `   Gabaritados (100%): *${gabaritados}*\n\n`;
    });

    texto += "---\n";
    texto += "📊 Dados gerados automaticamente pela CNH Fora da Caixinha";
    texto += "\n#Detran #Estudos #Cronograma";

    return { texto, copia: true };
  });

export const verificarSelos = createServerFn({ method: "POST" })
  .inputValidator((d: { userId: string; data: string }) => d)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    
    const targetDate = data.data ? new Date(data.data).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
    const userId = data.userId;
    
    // Get today's simulados for this user
    const { data: rankingToday, error: rankingError } = await supabaseAdmin
      .from("historico_ranking")
      .select("*, simulados_aprovados_hoje, simulados_gabaritados_hoje")
      .eq("user_id", userId)
      .eq("data", targetDate)
      .maybeSingle();

    if (rankingError) {
      throw new Error("Erro ao verificar selos: " + rankingError.message);
    }

    let novosSelos: string[] = [];

    // Check for Selo Prata: 3 simulados with >= 80% no same day
    // Need to check simulados table for this user's performance today
    // Simplified: check if simulados_aprovados_hoje >= 3 with high scores
    
    if (rankingToday) {
      const acertos = rankingToday.simulados_gabaritados_hoje || 0;
      const aprovados = rankingToday.simulados_aprovados_hoje || 0;
      
      // Selo Ouro: GABARITAR 100% 3 simulados no mesmo dia
      // We need actual simulated data - this is a placeholder logic
      // In real implementation, query simulados attempts for user on this date
      
      // Selo Prata: 3 simulados with >= 80% no same day
      if (aprovados >= 3) {
        // Check if user already has this selo
        const { data: existingSelos } = await supabaseAdmin
          .from("profiles")
          .select("selos")
          .eq("id", userId)
          .maybeSingle();
        
        const selos = existingSelos?.selos || [];
        if (!selos.includes("Prata") && !novosSelos.includes("Prata")) {
          novosSelos.push("Prata");
          // Update profile with new selo
          await supabaseAdmin
            .from("profiles")
            .update({ selos: [...selos, "Prata"] })
            .eq("id", userId);
        }
      }
      
      // Selo Ouro: 100% (gabaritar) 3 simulados no same day
      // This requires checking actual simulado results - placeholder
      if (acertos >= 30 * 3) { // 30 questions each, 3 simulados = 90 total correct = 100%
        // Actually need to check 3 separate simulados with 100% each
        // Placeholder: if user has 300+ correct answers total today across simulados
        const { data: existingSelos } = await supabaseAdmin
          .from("profiles")
          .select("selos")
          .eq("id", userId)
          .maybeSingle();
        
        const selos = existingSelos?.selos || [];
        if (!selos.includes("Ouro") && !novosSelos.includes("Ouro")) {
          novosSelos.push("Ouro");
          await supabaseAdmin
            .from("profiles")
            .update({ selos: [...selos, "Ouro"] })
            .eq("id", userId);
        }
      }
    }

    return { 
      novosSelos, 
      rankingToday, 
      message: "Selos verificados com sucesso" 
    };
  });

export const sendViperConnectWelcome = createServerFn({ method: "POST" })
  .inputValidator((d: { phone: string; name?: string; email?: string }) => d)
  .handler(async ({ data }) => {
    const { dispatchViperConnectWelcome } = await import("@/lib/viperconnect");
    // E-mail no teste: mostra a mensagem final de dados de acesso como ela
    // sairia de verdade (sem e-mail informado, usa um exemplo de demonstração).
    const result = await dispatchViperConnectWelcome(data.phone, data.name || "aluno(a)", {
      email: data.email?.trim() || "aluno@exemplo.com",
    });
    if (!result.ok) throw new Error(result.error || "Falha ao enviar mensagem.");
    return { success: true };
  });

/**
 * Pré-teste liberado na conta: quem comprou pré-teste/kit, ou pessoa para quem a
 * Gleice ligou o interruptor via exceção (entitlement registrado).
 * Ganhador de live/exceção NÃO ganha automático (correção dela,
 * 2026-12-25 à noite). O link de 24h que ela manda é o terceiro
 * caminho e vale por si (validatePreTesteCodigo/sendPreTesteResult).
 * Grupo continua só de quem pagou o item (podeGrupoPago).
 * Super admin sempre pode (ilimitado).
 */
async function podePreTestePago(supabaseAdmin: any, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);
  const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
  if (authUser?.user?.email === SUPER_ADMIN_EMAIL) return true;
  const { data: profile } = await supabaseAdmin
    .from("profiles").select("access_reason, status, expires_at").eq("id", userId).maybeSingle();
  if (!profile) return false;
  // Pagou destrava o pré-teste (regra dela, 2026-12-22): perfil
  // "pago" OU compra concluída, mesmo com entitlement parcial
  // (só simulado/teórico) ou perfil ainda não marcado "pago".
  // Sorteio/manual sem compra: vale o entitlement de exceção abaixo.
  const { data: txPaga } = await supabaseAdmin
    .from("pix_transactions").select("id").eq("user_id", userId).eq("status", "CONCLUIDA").limit(1);
  const pago = profile.access_reason === "pago" || Boolean(txPaga && txPaga.length > 0);
  if (profile.status === "bloqueado") return false;
  if (profile.expires_at && new Date(profile.expires_at) <= new Date() && profile.access_reason !== "pago") return false;
  if (profile.access_reason === "pago" && profile.expires_at && new Date(profile.expires_at) <= new Date()) return false;
  const { data: ents, error } = await supabaseAdmin
    .from("user_entitlements").select("recurso, origem").eq("user_id", userId);
  // Legado pago sem entitlements mantém tudo. Com entitlements, só
  // quem comprou pré-teste/kit ou exceção ligada por ela; material
  // ou simulado sozinhos não liberam pré-teste escondido, e
  // registro antigo vindo do item material não conta.
  if (pago && (error || !ents || ents.length === 0)) return profile.access_reason === "pago";
  if (!pago && profile.status !== "ativo") return false;
  return (ents ?? []).some((e: any) => e.recurso === "pre-teste" && !String(e.origem ?? "").includes("material"));
}

/**
 * Grupo de estudos também é EXCLUSIVAMENTE de quem pagou o grupo
 * (regra dela, 2026-12-22). Sorteio/manual/campanha/interno: sem
 * grupo, mesmo que uma liberação antiga tenha gravado o recurso.
 * Pago legado sem entitlements mantém; com entitlements, precisa
 * ter comprado "grupo". O link só sai do servidor para quem pode.
 */
async function podeGrupoPago(supabaseAdmin: any, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);
  const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
  if (authUser?.user?.email === SUPER_ADMIN_EMAIL) return true;
  const { data: profile } = await supabaseAdmin
    .from("profiles").select("access_reason, status, expires_at").eq("id", userId).maybeSingle();
  if (!profile || profile.status !== "ativo") return false;
  if (profile.expires_at && new Date(profile.expires_at) <= new Date()) return false;
  const { data: ents, error } = await supabaseAdmin
    .from("user_entitlements").select("recurso, origem").eq("user_id", userId);
  if (profile.access_reason !== "pago") {
    // Grupo nunca por exceção/sorteio/manual: só quem pagou o item,
    // ou a Gleice mandando o link manualmente fora do aplicativo.
    return false;
  }
  if (error || !ents || ents.length === 0) return true; // legado pago
  return ents.some((e: any) => e.recurso === "grupo");
}

/**
 * Link do grupo só para quem pagou o grupo (ou super admin).
 * O card da tela inicial só aparece para super admin e para quem pagou
 * (com grupo: entra; sem grupo: continua vendo a oferta como hoje).
 * Quem não pagou — exceção, sorteio/prêmio de live, manual, campanha,
 * sem compra concluída — não vê card nenhum, igual ao pré-teste.
 */
export const obterLinkGrupoInicio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(context.userId);
    const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
    const ehSuperAdmin = authUser?.user?.email === SUPER_ADMIN_EMAIL;
    const pago = ehSuperAdmin || (await podeGrupoPago(supabaseAdmin, context.userId));
    if (!pago) {
      // Pagou outra coisa mas não o grupo: card continua aparecendo
      // com a oferta, como hoje. Sem pagamento, card some da tela.
      let mostrarCard = false;
      const { data: profile } = await supabaseAdmin
        .from("profiles").select("access_reason").eq("id", context.userId).maybeSingle();
      if (profile?.access_reason === "pago") {
        mostrarCard = true;
      } else {
        const { data: compra } = await supabaseAdmin
          .from("pix_transactions").select("txid")
          .eq("user_id", context.userId).eq("status", "CONCLUIDA").limit(1).maybeSingle();
        mostrarCard = !!compra;
      }
      return { pago: false, ehSuperAdmin, link: null as string | null, mostrarCard };
    }
    const { data, error } = await supabaseAdmin
      .from("app_settings").select("value").eq("key", "whatsapp_group_link").maybeSingle();
    if (error) throw new Error(`Não consegui ler o link do grupo: ${error.message}`);
    return { pago: true, ehSuperAdmin, link: (data?.value as string | undefined) ?? "", mostrarCard: true };
  });

/**
 * Liberação manual/sorteio/campanha/interno nunca libera grupo e nunca
 * rebaixa quem pagou. Pré-teste já liberado por exceção não é tirado
 * aqui — tirar é reabrir a exceção da pessoa com o interruptor
 * desligado. Usado por activate/release.
 */
async function travarGrupoPreTesteManual(supabaseAdmin: any, userId: string, reason?: string | null) {
  if (reason === "pago") return;
  const { data: profile } = await supabaseAdmin
    .from("profiles").select("access_reason").eq("id", userId).maybeSingle();
  if (profile?.access_reason === "pago") {
    throw new Error("Esta pessoa já pagou (acesso vitalício). Liberação manual/sorteio não foi aplicada para não rebaixar o acesso dela.");
  }
  const { data: compra } = await supabaseAdmin
    .from("pix_transactions").select("txid")
    .eq("user_id", userId).eq("status", "CONCLUIDA").limit(1).maybeSingle();
  if (compra) {
    throw new Error("Esta pessoa já tem compra concluída registrada. Liberação manual/sorteio não foi aplicada para não rebaixar o acesso dela.");
  }
  const { error } = await supabaseAdmin
    .from("user_entitlements").delete()
    .eq("user_id", userId).in("recurso", ["grupo"]);
  if (error && !/user_entitlements|relation|schema cache/i.test(error.message)) {
    throw new Error(error.message);
  }
}

/** Gera um link do pré-teste válido por 24h (aba Pré-teste do admin).
 * Só admin: o link válido libera o pré-teste de quem receber, então
 * gerar link não pode ficar aberto para qualquer pessoa. */
export const mintPreTesteLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
  await requireAdminUserId(context);
  const { mintPreTesteCodigo } = await import("@/lib/pre-teste.server");
  const minted = mintPreTesteCodigo();
  // Registra o convite para acompanhar quem fez (se a tabela existir).
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("pre_teste_convites").insert({
      origem: "link-admin",
      codigo: minted.codigo,
      status: "convidado",
    });
  } catch {
    /* tabela ainda não criada — link funciona sem acompanhamento */
  }
  return minted;
});

/** Dia corrente em Brasília (YYYY-MM-DD), para a regra de 1 pré-teste por dia. */
function diaBrasilia(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}
function ehHojeBrasilia(iso: string | null | undefined): boolean {
  return !!iso && diaBrasilia(new Date(iso)) === diaBrasilia();
}

/**
 * Pop-up do pré-teste (aluno fez 25+ no simulado): 1 pré-teste POR DIA.
 * Fez hoje, o convite some; amanhã, tirando 25+ de novo, ganha outro.
 * Recusou hoje, só chama de novo amanhã.
 * acao: "convidado" (pop-up abriu) | "aceitou" (gera o link) | "recusou".
 */
export const registrarConvitePreTeste = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { notaSimulado?: number; acao: "convidado" | "aceitou" | "recusou"; origem?: string }) => d)
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(context.userId);
    const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
    const ehSuperAdmin = authUser?.user?.email === SUPER_ADMIN_EMAIL;
    if (!(await podePreTestePago(supabaseAdmin, context.userId))) {
      return { mostrar: false, motivo: "so-pago", codigo: null as string | null };
    }
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("display_name, phone")
      .eq("id", context.userId)
      .maybeSingle();
    let rows: any[] = [];
    try {
      const { data: found, error } = await supabaseAdmin
        .from("pre_teste_convites")
        .select("id, status, codigo, updated_at, concluido_at, created_at")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      rows = found ?? [];
    } catch {
      // Tabela ainda não criada: sem acompanhamento, mas o convite funciona.
      if (data.acao === "aceitou") {
        const { mintPreTesteCodigo } = await import("@/lib/pre-teste.server");
        return { mostrar: true, codigo: mintPreTesteCodigo().codigo };
      }
      return { mostrar: true, codigo: null as string | null };
    }
    const concluiuNasUltimas24h = rows.some((r) =>
      r.status === "concluiu" && r.concluido_at
      && Date.now() - new Date(r.concluido_at).getTime() < 24 * 60 * 60 * 1000);
    if (!ehSuperAdmin && concluiuNasUltimas24h) {
      return { mostrar: false, motivo: "ja-fez-24h", codigo: null as string | null };
    }
    const ultimo = rows[0];
    const recusouHoje = ultimo?.status === "recusou" && ehHojeBrasilia(ultimo.updated_at);
    if (recusouHoje && data.acao === "convidado") {
      return { mostrar: false, motivo: "recusou-hoje", codigo: null as string | null };
    }
    // Convite de outro dia não é reaproveitado: cada dia, uma linha nova.
    const ultimoDeHoje = ultimo && ehHojeBrasilia(ultimo.created_at) ? ultimo : null;
    const base = {
      user_id: context.userId,
      nome: profile?.display_name ?? null,
      whatsapp: profile?.phone ?? null,
      origem: data.origem || "popup-simulado",
      nota_simulado: data.notaSimulado ?? null,
      updated_at: new Date().toISOString(),
    };
    if (data.acao === "aceitou") {
      if (!ehSuperAdmin && ultimoDeHoje?.status === "aceitou" && ultimoDeHoje.codigo) {
        return { mostrar: true, codigo: ultimoDeHoje.codigo as string };
      }
      const { mintPreTesteCodigo } = await import("@/lib/pre-teste.server");
      const { codigo } = mintPreTesteCodigo();
      if (ultimoDeHoje && ultimoDeHoje.status !== "concluiu") {
        await supabaseAdmin
          .from("pre_teste_convites")
          .update({ ...base, status: "aceitou", codigo })
          .eq("id", ultimoDeHoje.id);
      } else {
        await supabaseAdmin.from("pre_teste_convites").insert({ ...base, status: "aceitou", codigo });
      }
      return { mostrar: true, codigo };
    }
    const status = data.acao === "recusou" ? "recusou" : "convidado";
    if (ultimoDeHoje && ultimoDeHoje.status !== "concluiu") {
      await supabaseAdmin.from("pre_teste_convites").update({ ...base, status }).eq("id", ultimoDeHoje.id);
    } else {
      await supabaseAdmin.from("pre_teste_convites").insert({ ...base, status });
    }
    return { mostrar: true, codigo: null as string | null };
  });

/**
 * Ao entrar na plataforma: a pessoa tem pré-teste de hoje esperando?
 * (tirou 25+ no simulado, foi convidada e ainda não fez nem recusou hoje)
 */
export const verificarConvitePreTestePendente = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: rows, error } = await supabaseAdmin
        .from("pre_teste_convites")
        .select("id, status, nota_simulado, created_at, updated_at, concluido_at")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) return { pendente: false, notaSimulado: null as number | null };
      const lista = rows ?? [];
      if (lista.some((r) => r.status === "concluiu" && ehHojeBrasilia(r.concluido_at ?? r.updated_at))) {
        return { pendente: false, notaSimulado: null as number | null };
      }
      const ultimo = lista[0];
      const pendente =
        !!ultimo &&
        (ultimo.status === "convidado" || ultimo.status === "aceitou") &&
        ehHojeBrasilia(ultimo.created_at);
      return { pendente, notaSimulado: pendente ? ultimo.nota_simulado : null };
    } catch {
      return { pendente: false, notaSimulado: null as number | null };
    }
  });


/** Pré-teste na tela inicial para todos: 1 por dia (Brasília). */
export const verificarPreTesteDia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      // Super admin primeiro: ela nunca cai no bloco travado, nem se a
      // leitura dos convites falhar.
      const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(context.userId);
      const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
      const ehSuperAdmin = authUser?.user?.email === SUPER_ADMIN_EMAIL;
      const { data: rows, error } = await supabaseAdmin
        .from("pre_teste_convites")
        .select("status, codigo, created_at, updated_at, concluido_at")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(10);
      if (error && !ehSuperAdmin) return { disponivel: false, pago: false, feitoHoje: false, voltaEm: null as string | null, ehSuperAdmin: false, codigo: null as string | null, erro: error.message };
      const lista = rows ?? [];
      const pago = ehSuperAdmin || (await podePreTestePago(supabaseAdmin, context.userId));
      const ultimaConclusao = lista.find((r: any) => r.status === "concluiu" && r.concluido_at);
      const voltaEm = ultimaConclusao
        ? new Date(new Date(ultimaConclusao.concluido_at).getTime() + 24 * 60 * 60 * 1000)
        : null;
      const feitoNas24h = !!voltaEm && voltaEm.getTime() > Date.now();
      const aceitoHoje = lista.find((r: any) => r.status === "aceitou" && ehHojeBrasilia(r.created_at));
      return {
        disponivel: ehSuperAdmin || (pago && !feitoNas24h),
        pago,
        feitoHoje: !ehSuperAdmin && feitoNas24h,
        voltaEm: feitoNas24h ? voltaEm!.toISOString() : null,
        ehSuperAdmin,
        codigo: ehSuperAdmin ? null : (!feitoNas24h ? (aceitoHoje?.codigo ?? null) : null),
        erro: null as string | null,
      };
    } catch (e) {
      return { disponivel: false, pago: false, feitoHoje: false, voltaEm: null as string | null, ehSuperAdmin: false, codigo: null as string | null, erro: e instanceof Error ? e.message : "erro desconhecido" };
    }
  });

/** Lista de acompanhamento do pré-teste para o admin. */
export const listarConvitesPreTeste = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdminUserId(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("pre_teste_convites")
      .select("id, user_id, nome, whatsapp, origem, status, nota_simulado, score, total, created_at, concluido_at")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) {
        return { tabelaAusente: true, convites: [] as any[] };
      }
      // Data da prova agendada já existe no cadastro de estudos
      // (estudo_config.exam_date): junta para ela acompanhar quem está
      // com prova marcada e como a pessoa está no pré-teste.
      const userIds = [...new Set((data ?? []).map((c: any) => c.user_id).filter(Boolean))];
      const provaPorUser = new Map<string, string | null>();
      if (userIds.length) {
        try {
          const { data: configs } = await supabaseAdmin
            .from("estudo_config")
            .select("user_id, exam_date, no_exam_date")
            .in("user_id", userIds);
          for (const cfg of configs ?? []) {
            provaPorUser.set(cfg.user_id, cfg.no_exam_date ? null : (cfg.exam_date ?? null));
          }
        } catch { /* sem config: prova fica vazia, lista segue */ }
      }
      const convites = (data ?? []).map((c: any) => ({
        ...c,
        prova_agendada: c.user_id ? (provaPorUser.get(c.user_id) ?? null) : null,
      }));
      return { tabelaAusente: false, convites };
  });

/**
 * Questões mais erradas (todos os alunos): soma acertos/erros por questão
 * da tabela question_review. O cliente junta com o banco de questões para
 * mostrar enunciado/gabarito e exportar.
 */
export const getMaisErradas = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { minRespostas?: number }) => d)
  .handler(async ({ data, context }) => {
    await requireAdminUserId(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const min = Math.max(1, Math.min(1000, data.minRespostas ?? 10));
    const agg = new Map<string, { ok: number; err: number; alunos: number }>();
    const PAGE = 1000;
    for (let from = 0; ; from += PAGE) {
      const { data: rows, error } = await supabaseAdmin
        .from("question_review")
        .select("question_id, ok_count, err_count")
        .range(from, from + PAGE - 1);
      if (error) return { tabelaAusente: true, questoes: [] as any[] };
      for (const r of rows ?? []) {
        const cur = agg.get(r.question_id) ?? { ok: 0, err: 0, alunos: 0 };
        cur.ok += r.ok_count ?? 0;
        cur.err += r.err_count ?? 0;
        cur.alunos += 1;
        agg.set(r.question_id, cur);
      }
      if (!rows || rows.length < PAGE) break;
    }
    const questoes = [...agg.entries()]
      .map(([question_id, v]) => ({
        question_id,
        acertos: v.ok,
        erros: v.err,
        respostas: v.ok + v.err,
        alunos: v.alunos,
        pctErro: v.ok + v.err > 0 ? Math.round((v.err / (v.ok + v.err)) * 1000) / 10 : 0,
      }))
      .filter((q) => q.respostas >= min)
      .sort((a, b) => b.pctErro - a.pctErro || b.erros - a.erros)
      .slice(0, 300);
    return { tabelaAusente: false, questoes };
  });

/** Confere se o código do link do pré-teste ainda vale (abertura da página).
 * Link válido dentro das 24h libera o pré-teste de quem recebeu —
 * pagou ou não — sem liberar o resto da plataforma nem o grupo.
 * É o link que a Gleice copia no Admin e manda no individual. */
export const validatePreTesteCodigo = createServerFn({ method: "POST" })
  .inputValidator((d: { codigo: string; userId?: string | null }) => d)
  .handler(async ({ data }) => {
    const { checkPreTesteCodigo } = await import("@/lib/pre-teste.server");
    const status = checkPreTesteCodigo(data.codigo);
    return { status, acesso: status === "valid" };
  });

/**
 * Pré-teste por link: envia o resultado (acertos de 30, se passou, e as
 * questões que errou com as respostas certas) no WhatsApp de quem fez o
 * pré-teste. Só aceita com um link válido (24h) — sem ele, nada é enviado.
 * Quem recebeu o link da Gleice faz mesmo sem ter pago; o resultado
 * fica registrado na lista de convites do Admin para ela acompanhar.
 * O número é só o de quem fez; nunca envia para outro número.
 */
export const sendPreTesteResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      token: string;
      to: string;
      name?: string;
      score: number;
      total: number;
      wrong: { statement: string; correct: string }[];
    }) => d,
  )
  .handler(async ({ data, context }) => {
    // Sem trava de pagamento aqui: quem tem o link válido de 24h que a
    // Gleice mandou faz o pré-teste e recebe o resultado, pagou ou não.
    // A trava é o próprio link (assinatura + prazo + uso único abaixo).
    const { PRE_TESTE_TOTAL, buildPreTesteResultParts } = await import("@/lib/pre-teste");
    const { preTesteCodigoAceito } = await import("@/lib/pre-teste.server");
    if (!preTesteCodigoAceito(data.token)) throw new Error("Link inválido ou expirado.");
    if (data.total !== PRE_TESTE_TOTAL) throw new Error("Resultado inválido.");
    if (!Number.isInteger(data.score) || data.score < 0 || data.score > data.total) {
      throw new Error("Resultado inválido.");
    }
    if (!Array.isArray(data.wrong) || data.wrong.length !== data.total - data.score) {
      throw new Error("Resultado inválido.");
    }
    for (const w of data.wrong) {
      if (!w?.statement?.trim() || !w?.correct?.trim()) throw new Error("Resultado inválido.");
    }
    const { normalizePhone, sendWhatsAppSequence } = await import("@/lib/viperconnect");
    const dest = normalizePhone(data.to);
    if (dest.length < 12 || dest.length > 13) throw new Error("Número de WhatsApp inválido.");
    const displayName = (data.name || "aluno(a)").trim() || "aluno(a)";
    // Acompanhamento: cada link vale uma vez só (se a tabela existir).
    let conviteId: string | null = null;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: convite } = await supabaseAdmin
        .from("pre_teste_convites")
        .select("id, status")
        .eq("codigo", data.token)
        .maybeSingle();
      if (convite?.status === "concluiu") {
        throw new Error("Este link já foi usado. Peça um link novo para fazer o pré-teste de novo.");
      }
      conviteId = convite?.id ?? null;
    } catch (err) {
      if (err instanceof Error && err.message.includes("já foi usado")) throw err;
      /* tabela ausente — segue sem acompanhamento */
    }
    const parts = buildPreTesteResultParts({ name: displayName, score: data.score, total: data.total, wrong: data.wrong });
    const res = await sendWhatsAppSequence({ to: dest, body: parts[0], name: displayName, delaySec: 1, parts });
    if (!res.ok) throw new Error(res.error || "Falha ao enviar mensagem.");
    if (conviteId) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await supabaseAdmin
          .from("pre_teste_convites")
          .update({
            user_id: context.userId,
            status: "concluiu",
            score: data.score,
            total: data.total,
            nome: displayName,
            whatsapp: dest,
            concluido_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", conviteId);
      } catch {
        /* acompanhamento é acessório — resultado já foi enviado */
      }
    }
    return { success: true, parts: res.parts };
  });

export const getViperConnectSettingsAdmin = createServerFn({ method: "POST" })
  .handler(async () => {
    const { getViperConnectSettings } = await import("@/lib/viperconnect");
    return await getViperConnectSettings();
  });

export const getWaTemplatesAdmin = createServerFn({ method: "POST" })
  .handler(async () => {
    const { getWaTemplates } = await import("@/lib/viperconnect");
    return await getWaTemplates();
  });

/** Versão do build no SERVIDOR (pública — só o hash/timestamp, sem dados). */
export const getServerAppVersion = createServerFn({ method: "POST" })
  .handler(async () => {
    const { APP_VERSION } = await import("@/lib/app-version");
    return { version: APP_VERSION };
  });

async function requireAdminUserId(context: { supabase: any; userId: string }): Promise<void> {
  const { data: isAdmin } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (isAdmin === true) return;
  // Super admin por e-mail (mesma regra do checkIsAdmin do painel)
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
  const { data: u } = await supabaseAdmin.auth.admin.getUserById(context.userId);
  if (u?.user?.email !== SUPER_ADMIN_EMAIL) throw new Error("Acesso negado.");
}

/** Lista as sessões/números da API ViperConnect (oficial: GET /sessions). Somente admin. */
export const listViperSessions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { apiUrl: string; token: string }) => d)
  .handler(async ({ data, context }) => {
    await requireAdminUserId(context);
    const base = (data.apiUrl || "").replace(/\/$/, "");
    if (!base || !data.token) throw new Error("Informe a URL e o Token.");
    let res: Response;
    try {
      res = await fetch(`${base}/sessions`, { headers: { Authorization: data.token } });
    } catch {
      throw new Error("Não foi possível alcançar a API (URL inválida ou fora do ar).");
    }
    const text = await res.text().catch(() => "");
    if (!res.ok) throw new Error(`API respondeu ${res.status}: ${text.slice(0, 150)}`);
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error("Resposta inválida da API.");
    }
    const arr: any[] = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : [];
    return arr
      .map((s) => ({
        number: String(s.display_phone_number ?? s.phone ?? s.number ?? "").replace(/\D/g, ""),
        status: String(s.status ?? ""),
      }))
      .filter((s) => s.number);
  });
export const sendWaTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { template: string; phone: string; name?: string }) => d)
  .handler(async ({ data, context }) => {
    await requireAdminUserId(context);
    const { sendWaTemplate, WA_TEMPLATE_META } = await import("@/lib/viperconnect");
    const key = data.template as keyof typeof WA_TEMPLATE_META;
    if (!WA_TEMPLATE_META[key]) throw new Error("Template inválido.");
    const result = await sendWaTemplate(data.phone, data.name || "Teste", key, { force: true });
    if (!result.ok) throw new Error(result.error || "Falha ao enviar teste.");
    return { success: true };
  });

/**
 * Gatilho de notificação WhatsApp para o PRÓPRIO usuário logado (o telefone
 * sai do cadastro dele no servidor — o cliente nunca escolhe o destino).
 * Regras anti-spam e de elegibilidade aplicadas aqui (além das do cliente).
 */
export const triggerWaNotification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { template: string }) => d)
  .handler(async ({ data, context }) => {
    const { sendWaTemplate, getWaTemplates, WA_TEMPLATE_META } = await import("@/lib/viperconnect");
    const key = data.template as keyof typeof WA_TEMPLATE_META;
    if (!WA_TEMPLATE_META[key]) throw new Error("Template inválido.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id, display_name, phone, status, expires_at, created_at")
      .eq("id", context.userId)
      .maybeSingle();
    if (!profile?.phone) return { sent: false, reason: "no-phone" };

    // Conversão (cadastrou e não comprou = abandoned; pendente/cobrança
    // = billing): só no horário fixo salvo pela admin (padrão 08h–20h
    // Brasília, config gestao_potente_fluxos). Fora disso não envia e
    // devolve o motivo visível. Reset e compra/boas-vindas: qualquer hora.
    if (key === "abandoned" || key === "billing") {
      let horaInicio = 8, horaFim = 20;
      try {
        const { data: cfgRow } = await supabaseAdmin.from("app_settings")
          .select("value").eq("key", "gestao_potente_fluxos").maybeSingle();
        const salvo = cfgRow?.value ? JSON.parse(cfgRow.value) : null;
        const i = Number(salvo?.horaInicio), f = Number(salvo?.horaFim);
        if (Number.isInteger(i) && Number.isInteger(f) && i >= 0 && f <= 24 && i < f) {
          horaInicio = i; horaFim = f;
        }
      } catch { /* sem config legível: vale o padrão 08h–20h */ }
      const horaBrasilia = Number(new Intl.DateTimeFormat("pt-BR", {
        hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo",
      }).format(new Date()));
      if (horaBrasilia < horaInicio || horaBrasilia >= horaFim) {
        return { sent: false, reason: `fora-janela-conversao-${horaInicio}-${horaFim}` };
      }
    }

    // Elegibilidade por template (servidor — não confia só no cliente)
    if (key === "abandoned") {
      if (profile.status !== "pendente_pagamento") return { sent: false, reason: "not-pending" };
      // Régua vale a partir de 25/09/2026 — contas mais antigas nunca entram
      // (não notifica nada retroativo).
      const createdAt = new Date(profile.created_at).getTime();
      if (createdAt < new Date("2026-09-25T00:00:00-03:00").getTime()) {
        return { sent: false, reason: "before-cutoff" };
      }
      const { abandoned_hours } = await getWaTemplates();
      const ageH = (Date.now() - new Date(profile.created_at).getTime()) / 36e5;
      // Só contas recentes: a partir do prazo, com tolerância de +48h.
      // Conta antiga nunca recebe (não faz sentido cobrar quem cadastrou há meses).
      if (!(ageH >= abandoned_hours && ageH <= abandoned_hours + 48)) {
        return { sent: false, reason: "out-of-window" };
      }
      // O follow-up novo (job) é dono da régua de pendente — não duplica a
      // mensagem. Se o job ainda não rodou (tabela ausente), segue o fluxo antigo.
      try {
        const { hasPixFollowupForUser } = await import("@/lib/pix-followup.server");
        if (await hasPixFollowupForUser(context.userId)) {
          return { sent: false, reason: "owned-by-followup" };
        }
      } catch {
        /* sem follow-up — segue o fluxo antigo */
      }
    }
    if (key === "billing") {
      const expired = profile.expires_at ? new Date(profile.expires_at).getTime() < Date.now() : false;
      if (profile.status === "ativo" && !expired) return { sent: false, reason: "active" };
      // Pendente recente é da régua do abandoned — não duplica a mensagem.
      const { abandoned_hours } = await getWaTemplates();
      const ageH = (Date.now() - new Date(profile.created_at).getTime()) / 36e5;
      if (profile.status === "pendente_pagamento" && ageH <= abandoned_hours + 48) {
        return { sent: false, reason: "owned-by-abandoned" };
      }
    }

    const result = await sendWaTemplate(profile.phone, profile.display_name || "aluno(a)", key);
    return { sent: result.sent };
  });

