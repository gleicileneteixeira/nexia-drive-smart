// Painel Super Admin da fila de reenvio WhatsApp: quem está pendente,
// enviado ou falhou, com reenvio manual. Só super admin.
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

export const listarFilaWhatsApp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { limit?: number }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: filas, error } = await supabaseAdmin
      .from("whatsapp_fila")
      .select("id,user_id,tipo,status,tentativas,ultimo_erro,enviado_em,criado_em,atualizado_em")
      .order("atualizado_em", { ascending: false })
      .limit(Math.min(500, data.limit ?? 200));
    if (error) throw new Error(error.message);
    const ids = [...new Set((filas ?? []).map((f: any) => f.user_id))];
    const { data: profiles } = ids.length
      ? await supabaseAdmin.from("profiles").select("id, display_name, phone, email").in("id", ids)
      : { data: [] };
    const porId = new Map((profiles ?? []).map((p: any) => [p.id, p]));
    const { apiWhatsAppOnline } = await import("@/lib/viperconnect");
    return {
      apiOnline: await apiWhatsAppOnline(),
      itens: (filas ?? []).map((f: any) => ({
        id: f.id,
        nome: porId.get(f.user_id)?.display_name ?? "—",
        telefone: porId.get(f.user_id)?.phone ?? "",
        tipo: f.tipo === "grupo" ? "Grupo" : "Boas-vindas",
        status: f.status,
        tentativas: f.tentativas,
        erro: f.ultimo_erro,
        horario: f.enviado_em ?? f.atualizado_em,
      })),
    };
  });

/** Reenvio manual: volta para pendente e processa na hora se a API estiver online. */
export const reenviarFilaWhatsApp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("whatsapp_fila")
      .update({ status: "pendente", tentativas: 0, atualizado_em: new Date().toISOString() })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    const { processarFilaWhatsApp } = await import("@/lib/viperconnect");
    return processarFilaWhatsApp();
  });
