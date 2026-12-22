import jsPDF from "jspdf";
import { CATEGORY_LABELS, chaveSorteio, shuffleOptions, type Question } from "@/data/questions";

/**
 * Prova escrita em PDF (pedido dela em 2026-12-22): botão "Imprimir
 * prova" ao lado do pré-teste, por enquanto SÓ super admin, para ela
 * fazer vídeo com a prova impressa na mão.
 *
 * Gerador reutilizável de propósito: hoje só o pré-teste chama; se ela
 * aprovar o "talvez" do simulado geral, é só chamar as mesmas funções
 * com outro pool/título — sem duplicar desenho nem sorteio.
 *
 * Usa o jsPDF que o projeto já tem (exportUtils.ts do cronograma);
 * nenhuma dependência nova. Desenha texto vetorial (não foto da tela),
 * para imprimir e filmar com letra nítida.
 *
 * Imagem: entra a image_url / option_images da questão, que é o que a
 * aluna vê antes de responder. NUNCA entra imagem_revisao_url: ela é
 * só da revisão e entregaria a resposta (formato/cor da placa).
 */

const ROSA = { r: 219, g: 39, b: 119 }; // rosa forte da identidade
const ROSA_CLARO = { r: 252, g: 231, b: 243 };
const ROXO = { r: 88, g: 28, b: 66 };
const CINZA = { r: 90, g: 70, b: 85 };
const LETRAS = ["A", "B", "C", "D"] as const;

export type ProvaPdfFormato = "a4" | "vertical-video";

export interface ProvaPdfOpcoes {
  /** Questões já sorteadas (alternativas já embaralhadas). */
  questoes: Question[];
  /** Título grande do cabeçalho, ex.: "Pré-teste — prova escrita". */
  titulo: string;
  subtitulo?: string;
  /** Data mostrada no cabeçalho; padrão: hoje (horário de Brasília). */
  data?: Date;
  /**
   * "a4" = prova escrita para imprimir (várias questões por página).
   * "vertical-video" = 1 questão por página 9:16, para filmar/live:
   * título grande, enunciado no topo, imagem/placa grande no meio e
   * alternativas A–D em faixas espaçadas. Organização inspirada nos
   * modelos que ela mandou, sem copiar marca/layout de terceiros.
   */
  formato?: ProvaPdfFormato;
}

export interface ProvaPdfResultado {
  blob: Blob;
  paginas: number;
  /** Imagens que não baixaram (rede/CORS): a prova sai sem elas, mas avisando. */
  imagensFalharam: number;
}

/**
 * Sorteia `total` questões do pool sem repetir id, fato (group) nem
 * conteúdo (chaveSorteio), e embaralha as alternativas de cada uma
 * com o shuffleOptions do banco (gabarito recalculado pelo id da
 * alternativa, imagem da alternativa anda junto).
 * Reutilizável: pré-teste hoje, simulado geral se ela aprovar depois.
 */
export function sortearQuestoesProva(pool: Question[], total: number): Question[] {
  const embaralhado = [...pool];
  for (let i = embaralhado.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [embaralhado[i], embaralhado[j]] = [embaralhado[j], embaralhado[i]];
  }
  const picked: Question[] = [];
  const ids = new Set<string>();
  const grupos = new Set<string>();
  const chaves = new Set<string>();
  const sobra: Question[] = [];
  for (const q of embaralhado) {
    if (picked.length >= total) break;
    if (!q || ids.has(q.id) || q.options.length < 4) continue;
    const chave = chaveSorteio(q);
    if ((q.group && grupos.has(q.group)) || chaves.has(chave)) {
      sobra.push(q);
      continue;
    }
    ids.add(q.id);
    if (q.group) grupos.add(q.group);
    chaves.add(chave);
    picked.push(q);
  }
  // Pool apertado: completa com o que sobrou, ainda sem repetir id.
  for (const q of sobra) {
    if (picked.length >= total) break;
    if (ids.has(q.id)) continue;
    ids.add(q.id);
    picked.push(q);
  }
  if (picked.length < total) {
    throw new Error(
      `Só consegui sortear ${picked.length} de ${total} questões do banco. Tente de novo; se continuar, me avise.`,
    );
  }
  return picked.map(shuffleOptions);
}

