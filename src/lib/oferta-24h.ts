// Oferta 24h (pedido dela 2026-12-16) — DESLIGADA por padrão.
// Cadastro novo: 24h para Kit completo R$29,90 vitalício (tudo).
// Depois: simulado R$29,90 + order bump um por vez:
// material de apoio+pré-teste R$14,90 no carrinho;
// grupo R$9,90 dentro do pedido (sem oferta de grupo sozinho). Total R$54,70.
// Preços configuráveis no admin; oferta desligada = nada muda.
export type ItemOferta = "kit" | "simulado" | "material" | "grupo";
export interface ConfigOferta {
  ativa: boolean; // chave geral; desligada = venda simples atual
  // Liga/desliga cada oferta separadamente (admin super):
  // oferta1 = cadastro aprovado, oferta2 = Kit 24h,
  // oferta3 = pedido depois das 24h (grupo DENTRO do pedido,
  // sem oferta 4 de grupo sozinho).
  ofertas: { oferta1: boolean; oferta2: boolean; oferta3: boolean };
  janelaHoras: number;
  precoKit: number;
  precoSimulado: number;
  precoAncora: number; // valor cheio exibido na caixinha
  adicionais: Record<"material" | "grupo", { ativo: boolean; preco: number | null }>;
  followupAtivo: boolean; // follow-up da oferta, desligado por padrão
  followup: ConfigFollowup;
}
export interface MarcoFollowup {
  marco: string; label: string; ativo: boolean;
  aposMin?: number; faltamHoras?: number; texto: string;
}
export interface ConfigFollowup {
  retroativoDias: number; // cadastrados nos últimos N dias entram (padrão 2)
  horaInicio: number; horaFim: number; // janela de envio Brasília (8–20)
  marcos: MarcoFollowup[];
}
const TXT = "Oi {nome}! Sua oferta do Kit CNH Fora da Caixinha por R$ 29,90 (tudo vitalício) acaba em {horas}h. Depois disso o simulado continua R$ 29,90, mas material, pré-teste e grupo são vendidos separados. Garante o seu: {link}";
export const FOLLOWUP_PADRAO: ConfigFollowup = {
  retroativoDias: 2, horaInicio: 8, horaFim: 20,
  marcos: [
    { marco: "15min", label: "15 min após cadastro", ativo: true, aposMin: 15, texto: TXT },
    { marco: "faltam-12h", label: "Faltam 12h", ativo: true, faltamHoras: 12, texto: TXT },
    { marco: "faltam-3h", label: "Faltam 3h", ativo: true, faltamHoras: 3, texto: TXT },
    { marco: "faltam-1h", label: "Falta 1h", ativo: true, faltamHoras: 1, texto: TXT },
    { marco: "retroativo", label: "Retroativo (cadastro últimos 2 dias, oferta já venceu)", ativo: true,
      texto: "Oi {nome}! Vi que você se cadastrou e ainda não garantiu seu acesso. O Kit CNH Fora da Caixinha com simulado, material, pré-teste e grupo está R$ 29,90 vitalício. Garante o seu: {link}" },
  ],
};
export const CONFIG_PADRAO: ConfigOferta = {
  ativa: true, ofertas: { oferta1: true, oferta2: true, oferta3: true },
  followupAtivo: false, followup: FOLLOWUP_PADRAO, janelaHoras: 24, precoKit: 29.9, precoSimulado: 29.9, precoAncora: 89.9,
  adicionais: {
    material: { ativo: true, preco: 14.9 },
    grupo: { ativo: true, preco: 9.9 },
  },
};
// Catálogo exibido no checkout (material inclui o pré-teste).
export const CATALOGO: Record<ItemOferta, { nome: string; inclui: string[] }> = {
  kit: { nome: "Kit CNH Fora da Caixinha", inclui: ["Simulado completo", "Material de apoio", "Pré-teste", "Feed de Aprendizado", "Grupo de estudo"] },
  simulado: { nome: "Simulado", inclui: ["Mais de 2.000 questões"] },
  material: {
    nome: "Material de apoio + Pré-teste",
    inclui: [
      "Pré-teste só com questões de prova",
      "Mais de 50 pegadinhas que mais caem no Detran",
      "Vira e Aprende — Palavras do Detran (jogo de cartas)",
      "Manual do Primeiro Condutor digital",
      "Placas de trânsito",
      "Carrinho de dicas",
    ],
  },
  grupo: { nome: "Grupo de apoio", inclui: ["Grupo de estudo no WhatsApp"] },
};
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
    marcos: FOLLOWUP_PADRAO.marcos.map((m) => ({ ...m, ...((f.marcos ?? []).find((x: any) => x.marco === m.marco) ?? {}) })) };
  return c;
}
export function dentroDaJanela(cadastroEm: string | Date, cfg: ConfigOferta, agora = new Date()): boolean {
  const inicio = new Date(cadastroEm).getTime();
  return Number.isFinite(inicio) && agora.getTime() - inicio <= cfg.janelaHoras * 3600_000;
}
export function itensPermitidos(dentro: boolean, cfg: ConfigOferta): ItemOferta[] {
  if (!cfg.ativa) return ["kit"]; // venda simples atual
  if (dentro && cfg.ofertas.oferta2) return ["kit"];
  if (cfg.ofertas.oferta3) return ["simulado", "material", "grupo"];
  return ["kit"]; // oferta3 desligada: volta venda simples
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
  if (item === "simulado") return cfg.precoSimulado;
  const a = cfg.adicionais[item];
  return a.ativo && a.preco && a.preco > 0 ? a.preco : null; // sem preço = não vende
}
export function totalServidor(itens: ItemOferta[], cfg: ConfigOferta): number | null {
  let total = 0;
  for (const i of new Set(itens)) { const p = precoServidor(i, cfg); if (p === null) return null; total += p; }
  return Math.round(total * 100) / 100;
}
// Total comprando tudo separado fora da janela (29,90+14,90+9,90=54,70).
export function totalSeparado(cfg: ConfigOferta): number | null {
  return totalServidor(["simulado", "material", "grupo"], cfg);
}
export const ENTITLEMENTS: Record<ItemOferta, string[]> = {
  kit: ["simulado", "feed", "material", "pre-teste", "grupo"],
  simulado: ["simulado"],
  material: ["feed", "material", "pre-teste"],
  grupo: ["grupo"],
};
export function temAcesso(entitlements: string[], recurso: string, legadoPago: boolean): boolean {
  if (legadoPago) return true; // quem já pagou kit mantém tudo
  return entitlements.includes(recurso);
}

