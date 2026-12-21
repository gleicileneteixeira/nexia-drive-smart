// Gestão potente — fluxos visuais, Kanban automático e campanha.
// Lógica PURA (sem rede/banco): testável isolada em tests/.
//
// TRAVAS (pedido dela, nesta ordem — todas precisam passar):
// 1. Interruptor GERAL de disparo nasce DESLIGADO.
// 2. Cada FLUXO e cada COLUNA do Kanban tem liga/desliga próprio,
//    nascendo DESLIGADO. Coluna/fluxo desligado NÃO dispara nem com
//    o geral ligado.
// 3. Aprovação inicial dela: nenhum fluxo dispara sem ela aprovar
//    antes QUEM recebe e o TEXTO exato. Texto alterado depois da
//    aprovação = aprovação cai, precisa aprovar de novo.
// 4. Janela de envio 08h–20h (Brasília), igual ao follow-up da oferta.
// 5. Sem duplicar (chave única pessoa+origem), para ao comprar/mover.
// Objetivo: vender sozinho (WhatsApp + site) — cliques → qualificação
// → oferta → follow-up → recuperação de pendente → sorteio → compra.
// NUNCA prometer aprovação (validarTexto bloqueia).

export type ColunaId = "leads" | "pendentes" | "pagos" | "sorteio";
export type DestinoTipo = "pessoa" | "grupo" | "numero-diario";
/** Fila alternada: atrasado = entrou antes de hoje, dentro dos
 *  últimos 15 dias; hoje = entrou hoje (Brasília). */
export type OrigemFila = "atrasado" | "hoje";
export type BlocoTipo = "mensagem" | "espera" | "condicao" | "destino";

export interface BlocoFluxo {
  id: string;
  tipo: BlocoTipo;
  titulo: string;
  texto?: string; // mensagem (variáveis {nome} {tempo} {link})
  delaySegundos?: number; // padrão 3s; maior = adicionar outro nó
  esperaMinutos?: number; // bloco espera (ex.: 15, ou até faltar 1h15)
  condicao?: "parar-ao-comprar" | "parar-ao-mover" | "so-se-nao-comprou";
  cor: string; // pastel próprio de cada balão
}
export interface DestinoFluxo {
  tipo: DestinoTipo;
  grupoNome?: string; // tipo grupo
  numeroDiario?: string; // tipo numero-diario: 1 número
  horarioDiario?: string; // "09:00" Brasília, 1x/dia
}
export interface AprovacaoInicial {
  aprovadoPor: string;
  aprovadoEm: string; // ISO
  textoAprovado: string; // texto EXATO aprovado
  textosAprovados?: string[]; // cadência: um texto aprovado por marco
  quemAprovado: string; // descrição de quem recebe ("Leads parados 2h")
}
export interface Fluxo {
  id: string;
  nome: string;
  ativo: boolean; // nasce false
  gatilho: "cadastro" | "pagamento" | "reset" | "compra" | "sorteio" | "coluna" | "manual";
  followupRecuperacaoAtivo: boolean; // emergência: nasce false; desligado para SÓ follow-up/recuperação
  pararAoComprar: boolean;
  destino: DestinoFluxo;
  blocos: BlocoFluxo[];
  aprovacao: AprovacaoInicial | null; // sem ela, não dispara
}
export interface ColunaKanban {
  id: ColunaId;
  nome: string;
  ativo: boolean; // nasce false: coluna desligada não dispara
  fluxoId: string | null; // fluxo acionado ao cair/mover p/ cá
  tempoParadoMinutos: number | null; // parado X tempo → 1ª mensagem
}
export interface RemetenteWhatsApp {
  id: string;
  nome: string; // ex.: Principal, Live 2, Recuperação
  numero: string; // sessão conectada na API (só dígitos no envio)
  principal: boolean; // protegido: fora do rodízio de recuperação
  ativo: boolean; // nasce false; só ativo entra no rodízio
  limitePorDia: number; // teto deste número (anti-ban)
  statusApi?: "conectado" | "desconectado" | "desconhecido"; // última consulta à API
  consultadoEm?: string | null; // ISO da última consulta
  padrao?: boolean; // final 47: número padrão conectado
}
export interface ConfigGestao {
  disparoGeral: boolean; // nasce false
  numeroTeste: string; // "testar comigo": só este número
  remetentes: RemetenteWhatsApp[]; // vários números que mandam
  protegerPrincipal: boolean; // true: principal nunca entra no rodízio
  ultimoRemetenteId: string | null; // rodízio continua do próximo
  backfillDias: number; // 1ª rodada: alcança quem cadastrou nos últimos N dias (15)
  primeiraRodadaFeita: boolean; // depois: contínuo, só quem entrar na coluna
  ativadoEm: string | null; // quando o contínuo começou (ISO)
  horaInicio: number; horaFim: number; // janela 8–20
  limitePorRodada: number; // anti-ban: teto por rodada do agendador (2; fila alternada = 1)
  limitePorDia: number; // anti-ban: teto diário total (30)
  intervaloSegundos: number; // anti-ban: pausa entre pessoas na rodada (60)
  filaAlternada: boolean; // true: 1 atrasado (15 dias) + 1 do dia, alternando
  intervaloFilaMinutos: number; // 1 envio a cada X min na fila alternada (30, mínimo 30)
  ultimoTipoFila: OrigemFila | null; // último CONFIRMADO; a vez é do outro
  ultimoEnvioFilaEm: string | null; // ISO do último confirmado (conta os 30min)
  fluxos: Fluxo[];
  colunas: ColunaKanban[];
}

