/**
 * Download do Feed: PDF e imagem só saem com marca d'água
 * (nome + e-mail da aluna + marca/logo CNH Fora da Caixinha).
 * Se a marca falhar, mostra o erro e NÃO entrega o original
 * (antes caía para o arquivo sem marca — pedido dela em 2026-12-20).
 */
import { toast } from "sonner";
import { baixarImagemComMarca, baixarPdfComMarca } from "@/lib/marca-dagua";

function ehPdf(url: string, nomeArquivo: string): boolean {
  return /\.pdf($|\?)/i.test(url) || /\.pdf$/i.test(nomeArquivo);
}

function ehImagem(url: string, nomeArquivo: string): boolean {
  return /\.(png|jpe?g|webp|gif)($|\?)/i.test(url) || /\.(png|jpe?g|webp|gif)$/i.test(nomeArquivo);
}

/** Baixa `url` como `nomeArquivo`, sempre com marca d'água. Nunca lança. */
export async function baixarArquivo(url: string, nomeArquivo: string): Promise<void> {
  if (!url) return;
  try {
    if (ehPdf(url, nomeArquivo)) {
      await baixarPdfComMarca(url, nomeArquivo);
    } else if (ehImagem(url, nomeArquivo)) {
      await baixarImagemComMarca(url, nomeArquivo.replace(/\.[^.]+$/, ""));
    } else {
      throw new Error("Este tipo de arquivo não tem download direto.");
    }
  } catch (e) {
    toast.error(
      e instanceof Error
        ? `${e.message} Nada foi baixado sem a marca d'água.`
        : "Não consegui baixar com a marca d'água. Nada foi baixado.",
    );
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
