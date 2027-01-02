// Oferta 3h (pedido dela 2026-12-16: janela menor p/ urgência).
// Cadastro novo: 3 horas para Kit completo R$37,90 vitalício (tudo).
// Depois: simulado R$37,90 + order bump um por vez:
// material de apoio+pré-teste R$18,90 no carrinho;
// grupo R$12,90 dentro do pedido (sem oferta de grupo sozinho). Total R$69,70.
// Preços configuráveis no admin; oferta desligada = nada muda.
// Complementos flagados antigos (grupo/pré-teste/aulão junto do
// simulador): desligados. No modo 2, grupo de estudo e material
// de apoio aparecem como "liberados para você" no pagamento.
export const COMPLEMENTOS_FLAGADOS_ATIVOS = false;
export type ItemOferta = "kit" | "kit39" | "simulado" | "material" | "grupo" | "psicotecnico" | "teorico" | "preteste" | "grupo-preteste";
// Combos da tela inicial (2026-12-21): só psicotécnico R$37,90, só
// teórico R$37,90, ou Kit completo (precoKit) — o mais vantajoso,
// foguetinho: as duas partes + material/pré-teste/grupo por menos
// que as duas partes separadas (R$74,00). Preço sempre no servidor.
/** Modos de cobrança selecionáveis no Admin (2026-12-26), um só
 *  ligado por vez. 1 = carro-forte: kit R$37,90 com urgência na
 *  tela, mas nunca vence (entrou/voltou, caixinha estoura e o
 *  relógio de 3h recomeça). 2 = compra individual: escolhe
 *  psicotécnico ou teórico e cai no pagamento com grupo de
 *  estudo + material de apoio liberados e marcados. Só duas
 *  ofertas, sem terceiro modo (simplificação dela, 2026-12-26). */
export type ModoCobranca = 1 | 2;
// Leitura simples no Admin (desenho final dela, 2026-12-26):
// flag FLEGADA = a oferta EXPIRA (modo 2, válvula de escape,
// kit de R$ 49,90 na terceira tela); flag NÃO flegada = a
// oferta NÃO EXPIRA (modo 1, principal, caixinha estoura e
// renova, kit sempre R$ 37,90). Padrão sem flag: não expira.
export const MODOS_COBRANCA: { modo: ModoCobranca; titulo: string; descricao: string }[] = [
  { modo: 1, titulo: "Não expira — kit sempre R$ 37,90 (principal)", descricao: "Flag desmarcada: a caixinha estoura e o relógio de 3 horas recomeça a cada entrada. Fala que vence, mas ninguém perde o kit de R$ 37,90." },
  { modo: 2, titulo: "Expira — compra individual + kit R$ 49,90", descricao: "Flag marcada: segunda tela só perguntando psicotécnico ou teórico; terceira com o escolhido em cima, grupo de estudo e material de apoio liberados marcados e, embaixo, kit completo por R$ 49,90 com caixinha balançando." },
];
export interface ConfigOferta {
  modoCobranca: ModoCobranca;
  ofertaExpira: boolean; // flag do Admin: true = expira (modo 2); false/padrão = não expira (modo 1)
  ativa: boolean; // chave geral legada, mantida sincronizada ao modo
  // Liga/desliga cada oferta separadamente (admin super):
  // oferta1 = cadastro aprovado, oferta2 = Kit 3h,
  // oferta3 = pedido depois das 3h (grupo DENTRO do pedido,
  // sem oferta 4 de grupo sozinho).
  ofertas: { oferta1: boolean; oferta2: boolean; oferta3: boolean };
  janelaHoras: number;
  precoKit: number;
  precoKitSegundaTela: number; // kit completo na terceira tela do modo 2: R$49,90
  precoSimulado: number;
  precoPsicotecnico: number;
  precoTeorico: number;
  precoPreTeste: number; // adicional R$24,90, só com simulado/teórico
  precoGrupoPreTeste: number; // complemento grupo+pré-teste (interno R$37,80 = grupo 12,90 + pré-teste 24,90; nunca exibido como preço único), NUNCA sozinho: só junto do simulador ou incluso no kit
  precoAncora: number; // valor cheio exibido na caixinha
  adicionais: Record<"material" | "grupo", { ativo: boolean; preco: number | null }>;
  followupAtivo: boolean; // follow-up da oferta, desligado por padrão
  followup: ConfigFollowup;
}
export interface MarcoFollowup {
  marco: string; label: string; ativo: boolean;
  aposMin?: number; faltamHoras?: number; faltamMin?: number; texto: string;
}
export interface ConfigFollowup {
  retroativoDias: number; // cadastrados nos últimos N dias entram (padrão 2)
  horaInicio: number; horaFim: number; // janela de envio Brasília (8–20)
  marcos: MarcoFollowup[];
}

