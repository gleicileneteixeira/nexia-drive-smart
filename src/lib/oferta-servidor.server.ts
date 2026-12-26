// Oferta 3h no servidor: config/código live do app_settings, total só aqui.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parseConfig, totalServidor, cupomValido, estadoRelogioOferta, itensPermitidos, ENTITLEMENTS, type ConfigOferta, type Cupom, type ItemOferta } from "@/lib/oferta-24h";

// Presente de segunda chance (2026-12-26): registrado UMA vez por
// pessoa no servidor (app_settings, chave por usuária). Zerou o
// relógio de 3h do cadastro e a pessoa voltou: ganha de novo 3h.
// Segunda chance zerou: sem presente infinito.
const chavePresente = (userId: string) => `oferta_presente_2a_chance:${userId}`;
export async function lerPresenteOferta(userId: string): Promise<string | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("app_settings").select("value")
    .eq("key", chavePresente(userId)).maybeSingle();
  return typeof data?.value === "string" && data.value ? data.value : null;
}
/** Registra o presente se ainda não existir. Devolve o início
 *  gravado e se foi agora (ganhou nesta entrada). */
export async function registrarPresenteOferta(userId: string): Promise<{ presenteEm: string; ganhou: boolean }> {
  const existente = await lerPresenteOferta(userId);
  if (existente) return { presenteEm: existente, ganhou: false };
  const agora = new Date().toISOString();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("app_settings")
    .insert({ key: chavePresente(userId), value: agora });
  if (error) { // corrida/duplicado: vale o que já estava gravado
    const gravado = await lerPresenteOferta(userId);
    if (gravado) return { presenteEm: gravado, ganhou: false };
    throw new Error(`presente não registrado: ${error.message}`);
  }
  return { presenteEm: agora, ganhou: true };
}
/** Tela do checkout chama ao entrar: confere o relógio no servidor
 *  e, se o prazo do cadastro zerou e ainda não houve presente,
 *  registra a segunda chance e avisa para a caixinha estourar. */
export const estadoPresenteOferta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ cfg }, { data: profile }] = await Promise.all([
      lerOfertaServidor(),
      supabaseAdmin.from("profiles").select("created_at, access_reason, status")
        .eq("id", context.userId).maybeSingle(),
    ]);
    if (!profile || cfg.modoCobranca === 2 || profile.access_reason === "pago")
      return { presenteEm: null as string | null, ganhou: false };
    // Modo 1 (principal): entrou/voltou, renova. A caixinha
    // estoura de novo e o relógio de 3h recomeça nesta entrada;
    // ninguém perde o kit de R$ 29,90.
    if (cfg.modoCobranca === 1) {
      const agora = new Date().toISOString();
      const { error } = await supabaseAdmin.from("app_settings")
        .upsert({ key: chavePresente(context.userId), value: agora }, { onConflict: "key" });
      if (error) throw new Error(`entrada não registrada: ${error.message}`);
      return { presenteEm: agora, ganhou: true };
    }
    const presenteEm = await lerPresenteOferta(context.userId);
    const estado = estadoRelogioOferta(profile.created_at, presenteEm, cfg);
    if (estado.fase !== "presente-disponivel")
      return { presenteEm, ganhou: false };
    return registrarPresenteOferta(context.userId);
  });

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
export function calcularPedido(itens: ItemOferta[], cadastroEm: string, cfg: ConfigOferta, cupom: Cupom | null, codigoCupom?: string, presenteEm?: string | null) {
  // Dentro do prazo = janela do cadastro OU segunda chance do
  // presente, sempre pelo relógio do servidor.
  const fase = estadoRelogioOferta(cadastroEm, presenteEm, cfg).fase;
  // Modo 1: sempre dentro da janela renovada. Modo 2: sem kit,
  // só compra individual (kit R$ 29,90 é só o modo 1).
  // Modo 2: dentro só nas 3h do cadastro. Passou, é individual
  // + kit39, sem segunda chance de kit por R$ 29,90.
  const dentro = cfg.modoCobranca === 1 || fase === "janela";
  const codigoLiveOk = Boolean(codigoCupom && cupomValido(cupom, codigoCupom));
  // Código da live ligado: Kit R$29,90 mesmo depois das 3h.
  const permitidos = codigoLiveOk && cfg.modoCobranca === 1
    ? [...new Set<ItemOferta>(["kit", ...itensPermitidos(dentro, cfg)])]
    : itensPermitidos(dentro, cfg);
  if (!Array.isArray(itens)) return null;
  const unicos = [...new Set(itens)];
  if (!unicos.length || unicos.some((i) => !permitidos.includes(i))) return null;
  if ((unicos.includes("kit") || unicos.includes("kit39")) && unicos.length > 1) return null;
  // Base obrigatória: kit, simulado, teórico ou psicotécnico.
  if (!unicos.some((i) => ["kit","kit39","simulado","teorico","psicotecnico"].includes(i))) return null;
  // Modo 2 (2026-12-26): segunda tela só psicotécnico ou
  // teórico; terceira com o escolhido, grupo/material
  // liberados e kit completo por R$ 39,90 (kit39) embaixo.
  // Kit de R$ 29,90 recusado aqui; kit39 recusado fora do modo 2.
  if (cfg.modoCobranca === 2 && unicos.includes("psicotecnico") && unicos.includes("teorico")) return null;
  // Grupo/material/pré-teste nunca sozinhos (2026-12-26): só
  // complemento junto de um dos simulados, ou inclusos no kit.
  // No modo 2 o psicotécnico também é base para grupo/material.
  const temBase = unicos.some((i) => ["kit","kit39","simulado","teorico"].includes(i))
    || (cfg.modoCobranca === 2 && unicos.includes("psicotecnico"));
  if (unicos.some((i) => ["grupo","material","preteste","grupo-preteste"].includes(i)) && !temBase) return null;
  const subtotal = totalServidor(unicos, cfg, dentro);
  if (subtotal === null || subtotal <= 0) return null;
  // Código da live SÓ libera o Kit a R$29,90: nenhum desconto extra,
  // mesmo se um cupom antigo salvo tiver valor percentual/fixo.
  return { dentro, itens: unicos, subtotal, total: subtotal, desconto: 0,
    cupomAplicado: Boolean(codigoLiveOk && unicos.includes("kit")) };
}

export const planTypeOferta = (itens: ItemOferta[]) => `oferta:${itens.join("+")}`;
export function itensDoPlanType(planType: string | null | undefined): ItemOferta[] {
  if (!planType?.startsWith("oferta:")) return ["kit"];
  const validos: ItemOferta[] = ["kit", "kit39", "simulado", "material", "grupo", "psicotecnico", "teorico", "preteste", "grupo-preteste"];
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
