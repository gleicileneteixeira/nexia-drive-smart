import { useMemo, useState } from "react";
import { COMISSAO_PCT, VALOR_BASE_CENTAVOS, comissaoCentavos, fmtBRL, gerarCodigo, linkAfiliada } from "@/lib/afiliadas";

// Painel de afiliadas (super admin). Pagamento automático nasce DESLIGADO:
// ligar exige aprovação explícita dela aqui + variável no servidor.
type Afiliada = { nome: string; codigo: string; chavePix: string; ativa: boolean };
type Venda = { afiliada: string; compradora: string; valorCentavos: number; status: string };

export function AdminAfiliadas() {
  const [automatico, setAutomatico] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [nome, setNome] = useState("");
  const [chavePix, setChavePix] = useState("");
  const [afiliadas, setAfiliadas] = useState<Afiliada[]>([]);
  const [vendas] = useState<Venda[]>([]); // vem do servidor quando ligar
  const origem = typeof window !== "undefined" ? window.location.origin : "";
  const totais = useMemo(() => ({
    vendas: vendas.length,
    comissoes: vendas.reduce((s, v) => s + comissaoCentavos(v.valorCentavos), 0),
  }), [vendas]);

  const adicionar = () => {
    if (!nome.trim() || !chavePix.trim()) return;
    const codigo = gerarCodigo(nome, Math.random().toString(36).slice(2, 8));
    setAfiliadas((a) => [...a, { nome: nome.trim(), codigo, chavePix: chavePix.trim(), ativa: true }]);
    setNome(""); setChavePix("");
  };

  return (
    <section className="space-y-4">
      <header>
        <h2 className="font-display text-xl font-bold">Afiliadas 💸</h2>
        <p className="text-sm text-muted-foreground">
          Comissão de <strong>{COMISSAO_PCT}% sobre o valor realmente pago</strong> — no kit de {fmtBRL(VALOR_BASE_CENTAVOS)} são{" "}
          <strong>{fmtBRL(comissaoCentavos(VALOR_BASE_CENTAVOS))}</strong> por venda; fora da janela, 15% do valor da oferta.
          Link vale <strong>30 dias</strong>; clicar em suporte não rouba a comissão.
        </p>
      </header>

      <div className="rounded-2xl border p-4 flex flex-wrap items-center gap-3">
        <strong>Pix automático: {automatico ? "LIGADO" : "DESLIGADO"}</strong>
        <span className="text-sm text-muted-foreground">Só paga após a Efí confirmar a compra. Auto-compra, reembolso e duplicidade são bloqueados.</span>
        {!automatico && !confirmando && (
          <button className="rounded-full bg-primary px-4 h-9 text-sm font-semibold text-primary-foreground" onClick={() => setConfirmando(true)}>
            Aprovar e ligar
          </button>
        )}
        {!automatico && confirmando && (
          <>
            <span className="text-sm font-semibold">Tem certeza? Comissão passa a sair sozinha por Pix.</span>
            <button className="rounded-full bg-primary px-4 h-9 text-sm font-semibold text-primary-foreground"
              onClick={() => { setAutomatico(true); setConfirmando(false); }}>Sim, aprovo ligar</button>
            <button className="rounded-full border px-4 h-9 text-sm" onClick={() => setConfirmando(false)}>Cancelar</button>
          </>
        )}
        {automatico && (
          <button className="rounded-full border px-4 h-9 text-sm" onClick={() => setAutomatico(false)}>Desligar</button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border p-4"><p className="text-xs text-muted-foreground">Afiliadas</p><p className="text-2xl font-bold">{afiliadas.length}</p></div>
        <div className="rounded-2xl border p-4"><p className="text-xs text-muted-foreground">Vendas pelo link</p><p className="text-2xl font-bold">{totais.vendas}</p></div>
        <div className="rounded-2xl border p-4"><p className="text-xs text-muted-foreground">Comissões</p><p className="text-2xl font-bold">{fmtBRL(totais.comissoes)}</p></div>
      </div>

      <div className="rounded-2xl border p-4 space-y-3">
        <h3 className="font-bold">Nova afiliada</h3>
        <div className="flex flex-wrap gap-2">
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome dela" className="h-10 rounded-xl border px-3 bg-transparent" />
          <input value={chavePix} onChange={(e) => setChavePix(e.target.value)} placeholder="Chave Pix (qualquer conta)" className="h-10 rounded-xl border px-3 bg-transparent flex-1 min-w-52" />
          <button onClick={adicionar} className="rounded-full bg-primary px-4 h-10 text-sm font-semibold text-primary-foreground">Criar link</button>
        </div>
        {afiliadas.map((a) => (
          <div key={a.codigo} className="flex flex-wrap items-center gap-2 text-sm border-t pt-2">
            <strong>{a.nome}</strong>
            <code className="break-all">{linkAfiliada(origem, a.codigo)}</code>
            <button className="rounded-full border px-3 h-8" onClick={() => navigator.clipboard?.writeText(linkAfiliada(origem, a.codigo))}>Copiar link</button>
            <button className="rounded-full border px-3 h-8" onClick={() =>
              setAfiliadas((xs) => xs.map((x) => x.codigo === a.codigo ? { ...x, ativa: !x.ativa } : x))}>
              {a.ativa ? "Desativar" : "Ativar"}
            </button>
          </div>
        ))}
        {afiliadas.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma afiliada ainda. Crie a primeira e mande o link dela.</p>}
      </div>

      <div className="rounded-2xl border p-4">
        <h3 className="font-bold mb-2">Vendas e comissões</h3>
        {vendas.length === 0
          ? <p className="text-sm text-muted-foreground">Nenhuma venda pelo link ainda. Quando vender, aparece aqui: quem vendeu, valor pago, comissão de 15% e se o Pix já saiu.</p>
          : vendas.map((v, i) => (
            <p key={i} className="text-sm border-t py-2">{v.afiliada} · {v.compradora} · pagou {fmtBRL(v.valorCentavos)} · comissão {fmtBRL(comissaoCentavos(v.valorCentavos))} · {v.status}</p>
          ))}
      </div>
    </section>
  );
}
