import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, PartyPopper, X } from "lucide-react";
import { registrarConvitePreTeste } from "@/lib/admin-operations.server";

/**
 * Pop-up de convite ao pré-teste: aparece no resultado do simulado quando
 * o aluno faz 25+ acertos. Registra convite/aceite/recusa para o admin
 * acompanhar; quem já concluiu não é chamado de novo e quem recusou só
 * volta a ser chamado depois de 7 dias (regra no servidor).
 */
export function PreTesteConvitePopup({ score, total }: { score: number; total: number }) {
  const navigate = useNavigate();
  const registrar = useServerFn(registrarConvitePreTeste);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const askedRef = useRef(false);

  useEffect(() => {
    if (askedRef.current) return;
    askedRef.current = true;
    // Trava local: não pergunta de novo no mesmo dia neste aparelho.
    try {
      const key = "nexia:pre-teste-convite-dia";
      const hoje = new Date().toDateString();
      if (localStorage.getItem(key) === hoje) return;
      localStorage.setItem(key, hoje);
    } catch {
      /* sem localStorage — segue com a regra do servidor */
    }
    const t = setTimeout(() => {
      registrar({ data: { notaSimulado: score, acao: "convidado" } })
        .then((r) => {
          if (r.mostrar) setVisible(true);
        })
        .catch(() => {
          /* sem registro, não mostra — não trava o resultado */
        });
    }, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!visible) return null;

  async function aceitar() {
    setBusy(true);
    try {
      const r = await registrar({ data: { notaSimulado: score, acao: "aceitou" } });
      if (r.codigo) {
        navigate({ to: "/pre-teste/$codigo", params: { codigo: r.codigo } });
        return;
      }
      setVisible(false);
    } catch {
      setVisible(false);
    } finally {
      setBusy(false);
    }
  }

  async function recusar() {
    setVisible(false);
    try {
      await registrar({ data: { notaSimulado: score, acao: "recusou" } });
    } catch {
      /* recusa é só registro */
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Convite para o pré-teste"
    >
      <div className="relative w-full max-w-md rounded-3xl border border-white/10 bg-background p-6 text-center shadow-2xl">
        <button
          type="button"
          onClick={recusar}
          aria-label="Fechar convite"
          className="absolute right-3 top-3 rounded-lg p-1.5 text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-primary/15 text-primary">
          <PartyPopper className="h-7 w-7" />
        </div>
        <h2 className="font-display text-xl font-bold">
          Você fez {score} de {total}! 🎉
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Passou de 25, então você ganhou o convite: quer fazer o{" "}
          <strong className="text-foreground">pré-teste</strong>, igualzinho à prova
          de verdade do Detran? São 30 questões e o resultado chega no seu WhatsApp.
        </p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={aceitar}
            disabled={busy}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl gradient-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-glow transition-transform active:scale-95 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Quero fazer o pré-teste
          </button>
          <button
            type="button"
            onClick={recusar}
            disabled={busy}
            className="rounded-xl glass px-5 py-3 text-sm font-semibold transition-transform active:scale-95 disabled:opacity-60"
          >
            Agora não
          </button>
        </div>
      </div>
    </div>
  );
}
