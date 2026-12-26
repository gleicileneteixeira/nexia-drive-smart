// Tipos de liberação do simulado — desenho em prévia (2026-12-22).
// EXCEÇÃO e PERSONALIZADA são a MESMA tela e a MESMA regra: uma tela só
// ("Liberar exceção"), com duração e interruptores. O sorteio é só um atalho
// que já preenche essa tela: 30 dias, simulado + material ligados,
// pré-teste DESLIGADO e grupo desligado. Mudar duração/interruptor na mesma tela = personalizada,
// sem trocar de fluxo nem de validação.
// Exceção pode ser paga mais barata: registra valor pago + método, mas continua
// EXCEÇÃO — não vira venda normal, não entra no total de vendas e pagar menos
// NÃO liga grupo (grupo é só de quem pagou o item; ganhador de live/exceção
// entra no grupo só se a Gleice mandar o link manualmente, fora do aplicativo).
// Pré-teste NÃO entra automático na exceção/sorteio (correção dela,
// 2026-12-25 à noite): só quem pagou, quem ela liberar ligando o
// interruptor para aquela pessoa, ou quem receber dela o link de 24h.
// Nunca rebaixar quem já pagou.

export type TipoLiberacao =
  | "excecao" // sorteio/live E personalizada: mesma tela, mesma regra
  | "pago_pix_plataforma"
  | "pago_whatsapp_manual"
  | "teste_1h";

/** Motivo dentro da exceção (mesma tela; só muda o preenchimento inicial). */
export type MotivoExcecao = "sorteio_live" | "personalizada" | "outro";

/** Método quando a exceção é paga mais barata (fora da venda normal). */
export type MetodoPagamentoExcecao =
  | "pix_fora_plataforma"
  | "cartao"
  | "dinheiro"
  | "outro";

/**
 * Pagamento da exceção: valor 0 = grátis (sorteio/teste), sem método.
 * Valor > 0 = exceção paga mais barata: método obrigatório e o registro
 * fica marcado como exceção (viraVenda=false), nunca como venda normal.
 */
export type PagamentoExcecao = {
  valorPagoCentavos: number;
  metodo: MetodoPagamentoExcecao | null;
};

export const PAGAMENTO_EXCECAO_GRATIS: PagamentoExcecao = {
  valorPagoCentavos: 0,
  metodo: null,
};

export type RecursosLiberacao = {
  simulado: boolean;
  materialFeed: boolean;
  preTeste: boolean;
  grupo: boolean;
};

export type DuracaoLiberacao =
  | { tipo: "horas"; horas: number } // ex.: teste = 1
  | { tipo: "dias"; dias: number } // 2, 3, 7, 15, 30
  | { tipo: "meses"; meses: number } // 3, 6
  | { tipo: "anos"; anos: number } // 1
  | { tipo: "ate"; fimIso: string } // outra data escolhida
  | { tipo: "vitalicio" }; // pago

export const DURACOES_EXCECAO: { rotulo: string; duracao: DuracaoLiberacao }[] = [
  { rotulo: "1 hora", duracao: { tipo: "horas", horas: 1 } },
  { rotulo: "2 dias", duracao: { tipo: "dias", dias: 2 } },
  { rotulo: "3 dias", duracao: { tipo: "dias", dias: 3 } },
  { rotulo: "7 dias", duracao: { tipo: "dias", dias: 7 } },
  { rotulo: "15 dias", duracao: { tipo: "dias", dias: 15 } },
  { rotulo: "30 dias", duracao: { tipo: "dias", dias: 30 } },
  { rotulo: "3 meses", duracao: { tipo: "meses", meses: 3 } },
  { rotulo: "6 meses", duracao: { tipo: "meses", meses: 6 } },
  { rotulo: "1 ano", duracao: { tipo: "anos", anos: 1 } },
  // "Outra data": a tela pede data/hora de fim e monta { tipo: "ate", fimIso }.
];

/** Padrão da exceção/personalizada: estudo ligado; pré-teste e grupo fora. */
export const RECURSOS_PADRAO_EXCECAO: RecursosLiberacao = {
  simulado: true,
  materialFeed: true,
  preTeste: false,
  grupo: false,
};

/** "TUDO" da exceção: clique deliberado dela para aquela pessoa (inclui
 * pré-teste, com confirmação se sem pagamento); grupo nunca. */
export const TUDO_LIGADO: RecursosLiberacao = {
  simulado: true,
  materialFeed: true,
  preTeste: true,
  grupo: false,
};

export type PresetLiberacao = {
  tipo: TipoLiberacao;
  rotulo: string;
  duracao: DuracaoLiberacao;
  /** null = recursos vêm do item comprado (pago). */
  recursos: RecursosLiberacao | null;
  viraVenda: boolean;
};

export const PRESETS: PresetLiberacao[] = [
  {
    // Atalho da mesma tela de exceção: preenche 30 dias + padrão sem
    // pré-teste e sem grupo. Ela pode mudar duração/interruptores ali mesmo.
    tipo: "excecao",
    rotulo: "Exceção — sorteio/live (atalho: 30 dias, sem pré-teste e sem grupo; pode registrar valor menor pago)",
    duracao: { tipo: "dias", dias: 30 },
    recursos: RECURSOS_PADRAO_EXCECAO,
    viraVenda: false,
  },
  {
    tipo: "pago_pix_plataforma",
    rotulo: "Pago — Pix na plataforma (automático, vitalício)",
    duracao: { tipo: "vitalicio" },
    recursos: null, // pelo item comprado; grupo/pré-teste só se comprou
    viraVenda: true,
  },
  {
    tipo: "pago_whatsapp_manual",
    rotulo: "Pago — WhatsApp/manual (vitalício, registrar valor/data/método)",
    duracao: { tipo: "vitalicio" },
    recursos: null,
    viraVenda: true,
  },
  {
    tipo: "teste_1h",
    rotulo: "Teste de 1 hora (sem grupo e sem pré-teste)",
    duracao: { tipo: "horas", horas: 1 },
    recursos: { ...RECURSOS_PADRAO_EXCECAO, preTeste: false },
    viraVenda: false,
  },
];

