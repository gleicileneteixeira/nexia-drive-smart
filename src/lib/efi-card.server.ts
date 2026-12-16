// Cartão de crédito Efí Pay (API de Cobranças) — BLOQUEADO por padrão.
// Só funciona com EFI_CARD_ENABLED=true no servidor E
// VITE_EFI_CARD_ENABLED=true no cliente, depois que a conta Efí liberar
// ramo de atividade + limite de cartão. Sem a flag, nada é visível nem
// chamável no checkout.
//
// Dados do cartão NUNCA passam por aqui: o navegador tokeniza com a
// biblioteca oficial payment-token-efi e só o payment_token chega.

export function isCardEnabled(): boolean {
  return process.env.EFI_CARD_ENABLED === "true" && !!process.env.EFI_PAYEE_CODE;
}

function host(): string {
  return process.env.EFI_SANDBOX === "true"
    ? "homologacao.api.efipay.com.br"
    : "api.efipay.com.br";
}

async function getToken(): Promise<string> {
  const auth = Buffer.from(
    `${process.env.EFI_CLIENT_ID || ""}:${process.env.EFI_CLIENT_SECRET || ""}`,
  ).toString("base64");
  const res = await fetch(`https://${host()}/v1/authorize`, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
    body: JSON.stringify({ grant_type: "client_credentials" }),
  });
  if (!res.ok) throw new Error("efi_auth_failed");
  const data = await res.json();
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

// Cobrança em um passo (equivalente ao POST /v1/charge/card de dois passos,
// sem precisar criar a cobrança antes). Valor em centavos, 1x.
export async function createCardCharge(params: {
  amountCents: number;
  paymentToken: string;
  customer: CardCustomer;
  customId: string;
}): Promise<{ chargeId: number; status: string }> {
  const token = await getToken();
  const body = {
    items: [{ name: "Kit CNH Fora da Caixinha", amount: 1, value: params.amountCents }],
    metadata: { custom_id: params.customId },
    payment: {
      credit_card: {
        installments: 1,
        payment_token: params.paymentToken,
        billing_address: params.customer.billingAddress,
        customer: {
          name: params.customer.name,
          cpf: params.customer.cpf.replace(/\D/g, ""),
          email: params.customer.email,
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
  if (!res.ok) {
    // Nunca logar payload (contém token/dados do cliente).
    console.error("Efí cartão recusado, status HTTP:", res.status, "code:", data?.code);
    throw new Error("card_declined");
  }
  return { chargeId: data.data.charge_id, status: data.data.status };
}

export async function getCardChargeStatus(chargeId: string): Promise<string> {
  const token = await getToken();
  const res = await fetch(`https://${host()}/v1/charge/${chargeId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("efi_status_failed");
  const data = await res.json();
  return data.data.status; // paid | unpaid | canceled | waiting | ...
}
