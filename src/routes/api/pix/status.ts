import { createFileRoute } from "@tanstack/react-router";
import { getPixChargeStatus, isEfiConfigured } from "@/lib/efi-pay.server";
import { getPlanDays } from "@/lib/subscription";

function isSupabaseConfigured(): boolean {
  return !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

export const Route = createFileRoute("/api/pix/status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const txid = new URL(request.url).searchParams.get("txid");
          if (!txid) return json({ error: "Missing txid parameter." }, 400);

          let currentStatus = "ATIVA";
          if (!isSupabaseConfigured()) return json({ status: currentStatus });

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: tx, error: txErr } = await supabaseAdmin
            .from("pix_transactions")
            .select("status, user_id, plan_type, amount, created_at")
            .eq("txid", txid)
            .single();
          if (txErr || !tx) return json({ status: currentStatus });

          currentStatus = tx.status;
          let transicionou = false;

          if (currentStatus === "ATIVA" && isEfiConfigured()) {
            try {
              const efiStatus = await getPixChargeStatus(txid);
              if (efiStatus === "CONCLUIDA" || efiStatus === "paid") {
                currentStatus = "CONCLUIDA";
                transicionou = true;
                await supabaseAdmin
                  .from("pix_transactions")
                  .update({ status: "CONCLUIDA", updated_at: new Date().toISOString() })
                  .eq("txid", txid);
              }
            } catch (efiErr) {
              console.error("Erro ao verificar status na EFI Pay:", efiErr);
            }
          }

          if (currentStatus === "CONCLUIDA") {
            // Libera (ou repara, se o webhook confirmou mas a ativação
            // falhou) e responde NA HORA. Boas-vindas/entitlements nunca
            // prendem a resposta: com a API do WhatsApp caída, o await da
            // boas-vindas segurava o polling e a tela não saía do QR.
            const days = getPlanDays(tx.plan_type ?? "6_months", tx.amount);
            const base = tx.created_at ? new Date(tx.created_at) : new Date();
            const expires = new Date(base);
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

            void (async () => {
              try {
                const { registrarCompraOferta } = await import("@/lib/oferta-servidor.server");
                await registrarCompraOferta(tx.user_id, txid, tx.plan_type);
                if (transicionou) {
                  const { sendPixWelcomeForUser } = await import("@/lib/viperconnect");
                  await sendPixWelcomeForUser(tx.user_id);
                }
              } catch (err) {
                console.error("Pós-confirmação Pix (entitlements/boas-vindas):", err);
              }
            })();
          }

          return json({ status: currentStatus });
        } catch (err) {
          console.error("Erro no handler /api/pix/status:", err);
          return json(
            { error: err instanceof Error ? err.message : "Internal Server Error" },
            500,
          );
        }
      },
    },
  },
});