export const DELAY_PADRAO_SEGUNDOS = 3;
export function normalizarDelay(v: number | undefined | null): number {
  if (v === undefined || v === null || !Number.isFinite(v)) return DELAY_PADRAO_SEGUNDOS;
  return Math.min(60, Math.max(0, Math.round(v)));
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

const bloco = (id: string, tipo: BlocoTipo, titulo: string, cor: string, extra: Partial<BlocoFluxo> = {}): BlocoFluxo =>
  ({ id, tipo, titulo, cor, delaySegundos: DELAY_PADRAO_SEGUNDOS, ...extra });

export const CONFIG_PADRAO: ConfigGestao = {
  disparoGeral: false,
  followupRecuperacaoAtivo: false,
  numeroTeste: "",
  remetentes: [], protegerPrincipal: true, ultimoRemetenteId: null,
  backfillDias: 15, primeiraRodadaFeita: false, ativadoEm: null,
  horaInicio: 8, horaFim: 20,
  limitePorRodada: 2, limitePorDia: 30, intervaloSegundos: 60,
  filaAlternada: true, intervaloFilaMinutos: 30,
  ultimoTipoFila: null, ultimoEnvioFilaEm: null,
  colunas: [
    { id: "leads", nome: "Leads", ativo: false, fluxoId: "followup-oferta", tempoParadoMinutos: 15 },
    { id: "pendentes", nome: "Pendentes", ativo: false, fluxoId: "recuperacao-pendente", tempoParadoMinutos: 15 },
    { id: "pagos", nome: "Pagos", ativo: false, fluxoId: "compra-boas-vindas", tempoParadoMinutos: null },
    { id: "sorteio", nome: "Sorteio", ativo: false, fluxoId: "sorteio-30", tempoParadoMinutos: null },
  ],
  fluxos: [
    {
      id: "followup-oferta", nome: "Login/cadastro — 15 min e não pagou", ativo: false,
      gatilho: "cadastro", pararAoComprar: true,
      destino: { tipo: "pessoa" }, aprovacao: null,
      blocos: [
        bloco("f1", "espera", "Esperar 15 min após login/cadastro; se pagou, para", "#fde68a", { esperaMinutos: 15 }),
        bloco("f2", "mensagem", "1ª chamada", "#fbcfe8", { texto: "Oi {nome}! Sua oferta do Kit CNH Fora da Caixinha acaba em {tempo}. Garante o seu: {link}" }),
        bloco("f3", "espera", "Esperar até faltar 1h15 para acabar", "#fde68a", { esperaMinutos: 90 }),
        bloco("f4", "condicao", "Parar se já comprou", "#bbf7d0", { condicao: "parar-ao-comprar" }),
        bloco("f5", "mensagem", "Última chamada (faltando 1h15)", "#fbcfe8", { texto: "Oi {nome}! Falta {tempo} para sua oferta acabar. Depois material, pré-teste e grupo são separados: {link}" }),
      ],
    },
    {
      id: "recuperacao-pendente", nome: "Pagamento pendente Pix/cartão — 15 min", ativo: false,
      gatilho: "pagamento", pararAoComprar: true,
      destino: { tipo: "pessoa" }, aprovacao: null,
      blocos: [
        bloco("r-15", "espera", "Esperar 15 min do Pix/cartão pendente; se pagou, para", "#fde68a", { esperaMinutos: 15 }),
        bloco("r0", "mensagem", "15 min — Pix/cartão pendente", "#bfdbfe", { texto: "Oi {nome}! Vi que seu pagamento ficou pendente. Dica rápida que cai na prova: braço para fora, chinelo e dirigir com uma mão só são infração média; celular na mão é gravíssima. No Kit tem macete para nunca confundir. Quer concluir? {link} Não perca tempo, venha estudar de um jeito simples, divertido e fora da caixinha." }),
        bloco("r1", "espera", "Esperar até o dia 1", "#fde68a", { esperaMinutos: 24 * 60 }),
        bloco("r2", "mensagem", "Dia 1 — ainda dá tempo", "#bfdbfe", { texto: "Oi {nome}! Seu acesso ainda não foi liberado porque o Pix não concluiu. Conclui aqui: {link} Não perca tempo, venha estudar de um jeito simples, divertido e fora da caixinha." }),
        bloco("r3", "espera", "Esperar até o dia 3", "#fde68a", { esperaMinutos: 2 * 24 * 60 }),
        bloco("r4", "mensagem", "Dia 3 — alguma dúvida?", "#bfdbfe", { texto: "Oi {nome}! Ficou alguma dúvida sobre o Kit? Me responde aqui que eu te ajudo. Para concluir: {link} Não perca tempo, venha estudar de um jeito simples, divertido e fora da caixinha." }),
        bloco("r5", "espera", "Esperar até o dia 7", "#fde68a", { esperaMinutos: 4 * 24 * 60 }),
        bloco("r6", "mensagem", "Dia 7 — última chamada, depois para", "#bfdbfe", { texto: "Oi {nome}! Última chamada por aqui: seu Pix segue pendente. Se ainda quiser, conclui aqui: {link} Não perca tempo, venha estudar de um jeito simples, divertido e fora da caixinha." }),
        bloco("r7", "condicao", "Parar: comprou, respondeu ou saiu de Pendentes", "#bbf7d0", { condicao: "parar-ao-mover" }),
      ],
    },
    {
      id: "reset-senha", nome: "Reset de senha (a qualquer hora)", ativo: false,
      gatilho: "reset", pararAoComprar: false,
      destino: { tipo: "pessoa" }, aprovacao: null,
      blocos: [
        bloco("reset1", "mensagem", "Código/link de reset — sem janela de horário", "#ddd6fe", { texto: "Oi {nome}! Para trocar sua senha do CNH Fora da Caixinha, usa este link: {link} Se não foi você que pediu, ignora esta mensagem." }),
      ],
    },
    {
      id: "sorteio-30", nome: "Sorteio 30 dias (conversão)", ativo: false,
      gatilho: "sorteio", pararAoComprar: true,
      destino: { tipo: "pessoa" }, aprovacao: null,
      blocos: [
        bloco("s1", "mensagem", "Boas-vindas do sorteio", "#ddd6fe", { texto: "Oi {nome}! Você ganhou o Kit completo por 30 dias 🎉 Aproveita para estudar de verdade. Qualquer dúvida, me chama aqui." }),
        bloco("s2", "espera", "Esperar até faltarem 3 dias para vencer", "#fde68a", { esperaMinutos: 27 * 24 * 60 }),
        bloco("s3", "condicao", "Parar se já comprou o vitalício", "#bbf7d0", { condicao: "parar-ao-comprar" }),
        bloco("s4", "mensagem", "Seu sorteio está acabando", "#ddd6fe", { texto: "Oi {nome}! Seu acesso do sorteio acaba em {tempo}. Para continuar com tudo vitalício, garante o seu: {link}" }),
      ],
    },
    {
      id: "compra-boas-vindas", nome: "Compra — boas-vindas", ativo: false,
      gatilho: "compra", pararAoComprar: false,
      destino: { tipo: "pessoa" }, aprovacao: null,
      blocos: [
        bloco("c1", "mensagem", "Boas-vindas de quem pagou", "#bbf7d0", { texto: "Oi {nome}! Pagamento confirmado, acesso vitalício liberado 🎉 Bora estudar: {link}" }),
        bloco("c2", "destino", "Convite do grupo de estudos", "#fbcfe8", { texto: "Entra no grupo para não estudar sozinha: {link}" }),
      ],
    },
  ],
};

export function digitosNumero(v: string): string { return (v ?? "").replace(/\D/g, ""); }
export function parseRemetentes(raw: unknown): RemetenteWhatsApp[] {
  if (!Array.isArray(raw)) return [];
  const vistos = new Set<string>(); let principalVisto = false;
  const out: RemetenteWhatsApp[] = [];
  for (const item of raw.slice(0, 20)) {
    const r = (item ?? {}) as Partial<RemetenteWhatsApp>;
    const numero = digitosNumero(String(r.numero ?? ""));
    if (numero.length < 10 || vistos.has(numero)) continue;
    vistos.add(numero);
    const principal = r.principal === true && !principalVisto;
    if (principal) principalVisto = true;
    out.push({
      id: String(r.id || `remetente-${numero}`),
      nome: String(r.nome || (principal ? "Principal" : "Número")).slice(0, 60),
      numero, principal,
      ativo: r.ativo === true,
      statusApi: r.statusApi === "conectado" || r.statusApi === "desconectado" ? r.statusApi : "desconhecido",
      consultadoEm: r.consultadoEm ?? null,
      padrao: r.padrao === true || numero.endsWith("47"),
      limitePorDia: Math.min(30, Math.max(1, Number.isFinite(r.limitePorDia) ? Number(r.limitePorDia) : 10)),
    });
  }
  return out;
}

/** Config salva antiga nunca liga nada sozinha: só reaproveita textos. */
export function parseConfigGestao(raw: unknown): ConfigGestao {
  const r = (raw ?? {}) as Partial<ConfigGestao>;
  const cfg: ConfigGestao = {
    disparoGeral: r.disparoGeral === true,
    numeroTeste: String(r.numeroTeste ?? ""),
    backfillDias: Math.min(15, Math.max(1, Number.isFinite(r.backfillDias) ? Number(r.backfillDias) : 15)),
    primeiraRodadaFeita: r.primeiraRodadaFeita === true,
    ativadoEm: r.ativadoEm ?? null,
    // Conversão (Leads/Pendentes): horário fixo editável pela admin,
    // padrão 08h–20h Brasília; inválido volta ao padrão. Compra/reset
    // não usam esta janela (qualquer hora).
    followupRecuperacaoAtivo: r.followupRecuperacaoAtivo === true,
    ...normalizarJanelaFollowup(r.horaInicio, r.horaFim),
    limitePorRodada: Math.min(2, Math.max(1, Number.isFinite(r.limitePorRodada) ? Number(r.limitePorRodada) : 2)),
    limitePorDia: Math.min(30, Math.max(1, Number.isFinite(r.limitePorDia) ? Number(r.limitePorDia) : 30)),
    intervaloSegundos: Math.min(1800, Math.max(60, Number.isFinite(r.intervaloSegundos) ? Number(r.intervaloSegundos) : 60)),
    filaAlternada: r.filaAlternada !== false, // padrão ligado; disparo geral segue nascendo desligado
    intervaloFilaMinutos: Math.min(240, Math.max(30, Number.isFinite(r.intervaloFilaMinutos) ? Number(r.intervaloFilaMinutos) : 30)),
    ultimoTipoFila: r.ultimoTipoFila === "atrasado" || r.ultimoTipoFila === "hoje" ? r.ultimoTipoFila : null,
    ultimoEnvioFilaEm: r.ultimoEnvioFilaEm && !Number.isNaN(Date.parse(r.ultimoEnvioFilaEm)) ? r.ultimoEnvioFilaEm : null,
    remetentes: parseRemetentes(r.remetentes),
    protegerPrincipal: r.protegerPrincipal !== false,
    ultimoRemetenteId: r.ultimoRemetenteId ?? null,
    colunas: CONFIG_PADRAO.colunas.map((c) => {
      const s = (r.colunas ?? []).find((x) => x.id === c.id);
      return s ? { ...c, ativo: s.ativo === true, fluxoId: s.fluxoId ?? c.fluxoId,
        tempoParadoMinutos: s.tempoParadoMinutos === null ? null
          : Number.isFinite(s.tempoParadoMinutos) ? Number(s.tempoParadoMinutos) : c.tempoParadoMinutos } : { ...c };
    }),
    fluxos: (() => {
      const salvos = Array.isArray(r.fluxos) && r.fluxos.length ? r.fluxos : [];
      const ids = new Set(salvos.map((f) => f.id));
      // Fluxo novo (ex.: reset) entra DESLIGADO e sem aprovação em config antiga.
      const faltantes = CONFIG_PADRAO.fluxos.filter((f) => !ids.has(f.id))
        .map((f) => ({ ...structuredClone(f), ativo: false, aprovacao: null }));
      return [...salvos, ...faltantes].map((f) => ({
        ...f, ativo: f.ativo === true, aprovacao: f.aprovacao ?? null,
        blocos: (f.blocos ?? []).map((b) => ({ ...b, delaySegundos: normalizarDelay(b.delaySegundos) })),
      }));
    })(),
  };
  return cfg;
}

// ── Travas de disparo ──────────────────────────────────────────────
export interface Veredito { pode: boolean; motivo: string }
const nao = (motivo: string): Veredito => ({ pode: false, motivo });

export function dentroJanelaEnvio(cfg: ConfigGestao, agora = new Date()): boolean {
  const h = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }).format(agora));
  return h >= cfg.horaInicio && h < cfg.horaFim;
}

