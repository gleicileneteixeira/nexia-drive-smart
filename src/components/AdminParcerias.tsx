import { useCallback, useEffect, useMemo, useState } from "react";
import {
  fmtBRL, liquidoRepasseCentavos, taxaEnvioPixCentavos, valorRepasseCentavos,
} from "@/lib/parcerias";
import {
  adminListarParcerias, adminSalvarParceria, adminAlternarParceria,
  adminMarcarRepassePago, adminAprovarPixAutomaticoParcerias, adminEnviarRepasseParceria,
  adminConsultarRepasseParceria, adminReenviarMensagemRepasse, adminRelatorioParcerias,
} from "@/lib/parcerias.functions";

// Super Admin — Parcerias (dados reais do servidor).
// Quem manda o Pix é o sistema, via Efí, só depois da venda confirmada.
// Taxa de envio (1,19%, mín. R$ 0,50) descontada do repasse:
// Yasmim R$ 5,00 brutos -> recebe R$ 4,50.
// Pix automático DESLIGADO: aprovação dela aqui + variável no servidor.

type Parceria = {
  id: string; nome: string; celular: string; chavePix: string; chavePixTipo: string;
  tipoValor: "percentual" | "fixo"; percentual: number | null;
  valorFixoCentavos: number | null; escopo: "todas" | "link";
  codigoLink: string; ativa: boolean; criadaEm?: string | null;
};
type Venda = {
  id: string; parceriaId: string; data: string; valorPagoCentavos: number;
  brutoCentavos: number; taxaCentavos: number; liquidoCentavos: number;
  status: string; origem: string | null; erroEnvio: string | null;
  envioId?: string | null; efiStatus?: string | null; efiConsultadoEm?: string | null;
  mensagemStatus?: string | null; mensagemErro?: string | null; mensagemEnviadaEm?: string | null;
  pagoEm?: string | null;
};

const ROTULO_STATUS: Record<string, string> = {
  aguardando_confirmacao: "Aguardando confirmação",
  a_pagar: "A pagar", paga: "Paga", cancelada: "Cancelada",
  sem_chave_pix: "Sem chave Pix",
};

const VALOR_BASE_PREVIA_CENTAVOS = 2990; // produto/valor base da prévia: R$ 29,90

function parseNumero(texto: string): number {
  const limpo = texto.trim().replace(/\s/g, "");
  if (!limpo) return NaN;
  return Number(limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo);
}

