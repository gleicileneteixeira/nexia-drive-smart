import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, PartyPopper, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { SUPER_ADMIN_EMAIL } from "@/lib/library";
import { useAcessoOferta } from "@/lib/entitlements";
import {
  registrarConvitePreTeste,
  verificarConvitePreTestePendente,
} from "@/lib/admin-operations.server";

/**
 * Pop-up ao entrar na plataforma: se a pessoa ganhou o pré-teste de hoje
 * (25+ no simulado) e ainda não fez, o convite aparece logo na entrada.
 * Fez ou recusou hoje, não aparece mais até amanhã.
 */
export function PreTesteEntradaPopup() {
  const { user, profile } = useAuth();
  const acesso = useAcessoOferta(user?.id, profile?.access_reason, user?.email === SUPER_ADMIN_EMAIL);
  const navigate = useNavigate();
  const verificar = useServerFn(verificarConvitePreTestePendente);
  const registrar = useServerFn(registrarConvitePreTeste);
  const [visible, setVisible] = useState(false);
  const [nota, setNota] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const askedRef = useRef(false);

  useEffect(() => {
    // Pré-teste só para quem comprou material/pré-teste (ou Kit/legado).
    if (acesso.carregando || !acesso.preTeste) return;
    if (askedRef.current) return;
    askedRef.current = true;
    try {
      const key = "nexia:pre-teste-entrada-dia";
      const hoje = new Date().toDateString();
      if (localStorage.getItem(key) === hoje) return;
      localStorage.setItem(key, hoje);
    } catch {
      /* sem localStorage — regra do servidor manda */
    }
    const t = setTimeout(() => {
      verificar()
        .then((r) => {
          if (r.pendente) {
            setNota(r.notaSimulado);
            setVisible(true);
          }
        })
        .catch(() => {
          /* sem convite pendente, nada aparece */
        });
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acesso.carregando, acesso.preTeste]);

  if (!visible) return null;

  async function aceitar() {
    setBusy(true);
    try {
      const r = await registrar({
        data: { notaSimulado: nota ?? 25, acao: "aceitou" },
      });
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
      await registrar({ data: { notaSimulado: nota ?? 25, acao: "recusou" } });
    } catch {
      /* recusa é só registro */
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pré-teste de hoje"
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
          Seu pré-teste de hoje está liberado! 🎉
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Você tirou {nota ?? "25+"} no simulado e ganhou o{" "}
          <strong className="text-foreground">pré-teste de hoje</strong>,
          igualzinho à prova de verdade do Detran. São 30 questões e o
          resultado chega no seu WhatsApp.
        </p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={aceitar}
            disabled={busy}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl gradient-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-glow transition-transform active:scale-95 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Fazer meu pré-teste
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