const PROMESSAS_PROIBIDAS = [
  "aprovação garantida", "aprovacao garantida", "garanto sua aprovação",
  "passa de primeira garantido", "100% de aprovação", "aprovação certa",
];
export function validarTexto(texto: string): Veredito {
  const t = (texto ?? "").trim();
  if (!t) return nao("Texto vazio.");
  const baixo = t.toLowerCase();
  const achou = PROMESSAS_PROIBIDAS.find((p) => baixo.includes(p));
  if (achou) return nao(`Texto promete aprovação ("${achou}") — proibido. Reescreva sem promessa.`);
  return { pode: true, motivo: "ok" };
}

/** Aprovação inicial dela: quem + texto exato. Mudou o texto, caiu. */
export function aprovacaoValida(fluxo: Fluxo, textoQueVaiEnviar: string): Veredito {
  if (!fluxo.aprovacao) return nao(`Fluxo "${fluxo.nome}" sem aprovação inicial dela (quem + texto). Não dispara.`);
  if (!fluxo.aprovacao.quemAprovado.trim()) return nao("Aprovação sem dizer quem recebe.");
  const aprovados = [fluxo.aprovacao.textoAprovado, ...(fluxo.aprovacao.textosAprovados ?? [])];
  if (!aprovados.some((t) => t.trim() === textoQueVaiEnviar.trim()))
    return nao("Texto mudou depois da aprovação dela. Precisa aprovar de novo.");
  return validarTexto(textoQueVaiEnviar);
}

