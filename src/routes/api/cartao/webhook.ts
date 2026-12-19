import { createFileRoute } from "@tanstack/react-router";
import { getNotificationChargeIds, isCardEnabled } from "@/lib/efi-card.server";
import { confirmarPagamentoCartao } from "@/lib/cartao-oferta.server";

// Webhook do cartão (notification_url da cobrança Efí Cobranças) —
// rota NOVA, não existia na main. O POST traz só um token de
// notificação (JSON ou form); os dados reais são buscados na Efí com
// autenticação e cada cobrança é confirmada de novo (paid + valor
// inteiro do pedido + perfil ativado) antes de liberar. Aviso
// forjado sem token válido da Efí não libera nada.
export const Route = createFileRoute("/api/cartao/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ok = () =>
          new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        if (!isCardEnabled()) return ok(); // desligado: nada libera
        try {
          let notification: string | null = null;
          const tipo = request.headers.get("content-type") ?? "";
          if (tipo.includes("application/json")) {
            const body: any = await request.json().catch(() => ({}));
            notification = typeof body?.notification === "string" ? body.notification : null;
          } else {
            const form = await request.formData().catch(() => null);
            const valor = form?.get("notification");
            notification = typeof valor === "string" ? valor : null;
          }
          if (!notification) return ok();
          const chargeIds = await getNotificationChargeIds(notification);
          for (const chargeId of chargeIds) {
            await confirmarPagamentoCartao(`card_${chargeId}`);
          }
        } catch (err) {
          // 200 mesmo assim: a Efí não bloqueia o webhook e o polling
          // do checkout reconcilia se o pagamento for real.
          console.error("Webhook cartão:", err instanceof Error ? err.message : err);
        }
        return ok();
      },
    },
  },
});
