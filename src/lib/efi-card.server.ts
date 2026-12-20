// Cartão de crédito Efí Pay (API de Cobranças), SOMENTE 1x —
// BLOQUEADO por padrão. Só funciona com EFI_CARD_ENABLED=true +
// EFI_PAYEE_CODE no servidor E VITE_EFI_CARD_ENABLED=true +
// VITE_EFI_PAYEE_CODE no cliente, depois que a Efí liberar o cartão
// na conta (ramo de atividade/limite). Sem as flags, nada aparece
// nem é chamável no checkout.
//
// Dados do cartão NUNCA passam por aqui: o navegador tokeniza com a
// biblioteca oficial payment-token-efi e só o payment_token chega.
// Número/CVV nunca são recebidos, guardados ou logados no servidor.

export function isCardEnabled(): boolean {
  // Credenciais PRÓPRIAS do app Cobranças. Reusar EFI_CLIENT_ID/SECRET
  // (app Pix, com certificado) na API de Cobranças gerava
  // efi_auth_failed antes de criar qualquer cobrança.
  return process.env.EFI_CARD_ENABLED === "true" &&
    !!process.env.EFI_PAYEE_CODE?.trim() &&
    !!process.env.EFI_CARD_CLIENT_ID?.trim() &&
    !!process.env.EFI_CARD_CLIENT_SECRET?.trim();
}

function host(): string {
  return process.env.EFI_SANDBOX === "true"
    ? "homologacao.api.efipay.com.br"
    : "api.efipay.com.br";
}

async function getToken(): Promise<string> {
  const auth = Buffer.from(
    `${process.env.EFI_CARD_CLIENT_ID || ""}:${process.env.EFI_CARD_CLIENT_SECRET || ""}`,
  ).toString("base64");
  const res = await fetch(`https://${host()}/v1/authorize`, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
    body: JSON.stringify({ grant_type: "client_credentials" }),
  });
  if (!res.ok) throw new Error(`efi_card_auth_failed_${res.status}`);
  const data = await res.json().catch(() => ({}));
  if (!data?.access_token) throw new Error("efi_card_auth_failed_sem_token");
  return data.access_token;
}

export interface CardCustomer {
  name: string;
  cpf: string;
  email: string;
  phone: string;
  birth?: string;
  billingAddress: {
    street: string;
    number: string;
    neighborhood: string;
    zipcode: string;
    city: string;
    state: string;
  };
}

// URL pública do webhook do cartão (opcional, mas recomendada):
// https://<dominio>/api/cartao/webhook — a Efí manda um token de
// notificação e o servidor confirma a cobrança direto na Efí.
function notificationUrl(): string | undefined {
  const url = process.env.EFI_CARD_NOTIFICATION_URL?.trim();
  return url && url.startsWith("https://") ? url : undefined;
}

// Cobrança em um passo (POST /v1/charge/one-step). Valor em centavos
// calculado NO SERVIDOR (mesmo total do Pix), installments fixo = 1:
// não existe opção de parcelar, nem vinda do navegador.
export async function createCardCharge(params: {
  amountCents: number;
  paymentToken: string;
  customer: CardCustomer;
  customId: string;
  itemName?: string;
}): Promise<{ chargeId: number; status: string }> {
  if (!Number.isInteger(params.amountCents) || params.amountCents <= 0) {
    throw new Error("invalid_amount");
  }
  const token = await getToken();
  const url = notificationUrl();
  const addr = params.customer.billingAddress;
  const body = {
    items: [{ name: params.itemName || "Kit CNH Fora da Caixinha", amount: 1, value: params.amountCents }],
    metadata: { custom_id: params.customId, ...(url ? { notification_url: url } : {}) },
    payment: {
      credit_card: {
        installments: 1,
        payment_token: params.paymentToken,
        billing_address: {
          street: addr.street.trim(),
          number: addr.number.trim(),
          neighborhood: addr.neighborhood.trim(),
          zipcode: addr.zipcode.replace(/\D/g, ""),
          city: addr.city.trim(),
          state: addr.state.trim().toUpperCase(),
        },
        customer: {
          name: params.customer.name.trim(),
          cpf: params.customer.cpf.replace(/\D/g, ""),
          email: params.customer.email.trim(),
          phone_number: params.customer.phone.replace(/\D/g, ""),
          ...(params.customer.birth ? { birth: params.customer.birth } : {}),
        },
      },
    },
  };
  const res = await fetch(`https://${host()}/v1/charge/one-step`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.data?.charge_id) {
    // Nunca logar payload (contém token/dados do cliente).
    console.error("Efí cartão recusado, status HTTP:", res.status, "code:", data?.code);
    throw new Error("card_declined");
  }
  return { chargeId: data.data.charge_id, status: data.data.status };
}

export interface CardChargeInfo {
  status: string; // paid | unpaid | canceled | waiting | ...
  totalCents: number; // total da cobrança na Efí, em centavos
  customId: string | null;
}

// Consulta a cobrança DIRETO na Efí (fonte da verdade p/ liberar).
export async function getCardCharge(chargeId: string): Promise<CardChargeInfo> {
  const token = await getToken();
  const res = await fetch(`https://${host()}/v1/charge/${encodeURIComponent(chargeId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("efi_status_failed");
  const data = await res.json().catch(() => ({}));
  const d = data?.data ?? {};
  const totalItems = Array.isArray(d.items)
    ? d.items.reduce((s: number, i: any) => s + (Number(i?.value) || 0) * (Number(i?.amount) || 0), 0)
    : 0;
  return {
    status: String(d.status ?? ""),
    totalCents: Number(d.total) > 0 ? Math.round(Number(d.total)) : Math.round(totalItems),
    customId: d.custom_id ?? d.metadata?.custom_id ?? null,
  };
}

export async function getCardChargeStatus(chargeId: string): Promise<string> {
  return (await getCardCharge(chargeId)).status;
}

// Webhook da Efí (Cobranças): o POST traz só um token; os dados reais
// vêm de GET /v1/notification/:token autenticado. Retorna os
// charge_ids citados — quem chama confirma cada um com getCardCharge.
export async function getNotificationChargeIds(notificationToken: string): Promise<string[]> {
  const token = await getToken();
  const res = await fetch(
    `https://${host()}/v1/notification/${encodeURIComponent(notificationToken)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!res.ok) throw new Error("efi_notification_failed");
  const data = await res.json().catch(() => ({}));
  const lista = Array.isArray(data?.data) ? data.data : [];
  return [...new Set(lista.map((n: any) => n?.identifiers?.charge_id).filter(Boolean).map(String))];
}