/**
 * Conversão (cadastrou e não comprou: Leads/Pendentes) só no horário fixo salvo (padrão 08h–20h).
 * Compra/boas-vindas e sorteio liberado por ela vão a qualquer hora,
 * igual reset de senha (que nem passa por aqui).
 */
export function fluxoConversao(fluxo: Fluxo, coluna?: ColunaKanban | null): boolean {
  if (fluxo.gatilho === "compra" || fluxo.gatilho === "sorteio" || fluxo.gatilho === "reset") return false;
  if (coluna) return coluna.id === "leads" || coluna.id === "pendentes";
  return fluxo.gatilho === "cadastro" || fluxo.gatilho === "pagamento" || fluxo.gatilho === "coluna";
}

/**
 * Pode disparar? Geral E fluxo E coluna (quando houver) ligados e
 * aprovação válida. Janela do horário salvo só para conversão.
 * Qualquer interruptor desligado = não dispara.
 */
export function podeDisparar(cfg: ConfigGestao, fluxo: Fluxo, texto: string,
  coluna?: ColunaKanban | null, agora = new Date()): Veredito {
  if (!cfg.disparoGeral) return nao("Interruptor geral DESLIGADO.");
  if (!fluxo.ativo) return nao(`Fluxo "${fluxo.nome}" desligado.`);
  if (coluna && !coluna.ativo) return nao(`Coluna "${coluna.nome}" desligada.`);
  const ap = aprovacaoValida(fluxo, texto);
  if (!ap.pode) return ap;
  if ((fluxo.id === "followup-oferta" || fluxo.id === "recuperacao-pendente") && !cfg.followupRecuperacaoAtivo)
    return nao("Follow-up/recuperação DESLIGADO no botão de emergência (outros disparos seguem).");
  if (fluxoConversao(fluxo, coluna) && !dentroJanelaEnvio(cfg, agora))
    return nao(`Conversão só das ${cfg.horaInicio}h às ${cfg.horaFim}h (Brasília). Compra e reset vão a qualquer hora.`);
  return { pode: true, motivo: "ok" };
}

