import { createFileRoute } from "@tanstack/react-router";
import { getCardChargeStatus, isCardEnabled } from "@/lib/efi-card.server";
import { getPlanDays } from "@/lib/subscription";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// Consulta de status do cartão (análise antifraude pode demorar).
// Reaproveita pix_transactions e o mesmo fluxo de liberação do Pix.
export const Route = createFileRoute("/api/cartao/status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!isCardEnabled()) return json({ error: "Cartão indisponível." }, 404);
        const txid = new URL(request.url).searchParams.get("txid");
        if (!txid?.startsWith("card_")) return json({ error: "txid inválido." }, 400);
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: tx } = await supabaseAdmin
            .from("pix_transactions")
            .select("status, user_id, plan_type, amount")
            .eq("txid", txid)
            .single();
          if (!tx) return json({ status: "ATIVA" });
          if (tx.status === "CONCLUIDA") return json({ status: "CONCLUIDA" });

          const efiStatus = await getCardChargeStatus(txid.replace("card_", ""));
          if (efiStatus === "paid") {
            // Reivindica a confirmação uma única vez: consultas simultâneas
            // não repetem liberação nem boas-vindas.
            const { data: claimed } = await supabaseAdmin
              .from("pix_transactions")
              .update({ status: "CONCLUIDA", updated_at: new Date().toISOString() })
              .eq("txid", txid)
              .neq("status", "CONCLUIDA")
              .select("txid");
            if (!claimed?.length) return json({ status: "CONCLUIDA" });
            const days = getPlanDays(tx.plan_type, tx.amount);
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
              .eq("id", tx.user_id);
            const { sendPixWelcomeForUser } = await import("@/lib/viperconnect");
            await sendPixWelcomeForUser(tx.user_id);
            return json({ status: "CONCLUIDA" });
          }
          if (efiStatus === "canceled" || efiStatus === "unpaid") {
            await supabaseAdmin
              .from("pix_transactions")
              .update({ status: "CANCELADA", updated_at: new Date().toISOString() })
              .eq("txid", txid)
              .neq("status", "CONCLUIDA");
            return json({ status: "CANCELADA" });
          }
          return json({ status: "ATIVA" });
        } catch (err) {
          console.error("Erro /api/cartao/status:", err instanceof Error ? err.message : err);
          return json({ status: "ATIVA" });
        }
      },
    },
  },
});
