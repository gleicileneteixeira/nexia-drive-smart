// Gestão potente — tela do admin (super admin).
// Topo: interruptor GERAL. Cada fluxo e cada coluna tem o seu
// liga/desliga. Tudo nasce DESLIGADO; coluna/fluxo desligado não
// dispara nem com o geral ligado. Sem aprovação inicial dela
// (quem + texto) nenhum fluxo dispara.
import { useCallback, useEffect, useState } from "react";
import {
  carregarGestao, salvarConfigGestao, aprovarFluxo, testarComigo, moverManual,
} from "@/lib/fluxos-potentes.server";
import {
  DELAY_PADRAO_SEGUNDOS,
  type ConfigGestao, type Fluxo, type BlocoFluxo, type ColunaId,
} from "@/lib/fluxos-potentes";

type Pessoa = {
  id: string; nome: string; telefone: string; coluna: ColunaId;
  automatica: ColunaId; manual: boolean; diasParado: number; minutosNaColuna: number;
};
const CORES = ["#fbcfe8", "#bfdbfe", "#bbf7d0", "#fde68a", "#ddd6fe", "#fecaca"];

function Interruptor({ ligado, onChange, rotulo }: { ligado: boolean; onChange: (v: boolean) => void; rotulo: string }) {
  return (
    <button type="button" role="switch" aria-checked={ligado} aria-label={rotulo}
      onClick={() => onChange(!ligado)}
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold text-white ${ligado ? "bg-green-600" : "bg-zinc-500"}`}>
      <span className="inline-block h-3 w-3 rounded-full bg-white" />
      {ligado ? "LIGADO" : "DESLIGADO"}
    </button>
  );
}

export function AdminFluxosPotentes() {
  const [cfg, setCfg] = useState<ConfigGestao | null>(null);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [campanha, setCampanha] = useState<any>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  const [msg, setMsg] = useState("");
  const [secao, setSecao] = useState<"fluxos" | "kanban" | "campanha">("fluxos");
  const [quem, setQuem] = useState<Record<string, string>>({});
  const [testeTexto, setTesteTexto] = useState("Oi! Teste da gestão de fluxos 💗 (só para mim)");
  const [testeConferi, setTesteConferi] = useState(false);
  const [moverPara, setMoverPara] = useState<Record<string, ColunaId>>({});

  const carregar = useCallback(async () => {
    try {
      const r = await carregarGestao();
      setCfg(r.config as ConfigGestao); setPessoas(r.pessoas as Pessoa[]);
      setCampanha(r.campanha); setAvisos(r.avisos); setErro("");
    } catch (e) { setErro(e instanceof Error ? e.message : "Erro ao carregar."); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  if (!cfg) return <p className="p-4">{erro || "Carregando gestão de fluxos…"}</p>;

  const salvar = async (novo: ConfigGestao, aviso = "Salvo.") => {
    setCfg(novo);
    try { await salvarConfigGestao({ data: { config: novo } }); setMsg(aviso); setErro(""); }
    catch (e) { setErro(e instanceof Error ? e.message : "Erro ao salvar."); }
  };
  const mutFluxo = (id: string, fn: (f: Fluxo) => Fluxo) =>
    salvar({ ...cfg, fluxos: cfg.fluxos.map((f) => (f.id === id ? fn(structuredClone(f)) : f)) });
  const mutBloco = (fluxoId: string, blocoId: string, patch: Partial<BlocoFluxo>) =>
    mutFluxo(fluxoId, (f) => ({ ...f, aprovacao: patch.texto !== undefined ? null : f.aprovacao,
      blocos: f.blocos.map((b) => (b.id === blocoId ? { ...b, ...patch } : b)) }));

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-pink-400 p-4">
        <h2 className="text-lg font-bold">Gestão de fluxos e Kanban</h2>
        <span className="text-sm font-semibold">Disparo geral:</span>
        <Interruptor rotulo="Interruptor geral de disparo" ligado={cfg.disparoGeral}
          onChange={(v) => void salvar({ ...cfg, disparoGeral: v },
            v ? "Geral LIGADO — ainda precisa fluxo + coluna ligados e sua aprovação." : "Geral DESLIGADO: nada dispara.")} />
        <span className="text-xs opacity-80">
          Nasce desligado. Fluxo ou coluna desligados não disparam nem com o geral ligado.
          Janela {cfg.horaInicio}h–{cfg.horaFim}h. Backfill {cfg.backfillDias} dias na 1ª rodada
          {cfg.primeiraRodadaFeita ? " (já feita — agora contínuo)" : " (ainda não feita)"}.
        </span>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border-2 border-green-400 p-3">
        <strong className="text-sm">Fila anti-ban (protege seu número)</strong>
        <label className="text-xs font-semibold">Pessoas por rodada (máx. 2)
          <input type="number" min={1} max={2} className="ml-2 w-16 rounded border px-2 py-1"
            defaultValue={cfg.limitePorRodada} key={`rodada-${cfg.limitePorRodada}`}
            onBlur={(e) => void salvar({ ...cfg, limitePorRodada: Math.min(2, Math.max(1, Number(e.target.value) || 2)) },
              "Fila salva: poucas pessoas por rodada.")} />
        </label>
        <label className="text-xs font-semibold">Pausa entre pessoas (minutos)
          <input type="number" min={1} max={30} className="ml-2 w-16 rounded border px-2 py-1"
            defaultValue={Math.round(cfg.intervaloSegundos / 60)} key={`pausa-${cfg.intervaloSegundos}`}
            onBlur={(e) => void salvar({ ...cfg, intervaloSegundos: Math.min(30, Math.max(1, Number(e.target.value) || 1)) * 60 },
              "Pausa da fila salva.")} />
        </label>
        <label className="text-xs font-semibold">Máximo por dia (máx. 30)
          <input type="number" min={1} max={30} className="ml-2 w-16 rounded border px-2 py-1"
            defaultValue={cfg.limitePorDia} key={`dia-${cfg.limitePorDia}`}
            onBlur={(e) => void salvar({ ...cfg, limitePorDia: Math.min(30, Math.max(1, Number(e.target.value) || 30)) },
              "Teto diário salvo.")} />
        </label>
        <span className="text-xs opacity-80">Estourou o limite, a fila espera a próxima rodada ou o dia seguinte. Nunca rajada.</span>
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-xl border p-3">
        <label className="text-xs font-semibold">Meu número de teste
          <input className="ml-2 rounded border px-2 py-1" value={cfg.numeroTeste} placeholder="31 9...."
            onChange={(e) => setCfg({ ...cfg, numeroTeste: e.target.value })}
            onBlur={() => void salvar(cfg)} />
        </label>
        <input className="min-w-64 flex-1 rounded border px-2 py-1 text-sm" value={testeTexto}
          onChange={(e) => setTesteTexto(e.target.value)} aria-label="Texto do teste" />
        <label className="text-xs"><input type="checkbox" checked={testeConferi}
          onChange={(e) => setTesteConferi(e.target.checked)} /> Conferi o texto</label>
        <button className="rounded bg-pink-600 px-3 py-1 text-sm font-bold text-white"
          onClick={async () => {
            try { const r = await testarComigo({ data: { texto: testeTexto, conferi: testeConferi } });
              setMsg(`Teste enviado só para você (${r.para}).`); setErro(""); }
            catch (e) { setErro(e instanceof Error ? e.message : "Erro no teste."); }
          }}>Testar comigo</button>
      </div>

      {avisos.map((a) => <p key={a} className="text-sm text-amber-600">⚠️ {a}</p>)}
      {erro && <p className="text-sm font-semibold text-red-500">{erro}</p>}
      {msg && <p className="text-sm font-semibold text-green-600">{msg}</p>}

      <nav className="flex gap-2">
        {(["fluxos", "kanban", "campanha"] as const).map((s) => (
          <button key={s} onClick={() => setSecao(s)}
            className={`rounded-full px-4 py-1 text-sm font-bold capitalize ${secao === s ? "bg-pink-600 text-white" : "border"}`}>
            {s === "campanha" ? "Campanha / funil" : s}
          </button>
        ))}
      </nav>

      {secao === "fluxos" && (
        <div className="space-y-6">
          {cfg.fluxos.map((fluxo) => (
            <section key={fluxo.id} className="rounded-2xl border p-4">
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="font-bold">{fluxo.nome}</h3>
                <Interruptor rotulo={`Fluxo ${fluxo.nome}`} ligado={fluxo.ativo}
                  onChange={(v) => void mutFluxo(fluxo.id, (f) => ({ ...f, ativo: v }))} />
                <span className={`text-xs font-semibold ${fluxo.aprovacao ? "text-green-600" : "text-red-500"}`}>
                  {fluxo.aprovacao
                    ? `✅ Aprovado por você para: ${fluxo.aprovacao.quemAprovado}`
                    : "⛔ Sem sua aprovação inicial — não dispara"}
                </span>
                <label className="text-xs">Destino
                  <select className="ml-1 rounded border px-1 py-0.5" value={fluxo.destino.tipo}
                    onChange={(e) => void mutFluxo(fluxo.id, (f) => ({ ...f, destino: { ...f.destino, tipo: e.target.value as Fluxo["destino"]["tipo"] } }))}>
                    <option value="pessoa">Pessoa</option>
                    <option value="grupo">Grupo</option>
                    <option value="numero-diario">1 número diário</option>
                  </select>
                </label>
                {fluxo.destino.tipo === "grupo" && (
                  <input className="rounded border px-2 py-0.5 text-xs" placeholder="Nome do grupo"
                    defaultValue={fluxo.destino.grupoNome ?? ""}
                    onBlur={(e) => void mutFluxo(fluxo.id, (f) => ({ ...f, destino: { ...f.destino, grupoNome: e.target.value } }))} />
                )}
                {fluxo.destino.tipo === "numero-diario" && (<>
                  <input className="rounded border px-2 py-0.5 text-xs" placeholder="Número"
                    defaultValue={fluxo.destino.numeroDiario ?? ""}
                    onBlur={(e) => void mutFluxo(fluxo.id, (f) => ({ ...f, destino: { ...f.destino, numeroDiario: e.target.value } }))} />
                  <input type="time" className="rounded border px-2 py-0.5 text-xs"
                    defaultValue={fluxo.destino.horarioDiario ?? "09:00"}
                    onBlur={(e) => void mutFluxo(fluxo.id, (f) => ({ ...f, destino: { ...f.destino, horarioDiario: e.target.value } }))} />
                </>)}
                <label className="text-xs"><input type="checkbox" checked={fluxo.pararAoComprar}
                  onChange={(e) => void mutFluxo(fluxo.id, (f) => ({ ...f, pararAoComprar: e.target.checked }))} /> Parar ao comprar</label>
              </div>

              {/* Blocos coloridos ligados */}
              <div className="mt-3 flex flex-col items-start">
                {fluxo.blocos.map((b, i) => (
                  <div key={b.id} className="flex flex-col items-start">
                    {i > 0 && <div className="ml-8 h-5 w-0.5 bg-zinc-400" aria-hidden />}
                    <div className="w-full max-w-xl rounded-2xl border p-3 shadow-sm" style={{ background: b.cor, color: "#1f2937" }}>
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm">{b.titulo}</strong>
                        <span className="rounded-full bg-white/70 px-2 text-[11px] font-bold">{b.tipo}</span>
                        <label className="text-[11px]">delay
                          <input type="number" min={0} max={60} className="ml-1 w-14 rounded border px-1"
                            defaultValue={b.delaySegundos ?? DELAY_PADRAO_SEGUNDOS}
                            onBlur={(e) => void mutBloco(fluxo.id, b.id, { delaySegundos: Number(e.target.value) })} />s
                        </label>
                        {b.tipo === "espera" && (
                          <label className="text-[11px]">esperar
                            <input type="number" min={0} className="ml-1 w-20 rounded border px-1"
                              defaultValue={b.esperaMinutos ?? 0}
                              onBlur={(e) => void mutBloco(fluxo.id, b.id, { esperaMinutos: Number(e.target.value) })} />min
                          </label>
                        )}
                        <button className="ml-auto text-xs font-bold text-red-600"
                          onClick={() => void mutFluxo(fluxo.id, (f) => ({ ...f, blocos: f.blocos.filter((x) => x.id !== b.id) }))}>
                          remover</button>
                      </div>
                      {b.tipo === "mensagem" && (
                        <textarea className="mt-2 w-full rounded border bg-white/80 p-2 text-sm" rows={2}
                          defaultValue={b.texto ?? ""} aria-label={`Texto: ${b.titulo}`}
                          onBlur={(e) => { if (e.target.value !== b.texto) void mutBloco(fluxo.id, b.id, { texto: e.target.value }); }} />
                      )}
                      <p className="mt-1 text-[11px] opacity-70">
                        Delay maior que {DELAY_PADRAO_SEGUNDOS}s? Melhor adicionar outro bloco.
                        {b.tipo === "mensagem" ? " Editar o texto derruba a aprovação." : ""}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="rounded border px-3 py-1 text-xs font-bold"
                  onClick={() => void mutFluxo(fluxo.id, (f) => ({ ...f, aprovacao: null, blocos: [...f.blocos,
                    { id: `b${Date.now()}`, tipo: "mensagem", titulo: "Nova mensagem", texto: "Oi {nome}! ",
                      cor: CORES[f.blocos.length % CORES.length], delaySegundos: DELAY_PADRAO_SEGUNDOS }] }))}>
                  + bloco mensagem</button>
                <button className="rounded border px-3 py-1 text-xs font-bold"
                  onClick={() => void mutFluxo(fluxo.id, (f) => ({ ...f, blocos: [...f.blocos,
                    { id: `b${Date.now()}`, tipo: "espera", titulo: "Esperar", esperaMinutos: 60,
                      cor: "#fde68a", delaySegundos: DELAY_PADRAO_SEGUNDOS }] }))}>
                  + bloco espera</button>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-pink-50 p-3">
                <input className="min-w-56 flex-1 rounded border px-2 py-1 text-sm"
                  placeholder="Quem recebe? (ex.: Leads parados há 2h)"
                  value={quem[fluxo.id] ?? fluxo.aprovacao?.quemAprovado ?? ""}
                  onChange={(e) => setQuem({ ...quem, [fluxo.id]: e.target.value })} />
                <button className="rounded bg-green-600 px-3 py-1 text-sm font-bold text-white"
                  onClick={async () => {
                    try { await aprovarFluxo({ data: { fluxoId: fluxo.id, quem: quem[fluxo.id] ?? "", aprovadoPor: "super-admin" } });
                      setMsg(`Fluxo "${fluxo.nome}" aprovado (quem + textos).`); void carregar(); }
                    catch (e) { setErro(e instanceof Error ? e.message : "Erro ao aprovar."); }
                  }}>Aprovar quem + textos</button>
              </div>
            </section>
          ))}
          <button className="rounded bg-pink-600 px-4 py-2 text-sm font-bold text-white"
            onClick={() => void salvar({ ...cfg, fluxos: [...cfg.fluxos, {
              id: `fluxo-${Date.now()}`, nome: "Novo fluxo", ativo: false, gatilho: "manual",
              pararAoComprar: true, destino: { tipo: "pessoa" }, aprovacao: null,
              blocos: [{ id: `b${Date.now()}`, tipo: "mensagem", titulo: "Mensagem", texto: "Oi {nome}! ",
                cor: "#fbcfe8", delaySegundos: DELAY_PADRAO_SEGUNDOS }] }] })}>
            + Criar fluxo (nasce desligado)</button>
        </div>
      )}

      {secao === "kanban" && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {cfg.colunas.map((coluna) => {
            const daColuna = pessoas.filter((p) => p.coluna === coluna.id);
            return (
              <section key={coluna.id} className="rounded-2xl border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-bold">{coluna.nome}</h3>
                  <span className="rounded-full bg-pink-100 px-2 text-xs font-bold">{daColuna.length}</span>
                  <Interruptor rotulo={`Coluna ${coluna.nome}`} ligado={coluna.ativo}
                    onChange={(v) => void salvar({ ...cfg, colunas: cfg.colunas.map((c) => c.id === coluna.id ? { ...c, ativo: v } : c) })} />
                </div>
                <label className="mt-2 block text-xs">Fluxo da coluna
                  <select className="ml-1 rounded border px-1 py-0.5" value={coluna.fluxoId ?? ""}
                    onChange={(e) => void salvar({ ...cfg, colunas: cfg.colunas.map((c) => c.id === coluna.id ? { ...c, fluxoId: e.target.value || null } : c) })}>
                    <option value="">— nenhum —</option>
                    {cfg.fluxos.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                  </select>
                </label>
                {(coluna.id === "leads" || coluna.id === "pendentes") && (
                  <label className="mt-1 block text-xs">Parado aqui por
                    <input type="number" min={1} className="mx-1 w-20 rounded border px-1"
                      defaultValue={coluna.tempoParadoMinutos ?? ""}
                      onBlur={(e) => void salvar({ ...cfg, colunas: cfg.colunas.map((c) => c.id === coluna.id
                        ? { ...c, tempoParadoMinutos: e.target.value ? Number(e.target.value) : null } : c) })} />
                    minutos → 1ª mensagem do fluxo</label>
                )}
                {coluna.id === "pendentes" && <p className="text-[11px] opacity-75">Recuperação: dia 0, 1, 3, 7 e para. Comprou ou respondeu, para na hora.</p>}
                <div className="mt-3 space-y-2">
                  {daColuna.length === 0 && <p className="text-xs opacity-70">Ninguém nesta coluna.</p>}
                  {daColuna.slice(0, 50).map((p) => (
                    <article key={p.id} className="rounded-xl border bg-white/60 p-2 text-sm">
                      <strong>{p.nome}</strong> <span className="opacity-75">{p.telefone}</span>
                      <div className="text-[11px] opacity-75">
                        {p.manual ? `movida por você (automático: ${p.automatica}) · ` : "automático · "}
                        {coluna.id === "pendentes" && p.diasParado > 0 ? `parada há ${p.diasParado} dia(s) · ` : ""}
                        {p.minutosNaColuna}min na coluna
                      </div>
                      <div className="mt-1 flex gap-1">
                        <select className="rounded border px-1 text-xs" aria-label={`Mover ${p.nome}`}
                          value={moverPara[p.id] ?? ""} onChange={(e) => setMoverPara({ ...moverPara, [p.id]: e.target.value as ColunaId })}>
                          <option value="">mover para…</option>
                          {cfg.colunas.filter((c) => c.id !== coluna.id).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                        </select>
                        <button className="rounded bg-pink-600 px-2 text-xs font-bold text-white" disabled={!moverPara[p.id]}
                          onClick={async () => {
                            const destino = moverPara[p.id];
                            if (!window.confirm(`Mover ${p.nome} para ${destino}? Isso aciona o fluxo da coluna se geral + coluna + fluxo estiverem ligados e aprovados.`)) return;
                            try { const r = await moverManual({ data: { pessoaId: p.id, destino, confirmado: true } });
                              setMsg(r.motivo + (r.disparou ? " Mensagem disparada." : "")); void carregar(); }
                            catch (e) { setErro(e instanceof Error ? e.message : "Erro ao mover."); }
                          }}>Mover</button>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {secao === "campanha" && (
        <section className="rounded-2xl border p-4">
          <h3 className="font-bold">Funil de venda (WhatsApp + site)</h3>
          {!campanha?.temDados ? (
            <p className="mt-2 text-sm opacity-80">
              Nenhum evento registrado ainda — sem dado inventado. Quando cliques, qualificações,
              ofertas, envios, respostas e compras forem registrados, os números aparecem aqui.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
              {([["Cliques", campanha.cliques], ["Qualificados", campanha.qualificados],
                 ["Ofertas", campanha.ofertas], ["Receberam", campanha.receberam],
                 ["Responderam", campanha.responderam], ["Compraram", campanha.compraram],
                 ["Pararam", campanha.pararam],
                 ["Conversão", campanha.conversao === null ? "sem dado" : `${campanha.conversao}%`]] as const)
                .map(([rotulo, valor]) => (
                  <div key={rotulo} className="rounded-xl bg-pink-50 p-3 text-center">
                    <div className="text-2xl font-black">{valor}</div>
                    <div className="text-xs font-semibold">{rotulo}</div>
                  </div>
                ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
