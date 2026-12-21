import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, ClipboardCheck, Loader2 } from "lucide-react";
import { mintPreTesteLink, registrarConvitePreTeste, verificarPreTesteDia } from "@/lib/admin-operations.server";

/**
 * Pré-teste na tela inicial para todos: 1 por dia.
 * Fez hoje, o cartão avisa e só libera de novo amanhã.
 */
export function PreTesteDiaCard() {
  const navigate = useNavigate();
  const verificar = useServerFn(verificarPreTesteDia);
  const registrar = useServerFn(registrarConvitePreTeste);
  const gerarLink = useServerFn(mintPreTesteLink);
  const [ehSuperAdmin, setEhSuperAdmin] = useState(false);
  const [pago, setPago] = useState<boolean | null>(null);
  const [linkGerado, setLinkGerado] = useState("");
  const [estado, setEstado] = useState<"carregando" | "disponivel" | "feito" | "erro">("carregando");
  const [codigo, setCodigo] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let vivo = true;
    verificar()
      .then((r) => {
        if (!vivo) return;
        setCodigo(r.codigo);
        setEhSuperAdmin(!!r.ehSuperAdmin);
        setPago(!!(r as any).pago);
        setEstado(r.feitoHoje ? "feito" : "disponivel");
        if (r.erro) setErro(r.erro);
      })
      .catch((e) => {
        if (!vivo) return;
        setEstado("erro");
        setErro(e instanceof Error ? e.message : "erro desconhecido");
      });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fazer() {
    if (codigo) {
      navigate({ to: "/pre-teste/$codigo", params: { codigo } });
      return;
    }
    setBusy(true); setErro("");
    try {
      const r = await registrar({ data: { acao: "aceitou", origem: "tela-inicial" } });
      if (r.codigo) {
        navigate({ to: "/pre-teste/$codigo", params: { codigo: r.codigo } });
        return;
      }
      setEstado("feito");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível liberar o pré-teste de hoje.");
    } finally { setBusy(false); }
  }

  // Fez: some da tela inicial e só volta depois de 24h disponível.
  // Super admin nunca some: sempre pode fazer e gerar link ilimitado.
  if (estado === "feito" && !ehSuperAdmin) return null;
  // Grupo e pré-teste só para quem pagou; sorteio sem pré-teste pelo link.
  if (pago === false && !ehSuperAdmin) {
    return (
      <section className="glass space-y-3 rounded-3xl p-4 shadow-card sm:p-5">
        <h2 className="font-display text-lg font-bold">Pré-teste e grupo — só para quem pagou 🔒</h2>
        <p className="text-sm text-muted-foreground">O pré-teste de hoje e o grupo de estudos fazem parte do kit completo. Garanta o seu para liberar.</p>
        <button type="button" onClick={() => navigate({ to: "/checkout" })}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl gradient-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-glow active:scale-95 sm:w-auto">
          Quero o kit completo
        </button>
      </section>
    );
  }

  async function gerarLinkIlimitado() {
    setBusy(true); setErro("");
    try {
      const r: any = await gerarLink();
      const url = `${window.location.origin}/pre-teste/${r.codigo}`;
      setLinkGerado(url);
      try { await navigator.clipboard.writeText(url); } catch { /* link fica na tela */ }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gerar o link.");
    } finally { setBusy(false); }
  }

  return (
    <section className="glass space-y-3 rounded-3xl p-4 shadow-card sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
          {estado === "feito" ? <CheckCircle2 className="h-6 w-6" /> : <ClipboardCheck className="h-6 w-6" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-bold">Pré-teste de hoje</h2>
          <p className="text-sm text-muted-foreground">
            {ehSuperAdmin
              ? "Super admin: você sempre pode fazer e gerar link ilimitado. Para as alunas, 1 a cada 24h."
              : "Para todo mundo, 1 a cada 24h: 30 questões igual à prova, resultado no seu WhatsApp."}
          </p>
          {erro && <p role="alert" className="mt-1 text-xs font-bold text-red-600 dark:text-red-300">⚠️ {erro}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={fazer} disabled={busy || estado === "carregando"}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl gradient-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-glow transition-transform active:scale-95 disabled:opacity-60 sm:w-auto">
          {busy || estado === "carregando" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Fazer meu pré-teste de hoje
        </button>
        {ehSuperAdmin && (
          <button type="button" onClick={gerarLinkIlimitado} disabled={busy}
            className="inline-flex items-center justify-center gap-2 rounded-xl border px-5 py-3 text-sm font-semibold disabled:opacity-60">
            Gerar link ilimitado
          </button>
        )}
      </div>
      {linkGerado && (
        <p className="break-all rounded-xl border p-3 text-xs font-semibold">
          Link gerado e copiado: {linkGerado}
        </p>
      )}
    </section>
  );
}
