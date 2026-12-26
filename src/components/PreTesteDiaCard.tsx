import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Check, CheckCircle2, ClipboardCheck, Copy, Link2, Loader2, Printer } from "lucide-react";
import { copiarTexto, gerarECopiarLink } from "@/lib/copiar-link";
import { mintPreTesteLink, registrarConvitePreTeste, verificarPreTesteDia } from "@/lib/admin-operations.server";
import { getQuestionBank, PRE_TESTE_IDS } from "@/data/questions";
import { PRE_TESTE_TOTAL } from "@/lib/pre-teste";
import { baixarProvaPdf, sortearQuestoesProva, type ProvaPdfFormato } from "@/lib/prova-pdf";
import { useVerComoUsuaria } from "@/lib/ver-como";

/**
 * Pré-teste na tela inicial SÓ da super admin (regra fechada dela,
 * 2026-12-25): quem pagou e quem ela liberou via exceção também NÃO
 * vê a opção aqui — faz pelo link de 24h que ela mandar no
 * individual. Para todas as outras pessoas o cartão some por
 * completo, sem cadeado nem texto.
 */
export function PreTesteDiaCard() {
  const navigate = useNavigate();
  const verificar = useServerFn(verificarPreTesteDia);
  const registrar = useServerFn(registrarConvitePreTeste);
  const gerarLink = useServerFn(mintPreTesteLink);
  const [ehSuperAdmin, setEhSuperAdmin] = useState(false);
  const [linkGerado, setLinkGerado] = useState("");
  const [linkCopiado, setLinkCopiado] = useState(false);
  const [copiaFalhou, setCopiaFalhou] = useState(false);
  const [gerandoLink, setGerandoLink] = useState(false);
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

  // Só a super admin vê esta opção na tela inicial. Todas as outras
  // pessoas — pagou, exceção liberada ou não — não veem nada aqui:
  // fazem o pré-teste pelo link de 24h que ela mandar no individual.
  // Enquanto confere também não mostra, para não piscar para ninguém.
  if (!ehSuperAdmin) return null;

  // Um clique só: gera o link e já deixa copiado. Se o navegador
  // barrar a cópia, o link aparece na tela para copiar na mão.
  async function gerarLinkIlimitado() {
    setGerandoLink(true); setErro(""); setLinkCopiado(false); setCopiaFalhou(false);
    try {
      const { link, copiado } = await gerarECopiarLink(async () => {
        const r: any = await gerarLink();
        return `${window.location.origin}/pre-teste/${r.codigo}`;
      });
      setLinkGerado(link);
      setLinkCopiado(copiado);
      setCopiaFalhou(!copiado);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gerar o link.");
    } finally { setGerandoLink(false); }
  }

  async function copiarLinkGerado() {
    if (!linkGerado) return;
    const copiado = await copiarTexto(linkGerado);
    setLinkCopiado(copiado);
    setCopiaFalhou(!copiado);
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
    <section className="glass w-full min-w-0 max-w-full space-y-2.5 overflow-hidden rounded-3xl p-3.5 shadow-card sm:p-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
          {estado === "feito" ? <CheckCircle2 className="h-5 w-5" /> : <ClipboardCheck className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-bold">Pré-teste de hoje</h2>
          <p className="break-words text-sm leading-snug text-muted-foreground">
            {ehSuperAdmin
              ? "Super admin: você sempre pode fazer e gerar link ilimitado. Para as alunas, 1 a cada 24h."
              : "1 a cada 24h para quem você mandar o link: 30 questões igual à prova, resultado no WhatsApp dela."}
          </p>
          {erro && <p role="alert" className="mt-1 text-xs font-bold text-red-600 dark:text-red-300">⚠️ {erro}</p>}
        </div>
      </div>
      <div className="grid min-w-0 grid-cols-2 gap-2">
        <button type="button" onClick={fazer} disabled={busy || estado === "carregando"}
          className="col-span-2 inline-flex min-w-0 w-full items-center justify-center gap-2 rounded-xl gradient-primary px-3 py-2.5 text-center text-xs font-semibold leading-tight text-primary-foreground shadow-glow transition-transform active:scale-95 disabled:opacity-60">
          {busy || estado === "carregando" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {ehSuperAdmin ? "Fazer pré-teste" : "Fazer meu pré-teste de hoje"}
        </button>
        {ehSuperAdmin && (
          <button type="button" onClick={gerarLinkIlimitado} disabled={gerandoLink}
            className="inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-center text-xs font-semibold leading-tight disabled:opacity-60">
            {gerandoLink ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : linkCopiado ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
            {gerandoLink ? "Gerando…" : linkCopiado ? "Link copiado!" : "Link pré-teste"}
          </button>
        )}
        {ehSuperAdmin && !verComoUsuaria && (
          <>
            <button type="button" onClick={() => imprimirProva("a4")} disabled={!!imprimindo}
              className="inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-center text-xs font-semibold leading-tight disabled:opacity-60">
              {imprimindo === "a4" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />}
              {imprimindo === "a4" ? "Gerando PDF…" : "Imprimir prova A4"}
            </button>
            <button type="button" onClick={() => imprimirProva("vertical-video")} disabled={!!imprimindo}
              className="inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-center text-xs font-semibold leading-tight disabled:opacity-60">
              {imprimindo === "vertical-video" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />}
              {imprimindo === "vertical-video" ? "Gerando PDF…" : "Prova vertical p/ vídeo"}
            </button>
          </>
        )}
      </div>
      {avisoPdf && <p className="text-xs font-bold text-success">{avisoPdf}</p>}
      {linkGerado && linkCopiado && (
        <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-700 dark:text-emerald-300">
          ✅ Link copiado — é só colar e mandar no individual.
        </p>
      )}
      {linkGerado && copiaFalhou && (
        <div role="alert" className="space-y-2 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3">
          <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
            ⚠️ O navegador não deixou copiar sozinho. Toque em Copiar:
          </p>
          <div className="flex min-w-0 gap-2">
            <input
              value={linkGerado}
              readOnly
              onFocus={(e) => e.target.select()}
              aria-label="Link do pré-teste"
              className="min-w-0 flex-1 rounded-lg border bg-background px-2 py-2 text-xs"
            />
            <button type="button" onClick={copiarLinkGerado}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg gradient-primary px-3 py-2 text-xs font-semibold text-primary-foreground">
              <Copy className="h-3.5 w-3.5" /> Copiar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
