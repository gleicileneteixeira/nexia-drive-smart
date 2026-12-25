/* Etiquetas do Texto 3 (2026-12-24): subtema + variante + tema transversal.
 * Classificador auditável e determinístico: questão com etiqueta explícita
 * (subtema/variante/temas gravados) mantém a dela; as demais recebem pela
 * regra abaixo, na ordem — específico primeiro, categoria por último.
 * Sem isso, garantia de subtema/tema (Textos 4/5/6) não pode ser ativada. */

export type TemaAncora =
  | "iluminacao" | "chuva-pista-molhada" | "velocidade" | "alcool"
  | "pedestre-ciclista" | "estacionar-parar" | "ultrapassagem"
  | "pneus-freios" | "cinto-celular" | "preferencia-cruzamento";

export interface Etiquetas { subtema: string; variante?: string; temas: TemaAncora[] }

interface BaseEtiquetavel {
  category: string; statement: string; options: string[]; correctIndex: number;
  placa_tipo?: string; placa?: string; image_url?: string;
  option_images?: (string | null)[];
  subtema?: string; variante?: string; temas?: TemaAncora[];
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const tem = (t: string, ...ps: (string | RegExp)[]) =>
  ps.some((p) => (typeof p === "string" ? t.includes(p) : p.test(t)));

const TEMAS: [TemaAncora, (string | RegExp)[]][] = [
  ["iluminacao", ["farol", "iluminacao", "luz baixa", "luz alta", "lanterna", "facho"]],
  ["chuva-pista-molhada", ["chuva", "pista molhada", "aquaplanagem", "hidroplanagem", "neblina", "cerracao"]],
  ["velocidade", ["velocidade", "km/h", "excesso de velocidade"]],
  ["alcool", ["alcool", "embriaguez", "embriagado", "bafometro", "etilometro", "bebida alcoolica", "lei seca"]],
  ["pedestre-ciclista", ["pedestre", "ciclista", "bicicleta", "faixa de pedestres"]],
  ["estacionar-parar", ["estacionar", "estacionamento", "parada do veiculo", "parar o veiculo"]],
  ["ultrapassagem", ["ultrapassagem", "ultrapassar"]],
  ["pneus-freios", ["pneu", "freio", "frenagem", "pastilha"]],
  ["cinto-celular", ["cinto de seguranca", "celular", "telefone movel"]],
  ["preferencia-cruzamento", ["preferencia", "cruzamento", "interseccao", "prioridade de passagem"]],
];

const ORGAOS: [string, string[]][] = [
  ["legislativo", ["poder legislativo", "congresso nacional", "legislativo federal", "camara dos deputados", "senado federal"]],
  ["contran", ["contran", "conselho nacional de transito"]],
  ["senatran", ["senatran", "denatran", "secretaria nacional de transito"]],
  ["cetran", ["cetran", "conselho estadual de transito"]],
  ["jari", ["jari", "junta administrativa de recursos"]],
  ["detran", ["detran", "departamento estadual de transito"]],
];

export function classificarEtiquetas(q: BaseEtiquetavel): Etiquetas {
  const enun = norm(q.statement);
  const correta = norm(q.options[q.correctIndex] ?? "");
  const tudo = `${enun} ${correta}`;
  const temas = TEMAS.filter(([, ps]) => tem(tudo, ...ps)).map(([t]) => t);
  const fim = (subtema: string, variante?: string): Etiquetas => ({
    subtema: q.subtema ?? subtema,
    variante: q.variante ?? variante,
    temas: q.temas ?? temas,
  });

  // Família gestual/sonora primeiro (mínimos garantidos do Texto 5)
  if (tem(enun, "silvo", "apito")) {
    const v = tem(enun, "dois silvos breves", "2 silvos breves", "dois breves") ? "dois-breves"
      : tem(enun, "silvo longo", "um longo") ? "um-longo"
      : tem(enun, "silvo breve", "um breve") ? "um-breve" : "geral";
    return fim("silvo-apito", v);
  }
  if (tem(enun, "agente") && tem(enun, "gesto", "braco", "bracos", "palma da mao", "luz vermelha", "sinal do agente", "ordem do agente", "ordens do agente")) {
    const v = tem(enun, "hierarquia", "prevalece", "vale mais", "ordem de prevalencia") ? "hierarquia"
      : tem(enun, "luz vermelha") ? "luz-vermelha"
      : tem(enun, "palma da mao para baixo", "movimentos verticais", "diminuir", "diminuicao") ? "diminuir"
      : tem(enun, "seguir", "antebraco") ? "seguir"
      : tem(enun, "levantado verticalmente", "braco levantado") ? "parada-todos"
      : "parada";
    return fim("gesto-agente", v);
  }
  if (tem(enun, "gesto") && tem(enun, "condutor", "motorista", "motoqueiro", "motociclista", "ciclista")) {
    const v = tem(enun, "motoqueiro", "motociclista") ? "motoqueiro"
      : tem(enun, "esquerda") ? "esquerda"
      : tem(enun, "direita") ? "direita"
      : tem(enun, "diminuir", "parar") ? "diminuir-parar" : "geral";
    return fim("gesto-motorista", v);
  }
  // Órgãos do SNT (enunciado ou alternativa correta nomeia o órgão)
  const orgao = ORGAOS.find(([, ps]) => tem(tudo, ...ps));
  if (orgao && tem(tudo, "orgao", "sistema nacional de transito", "snt", "competencia", "compete", "recurso", "julgamento", "norma", "resolucao", "legislar", "lei de transito", "codigo de transito", "habilitacao", "registro", "fiscalizacao", "multa")) {
    return fim("orgaos-snt", orgao[0]);
  }
  // Conversão e preferência dentro de normas de circulação
  if (tem(enun, "conversao", "converter", "dobrar a esquerda", "dobrar a direita", "virar a esquerda", "virar a direita", "retorno")) {
    const esq = tem(enun, "esquerda"), dir = tem(enun, "direita");
    return fim("conversao", esq && dir ? "esquerda-e-direita" : esq ? "esquerda" : dir ? "direita" : "geral");
  }
  if (tem(enun, "preferencia", "prioridade de passagem", "quem passa primeiro", "direito de passagem")) {
    return fim("preferencia", "geral");
  }
  // Placas: turismo / semáforo-marcas / com imagem / sem imagem
  if (q.category === "placas") {
    if (q.placa_tipo === "turistica" || tem(enun, "turismo", "atrativo turistico", "placa marrom")) return fim("placa-turismo", "turistica");
    if (q.placa_tipo === "horizontal" || tem(enun, "semaforo", "marca no chao", "marcas viarias", "sinalizacao horizontal", "faixa continua", "faixa seccionada")) return fim("semaforo-marcas", q.placa_tipo ?? "horizontal");
    const comImagem = Boolean(q.placa || q.image_url || q.option_images?.some(Boolean));
    return fim(comImagem ? "placa-com-imagem" : "placa-sem-imagem", q.placa_tipo ?? "sem-tipo");
  }
  // Normas de conduta separadas do restante de legislação/infrações
  if ((q.category === "legislacao" || q.category === "infracoes") &&
      tem(tudo, "cinto de seguranca", "celular", "alcool", "capacete", "documento de porte", "porte obrigatorio", "conduta", "comportamento do condutor", "uso do telefone")) {
    return fim("normas-conduta", "geral");
  }
  if (q.category === "legislacao" || q.category === "prioridade") return fim("normas-circulacao", "geral");
  return fim(`${q.category}-geral`, "geral");
}
