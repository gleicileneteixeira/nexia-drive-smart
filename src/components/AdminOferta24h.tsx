// Admin (super admin): toggle "Oferta 3h + Order Bump", preços,
// código da live (ligar gera novo; desligar invalida sem histórico) e
// follow-up da oferta. Desligado = venda simples atual (Kit R$29,90 tudo).
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { CONFIG_PADRAO, parseConfig, gerarCodigoLive, valorTemporarioAtivo, aplicarValorTemporario, validarJanelaFollowup, validarDuracaoCodigoLive, expiracaoCodigoLive, codigoLiveExpirado, type ConfigOferta, type Cupom } from "@/lib/oferta-24h";
import { listarFollowupOferta, statusFollowupOferta } from "@/lib/followup-oferta.server";
import { PreviaOferta } from "@/components/PreviaOferta";

export function AdminOferta24h({ isSuper }: { isSuper: boolean }) {
  if (!isSuper) return null; // prévia e toggles: só super admin
  const [cfg, setCfg] = useState<ConfigOferta>(CONFIG_PADRAO);
  const [cupom, setCupom] = useState<Cupom>({ codigo: "", tipo: "percentual", valor: 10, ativo: false, maxUsos: null, usos: 0 });
  const [msg, setMsg] = useState("");
  const [logs, setLogs] = useState<any[]>([]);
  const [statusFu, setStatusFu] = useState<any>(null);
  const [duracaoInput, setDuracaoInput] = useState("");
  const [agoraTick, setAgoraTick] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setAgoraTick(Date.now()), 30_000); return () => clearInterval(id); }, []);
  useEffect(() => { statusFollowupOferta().then(setStatusFu).catch(() => {}); }, []);
  async function carregarLogs() { try { setLogs(await listarFollowupOferta({ data: { limit: 200 } })); } catch (e: any) { setMsg(`Erro logs: ${e.message}`); } }
  const setMarco = (i: number, patch: object) => setCfg({ ...cfg, followup: { ...cfg.followup, marcos: cfg.followup.marcos.map((m, j) => j === i ? { ...m, ...patch } : m) } });
  useEffect(() => {
    supabase.from("app_settings").select("key,value").in("key", ["oferta_24h", "cupom_live"])
      .then(({ data }) => {
        const m = Object.fromEntries((data ?? []).map((r: any) => [r.key, r.value]));
        if (m.oferta_24h) setCfg(parseConfig(JSON.parse(m.oferta_24h)));
        if (m.cupom_live) { const c = JSON.parse(m.cupom_live); setCupom(c); setDuracaoInput(c.duracaoHoras ? String(c.duracaoHoras) : ""); }
      });
  }, []);
  async function gravarCupom(novo: Cupom) {
    setCupom(novo);
    const { error } = await supabase.from("app_settings")
      .upsert([{ key: "cupom_live", value: JSON.stringify(novo) }], { onConflict: "key" });
    setMsg(error ? `Erro: ${error.message}` : novo.ativo ? `Código da live LIGADO: ${novo.codigo} — dita esse na live.` : "Código da live desligado e apagado.");
  }
  const ligarLive = () => {
    const erroDuracao = validarDuracaoCodigoLive(duracaoInput);
    if (erroDuracao) { setMsg(`Erro: ${erroDuracao}`); return; }
    const duracaoHoras = duracaoInput.trim() === "" || Number(duracaoInput) === 0 ? null : Number(duracaoInput);
    const agora = new Date();
    void gravarCupom({ codigo: gerarCodigoLive(), tipo: "fixo", valor: 0, ativo: true, maxUsos: null, usos: 0,
      duracaoHoras, criadoEm: agora.toISOString(), expiraEm: expiracaoCodigoLive(duracaoHoras, agora) });
  };
  const salvarDuracao = () => {
    const erroDuracao = validarDuracaoCodigoLive(duracaoInput);
    if (erroDuracao) { setMsg(`Erro: ${erroDuracao} Nada foi salvo.`); return; }
    const duracaoHoras = duracaoInput.trim() === "" || Number(duracaoInput) === 0 ? null : Number(duracaoInput);
    void gravarCupom({ ...cupom, duracaoHoras, expiraEm: expiracaoCodigoLive(duracaoHoras) });
  };
  const desligarLive = () => gravarCupom({ codigo: "", tipo: "fixo", valor: 0, ativo: false, maxUsos: null, usos: 0, duracaoHoras: null, criadoEm: null, expiraEm: null });
  async function salvar() {
    const erroJanela = validarJanelaFollowup(cfg.followup.horaInicio, cfg.followup.horaFim);
    if (erroJanela) { setMsg(`Erro: ${erroJanela} Nada foi salvo.`); return; }
    const { error } = await supabase.from("app_settings").upsert([
      { key: "oferta_24h", value: JSON.stringify(cfg) },
      { key: "cupom_live", value: JSON.stringify(cupom) },
    ], { onConflict: "key" });
    if (error) { setMsg(`Erro: ${error.message}`); return; }
    try {
      const { data } = await supabase.from("app_settings").select("value").eq("key", "gestao_potente_fluxos").maybeSingle();
      if (data?.value) {
        const gestao = JSON.parse(data.value);
        gestao.horaInicio = cfg.followup.horaInicio; gestao.horaFim = cfg.followup.horaFim;
        const { error: erroSync } = await supabase.from("app_settings")
          .upsert([{ key: "gestao_potente_fluxos", value: JSON.stringify(gestao) }], { onConflict: "key" });
        if (erroSync) throw erroSync;
      }
      setMsg("Salvo ✅");
    } catch (e: any) {
      setMsg(`Salvo na oferta, mas o horário não sincronizou com os Fluxos: ${e.message}`);
    }
  }
  const num = (v: string) => { const n = parseFloat(v.replace(",", ".")); return Number.isFinite(n) ? n : null; };
  return (
    <div className="rounded-xl border p-4 space-y-4">
      {/* Botão principal pedido por ela (2026-12-21): valor
          temporário com relógio; carrinho em segundo plano. */}
      <div className={`rounded-2xl border-2 p-4 space-y-2 ${valorTemporarioAtivo(cfg) ? "border-pink-500 bg-pink-500/10" : "border-border"}`}>
        <label className="flex items-center gap-3 font-black text-base cursor-pointer">
          <input type="checkbox" className="w-6 h-6 accent-pink-600 shrink-0"
            checked={valorTemporarioAtivo(cfg)}
            onChange={(e) => setCfg(aplicarValorTemporario(cfg, e.target.checked))} />
          ⏰ Valor temporário R$ 29,90 — relógio de 3 horas na tela
          <span>{valorTemporarioAtivo(cfg) ? "🟢 LIGADO" : "🔴 DESLIGADO"}</span>
        </label>
        <p className="text-sm opacity-80">
          Ligado: a pessoa vê o Kit completo por <b>R$ 29,90</b> com o relógio de
          <b> 3 horas</b> contando na tela. Zerou, na <b>próxima entrada</b> dela o
          relógio começa a contar de novo sozinho. A opção carrinho que muda os
          valores fica <b>em segundo plano, desligada por enquanto</b> — ligar ou
          desligar aqui não liga o carrinho. Depois de mexer, toque em <b>Salvar</b> embaixo.
        </p>
      </div>
      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" checked={cfg.ativa} onChange={(e) => setCfg({ ...cfg, ativa: e.target.checked })} />
        Oferta 3h + Order Bump {cfg.ativa ? "(ligada)" : "(desligada = venda simples atual)"}
      </label>
      <div className="space-y-2 text-sm border rounded-xl p-3">
        <p className="font-semibold">Habilitar / desabilitar cada oferta</p>
        {([
          ["oferta1", "Oferta 1 — Cadastro aprovado (campos com ? explicando)"],
          ["oferta2", "Oferta 2 — Kit completo nas primeiras 3 horas (R$ 89,90 → R$ 29,90)"],
          ["oferta3", "Carrinho que muda os valores — em segundo plano, deixar DESLIGADO por enquanto (pedido separado depois das 3 horas)"],
        ] as const).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2">
            <input type="checkbox" checked={cfg.ofertas[key]}
              onChange={(e) => setCfg({ ...cfg, ofertas: { ...cfg.ofertas, [key]: e.target.checked } })} />
            {label} {cfg.ofertas[key] ? "🟢" : "🔴"}
          </label>
        ))}
        <p className="text-xs opacity-70">Sem oferta 4: o grupo vai dentro do pedido do carrinho. Por enquanto o carrinho fica desligado/em segundo plano: vale o valor temporário R$ 29,90 com relógio de 3h na tela — zerou, na próxima entrada conta de novo, e na tela sempre aparece que o desconto pode acabar.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <label>Material+pré-teste (bump) R$<input className="border rounded px-2 py-1 w-full" defaultValue={cfg.adicionais.material.preco ?? ""} onChange={(e) => setCfg({ ...cfg, adicionais: { ...cfg.adicionais, material: { ativo: true, preco: num(e.target.value) } } })} /></label>
        <label>Grupo no pedido R$<input className="border rounded px-2 py-1 w-full" defaultValue={cfg.adicionais.grupo.preco ?? ""} onChange={(e) => setCfg({ ...cfg, adicionais: { ...cfg.adicionais, grupo: { ativo: true, preco: num(e.target.value) } } })} /></label>
      </div>
      <div className="border-t pt-3 space-y-3">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={cfg.followupAtivo} onChange={(e) => setCfg({ ...cfg, followupAtivo: e.target.checked })} />
          Follow-up automático de vendas {cfg.followupAtivo ? "🟢 ligado" : "🔴 desligado"}
        <div className="text-xs rounded border px-2 py-1">
          {statusFu?.aviso ? <b>⚠ {statusFu.aviso}</b> : "Follow-up rodando."}
          <div>Última execução: {statusFu?.ultima ? `${new Date(statusFu.ultima.executado_em).toLocaleString("pt-BR")} · ${statusFu.ultima.status} · ${statusFu.ultima.enviados} enviados${statusFu.ultima.detalhe ? " · " + statusFu.ultima.detalhe : ""}` : "nunca"}</div>
          <div>Próxima esperada: {statusFu?.proximaEsperada ? new Date(statusFu.proximaEsperada).toLocaleString("pt-BR") : "— (agendador a cada 10–15 min)"}</div>
        </div>
        </label>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <label>Enviar das (h)<input type="number" min={0} max={23} className="border rounded px-2 py-1 w-full" value={cfg.followup.horaInicio}
            onChange={(e) => setCfg({ ...cfg, followup: { ...cfg.followup, horaInicio: Number(e.target.value) } })} /></label>
          <label>Até (h)<input type="number" min={1} max={24} className="border rounded px-2 py-1 w-full" value={cfg.followup.horaFim}
            onChange={(e) => setCfg({ ...cfg, followup: { ...cfg.followup, horaFim: Number(e.target.value) } })} /></label>
        </div>
        <p className="text-xs opacity-70">Horário fixo do follow-up, editável (padrão das 08h às 20h, Brasília) — salvar grava e sincroniza com os Fluxos. Compra e reset de senha vão a qualquer hora. Duas chamadas: 15 min após o cadastro e faltando 1h15 para acabar. Variáveis no texto: {"{nome}"} {"{tempo}"} {"{link}"}. Para ao comprar; nunca duplica marco.</p>
        {cfg.followup.marcos.map((m, i) => (
          <div key={m.marco} className="rounded-lg border p-3 space-y-2 text-sm">
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={m.ativo} onChange={(e) => setMarco(i, { ativo: e.target.checked })} />{m.label}</label>
              {m.aposMin !== undefined && <label>após <input type="number" className="border rounded px-1 w-16" value={m.aposMin} onChange={(e) => setMarco(i, { aposMin: Number(e.target.value) || 0 })} /> min</label>}
              {m.faltamHoras !== undefined && <label>faltando <input type="number" className="border rounded px-1 w-16" value={m.faltamHoras} onChange={(e) => setMarco(i, { faltamHoras: Number(e.target.value) || 0 })} /> h</label>}
              {m.faltamMin !== undefined && <label>faltando <input type="number" className="border rounded px-1 w-16" value={m.faltamMin} onChange={(e) => setMarco(i, { faltamMin: Number(e.target.value) || 0 })} /> min</label>}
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
        <p className="font-semibold text-sm">Código da live {cupom.ativo ? "🟢 ligado" : "🔴 desligado"}</p>
        <p className="text-xs opacity-70">Ligar gera um código novo (letras e números) para ditar na live: com ele o Kit volta a R$ 29,90 mesmo depois das 3 horas. Desligar apaga e invalida na hora, sem guardar histórico.</p>
        {cupom.ativo && cupom.codigo && (
          <p className="text-center text-3xl font-black tracking-[0.3em] rounded-xl border-2 border-dashed py-3">{cupom.codigo}</p>
        )}
        <div className="flex flex-wrap items-end gap-2 text-sm">
          <label className="font-semibold">Duração do código (horas)
            <input type="number" min={0} max={720} step={0.5} placeholder="0 = até desligar"
              className="ml-2 w-36 rounded border px-2 py-1" value={duracaoInput}
              onChange={(e) => setDuracaoInput(e.target.value)} />
          </label>
          {cupom.ativo && <button type="button" onClick={salvarDuracao}
            className="rounded-lg bg-pink-600 px-3 py-1.5 font-bold text-white">Salvar duração (vale a partir de agora)</button>}
          <span className="text-xs opacity-70">Vazio ou 0 = sem prazo, vale até você desligar (padrão de hoje).</span>
        </div>
        {cupom.ativo && (
          <p className={`rounded-xl border px-3 py-2 text-sm font-semibold ${codigoLiveExpirado(cupom, new Date(agoraTick)) ? "border-red-400 text-red-500" : "border-green-400"}`}>
            {cupom.expiraEm
              ? codigoLiveExpirado(cupom, new Date(agoraTick))
                ? `⏰ Código EXPIRADO em ${new Date(cupom.expiraEm).toLocaleString("pt-BR")} — não vale mais. Gere outro ou desligue.`
                : `⏰ Relógio do código: expira em ${new Date(cupom.expiraEm).toLocaleString("pt-BR")} · faltam ${Math.floor((new Date(cupom.expiraEm).getTime() - agoraTick) / 3600_000)}h ${String(Math.floor(((new Date(cupom.expiraEm).getTime() - agoraTick) % 3600_000) / 60_000)).padStart(2, "0")}min`
              : "⏰ Relógio do código: sem prazo — vale até você desligar."}
          </p>
        )}
        <div className="flex gap-2">
          <button type="button" className="rounded-lg bg-success text-white px-4 py-2 font-bold" onClick={ligarLive}>
            {cupom.ativo ? "Gerar outro código" : "🔴 Ligar código da live"}</button>
          {cupom.ativo && <button type="button" className="rounded-lg bg-destructive text-white px-4 py-2 font-bold" onClick={desligarLive}>Desligar</button>}
        </div>
      </div>
      <div className="flex gap-2 items-center"><button className="rounded-lg bg-primary text-primary-foreground px-4 py-2" onClick={salvar}>Salvar</button><PreviaOferta /></div>
      {msg && <p className={`text-sm font-semibold ${msg.startsWith("Erro") || msg.includes("não sincronizou") ? "text-red-500" : ""}`}>{msg}</p>}
    </div>
  );
}
