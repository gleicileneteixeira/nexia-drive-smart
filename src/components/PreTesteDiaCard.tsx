import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, ClipboardCheck, Link2, Loader2, Lock, Printer } from "lucide-react";
import { mintPreTesteLink, registrarConvitePreTeste, verificarPreTesteDia } from "@/lib/admin-operations.server";
import { getQuestionBank, PRE_TESTE_IDS } from "@/data/questions";
import { PRE_TESTE_TOTAL } from "@/lib/pre-teste";
import { baixarProvaPdf, sortearQuestoesProva, type ProvaPdfFormato } from "@/lib/prova-pdf";
import { useVerComoUsuaria } from "@/lib/ver-como";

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
  const [imprimindo, setImprimindo] = useState<ProvaPdfFormato | null>(null);
  const [avisoPdf, setAvisoPdf] = useState("");
  // "Imprimir prova" é só da super admin de verdade: no "Ver como
  // Usuária" some junto com os outros controles de admin.
  const verComoUsuaria = useVerComoUsuaria(ehSuperAdmin);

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
  // Travado para quem não pagou (sorteio incluso): só cadeadinho discreto,
  // sem texto feio. Super admin nunca vê este bloco.
  if (pago === false && !ehSuperAdmin) {
    return (
      <section className="glass space-y-2 rounded-3xl p-3.5 shadow-card sm:p-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
            <ClipboardCheck className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              Pré-teste de hoje
              <Lock aria-label="Bloqueado" className="h-4 w-4 shrink-0 text-primary/70" />
            </h2>
            <p className="text-sm text-muted-foreground">O pré-teste de hoje e o grupo de estudos fazem parte do kit completo.</p>
          </div>
        </div>
        <button type="button" onClick={() => navigate({ to: "/checkout" })}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl gradient-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground shadow-glow active:scale-95 sm:w-auto">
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

  // Prova escrita do pré-teste em PDF (30 questões sorteadas do banco
  // do pré-teste), para ela imprimir/filmar. Só super admin, por
  // enquanto; o gerador é reutilizável para o simulado geral depois.
  async function imprimirProva(formato: ProvaPdfFormato) {
    setImprimindo(formato); setErro(""); setAvisoPdf("");
    try {
      const byId = new Map(getQuestionBank().map((q) => [q.id, q]));
      const pool = PRE_TESTE_IDS.map((id) => byId.get(id)).filter(
        (q): q is NonNullable<typeof q> => !!q,
      );
      const questoes = sortearQuestoesProva(pool, PRE_TESTE_TOTAL);
      const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
      const vertical = formato === "vertical-video";
      const r = await baixarProvaPdf({
        questoes,
        titulo: vertical ? "Pré-teste — vídeo" : "Pré-teste — prova escrita",
        formato,
        nomeArquivo: vertical
          ? `pre-teste-vertical-video-${hoje.replace(/\//g, "-")}.pdf`
          : `pre-teste-prova-escrita-${hoje.replace(/\//g, "-")}.pdf`,
      });
      setAvisoPdf(
        `✅ ${vertical ? "Prova vertical de vídeo" : "Prova A4"} gerada: ${questoes.length} questões em ${r.paginas} páginas (gabarito na última).` +
          (r.imagensFalharam
            ? ` ⚠️ ${r.imagensFalharam} imagem(ns) não baixaram e ficaram de fora.`
            : ""),
      );
    } catch (e) {
      setErro(
        `Não consegui gerar o PDF da prova: ${e instanceof Error ? e.message : "erro desconhecido"}`,
      );
    } finally { setImprimindo(null); }
  }

  return (
    <section className="glass space-y-2 rounded-3xl p-3.5 shadow-card sm:p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
          {estado === "feito" ? <CheckCircle2 className="h-5 w-5" /> : <ClipboardCheck className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-bold">Pré-teste de hoje</h2>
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
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl gradient-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground shadow-glow transition-transform active:scale-95 disabled:opacity-60 sm:w-auto">
          {busy || estado === "carregando" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {ehSuperAdmin ? "Fazer pré-teste" : "Fazer meu pré-teste de hoje"}
        </button>
        {ehSuperAdmin && (
          <button type="button" onClick={gerarLinkIlimitado} disabled={busy}
            className="inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold disabled:opacity-60">
            <Link2 className="h-3.5 w-3.5" /> Pegar link para mandar
          </button>
        )}
        {ehSuperAdmin && !verComoUsuaria && (
          <>
            <button type="button" onClick={() => imprimirProva("a4")} disabled={!!imprimindo}
              className="inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold disabled:opacity-60">
              {imprimindo === "a4" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />}
              {imprimindo === "a4" ? "Gerando PDF…" : "Imprimir prova A4"}
            </button>
            <button type="button" onClick={() => imprimirProva("vertical-video")} disabled={!!imprimindo}
              className="inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold disabled:opacity-60">
              {imprimindo === "vertical-video" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />}
              {imprimindo === "vertical-video" ? "Gerando PDF…" : "Prova vertical p/ vídeo"}
            </button>
          </>
        )}
      </div>
      {avisoPdf && <p className="text-xs font-bold text-success">{avisoPdf}</p>}
      {linkGerado && (
        <p className="break-all rounded-xl border p-3 text-xs font-semibold">
          Link copiado, é só colar e mandar: {linkGerado}
        </p>
      )}
    </section>
  );
}
