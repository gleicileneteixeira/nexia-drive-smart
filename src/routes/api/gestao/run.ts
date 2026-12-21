import { createFileRoute } from "@tanstack/react-router";
import { rodarGestaoPotente } from "@/lib/fluxos-potentes.server";

// Endpoint do agendador da Gestão de fluxos (follow-up/recuperação,
// fila alternada 1 atrasado + 1 do dia a cada 30min).
// ESTE ERA O BURACO: rodarGestaoPotente existia na main, mas nenhuma
// rota chamava — /api/gestao/run respondia 404 e a fila nunca andava,
// mesmo com todos os interruptores ligados.
// POST /api/gestao/run a cada 10-15min (cron-job.org), mesmo segredo
// do follow-up da oferta e da fila do WhatsApp:
// header Authorization: Bearer <FOLLOWUP_CRON_SECRET ou CRON_SECRET>.
// Sem segredo configurado recusa tudo (fail closed). As travas de
// disparo (geral + fluxo + coluna + aprovação + emergência + janela
// 08h-20h + anti-ban) continuam dentro de rodarGestaoPotente:
// agendador chamando NÃO liga disparo nenhum sozinho.
// Cada execução grava um evento 'execucao' em gestao_fluxo_log para
// o painel/logs mostrarem última rodada, enviados e motivo.
function autorizado(request: Request): boolean {
  const secret = (process.env.FOLLOWUP_CRON_SECRET || process.env.CRON_SECRET || "").trim();
  if (!secret) return false;
  const auth = (request.headers.get("authorization") || "").trim();
  const header = (request.headers.get("x-followup-secret") || "").trim();
  return auth === `Bearer ${secret}` || header === secret;
}

export const Route = createFileRoute("/api/gestao/run")({
  server: {
    handlers: {
      GET: async () =>
        new Response(JSON.stringify({ ok: true, service: "gestao-fluxos" }), {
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
          const resumo: any = await rodarGestaoPotente(inicio);
          await registrarExecucao("registrado", resumo?.enviados ?? 0, resumo?.motivo ?? null);
          return new Response(JSON.stringify({ ok: true, ...resumo }), {
            status: 200, headers: { "Content-Type": "application/json" },
          });
        } catch (err: any) {
          await registrarExecucao("falhou", 0, String(err?.message ?? err).slice(0, 300));
          return new Response(JSON.stringify({ error: err?.message ?? "erro" }), {
            status: 500, headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});

async function registrarExecucao(status: string, enviados: number, detalhe: string | null) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("gestao_fluxo_log").insert({
      tipo: "execucao",
      status,
      detalhe: JSON.stringify({ enviados, motivo: detalhe }).slice(0, 300),
    });
    if (error) console.error("gestao/run: não gravou execução:", error.message);
  } catch (err) {
    console.error("gestao/run: não gravou execução:", err);
  }
}
