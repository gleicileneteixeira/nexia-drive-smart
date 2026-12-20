import { useCallback, useEffect, useMemo, useState } from "react";
import { fmtBRL, liquidoRepasseCentavos, taxaEnvioPixCentavos } from "@/lib/parcerias";
import {
  adminListarParcerias, adminSalvarParceria, adminAlternarParceria,
  adminMarcarRepassePago, adminAprovarPixAutomaticoParcerias, adminEnviarRepasseParceria,
} from "@/lib/parcerias.functions";

// Super Admin — Parcerias (dados reais do servidor).
// Quem manda o Pix é o sistema, via Efí, só depois da venda confirmada.
// Taxa de envio (1,19%, mín. R$ 0,50) descontada do repasse:
// Yasmim R$ 5,00 brutos -> recebe R$ 4,50.
// Pix automático DESLIGADO: aprovação dela aqui + variável no servidor.

type Parceria = {
  id: string; nome: string; chavePix: string; chavePixTipo: string;
  tipoValor: "percentual" | "fixo"; percentual: number | null;
  valorFixoCentavos: number | null; escopo: "todas" | "link";
  codigoLink: string; ativa: boolean;
};
type Venda = {
  id: string; parceriaId: string; data: string; valorPagoCentavos: number;
  brutoCentavos: number; taxaCentavos: number; liquidoCentavos: number;
  status: string; origem: string | null; erroEnvio: string | null;
};

const ROTULO_STATUS: Record<string, string> = {
  aguardando_confirmacao: "Aguardando confirmação",
  a_pagar: "A pagar", paga: "Paga", cancelada: "Cancelada",
  sem_chave_pix: "Sem chave Pix",
};

const formVazio = {
  id: undefined as string | undefined, nome: "", chavePix: "", chavePixTipo: "telefone",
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

  const salvar = async () => {
    setSalvando(true); setErro(""); setAviso("");
    try {
      await adminSalvarParceria({ data: {
        id: form.id, nome: form.nome, chavePix: form.chavePix,
        chavePixTipo: form.chavePixTipo as any, tipoValor: form.tipoValor,
        percentual: form.tipoValor === "percentual" ? parseFloat(form.percentual.replace(",", ".")) : null,
        valorFixoCentavos: form.tipoValor === "fixo"
          ? Math.round(parseFloat(form.valorFixo.replace(",", ".")) * 100) : null,
        escopo: form.escopo, codigoLink: form.codigoLink,
      } });
      setForm({ ...formVazio });
      setAviso("Parceria salva.");
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally { setSalvando(false); }
  };

  const editar = (p: Parceria) => setForm({
    id: p.id, nome: p.nome, chavePix: p.chavePix, chavePixTipo: p.chavePixTipo,
    tipoValor: p.tipoValor,
    percentual: p.percentual != null ? String(p.percentual).replace(".", ",") : "",
    valorFixo: p.valorFixoCentavos != null ? (p.valorFixoCentavos / 100).toFixed(2).replace(".", ",") : "",
    escopo: p.escopo, codigoLink: p.codigoLink,
  });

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

      <div className="rounded-2xl border p-4 space-y-2">
        <strong>Pix automático: {automaticoPronto ? "LIGADO" : "DESLIGADO"}</strong>
        <p className="text-sm text-muted-foreground">
          Vendeu e a Efí confirmou, o repasse fica <strong>a pagar</strong> aqui.
          Para o sistema enviar sozinho precisa das duas travas: sua aprovação aqui
          ({aprovado ? "aprovado ✅" : "não aprovado"}) e a variável no servidor
          ({variavelLigada ? "ligada ✅" : "desligada"}). Sem as duas, nada sai sozinho —
          você paga manual no Pix do parceiro e marca paga.
        </p>
        <button className="rounded-full border px-3 h-8 text-sm font-semibold" onClick={async () => {
          try {
            const r = await adminAprovarPixAutomaticoParcerias({ data: { aprovado: !aprovado } });
            setAprovado(r.pixAutomaticoAprovado);
            setAviso(r.pixAutomaticoAprovado
              ? "Aprovado por você. Ainda falta a variável no servidor para enviar."
              : "Aprovação retirada: automático desligado.");
          } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível alterar."); }
        }}>{aprovado ? "Retirar minha aprovação" : "Aprovo ligar o Pix automático"}</button>
      </div>

      {erro && <p className="text-sm font-semibold">⚠️ {erro}</p>}
      {aviso && <p className="text-sm font-semibold">✅ {aviso}</p>}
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
                <input className="mt-1 w-full rounded-xl border bg-transparent px-3 h-10" value={form.valorFixo}
                  onChange={(e) => setForm({ ...form, valorFixo: e.target.value })} placeholder="5,00" /></label>
            : <label className="text-sm">Porcentagem (%)
                <input className="mt-1 w-full rounded-xl border bg-transparent px-3 h-10" value={form.percentual}
                  onChange={(e) => setForm({ ...form, percentual: e.target.value })} placeholder="10" /></label>}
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
        <p className="text-xs text-muted-foreground">
          Exemplo: venda de {fmtBRL(2990)} com repasse de {fmtBRL(500)} → taxa {fmtBRL(taxaEnvioPixCentavos(500))},
          parceiro recebe <strong>{fmtBRL(liquidoRepasseCentavos(500))}</strong>.
        </p>
        <div className="flex gap-2">
          <button className="rounded-full bg-primary px-4 h-9 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar parceria"}</button>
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
        {vendas.length === 0
          ? <p className="text-sm text-muted-foreground">Nenhum repasse ainda.</p>
          : vendas.map((v) => (
            <div key={v.id} className="flex flex-wrap items-center gap-2 text-sm border-t py-2">
              <span><strong>{nomeParceria(v.parceriaId)}</strong> · {new Date(v.data).toLocaleDateString("pt-BR")} ·
                venda {fmtBRL(v.valorPagoCentavos)} · repasse {fmtBRL(v.brutoCentavos)} − taxa {fmtBRL(v.taxaCentavos)} =
                recebe <strong>{fmtBRL(v.liquidoCentavos)}</strong>{v.origem ? ` · ${v.origem}` : ""}</span>
              <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">{ROTULO_STATUS[v.status] ?? v.status}</span>
              {v.erroEnvio && <span className="text-xs font-semibold">⚠️ {v.erroEnvio}</span>}
              {v.status === "a_pagar" && automaticoPronto && (
                <button className="rounded-full bg-primary px-3 h-8 text-xs font-semibold text-primary-foreground" onClick={async () => {
                  try { await adminEnviarRepasseParceria({ data: { vendaId: v.id } }); setAviso("Pix enviado e confirmado."); await carregar(); }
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
