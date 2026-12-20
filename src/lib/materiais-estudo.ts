/**
 * Organização exata pelos 9 materiais enviados pela dona (2026-12-20).
 *
 * `category` continua existindo porque o sorteio do Geral depende dela
 * (tetos de placas/infrações, eixos, adaptativo). `assunto` é a camada de
 * estudo/navegação: ao criar questão ou postar material teórico, ela escolhe
 * um destes 9 e a contagem daquele material sobe na hora. Questão antiga sem
 * `assunto` é classificada por regra auditável abaixo; sem regra segura,
 * fica `null` (sem classificação) — nunca chute.
 */
export const MATERIAIS_ESTUDO = [
  { id: "sinalizacao-viaria", label: "Sinalização viária", icon: "🚸" },
  { id: "processo-habilitacao", label: "Processo de habilitação", icon: "🪪" },
  { id: "primeiros-socorros", label: "Primeiros socorros", icon: "🚑" },
  { id: "mecanica-basica", label: "Mecânica básica", icon: "🔧" },
  { id: "direcao-defensiva", label: "Direção defensiva", icon: "🛡️" },
  { id: "infracoes-penalidades", label: "Infrações e penalidades", icon: "⚠️" },
  { id: "conceitos-definicoes", label: "Conceitos e definições", icon: "📘" },
  { id: "cidadania-meio-ambiente", label: "Cidadania e meio ambiente", icon: "🌱" },
  { id: "normas-circulacao-conduta", label: "Normas de circulação e conduta", icon: "🔀" },
] as const;

export type MaterialEstudoId = (typeof MATERIAIS_ESTUDO)[number]["id"];

export const MATERIAL_ESTUDO_LABELS: Record<MaterialEstudoId, string> =
  Object.fromEntries(MATERIAIS_ESTUDO.map((m) => [m.id, m.label])) as Record<
    MaterialEstudoId,
    string
  >;

export function isMaterialEstudoId(v: unknown): v is MaterialEstudoId {
  return MATERIAIS_ESTUDO.some((m) => m.id === v);
}

/** Aceita o id ou o nome exato (Feed guarda o nome em `topic`). */
export function materialEstudoDeValor(v: unknown): MaterialEstudoId | null {
  if (isMaterialEstudoId(v)) return v;
  if (typeof v !== "string") return null;
  const alvo = normalizar(v);
  return MATERIAIS_ESTUDO.find((m) => normalizar(m.label) === alvo)?.id ?? null;
}

export interface QuestaoClassificavel {
  id: string;
  category: string;
  statement: string;
  options?: string[];
  legalBase?: string;
  group?: string;
  tags?: string[];
  assunto?: string | null;
}

export interface ClassificacaoMaterial {
  material: MaterialEstudoId | null;
  /** Por que caiu aqui — auditável no relatório/admin. */
  regra: string;
}

function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

const contem = (texto: string, termos: string[]) =>
  termos.some((t) => texto.includes(t));

/** Categoria antiga que já é, ela mesma, um dos 9 materiais. */
const DIRETO: Record<string, MaterialEstudoId> = {
  placas: "sinalizacao-viaria",
  "primeiros-socorros": "primeiros-socorros",
  mecanica: "mecanica-basica",
  "direcao-defensiva": "direcao-defensiva",
  infracoes: "infracoes-penalidades",
  "meio-ambiente": "cidadania-meio-ambiente",
  cidadania: "cidadania-meio-ambiente",
  // Prioridade de passagem é capítulo das normas de circulação e conduta.
  prioridade: "normas-circulacao-conduta",
};