/** Marco de 15 min: login/cadastro sem pagar e Pix/cartão pendente.
 *  Conversão só no horário salvo; comprou antes, para. Reset não usa marco. */
export function marco15Devido(cfg: ConfigGestao, fluxo: Fluxo, desdeISO: string | null,
  comprou: boolean, coluna?: ColunaKanban | null, agora = new Date()): Veredito {
  if (fluxo.gatilho !== "cadastro" && fluxo.gatilho !== "pagamento")
    return nao("Marco de 15 min só para login/cadastro e pagamento pendente.");
  if (comprou) return nao("Já pagou: para.");
  const desde = desdeISO ? Date.parse(desdeISO) : NaN;
  if (!Number.isFinite(desde)) return nao("Sem data de login/cadastro ou pagamento pendente.");
  if (agora.getTime() - desde < 15 * 60_000) return nao("Ainda não deu 15 min.");
  return podeDisparar(cfg, fluxo, primeiroTexto(fluxo), coluna, agora);
}

// ── Kanban: classificação automática ───────────────────────────────
export interface PessoaKanban {
  id: string; nome: string; telefone: string; email?: string;
  accessReason: string | null; // "pago" | "sorteio" | ...
  expiresAt: string | null;
  createdAt: string;
  pixPendenteDesde: string | null; // Pix gerado e não pago
  comprou: boolean; // compra concluída registrada
  respondeuEm?: string | null; // respondeu no WhatsApp: recuperação para na hora
  colunaManual: ColunaId | null; // movimento manual dela (override)
  entrouNaColunaEm: string | null; // desde quando está na coluna atual
}
export function classificarAutomatico(p: PessoaKanban, agora = new Date()): ColunaId {
  if (p.comprou || p.accessReason === "pago") return "pagos";
  if (p.accessReason === "sorteio" && p.expiresAt && new Date(p.expiresAt) > agora) return "sorteio";
  if (p.pixPendenteDesde) return "pendentes";
  return "leads"; // cadastrou e não comprou (sorteio vencido volta p/ cá)
}
export function colunaAtual(p: PessoaKanban, agora = new Date()): { coluna: ColunaId; automatica: ColunaId; manual: boolean } {
  const automatica = classificarAutomatico(p, agora);
  return p.colunaManual
    ? { coluna: p.colunaManual, automatica, manual: p.colunaManual !== automatica }
    : { coluna: automatica, automatica, manual: false };
}
/** Dias parado em Pendentes (0 se não está pendente). */
export function diasParadoPendente(p: PessoaKanban, agora = new Date()): number {
  if (colunaAtual(p, agora).coluna !== "pendentes" || !p.pixPendenteDesde) return 0;
  return Math.max(0, Math.floor((agora.getTime() - new Date(p.pixPendenteDesde).getTime()) / 86400_000));
}
export function minutosNaColuna(p: PessoaKanban, agora = new Date()): number {
  const desde = p.entrouNaColunaEm ?? (colunaAtual(p, agora).coluna === "pendentes" ? p.pixPendenteDesde : p.createdAt);
  if (!desde) return 0;
  return Math.max(0, Math.floor((agora.getTime() - new Date(desde).getTime()) / 60_000));
}

/**
 * Tempo parado por coluna: caiu em Lead/Pendente e ficou X tempo
 * (configurável na coluna) → primeira mensagem do fluxo da coluna.
 * Respeita geral/coluna/fluxo, janela, aprovação; sem duplicar
 * (jaDisparouChaves); para ao comprar ou ao sair da coluna.
 */
// Dedupe SEMPRE pessoa+fluxo+marco (mesma chave no banco: unique).
export function chaveDisparo(pessoaId: string, fluxoId: string, marco: string): string {
  return `${pessoaId}:${fluxoId}:${marco}`;
}
export function chaveParado(p: PessoaKanban, coluna: ColunaId, fluxoId: string): string {
  return chaveDisparo(p.id, fluxoId, `parado-${coluna}`);
}
/**
 * Backfill: na PRIMEIRA rodada alcança quem cadastrou nos últimos
 * backfillDias (15). Depois, contínuo: só quem entrou na coluna
 * depois da ativação — quem já estava parado antes não recebe de
 * surpresa numa rodada futura.
 */
