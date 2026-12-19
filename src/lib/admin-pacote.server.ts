// Super admin: caixa suspensa do pacote comprado por usuário.
// Ela altera na mão quando a pessoa faz um Pix separado (fora da
// plataforma) e adiciona item ao pacote. Ao ADICIONAR item, a pessoa
// recebe WhatsApp automático "parabéns, você adquiriu X" e, se o
// grupo entrou, é adicionada ao Mão na Roda (fila existente).
// Quem já era Kit completo (legado pago sem entitlements) continua
// Kit completo — nada é tirado sem ela escolher outro pacote.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function requireSuperAdmin(context: { supabase: any; userId: string }) {
  const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (isAdmin === true) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
  const { data: u } = await supabaseAdmin.auth.admin.getUserById(context.userId);
  if (u?.user?.email !== SUPER_ADMIN_EMAIL) throw new Error("Acesso negado.");
}

// Pacote da caixa suspensa -> recursos liberados (mesmos nomes da
// compra pela oferta: ENTITLEMENTS em oferta-24h.ts).
export const PACOTES_ADMIN: Record<string, { label: string; recursos: string[] }> = {
  kit: { label: "Kit CNH Fora da Caixinha (completo)", recursos: ["simulado", "feed", "material", "pre-teste", "grupo"] },
  simulado: { label: "Só o Simulador", recursos: ["simulado"] },
  "simulado+material": { label: "Simulador + Material/Feed/Pré-teste", recursos: ["simulado", "feed", "material", "pre-teste"] },
  "simulado+grupo": { label: "Simulador + Grupo Mão na Roda", recursos: ["simulado", "grupo"] },
  "simulado+material+grupo": { label: "Simulador + Material + Grupo", recursos: ["simulado", "feed", "material", "pre-teste", "grupo"] },
};

const NOME_ITEM: Record<string, string> = {
  simulado: "o Simulador CNH Fora da Caixinha",
  feed: "o Feed de Aprendizado (livrinho, joguinhos e materiais)",
  material: "o Material de estudo",
  "pre-teste": "o Pré-teste",
  grupo: "o Grupo de estudos Mão na Roda",
};

/** Lista o pacote atual de todo mundo (para a caixa suspensa). */
export const listarPacotesUsuarios = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("user_entitlements")
      .select("user_id,recurso")
      .limit(20000);
    if (error) {
      // Tabela ainda não criada: lista vazia, a tela mostra o legado.
      if (/user_entitlements|relation|schema cache/i.test(error.message)) return { pacotes: {} as Record<string, string[]> };
      throw new Error(error.message);
    }
    const pacotes: Record<string, string[]> = {};
    for (const r of data ?? []) (pacotes[r.user_id] ??= []).push(r.recurso);
    return { pacotes };
  });

/**
 * Troca o pacote do usuário (Pix separado conferido por ela).
 * Item novo -> WhatsApp de parabéns; grupo novo -> entra no grupo.
 * Falha do WhatsApp NÃO desfaz a liberação, mas volta no retorno
 * para aparecer na tela (nunca silêncio).
 */
export const alterarPacoteUsuario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; pacote: string }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context);
    const alvo = PACOTES_ADMIN[data.pacote];
    if (!alvo) throw new Error("Pacote inválido.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile, error: profErr } = await supabaseAdmin
      .from("profiles")
      .select("display_name, phone, access_reason, status")
      .eq("id", data.userId)
      .maybeSingle();
    if (profErr) throw new Error(profErr.message);
    if (!profile) throw new Error("Usuário não encontrado.");

    const { data: atuais, error: entErr } = await supabaseAdmin
      .from("user_entitlements")
      .select("recurso")
      .eq("user_id", data.userId);
    if (entErr) {
      if (/user_entitlements|relation|schema cache/i.test(entErr.message)) {
        throw new Error("A tabela de pacotes ainda não existe no banco — cole o SQL da oferta no Supabase antes de alterar pacote na mão.");
      }
      throw new Error(entErr.message);
    }
    // Legado pago sem registro = Kit completo (não "adquire" tudo de novo).
    const recursosAtuais = new Set<string>(
      atuais && atuais.length > 0
        ? atuais.map((r: any) => r.recurso)
        : profile.access_reason === "pago"
          ? PACOTES_ADMIN.kit.recursos
          : [],
    );
    const adicionados = alvo.recursos.filter((r) => !recursosAtuais.has(r));
    const removidos = [...recursosAtuais].filter((r) => !alvo.recursos.includes(r));

    // Grava o pacote novo: upsert dos recursos + apaga os que saíram.
    const { error: upErr } = await supabaseAdmin.from("user_entitlements").upsert(
      alvo.recursos.map((recurso) => ({ user_id: data.userId, recurso, origem: "manual_admin" })),
      { onConflict: "user_id,recurso" },
    );
    if (upErr) throw new Error(upErr.message);
    if (removidos.length) {
      const { error: delErr } = await supabaseAdmin
        .from("user_entitlements")
        .delete()
        .eq("user_id", data.userId)
        .in("recurso", removidos);
      if (delErr) throw new Error(delErr.message);
    }

    // Pix separado conferido por ela = pago, ativo e vitalício.
    const { error: pagoErr } = await supabaseAdmin
      .from("profiles")
      .update({ status: "ativo", access_reason: "pago", expires_at: null })
      .eq("id", data.userId);
    if (pagoErr) throw new Error(pagoErr.message);

    // Grupo entrou agora: adiciona ao Mão na Roda (com fila).
    let grupo: string | null = null;
    if (adicionados.includes("grupo")) {
      try {
        const { addBuyerToGroup } = await import("@/lib/viperconnect");
        grupo = await addBuyerToGroup(data.userId);
      } catch (e) {
        grupo = `erro: ${e instanceof Error ? e.message : String(e)}`;
      }
    }

    // WhatsApp de parabéns só quando algo foi ADICIONADO.
    let whatsapp: "enviado" | "sem-telefone" | "falhou" | "nada-novo" = "nada-novo";
    let whatsappErro: string | null = null;
    if (adicionados.length) {
      const phone = (profile.phone ?? "").trim();
      if (!phone) {
        whatsapp = "sem-telefone";
      } else {
        // Feed+material+pré-teste é um item só na venda: avisa uma vez.
        const itensAviso = [...new Set(adicionados.map((r) =>
          r === "feed" || r === "pre-teste" ? "material" : r))];
        const lista = itensAviso.map((r) => `✅ ${NOME_ITEM[r] ?? r}`).join("\n");
        const primeiroNome = (profile.display_name ?? "").trim().split(/\s+/)[0] || "aluno(a)";
        try {
          const { sendWhatsAppMessage } = await import("@/lib/viperconnect");
          const res = await sendWhatsAppMessage({
            to: phone,
            body:
              `Parabéns, ${primeiroNome}! 🎉\n\n` +
              `Você acaba de adquirir:\n${lista}\n\n` +
              `Já está liberado na sua conta da CNH Fora da Caixinha. ` +
              `É só entrar na plataforma e aproveitar. Bons estudos! 🚗💨`,
          });
          if (res.ok) whatsapp = "enviado";
          else { whatsapp = "falhou"; whatsappErro = res.error ?? "envio recusado"; }
        } catch (e) {
          whatsapp = "falhou";
          whatsappErro = e instanceof Error ? e.message : String(e);
        }
      }
    }

    return {
      ok: true,
      pacote: data.pacote,
      label: alvo.label,
      recursos: alvo.recursos,
      adicionados,
      removidos,
      whatsapp,
      whatsappErro,
      grupo,
    };
  });