/** Horário fixo do follow-up/conversão: editável pela admin, padrão
 *  08h–20h Brasília. Compra e reset NÃO usam esta janela. */
export function validarJanelaFollowup(inicio: unknown, fim: unknown): string | null {
  const i = Number(inicio), f = Number(fim);
  if (!Number.isInteger(i) || i < 0 || i > 23) return "Horário inválido: o início precisa ser uma hora cheia de 0 a 23.";
  if (!Number.isInteger(f) || f < 1 || f > 24) return "Horário inválido: o fim precisa ser uma hora cheia de 1 a 24.";
  if (i >= f) return "Horário inválido: o início precisa ser antes do fim (ex.: das 8h às 20h).";
  return null;
}
export function normalizarJanelaFollowup(inicio: unknown, fim: unknown): { horaInicio: number; horaFim: number } {
  return validarJanelaFollowup(inicio, fim)
    ? { horaInicio: 8, horaFim: 20 }
    : { horaInicio: Number(inicio), horaFim: Number(fim) };
}

const TXT = "Oi {nome}! Sua oferta do Kit CNH Fora da Caixinha por R$ 37,90 (tudo vitalício) acaba em {tempo}. Depois disso o simulado continua R$ 37,90, mas material, pré-teste e grupo são vendidos separados. Garante o seu: {link}";
export const FOLLOWUP_PADRAO: ConfigFollowup = {
  retroativoDias: 2, horaInicio: 8, horaFim: 20,
  marcos: [
    // Duas chamadas, fechado por ela em 2026-12-16: 15 minutos depois
    // do cadastro e faltando 1h15 para a oferta de 3h acabar. Sem
    // terceira chamada (sem retroativo).
    { marco: "15min", label: "15 min após cadastro", ativo: true, aposMin: 15, texto: TXT },
    { marco: "faltam-1h15", label: "Faltando 1h15 para acabar", ativo: true, faltamMin: 75, texto: TXT },
  ],
};
export const CONFIG_PADRAO: ConfigOferta = {
  modoCobranca: 1, ofertaExpira: false,
  ativa: true, ofertas: { oferta1: true, oferta2: true, oferta3: true },
  followupAtivo: false, followup: FOLLOWUP_PADRAO, janelaHoras: 3, precoKit: 37.9, precoKitSegundaTela: 49.9, precoSimulado: 37.9, precoPsicotecnico: 37.9, precoTeorico: 37.9, precoPreTeste: 24.9, precoGrupoPreTeste: 37.8, precoAncora: 113.6,
  adicionais: {
    material: { ativo: true, preco: 18.9 },
    grupo: { ativo: true, preco: 12.9 },
  },
};
// Catálogo exibido no checkout (material NÃO inclui pré-teste).
export const CATALOGO: Record<ItemOferta, { nome: string; inclui: string[] }> = {
  kit: { nome: "Kit CNH Fora da Caixinha", inclui: ["Simulado completo", "Material de apoio", "Pré-teste", "Feed de Aprendizado", "Grupo de estudo"] },
  kit39: { nome: "Kit Completo", inclui: ["Simulado psicotécnico", "Simulado teórico", "Material de apoio", "Sala de Aula", "Pré-teste", "Grupo de estudo"] },
  simulado: { nome: "Simulado", inclui: ["Mais de 2.000 questões"] },
  material: {
    nome: "Material de apoio",
    inclui: [
      "Mais de 50 pegadinhas que mais caem no Detran",
      "Vira e Aprende — Palavras do Detran (jogo de cartas)",
      "Manual do Primeiro Condutor digital",
      "Placas de trânsito",
      "Carrinho de dicas",
    ],
  },
  grupo: { nome: "Grupo de apoio", inclui: ["Grupo de estudo no WhatsApp"] },
  psicotecnico: { nome: "Só Psicotécnico", inclui: ["Treino psicotécnico completo", "Raciocínio lógico, atenção e memória"] },
  teorico: { nome: "Só Teórico", inclui: ["Simulado com mais de 2.000 questões", "Quiz de placas de trânsito"] },
  preteste: { nome: "Pré-teste", inclui: ["Pré-teste com questões de prova", "Só junto do simulado"] },
  "grupo-preteste": { nome: "Grupo de apoio + Pré-teste", inclui: ["Grupo de estudo no WhatsApp", "Pré-teste com questões de prova", "Complemento: só junto do simulador, não vende sozinho"] },
};
// Pílulas do que tem dentro do kit (pedido dela 2026-12-26):
// item a item no cartão do kit, primeira tela e kit de
// R$ 49,90 da terceira tela. Só o que o kit libera de verdade
// (ENTITLEMENTS.kit), sem item inventado.
export const PILULAS_KIT = [
  "Simulado psicotécnico", "Simulado teórico", "Material de apoio",
  "Sala de Aula", "Pré-teste", "Grupo de estudo",
];
// Combos exibidos na inicial/checkout; kit = mais vantajoso (🚀).
export function combosOferta(cfg: ConfigOferta) {
  // Comparação da segunda tela (2026-12-26) fechando em
  // R$ 113,60: psicotécnico 37,90 + teórico 37,90 + grupo 12,90 +
  // pré-teste 24,90 = 113,60 separado; kit 37,90; economia
  // 75,70. Preços arredondados bonitos aprovados por ela.
  // para a conta bater sem número feio na tela.
  // Grupo/pré-teste/aulão individual são
  // complementos flagados junto do simulador, nunca avulsos.
  // Aulão individual ainda não tem valor no catálogo: pendente
  // de decisão dela, não entra no total nem no pedido.
  const separado = Math.round((cfg.precoPsicotecnico + cfg.precoTeorico + cfg.precoPreTeste + (cfg.adicionais.grupo.preco ?? 12.9)) * 100) / 100;
  return [
    { item: "psicotecnico" as const, titulo: "Só Psicotécnico", preco: cfg.precoPsicotecnico, destaque: false, complemento: false },
    { item: "teorico" as const, titulo: "Só Teórico", preco: cfg.precoTeorico, destaque: false, complemento: false },
    { item: "grupo-preteste" as const, titulo: "Grupo de apoio + Pré-teste", preco: Math.round((cfg.precoPreTeste + (cfg.adicionais.grupo.preco ?? 12.9)) * 100) / 100, destaque: false, complemento: true },
    { item: "kit" as const, titulo: "Kit Completo", preco: cfg.precoKit, destaque: true, complemento: false,
      economia: Math.max(0, Math.round((separado - cfg.precoKit) * 100) / 100), separado },
  ];
}
// Order bumps no pedido da oferta 3: material e grupo, flagados.
export const ORDEM_BUMPS: ("material" | "grupo")[] = ["material", "grupo"];
export function proximoBump(decididos: ItemOferta[], cfg: ConfigOferta): "material" | "grupo" | null {
  if (!cfg.ativa) return null;
  return ORDEM_BUMPS.find((b) => !decididos.includes(b) && precoServidor(b, cfg) !== null) ?? null;
}
export function parseConfig(raw: unknown): ConfigOferta {
  const c = { ...CONFIG_PADRAO, ...(raw as object ?? {}) } as ConfigOferta;
  c.ofertas = { ...CONFIG_PADRAO.ofertas, ...((raw as any)?.ofertas ?? {}) };
  c.adicionais = {
    material: { ...CONFIG_PADRAO.adicionais.material, ...((raw as any)?.adicionais?.material ?? {}) },
    grupo: { ...CONFIG_PADRAO.adicionais.grupo, ...((raw as any)?.adicionais?.grupo ?? {}) },
  };
  const f = (raw as any)?.followup ?? {};
  c.followup = { ...FOLLOWUP_PADRAO, ...f,
    // Tempos são os fechados por ela (15min / faltando 1h15): config
    // salva antiga só reaproveita liga/desliga e texto de cada marco.
    marcos: FOLLOWUP_PADRAO.marcos.map((m) => {
      const salvo = (f.marcos ?? []).find((x: any) => x.marco === m.marco) ?? {};
      const texto = String(salvo.texto ?? m.texto).replaceAll("{horas}h", "{tempo}").replaceAll("{horas}", "{tempo}").replaceAll("R$ 212,90", "R$ 37,90").replaceAll("R$ 29,90", "R$ 37,90").replaceAll("R$ 37,00", "R$ 37,90");
      return { ...m, ativo: salvo.ativo ?? m.ativo, texto };
    }) };
  // Combos: config antiga sem os preços volta ao padrão R$37,90.
  if (!(c.precoKitSegundaTela > 0)) c.precoKitSegundaTela = 49.9;
  if (!(c.precoPsicotecnico > 0)) c.precoPsicotecnico = 37.9;
  if (!(c.precoTeorico > 0)) c.precoTeorico = 37.9;
  if (!(c.precoPreTeste > 0)) c.precoPreTeste = 24.9;
  if (!(c.precoGrupoPreTeste > 0)) c.precoGrupoPreTeste = 37.8;
  // Migração da conta antiga (2026-12-26): config salva com os
  // valores que somavam 89,60 sobe para os que somam 113,60.
  // Preço novo dela (2027-01-02): tudo subiu o mesmo percentual: 29,90 virou
  // R$ 37,90. Config salva antiga sobe sozinha; separado
  // 37,90+37,90+24,90+12,90 = 113,60 e kit da segunda tela 49,90
  // (mesmo percentual em todos, arredondado bonito aprovado por ela).
  if (c.precoKit === 29.9 || c.precoKit === 37) c.precoKit = 37.9;
  if (c.precoSimulado === 29.9 || c.precoSimulado === 37) c.precoSimulado = 37.9;
  if (c.precoPsicotecnico === 29.9 || c.precoPsicotecnico === 37) c.precoPsicotecnico = 37.9;
  if (c.precoTeorico === 29.9 || c.precoTeorico === 37) c.precoTeorico = 37.9;
  if (c.precoKitSegundaTela === 39.9) c.precoKitSegundaTela = 49.9;
  if (c.precoAncora === 89.9 || c.precoAncora === 111.8) c.precoAncora = 113.6;
  if (c.precoPreTeste === 20.2 || c.precoPreTeste === 19.9) c.precoPreTeste = 24.9;
  if (c.precoGrupoPreTeste === 30.1 || c.precoGrupoPreTeste === 29.8) c.precoGrupoPreTeste = 37.8;
  if (c.precoAncora === 89.6) c.precoAncora = 113.6;
  if (c.adicionais.material.preco === 14.9) c.adicionais.material.preco = 18.9;
  if (c.adicionais.grupo.preco === 9.9) c.adicionais.grupo.preco = 12.9;
  if (!(c.adicionais.grupo.preco! > 0)) c.adicionais.grupo.preco = 12.9;
  c.janelaHoras = 3; // janela fechada por ela em 2026-12-16 (era 24h)
  // Modo de cobrança: config antiga sem o campo cai no modo 1,
  // o principal que ela vai deixar ligado (2026-12-26).
  // Flag expira/não expira: config nova manda pela flag; config
  // antiga sem flag cai no modo salvo (3 migra para o 2); sem
  // nada, padrão não expira (modo 1, principal dela).
  c.modoCobranca = typeof (raw as any)?.ofertaExpira === "boolean"
    ? ((raw as any).ofertaExpira ? 2 : 1)
    : ((raw as any)?.modoCobranca === 2 || (raw as any)?.modoCobranca === 3 ? 2 : 1);
  Object.assign(c, sincronizarModo(c));
  // Conversão (cadastrou e não comprou / pendente): horário fixo
  // editável pela admin, padrão 08h–20h Brasília; inválido volta ao
  // padrão. Compra e reset são transacionais: qualquer hora.
  Object.assign(c.followup, normalizarJanelaFollowup(f.horaInicio, f.horaFim));
  return c;
}
export function dentroDaJanela(cadastroEm: string | Date, cfg: ConfigOferta, agora = new Date()): boolean {
  const inicio = new Date(cadastroEm).getTime();
  return Number.isFinite(inicio) && agora.getTime() - inicio <= cfg.janelaHoras * 3600_000;
}
/** Sincroniza as chaves legadas ao modo escolhido, sem tocar
 *  em preços/follow-up. Carrinho (oferta3) segue desligado. */
