import { recordSiteEvent } from "@/lib/site-events.functions";
import type { SiteEvent } from "@/lib/site-events";

/**
 * Marca uma etapa do funil. Sessão anônima aleatória (sessionStorage,
 * morre ao fechar a aba), sem nome/e-mail/IP. Nunca quebra a tela:
 * se falhar, a venda continua igual. Eventos de "viu" só 1x por sessão.
 */

const VISTOS = new Set<string>();

function sessionId(): string {
  try {
    let id = sessionStorage.getItem("cnh-sessao-anonima");
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem("cnh-sessao-anonima", id);
    }
    return id;
  } catch {
    return "sem-storage-" + Math.random().toString(36).slice(2, 12);
  }
}

function origem(): string | null {
  try {
    const p = new URLSearchParams(window.location.search);
    const utm = p.get("utm_source") || p.get("origem") || p.get("source");
    if (utm) return utm;
    if (document.referrer) return new URL(document.referrer).hostname;
    return null;
  } catch {
    return null;
  }
}

export function trackSite(event: SiteEvent, umaVezPorSessao = true): void {
  if (typeof window === "undefined") return;
  if (umaVezPorSessao) {
    if (VISTOS.has(event)) return;
    VISTOS.add(event);
  }
  const aparelho = window.innerWidth < 768 ? "celular" : "computador";
  void recordSiteEvent({
    data: { event, sessionId: sessionId(), origem: origem(), aparelho },
  }).catch(() => undefined);
}