export function elegivelBackfill(cfg: ConfigGestao, p: PessoaKanban, agora = new Date()): Veredito {
  // Fila alternada: atrasado dentro dos 15 dias continua elegível
  // até sair da fila (a 1ª rodada NÃO fecha o atraso, ele é
  // distribuído 1 a cada 30min intercalado com quem chegou hoje).
  // Fora dos 15 dias, não entra. Quem é de hoje sempre entra.
  if (cfg.filaAlternada) {
    return origemFilaPessoa(cfg, p, agora)
      ? { pode: true, motivo: "ok" }
      : nao(`Fora da fila: entrou há mais de ${cfg.backfillDias} dias.`);
  }
  if (!cfg.primeiraRodadaFeita) {
    const idadeDias = (agora.getTime() - new Date(p.createdAt).getTime()) / 86400_000;
    return idadeDias <= cfg.backfillDias
      ? { pode: true, motivo: "ok" }
      : nao(`Fora do backfill de ${cfg.backfillDias} dias da primeira rodada.`);
  }
  const entrou = p.entrouNaColunaEm ?? p.createdAt;
  if (cfg.ativadoEm && new Date(entrou) < new Date(cfg.ativadoEm))
    return nao("Contínuo: só quem entrou na coluna depois da ativação.");
  return { pode: true, motivo: "ok" };
}
export function disparoParadoDevido(cfg: ConfigGestao, p: PessoaKanban,
  jaDisparouChaves: string[], agora = new Date()): { fluxo: Fluxo; coluna: ColunaKanban; chave: string } | Veredito {
  const { coluna: colId } = colunaAtual(p, agora);
  if (colId !== "leads" && colId !== "pendentes") return nao(`Coluna ${colId} não tem regra de tempo parado.`);
  if (p.comprou || p.accessReason === "pago") return nao("Já comprou: para.");
  const coluna = cfg.colunas.find((c) => c.id === colId);
  if (!coluna || coluna.tempoParadoMinutos === null) return nao("Coluna sem tempo parado configurado.");
  if (minutosNaColuna(p, agora) < coluna.tempoParadoMinutos)
    return nao(`Parado há ${minutosNaColuna(p, agora)}min, regra é ${coluna.tempoParadoMinutos}min.`);
  const fluxo = cfg.fluxos.find((f) => f.id === coluna.fluxoId);
  if (!fluxo) return nao("Coluna sem fluxo ligado.");
  const bf = elegivelBackfill(cfg, p, agora);
  if (!bf.pode) return bf;
  const chave = chaveParado(p, colId, fluxo.id);
  if (jaDisparouChaves.includes(chave)) return nao("Já disparou para esta entrada na coluna (sem duplicar).");
  const texto = primeiroTexto(fluxo);
  const v = podeDisparar(cfg, fluxo, texto, coluna, agora);
  if (!v.pode) return v;
  return { fluxo, coluna, chave };
}
export function primeiroTexto(fluxo: Fluxo): string {
  return fluxo.blocos.find((b) => b.tipo === "mensagem" && b.texto)?.texto ?? "";
}
/** Mover manual: confirmação dela + aciona fluxo da coluna destino
 *  (só vira disparo se todas as travas passarem; senão fica registrado). */
export function planoMovimentoManual(cfg: ConfigGestao, p: PessoaKanban, destino: ColunaId,
  confirmado: boolean, agora = new Date()): Veredito & { fluxo?: Fluxo; coluna?: ColunaKanban } {
  if (!confirmado) return nao("Movimento manual precisa da confirmação dela na tela.");
  const coluna = cfg.colunas.find((c) => c.id === destino);
  if (!coluna) return nao("Coluna destino não existe.");
  const fluxo = cfg.fluxos.find((f) => f.id === coluna.fluxoId);
  if (!fluxo) return { pode: true, motivo: "Move sem fluxo (coluna sem fluxo ligado).", coluna };
  const v = podeDisparar(cfg, fluxo, primeiroTexto(fluxo), coluna, agora);
  return { pode: true, motivo: v.pode ? `Move e aciona "${fluxo.nome}".` : `Move, mas NÃO dispara: ${v.motivo}`, fluxo, coluna };
}

// ── Destino: 1 número diário, no horário ───────────────────────────
export function podeEnviarDiario(destino: DestinoFluxo, ultimoEnvioISO: string | null, agora = new Date()): Veredito {
  if (destino.tipo !== "numero-diario") return { pode: true, motivo: "ok" };
  if (!destino.numeroDiario?.trim()) return nao("Destino diário sem número.");
  const [hh, mm] = (destino.horarioDiario ?? "09:00").split(":").map(Number);
  const partes = new Intl.DateTimeFormat("pt-BR", { hour: "numeric", minute: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }).formatToParts(agora);
  const h = Number(partes.find((x) => x.type === "hour")?.value ?? 0);
  const m = Number(partes.find((x) => x.type === "minute")?.value ?? 0);
  if (h * 60 + m < (hh || 9) * 60 + (mm || 0)) return nao(`Ainda não deu ${destino.horarioDiario ?? "09:00"} (Brasília).`);
  if (ultimoEnvioISO) {
    const dia = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
    if (dia(new Date(ultimoEnvioISO)) === dia(agora)) return nao("Já enviou hoje para este número (1x/dia).");
  }
  return { pode: true, motivo: "ok" };
}

// ── Campanha / funil de venda (sem inventar dado) ──────────────────
export type EventoCampanha = "clique" | "qualificado" | "oferta" | "recebido" | "respondido" | "followup" | "recuperacao" | "sorteio" | "comprado" | "parou";
export interface MetricasCampanha {
  cliques: number; qualificados: number; ofertas: number;
  receberam: number; responderam: number; compraram: number; pararam: number;
  conversao: number | null; // compraram/receberam; null = sem dado
  temDados: boolean;
}
export function metricasCampanha(eventos: { tipo: EventoCampanha }[]): MetricasCampanha {
  const n = (t: EventoCampanha) => eventos.filter((e) => e.tipo === t).length;
  const receberam = n("recebido") + n("followup") + n("recuperacao");
  const compraram = n("comprado");
  return {
    cliques: n("clique"), qualificados: n("qualificado"), ofertas: n("oferta"),
    receberam, responderam: n("respondido"), compraram, pararam: n("parou"),
    conversao: receberam > 0 ? Math.round((compraram / receberam) * 1000) / 10 : null,
    temDados: eventos.length > 0,
  };
}
export function renderTexto(tpl: string, vars: { nome?: string; tempo?: string; link?: string }): string {
  return tpl.replaceAll("{nome}", vars.nome ?? "").replaceAll("{tempo}", vars.tempo ?? "")
    .replaceAll("{link}", vars.link ?? "");
}

