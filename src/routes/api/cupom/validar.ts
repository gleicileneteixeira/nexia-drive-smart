import { createFileRoute } from "@tanstack/react-router";
import { lerOfertaServidor } from "@/lib/oferta-servidor.server";
import { cupomValido } from "@/lib/oferta-24h";

// Valida cupom da live no servidor sem revelar o código.
export const Route = createFileRoute("/api/cupom/validar")({
  server: { handlers: { POST: async ({ request }) => {
    try {
      const { codigo } = await request.json();
      const { cupom } = await lerOfertaServidor();
      const valido = Boolean(codigo && cupomValido(cupom, String(codigo)));
      return new Response(JSON.stringify({
        valido,
        tipo: valido ? cupom!.tipo : null,
        valor: valido ? cupom!.valor : null,
      }), { headers: { "Content-Type": "application/json" } });
    } catch {
      return new Response(JSON.stringify({ valido: false }), { headers: { "Content-Type": "application/json" } });
    }
  } } },
});