export function sincronizarModo(cfg: ConfigOferta): ConfigOferta {
  return { ...cfg, ativa: true, janelaHoras: 3, precoKit: 37.9, precoKitSegundaTela: 49.9, ofertaExpira: cfg.modoCobranca === 2,
    ofertas: { ...cfg.ofertas, oferta2: cfg.modoCobranca === 1, oferta3: false } };
}
export function aplicarModoCobranca(cfg: ConfigOferta, modo: ModoCobranca): ConfigOferta {
  return sincronizarModo({ ...cfg, modoCobranca: modo });
}
export function itensPermitidos(dentro: boolean, cfg: ConfigOferta): ItemOferta[] {
  // Grupo/pré-teste/aulão nunca avulsos: regra em totalServidor.
  // Modo 1: kit sempre dentro da janela renovada a cada entrada.
  // Modo 2: só Simulado Psicotécnico ou Simulado Teórico, com
  // grupo de estudo e material de apoio liberados no pagamento.
  // Kit por R$ 37,90 é só o modo 1. No modo 2, o kit completo
  // volta na terceira tela por R$ 49,90 (kit39), com caixinha
  // balançando e selo de desconto, sem falar que perdeu a oferta.
  // Modo 2 (expira): dentro das 3h, igual já é hoje, só o kit
  // completo por R$ 37,90. Passou de 3h: individual por
  // R$ 37,90 (psicotécnico ou teórico) com grupo/material
  // liberados, ou o kit completo por R$ 49,90 (kit39) direto
  // embaixo, sem outra caixinha para clicar revelando.
  if (cfg.modoCobranca === 2)
    return dentro ? ["kit"] : ["psicotecnico", "teorico", "grupo", "material", "kit39"];
  return ["kit", "psicotecnico", "teorico", "grupo", "preteste", "grupo-preteste"];
}
// Lista aprovada na prévia (tela oferta 2).
export const LISTA_KIT = [
  "Simulado com mais de 2.000 questões oficiais, as mais cobradas na prova",
  "Mais de 50 pegadinhas que mais caem na prova teórica do Detran",
  "Jogo das palavras difíceis do Detran",
  "Palavras difíceis e siglas do Detran em linguagem simples e popular",
  "Apostila do Primeiro Condutor",
  "Quiz de placas de trânsito para você treinar",
  "Pré-teste com questões de prova",
  "Grupo de estudos — não estude sozinha!",
  "Apoio individual para tirar suas dúvidas",
  "Acesso vitalício, pagou uma vez é seu para sempre",
];
// Preço SEMPRE no servidor; valor do navegador é ignorado.
export function precoServidor(item: ItemOferta, cfg: ConfigOferta): number | null {
  if (item === "kit") return cfg.precoKit;
  if (item === "kit39") return cfg.precoKitSegundaTela > 0 ? cfg.precoKitSegundaTela : null;
  if (item === "simulado") return cfg.precoSimulado;
  if (item === "psicotecnico") return cfg.precoPsicotecnico > 0 ? cfg.precoPsicotecnico : null;
  if (item === "teorico") return cfg.precoTeorico > 0 ? cfg.precoTeorico : null;
  if (item === "preteste") return cfg.precoPreTeste > 0 ? cfg.precoPreTeste : null;
  if (item === "grupo-preteste") return cfg.precoGrupoPreTeste > 0 ? cfg.precoGrupoPreTeste : null;
  const a = cfg.adicionais[item];
  return a.ativo && a.preco && a.preco > 0 ? a.preco : null; // sem preço = não vende
}
export function totalServidor(itens: ItemOferta[], cfg: ConfigOferta, dentro?: boolean): number | null {
  const unicos = new Set(itens);
  // Grupo e pré-teste NUNCA sozinhos (regra dela, 2026-12-26):
  // só como complemento junto do simulador/teórico, ou inclusos
  // no kit. Servidor recusa grupo/pré-teste sem simulador/kit.
  // Terceira estrutura desligada: complemento flagado (pré-teste/
  // aulão) não entra em pedido nenhum por enquanto (kit incluso
  // não é afetado). No modo 2 (2026-12-26): grupo de
  // estudo e material de apoio flegados junto do Simulado
  // Psicotécnico ou do Simulado Teórico, na mesma tela do Pix.
  const modoIndividual = cfg.modoCobranca === 2;
  // Kit é pedido fechado: nunca junto de outro item. Kit de
  // R$ 37,90 só no modo 1; kit de R$ 49,90 (kit39) só na
  // terceira tela do modo 2, recusado fora dali. Modo 2 é um
  // simulado com os liberados, sem os dois juntos, ou o kit39.
  if ((unicos.has("kit") || unicos.has("kit39")) && unicos.size > 1) return null;
  // Modo 2: kit R$ 37,90 só dentro das 3h; individual e kit39
  // só depois que passou o prazo. Sem relógio informado, vale
  // o comportamento antigo (individual, sem kit de R$ 37,90).
  if (modoIndividual && dentro === true
      && [...unicos].some((i) => i !== "kit")) return null;
  if (modoIndividual && dentro !== true && (unicos.has("kit") || unicos.has("simulado")
      || (unicos.has("psicotecnico") && unicos.has("teorico")))) return null;
  if (!modoIndividual && unicos.has("kit39")) return null;
  if (!COMPLEMENTOS_FLAGADOS_ATIVOS
      && (unicos.has("preteste") || unicos.has("grupo-preteste") || (unicos.has("grupo") && !modoIndividual))) return null;
  const temBase = unicos.has("simulado") || unicos.has("teorico") || unicos.has("kit") || unicos.has("kit39")
    || (modoIndividual && unicos.has("psicotecnico"));
  if ((unicos.has("preteste") || unicos.has("grupo") || unicos.has("grupo-preteste")) && !temBase) return null;
  // Material de apoio também não vende sozinho: só junto de um
  // dos simulados (ou incluso no kit).
  if (unicos.has("material") && !temBase) return null;
  let total = 0;
  for (const i of new Set(itens)) { const p = precoServidor(i, cfg); if (p === null) return null; total += p; }
  return Math.round(total * 100) / 100;
}
// Comparação fechando em R$ 113,60: psicotécnico 37,90 +
// teórico 37,90 + grupo 12,90 + pré-teste 24,90 = 113,60
// separado; kit completo 37,90; economia 75,70. Aulão
// individual sem valor no catálogo: fora da conta até ela decidir.
export function totalSeparado(cfg: ConfigOferta): number | null {
  // Comparação de valores (não é pedido): soma do catálogo mesmo
  // com os complementos flagados desligados.
  const partes = [precoServidor("psicotecnico", cfg), precoServidor("teorico", cfg),
    precoServidor("grupo", cfg), precoServidor("preteste", cfg)];
  if (partes.some((v) => v === null)) return null;
  return Math.round(partes.reduce((a, b) => a! + b!, 0) * 100) / 100;
}
export function valoresItensKit(cfg: ConfigOferta) {
  return [
    { item: "psicotecnico" as const, titulo: "Psicotécnico", preco: cfg.precoPsicotecnico },
    { item: "teorico" as const, titulo: "Teórico + simulado", preco: cfg.precoTeorico },
    { item: "grupo" as const, titulo: "Grupo de estudo (complemento do simulador)", preco: cfg.adicionais.grupo.preco ?? 12.9 },
    { item: "preteste" as const, titulo: "Pré-teste (complemento do simulador)", preco: cfg.precoPreTeste },
  ];
}
export const ENTITLEMENTS: Record<ItemOferta, string[]> = {
  kit: ["simulado", "feed", "material", "pre-teste", "grupo", "psicotecnico", "teorico"],
  kit39: ["simulado", "feed", "material", "pre-teste", "grupo", "psicotecnico", "teorico"],
  // Acesso só do comprado: combo de uma parte não libera a outra.
  psicotecnico: ["psicotecnico"],
  teorico: ["teorico", "simulado"],
  simulado: ["simulado"],
  material: ["feed", "material"],
  grupo: ["grupo"],
  preteste: ["pre-teste"],
  // Complemento junto do simulador: só grupo + pré-teste, sem
  // simulado/material liberado escondido (o simulador vem do
  // item teórico/simulado do mesmo pedido).
  "grupo-preteste": ["grupo", "pre-teste"],
};
export function temAcesso(entitlements: string[], recurso: string, legadoPago: boolean): boolean {
  if (legadoPago) return true; // quem já pagou kit mantém tudo
  return entitlements.includes(recurso);
}