export function classificarMaterialQuestao(
  q: QuestaoClassificavel,
): ClassificacaoMaterial {
  const explicito = materialEstudoDeValor(q.assunto);
  if (explicito) return { material: explicito, regra: "assunto escolhido no admin" };

  const direto = DIRETO[q.category];
  if (direto) return { material: direto, regra: `categoria ${q.category}` };

  // Daqui para baixo é `legislacao` (e custom sem categoria conhecida):
  // o material sai do tema, nunca de chute.
  const texto = normalizar(
    [q.id, q.statement, q.legalBase ?? "", q.group ?? "", ...(q.tags ?? [])].join(" "),
  );
  const comOpcoes = normalizar(`${texto} ${(q.options ?? []).join(" ")}`);

  if (q.id.startsWith("ia_normas_")) {
    return { material: "normas-circulacao-conduta", regra: "lote ia_normas_*" };
  }
  if (
    contem(texto, [
      "anexo ii", "sinaliz", "semaforo", "agente de transito", "sinais sonoros",
      "marcas viarias", "marcas longitudinais", "dispositivo auxiliar", "tacha",
      "prevalencia dos sinais", "braco esquerdo para fora", "gesto do agente",
      "gesto do condutor", "buzina",
    ])
  ) {
    return { material: "sinalizacao-viaria", regra: "sinalização/gesto/buzina" };
  }
  if (
    contem(texto, [
      "assento de elevacao", "cinto", "crianca", "capacete", "luz baixa",
      "luzes de posicao", "pisca-alerta", "farois", "embarque e desembarque",
      "carga e descarga", "imobilizar o veiculo", "bicicleta", "animais",
      "rebanho", "distancia lateral", "distancia de seguimento",
      "faixas da direita", "faixa da esquerda", "faixas da esquerda",
      "converter", "conversao", "mudanca de direcao", "avancar a frente",
      "lado da via", "circular", "condutor deve", "dever de todo condutor",
      "transporte coletivo de escolares", "conducao de escolares",
      "cortinas ou persianas", "peliculas", "passagem de um veiculo de uma faixa",
    ])
  ) {
    return { material: "normas-circulacao-conduta", regra: "conduta na via" };
  }
  if (
    contem(texto, [
      "anexo i", "conceito", "definicao", "classificac", "quanto a tracao",
      "quanto a especie", "quanto a categoria", "caminhonete", "camioneta",
      "caminhao-trator", "utilitario", "veiculo misto", "lotacao",
      "peso bruto", "pbt", "tara", "capacidade maxima de tracao",
      "vias terrestres", "transito em condicoes seguras", "o que e sinistro",
      "normas do ctb", "lei que rege", "regulamentacoes complementam",
      "componentes basicos", "via destinada", "vias rurais sao classificadas",
      "via caracterizada", "denomina-se passagem de nivel",
      "transito e a utilizacao", "conjunto que", "unidade acoplada",
      "plataforma para apoio dos pes", "visao zero", "pnatrans",
      "negligencia do condutor",
    ])
  ) {
    return { material: "conceitos-definicoes", regra: "definição/classificação" };
  }
  if (
    contem(texto, [
      "primeiros socorros", "vitima", "hemorragia", "fratura", "queimadura",
    ])
  ) {
    return { material: "primeiros-socorros", regra: "tema de socorro" };
  }
  if (
    contem(texto, [
      "meio ambiente", "poluic", "poluente", "cidadania", "convivio social",
      "vaga reservada", "credencial",
    ])
  ) {
    return { material: "cidadania-meio-ambiente", regra: "tema cidadania/meio ambiente" };
  }
  if (
    contem(texto, [
      "direcao defensiva", "aquaplanagem", "distancia de seguranca",
      "ponto cego", "derrapagem",
    ])
  ) {
    return { material: "direcao-defensiva", regra: "tema defensivo" };
  }
  if (
    contem(texto, [
      "mecanica", "motor", "embreagem", "cambio", "freio", "pneu", "bateria",
      "alternador", "catalisador", "carter",
    ])
  ) {
    return { material: "mecanica-basica", regra: "tema mecânico" };
  }

  // Faixas de artigos do CTB, na ordem dos capítulos dos materiais.
  const artigo = Number(texto.match(/art(?:igo|s)?\.?\s*(\d{1,3})/)?.[1] ?? NaN);
  if (Number.isFinite(artigo)) {
    if (artigo >= 26 && artigo <= 79) {
      return { material: "normas-circulacao-conduta", regra: `CTB art. ${artigo} (circulação/conduta)` };
    }
    if (artigo >= 80 && artigo <= 95) {
      return { material: "sinalizacao-viaria", regra: `CTB art. ${artigo} (sinalização)` };
    }
    if (artigo >= 96 && artigo <= 119) {
      return { material: "conceitos-definicoes", regra: `CTB art. ${artigo} (veículos/definições)` };
    }
    if (artigo >= 120 && artigo <= 160) {
      return { material: "processo-habilitacao", regra: `CTB art. ${artigo} (registro/habilitação)` };
    }
    if (artigo >= 161 && artigo <= 312) {
      return { material: "infracoes-penalidades", regra: `CTB art. ${artigo} (infrações/penalidades)` };
    }
  }

  if (
    contem(texto, [
      "habilitac", "cnh", "ppd", "permissao para dirigir", "categoria a",
      "categoria b", "categoria c", "categoria d", "categoria e",
      "exame de aptidao", "avaliacao psicologica", "curso teorico",
      "curso pratico", "renovacao", "licenciamento", "registro do veiculo",
      "crlv", "crv", "certificado de registro", "documento de porte",
      "detran", "renach", "renavam", "renaest", "ladv", "autoescola",
      "centro de formacao", "instrutor", "examinador", "toxicologico",
      "atividade remunerada", "novo proprietario", "identificacao do veiculo",
      "caracteres gravados", "chassi ou monobloco", "habilitar-se",
      "sistema nacional de transito", "snt", "contran", "senatran",
      "cetran", "jari", "competencia de transito",
      "policia militar podera exercer a fiscalizacao", "orgao executivo",
      "orgao normativo",
    ])
  ) {
    return { material: "processo-habilitacao", regra: "processo/documentos/SNT" };
  }
  if (
    contem(comOpcoes, [
      "infracao", "penalidade", "multa", "pontos", "suspensao do direito",
      "cassacao", "remocao do veiculo", "retencao do veiculo",
      "crime de transito", "advertencia por escrito", "curso de reciclagem",
    ])
  ) {
    return { material: "infracoes-penalidades", regra: "tema infração/penalidade" };
  }
  if (
    contem(comOpcoes, [
      "circulac", "conduta", "preferencia", "prioridade", "ultrapassagem",
      "retorno", "estacionamento", "parada", "velocidade", "faixa de rolamento",
      "acostamento", "calcada", "pedestre", "ciclista", "cruzamento",
      "intersecao", "rotatoria", "sentido de circulacao", "mao de direcao",
      "transposicao", "mudanca de faixa", "rodovias federais",
      "permitido a todo condutor",
    ])
  ) {
    return { material: "normas-circulacao-conduta", regra: "tema circulação/conduta" };
  }
  if (contem(comOpcoes, ["licenciamento", "proprietario deve efetuar"])) {
    return { material: "processo-habilitacao", regra: "licenciamento nas alternativas" };
  }

  return { material: null, regra: "sem regra segura — revisar no admin" };
}

export function materialDaQuestao(q: QuestaoClassificavel): MaterialEstudoId | null {
  return classificarMaterialQuestao(q).material;
}

export interface ContagemMateriais {
  total: number;
  porMaterial: Record<MaterialEstudoId, number>;
  semClassificacao: QuestaoClassificavel[];
}

export function contarMateriais(questoes: QuestaoClassificavel[]): ContagemMateriais {
  const porMaterial = Object.fromEntries(
    MATERIAIS_ESTUDO.map((m) => [m.id, 0]),
  ) as Record<MaterialEstudoId, number>;
  const semClassificacao: QuestaoClassificavel[] = [];
  for (const q of questoes) {
    const material = materialDaQuestao(q);
    if (material) porMaterial[material] += 1;
    else semClassificacao.push(q);
  }
  return { total: questoes.length, porMaterial, semClassificacao };
}