async function baixarImagem(url: string): Promise<{ dataUrl: string; formato: string } | null> {
  try {
    const resp = await fetch(url, { mode: "cors" });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    if (!blob.type.startsWith("image/")) return null;
    // Cena em SVG (ex.: /cenas/conversao-esquerda.svg): jsPDF não
    // embute SVG, então desenha num canvas e vira PNG antes.
    if (blob.type.includes("svg") || url.toLowerCase().endsWith(".svg")) {
      const objUrl = URL.createObjectURL(blob);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("svg não carregou"));
          el.src = objUrl;
        });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(600, img.naturalWidth || 600);
        canvas.height = Math.max(
          300,
          Math.round((canvas.width * (img.naturalHeight || 400)) / (img.naturalWidth || 600)),
        );
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return { dataUrl: canvas.toDataURL("image/png"), formato: "PNG" };
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    const formato = blob.type.includes("png")
      ? "PNG"
      : blob.type.includes("webp")
        ? "WEBP"
        : "JPEG";
    return { dataUrl, formato };
  } catch {
    return null;
  }
}

function marcaDagua(pdf: jsPDF, largura: number, altura: number) {
  pdf.saveGraphicsState();
  try {
    const gs = (pdf as unknown as { GState?: new (o: { opacity: number }) => unknown }).GState;
    if (gs) {
      (pdf as unknown as { setGState: (g: unknown) => void }).setGState(new gs({ opacity: 0.07 }));
    }
  } catch {
    /* sem transparência, a cor clarinha já resolve */
  }
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(34);
  pdf.setTextColor(ROSA.r, ROSA.g, ROSA.b);
  for (let y = 60; y < altura; y += 85) {
    pdf.text("CNH FORA DA CAIXINHA", largura / 2, y, { align: "center", angle: 28 });
  }
  pdf.setFontSize(15);
  pdf.text("@gleicy.cnh", largura / 2, altura / 2 + 42, { align: "center", angle: 28 });
  pdf.restoreGraphicsState();
}

