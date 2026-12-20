"use client";

/**
 * PDF convencional / abertura dirigida do cronograma: mesmo molde único
 * do Feed (PdfLivrinhoFeed grandão), com página inicial, narração
 * existente (motor do PdfReader) e baixar com marca d'água na cópia.
 * Antes abria o PdfReader; o componente antigo continua no projeto,
 * só não é mais o caminho deste modal.
 */
import { toast } from "sonner";
import { PdfLivrinhoFeed } from "./PdfLivrinhoFeed";
import { baixarArquivo, nomeArquivoPdf } from "@/lib/download";
import { narrarTextoPdf, pararNarracaoPdf } from "@/lib/narracao-pdf";

interface NativePdfModalProps {
  pdfUrl: string;
  title: string;
  onClose: () => void;
  /** Página inicial (ex.: meta do cronograma). */
  initialPage?: number;
  /** Tenta narrar sozinho ao abrir. */
  autoStart?: boolean;
}

export function NativePdfModal({ pdfUrl, title, onClose, initialPage, autoStart }: NativePdfModalProps) {
  return (
    <PdfLivrinhoFeed
      title={title}
      pdfUrl={pdfUrl}
      somenteAberto
      defaultOpen
      onClose={onClose}
      initialPage={initialPage}
      autoStartNarration={autoStart}
      onDownload={() => void baixarArquivo(pdfUrl, nomeArquivoPdf(title))}
      onNarrationToggle={(enabled, _page, texto, aoTerminar) => {
        if (enabled) narrarTextoPdf(texto, { onEnd: aoTerminar, onError: (m) => toast.error(m) });
        else pararNarracaoPdf();
      }}
    />
  );
}
