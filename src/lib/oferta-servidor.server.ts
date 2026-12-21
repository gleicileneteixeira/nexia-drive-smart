// Oferta 3h no servidor: config/código live do app_settings, total só aqui.
import { parseConfig, totalServidor, cupomValido, dentroDaJanela, itensPermitidos, ENTITLEMENTS, type ConfigOferta, type Cupom, type ItemOferta } from "@/lib/oferta-24h";

export async function lerOfertaServidor(): Promise<{ cfg: ConfigOferta; cupom: Cupom | null }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("app_settings").select("key,value")
    .in("key", ["oferta_24h", "cupom_live"]);
  const m = Object.fromEntries((data ?? []).map((r: any) => [r.key, r.value]));
  let cfg = parseConfig(null); let cupom: Cupom | null = null;
  try { if (m.oferta_24h) cfg = parseConfig(JSON.parse(m.oferta_24h)); } catch { /* padrão */ }
  try { if (m.cupom_live) cupom = JSON.parse(m.cupom_live); } catch { /* sem cupom */ }
  return { cfg, cupom };
}

/** Valida itens pela janela/toggles e calcula total (cupom da live). */
export function calcularPedido(itens: ItemOferta[], cadastroEm: string, cfg: ConfigOferta, cupom: Cupom | null, codigoCupom?: string) {
  const dentro = dentroDaJanela(cadastroEm, cfg);
  const codigoLiveOk = Boolean(codigoCupom && cupomValido(cupom, codigoCupom));
  // Código da live ligado: Kit R$29,90 mesmo depois das 3h.
  const permitidos = codigoLiveOk && cfg.ativa
    ? [...new Set<ItemOferta>(["kit", ...itensPermitidos(dentro, cfg)])]
    : itensPermitidos(dentro, cfg);
  if (!Array.isArray(itens)) return null;
  const unicos = [...new Set(itens)];
  if (!unicos.length || unicos.some((i) => !permitidos.includes(i))) return null;
  if (unicos.includes("kit") && unicos.length > 1) return null;
  // Base obrigatória: kit, simulado, teórico ou psicotécnico.
  if (!unicos.some((i) => ["kit","simulado","teorico","psicotecnico"].includes(i))) return null;
  // Pré-teste R$19,90 nunca sozinho: só com simulado/teórico/kit.
  if (unicos.includes("preteste") && !unicos.some((i) => ["kit","simulado","teorico"].includes(i))) return null;
  const subtotal = totalServidor(unicos, cfg);
  if (subtotal === null || subtotal <= 0) return null;
  // Código da live SÓ libera o Kit a R$29,90: nenhum desconto extra,
  // mesmo se um cupom antigo salvo tiver valor percentual/fixo.
  return { dentro, itens: unicos, subtotal, total: subtotal, desconto: 0,
    cupomAplicado: Boolean(codigoLiveOk && unicos.includes("kit")) };
}

export const planTypeOferta = (itens: ItemOferta[]) => `oferta:${itens.join("+")}`;
export function itensDoPlanType(planType: string | null | undefined): ItemOferta[] {
  if (!planType?.startsWith("oferta:")) return ["kit"];
  const validos: ItemOferta[] = ["kit", "simulado", "material", "grupo", "psicotecnico", "teorico", "preteste"];
  return planType.slice(7).split("+").filter((i): i is ItemOferta => validos.includes(i as ItemOferta));
}

/** Grava entitlements. Erro SOBE: pago sem entitlement é acesso quebrado. */
export async function registrarCompraOferta(userId: string, txid: string, planType: string, cupomCodigo?: string, desconto?: number) {
  {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const recursos = [...new Set(itensDoPlanType(planType).flatMap((i) => ENTITLEMENTS[i] ?? []))];
    if (recursos.length) {
      const { error } = await supabaseAdmin.from("user_entitlements").upsert(
        recursos.map((recurso) => ({ user_id: userId, recurso, origem: planType, txid })),
        { onConflict: "user_id,recurso" });
      if (error) throw new Error(`entitlements não gravados: ${error.message}`);
    }
    // Código da live NÃO fica armazenado (pedido dela): sem histórico.
  }
}
