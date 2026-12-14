import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Brain, Expand, Maximize2, X } from "lucide-react";
import { RaciocinioMIGQuiz } from "@/components/RaciocinioMIGQuiz";
import { MIG_QUESTIONS } from "@/data/raciocinioLogicoMIG";

/**
 * Preview do Teste MIG no superadmin.
 * Abre numa janela flutuante por cima do painel, ocupando quase a tela
 * toda, para a imagem da questão aproveitar o máximo de espaço.
 * As alternativas A–D ficam enfileiradas numa linha só.
 */
export function AdminMigPreview() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const openWindow = () => {
    setMounted(true);
    setOpen(true);
  };

  // Tela cheia do navegador: estica a janela até a borda do monitor (live)
  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void panelRef.current?.requestFullscreen();
    }
  };

  // Esc fecha a janela; trava a rolagem do painel atrás enquanto aberta
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  return (
    <div className="glass rounded-3xl p-6 shadow-card">
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
          <Brain className="h-7 w-7" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-bold">Teste MIG (Preview Admin)</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {MIG_QUESTIONS.length} questões com gabarito na hora. Abre numa janela
            grande por cima do painel, com a imagem no tamanho máximo e as
            alternativas A, B, C e D enfileiradas. Na janela, o botão Tela cheia
            estica até a borda do monitor e clicar na imagem amplia. Dá para
            responder clicando ou pelas teclas A, B, C e D; Esc fecha a janela
            sem perder o progresso.
          </p>
        </div>
        <button
          type="button"
          onClick={openWindow}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl gradient-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-glow transition-transform active:scale-95"
        >
          <Maximize2 className="h-4 w-4" />
          {mounted ? "Voltar ao teste" : "Abrir teste"}
        </button>
      </div>

      {/* Portal no body: o cartão "glass" tem backdrop-filter, que prenderia
          a janela fixa dentro dele e espremeria tudo no topo. */}
      {mounted &&
        createPortal(
          <div
            className={`fixed inset-0 z-50 bg-black/70 backdrop-blur-sm ${
              open ? "" : "hidden"
            }`}
          role="dialog"
          aria-modal="true"
          aria-label="Teste MIG (Preview Admin)"
          onClick={() => setOpen(false)}
        >
          <div
            ref={panelRef}
            className="absolute inset-0 flex flex-col bg-background shadow-2xl sm:inset-2 sm:rounded-3xl sm:border sm:border-white/10"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2">
              <span className="flex items-center gap-2 font-display text-sm font-bold">
                <Brain className="h-4 w-4 text-primary" />
                Teste MIG (Preview Admin)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label="Esticar para a tela cheia do monitor"
                  className="inline-flex items-center gap-1.5 rounded-lg glass px-3 py-2 text-xs font-semibold transition-transform active:scale-95"
                >
                  <Expand className="h-4 w-4" /> Tela cheia
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Fechar janela do teste"
                  className="inline-flex items-center gap-1.5 rounded-lg glass px-3 py-2 text-xs font-semibold transition-transform active:scale-95"
                >
                  <X className="h-4 w-4" /> Fechar
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 p-2 sm:p-3">
              <RaciocinioMIGQuiz
                mode="treino"
                questions={MIG_QUESTIONS}
                timeLimit={300}
                isAdminPreview
                fullscreen
                onFinish={() => {}}
                onHub={() => setOpen(false)}
              />
            </div>
          </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
