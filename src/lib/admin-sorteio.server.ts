// Sorteio/presente da live: kit completo por 30 dias, NÃO vitalício.
// Diferente de alterarPacoteUsuario (Pix conferido = pago + vitalício),
// aqui: access_reason="sorteio", expires_at = hoje + 30 dias e
// NENHUMA venda/pagamento é registrado. Ao vencer, isProfileExpired
// fecha o acesso e a pessoa volta para a oferta (conversão).
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function requireSuperAdmin(context: { supabase: any; userId: string }) {
  const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (isAdmin === true) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { SUPER_ADMIN_EMAIL } = await import("@/lib/library");
  const { data: u } = await supabaseAdmin.auth.admin.getUserById(context.userId);
  if (u?.user?.email !== SUPER_ADMIN_EMAIL) throw new Error("Acesso negado.");
}

// Kit do sorteio = simulado + material/Feed por 30 dias, SEM grupo e
// SEM pré-teste automático: grupo é só de quem PAGOU o item (ou link
// manual dela fora do aplicativo) e pré-teste só quem pagou, quem ela
// liberar ligando o interruptor para aquela pessoa, ou pelo link de
// 24h que ela mandar (correção dela, 2026-12-25 à noite).
export const RECURSOS_KIT_SORTEIO = ["simulado", "feed", "material"];
export const DIAS_SORTEIO = 30;

/** Fim do sorteio: 30 dias a partir de agora, no fim do dia (Brasília). */
export function fimSorteio(agora = new Date()): Date {
  const fim = new Date(agora.getTime() + DIAS_SORTEIO * 24 * 3600_000);
  // 23:59:59 em America/Sao_Paulo (UTC-3, sem horário de verão).
  fim.setUTCHours(23 + 3, 59, 59, 0);
  return fim;
}

/**
 * Fim efetivo da liberação: nunca encurta uma data futura que já está
 * no perfil. Data solta de pendente sem pacote (ex.: ela pôs a data na
 * edição de dados) não bloqueia conceder os direitos: concede e vale
 * até a data mais longa. Acesso ativo mais longo também é preservado.
 */
export function fimEfetivoLiberacao(fim: Date, expiresAtualIso: string | null | undefined): Date {
  const atual = expiresAtualIso ? new Date(expiresAtualIso) : null;
  return atual && !Number.isNaN(atual.getTime()) && atual > fim ? atual : fim;
}

export type EscolhaConflitoLiberacao = "manter" | "resetar";

/**
 * Conflito com acesso/data anterior: o sistema pergunta, ela escolhe.
 * Sem conflito concede; sem escolha pergunta (nada acontece); manter
 * preserva a data mais longa (pago mantém tudo, só a mensagem sai);
 * resetar começa do zero agora, mas nunca apaga compra paga.
 */
export function resolverConflitoLiberacao(args: {
  fim: Date;
  expiresAtualIso: string | null | undefined;
  pago: boolean;
  escolha?: EscolhaConflitoLiberacao | null;
}): { acao: "conceder" | "manter-pago" | "perguntar" | "recusar-reset-pago"; fimEfetivo: Date } {
  const atual = args.expiresAtualIso ? new Date(args.expiresAtualIso) : null;
  const conflito = args.pago || (!!atual && !Number.isNaN(atual.getTime()) && atual > args.fim);
  if (!conflito) return { acao: "conceder", fimEfetivo: args.fim };
  if (!args.escolha) return { acao: "perguntar", fimEfetivo: fimEfetivoLiberacao(args.fim, args.expiresAtualIso) };
  if (args.pago && args.escolha === "resetar") return { acao: "recusar-reset-pago", fimEfetivo: args.fim };
  if (args.pago) return { acao: "manter-pago", fimEfetivo: fimEfetivoLiberacao(args.fim, args.expiresAtualIso) };
  return { acao: "conceder", fimEfetivo: args.escolha === "resetar" ? args.fim : fimEfetivoLiberacao(args.fim, args.expiresAtualIso) };
}

/**
 * Concede o kit completo de sorteio/presente por 30 dias.
 * Travas: nunca rebaixa quem já pagou (vitalício) nem encurta um
 * acesso que já vale por mais tempo. Não cria venda nem pagamento.
 */