// ── Código da live ─────────────────────────────────────────────────
// Ligar gera código NOVO aleatório (letras+números); desligar apaga
// e invalida na hora, sem guardar histórico. Com código válido o
// Kit volta a R$37,90 mesmo depois da janela de 3h.
export interface Cupom {
  codigo: string; tipo: "percentual" | "fixo"; valor: number;
  ativo: boolean; maxUsos: number | null; usos: number;
  // Duração editável pela admin (horas). Padrão atual conferido:
  // sem prazo — vale até ela desligar (null). Com duração, expira
  // sozinho em expiraEm e o código para de valer na hora.
  duracaoHoras?: number | null;
  criadoEm?: string | null; // ISO de quando ligou
  expiraEm?: string | null; // ISO calculado (null = até desligar)
}
export function validarDuracaoCodigoLive(horas: unknown): string | null {
  if (horas === null || horas === undefined || horas === "" || Number(horas) === 0) return null;
  const h = Number(horas);
  if (!Number.isFinite(h) || h < 0.5 || h > 720)
    return "Duração inválida: use de 0,5 a 720 horas, ou 0 para valer até desligar.";
  return null;
}
export function expiracaoCodigoLive(duracaoHoras: number | null | undefined, desde = new Date()): string | null {
  if (!duracaoHoras || validarDuracaoCodigoLive(duracaoHoras)) return null;
  return new Date(desde.getTime() + duracaoHoras * 3600_000).toISOString();
}
export function codigoLiveExpirado(cupom: Cupom | null, agora = new Date()): boolean {
  return !!cupom?.expiraEm && agora.getTime() >= new Date(cupom.expiraEm).getTime();
}
export function normalizarCodigo(c: string): string {
  return c.trim().toUpperCase().replace(/\s+/g, "");
}
export function gerarCodigoLive(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sem 0/O/1/I/L p/ ditar na live
  const buf = new Uint32Array(6);
  (globalThis.crypto ?? { getRandomValues: (a: Uint32Array) => a.map(() => Math.floor(Math.random() * 2 ** 32)) }).getRandomValues(buf);
  return [...buf].map((n) => chars[n % chars.length]).join("");
}
export function cupomValido(cupom: Cupom | null, codigoDigitado: string): boolean {
  if (!cupom || !cupom.ativo || !cupom.codigo) return false;
  if (normalizarCodigo(codigoDigitado) !== normalizarCodigo(cupom.codigo)) return false;
  if (cupom.maxUsos !== null && cupom.usos >= cupom.maxUsos) return false;
  if (codigoLiveExpirado(cupom)) return false; // duração acabou: não vale mais
  return true;
}
// Desconto sobre o total do servidor; nunca abaixo de R$0,01.
export function totalComCupom(total: number, cupom: Cupom | null, codigo: string): number {
  if (!cupomValido(cupom, codigo) || cupom!.valor <= 0) return total;
  const desc = cupom!.tipo === "percentual" ? total * (cupom!.valor / 100) : cupom!.valor;
  return Math.max(0.01, Math.round((total - desc) * 100) / 100);
}
// ── Follow-up de vendas da oferta 3h ──────────────────────────────
// Cadastro sem comprar: duas chamadas — 15min após o cadastro e
// faltando 1h15 para acabar (fechado por ela em 2026-12-16).
// Para ao comprar ou expirar a janela. Desligado por padrão
// (config.followupAtivo); envio reaproveita WhatsApp/follow-up Pix
// existente (08h–20h Brasília), com log por marco (unique user+marco).
export const MARCOS_FOLLOWUP = FOLLOWUP_PADRAO.marcos;
export function horasRestantes(cadastroEm: string | Date, cfg: ConfigOferta, agora = new Date()): number {
  const fim = new Date(cadastroEm).getTime() + cfg.janelaHoras * 3600_000;
  return (fim - agora.getTime()) / 3600_000;
}
// Janela de envio 08h–20h Brasília (configurável), sem duplicar marco.
export function dentroJanelaEnvio(cfg: ConfigOferta, agora = new Date()): boolean {
  const h = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }).format(agora));
  return h >= cfg.followup.horaInicio && h < cfg.followup.horaFim;
}
export function marcoDevido(cadastroEm: string | Date, cfg: ConfigOferta, jaEnviados: string[], comprou: boolean, agora = new Date()): string | null {
  if (!cfg.followupAtivo || comprou) return null;
  if (!dentroJanelaEnvio(cfg, agora)) return null;
  const idadeH = (agora.getTime() - new Date(cadastroEm).getTime()) / 3600_000;
  if (!Number.isFinite(idadeH) || idadeH < 0) return null;
  const restam = horasRestantes(cadastroEm, cfg, agora);
  if (restam <= 0) return null; // janela acabou: sem chamada extra
  for (const m of cfg.followup.marcos) {
    if (!m.ativo || jaEnviados.includes(m.marco)) continue;
    if (m.aposMin !== undefined && idadeH * 60 >= m.aposMin) return m.marco;
    if (m.faltamHoras !== undefined && restam <= m.faltamHoras) return m.marco;
    if (m.faltamMin !== undefined && restam * 60 <= m.faltamMin) return m.marco;
  }
  return null;
}
export function textoFollowup(nome: string, restamHoras: number, cfg: ConfigOferta = CONFIG_PADRAO, marco?: string): string {
  const tpl = cfg.followup.marcos.find((m) => m.marco === marco)?.texto ?? FOLLOWUP_PADRAO.marcos[0].texto;
  const mins = Math.max(1, Math.round(restamHoras * 60));
  const tempo = mins >= 60 ? `${Math.floor(mins / 60)}h${mins % 60 ? String(mins % 60).padStart(2, "0") : ""}` : `${mins} minutos`;
  return tpl.replaceAll("{nome}", nome || "")
    .replaceAll("{tempo}", tempo)
    .replaceAll("{horas}", String(Math.max(1, Math.round(restamHoras))))
    .replaceAll("{link}", "https://nexia-drive-simulado.vercel.app");
}

