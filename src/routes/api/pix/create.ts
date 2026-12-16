import { createFileRoute } from "@tanstack/react-router";
import { createPixCharge, isEfiConfigured } from "@/lib/efi-pay.server";

function isSupabaseConfigured(): boolean {
  return !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

// Preço definido NO SERVIDOR, nunca pelo navegador: oferta única
// R$ 29,90 vitalício. Qualquer "amount" vindo do cliente é ignorado,
// para ninguém gerar cobrança de centavos e liberar o acesso.
const PLAN_PRICES: Record<string, number> = {
  "6_months": 29.9,
};

export const Route = createFileRoute("/api/pix/create")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = await request.json();
          const { userId, itens, cupom } = body ?? {};
          let planType = body?.planType;
          let amount = PLAN_PRICES[planType];
          let pedido: any = null;

          if (!userId || (!amount && !Array.isArray(itens))) {
            return new Response(JSON.stringify({ error: "Plano inválido." }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }

          let profileName = "Cliente Nexia";
          let profileCpf = "";

          // Try to load Supabase admin for profile lookup
          if (isSupabaseConfigured()) {
            try {
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

              const { data: profile, error: profileErr } = await supabaseAdmin
                .from("profiles")
                .select("display_name, cpf, created_at")
                .eq("id", userId)
                .single();

              if (profileErr || !profile) {
                return new Response(JSON.stringify({ error: "Conta não encontrada." }), {
                  status: 400,
                  headers: { "Content-Type": "application/json" },
                });
              }
              profileName = profile.display_name || "Cliente Nexia";
              profileCpf = profile.cpf || "";
              // Oferta 24h: total SEMPRE do servidor (itens + cupom live).
              if (Array.isArray(itens) && itens.length) {
                const { lerOfertaServidor, calcularPedido, planTypeOferta } =
                  await import("@/lib/oferta-servidor.server");
                const { cfg, cupom: cupomCfg } = await lerOfertaServidor();
                pedido = calcularPedido(itens, profile.created_at, cfg, cupomCfg, cupom);
                if (!pedido) {
                  return new Response(JSON.stringify({ error: "Oferta não disponível para este cadastro. Recarregue a página." }), {
                    status: 400, headers: { "Content-Type": "application/json" },
                  });
                }
                amount = pedido.total;
                planType = planTypeOferta(pedido.itens);
              }
            } catch (dbErr) {
              console.warn("Erro ao buscar perfil:", (dbErr as Error).message);
              return new Response(JSON.stringify({ error: "Não foi possível gerar a cobrança. Tente de novo." }), {
                status: 500,
                headers: { "Content-Type": "application/json" },
              });
            }
          } else {
            console.warn("Supabase admin não configurado — usando dados de simulação.");
          }

          // 1. Call EFI Pay (or generate mock if not configured)
          const pix = await createPixCharge({
            amount,
            cpf: profileCpf,
            name: profileName,
          });

          // 2. Try to save transaction to database
          if (isSupabaseConfigured()) {
            try {
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
              const { error: insertErr } = await supabaseAdmin
                .from("pix_transactions")
                .insert({
                  user_id: userId,
                  txid: pix.txid,
                  amount: amount,
                  plan_type: planType,
                  status: "ATIVA",
                  pix_copia_e_cola: pix.pixCopiaECola,
                  qrcode_base64: pix.qrcodeBase64,
                });
              // Sem registro, o pagamento não libera acesso: melhor falhar
              // antes de mostrar o QR do que a pessoa pagar e ficar travada.
              if (insertErr) throw insertErr;
            } catch (saveErr) {
              console.warn("Não foi possível salvar transação:", (saveErr as Error).message);
              return new Response(JSON.stringify({ error: "Não foi possível gerar a cobrança. Tente de novo." }), {
                status: 500,
                headers: { "Content-Type": "application/json" },
              });
            }
          }

          return new Response(JSON.stringify({
            total: amount, desconto: pedido?.desconto ?? 0,
            txid: pix.txid,
            pixCopiaECola: pix.pixCopiaECola,
            qrcodeBase64: pix.qrcodeBase64,
          }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });

        } catch (err) {
          console.error("Erro no handler /api/pix/create:", err);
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