export const concederSorteioKit30 = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {
    userId: string;
    /** Motivo editável: "Vencedora do sorteio", "Mais toques na live" ou outro texto dela. */
    motivo?: string;
    /** Mensagem de boas-vindas já conferida/editada na prévia. */
    mensagem?: string;
    /** Só envia se ela aprovar na tela (marcado). Padrão: não disparar. */
    enviarMensagem?: boolean;
    /** Mesma tela exceção/personalizada: fim escolhido (ISO). Sem = 30 dias. */
    fimIso?: string;
    /** Recursos ligados na tela. Sem = simulado+feed+material, sem pré-teste/grupo. Grupo é sempre removido aqui. */
    recursos?: string[];
    /** Exceção paga mais barata: valor registrado, nunca vira venda normal. */
    valorPagoCentavos?: number;
    metodoPagamento?: string | null;
    /** Confirmação escrita dela para ligar pré-teste sem pagamento. */
    confirmouSemPagamento?: boolean;
    /** sorteio_live = atalho 30d; personalizada/outro = mesma tela ajustada. */
    motivoTipo?: string;
    /** Conflito com acesso/data anterior: escolha explícita dela. */
    escolhaConflito?: EscolhaConflitoLiberacao;
  }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile, error: profErr } = await supabaseAdmin
      .from("profiles")
      .select("display_name, phone, access_reason, status, expires_at")
      .eq("id", data.userId)
      .maybeSingle();
    if (profErr) throw new Error(profErr.message);
    if (!profile) throw new Error("Usuário não encontrado.");

    // Quem pagou é vitalício: nunca rebaixar nem apagar compra. Com
    // conflito ela escolhe manter (só a mensagem que faltou) ou
    // cancelar; resetar pago é recusado, compra preservada.
    const { data: compra } = await supabaseAdmin
      .from("pix_transactions")
      .select("txid")
      .eq("user_id", data.userId)
      .eq("status", "CONCLUIDA")
      .limit(1)
      .maybeSingle();
    const pago = profile.access_reason === "pago" || !!compra;

    const fim = data.fimIso ? new Date(data.fimIso) : fimSorteio();
    if (Number.isNaN(fim.getTime()) || fim <= new Date() || fim.getTime() > Date.now() + 400 * 24 * 3600_000) {
      throw new Error("Data de fim inválida: escolha um fim futuro de até 1 ano.");
    }
    const permitidos = ["simulado", "feed", "material", "pre-teste", "grupo"];
    // Grupo nunca entra por exceção/sorteio, mesmo se a tela mandar:
    // só quem pagou o item, ou a Gleice mandando o link manualmente.
    const recursos = [...new Set((data.recursos?.length ? data.recursos : RECURSOS_KIT_SORTEIO).filter((r) => permitidos.includes(r) && r !== "grupo"))];
    if (!recursos.includes("simulado") && !recursos.includes("material") && !recursos.includes("feed")) {
      throw new Error("Ligue pelo menos simulado ou material/Feed.");
    }
    const valorCentavos = data.valorPagoCentavos ?? 0;
    if (!Number.isInteger(valorCentavos) || valorCentavos < 0 || valorCentavos > 100000) {
      throw new Error("Valor pago inválido: informe em reais ou deixe R$ 0,00 se for grátis.");
    }
    const metodo = data.metodoPagamento ?? null;
    if (valorCentavos > 0 && !["pix_fora_plataforma", "cartao", "dinheiro", "outro"].includes(metodo ?? "")) {
      throw new Error("Exceção paga mais barata: escolha o método do pagamento.");
    }
    if (valorCentavos === 0 && metodo) {
      throw new Error("Sem valor pago é exceção grátis: deixe o método em sem pagamento.");
    }
    // Data futura no perfil nunca recusa a liberação: pendente sem
    // pacote com data solta recebe os direitos valendo até a data
    // mais longa, sai de pendente e, se ela aprovou, recebe as
    // boas-vindas no WhatsApp ao confirmar. Quem já tem acesso
    // ativo mais longo também não é encurtado nem rebaixado.
    const decisao = resolverConflitoLiberacao({ fim, expiresAtualIso: profile.expires_at, pago, escolha: data.escolhaConflito ?? null });
    const nome = profile.display_name?.trim() || "esta pessoa";
    if (decisao.acao === "perguntar") {
      const ate = profile.expires_at ? new Date(profile.expires_at).toLocaleDateString("pt-BR") : null;
      throw new Error(pago
        ? `${nome} já pagou e tem acesso vitalício. Escolha na tela: manter o acesso atual como está (enviando a mensagem que faltou, se você aprovou) ou cancelar, não mexer. Nada foi alterado.`
        : `${nome} já tem acesso/data até ${ate}, depois do fim desta liberação. Escolha na tela: manter o acesso atual até ${ate}, resetar e começar do zero agora, ou cancelar, não mexer. Nada foi alterado.`);
    }
    if (decisao.acao === "recusar-reset-pago") {
      throw new Error(`${nome} já pagou: resetar apagaria um acesso pago, então não foi feito. A compra e o histórico continuam preservados. Escolha manter o acesso atual ou cancelar, não mexer.`);
    }
    const fimEfetivo = decisao.fimEfetivo;

    // Pré-teste sem pagamento só entra com a confirmação escrita dela
    // na tela (interruptor ligado de propósito para esta pessoa).
    if (recursos.includes("pre-teste") && valorCentavos === 0 && data.confirmouSemPagamento !== true) {
      throw new Error("Pré-teste sem pagamento: confirme na tela que você quer liberar o pré-teste para esta pessoa. Nada foi alterado.");
    }
    const motivo = (data.motivo ?? "").trim().slice(0, 120) || "Vencedora do sorteio";
    const motivoTipo = ["sorteio_live", "personalizada", "outro"].includes(data.motivoTipo ?? "") ? data.motivoTipo! : "sorteio_live";
    const registro = `excecao:${motivoTipo} ${motivo} | fim ${fimEfetivo.toISOString()} | ${valorCentavos > 0 ? `valor ${(valorCentavos / 100).toFixed(2)} metodo ${metodo} nao-venda` : "gratis nao-venda"}${recursos.includes("pre-teste") ? " | pre-teste-liberado-por-excecao" : ""} | por ${context.userId}`.slice(0, 240);
    // Não tirar estudo que ela já tem por exceção registrada anterior.
    // Grupo e pré-teste desligados nesta tela saem sempre: é assim que
    // ela corrige registro antigo (pré-teste automático) reabrindo a
    // exceção da pessoa e confirmando com o interruptor desligado.
    const { data: atuais } = await supabaseAdmin.from("user_entitlements").select("recurso, origem").eq("user_id", data.userId);
    const perdidos = (atuais ?? []).filter((e: any) => permitidos.includes(e.recurso) && !recursos.includes(e.recurso)
      && e.recurso !== "grupo" && e.recurso !== "pre-teste");
    if (perdidos.length && data.escolhaConflito !== "resetar" && decisao.acao !== "manter-pago" && profile.status === "ativo" && (!profile.expires_at || new Date(profile.expires_at) > new Date())) {
      throw new Error(`Esta liberação tiraria acesso que ${profile.display_name?.trim() || "esta pessoa"} já tem: ${perdidos.map((e: any) => e.recurso).join(", ")}. Nada foi alterado.`);
    }

    // Manter pago: acesso/direitos exatamente como estão; só a
    // mensagem de boas-vindas aprovada pode sair, mais abaixo.
    if (decisao.acao !== "manter-pago") {
    // Kit completo na plataforma (origem sorteio + motivo, sem venda).
    const { error: entErr } = await supabaseAdmin.from("user_entitlements").upsert(
      recursos.map((recurso) => ({ user_id: data.userId, recurso, origem: registro })),
      { onConflict: "user_id,recurso" },
    );
    if (entErr) {
      if (/user_entitlements|relation|schema cache/i.test(entErr.message)) {
        throw new Error(`Tabela de liberações (user_entitlements) existe, mas o servidor não conseguiu gravar nela: ${entErr.message}. Confira permissões/GRANT no Supabase.`);
      }
      throw new Error(entErr.message);
    }

    // Desligado na tela sai do banco (grupo sempre desligado aqui).
    const desligados = permitidos.filter((r) => !recursos.includes(r));
    const { error: delErr } = await supabaseAdmin
      .from("user_entitlements")
      .delete()
      .eq("user_id", data.userId)
      .in("recurso", desligados);
    if (delErr && !/user_entitlements|relation|schema cache/i.test(delErr.message)) {
      throw new Error(delErr.message);
    }

    const { error: updErr } = await supabaseAdmin
      .from("profiles")
      .update({
        status: "ativo",
        access_status: "active",
        // Ganhador da live é "sorteio" mesmo com o fim vindo da tela
        // (a tela sempre manda fimIso): a tabela mostra "Liberado ·
        // ganhador da live", não exceção. Personalizada/outro ou
        // exceção paga mais barata continua "excecao".
        access_reason: motivoTipo === "sorteio_live" && valorCentavos === 0 ? "sorteio" : "excecao",
        expires_at: fimEfetivo.toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.userId);
    if (updErr) throw new Error(updErr.message);
    }

    // Sem grupo do WhatsApp no sorteio: nada a adicionar/remover.

    // Boas-vindas no WhatsApp: SÓ se ela aprovou na prévia (marcou o
    // envio). Sem aprovação, nada dispara. Falha não desfaz o sorteio.
    let whatsapp: "enviado" | "sem-telefone" | "falhou" | "nao-aprovado" = "nao-aprovado";
    let whatsappErro: string | null = null;
    if (data.enviarMensagem === true) {
      const phone = (profile.phone ?? "").trim();
      const body = (data.mensagem ?? "").trim();
      if (!phone) whatsapp = "sem-telefone";
      else if (!body) { whatsapp = "falhou"; whatsappErro = "Mensagem vazia na prévia."; }
      else {
        try {
          const { sendWhatsAppMessage } = await import("@/lib/viperconnect");
          const res = await sendWhatsAppMessage({ to: phone, body });
          if (res.ok) whatsapp = "enviado";
          else { whatsapp = "falhou"; whatsappErro = res.error ?? "envio recusado"; }
        } catch (e) {
          whatsapp = "falhou";
          whatsappErro = e instanceof Error ? e.message : String(e);
        }
      }
    }

    return { ok: true, expiresAt: decisao.acao === "manter-pago" && profile.expires_at ? new Date(profile.expires_at).toISOString() : fimEfetivo.toISOString(), preservouDataAtual: fimEfetivo > fim, escolhaConflito: data.escolhaConflito ?? null, mantevePago: decisao.acao === "manter-pago", dias: Math.max(1, Math.ceil((fimEfetivo.getTime() - Date.now()) / 86400000)), motivo, recursos, valorPagoCentavos: valorCentavos, whatsapp, whatsappErro };
  });

