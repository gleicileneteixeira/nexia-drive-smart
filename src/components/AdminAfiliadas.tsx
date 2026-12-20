import { useCallback, useEffect, useMemo, useState } from "react";
import {
  COMISSAO_PCT, ROTULO_STATUS_COMISSAO, VALOR_BASE_CENTAVOS,
  comissaoCentavos, fmtBRL, linkAfiliada, type StatusComissao,
} from "@/lib/afiliadas";
import {
  adminListarAfiliadas, adminAlternarAfiliada, adminMarcarComissaoPaga,
} from "@/lib/afiliadas.functions";

// Super Admin — Indique e ganhe (dados reais do servidor).
// Pix automático DESLIGADO: comissão confirmada fica "a receber";
// ela paga manual no Pix da afiliada e marca paga aqui.
type Afiliada = {
  id: string; nome: string; codigo: string; chavePix: string;
  ativa: boolean; aprovada: boolean; telefone: string; email: string;
};
type Venda = {
  id: string; afiliadaId: string; data: string; compradoraNome: string;
  valorPagoCentavos: number; comissaoCentavos: number; status: StatusComissao;
};

export function AdminAfiliadas() {
  const [afiliadas, setAfiliadas] = useState<Afiliada[]>([]);
  const [vendas, setVendas] = useState<Venda[]>([]);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const origem = typeof window !== "undefined" ? window.location.origin : "";

  const carregar = useCallback(async () => {
    try {
      const r = await adminListarAfiliadas();
      setAfiliadas(r.afiliadas as Afiliada[]);
      setVendas(r.vendas as Venda[]);
      setErro("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar as afiliadas.");
    } finally { setCarregando(false); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const aPagar = useMemo(
    () => vendas.filter((v) => v.status === "a_pagar")
      .reduce((s, v) => s + v.comissaoCentavos, 0), [vendas]);
  const nomeAfiliada = (id: string) => afiliadas.find((a) => a.id === id)?.nome ?? "Afiliada";

  return (
    <section className="space-y-4">
      <header>
        <h2 className="font-display text-xl font-bold">Indique e ganhe 💸</h2>
        <p className="text-sm text-muted-foreground">
          Comissão de <strong>{COMISSAO_PCT}% sobre o valor realmente pago</strong> — no kit de {fmtBRL(VALOR_BASE_CENTAVOS)} são{" "}
          <strong>{fmtBRL(comissaoCentavos(VALOR_BASE_CENTAVOS))}</strong> por venda; fora da janela, 15% do valor da oferta.
          Link vale <strong>30 dias</strong>; clicar em suporte não rouba a comissão.
        </p>
      </header>

      <div className="rounded-2xl border p-4">
        <strong>Pix automático: DESLIGADO</strong>
        <p className="text-sm text-muted-foreground">
          Vendeu e a Efí confirmou, a comissão fica <strong>a receber</strong> aqui e no painel dela.
          Você paga manual no Pix dela e clica em “Marcar paga”. Ligar o automático exige liberar
          “enviar Pix” na Efí e sua aprovação — nada sai sozinho por enquanto.
        </p>
      </div>

      {erro && <p className="text-sm font-semibold">⚠️ {erro}</p>}
      {carregando && <p className="text-sm text-muted-foreground">Carregando afiliadas…</p>}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border p-4"><p className="text-xs text-muted-foreground">Afiliadas</p><p className="text-2xl font-bold">{afiliadas.length}</p></div>
        <div className="rounded-2xl border p-4"><p className="text-xs text-muted-foreground">Vendas confirmadas</p><p className="text-2xl font-bold">{vendas.filter((v) => ["a_pagar", "paga"].includes(v.status)).length}</p></div>
        <div className="rounded-2xl border p-4"><p className="text-xs text-muted-foreground">Comissões a pagar</p><p className="text-2xl font-bold">{fmtBRL(aPagar)}</p></div>
      </div>

      <div className="rounded-2xl border p-4 space-y-3">
        <h3 className="font-bold">Afiliadas cadastradas</h3>
        <p className="text-sm text-muted-foreground">Cada uma gera o próprio link em Meu perfil → Indique e ganhe.</p>
        {afiliadas.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center gap-2 text-sm border-t pt-2">
            <strong>{a.nome}</strong>
            <span className="text-muted-foreground">{a.telefone}</span>
            <code className="break-all">{linkAfiliada(origem, a.codigo)}</code>
            <span>Pix: <code className="break-all">{a.chavePix}</code></span>
            <button className="rounded-full border px-3 h-8" onClick={() => navigator.clipboard?.writeText(linkAfiliada(origem, a.codigo))}>Copiar link</button>
            <button className="rounded-full border px-3 h-8" onClick={async () => {
              try { await adminAlternarAfiliada({ data: { id: a.id, ativa: !a.ativa } }); await carregar(); }
              catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível alterar."); }
            }}>{a.ativa ? "Desativar" : "Ativar"}</button>
            {!a.ativa && <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">Desativada</span>}
          </div>
        ))}
        {!carregando && afiliadas.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma afiliada ainda.</p>}
      </div>

      <div className="rounded-2xl border p-4">
        <h3 className="font-bold mb-2">Vendas e comissões</h3>
        {vendas.length === 0
          ? <p className="text-sm text-muted-foreground">Nenhuma venda pelo link ainda.</p>
          : vendas.map((v) => (
            <div key={v.id} className="flex flex-wrap items-center gap-2 text-sm border-t py-2">
              <span><strong>{nomeAfiliada(v.afiliadaId)}</strong> indicou {v.compradoraNome} · {new Date(v.data).toLocaleDateString("pt-BR")} · pagou {fmtBRL(v.valorPagoCentavos)} · comissão <strong>{fmtBRL(v.comissaoCentavos)}</strong></span>
              <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">{ROTULO_STATUS_COMISSAO[v.status]}</span>
              {v.status === "a_pagar" && (
                <button className="rounded-full bg-primary px-3 h-8 text-xs font-semibold text-primary-foreground" onClick={async () => {
                  try { await adminMarcarComissaoPaga({ data: { vendaId: v.id } }); await carregar(); }
                  catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível marcar paga."); }
                }}>Paguei no Pix dela — marcar paga</button>
              )}
            </div>
          ))}
      </div>
    </section>
  );
}