// ── Cadência de recuperação de pendente: dia 0, 1, 3, 7 e PARA ────
// Comprou ou respondeu = para imediatamente, em qualquer dia.
// Marco devido = o ÚLTIMO marco já vencido e não enviado (backfill
// de quem já está há 10 dias manda só o dia 7, nunca 0+1+3+7 juntos).
export const CADENCIA_RECUPERACAO = [
  { marco: "dia0", dia: 0 }, { marco: "dia1", dia: 1 },
  { marco: "dia3", dia: 3 }, { marco: "dia7", dia: 7 },
] as const;
export function marcoRecuperacaoDevido(p: PessoaKanban, marcosJaEnviados: string[],
  agora = new Date()): { marco: string; dia: number } | Veredito {
  if (p.comprou || p.accessReason === "pago") return nao("Comprou: recuperação para imediatamente.");
  if (p.respondeuEm) return nao("Respondeu: recuperação para imediatamente (conversa é com ela).");
  if (colunaAtual(p, agora).coluna !== "pendentes") return nao("Saiu de Pendentes: para.");
  const desde = p.pixPendenteDesde ?? p.entrouNaColunaEm;
  if (!desde) return nao("Sem data do Pix pendente.");
  const idadeDias = (agora.getTime() - new Date(desde).getTime()) / 86400_000;
  if (idadeDias < 0) return nao("Pix no futuro.");
  const vencidos = CADENCIA_RECUPERACAO.filter((m) => idadeDias >= m.dia);
  const devido = [...vencidos].reverse().find((m) => !marcosJaEnviados.includes(m.marco));
  if (!devido) return nao(marcosJaEnviados.includes("dia7")
    ? "Cadência encerrada (dia 7 já foi): para." : "Nenhum marco devido agora.");
  // Marco antigo pulado não volta: se um marco maior já foi, para.
  const maiorEnviado = Math.max(-1, ...CADENCIA_RECUPERACAO.filter((m) => marcosJaEnviados.includes(m.marco)).map((m) => m.dia));
  if (devido.dia < maiorEnviado) return nao("Marco anterior ao já enviado: não volta.");
  return { marco: devido.marco, dia: devido.dia };
}

/** Ritmo anti-ban: lote pequeno por rodada + teto diário. Estourou,
 *  espera a próxima rodada/dia — nunca rajada, protege o número. */
export function ritmoAntiBan(cfg: ConfigGestao, enviadosRodada: number, enviadosHoje: number): Veredito {
  if (enviadosHoje >= cfg.limitePorDia)
    return nao(`Teto diário anti-ban atingido (${cfg.limitePorDia}/dia). Continua amanhã.`);
  if (enviadosRodada >= cfg.limitePorRodada)
    return nao(`Lote da rodada cheio (${cfg.limitePorRodada} por rodada). Continua na próxima rodada.`);
  return { pode: true, motivo: "ok" };
}

/**
 * Rodízio anti-ban dos números que mandam:
 * - só remetente ATIVO e com número válido;
 * - principal fica fora quando protegerPrincipal (padrão);
 * - teto por número/dia; escolhe quem menos mandou hoje e,
 *   no empate, o próximo depois do último usado.
 * Sem elegível = fila pausa, ninguém é queimado/removido.
 */
export function escolherRemetente(cfg: ConfigGestao,
  enviadosHojePorRemetente: Record<string, number> = {}): RemetenteWhatsApp | Veredito {
  const elegiveis = cfg.remetentes.filter((r) =>
    r.ativo && r.statusApi !== "desconectado" && digitosNumero(r.numero).length >= 10 &&
    !(cfg.protegerPrincipal && r.principal) &&
    (enviadosHojePorRemetente[r.id] ?? 0) < r.limitePorDia);
  if (!elegiveis.length) {
    const algumAtivo = cfg.remetentes.some((r) => r.ativo && r.statusApi !== "desconectado" && !(cfg.protegerPrincipal && r.principal));
    return nao(algumAtivo
      ? "Todos os números ativos bateram o teto de hoje. Fila espera amanhã."
      : "Nenhum número ativo no rodízio (principal protegido). Ative um número em “Números que mandam”.");
  }
  const ordem = new Map(cfg.remetentes.map((r, i) => [r.id, i]));
  const ultimoIdx = cfg.ultimoRemetenteId ? (ordem.get(cfg.ultimoRemetenteId) ?? -1) : -1;
  return [...elegiveis].sort((a, b) => {
    const ca = enviadosHojePorRemetente[a.id] ?? 0;
    const cb = enviadosHojePorRemetente[b.id] ?? 0;
    if (ca !== cb) return ca - cb;
    const da = ((ordem.get(a.id) ?? 0) - ultimoIdx - 1 + cfg.remetentes.length) % cfg.remetentes.length;
    const db = ((ordem.get(b.id) ?? 0) - ultimoIdx - 1 + cfg.remetentes.length) % cfg.remetentes.length;
    return da - db;
  })[0];
}

// ── Fila alternada: 1 atrasado (15 dias) + 1 do dia, a cada 30min ──
// Pedido dela: limpar o atraso sem deixar quem chegou hoje esfriar.
// Sequência: atrasado → hoje → atrasado → hoje… Um envio por vez,
// janela 08h–20h Brasília (08:00–19:30 = até 24 envios/dia, abaixo
// do teto anti-ban de 30). Se um lado estiver vazio, o outro anda
// (a fila não fica parada esperando) e a alternância continua do
// último CONFIRMADO — pausado/falhou não consome a vez de ninguém.
const diaSP = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);

