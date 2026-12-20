import type { MetodoPagamento } from "@/lib/metodo-pagamento";

export type CentralTransaction = {
  id: string;
  user_id: string;
  amount: number | null;
  plan_type: string | null;
  status: string;
  created_at: string;
  metodo_pagamento: MetodoPagamento;
  acesso_liberado: boolean | null;
  mensagem_compra: "enviada" | "pendente" | "falhou" | "sem_registro";
};

export type CentralProfile = {
  id: string;
  created_at: string;
  status: string | null;
  access_status: string | null;
  access_reason: string | null;
  expires_at: string | null;
  como_conheceu: string | null;
};

export type CentralBar = { label: string; value: number; detail?: string };

const DAY = 86_400_000;
const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function inLastDays(iso: string, days: number, now: Date): boolean {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return false;
  const start = startOfDay(now) - (days - 1) * DAY;
  return t >= start && t <= now.getTime();
}

function countBy<T>(items: T[], key: (item: T) => string): CentralBar[] {
  const map = new Map<string, number>();
  for (const item of items) map.set(key(item), (map.get(key(item)) ?? 0) + 1);
  return [...map.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, "pt-BR"));
}

export function calcularMetricasCentral(
  transactions: CentralTransaction[],
  profiles: CentralProfile[],
  now = new Date(),
) {
  const paid = transactions.filter((t) => t.status === "CONCLUIDA");
  const pending = transactions.filter((t) => /PENDENTE|AGUARDANDO|ATIVA/i.test(t.status));
  const expiredTx = transactions.filter((t) => /EXPIRAD|CANCELAD|REMOVID/i.test(t.status));
  const paidUserIds = new Set(paid.map((t) => t.user_id));

  const period = (days: number) => {
    const sales = paid.filter((t) => inLastDays(t.created_at, days, now));
    const signups = profiles.filter((p) => inLastDays(p.created_at, days, now));
    const revenue = sales.reduce((sum, t) => sum + (t.amount ?? 0), 0);
    const converted = signups.filter((p) => paidUserIds.has(p.id)).length;
    return {
      sales: sales.length,
      signups: signups.length,
      revenue,
      ticket: sales.length ? revenue / sales.length : null,
      conversion: signups.length ? converted / signups.length : null,
      converted,
    };
  };

  const last14: CentralBar[] = Array.from({ length: 14 }, (_, i) => {
    const date = new Date(startOfDay(now) - (13 - i) * DAY);
    const next = date.getTime() + DAY;
    const daySales = paid.filter((t) => {
      const time = new Date(t.created_at).getTime();
      return time >= date.getTime() && time < next;
    });
    return {
      label: date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
      value: daySales.length,
      detail: daySales.reduce((sum, t) => sum + (t.amount ?? 0), 0).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      }),
    };
  });

  const weekdayCounts = Array.from({ length: 7 }, () => 0);
  const hourCounts = Array.from({ length: 24 }, () => 0);
  for (const sale of paid) {
    const d = new Date(sale.created_at);
    if (Number.isFinite(d.getTime())) {
      weekdayCounts[d.getDay()] += 1;
      hourCounts[d.getHours()] += 1;
    }
  }
  const weekdays = WEEKDAYS.map((label, i) => ({ label, value: weekdayCounts[i] }))
    .sort((a, b) => b.value - a.value);
  const hours = hourCounts
    .map((value, hour) => ({ label: `${String(hour).padStart(2, "0")}h`, value }))
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
    .slice(0, 8);

  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const paidWithoutAccess = new Set(
    paid
      .filter((t) => {
        if (t.acesso_liberado !== null) return !t.acesso_liberado;
        const p = profileById.get(t.user_id);
        return !!p && !(p.status === "ativo" && p.access_reason === "pago");
      })
      .map((t) => t.user_id),
  ).size;

  return {
    today: period(1),
    last7: period(7),
    last30: period(30),
    totalSales: paid.length,
    totalRevenue: paid.reduce((sum, t) => sum + (t.amount ?? 0), 0),
    pendingTransactions: pending.length,
    expiredTransactions: expiredTx.length,
    paidWithoutAccess,
    messagePending: paid.filter((t) => t.mensagem_compra === "pendente").length,
    messageFailed: paid.filter((t) => t.mensagem_compra === "falhou").length,
    messageNoRecord: paid.filter((t) => t.mensagem_compra === "sem_registro").length,
    blocked: profiles.filter((p) => p.access_status === "blocked").length,
    active: profiles.filter((p) => p.status === "ativo" && p.access_status !== "blocked").length,
    pendingUsers: profiles.filter((p) => p.status === "pendente_pagamento").length,
    expiredUsers: profiles.filter(
      (p) => p.expires_at && new Date(p.expires_at).getTime() < now.getTime() && p.access_reason !== "pago",
    ).length,
    last14,
    weekdays,
    hours,
    methods: countBy(paid, (t) => t.metodo_pagamento),
    packages: countBy(paid, (t) => t.plan_type || "sem_registro"),
    origins: countBy(
      profiles.filter((p) => paidUserIds.has(p.id)),
      (p) => p.como_conheceu || "sem_registro",
    ),
    averageSalesPerDay14: last14.reduce((sum, d) => sum + d.value, 0) / 14,
    peakDay14: last14.reduce((best, d) => (d.value > best.value ? d : best), last14[0]),
  };
}
