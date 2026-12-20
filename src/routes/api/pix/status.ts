import { createFileRoute } from "@tanstack/react-router";
import { getPixCharge, isEfiConfigured } from "@/lib/efi-pay.server";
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
              // SEGURANÇA: além do status, exigir valor pago >=
              // tx.amount (definido no servidor, já com
              // kit/grupo/código da live). Cobrança concluída por
              // valor menor não libera acesso.
              const cob = await getPixCharge(txid);
              const esperadoCentavos = Math.round((Number(tx.amount) || 0) * 100);
              const pagoCentavos = Math.round(cob.valorPago * 100);
              if (
                (cob.status === "CONCLUIDA" || cob.status === "paid") &&
                esperadoCentavos > 0 && pagoCentavos >= esperadoCentavos
              ) {
                currentStatus = "CONCLUIDA";
                transicionou = true;
                // NÃO marca CONCLUIDA ainda: se o perfil falhar, a tx
                // continua ATIVA e o próximo polling repara + boas-vindas.
              } else if (cob.status === "CONCLUIDA" || cob.status === "paid") {
                console.warn(
                  `Polling Pix NÃO liberado para txid ${txid}: ` +
                    `valorPago=${cob.valorPago} esperado=${tx.amount}.`,
                );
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
            const { data: perfilAtivado, error: perfilErr } = await supabaseAdmin
              .from("profiles")
              .update({
                status: "ativo",
                expires_at: expires.toISOString(),
                access_reason: "pago",
                updated_at: new Date().toISOString(),
              })
              .eq("id", tx.user_id)
              .select("id");
            if (perfilErr || !perfilAtivado?.length) {
              // Pago na Efí, perfil não ativou: NÃO dizer CONCLUIDA
              // (checkout sairia do QR e cairia na oferta de novo).
              // Polling continua e repara sozinho quando o banco voltar.
              console.error(`Polling Pix: tx ${txid} paga, perfil NÃO ativado:`, perfilErr ?? "perfil não encontrado");
              return json({ status: "ATIVA", liberacaoPendente: true });
            }
            if (transicionou) {
              const { error: txErr } = await supabaseAdmin
                .from("pix_transactions")
                .update({ status: "CONCLUIDA", updated_at: new Date().toISOString() })
                .eq("txid", txid);
              if (txErr) console.error(`Polling Pix: perfil ativado, tx ${txid} não marcada:`, txErr);
            }

            // Aguardar de verdade: função solta (void) pode morrer
            // quando a resposta sai no serverless, deixando pago sem
            // entitlements/boas-vindas. Entitlement falhando volta
            // ATIVA+pendente (polling repara); WhatsApp falhando não
            // prende quem já pagou.
            try {
              const { registrarCompraOferta } = await import("@/lib/oferta-servidor.server");
              await registrarCompraOferta(tx.user_id, txid, tx.plan_type);
            } catch (err) {
              console.error("Pós-confirmação Pix (entitlements):", err);
              return json({ status: "ATIVA", liberacaoPendente: true });
            }
            { const { confirmarComissaoAfiliada } = await import("@/lib/afiliadas-venda.server");
              await confirmarComissaoAfiliada(txid); }
            { const { confirmarRepassesParcerias } = await import("@/lib/parcerias-venda.server");
              await confirmarRepassesParcerias({ transacaoId: txid, valorCentavos: Math.round(Number(tx.amount) * 100), origem: "pix" }); }
            if (transicionou) {
              try {
                const { sendPixWelcomeForUser } = await import("@/lib/viperconnect");
                await sendPixWelcomeForUser(tx.user_id);
              } catch (err) {
                console.error("Boas-vindas Pix falhou (acesso segue):", err);
              }
            }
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
