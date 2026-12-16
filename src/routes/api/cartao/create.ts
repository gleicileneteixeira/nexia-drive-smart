import { createFileRoute } from "@tanstack/react-router";
import { createCardCharge, isCardEnabled } from "@/lib/efi-card.server";
import { getPlanDays } from "@/lib/subscription";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export const Route = createFileRoute("/api/cartao/create")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Bloqueado por padrão: sem a flag, a rota nem existe para o cliente.
        if (!isCardEnabled()) return json({ error: "Cartão indisponível." }, 404);
        try {
          const body = await request.json();
          const { userId, planType, amount, paymentToken, customer } = body ?? {};
          if (!userId || !planType || !amount || !paymentToken || !customer) {
            return json({ error: "Dados incompletos. Confira e tente de novo." }, 400);
          }
          const charge = await createCardCharge({
            amountCents: Math.round(Number(amount) * 100),
            paymentToken,
            customer,
            customId: `${userId}:${planType}`,
          });
          const txid = `card_${charge.chargeId}`;
          const paid = charge.status === "paid";

          if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            await supabaseAdmin.from("pix_transactions").insert({
              user_id: userId,
              txid,
              amount,
              plan_type: planType,
              status: paid ? "CONCLUIDA" : "ATIVA",
            });
            if (paid) {
              // Mesmo fluxo de liberação do Pix.
              const days = getPlanDays(planType, amount);
              const expires = new Date();
              expires.setDate(expires.getDate() + days);
              await supabaseAdmin
                .from("profiles")
                .update({
                  status: "ativo",
                  expires_at: expires.toISOString(),
                  access_reason: "pago",
                  updated_at: new Date().toISOString(),
                })
                .eq("id", userId);
              const { sendPixWelcomeForUser } = await import("@/lib/viperconnect");
              await sendPixWelcomeForUser(userId);
            }
          }
          return json({ txid, status: paid ? "CONCLUIDA" : charge.status });
        } catch (err) {
          if (err instanceof Error && err.message === "card_declined") {
            return json(
              { error: "Cartão recusado. Confira os dados ou tente outro cartão." },
              402,
            );
          }
          console.error("Erro /api/cartao/create:", err instanceof Error ? err.message : err);
          return json({ error: "Não foi possível processar o cartão. Tente de novo." }, 500);
        }
      },
    },
  },
});
