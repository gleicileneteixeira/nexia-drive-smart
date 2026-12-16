"use client";

import { useEffect, useRef } from "react";
import { Download, X } from "lucide-react";
import { PdfReader } from "./PdfReader";
import { baixarArquivo, nomeArquivoPdf } from "@/lib/download";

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
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleEscape);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleEscape);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  const handleOverlayClick = (e: React.MouseEvent) => {
    if (e.target === overlayRef.current) onClose();
  };

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black"
      onClick={handleOverlayClick}
    >
      {/* No celular: tela cheia de verdade (sem margem, borda ou raio) */}
      <div className="relative bg-background w-full h-dvh flex flex-col animate-in fade-in duration-200">
        {/* Fechar — flutuante sobre o PDF, sem barra de topo */}
        <button
          onClick={onClose}
          aria-label="Fechar leitor"
          className="absolute top-3 right-3 z-20 p-2 rounded-full bg-black/50 text-white/80 opacity-40 hover:opacity-100 hover:text-white hover:bg-black/80 backdrop-blur-md transition"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Baixar — mesmo estilo do fechar, à esquerda dele */}
        <button
          onClick={() => void baixarArquivo(pdfUrl, nomeArquivoPdf(title))}
          aria-label="Baixar PDF"
          title="Baixar PDF"
          className="absolute top-3 right-14 z-20 p-2 rounded-full bg-black/50 text-white/80 opacity-40 hover:opacity-100 hover:text-white hover:bg-black/80 backdrop-blur-md transition cursor-pointer"
        >
          <Download className="h-5 w-5" />
        </button>

        {/* PDF Reader */}
        <div className="flex-1 overflow-hidden min-h-0">
          <PdfReader url={pdfUrl} title={title} initialPage={initialPage} autoStart={autoStart} limpo className="h-full w-full" />
        </div>
      </div>
    </div>
  );
}