// ── Cupom da live ──────────────────────────────────────────────────
// Ela abre o cupom ao entrar na live e fecha ao sair: só vale com
// ativo=true (validação SEMPRE no servidor; uso registrado por txid).
export interface Cupom {
  codigo: string; tipo: "percentual" | "fixo"; valor: number;
  ativo: boolean; maxUsos: number | null; usos: number;
}
export function normalizarCodigo(c: string): string {
  return c.trim().toUpperCase().replace(/\s+/g, "");
}
export function cupomValido(cupom: Cupom | null, codigoDigitado: string): boolean {
  if (!cupom || !cupom.ativo || cupom.valor <= 0) return false;
  if (normalizarCodigo(codigoDigitado) !== normalizarCodigo(cupom.codigo)) return false;
  if (cupom.maxUsos !== null && cupom.usos >= cupom.maxUsos) return false;
  return true;
}
// Desconto sobre o total do servidor; nunca abaixo de R$0,01.
export function totalComCupom(total: number, cupom: Cupom | null, codigo: string): number {
  if (!cupomValido(cupom, codigo)) return total;
  const desc = cupom!.tipo === "percentual" ? total * (cupom!.valor / 100) : cupom!.valor;
  return Math.max(0.01, Math.round((total - desc) * 100) / 100);
}
// ── Follow-up de vendas da oferta 24h ─────────────────────────────
// Cadastro sem comprar: 15min, depois lembretes com tempo restante.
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
  // Retroativo: cadastrou nos últimos N dias e não comprou — entra no
  // fluxo mesmo se a janela de 24h já venceu (marco único, sem duplicar).
  if (restam <= 0) {
    const r = cfg.followup.marcos.find((m) => m.marco === "retroativo");
    return r?.ativo && idadeH <= cfg.followup.retroativoDias * 24 && !jaEnviados.includes("retroativo") ? "retroativo" : null;
  }
  for (const m of cfg.followup.marcos) {
    if (!m.ativo || m.marco === "retroativo" || jaEnviados.includes(m.marco)) continue;
    if (m.aposMin !== undefined && idadeH * 60 >= m.aposMin) return m.marco;
    if (m.faltamHoras !== undefined && restam <= m.faltamHoras) return m.marco;
  }
  return null;
}
export function textoFollowup(nome: string, restamHoras: number, cfg: ConfigOferta = CONFIG_PADRAO, marco?: string): string {
  const tpl = cfg.followup.marcos.find((m) => m.marco === marco)?.texto ?? FOLLOWUP_PADRAO.marcos[0].texto;
  return tpl.replaceAll("{nome}", nome || "")
    .replaceAll("{horas}", String(Math.max(1, Math.round(restamHoras))))
    .replaceAll("{link}", "https://nexia-drive-simulado.vercel.app");
}