function cabecalho(pdf: jsPDF, largura: number, titulo: string, subtitulo: string, dataFmt: string, total: number) {
  // Faixa rosa da identidade, com o nome da marca bem grande (vídeo!).
  pdf.setFillColor(ROSA.r, ROSA.g, ROSA.b);
  pdf.rect(0, 0, largura, 30, "F");
  pdf.setFillColor(ROXO.r, ROXO.g, ROXO.b);
  pdf.rect(0, 30, largura, 1.6, "F");
  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(19);
  pdf.text("CNH Fora da Caixinha", 15, 13);
  pdf.setFontSize(10.5);
  pdf.setFont("helvetica", "normal");
  pdf.text("Primeira habilitação sem reteste · @gleicy.cnh", 15, 20);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(13);
  pdf.text(titulo, largura - 15, 13, { align: "right" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10.5);
  pdf.text(`${total} questões · ${dataFmt}`, largura - 15, 20, { align: "right" });
  if (subtitulo) {
    pdf.setTextColor(CINZA.r, CINZA.g, CINZA.b);
    pdf.setFontSize(10);
    pdf.text(subtitulo, 15, 38);
  }
}

function rodape(pdf: jsPDF, largura: number, altura: number, pagina: number, totalPaginas: number) {
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  pdf.setTextColor(CINZA.r, CINZA.g, CINZA.b);
  pdf.text("CNH Fora da Caixinha · @gleicy.cnh", 15, altura - 9);
  pdf.text(`Página ${pagina} de ${totalPaginas}`, largura - 15, altura - 9, { align: "right" });
}


type ImagemBaixada = { dataUrl: string; formato: string };

/**
 * Formato vertical para vídeo (9:16), 1 questão por página + gabarito
 * separado no fim. Organização adaptada dos modelos que ela enviou
 * (título grande, enunciado curto no topo, imagem/placa grande no
 * meio, A–D em faixas bem espaçadas com letra destacada, marca/@ nas
 * laterais e rodapé), com identidade própria rosa CNH Fora da
 * Caixinha — sem copiar marca nem layout de terceiros e sem
 * destacar a resposta certa.
 */
function gerarProvaVerticalVideo(
  questoes: Question[],
  titulo: string,
  dataFmt: string,
  imagens: Map<string, ImagemBaixada>,
): jsPDF {
  const L = 108; // mm, proporção 9:16
  const A = 192;
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: [L, A] });
  const margem = 11;
  const util = L - margem * 2;
  const tituloCurto = titulo.split("—")[0].trim().toUpperCase() || "PRÉ-TESTE";

  const laterais = () => {
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8);
    pdf.setTextColor(ROSA.r, ROSA.g, ROSA.b);
    pdf.text("@gleicy.cnh", 5.5, A / 2, { align: "center", angle: 90 });
    pdf.text("CNH FORA DA CAIXINHA", L - 5.5, A / 2, { align: "center", angle: -90 });
  };

  const rodapeVertical = (pagina: number, total: number) => {
    pdf.setFillColor(ROSA.r, ROSA.g, ROSA.b);
    pdf.rect(0, A - 15, L, 15, "F");
    pdf.setTextColor(255, 255, 255);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(10.5);
    pdf.text("Primeira habilitação sem reteste", L / 2, A - 9, { align: "center" });
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.text(`@gleicy.cnh · questão ${pagina} de ${total}`, L / 2, A - 4.5, { align: "center" });
  };

  const fundo = () => {
    pdf.setFillColor(255, 241, 247);
    pdf.rect(0, 0, L, A, "F");
    marcaDagua(pdf, L, A);
    laterais();
  };

  questoes.forEach((q, idx) => {
    if (idx > 0) pdf.addPage([L, A], "portrait");
    fundo();

    // Topo igual à tela vertical do nosso simulado.
    pdf.setFillColor(ROSA.r, ROSA.g, ROSA.b);
    pdf.rect(0, 0, L, 15, "F");
    pdf.setFillColor(ROXO.r, ROXO.g, ROXO.b);
    pdf.rect(0, 15, (L * (idx + 1)) / questoes.length, 1.4, "F");
    pdf.setTextColor(255, 255, 255);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(10.5);
    pdf.text("Kit CNH Fora da Caixinha", 4, 9.8);
    const rotuloQuestao = `QUESTÃO ${idx + 1} DE ${questoes.length}`;
    pdf.setFontSize(9.5);
    const larguraPill = pdf.getTextWidth(rotuloQuestao) + 8;
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(L - larguraPill - 3, 3.2, larguraPill, 8.6, 4.3, 4.3, "F");
    pdf.setTextColor(ROSA.r, ROSA.g, ROSA.b);
    pdf.text(rotuloQuestao, L - larguraPill / 2 - 3, 9.2, { align: "center" });

    // Categoria em pílula.
    const categoria = CATEGORY_LABELS[q.category] ?? q.category;
    pdf.setFontSize(10);
    const larguraCategoria = pdf.getTextWidth(categoria) + 10;
    pdf.setFillColor(ROSA_CLARO.r, ROSA_CLARO.g, ROSA_CLARO.b);
    pdf.roundedRect(7, 20, larguraCategoria, 8.5, 4.25, 4.25, "F");
    pdf.setTextColor(ROXO.r, ROXO.g, ROXO.b);
    pdf.text(categoria, 12, 25.8);

    // REGRA DELA: espaço do cartão FIXO. Não cresce para baixo nem
    // para a direita; borda direita fixa. Se precisar de largura,
    // cresce só para a ESQUERDA (borda esquerda avança). Questão ou
    // alternativas grandes ajustam fonte/espaçamento em degraus e a
    // imagem, na esquerda, encolhe antes da letra. Nunca corta A-D.
    const direita = L - 7; // borda direita fixa
    const topoCartao = 31.5;
    const baseCartao = A - 19; // altura fixa, nunca cresce p/ baixo
    const imgQuestao = q.image_url ? imagens.get(q.image_url) : undefined;
    const optImgs = (q.option_images ?? []).slice(0, 4);
    const temOptImgs = optImgs.some(Boolean);
    const temImagem = !!imgQuestao || temOptImgs;

    // Degraus de ajuste: 1) imagem esquerda encolhe; 2) cartão
    // avança para a esquerda; 3) fonte desce até o mínimo legível.
    const largurasImagem = temImagem ? [34, 30, 26, 22] : [0];
    const bordasEsquerda = [7, 5, 3];
    let escolhido: {
      esquerda: number; larguraImagem: number;
      fonteEnunciado: number; linhasEnunciado: string[];
      fonteAlt: number; linhasAlt: string[][];
    } | null = null;

    for (const larguraImagem of largurasImagem) {
      for (const esquerda of bordasEsquerda) {
        const larguraTexto = direita - esquerda - (larguraImagem ? larguraImagem + 4 : 0) - 8;
        // Enunciado: fonte em degraus dentro da faixa fixa dele.
        let fonteEnunciado = 16;
        let linhasEnunciado: string[] = [];
        while (fonteEnunciado >= 10.5) {
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(fonteEnunciado);
          linhasEnunciado = pdf.splitTextToSize(q.statement, larguraTexto) as string[];
          if (linhasEnunciado.length * fonteEnunciado * 0.5 <= 52) break;
          fonteEnunciado -= 0.5;
        }
        // Alternativas: mesma fonte entre si, faixa fixa por cartão.
        let fonteAlt = 13.5;
        let linhasAlt: string[][] = [];
        while (fonteAlt >= 9.5) {
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(fonteAlt);
          linhasAlt = q.options.slice(0, 4).map(
            (op) => pdf.splitTextToSize(op, larguraTexto - 15) as string[],
          );
          const maior = Math.max(...linhasAlt.map((l) => l.length));
          if (maior * fonteAlt * 0.5 <= 17) break;
          fonteAlt -= 0.5;
        }
        const cabe =
          linhasEnunciado.length * fonteEnunciado * 0.5 <= 54 &&
          Math.max(...linhasAlt.map((l) => l.length)) * fonteAlt * 0.5 <= 18;
        escolhido = { esquerda, larguraImagem, fonteEnunciado, linhasEnunciado, fonteAlt, linhasAlt };
        if (cabe) break;
      }
      if (escolhido && escolhido.fonteAlt > 9.5) break;
    }
    const ajuste = escolhido!;
    const esquerda = ajuste.esquerda;
    const xTexto = esquerda + (ajuste.larguraImagem ? ajuste.larguraImagem + 4 : 0);

    // Cartão único de altura fixa, borda direita fixa.
    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(ROSA_CLARO.r, ROSA_CLARO.g, ROSA_CLARO.b);
    pdf.setLineWidth(0.4);
    pdf.roundedRect(esquerda, topoCartao, direita - esquerda, baseCartao - topoCartao, 4, 4, "FD");

    // Imagem na esquerda, dentro do cartão, encolhendo antes da letra.
    if (imgQuestao && !temOptImgs) {
      const props = pdf.getImageProperties(imgQuestao.dataUrl);
      const maxL = ajuste.larguraImagem;
      const maxA = 62;
      const escala = Math.min(maxL / props.width, maxA / props.height);
      const w = props.width * escala;
      const h = props.height * escala;
      pdf.addImage(imgQuestao.dataUrl, imgQuestao.formato, esquerda + 3 + (maxL - w) / 2, topoCartao + 8, w, h);
    } else if (temOptImgs) {
      // 4 placas: grade 2x2 na coluna da esquerda.
      const celL = ajuste.larguraImagem / 2;
      const celA = 30;
      optImgs.forEach((url, i) => {
        const cx = esquerda + 2 + (i % 2) * celL;
        const cy = topoCartao + 8 + Math.floor(i / 2) * (celA + 3);
        pdf.setFillColor(ROSA.r, ROSA.g, ROSA.b);
        pdf.circle(cx + 3.4, cy + 3.4, 3.2, "F");
        pdf.setTextColor(255, 255, 255);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(8);
        pdf.text(LETRAS[i], cx + 3.4, cy + 4.5, { align: "center" });
        const img = url ? imagens.get(url) : undefined;
        if (img) {
          const props = pdf.getImageProperties(img.dataUrl);
          const escala = Math.min((celL - 3) / props.width, (celA - 8) / props.height);
          const w = props.width * escala;
          const h = props.height * escala;
          const ix = cx + (celL - w) / 2;
          pdf.addImage(img.dataUrl, img.formato, ix, cy + 8, w, h);
          const tarja = q.option_tarjas?.[i];
          if (tarja) {
            const hex = tarja.replace("#", "");
            const r = parseInt(hex.slice(0, 2), 16);
            const g = parseInt(hex.slice(2, 4), 16);
            const b = parseInt(hex.slice(4, 6), 16);
            if (!Number.isNaN(r + g + b)) {
              pdf.setFillColor(r, g, b);
              pdf.rect(ix, cy + 8 + h - 3, w, 3, "F");
            }
          }
        }
      });
    }

    // Enunciado grande na faixa fixa superior do cartão.
    pdf.setTextColor(35, 25, 35);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(ajuste.fonteEnunciado);
    pdf.text(ajuste.linhasEnunciado, xTexto + 4, topoCartao + 9);

    // Alternativas em faixas fixas iguais, círculo rosa, mesma fonte.
    const topoAlt = topoCartao + 62;
    const alturaFaixa = (baseCartao - topoAlt - 9) / 4;
    q.options.slice(0, 4).forEach((op, i) => {
      const fy = topoAlt + i * (alturaFaixa + 3);
      pdf.setFillColor(255, 241, 247);
      pdf.setDrawColor(ROSA_CLARO.r, ROSA_CLARO.g, ROSA_CLARO.b);
      pdf.roundedRect(xTexto + 2, fy, direita - xTexto - 4, alturaFaixa, 3.5, 3.5, "FD");
      pdf.setFillColor(ROSA.r, ROSA.g, ROSA.b);
      pdf.circle(xTexto + 9, fy + alturaFaixa / 2, Math.min(7, alturaFaixa / 2 - 1.5), "F");
      pdf.setTextColor(255, 255, 255);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(12.5);
      pdf.text(LETRAS[i], xTexto + 9, fy + alturaFaixa / 2 + 1.5, { align: "center" });
      pdf.setTextColor(45, 30, 42);
      pdf.setFontSize(ajuste.fonteAlt);
      const linhasOp = ajuste.linhasAlt[i];
      const inicio = fy + alturaFaixa / 2 - ((linhasOp.length - 1) * ajuste.fonteAlt * 0.5) / 2 + 1.4;
      pdf.text(linhasOp, xTexto + 18, inicio);
    });

    rodapeVertical(idx + 1, questoes.length);
  });

  // Gabarito separado, também vertical, no fim.
  pdf.addPage([L, A], "portrait");
  fundo();
  pdf.setTextColor(ROXO.r, ROXO.g, ROXO.b);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(25);
  pdf.text("GABARITO", L / 2, 20, { align: "center" });
  pdf.setFillColor(ROSA.r, ROSA.g, ROSA.b);
  pdf.roundedRect(L / 2 - 30, 23.5, 60, 8, 4, 4, "F");
  pdf.setTextColor(255, 255, 255);
  pdf.setFontSize(10);
  pdf.text("CNH FORA DA CAIXINHA", L / 2, 29, { align: "center" });
  pdf.setTextColor(CINZA.r, CINZA.g, CINZA.b);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.text(`${titulo} · ${dataFmt}`, L / 2, 37, { align: "center" });
  const colunas = 3;
  const celL = util / colunas;
  const celA = 12.5;
  questoes.forEach((q, idx) => {
    const cx = margem + (idx % colunas) * celL;
    const cy = 42 + Math.floor(idx / colunas) * (celA + 2.5);
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(cx + 1, cy, celL - 2, celA, 2.5, 2.5, "F");
    pdf.setTextColor(CINZA.r, CINZA.g, CINZA.b);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.5);
    pdf.text(`Questão ${idx + 1}`, cx + celL / 2, cy + 4.6, { align: "center" });
    pdf.setTextColor(ROSA.r, ROSA.g, ROSA.b);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(13);
    pdf.text(LETRAS[q.correctIndex] ?? "?", cx + celL / 2, cy + 10.2, { align: "center" });
  });
  rodapeVertical(questoes.length, questoes.length);
  return pdf;
}