/** Desde quando a pessoa espera: entrada na coluna, Pix pendente ou cadastro. */
export function referenciaFila(p: PessoaKanban): string {
  return p.entrouNaColunaEm ?? p.pixPendenteDesde ?? p.createdAt;
}
/** "hoje" = referência hoje (Brasília); "atrasado" = antes de hoje e
 *  dentro dos últimos backfillDias (15); null = fora da fila (>15d). */
export function origemFilaPessoa(cfg: ConfigGestao, p: PessoaKanban,
  agora = new Date()): OrigemFila | null {
  const ref = new Date(referenciaFila(p));
  if (Number.isNaN(ref.getTime())) return null;
  if (diaSP(ref) === diaSP(agora)) return "hoje";
  const idadeDias = (agora.getTime() - ref.getTime()) / 86400_000;
  return idadeDias > 0 && idadeDias <= cfg.backfillDias ? "atrasado" : null;
}
/** De quem é a vez: do outro lado do último confirmado.
 *  Sem nenhum confirmado ainda, começa pelo atrasado. */
export function proximaOrigemFila(ultimoTipo: OrigemFila | null): OrigemFila {
  return ultimoTipo === "atrasado" ? "hoje" : "atrasado";
}
export interface CandidatoFila<T> { pessoa: T; origem: OrigemFila; referenciaEm: string }
/** Escolhe 1 candidato: o mais antigo do lado da vez; lado da vez
 *  vazio, pega o mais antigo do outro lado (não trava a fila). */
export function escolherCandidatoFila<T>(candidatos: CandidatoFila<T>[],
  ultimoTipo: OrigemFila | null): CandidatoFila<T> | null {
  if (!candidatos.length) return null;
  const vez = proximaOrigemFila(ultimoTipo);
  const ordenados = [...candidatos].sort((a, b) =>
    a.referenciaEm.localeCompare(b.referenciaEm));
  return ordenados.find((c) => c.origem === vez) ?? ordenados[0];
}
/** Pode enviar agora? Janela 08–20 E pelo menos intervaloFilaMinutos
 *  (30) desde o último envio CONFIRMADO. Fora disso, espera — e o
 *  motivo diz até quando, para aparecer na tela/log. */
export function podeEnviarFilaAgora(cfg: ConfigGestao,
  ultimoEnvioEm: string | null, agora = new Date()): Veredito & { proximoEnvioEm?: string } {
  if (!dentroJanelaEnvio(cfg, agora))
    return nao(`Fora da janela ${cfg.horaInicio}h–${cfg.horaFim}h (Brasília). Fila espera.`);
  if (ultimoEnvioEm) {
    const proximo = new Date(ultimoEnvioEm).getTime() + cfg.intervaloFilaMinutos * 60_000;
    if (agora.getTime() < proximo) {
      const faltam = Math.ceil((proximo - agora.getTime()) / 60_000);
      return { ...nao(`Fila alternada: 1 a cada ${cfg.intervaloFilaMinutos}min. Próximo em ~${faltam}min.`),
        proximoEnvioEm: new Date(proximo).toISOString() };
    }
  }
  return { pode: true, motivo: "ok" };
}

// ── Números de disparo: consulta à API + QR ─────────────────────────
// Final 47 é o padrão conectado (principal protegido). Consultar a
// API nunca liga disparo nem número novo: novo entra DESLIGADO,
// desconectado sai do rodízio até reconectar e ela religar.
export interface SessaoApiWhatsApp { numero: string; status: string; nome?: string }
export function statusSessaoApi(status: string): "conectado" | "desconectado" | "desconhecido" {
  const st = (status ?? "").toLowerCase();
  if (/(disconnected|desconectado|offline|close|closed|logged|qr|pairing|connecting)/.test(st)) return "desconectado";
  if (/(connected|conectado|online|open|ready|authenticated)/.test(st)) return "conectado";
  return "desconhecido";
}
export function mesclarSessoesApi(remetentes: RemetenteWhatsApp[],
  sessoes: SessaoApiWhatsApp[], agoraISO = new Date().toISOString()): RemetenteWhatsApp[] {
  const porNumero = new Map(sessoes.map((x) => [digitosNumero(x.numero), x]));
  const vistos = new Set<string>();
  const out = remetentes.map((r) => {
    const numero = digitosNumero(r.numero); vistos.add(numero);
    const sessao = porNumero.get(numero);
    const padrao = numero.endsWith("47");
    return { ...r, numero, padrao,
      principal: padrao ? true : r.principal,
      statusApi: sessao ? statusSessaoApi(sessao.status) : "desconhecido" as const,
      consultadoEm: agoraISO };
  });
  for (const sessao of sessoes) {
    const numero = digitosNumero(sessao.numero);
    if (numero.length < 10 || vistos.has(numero)) continue;
    const padrao = numero.endsWith("47");
    out.push({ id: `remetente-${numero}`,
      nome: sessao.nome?.trim() || (padrao ? "Principal (final 47)" : "Número da API"),
      numero, principal: padrao, padrao,
      ativo: false, // nasce desligado: ela liga quem manda
      limitePorDia: 10,
      statusApi: statusSessaoApi(sessao.status), consultadoEm: agoraISO });
  }
  // Um principal só: o final 47 manda; sem ele, mantém o que estava.
  if (out.some((r) => r.padrao)) for (const r of out) r.principal = !!r.padrao;
  return out.sort((a, b) => Number(b.padrao ?? false) - Number(a.padrao ?? false));
}