/** Novo fim da prorrogação: soma os dias ao fim atual (não a hoje),
 * no fim do dia em Brasília. Se já venceu, soma a partir de hoje. */
export function fimProrrogacao(fimAtualIso: string | null, dias: number, agora = new Date()): Date {
  const atual = fimAtualIso ? new Date(fimAtualIso) : null;
  const base = atual && atual > agora ? atual : agora;
  // Data no fuso de Brasília (UTC-3) + dias, vencendo 23:59:59 daqui.
  const baseSp = new Date(base.getTime() - 3 * 3600_000);
  return new Date(Date.UTC(
    baseSp.getUTCFullYear(), baseSp.getUTCMonth(), baseSp.getUTCDate() + dias,
    23 + 3, 59, 59, 0,
  ));
}

/**
 * Prorroga uma exceção/sorteio ativo sem recriar a liberação: só muda
 * a data de fim. Preserva simulado/material e o pré-teste do jeito
 * que ela deixou para a pessoa; grupo continua desligado (sai se
 * houver registro antigo). Sem venda, sem rebaixar quem pagou e sem
 * encurtar acesso mais longo.
 */
export const prorrogarExcecao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; dias?: number; fimIso?: string }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile, error: profErr } = await supabaseAdmin
      .from("profiles")
      .select("access_reason, status, expires_at")
      .eq("id", data.userId)
      .maybeSingle();
    if (profErr) throw new Error(profErr.message);
    if (!profile) throw new Error("Usuário não encontrado.");
    if (profile.access_reason === "pago") {
      throw new Error("Esta pessoa já pagou (acesso vitalício). Não há exceção para prorrogar.");
    }
    const { data: compra } = await supabaseAdmin
      .from("pix_transactions")
      .select("txid")
      .eq("user_id", data.userId)
      .eq("status", "CONCLUIDA")
      .limit(1)
      .maybeSingle();
    if (compra) {
      throw new Error("Esta pessoa já tem compra concluída registrada. Prorrogação de exceção não foi aplicada.");
    }
    if (!["sorteio", "excecao"].includes(profile.access_reason ?? "")) {
      throw new Error("Esta pessoa não está numa exceção/sorteio. Use a liberação por exceção para liberar primeiro.");
    }
    const fimAtual = profile.expires_at ? new Date(profile.expires_at) : null;
    let fim: Date;
    if (data.fimIso) {
      fim = new Date(data.fimIso);
      if (Number.isNaN(fim.getTime())) throw new Error("Data de fim inválida: escolha uma data futura.");
    } else {
      const dias = data.dias ?? 30;
      if (![7, 15, 30].includes(dias)) throw new Error("Prorrogação inválida: escolha +7, +15, +30 dias ou uma data.");
      fim = fimProrrogacao(profile.expires_at, dias);
    }
    if (fim <= new Date() || fim.getTime() > Date.now() + 400 * 24 * 3600_000) {
      throw new Error("Data de fim inválida: escolha um fim futuro de até 1 ano.");
    }
    if (fimAtual && fim <= fimAtual) {
      throw new Error(`O acesso atual já vale até ${fimAtual.toLocaleDateString("pt-BR")}. Escolha uma data depois dessa para prorrogar; nada foi encurtado.`);
    }
    // Grupo nunca entra por exceção: registro antigo sai. O resto dos
    // recursos (simulado/material/pré-teste) fica exatamente como está.
    const { error: delErr } = await supabaseAdmin
      .from("user_entitlements")
      .delete()
      .eq("user_id", data.userId)
      .eq("recurso", "grupo");
    if (delErr && !/user_entitlements|relation|schema cache/i.test(delErr.message)) {
      throw new Error(delErr.message);
    }
    const { error: updErr } = await supabaseAdmin
      .from("profiles")
      .update({
        status: "ativo",
        access_status: "active",
        expires_at: fim.toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.userId);
    if (updErr) throw new Error(updErr.message);
    return { ok: true, expiresAt: fim.toISOString(), fimAnterior: profile.expires_at };
  });
