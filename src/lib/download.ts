/**
 * Download de arquivos da biblioteca, com marca d'água nos PDFs.
 *
 * As URLs do Storage são assinadas e cross-origin, então o atributo `download`
 * de um <a> é ignorado pelo navegador. Baixamos como blob e disparamos um
 * <a download> de verdade; se o fetch falhar (rede/CORS), caímos para abrir a
 * URL em nova aba — o usuário ainda consegue salvar o arquivo.
 *
 * PDF: antes de entregar, geramos uma cópia com marca d'água em todas as
 * páginas (marca CNH FORA DA CAIXINHA, nome, e-mail e código de inscrito
 * do aluno logado), para
 * identificar vazamento de material. O original no servidor não muda.
 * Se a marca falhar por qualquer motivo, baixa o original mesmo assim.
 */
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

function dispararDownload(blob: Blob, nomeArquivo: string) {
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}

interface IdentidadeAluno {
  nome: string;
  email: string;
  codigo: string;
}

async function identidadeAluno(): Promise<IdentidadeAluno | null> {
  try {
    const { data } = await supabase.auth.getUser();
    const user = data?.user;
    if (!user) return null;
    let nome = "";
    try {
      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name, email")
        .eq("id", user.id)
        .maybeSingle();
      nome = (profile?.display_name || "").trim();
    } catch {
      // sem perfil, usa o e-mail como identificação
    }
    const email = user.email || "";
    if (!nome) nome = email.split("@")[0] || "Aluno";
    return { nome, email, codigo: user.id.replace(/-/g, "").slice(0, 10).toUpperCase() };
  } catch {
    return null;
  }
}

/** Helvetica (WinAnsi) não aceita alguns símbolos; troca por equivalentes. */
function textoSeguro(s: string): string {
  return s.replace(/[^\x20-\x7E\xA0-\xFF]/g, "").trim();
}

async function aplicarMarcaDagua(blob: Blob, id: IdentidadeAluno): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb, degrees } = await import("pdf-lib");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const fonte = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fonteNormal = await pdf.embedFont(StandardFonts.Helvetica);
  // Marca da casa no topo do bloco, bem delicada; abaixo, o aluno.
  const linhas = [
    { texto: "CNH FORA DA CAIXINHA", marca: true },
    { texto: textoSeguro(id.nome), marca: false },
    { texto: textoSeguro(id.email), marca: false },
    { texto: `Inscrito: ${id.codigo}`, marca: false },
  ].filter((l) => l.texto);
  const cinza = rgb(0.45, 0.45, 0.45);

  for (const pagina of pdf.getPages()) {
    const { width, height } = pagina.getSize();
    // Bloco central diagonal, translúcido — identifica sem impedir a leitura.
    const tamanho = Math.max(13, Math.min(20, width / 32));
    linhas.forEach((linha, i) => {
      const tam = linha.marca ? tamanho * 0.82 : tamanho;
      const largura = fonte.widthOfTextAtSize(linha.texto, tam);
      pagina.drawText(linha.texto, {
        x: width / 2 - largura / 2,
        y: height / 2 + (linhas.length / 2 - i) * (tamanho + 7),
        size: tam,
        font: fonte,
        color: cinza,
        opacity: linha.marca ? 0.1 : 0.16,
        rotate: degrees(-28),
      });
    });
    // Rodapé discreto em toda página, legível mesmo recortando o centro.
    const rodape = textoSeguro(`${id.nome} • ${id.email} • Inscrito ${id.codigo}`);
    const tamRodape = 7.5;
    pagina.drawText(rodape, {
      x: Math.max(24, width / 2 - fonteNormal.widthOfTextAtSize(rodape, tamRodape) / 2),
      y: 18,
      size: tamRodape,
      font: fonteNormal,
      color: cinza,
      opacity: 0.55,
    });
  }
  const saida = await pdf.save();
  return new Blob([saida as BlobPart], { type: "application/pdf" });
}

function ehPdf(blob: Blob, nomeArquivo: string): boolean {
  return blob.type.includes("pdf") || /\.pdf$/i.test(nomeArquivo);
}

/** Baixa `url` como `nomeArquivo`. Nunca lança — silencia e faz fallback. */
export async function baixarArquivo(url: string, nomeArquivo: string): Promise<void> {
  if (!url) return;
  try {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    let blob = await resp.blob();
    if (blob.size === 0) throw new Error("arquivo vazio");
    if (ehPdf(blob, nomeArquivo)) {
      try {
        const id = await identidadeAluno();
        if (id) blob = await aplicarMarcaDagua(blob, id);
      } catch {
        toast.info("Baixando o material. A marca d'água não pôde ser aplicada desta vez.");
      }
    }
    dispararDownload(blob, nomeArquivo);
  } catch {
    window.open(url, "_blank", "noreferrer");
  }
}

/** Nome de arquivo seguro a partir do título do material (ex.: "Apostila CTB.pdf"). */
export function nomeArquivoPdf(titulo: string): string {
  const base = (titulo || "material")
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const nome = base || "material";
  return /\.pdf$/i.test(nome) ? nome : `${nome}.pdf`;
}