const fmtPct = (valor: number) =>
  `${valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

const formVazio = {
  id: undefined as string | undefined, nome: "", celular: "", chavePix: "", chavePixTipo: "telefone",
  tipoValor: "fixo" as "percentual" | "fixo", percentual: "", valorFixo: "5,00",
  escopo: "todas" as "todas" | "link", codigoLink: "",
};

export function AdminParcerias() {
  const [parcerias, setParcerias] = useState<Parceria[]>([]);
  const [vendas, setVendas] = useState<Venda[]>([]);
  const [aprovado, setAprovado] = useState(false);
  const [variavelLigada, setVariavelLigada] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [form, setForm] = useState({ ...formVazio });
  const [salvando, setSalvando] = useState(false);
  const hojeISO = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const [relInicio, setRelInicio] = useState(`${hojeISO.slice(0, 8)}01`);
  const [relFim, setRelFim] = useState(hojeISO);
  const [relParceiro, setRelParceiro] = useState("");
  const [baixandoRelatorio, setBaixandoRelatorio] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const r = await adminListarParcerias();
      setParcerias(r.parcerias as Parceria[]);
      setVendas(r.vendas as Venda[]);
      setAprovado(r.pixAutomaticoAprovado);
      setVariavelLigada(r.pixAutomaticoVariavelLigada);
      setErro("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar as parcerias.");
    } finally { setCarregando(false); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const aPagar = useMemo(
    () => vendas.filter((v) => v.status === "a_pagar").reduce((s, v) => s + v.liquidoCentavos, 0),
    [vendas]);
  const nomeParceria = (id: string) => parcerias.find((p) => p.id === id)?.nome ?? "Parceiro";
  const automaticoPronto = aprovado && variavelLigada;

  // Prévia viva embaixo do produto/valor base. Usa a MESMA conta do
  // servidor (valorRepasseCentavos), então o que ela vê ao digitar é o
  // que o repasse calcula: % sobre o valor pago ou fixo, menos a taxa
  // de envio do Pix. Ex.: 15% de R$ 29,90 = R$ 4,49 brutos, antes da taxa.
  const previa = useMemo(() => {
    const percentual = parseNumero(form.percentual);
    const valorFixo = parseNumero(form.valorFixo);
    const valido = form.tipoValor === "percentual"
      ? Number.isFinite(percentual) && percentual > 0 && percentual <= 100
      : Number.isFinite(valorFixo) && valorFixo > 0;
    if (!valido) return null;
    const brutoCentavos = valorRepasseCentavos({
      nome: form.nome, chavePix: form.chavePix, tipoValor: form.tipoValor,
      percentual: form.tipoValor === "percentual" ? percentual : undefined,
      valorFixoCentavos: form.tipoValor === "fixo" ? Math.round(valorFixo * 100) : undefined,
      escopo: form.escopo, codigoLink: form.codigoLink, ativa: true,
    }, VALOR_BASE_PREVIA_CENTAVOS);
    return {
      percentual,
      valorFixoCentavos: Math.round(valorFixo * 100),
      percentualEquivalente: (brutoCentavos / VALOR_BASE_PREVIA_CENTAVOS) * 100,
      brutoCentavos,
      taxaCentavos: taxaEnvioPixCentavos(brutoCentavos),
      liquidoCentavos: liquidoRepasseCentavos(brutoCentavos),
      fixoLimitado: form.tipoValor === "fixo"
        && Math.round(valorFixo * 100) > VALOR_BASE_PREVIA_CENTAVOS,
    };
  }, [form]);

  const salvar = async () => {
    setErro(""); setAviso("");
    if (form.nome.trim().length < 2) { setErro("Não salvou: informe o nome do parceiro."); return; }
    if (form.tipoValor === "percentual" && !(parseNumero(form.percentual) > 0 && parseNumero(form.percentual) <= 100)) {
      setErro("Não salvou: porcentagem precisa ser maior que 0 e até 100."); return;
    }
    if (form.tipoValor === "fixo" && !(parseNumero(form.valorFixo) > 0)) {
      setErro("Não salvou: informe o valor fixo por venda."); return;
    }
    if (form.escopo === "link" && !form.codigoLink.trim()) {
      setErro("Não salvou: informe o código do link do parceiro."); return;
    }
    setSalvando(true);
    try {
      const r: any = await adminSalvarParceria({ data: {
        id: form.id, nome: form.nome, celular: form.celular, chavePix: form.chavePix,
        chavePixTipo: form.chavePixTipo as any, tipoValor: form.tipoValor,
        percentual: form.tipoValor === "percentual" ? parseNumero(form.percentual) : null,
        valorFixoCentavos: form.tipoValor === "fixo"
          ? Math.round(parseNumero(form.valorFixo) * 100) : null,
        escopo: form.escopo, codigoLink: form.codigoLink,
      } });
      setForm({ ...formVazio });
      setAviso(r?.aviso ?? "Parceria salva e confirmada no banco.");
      await carregar();
    } catch (e) {
      setErro(`Não salvou: ${e instanceof Error ? e.message : "erro desconhecido"}. Confira e tente de novo — o formulário ficou preenchido.`);
    } finally { setSalvando(false); }
  };

  const editar = (p: Parceria) => setForm({
    id: p.id, nome: p.nome, celular: p.celular ?? "", chavePix: p.chavePix, chavePixTipo: p.chavePixTipo,
    tipoValor: p.tipoValor,
    percentual: p.percentual != null ? String(p.percentual).replace(".", ",") : "",
    valorFixo: p.valorFixoCentavos != null ? (p.valorFixoCentavos / 100).toFixed(2).replace(".", ",") : "",
    escopo: p.escopo, codigoLink: p.codigoLink,
  });


  const baixarRelatorio = async () => {
    setBaixandoRelatorio(true); setErro(""); setAviso("");
    try {
      const r: any = await adminRelatorioParcerias({ data: {
        inicio: relInicio, fim: relFim,
        ...(relParceiro ? { parceriaId: relParceiro } : {}),
      } });
      const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const linhas = r.linhas as any[];
      const total = (campo: string) => linhas.reduce((soma, l) => soma + (l[campo] ?? 0), 0);
      const csv = [
        ["Data da venda", "Parceiro", "Valor da venda", "Repasse bruto", "Taxa envio Pix", "Recebe líquido", "Status", "Origem", "Pago em", "Id envio Efí", "Status Efí", "Mensagem parceiro", "Erro"].join(";"),
        ...linhas.map((l) => [
          new Date(l.data).toLocaleString("pt-BR"), l.parceiro,
          (l.valorPagoCentavos / 100).toFixed(2).replace(".", ","),
          (l.brutoCentavos / 100).toFixed(2).replace(".", ","),
          (l.taxaCentavos / 100).toFixed(2).replace(".", ","),
          (l.liquidoCentavos / 100).toFixed(2).replace(".", ","),
          ROTULO_STATUS[l.status] ?? l.status, l.origem,
          l.pagoEm ? new Date(l.pagoEm).toLocaleString("pt-BR") : "",
          l.envioId, l.efiStatus, l.mensagemStatus, l.erro,
        ].map(esc).join(";")),
        ["TOTAL", "", (total("valorPagoCentavos") / 100).toFixed(2).replace(".", ","),
          (total("brutoCentavos") / 100).toFixed(2).replace(".", ","),
          (total("taxaCentavos") / 100).toFixed(2).replace(".", ","),
          (total("liquidoCentavos") / 100).toFixed(2).replace(".", ","), "", "", "", "", "", "", ""].map(esc).join(";"),
      ].join("\n");
      const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url; a.download = `relatorio-parcerias-${relInicio}-a-${relFim}.csv`; a.click();
      URL.revokeObjectURL(url);
      setAviso(`Relatório baixado: ${linhas.length} repasse(s) de ${relInicio} a ${relFim}.`);
    } catch (e) {
      setErro(`Relatório não baixou: ${e instanceof Error ? e.message : "erro desconhecido"}`);
    } finally { setBaixandoRelatorio(false); }
  };

  return (
    <section className="space-y-4">
      <header>
        <h2 className="font-display text-xl font-bold">Parcerias 🤝</h2>
        <p className="text-sm text-muted-foreground">
          Parceiro recebe <strong>porcentagem ou valor fixo</strong> de <strong>todas as vendas</strong> ou
          só das vendas do link dele. Só venda da plataforma gera repasse — depósito de outra
          coisa na conta não entra. A taxa de envio do Pix (1,19%, mínimo {fmtBRL(50)}) é
          descontada do repasse: <strong>{fmtBRL(500)} brutos → recebe {fmtBRL(liquidoRepasseCentavos(500))}</strong>.
        </p>
      </header>

      <div className="rounded-2xl border-2 border-pink-400 bg-pink-50/70 p-3 space-y-2 shadow-sm dark:bg-pink-950/30">
        <strong className="text-base">Pix automático: {automaticoPronto ? "LIGADO" : "DESLIGADO"}</strong>
        <p className="text-sm text-muted-foreground">
          Vendeu e a Efí confirmou, o repasse fica <strong>a pagar</strong> aqui.
          Para o sistema enviar sozinho precisa das duas travas: sua aprovação aqui
          ({aprovado ? "aprovado ✅" : "não aprovado"}) e a variável no servidor
          ({variavelLigada ? "ligada ✅" : "desligada"}). Sem as duas, nada sai sozinho —
          você paga manual no Pix do parceiro e marca paga.
        </p>
        <button className="rounded-full bg-pink-600 px-4 h-9 text-sm font-black text-white shadow-sm" onClick={async () => {
          try {
            const r = await adminAprovarPixAutomaticoParcerias({ data: { aprovado: !aprovado } });
            setAprovado(r.pixAutomaticoAprovado);
            setAviso(r.pixAutomaticoAprovado
              ? "Aprovado por você. Ainda falta a variável no servidor para enviar."
              : "Aprovação retirada: automático desligado.");
          } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível alterar."); }
        }}>{aprovado ? "Retirar minha aprovação" : "Aprovo ligar o Pix automático"}</button>
      </div>

      {erro && <div role="alert" className="rounded-2xl border border-red-400 bg-red-50 p-3 text-sm font-bold text-red-800 dark:bg-red-950/40 dark:text-red-200">⚠️ {erro}</div>}
      {aviso && <div className="rounded-2xl border border-emerald-400 bg-emerald-50 p-3 text-sm font-bold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">✅ {aviso}</div>}
      {carregando && <p className="text-sm text-muted-foreground">Carregando parcerias…</p>}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border p-4"><p className="text-xs text-muted-foreground">Parcerias</p><p className="text-2xl font-bold">{parcerias.length}</p></div>
        <div className="rounded-2xl border p-4"><p className="text-xs text-muted-foreground">Repasses confirmados</p><p className="text-2xl font-bold">{vendas.filter((v) => ["a_pagar", "paga"].includes(v.status)).length}</p></div>
        <div className="rounded-2xl border p-4"><p className="text-xs text-muted-foreground">A pagar (líquido)</p><p className="text-2xl font-bold">{fmtBRL(aPagar)}</p></div>
      </div>

      <div className="rounded-2xl border p-4 space-y-3">
        <h3 className="font-bold">{form.id ? "Editar parceria" : "Cadastrar parceiro"}</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">Nome
            <input className="mt-1 w-full rounded-xl border bg-transparent px-3 h-10" value={form.nome}
              onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Yasmim" /></label>
          <label className="text-sm">Celular / WhatsApp do parceiro
            <input inputMode="tel" className="mt-1 w-full rounded-xl border bg-transparent px-3 h-10" value={form.celular}
              onChange={(e) => setForm({ ...form, celular: e.target.value })} placeholder="Ex.: 31 99999-9999" /></label>
          <label className="text-sm">Chave Pix (qualquer conta/banco)
            <input className="mt-1 w-full rounded-xl border bg-transparent px-3 h-10" value={form.chavePix}
              onChange={(e) => setForm({ ...form, chavePix: e.target.value })} placeholder="Cole a chave Pix dele" /></label>
          <label className="text-sm">Tipo da chave
            <select className="mt-1 w-full rounded-xl border bg-transparent px-3 h-10" value={form.chavePixTipo}
              onChange={(e) => setForm({ ...form, chavePixTipo: e.target.value })}>
              <option value="telefone">Telefone</option><option value="cpf">CPF</option>
              <option value="cnpj">CNPJ</option><option value="email">E-mail</option>
              <option value="aleatoria">Aleatória</option>
            </select></label>
          <label className="text-sm">Como ele ganha
            <select className="mt-1 w-full rounded-xl border bg-transparent px-3 h-10" value={form.tipoValor}
              onChange={(e) => setForm({ ...form, tipoValor: e.target.value as any })}>
              <option value="fixo">Valor fixo por venda</option>
              <option value="percentual">Porcentagem da venda</option>
            </select></label>
          {form.tipoValor === "fixo"
            ? <label className="text-sm">Valor fixo (R$)
                <input inputMode="decimal" className="mt-1 w-full rounded-xl border bg-transparent px-3 h-10" value={form.valorFixo}
                  onChange={(e) => setForm({ ...form, valorFixo: e.target.value })} placeholder="5,00" /></label>
            : <label className="text-sm">Porcentagem (%)
                <input inputMode="decimal" className="mt-1 w-full rounded-xl border bg-transparent px-3 h-10" value={form.percentual}
                  onChange={(e) => setForm({ ...form, percentual: e.target.value })} placeholder="15" /></label>}

          <div aria-live="polite"
            className="rounded-2xl border border-pink-300/70 bg-pink-50 p-3 text-sm dark:border-pink-400/40 dark:bg-pink-950/30 sm:col-span-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <strong>👀 Prévia do cálculo</strong>
              <span>Produto / valor base: <strong>{fmtBRL(VALOR_BASE_PREVIA_CENTAVOS)}</strong></span>
            </div>
            {previa ? (
              <div className="mt-2 space-y-1">
                <p>
                  {form.tipoValor === "percentual"
                    ? <><strong>{fmtPct(previa.percentual)}</strong> de {fmtBRL(VALOR_BASE_PREVIA_CENTAVOS)}</>
                    : <><strong>{fmtBRL(previa.valorFixoCentavos)} fixos</strong>
                        {" "}(equivalem a {fmtPct(previa.percentualEquivalente)} de {fmtBRL(VALOR_BASE_PREVIA_CENTAVOS)})</>}
                  {" "}= <strong>{fmtBRL(previa.brutoCentavos)} brutos</strong>, antes da taxa.
                </p>
                <p className="text-muted-foreground">
                  Taxa de envio do Pix: −{fmtBRL(previa.taxaCentavos)}
                </p>
                <p className="text-base">
                  Parceiro recebe líquido:{" "}
                  <strong className="text-emerald-700 dark:text-emerald-300">
                    {fmtBRL(previa.liquidoCentavos)}
                  </strong>
                </p>
                {previa.fixoLimitado && (
                  <p className="font-semibold">⚠️ O fixo passa do valor desta venda; o repasse fica limitado ao que entrou.</p>
                )}
              </div>
            ) : (
              <p className="mt-2 text-muted-foreground">
                {form.tipoValor === "percentual"
                  ? "Digite uma porcentagem de 0 a 100 para ver quanto ele recebe."
                  : "Digite o valor fixo para ver quanto ele recebe."}
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Na venda real, a porcentagem é sobre o valor realmente pago; se o valor for outro, a conta refaz sozinha.
            </p>
          </div>

          <label className="text-sm">Vale para
            <select className="mt-1 w-full rounded-xl border bg-transparent px-3 h-10" value={form.escopo}
              onChange={(e) => setForm({ ...form, escopo: e.target.value as any })}>
              <option value="todas">Todas as vendas</option>
              <option value="link">Só vendas do link dele</option>
            </select></label>
          {form.escopo === "link" && (
            <label className="text-sm">Código do link (?ref=)
              <input className="mt-1 w-full rounded-xl border bg-transparent px-3 h-10" value={form.codigoLink}
                onChange={(e) => setForm({ ...form, codigoLink: e.target.value })} placeholder="codigo-do-parceiro" /></label>
          )}
        </div>
        <div className="flex gap-2">
          <button className="rounded-full bg-primary px-4 h-9 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar parceria"}</button>
        {erro && <div role="alert" className="rounded-2xl border border-red-400 bg-red-50 p-3 text-sm font-bold text-red-800 dark:bg-red-950/40 dark:text-red-200">⚠️ {erro}</div>}
          {form.id && <button className="rounded-full border px-4 h-9 text-sm" onClick={() => setForm({ ...formVazio })}>Cancelar edição</button>}
        </div>
      </div>

      <div className="rounded-2xl border p-4 space-y-3">
        <h3 className="font-bold">Parceiros cadastrados</h3>
        {parcerias.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 text-sm border-t pt-2">
            <strong>{p.nome}</strong>
            <span>{p.tipoValor === "fixo" ? `${fmtBRL(p.valorFixoCentavos ?? 0)} fixos` : `${p.percentual ?? 0}%`}</span>
            <span className="text-muted-foreground">{p.escopo === "todas" ? "todas as vendas" : `só do link ?ref=${p.codigoLink}`}</span>
            <span className="text-muted-foreground">desde {p.criadaEm ? new Date(p.criadaEm).toLocaleDateString("pt-BR") : "data não registrada"}</span>
            <span>Celular: {p.celular || "não cadastrado"}</span>
            <span>Pix: <code className="break-all">{p.chavePix || "não cadastrada"}</code></span>
            {!p.ativa && <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">Desativada</span>}
            <button className="rounded-full border px-3 h-8" onClick={() => editar(p)}>Editar</button>
            <button className="rounded-full border px-3 h-8" onClick={async () => {
              try { await adminAlternarParceria({ data: { id: p.id, ativa: !p.ativa } }); await carregar(); }
              catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível alterar."); }
            }}>{p.ativa ? "Desativar" : "Ativar"}</button>
          </div>
        ))}
        {!carregando && parcerias.length === 0 && (
          <p className="text-sm text-muted-foreground">Nenhum parceiro ainda. Cadastre a Yasmim acima: {fmtBRL(500)} fixos, todas as vendas, com a chave Pix dela.</p>
        )}
      </div>

      <div className="rounded-2xl border p-4">
        <h3 className="font-bold mb-2">Repasses por venda</h3>
        <div className="mb-3 grid gap-2 rounded-2xl border p-3 sm:grid-cols-4">
          <label className="text-sm">Relatório de
            <input type="date" className="mt-1 w-full rounded-xl border bg-transparent px-3 h-10" value={relInicio}
              onChange={(e) => setRelInicio(e.target.value)} /></label>
          <label className="text-sm">até
            <input type="date" className="mt-1 w-full rounded-xl border bg-transparent px-3 h-10" value={relFim}
              onChange={(e) => setRelFim(e.target.value)} /></label>
          <label className="text-sm">Parceiro
            <select className="mt-1 w-full rounded-xl border bg-transparent px-3 h-10" value={relParceiro}
              onChange={(e) => setRelParceiro(e.target.value)}>
              <option value="">Todos</option>
              {parcerias.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select></label>
          <button className="self-end rounded-full bg-primary px-4 h-10 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            disabled={baixandoRelatorio} onClick={baixarRelatorio}>
            {baixandoRelatorio ? "Gerando…" : "⬇️ Baixar relatório"}
          </button>
        </div>
        {vendas.length === 0
          ? <p className="text-sm text-muted-foreground">Nenhum repasse ainda.</p>
          : vendas.map((v) => (
            <div key={v.id} className="flex flex-wrap items-center gap-2 text-sm border-t py-2">
              <span><strong>{nomeParceria(v.parceriaId)}</strong> · {new Date(v.data).toLocaleDateString("pt-BR")} ·
                venda {fmtBRL(v.valorPagoCentavos)} · repasse {fmtBRL(v.brutoCentavos)} − taxa {fmtBRL(v.taxaCentavos)} =
                recebe <strong>{fmtBRL(v.liquidoCentavos)}</strong>{v.origem ? ` · ${v.origem}` : ""}</span>
              <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">{ROTULO_STATUS[v.status] ?? v.status}</span>
              {v.efiStatus && <span className="text-xs text-muted-foreground">Efí: {v.efiStatus}</span>}
              {v.mensagemStatus && <span className="text-xs text-muted-foreground">Mensagem: {v.mensagemStatus}</span>}
              {v.erroEnvio && <span className="text-xs font-bold text-red-700 dark:text-red-300">⚠️ {v.erroEnvio}</span>}
              {v.mensagemErro && <span className="text-xs font-bold text-red-700 dark:text-red-300">⚠️ Mensagem: {v.mensagemErro}</span>}
              {v.status === "a_pagar" && (
                <button className="rounded-full border px-3 h-8 text-xs font-semibold" onClick={async () => {
                  try {
                    const r: any = await adminConsultarRepasseParceria({ data: { vendaId: v.id } });
                    setAviso(r.mensagem === "enviada"
                      ? "Efí confirmou REALIZADO, repasse pago e mensagem enviada ao parceiro."
                      : `Efí confirmou REALIZADO e repasse pago. Mensagem: ${r.mensagemErro ?? r.mensagem ?? "não enviada"}.`);
                    await carregar();
                  } catch (e) { setErro(e instanceof Error ? e.message : "Consulta Efí falhou."); await carregar(); }
                }}>Consultar Efí</button>
              )}
              {v.status === "paga" && v.mensagemStatus !== "enviada" && (
                <button className="rounded-full border px-3 h-8 text-xs font-semibold" onClick={async () => {
                  try { await adminReenviarMensagemRepasse({ data: { vendaId: v.id } }); setAviso("Mensagem enviada ao celular do parceiro."); await carregar(); }
                  catch (e) { setErro(e instanceof Error ? e.message : "Mensagem não enviada."); await carregar(); }
                }}>Enviar mensagem ao parceiro</button>
              )}
              {v.status === "a_pagar" && automaticoPronto && (
                <button className="rounded-full bg-primary px-3 h-8 text-xs font-semibold text-primary-foreground" onClick={async () => {
                  try {
                    const r: any = await adminEnviarRepasseParceria({ data: { vendaId: v.id } });
                    setAviso(r.mensagem === "enviada"
                      ? "Efí confirmou REALIZADO, Pix pago e mensagem enviada ao parceiro."
                      : `Efí confirmou REALIZADO e Pix pago. Mensagem: ${r.mensagemErro ?? r.mensagem ?? "não enviada"}.`);
                    await carregar();
                  }
                  catch (e) { setErro(e instanceof Error ? e.message : "Falha no envio."); await carregar(); }
                }}>Enviar Pix agora</button>
              )}
              {v.status === "a_pagar" && (
                <button className="rounded-full border px-3 h-8 text-xs font-semibold" onClick={async () => {
                  try { await adminMarcarRepassePago({ data: { vendaId: v.id } }); await carregar(); }
                  catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível marcar paga."); }
                }}>Paguei no Pix dele — marcar paga</button>
              )}
            </div>
          ))}
      </div>
    </section>
  );
}
