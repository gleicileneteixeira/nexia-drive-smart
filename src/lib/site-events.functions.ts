import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  isSiteEvent,
  limparOrigem,
  montarFunil,
  type FunilEtapaResultado,
  type SiteEventRow,
} from "@/lib/site-events";

/**
 * Registro de eventos do funil (público, lista fechada, sem dado pessoal)
 * + leitura do funil SOMENTE super admin, para a Central.
 * Tabela Postgres comum `site_events` — sai do Supabase junto com o resto.
 */

export const recordSiteEvent = createServerFn({ method: "POST" })
  .inputValidator((d: {
    event: string;
    sessionId: string;
    origem?: string | null;
    aparelho?: string | null;
  }) => d)
  .handler(async ({ data }) => {
    // Lista fechada: evento fora dela é ignorado em silêncio.
    if (!isSiteEvent(data.event)) return { ok: false };
    const sessionId = typeof data.sessionId === "string"
      ? data.sessionId.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 64)
      : "";
    if (sessionId.length < 8) return { ok: false };
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await (supabaseAdmin as any).from("site_events").insert({
        event: data.event,
        session_id: sessionId,
        origem: limparOrigem(data.origem),
        aparelho: data.aparelho === "celular" ? "celular" : "computador",
      });
      // Tabela ainda não criada (SQL pendente): não quebra a venda.
      return { ok: !error };
    } catch {
      return { ok: false };
    }
  });

async function requireSuperAdmin(context: { userId: string }): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
  const { data: u } = await supabaseAdmin.auth.admin.getUserById(context.userId);
  if (u?.user?.email !== SUPER_ADMIN_EMAIL) throw new Error("Acesso negado.");
}

export interface FunilResposta {
  dias: number;
  tabelaPronta: boolean;
  etapas: FunilEtapaResultado[];
  origens: Array<{ origem: string; sessoes: number }>;
}

export const getFunilSite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { dias?: number }) => d)
  .handler(async ({ data, context }): Promise<FunilResposta> => {
    await requireSuperAdmin(context);
    const dias = data.dias === 1 || data.dias === 30 ? data.dias : 7;
    const desde = new Date(Date.now() - dias * 86400000).toISOString();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const rows: Array<SiteEventRow & { origem: string | null }> = [];
    const PAGE = 1000;
    for (let from = 0; from < 50000; from += PAGE) {
      const { data: page, error } = await (supabaseAdmin as any)
        .from("site_events")
        .select("event, session_id, origem, created_at")
        .gte("created_at", desde)
        .order("created_at", { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) {
        return { dias, tabelaPronta: false, etapas: montarFunil([]), origens: [] };
      }
      rows.push(...(page ?? []));
      if (!page || page.length < PAGE) break;
    }
    const origemMap = new Map<string, Set<string>>();
    for (const r of rows) {
      if (r.event !== "landing_view") continue;
      const o = r.origem || "direto/sem registro";
      if (!origemMap.has(o)) origemMap.set(o, new Set());
      origemMap.get(o)!.add(r.session_id);
    }
    return {
      dias,
      tabelaPronta: true,
      etapas: montarFunil(rows),
      origens: Array.from(origemMap.entries())
        .map(([origem, s]) => ({ origem, sessoes: s.size }))
        .sort((a, b) => b.sessoes - a.sessoes)
        .slice(0, 10),
    };
  });
