/**
 * Métricas de cliques/funil do site — eventos próprios, leves, sem dado pessoal.
 * Nada de nome, e-mail, telefone, CPF ou IP: só a etapa, um id anônimo de
 * sessão (aleatório, morre ao fechar a aba), aparelho e origem (utm/host).
 * Serve para saber ONDE a pessoa para: landing → cadastro → oferta →
 * pagamento → acesso.
 */

export const SITE_EVENTS = [
  "landing_view",        // abriu a landing
  "cta_click",           // clicou em GARANTA SEU KIT AGORA
  "cadastro_view",       // abriu a tela de cadastro
  "cadastro_submit",     // enviou o cadastro
  "cadastro_done",       // cadastro criado
  "oferta_view",         // viu a oferta/checkout
  "pix_gerado",          // gerou Pix
  "cartao_tentativa",    // tentou pagar no cartão
  "pagamento_confirmado",// Efí confirmou
  "acesso_liberado",     // entrou na plataforma após pagar
] as const;

export type SiteEvent = (typeof SITE_EVENTS)[number];

export const FUNIL_ETAPAS: Array<{ event: SiteEvent; label: string }> = [
  { event: "landing_view", label: "Viram a landing" },
  { event: "cta_click", label: "Clicaram em GARANTA SEU KIT" },
  { event: "cadastro_view", label: "Abriram o cadastro" },
  { event: "cadastro_done", label: "Terminaram o cadastro" },
  { event: "oferta_view", label: "Viram a oferta" },
  { event: "pix_gerado", label: "Geraram Pix / tentaram cartão" },
  { event: "pagamento_confirmado", label: "Pagaram" },
  { event: "acesso_liberado", label: "Entraram na plataforma" },
];

export function isSiteEvent(v: unknown): v is SiteEvent {
  return typeof v === "string" && (SITE_EVENTS as readonly string[]).includes(v);
}

/** Só texto curto e seguro: corta, tira caracteres estranhos. */
export function limparOrigem(v: unknown, max = 60): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase().replace(/[^a-z0-9._\-/ ]/g, "").slice(0, max);
  return s || null;
}

export interface SiteEventRow {
  event: string;
  session_id: string;
  created_at: string;
}

export interface FunilEtapaResultado {
  event: SiteEvent;
  label: string;
  sessoes: number;
  /** % de quem chegou na etapa anterior e seguiu (null sem base). */
  conversaoAnterior: number | null;
  /** Quantas sessões pararam aqui (chegaram e não seguiram). */
  pararamAqui: number;
}

/**
 * Funil por sessão anônima: conta sessões únicas por etapa.
 * pix_gerado e cartao_tentativa contam juntos na etapa de pagamento.
 */
export function montarFunil(rows: SiteEventRow[]): FunilEtapaResultado[] {
  const porEvento = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!isSiteEvent(r.event) || !r.session_id) continue;
    const chave = r.event === "cartao_tentativa" ? "pix_gerado" : r.event;
    if (!porEvento.has(chave)) porEvento.set(chave, new Set());
    porEvento.get(chave)!.add(r.session_id);
  }
  return FUNIL_ETAPAS.map((etapa, i) => {
    const sessoes = porEvento.get(etapa.event)?.size ?? 0;
    const anterior = i === 0 ? null : porEvento.get(FUNIL_ETAPAS[i - 1].event)?.size ?? 0;
    const proxima = i === FUNIL_ETAPAS.length - 1
      ? null
      : porEvento.get(FUNIL_ETAPAS[i + 1].event)?.size ?? 0;
    return {
      event: etapa.event,
      label: etapa.label,
      sessoes,
      conversaoAnterior: anterior && anterior > 0 ? sessoes / anterior : null,
      pararamAqui: proxima === null ? 0 : Math.max(0, sessoes - proxima),
    };
  });
}
