import { createFileRoute } from "@tanstack/react-router";
import { isCardEnabled } from "@/lib/efi-card.server";
import { confirmarPagamentoCartao } from "@/lib/cartao-oferta.server";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

// Consulta de status do cartão (análise antifraude pode demorar).
// Mesma conferência da criação/webhook: só libera com cobrança
// "paid" confirmada na Efí pelo valor inteiro do pedido e perfil
// ativado e conferido (ver cartao-oferta.server). Erro aqui volta
// ATIVA (retryável pelo polling), nunca sucesso falso.
export const Route = createFileRoute("/api/cartao/status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!isCardEnabled()) return json({ error: "Cartão indisponível." }, 404);
        const txid = new URL(request.url).searchParams.get("txid");
        if (!txid?.startsWith("card_")) return json({ error: "txid inválido." }, 400);
        try {
          const resultado = await confirmarPagamentoCartao(txid);
          return json(resultado);
        } catch (err) {
          console.error("Erro /api/cartao/status:", err instanceof Error ? err.message : err);
          return json({ status: "ATIVA", liberacaoPendente: true });
        }
      },
    },
  },
});
