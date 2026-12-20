import { createFileRoute } from "@tanstack/react-router";
import { runFollowupOferta } from "@/lib/followup-oferta.server";

// Endpoint do agendador do follow-up da oferta (leads/pendentes parados).
// ESTE ERA O BURACO: runFollowupOferta existia mas ninguém chamava.
// POST /api/followup/run a cada 10-15min (cron-job.org ou Vercel Cron),
// header Authorization: Bearer <FOLLOWUP_CRON_SECRET ou CRON_SECRET>.
// Sem segredo configurado recusa tudo (fail closed). Idempotente:
// unique user+marco impede duplicar. Cada execução grava status
// (followup_execucoes) para o painel mostrar última/erro/próxima.
function autorizado(request: Request): boolean {
  const secret = (process.env.FOLLOWUP_CRON_SECRET || process.env.CRON_SECRET || "").trim();
  if (!secret) return false;
  const auth = (request.headers.get("authorization") || "").trim();
  const header = (request.headers.get("x-followup-secret") || "").trim();
  return auth === `Bearer ${secret}` || header === secret;
}

export const Route = createFileRoute("/api/followup/run")({
  server: {
    handlers: {
      GET: async () =>
        new Response(JSON.stringify({ ok: true, service: "followup-oferta" }), {
          status: 200, headers: { "Content-Type": "application/json" },
        }),
      POST: async ({ request }) => {
        if (!autorizado(request)) {
          return new Response(JSON.stringify({ error: "Unauthorized." }), {
            status: 401, headers: { "Content-Type": "application/json" },
          });
        }
        const inicio = new Date();
        try {
          const resumo: any = await runFollowupOferta(inicio);
          await registrarExecucao(inicio, "ok", resumo?.enviados ?? 0, resumo?.motivo ?? null);
          return new Response(JSON.stringify({ ok: true, ...resumo }), {
            status: 200, headers: { "Content-Type": "application/json" },
          });
        } catch (err: any) {
          await registrarExecucao(inicio, "erro", 0, String(err?.message ?? err).slice(0, 300));
          return new Response(JSON.stringify({ error: err?.message ?? "erro" }), {
            status: 500, headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});

async function registrarExecucao(quando: Date, status: string, enviados: number, detalhe: string | null) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("followup_execucoes").insert({
      executado_em: quando.toISOString(), status, enviados, detalhe,
    });
  } catch { /* tabela ainda não criada: não quebra o envio */ }
}
