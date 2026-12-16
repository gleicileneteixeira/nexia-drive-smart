// Admin (super admin): toggle "Oferta 24h + Order Bump", preços,
// cupom da live (abrir ao entrar na live, fechar ao sair) e
// follow-up da oferta. Desligado = venda simples atual (Kit R$29,90 tudo).
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { CONFIG_PADRAO, parseConfig, type ConfigOferta, type Cupom } from "@/lib/oferta-24h";
import { listarFollowupOferta } from "@/lib/followup-oferta.server";
import { PreviaOferta } from "@/components/PreviaOferta";

export function AdminOferta24h({ isSuper }: { isSuper: boolean }) {
  if (!isSuper) return null; // prévia e toggles: só super admin
  const [cfg, setCfg] = useState<ConfigOferta>(CONFIG_PADRAO);
  const [cupom, setCupom] = useState<Cupom>({ codigo: "", tipo: "percentual", valor: 10, ativo: false, maxUsos: null, usos: 0 });
  const [msg, setMsg] = useState("");
  const [logs, setLogs] = useState<any[]>([]);
  async function carregarLogs() { try { setLogs(await listarFollowupOferta({ data: { limit: 200 } })); } catch (e: any) { setMsg(`Erro logs: ${e.message}`); } }
  const setMarco = (i: number, patch: object) => setCfg({ ...cfg, followup: { ...cfg.followup, marcos: cfg.followup.marcos.map((m, j) => j === i ? { ...m, ...patch } : m) } });
  useEffect(() => {
    supabase.from("app_settings").select("key,value").in("key", ["oferta_24h", "cupom_live"])
      .then(({ data }) => {
        const m = Object.fromEntries((data ?? []).map((r: any) => [r.key, r.value]));
        if (m.oferta_24h) setCfg(parseConfig(JSON.parse(m.oferta_24h)));
        if (m.cupom_live) setCupom(JSON.parse(m.cupom_live));
      });
  }, []);
  async function salvar() {
    const { error } = await supabase.from("app_settings").upsert([
      { key: "oferta_24h", value: JSON.stringify(cfg) },
      { key: "cupom_live", value: JSON.stringify(cupom) },
    ], { onConflict: "key" });
    setMsg(error ? `Erro: ${error.message}` : "Salvo ✅");
  }
  const num = (v: string) => { const n = parseFloat(v.replace(",", ".")); return Number.isFinite(n) ? n : null; };
  return (
    <div className="rounded-xl border p-4 space-y-4">
      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" checked={cfg.ativa} onChange={(e) => setCfg({ ...cfg, ativa: e.target.checked })} />
        Oferta 24h + Order Bump {cfg.ativa ? "(ligada)" : "(desligada = venda simples atual)"}
      </label>
      <div className="space-y-2 text-sm border rounded-xl p-3">
        <p className="font-semibold">Habilitar / desabilitar cada oferta</p>
        {([
          ["oferta1", "Oferta 1 — Cadastro aprovado (campos com ? explicando)"],
          ["oferta2", "Oferta 2 — Kit completo nas primeiras 24h (R$ 89,90 → R$ 29,90)"],
          ["oferta3", "Oferta 3 — Pedido depois das 24h (simulado + material + grupo dentro do pedido)"],
        ] as const).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2">
            <input type="checkbox" checked={cfg.ofertas[key]}
              onChange={(e) => setCfg({ ...cfg, ofertas: { ...cfg.ofertas, [key]: e.target.checked } })} />
            {label} {cfg.ofertas[key] ? "🟢" : "🔴"}
          </label>
        ))}
        <p className="text-xs opacity-70">Sem oferta 4: o grupo vai dentro do pedido da oferta 3. Desligar tudo volta à venda simples.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <label>Material+pré-teste (bump) R$<input className="border rounded px-2 py-1 w-full" defaultValue={cfg.adicionais.material.preco ?? ""} onChange={(e) => setCfg({ ...cfg, adicionais: { ...cfg.adicionais, material: { ativo: true, preco: num(e.target.value) } } })} /></label>
        <label>Grupo no pedido R$<input className="border rounded px-2 py-1 w-full" defaultValue={cfg.adicionais.grupo.preco ?? ""} onChange={(e) => setCfg({ ...cfg, adicionais: { ...cfg.adicionais, grupo: { ativo: true, preco: num(e.target.value) } } })} /></label>
      </div>
      <div className="border-t pt-3 space-y-3">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={cfg.followupAtivo} onChange={(e) => setCfg({ ...cfg, followupAtivo: e.target.checked })} />
          Follow-up automático de vendas {cfg.followupAtivo ? "🟢 ligado" : "🔴 desligado"}
        </label>
        <div className="grid grid-cols-3 gap-3 text-sm">
          <label>Retroativo (dias)<input type="number" className="border rounded px-2 py-1 w-full" value={cfg.followup.retroativoDias} onChange={(e) => setCfg({ ...cfg, followup: { ...cfg.followup, retroativoDias: Number(e.target.value) || 0 } })} /></label>
          <label>Enviar das (h)<input type="number" className="border rounded px-2 py-1 w-full" value={cfg.followup.horaInicio} onChange={(e) => setCfg({ ...cfg, followup: { ...cfg.followup, horaInicio: Number(e.target.value) || 8 } })} /></label>
          <label>Até (h)<input type="number" className="border rounded px-2 py-1 w-full" value={cfg.followup.horaFim} onChange={(e) => setCfg({ ...cfg, followup: { ...cfg.followup, horaFim: Number(e.target.value) || 20 } })} /></label>
        </div>
        <p className="text-xs opacity-70">Cadastrados nos últimos {cfg.followup.retroativoDias} dias sem comprar entram no fluxo. Variáveis no texto: {"{nome}"} {"{horas}"} {"{link}"}. Para ao comprar; nunca duplica marco.</p>
        {cfg.followup.marcos.map((m, i) => (
          <div key={m.marco} className="rounded-lg border p-3 space-y-2 text-sm">
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={m.ativo} onChange={(e) => setMarco(i, { ativo: e.target.checked })} />{m.label}</label>
              {m.aposMin !== undefined && <label>após <input type="number" className="border rounded px-1 w-16" value={m.aposMin} onChange={(e) => setMarco(i, { aposMin: Number(e.target.value) || 0 })} /> min</label>}
              {m.faltamHoras !== undefined && <label>faltando <input type="number" className="border rounded px-1 w-16" value={m.faltamHoras} onChange={(e) => setMarco(i, { faltamHoras: Number(e.target.value) || 0 })} /> h</label>}
            </div>
            <textarea className="border rounded px-2 py-1 w-full" rows={3} value={m.texto} onChange={(e) => setMarco(i, { texto: e.target.value })} />
          </div>
        ))}
        <div className="space-y-2">
          <button className="rounded-lg border px-3 py-1 text-sm" onClick={carregarLogs}>Ver quem recebeu</button>
          {logs.length > 0 && (
            <div className="max-h-64 overflow-auto text-xs">
              <table className="w-full"><thead><tr className="text-left"><th>Quem</th><th>Marco</th><th>Horário</th><th>Status</th></tr></thead>
              <tbody>{logs.map((l, i) => <tr key={i} className="border-t"><td>{l.nome} {l.telefone}</td><td>{l.marco}</td><td>{new Date(l.horario).toLocaleString("pt-BR")}</td><td>{l.status}{l.erro ? `: ${l.erro}` : ""}</td></tr>)}</tbody></table>
            </div>
          )}
        </div>
      </div>
      <div className="border-t pt-3 space-y-2">
        <p className="font-semibold text-sm">Cupom da live {cupom.ativo ? "🟢 aberto" : "🔴 fechado"}</p>
        <div className="grid grid-cols-3 gap-3 text-sm">
          <label>Código<input className="border rounded px-2 py-1 w-full uppercase" value={cupom.codigo} onChange={(e) => setCupom({ ...cupom, codigo: e.target.value.toUpperCase() })} placeholder="LIVE10" /></label>
          <label>Tipo<select className="border rounded px-2 py-1 w-full" value={cupom.tipo} onChange={(e) => setCupom({ ...cupom, tipo: e.target.value as Cupom["tipo"] })}><option value="percentual">% desconto</option><option value="fixo">R$ desconto</option></select></label>
          <label>Valor<input className="border rounded px-2 py-1 w-full" defaultValue={cupom.valor} onChange={(e) => setCupom({ ...cupom, valor: num(e.target.value) ?? 0 })} /></label>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={cupom.ativo} onChange={(e) => setCupom({ ...cupom, ativo: e.target.checked })} />
          Cupom ativo (só vale enquanto estiver aberto — feche ao sair da live)
        </label>
      </div>
      <div className="flex gap-2 items-center"><button className="rounded-lg bg-primary text-primary-foreground px-4 py-2" onClick={salvar}>Salvar</button><PreviaOferta /></div>
      {msg && <p className="text-sm">{msg}</p>}
    </div>
  );
}
