import { createFileRoute } from "@tanstack/react-router";
import { getPixChargeStatus, isEfiConfigured } from "@/lib/efi-pay.server";
import { getPlanDays } from "@/lib/subscription";

function isSupabaseConfigured(): boolean {
  return !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export const Route = createFileRoute("/api/pix/status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const url = new URL(request.url);
          const txid = url.searchParams.get("txid");

          if (!txid) {
            return new Response(JSON.stringify({ error: "Missing txid parameter." }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }



          let currentStatus = "ATIVA";

          // Try DB lookup
          if (isSupabaseConfigured()) {
            try {
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

              const { data: tx, error: txErr } = await supabaseAdmin
                .from("pix_transactions")
                .select("status, user_id, plan_type, amount, created_at")
                .eq("txid", txid)
                .single();

              if (!txErr && tx) {
                currentStatus = tx.status;

                if (currentStatus === "ATIVA" && isEfiConfigured()) {
                  try {
                    const efiStatus = await getPixChargeStatus(txid);
                    if (efiStatus === "CONCLUIDA" || efiStatus === "paid") {
                      currentStatus = "CONCLUIDA";
                      await supabaseAdmin
                        .from("pix_transactions")
                        .update({ status: "CONCLUIDA", updated_at: new Date().toISOString() })
                        .eq("txid", txid);

                      const days = getPlanDays(tx.plan_type, tx.amount);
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

                      // Boas-vindas: este é o caminho que quase sempre confirma
                      // antes do webhook da EFI. O envio nunca bloqueia a resposta.
                      const { sendPixWelcomeForUser } = await import("@/lib/viperconnect");
                      { const { registrarCompraOferta } = await import("@/lib/oferta-servidor.server");
                        await registrarCompraOferta(tx.user_id, txid, tx.plan_type); }
                      await sendPixWelcomeForUser(tx.user_id);
                    }
                  } catch (efiErr) {
                    console.error("Erro ao verificar status na EFI Pay:", efiErr);
                  }
                }
              }
            } catch (dbErr) {
              console.warn("Supabase admin não disponível:", (dbErr as Error).message);
            }
          }

          return new Response(JSON.stringify({ status: currentStatus }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });

        } catch (err) {
          console.error("Erro no handler /api/pix/status:", err);
          return new Response(JSON.stringify({ 
            error: err instanceof Error ? err.message : "Internal Server Error" 
          }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
