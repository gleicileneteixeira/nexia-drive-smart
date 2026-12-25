/* REGRA PERMANENTE — PORTÃO DE PERGUNTAS NOVAS (Gleice, 2026-12-24)
 * Vale para toda pergunta que entrar no banco, de qualquer fonte:
 * criada pela IA, enviada pela Gleice, prova real ou outra.
 * - Etiquetar NA ENTRADA, antes de ativar: categoria + subtema + variante
 *   + tema transversal (quando houver relação natural).
 * - Gabarito conferido, 4 alternativas, explicação simples e imagem real
 *   quando for placa/gesto (gesto descrito no enunciado, como na prova,
 *   dispensa imagem; placa de identificação exige placa/imagem real).
 * - Duplicata não entra: mesmo id, mesmo enunciado ou mesmo fato (group).
 * - SEM ETIQUETA EXPLÍCITA = QUARENTENA: fora do simulado e do sorteio
 *   garantido (cotas/mínimos/tema-âncora) até etiquetar e conferir.
 *   O classificador sugere a etiqueta; quem confirma é a Gleice — se ela
 *   corrigir, a correção dela vale para as próximas parecidas.
 * - Ao cadastrar, mostrar `resumoEtiqueta` para ela conferir em segundos.
 * - REAUDITORIA a cada lote novo (e pelo menos 1x/mês): `reauditarBanco`
 *   devolve contagens + verde/amarelo/vermelho + lista de faltas. */
import { classificarEtiquetas, type TemaAncora } from "./etiquetas";

export interface PerguntaNova {
  id: string; category: string; statement: string; options: string[];
  correctIndex: number; explanation?: string; detailedExplanation?: string;
  legalBase?: string; group?: string; placa?: string; image_url?: string;
  option_images?: (string | null)[]; placa_tipo?: string;
  subtema?: string; variante?: string; temas?: TemaAncora[];
  casca?: { tipo: string; par: "certa" | "casca" };
}

export interface ResultadoPortao {
  aprovada: boolean;
  quarentena: boolean;
  motivos: string[];
  avisos: string[];
  etiqueta: { categoria: string; subtema: string; variante?: string; temas: TemaAncora[] };
  resumoEtiqueta: string; // mostrar à Gleice ao cadastrar
}

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

export function validarPerguntaNova(q: PerguntaNova, banco: PerguntaNova[]): ResultadoPortao {
  const motivos: string[] = [];
  const avisos: string[] = [];
  const sugerida = classificarEtiquetas(q as never);
  const etiqueta = {
    categoria: q.category,
    subtema: q.subtema ?? sugerida.subtema,
    variante: q.variante ?? sugerida.variante,
    temas: q.temas ?? sugerida.temas,
  };

  // Etiqueta explícita na entrada — sem ela, quarentena (sugestão anexada)
  if (!q.category) motivos.push("sem categoria");
  if (!q.subtema || !q.variante || q.temas === undefined)
    motivos.push(`sem etiqueta explícita completa (sugerida: ${etiqueta.subtema}/${etiqueta.variante ?? "-"}; temas: ${etiqueta.temas.join(", ") || "nenhum natural"}) — quarentena até etiquetar e a Gleice conferir`);

  // Completa e conferida
  if (!q.statement?.trim()) motivos.push("sem enunciado");
  if (!Array.isArray(q.options) || q.options.length !== 4 || q.options.some((o) => !o?.trim()))
    motivos.push("precisa de exatamente 4 alternativas preenchidas");
  if (new Set((q.options ?? []).map(norm)).size !== (q.options ?? []).length)
    motivos.push("alternativas repetidas");
  if (!(q.correctIndex >= 0 && q.correctIndex <= 3)) motivos.push("gabarito (correctIndex) fora de 0–3");
  if (!q.explanation?.trim()) motivos.push("sem explicação simples");
  if (!q.legalBase?.trim()) avisos.push("sem base legal registrada — conferir gabarito contra a regra vigente antes de ativar");

  // Imagem real quando placa de identificação; gesto descrito dispensa
  const temImagem = Boolean(q.placa || q.image_url || q.option_images?.some(Boolean));
  if (etiqueta.subtema === "placa-com-imagem" && !temImagem)
    motivos.push("placa de identificação sem placa/imagem real — quarentena (não recriar placa)");
  if ((etiqueta.subtema === "gesto-agente" || etiqueta.subtema === "gesto-motorista") && !temImagem)
    avisos.push("gesto sem imagem: só vale se o enunciado descreve o gesto, como na prova");

  // Duplicata: id, enunciado ou mesmo fato (group) já no banco
  if (banco.some((b) => b.id === q.id)) motivos.push(`id duplicado: ${q.id}`);
  const enun = norm(q.statement ?? "");
  const dupEnun = banco.find((b) => norm(b.statement) === enun);
  if (dupEnun) motivos.push(`enunciado duplicado de ${dupEnun.id}`);
  // Mesmo fato (group): barrado, EXCETO par casca de banana complementar
  // (versão certa + versão casca do mesmo fato, nunca juntas no simulado).
  const mesmoGroup = q.group ? banco.filter((b) => b.group === q.group) : [];
  const parCascaOk = Boolean(q.casca) && mesmoGroup.length === 1 &&
    Boolean(mesmoGroup[0].casca) && mesmoGroup[0].casca!.par !== q.casca!.par &&
    mesmoGroup[0].casca!.tipo === q.casca!.tipo;
  if (mesmoGroup.length && !parCascaOk)
    motivos.push(`mesmo fato (group "${q.group}") já existe no banco — não entra como nova (só par certa/casca complementar)`);
  if (q.casca && (!q.group || !["incorreta","exceto","apenas-somente","sempre-nunca","numero","hierarquia"].includes(q.casca.tipo)))
    motivos.push("casca sem group do par ou tipo inválido — quarentena");

  const quarentena = motivos.length > 0;
  return {
    aprovada: !quarentena,
    quarentena,
    motivos,
    avisos,
    etiqueta,
    resumoEtiqueta: `${etiqueta.categoria} · ${etiqueta.subtema}/${etiqueta.variante ?? "-"} · temas: ${etiqueta.temas.join(", ") || "nenhum"}${q.casca ? ` · casca: ${q.casca.tipo}/${q.casca.par} · group: ${q.group}` : ""}`,
  };
}