// ── Valor temporário R$ 37,90 + relógio de 3h (2026-12-21) ──────
// Botão no admin liga/desliga este modo. Ligado: Kit completo por
// R$ 37,90 com o relógio de 3h contando do cadastro (sair não
// pausa, voltar não zera). Zerou e voltou: UMA caixinha de
// presente recomeça 3h, registrada no servidor. A opção
// carrinho que muda os valores (oferta 3)
// fica em segundo plano, DESLIGADA por enquanto, ligada ou
// desligada esta chave — ela não volta sozinha. Na tela sempre
// aparece que o desconto pode acabar a qualquer momento.
export function relogioReiniciaAoAceitar(cfg: ConfigOferta): boolean {
  return cfg.modoCobranca === 1;
}
/** O botão "Valor temporário R$ 37,90" está ligado? */
export function valorTemporarioAtivo(cfg: ConfigOferta): boolean {
  return cfg.modoCobranca === 1;
}
/** Liga/desliga o valor temporário sem tocar no carrinho (oferta 3
 *  continua desligada/em segundo plano nos dois casos). Desligado
 *  = sem relógio na tela (venda simples), nunca o pedido separado. */
export function aplicarValorTemporario(cfg: ConfigOferta, ligado: boolean): ConfigOferta {
  // Compatibilidade: o botão antigo vira o seletor de modos.
  return aplicarModoCobranca(cfg, ligado ? 1 : 3);
}
/** Estado do relógio da primeira estrutura (2026-12-26):
 *  3h contando do cadastro no servidor — sair não pausa, voltar
 *  não zera, mostra o que falta. Zerou e a pessoa voltou: UMA
 *  caixinha de presente recomeça 3h (segunda chance, registrada
 *  no servidor). Segunda chance zerou: separados + WhatsApp,
 *  sem presente infinito. */
