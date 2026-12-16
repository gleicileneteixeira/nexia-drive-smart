import { createFileRoute } from "@tanstack/react-router";
import { createCardCharge, isCardEnabled } from "@/lib/efi-card.server";
import { getPlanDays } from "@/lib/subscription";

// Preço definido NO SERVIDOR, nunca pelo navegador (oferta única
// R$ 29,90 vitalício). "amount" do cliente é ignorado.
const PLAN_PRICES: Record<string, number> = { "6_months": 29.9 };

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
          const { userId, planType, paymentToken, customer } = body ?? {};
          const amount = PLAN_PRICES[planType];
          const addr = customer?.billingAddress;
          const customerOk =
            customer?.name?.trim() &&
            String(customer?.cpf ?? "").replace(/\D/g, "").length === 11 &&
            /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(customer?.email ?? "") &&
            String(customer?.phone ?? "").replace(/\D/g, "").length >= 10 &&
            addr?.street?.trim() && addr?.number?.trim() && addr?.neighborhood?.trim() &&
            String(addr?.zipcode ?? "").replace(/\D/g, "").length === 8 &&
            addr?.city?.trim() && /^[A-Za-z]{2}$/.test(addr?.state ?? "");
          if (!userId || !amount || !paymentToken || !customerOk) {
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
            const { error: insertErr } = await supabaseAdmin.from("pix_transactions").insert({
              user_id: userId,
              txid,
              amount,
              plan_type: planType,
              status: paid ? "CONCLUIDA" : "ATIVA",
            });
            if (insertErr) console.error("Cartão: falha ao registrar transação", insertErr.message);
            if (paid) {
              // Mesmo fluxo de liberação do Pix.
              const days = getPlanDays(planType, amount);
              const expires = new Date();
              expires.setDate(expires.getDate() + days);
              const { error: profileErr } = await supabaseAdmin
                .from("profiles")
                .update({
                  status: "ativo",
                  expires_at: expires.toISOString(),
                  access_reason: "pago",
                  updated_at: new Date().toISOString(),
                })
                .eq("id", userId);
              if (profileErr) console.error("Cartão: falha ao liberar acesso", profileErr.message);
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