/** Fim do acesso a partir de agora; null = vitalício. */
export function fimDaLiberacao(d: DuracaoLiberacao, agora = new Date()): Date | null {
  const fim = new Date(agora);
  switch (d.tipo) {
    case "vitalicio":
      return null;
    case "ate":
      return new Date(d.fimIso);
    case "horas":
      fim.setHours(fim.getHours() + d.horas);
      return fim;
    case "dias":
      fim.setDate(fim.getDate() + d.dias);
      return fim;
    case "meses":
      fim.setMonth(fim.getMonth() + d.meses);
      return fim;
    case "anos":
      fim.setFullYear(fim.getFullYear() + d.anos);
      return fim;
  }
}

/**
 * Trava anti-rebaixamento: liberação nova não pode encurtar acesso maior
 * nem tirar recurso de quem já tem (ex.: compradora vitalícia).
 * Retorna o motivo da recusa, ou null se pode aplicar.
 */
export function motivoRecusaLiberacao(
  atual: { fim: Date | null; recursos: RecursosLiberacao; pagou: boolean } | null,
  nova: { fim: Date | null; recursos: RecursosLiberacao },
): string | null {
  if (!atual) return null;
  if (atual.pagou && nova.fim !== null)
    return "Esta pessoa já pagou (vitalício). Liberação com prazo rebaixaria o acesso dela.";
  if (atual.fim === null && nova.fim !== null)
    return "Acesso atual é vitalício; a nova liberação tem prazo e encurtaria o acesso.";
  if (atual.fim && nova.fim && nova.fim < atual.fim)
    return "A nova liberação termina antes do acesso atual e encurtaria o prazo dela.";
  const perdeu = (Object.keys(atual.recursos) as (keyof RecursosLiberacao)[]).filter(
    (k) => atual.recursos[k] && !nova.recursos[k],
  );
  if (perdeu.length)
    return `A nova liberação tiraria acesso que ela já tem: ${perdeu.join(", ")}.`;
  return null;
}

/**
 * Estado inicial da tela única de exceção. Sorteio/live abre preenchido
 * (30 dias, sem pré-teste e sem grupo); personalizada abre no mesmo padrão e ela
 * ajusta duração/interruptores na mesma tela. Mesma validação nos dois.
 */
export function estadoInicialExcecao(motivo: MotivoExcecao = "sorteio_live") {
  return {
    tipo: "excecao" as const,
    motivo,
    duracao: { tipo: "dias", dias: 30 } as DuracaoLiberacao,
    recursos: { ...RECURSOS_PADRAO_EXCECAO },
    // Nasce grátis/sem pagamento; se ela cobrar mais barato, preenche
    // valor + método aqui mesmo — sem virar venda normal.
    pagamento: { ...PAGAMENTO_EXCECAO_GRATIS },
  };
}

/**
 * Valida o pagamento da exceção. Retorna o erro para mostrar na tela,
 * ou null se está certo. Valor maior que zero exige método; grátis não
 * pode ter método (para não parecer venda).
 */
export function erroPagamentoExcecao(p: PagamentoExcecao): string | null {
  if (!Number.isInteger(p.valorPagoCentavos) || p.valorPagoCentavos < 0)
    return "Valor pago inválido: informe um valor em reais, ou deixe R$ 0,00 se for grátis.";
  if (p.valorPagoCentavos > 0 && !p.metodo)
    return "Exceção paga mais barata: escolha o método (Pix por fora, cartão, dinheiro ou outro).";
  if (p.valorPagoCentavos === 0 && p.metodo)
    return "Sem valor pago é exceção grátis: deixe o método em 'sem pagamento'.";
  return null;
}

const ROTULO_METODO_EXCECAO: Record<MetodoPagamentoExcecao, string> = {
  pix_fora_plataforma: "Pix por fora da plataforma",
  cartao: "Cartão",
  dinheiro: "Dinheiro",
  outro: "Outro",
};

/** Linha da confirmação final: deixa claro que não é venda normal. */
export function resumoPagamentoExcecao(p: PagamentoExcecao): string {
  if (p.valorPagoCentavos === 0) return "Exceção grátis — sem pagamento, não é venda.";
  const valor = (p.valorPagoCentavos / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
  const metodo = p.metodo ? ROTULO_METODO_EXCECAO[p.metodo] : "método não informado";
  return `Exceção paga mais barata: ${valor} via ${metodo} — registrada como exceção, não como venda normal.`;
}

/**
 * Grupo na exceção/teste nunca entra pelo aplicativo (só quem pagou o
 * item, ou link manual da Gleice fora daqui). Se algum fluxo tentar ligar
 * o grupo sem pagamento, pede confirmação escrita e registra
 * quem/motivo/fim. Pré-teste igual: nasce desligado; ligar para uma
 * pessoa sem pagamento pede a mesma confirmação escrita e fica
 * registrado quem liberou/motivo/fim (correção dela, 2026-12-25).
 */
export function precisaConfirmarSemPagamento(
  tipo: TipoLiberacao,
  recursos: RecursosLiberacao,
): boolean {
  const pago = tipo === "pago_pix_plataforma" || tipo === "pago_whatsapp_manual";
  return !pago && (recursos.grupo || recursos.preTeste);
}