/** Separa um lote novo em aprovadas x quarentena, conferindo duplicata
 *  também dentro do próprio lote. Nada em quarentena entra no simulado. */
export function aplicarPortaoLote(lote: PerguntaNova[], banco: PerguntaNova[]) {
  const aprovadas: PerguntaNova[] = [];
  const quarentena: { pergunta: PerguntaNova; resultado: ResultadoPortao }[] = [];
  const base = [...banco];
  for (const q of lote) {
    const r = validarPerguntaNova(q, base);
    if (r.aprovada) { aprovadas.push(q); base.push(q); }
    else quarentena.push({ pergunta: q, resultado: r });
  }
  return { aprovadas, quarentena };
}

/* Reauditoria periódica: contagens por categoria/subtema/variante/tema,
 * semáforo contra mínimo/recomendado (10 simulados sem repetir) e faltas. */
const MINIMOS: Record<string, [number, number]> = {
  // subtema: [mínimo, recomendado]
  "silvo-apito": [9, 15], "gesto-agente": [10, 15], "gesto-motorista": [10, 15],
  "orgaos-snt": [12, 18], "conversao": [10, 20], "preferencia": [10, 15],
  "placa-turismo": [5, 10], "placa-com-imagem": [10, 20], "placa-sem-imagem": [10, 20],
  "semaforo-marcas": [10, 20], "normas-conduta": [20, 30], "normas-circulacao": [40, 60],
};

export function reauditarBanco(banco: PerguntaNova[]) {
  const etiquetadas = banco.map((q) => ({ q, e: classificarEtiquetas(q as never) }));
  const contar = (fn: (x: (typeof etiquetadas)[number]) => string | string[]) => {
    const m: Record<string, number> = {};
    for (const x of etiquetadas) for (const k of [fn(x)].flat()) m[k] = (m[k] ?? 0) + 1;
    return m;
  };
  const porCategoria = contar((x) => x.q.category);
  const porSubtema = contar((x) => x.e.subtema);
  const porVariante = contar((x) => `${x.e.subtema}/${x.e.variante ?? "-"}`);
  const porTema = contar((x) => x.e.temas);
  const semEtiquetaExplicita = banco.filter((q) => !q.subtema || !q.variante || q.temas === undefined).length;
  const semaforo = Object.entries(MINIMOS).map(([subtema, [min, rec]]) => {
    const n = porSubtema[subtema] ?? 0;
    return {
      subtema, n, minimo: min, recomendado: rec,
      classe: n >= rec ? "VERDE" : n >= min ? "AMARELO" : "VERMELHO",
      faltamParaMinimo: Math.max(0, min - n),
      faltamParaRecomendado: Math.max(0, rec - n),
    } as const;
  });
  return {
    total: banco.length,
    semEtiquetaExplicita, // legado etiquetado pelo classificador; novas sem etiqueta = quarentena
    porCategoria, porSubtema, porVariante, porTema, semaforo,
    faltas: semaforo.filter((s) => s.classe !== "VERDE"),
  };
}