export type FaseRelogioOferta = "janela" | "presente-disponivel" | "segunda-chance" | "expirado";
export function estadoRelogioOferta(
  cadastroEm: string | Date, presenteEm: string | Date | null | undefined,
  cfg: ConfigOferta, agora = new Date(),
): { fase: FaseRelogioOferta; inicio: Date | null; fim: Date | null; restamSeg: number } {
  const janelaMs = cfg.janelaHoras * 3600_000;
  const cadastro = new Date(cadastroEm).getTime();
  const presente = presenteEm ? new Date(presenteEm).getTime() : NaN;
  const monta = (fase: FaseRelogioOferta, inicioMs: number) => ({
    fase, inicio: new Date(inicioMs), fim: new Date(inicioMs + janelaMs),
    restamSeg: Math.max(0, Math.floor((inicioMs + janelaMs - agora.getTime()) / 1000)),
  });
  // Modo 1 nunca vence: a janela é a da última entrada
  // (presenteEm = entrada registrada no servidor); sem registro,
  // vale o cadastro. Zerou com a página aberta, a tela renova.
  if (cfg.modoCobranca === 1) {
    const inicio = Number.isFinite(presente) ? presente : cadastro;
    return Number.isFinite(inicio) ? monta("janela", inicio) : monta("janela", agora.getTime());
  }
  if (Number.isFinite(cadastro) && agora.getTime() - cadastro < janelaMs) return monta("janela", cadastro);
  if (Number.isFinite(presente)) {
    return agora.getTime() - presente < janelaMs
      ? monta("segunda-chance", presente)
      : { fase: "expirado", inicio: null, fim: new Date(presente + janelaMs), restamSeg: 0 };
  }
  return { fase: "presente-disponivel", inicio: null, fim: null, restamSeg: 0 };
}
/** Início válido da janela atual (cadastro ou presente de segunda
 *  chance), ou null se o prazo acabou. Nunca reinicia sozinho:
 *  o presente é registrado uma única vez no servidor. */
export function inicioJanelaOferta(
  cadastroEm: string | Date, presenteEm: string | Date | null | undefined,
  cfg: ConfigOferta, agora = new Date(),
): Date | null {
  return estadoRelogioOferta(cadastroEm, presenteEm, cfg, agora).inicio;
}
