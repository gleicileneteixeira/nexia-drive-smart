import { createFileRoute } from "@tanstack/react-router";
import { createCardCharge, isCardEnabled, type CardCustomer } from "@/lib/efi-card.server";
import { confirmarPagamentoCartao } from "@/lib/cartao-oferta.server";
import type { ItemOferta } from "@/lib/oferta-24h";
import { inserirTransacaoPagamento } from "@/lib/metodo-pagamento";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

// Venda simples (oferta desligada): preço fixo NO SERVIDOR, igual ao Pix.
const PLAN_PRICES: Record<string, number> = { "6_months": 37.9 };

// Cartão de crédito 1x (sem parcelar), no fluxo da oferta e na venda
// simples. O total é SEMPRE calculado no servidor, pelo mesmo caminho
// do Pix (calcularPedido: kit R$37,90 na janela/código da live; pedido
// simulado R$37,90 + material R$18,90 + grupo R$12,90 conforme as
// marcações). Qualquer "amount" vindo do navegador é ignorado —
// ninguém cobra centavos e libera o acesso.
// Número/CVV do cartão nunca chegam aqui: só o payment_token gerado
// no navegador pela biblioteca oficial da Efí.
export const Route = createFileRoute("/api/cartao/create")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Bloqueado por padrão: sem flag + payee code, a rota não existe.
        if (!isCardEnabled()) return json({ error: "Cartão indisponível." }, 404);
        try {
          const body = await request.json().catch(() => null);
          const { userId, itens, planType, paymentToken, customer } = body ?? {};
          const cupom = typeof body?.cupom === "string" ? body.cupom : undefined;
          // Defesa em profundidade: número/CVV jamais no servidor.
          if (body?.cardNumber || body?.cvv || customer?.number || customer?.cvv) {
            return json({ error: "Dados do cartão inválidos." }, 400);
          }
          const addr = customer?.billingAddress;
          const customerOk =
            typeof userId === "string" && !!userId && !!paymentToken &&
            customer?.name?.trim() &&
            String(customer?.cpf ?? "").replace(/\D/g, "").length === 11 &&
            /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(customer?.email ?? "") &&
            String(customer?.phone ?? "").replace(/\D/g, "").length >= 10 &&
            addr?.street?.trim() && addr?.number?.trim() && addr?.neighborhood?.trim() &&
            String(addr?.zipcode ?? "").replace(/\D/g, "").length === 8 &&
            addr?.city?.trim() && /^[A-Za-z]{2}$/.test(addr?.state?.trim() ?? "");
          if (!customerOk) {
            return json({ error: "Dados incompletos. Confira e tente de novo." }, 400);
          }
          if (!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)) {
            // Sem banco não há registro/liberação: não cobrar às cegas.
            return json({ error: "Não foi possível processar o cartão. Tente de novo." }, 500);
          }
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: profile, error: profileErr } = await supabaseAdmin
            .from("profiles")
            .select("created_at, display_name, email, phone, cpf")
            .eq("id", userId)
            .single();
          if (profileErr || !profile) {
            return json({ error: "Conta não encontrada." }, 400);
          }

          // Total no servidor: oferta (itens+cupom) ou venda simples.
          let amount: number;
          let plan: string;
          if (Array.isArray(itens) && itens.length) {
            const { lerOfertaServidor, calcularPedido, planTypeOferta, lerPresenteOferta } =
              await import("@/lib/oferta-servidor.server");
            const { cfg, cupom: cupomCfg } = await lerOfertaServidor();
            const pedido = calcularPedido(
              itens as ItemOferta[], profile.created_at, cfg, cupomCfg, cupom,
              await lerPresenteOferta(userId),
            );
            if (!pedido) {
              return json(
                { error: "Oferta não disponível para este cadastro. Recarregue a página." },
                400,
              );
            }
            amount = pedido.total;
            plan = planTypeOferta(pedido.itens);
          } else if (PLAN_PRICES[planType]) {
            // Venda simples só quando ela é a oferta vigente, igual ao
            // /api/pix/create atual: com a oferta 3h/separada ligada,
            // planType solto NÃO pode furar a janela e liberar tudo
            // por R$37,90 fora dela.
            const { lerOfertaServidor } = await import("@/lib/oferta-servidor.server");
            const { dentroDaJanela, itensPermitidos } = await import("@/lib/oferta-24h");
            const { cfg } = await lerOfertaServidor();
            const permitidos = itensPermitidos(dentroDaJanela(profile.created_at, cfg), cfg);
            if (!(permitidos.length === 1 && permitidos[0] === "kit")) {
              return json(
                { error: "Escolha uma oferta na página e tente de novo." },
                400,
              );
            }
            amount = PLAN_PRICES[planType];
            plan = planType;
          } else {
            return json({ error: "Plano inválido." }, 400);
          }

          const charge = await createCardCharge({
            amountCents: Math.round(amount * 100),
            paymentToken,
            customer: customer as CardCustomer,
            customId: `${userId}:${plan}`,
          });
          const txid = `card_${charge.chargeId}`;

          const { error: insertErr } = await inserirTransacaoPagamento(supabaseAdmin, {
              user_id: userId,
              txid,
              amount,
              plan_type: plan,
              status: "ATIVA",
            }, "cartao");
          if (insertErr) {
            // O cartão já foi cobrado: registrar o erro alto para
            // reconciliação manual e responder visível (202), nunca
            // sucesso falso. Sem a tx gravada, status/webhook não
            // têm o que confirmar — conferir pelo charge_id na Efí.
            console.error(
              `Cartão ${txid} cobrado (R$ ${amount}) mas NÃO gravado:`,
              insertErr.message,
            );
            return json(
              { txid, total: amount, status: "ATIVA", liberacaoPendente: true,
                error: "Pagamento recebido, liberação em conferência. Não pague de novo; aguarde alguns minutos." },
              202,
            );
          }

          const { registrarVendaAfiliadaPendente } = await import("@/lib/afiliadas-venda.server");
          await registrarVendaAfiliadaPendente({
            ref: body?.ref, transacaoId: txid,
            valorCentavos: Math.round(amount * 100),
            compradora: { userId, nome: profile.display_name, email: profile.email ?? customer.email,
              cpf: profile.cpf ?? customer.cpf, telefone: profile.phone ?? customer.phone },
          });
          const { registrarRepassesParceriasPendentes } = await import("@/lib/parcerias-venda.server");
          await registrarRepassesParceriasPendentes({
            ref: body?.ref, transacaoId: txid,
            valorCentavos: Math.round(amount * 100), origem: "cartao",
          });

          // Libera só confirmando na Efí (paid + valor inteiro do
          // pedido + perfil ativado e conferido), nunca só pelo
          // retorno da criação. Em análise/recusado também confirma
          // aqui para a tela saber na hora, sem esperar o polling.
          const resultado = await confirmarPagamentoCartao(txid);
          return json({ txid, total: amount, ...resultado });
        } catch (err) {
          if (err instanceof Error && err.message === "card_declined") {
            return json(
              { error: "Cartão recusado. Confira os dados ou tente outro cartão." },
              402,
            );
          }
          if (err instanceof Error && err.message.startsWith("efi_card_auth_failed")) {
            console.error("Erro /api/cartao/create: autenticação Efí Cobranças recusada:", err.message);
            return json({ error: "Cartão indisponível no momento. Pague no Pix ou tente mais tarde." }, 503);
          }
          console.error("Erro /api/cartao/create:", err instanceof Error ? err.message : err);
          return json({ error: "Não foi possível processar o cartão. Tente de novo." }, 500);
        }
      },
    },
  },
});
