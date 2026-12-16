import { createFileRoute } from "@tanstack/react-router";
import { processarFilaWhatsApp } from "@/lib/viperconnect";

// Fila de reenvio WhatsApp — endpoint do agendador.
//
// POST /api/whatsapp/fila → testa se a API está online; voltou online,
// reenvia boas-vindas/grupo pendentes (sem duplicar). API caída: não
// mexe em ninguém. Chamar a cada poucos minutos (agendador externo,
// mesmo segredo do follow-up Pix: FOLLOWUP_CRON_SECRET/CRON_SECRET).
// GET → saúde do endpoint, sem dados.

function isAuthorized(request: Request): boolean {
  const secret = (process.env.FOLLOWUP_CRON_SECRET || process.env.CRON_SECRET || "").trim();
  if (!secret) return false;
  const auth = (request.headers.get("authorization") || "").trim();
  const header = (request.headers.get("x-followup-secret") || "").trim();
  return auth === `Bearer ${secret}` || header === secret;
}

export const Route = createFileRoute("/api/whatsapp/fila")({
  server: {
    handlers: {
      GET: async () =>
        new Response(JSON.stringify({ ok: true, service: "whatsapp-fila" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      POST: async ({ request }) => {
        if (!isAuthorized(request)) {
          return new Response(JSON.stringify({ error: "Unauthorized." }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }
        try {
          const summary = await processarFilaWhatsApp();
          return new Response(JSON.stringify(summary), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (err) {
          console.error("Erro na fila WhatsApp:", err);
          return new Response(
            JSON.stringify({ error: err instanceof Error ? err.message : "Internal Server Error" }),
            { status: 500, headers: { "Content-Type": "application/json" } },
          );
        }
      },
    },
  },
});
