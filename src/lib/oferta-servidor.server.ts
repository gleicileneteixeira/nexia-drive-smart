// Oferta 24h no servidor: config/cupom do app_settings, total só aqui.
import { parseConfig, totalServidor, totalComCupom, cupomValido, dentroDaJanela, itensPermitidos, ENTITLEMENTS, type ConfigOferta, type Cupom, type ItemOferta } from "@/lib/oferta-24h";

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
  const permitidos = itensPermitidos(dentro, cfg);
  const unicos = [...new Set(itens)];
  if (!unicos.length || unicos.some((i) => !permitidos.includes(i))) return null;
  if (unicos.includes("kit") && unicos.length > 1) return null;
  if (!unicos.includes("kit") && !unicos.includes("simulado")) return null;
  const subtotal = totalServidor(unicos, cfg);
  if (subtotal === null) return null;
  const total = codigoCupom ? totalComCupom(subtotal, cupom, codigoCupom) : subtotal;
  return { dentro, itens: unicos, subtotal, total, desconto: Math.round((subtotal - total) * 100) / 100,
    cupomAplicado: Boolean(codigoCupom && cupomValido(cupom, codigoCupom)) };
}

export const planTypeOferta = (itens: ItemOferta[]) => `oferta:${itens.join("+")}`;
export function itensDoPlanType(planType: string | null | undefined): ItemOferta[] {
  if (!planType?.startsWith("oferta:")) return ["kit"];
  return planType.slice(7).split("+").filter(Boolean) as ItemOferta[];
}

/** Grava entitlements + uso do cupom; tabela ausente não quebra a liberação. */
export async function registrarCompraOferta(userId: string, txid: string, planType: string, cupomCodigo?: string, desconto?: number) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const recursos = [...new Set(itensDoPlanType(planType).flatMap((i) => ENTITLEMENTS[i] ?? []))];
    if (recursos.length) {
      const { error } = await supabaseAdmin.from("user_entitlements").upsert(
        recursos.map((recurso) => ({ user_id: userId, recurso, origem: planType, txid })),
        { onConflict: "user_id,recurso" });
      if (error) console.warn("entitlements não gravados:", error.message);
    }
    if (cupomCodigo && desconto && desconto > 0) {
      const { error } = await supabaseAdmin.from("cupom_usos")
        .insert({ codigo: cupomCodigo.toUpperCase(), user_id: userId, txid, desconto });
      if (error) console.warn("cupom_usos não gravado:", error.message);
    }
  } catch (e) { console.warn("registrarCompraOferta falhou:", e); }
}