/** Gera o PDF da prova (sem baixar): quem chama decide salvar/mostrar. */
export async function gerarProvaPdf(opcoes: ProvaPdfOpcoes): Promise<ProvaPdfResultado> {
  const { questoes, titulo } = opcoes;
  if (!questoes.length) throw new Error("Nenhuma questão sorteada para imprimir.");
  const subtitulo =
    opcoes.subtitulo ??
    "Marque uma alternativa por questão. O gabarito está na última página.";
  const data = opcoes.data ?? new Date();
  const dataFmt = data.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

  // Baixa as imagens antes de desenhar (falha vira aviso, não trava a prova).
  let imagensFalharam = 0;
  const imagens = new Map<string, { dataUrl: string; formato: string }>();
  const urls = new Set<string>();
  for (const q of questoes) {
    if (q.image_url) urls.add(q.image_url);
    for (const u of q.option_images ?? []) if (u) urls.add(u);
  }
  await Promise.all(
    [...urls].map(async (url) => {
      const img = await baixarImagem(url);
      if (img) imagens.set(url, img);
      else imagensFalharam += 1;
    }),
  );

  if (opcoes.formato === "vertical-video") {
    const pdfVertical = gerarProvaVerticalVideo(questoes, titulo, dataFmt, imagens);
    return {
      blob: pdfVertical.output("blob"),
      paginas: pdfVertical.getNumberOfPages(),
      imagensFalharam,
    };
  }

  const pdf = new jsPDF("p", "mm", "a4");
  const largura = pdf.internal.pageSize.getWidth(); // 210
  const altura = pdf.internal.pageSize.getHeight(); // 297
  const margem = 15;
  const util = largura - margem * 2;
  const limiteInferior = altura - 16;
  let y = 0;

  const novaPagina = (comCabecalho: boolean) => {
    pdf.addPage();
    marcaDagua(pdf, largura, altura);
    if (comCabecalho) {
      cabecalho(pdf, largura, titulo, "", dataFmt, questoes.length);
      y = 40;
    } else {
      y = margem;
    }
  };

  // Primeira página: cabeçalho completo + nome/data para preencher.
  marcaDagua(pdf, largura, altura);
  cabecalho(pdf, largura, titulo, subtitulo, dataFmt, questoes.length);
  y = 46;
  pdf.setTextColor(ROXO.r, ROXO.g, ROXO.b);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(11);
  pdf.text("Nome:", margem, y);
  pdf.setDrawColor(ROSA.r, ROSA.g, ROSA.b);
  pdf.setLineWidth(0.35);
  pdf.line(margem + 16, y + 1, largura - 62, y + 1);
  pdf.text("Data:", largura - 58, y);
  pdf.line(largura - 44, y + 1, largura - margem, y + 1);
  y += 9;

  const alturaQuestao = (q: Question): number => {
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11.5);
    let h = pdf.splitTextToSize(q.statement, util - 12).length * 5.4 + 9;
    if (q.image_url && imagens.has(q.image_url)) h += 52;
    if ((q.option_images ?? []).some(Boolean)) h += 46;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(11);
    for (const op of q.options.slice(0, 4)) {
      h += Math.max(1, pdf.splitTextToSize(op, util - 14).length) * 5.1 + 1.6;
    }
    return h + 5;
  };

  questoes.forEach((q, idx) => {
    const precisa = alturaQuestao(q);
    // Questão inteira na mesma página, sempre que couber numa página.
    if (y + precisa > limiteInferior && precisa < limiteInferior - 40) {
      novaPagina(true);
    }

    // Número em bolinha rosa + categoria discreta.
    pdf.setFillColor(ROSA.r, ROSA.g, ROSA.b);
    pdf.circle(margem + 4.2, y - 1.6, 4.2, "F");
    pdf.setTextColor(255, 255, 255);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(10.5);
    pdf.text(String(idx + 1), margem + 4.2, y - 0.1, { align: "center" });
    pdf.setTextColor(CINZA.r, CINZA.g, CINZA.b);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8);
    pdf.text((CATEGORY_LABELS[q.category] ?? q.category).toUpperCase(), margem + 11, y - 0.1);
    y += 4.6;

    pdf.setTextColor(ROXO.r, ROXO.g, ROXO.b);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11.5);
    const linhasEnunciado = pdf.splitTextToSize(q.statement, util - 12) as string[];
    pdf.text(linhasEnunciado, margem + 11, y);
    y += linhasEnunciado.length * 5.4 + 2;

    // Imagem da questão (nunca a de revisão, que entregaria a resposta).
    const imgQuestao = q.image_url ? imagens.get(q.image_url) : undefined;
    if (imgQuestao) {
      const props = pdf.getImageProperties(imgQuestao.dataUrl);
      const maxL = 78;
      const maxA = 48;
      const escala = Math.min(maxL / props.width, maxA / props.height);
      const w = props.width * escala;
      const h = props.height * escala;
      if (y + h > limiteInferior) novaPagina(true);
      pdf.addImage(imgQuestao.dataUrl, imgQuestao.formato, (largura - w) / 2, y, w, h);
      y += h + 4;
    }

    // Quatro placas nas alternativas: grade 2x2 com letra, tarja sobre
    // o nome embaixo da placa quando a questão pede (não entregar).
    const optImgs = (q.option_images ?? []).slice(0, 4);
    if (optImgs.some(Boolean)) {
      const celL = util / 2;
      const celA = 40;
      if (y + celA * 2 + 4 > limiteInferior) novaPagina(true);
      optImgs.forEach((url, i) => {
        const cx = margem + (i % 2) * celL;
        const cy = y + Math.floor(i / 2) * (celA + 3);
        pdf.setTextColor(ROSA.r, ROSA.g, ROSA.b);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(11);
        pdf.text(`${LETRAS[i]})`, cx + 2, cy + 6);
        const img = url ? imagens.get(url) : undefined;
        if (img) {
          const props = pdf.getImageProperties(img.dataUrl);
          const escala = Math.min((celL - 16) / props.width, (celA - 4) / props.height);
          const w = props.width * escala;
          const h = props.height * escala;
          const ix = cx + 12 + (celL - 16 - w) / 2;
          pdf.addImage(img.dataUrl, img.formato, ix, cy, w, h);
          const tarja = q.option_tarjas?.[i];
          if (tarja) {
            const hex = tarja.replace("#", "");
            const r = parseInt(hex.slice(0, 2), 16);
            const g = parseInt(hex.slice(2, 4), 16);
            const b = parseInt(hex.slice(4, 6), 16);
            if (!Number.isNaN(r + g + b)) {
              pdf.setFillColor(r, g, b);
              pdf.rect(ix, cy + h - 5, w, 5, "F");
            }
          }
        }
      });
      y += celA * 2 + 8;
    }

    // Alternativas A-D com bolinha para marcar.
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(11);
    q.options.slice(0, 4).forEach((op, i) => {
      const linhas = pdf.splitTextToSize(op, util - 14) as string[];
      const h = Math.max(1, linhas.length) * 5.1 + 1.6;
      if (y + h > limiteInferior) novaPagina(true);
      pdf.setDrawColor(ROSA.r, ROSA.g, ROSA.b);
      pdf.setLineWidth(0.35);
      pdf.circle(margem + 14.5, y - 1.5, 2.6, "S");
      pdf.setTextColor(ROSA.r, ROSA.g, ROSA.b);
      pdf.setFont("helvetica", "bold");
      pdf.text(LETRAS[i], margem + 14.5, y - 0.2, { align: "center" });
      pdf.setTextColor(45, 30, 42);
      pdf.setFont("helvetica", "normal");
      pdf.text(linhas, margem + 20, y);
      y += h;
    });

    // Separador clarinho entre questões.
    y += 2.5;
    pdf.setDrawColor(ROSA_CLARO.r, ROSA_CLARO.g, ROSA_CLARO.b);
    pdf.setLineWidth(0.5);
    pdf.line(margem, y, largura - margem, y);
    y += 6;
  });

  // Gabarito em página separada, no fim (para conferir depois / vídeo).
  novaPagina(true);
  pdf.setTextColor(ROXO.r, ROXO.g, ROXO.b);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.text("Gabarito", margem, y + 2);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10.5);
  pdf.setTextColor(CINZA.r, CINZA.g, CINZA.b);
  pdf.text(
    `${titulo} · ${dataFmt} · considere aprovada com 21 acertos ou mais.`,
    margem,
    y + 9,
  );
  y += 18;
  const colunas = 5;
  const celL = util / colunas;
  const celA = 15;
  questoes.forEach((q, idx) => {
    const cx = margem + (idx % colunas) * celL;
    const cy = y + Math.floor(idx / colunas) * (celA + 3);
    pdf.setFillColor(ROSA_CLARO.r, ROSA_CLARO.g, ROSA_CLARO.b);
    pdf.roundedRect(cx + 1, cy, celL - 2, celA, 2.5, 2.5, "F");
    pdf.setTextColor(CINZA.r, CINZA.g, CINZA.b);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9.5);
    pdf.text(`Questão ${idx + 1}`, cx + celL / 2, cy + 5.5, { align: "center" });
    pdf.setTextColor(ROSA.r, ROSA.g, ROSA.b);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(15);
    pdf.text(LETRAS[q.correctIndex] ?? "?", cx + celL / 2, cy + 12.5, { align: "center" });
  });
  y += Math.ceil(questoes.length / colunas) * (celA + 3) + 8;
  pdf.setTextColor(ROXO.r, ROXO.g, ROXO.b);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(11.5);
  pdf.text("Bons estudos! Primeira habilitação sem reteste.", margem, y);

  // Rodapé com página x de y em todas as páginas.
  const totalPaginas = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPaginas; p++) {
    pdf.setPage(p);
    rodape(pdf, largura, altura, p, totalPaginas);
  }

  return { blob: pdf.output("blob"), paginas: totalPaginas, imagensFalharam };
}

/** Gera e baixa o PDF; devolve o resumo para a tela avisar o que houve. */
export async function baixarProvaPdf(
  opcoes: ProvaPdfOpcoes & { nomeArquivo: string },
): Promise<ProvaPdfResultado> {
  const resultado = await gerarProvaPdf(opcoes);
  const url = URL.createObjectURL(resultado.blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = opcoes.nomeArquivo;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  return resultado;
}
