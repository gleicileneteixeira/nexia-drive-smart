// Gestão potente — tela do admin (super admin).
// Topo: interruptor GERAL. Cada fluxo e cada coluna tem o seu
// liga/desliga. Tudo nasce DESLIGADO; coluna/fluxo desligado não
// dispara nem com o geral ligado. Sem aprovação inicial dela
// (quem + texto) nenhum fluxo dispara.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  carregarGestao, salvarConfigGestao, aprovarFluxo, testarComigo, moverManual,
} from "@/lib/fluxos-potentes.server";
import { consultarNumerosApi, registrarNumeroQr } from "@/lib/numeros-disparo.server";
import { supabase } from "@/integrations/supabase/client";
import {
  DELAY_PADRAO_SEGUNDOS, validarJanelaFollowup,
  type ConfigGestao, type Fluxo, type BlocoFluxo, type ColunaId, type RemetenteWhatsApp,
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

/** Ícone sem escrita ocupando espaço: nome só ao passar o mouse,
 *  focar, ou toque longo (450ms). Balão absoluto, não empurra nada. */
function IconeComNome({ icone, nome }: { icone: string; nome: string }) {
  const [mostrar, setMostrar] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const limpar = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  return (
    <span tabIndex={0} role="img" aria-label={nome}
      className="relative inline-flex shrink-0 cursor-help select-none items-center justify-center"
      onMouseEnter={() => setMostrar(true)} onMouseLeave={() => { limpar(); setMostrar(false); }}
      onFocus={() => setMostrar(true)} onBlur={() => setMostrar(false)}
      onPointerDown={() => { limpar(); timer.current = setTimeout(() => setMostrar(true), 450); }}
      onPointerUp={() => { limpar(); setTimeout(() => setMostrar(false), 1600); }}
      onPointerCancel={() => { limpar(); setMostrar(false); }}
      onContextMenu={(e) => e.preventDefault()}>
      <span aria-hidden="true">{icone}</span>
      {mostrar && (
        <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-1 -translate-x-1/2 whitespace-nowrap rounded-full bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-white shadow-lg">
          {nome}
        </span>
      )}
    </span>
  );
}


/** Boas-vindas que JÁ existem (compra + dados de acesso): mesma fonte
 *  das Configurações (system_settings viperconnect_welcome_*), só
 *  trazida para dentro da aba Fluxos. Editar aqui muda lá e vice-versa;
 *  nada é duplicado nem perdido, ligado/desligado continua como está. */
function BoasVindasExistentes() {
  const [carregado, setCarregado] = useState(false);
  const [erroBV, setErroBV] = useState("");
  const [msgBV, setMsgBV] = useState("");
  const [ligado, setLigado] = useState(true);
  const [texto, setTexto] = useState("");
  const [midia, setMidia] = useState("");
  const [acessoLigado, setAcessoLigado] = useState(true);
  const [acessoTexto, setAcessoTexto] = useState("");
  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.from("system_settings").select("key, value")
        .in("key", ["viperconnect_welcome_enabled", "viperconnect_welcome_message",
          "viperconnect_welcome_media_url", "viperconnect_welcome_access_enabled",
          "viperconnect_welcome_access_message"]);
      if (error) { setErroBV(`Não carregou as boas-vindas existentes: ${error.message}`); return; }
      const m = Object.fromEntries((data ?? []).map((r: any) => [r.key, r.value ?? ""]));
      setLigado(m.viperconnect_welcome_enabled !== "false");
      setTexto(m.viperconnect_welcome_message ?? "");
      setMidia(m.viperconnect_welcome_media_url ?? "");
      setAcessoLigado(m.viperconnect_welcome_access_enabled !== "false");
      setAcessoTexto(m.viperconnect_welcome_access_message ?? "");
      setCarregado(true);
    })();
  }, []);
  const salvarBV = async () => {
    setErroBV(""); setMsgBV("");
    const linhas = [
      { key: "viperconnect_welcome_enabled", value: String(ligado) },
      { key: "viperconnect_welcome_message", value: texto },
      { key: "viperconnect_welcome_media_url", value: midia },
      { key: "viperconnect_welcome_access_enabled", value: String(acessoLigado) },
      { key: "viperconnect_welcome_access_message", value: acessoTexto },
    ];
    for (const l of linhas) {
      const { error } = await supabase.from("system_settings").upsert(l, { onConflict: "key" });
      if (error) { setErroBV(`Não salvou (${l.key}): ${error.message}`); return; }
    }
    setMsgBV("Boas-vindas salvas — é a mesma das Configurações, sem duplicar.");
  };
  return (
    <section className="rounded-2xl border border-green-300 bg-green-50/60 p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-bold">Boas-vindas já existentes</h3>
        <span className="text-xs opacity-80">Compra confirmada, a qualquer hora. Mesma fonte das Configurações.</span>
      </div>
      {erroBV && <p className="mt-2 text-sm font-semibold text-red-500">{erroBV}</p>}
      {msgBV && <p className="mt-2 text-sm font-semibold text-green-600">{msgBV}</p>}
      {!carregado && !erroBV ? <p className="mt-2 text-sm">Carregando…</p> : carregado && (
        <div className="mt-2 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-sm">Mensagem de boas-vindas</strong>
            <Interruptor rotulo="Boas-vindas de compra" ligado={ligado} onChange={setLigado} />
          </div>
          <textarea className="w-full rounded-xl border p-2 text-sm" rows={3} value={texto}
            onChange={(e) => setTexto(e.target.value)} aria-label="Texto das boas-vindas" />
          <label className="block text-xs font-semibold">Mídia (URL, opcional)
            <input className="mt-1 w-full rounded border px-2 py-1 text-sm" value={midia}
              onChange={(e) => setMidia(e.target.value)} />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-sm">Mensagem final com dados de acesso</strong>
            <Interruptor rotulo="Dados de acesso nas boas-vindas" ligado={acessoLigado} onChange={setAcessoLigado} />
          </div>
          <textarea className="w-full rounded-xl border p-2 text-sm" rows={3} value={acessoTexto}
            onChange={(e) => setAcessoTexto(e.target.value)} aria-label="Texto dos dados de acesso" />
          <button type="button" onClick={() => void salvarBV()}
            className="rounded-full bg-green-700 px-4 py-1.5 text-sm font-black text-white">Salvar boas-vindas</button>
        </div>
      )}
    </section>
  );
}

export function AdminFluxosPotentes() {
  const [cfg, setCfg] = useState<ConfigGestao | null>(null);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [campanha, setCampanha] = useState<any>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  const [msg, setMsg] = useState("");
  const [secao, setSecao] = useState<"kanban" | "fluxos" | "campanha">("kanban");
  const [quem, setQuem] = useState<Record<string, string>>({});
  const [testeTexto, setTesteTexto] = useState("Oi! Teste da gestão de fluxos 💗 (só para mim)");
  const [testeConferi, setTesteConferi] = useState(false);
  const [arrastando, setArrastando] = useState<null | { id: string; nome: string; origem: ColunaId; x: number; y: number }>(null);
  const [colunaAlvo, setColunaAlvo] = useState<ColunaId | null>(null);
  const [enviadosPorRemetente, setEnviadosPorRemetente] = useState<Record<string, number>>({});
  const [filaResumo, setFilaResumo] = useState<any>(null);
  const [mostrarNumeros, setMostrarNumeros] = useState(true);
  const [novoNome, setNovoNome] = useState("");
  const [novoNumero, setNovoNumero] = useState("");
  const [novoPrincipal, setNovoPrincipal] = useState(false);
  const [novoLimite, setNovoLimite] = useState(10);
  const [consultandoApi, setConsultandoApi] = useState(false);
  const [qrUrl, setQrUrl] = useState("");
  const [horaInicioInput, setHoraInicioInput] = useState("8");
  const [horaFimInput, setHoraFimInput] = useState("20");
  const [erroHorario, setErroHorario] = useState("");

  const carregar = useCallback(async () => {
    try {
      const r = await carregarGestao();
      setCfg(r.config as ConfigGestao);
      setHoraInicioInput(String((r.config as ConfigGestao).horaInicio ?? 8));
      setHoraFimInput(String((r.config as ConfigGestao).horaFim ?? 20)); setPessoas(r.pessoas as Pessoa[]);
      setCampanha(r.campanha); setAvisos(r.avisos); setErro("");
      setEnviadosPorRemetente((r as any).enviadosHojePorRemetente ?? {});
      setFilaResumo((r as any).filaResumo ?? null);
    } catch (e) { setErro(e instanceof Error ? e.message : "Erro ao carregar."); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  if (!cfg) return <p className="p-4">{erro || "Carregando gestão de fluxos…"}</p>;

  const salvar = async (novo: ConfigGestao, aviso = "Salvo.") => {
    setCfg(novo);
    try { await salvarConfigGestao({ data: { config: novo } }); setMsg(aviso); setErro(""); }
    catch (e) { setErro(e instanceof Error ? e.message : "Erro ao salvar."); }
  };
  const salvarHorario = async () => {
    const erroJanela = validarJanelaFollowup(horaInicioInput, horaFimInput);
    if (erroJanela) { setErroHorario(erroJanela); return; }
    setErroHorario("");
    const horaInicio = Number(horaInicioInput), horaFim = Number(horaFimInput);
    await salvar({ ...cfg, horaInicio, horaFim },
      `Horário do follow-up salvo: conversão das ${horaInicio}h às ${horaFim}h (Brasília). Compra e reset seguem a qualquer hora.`);
    try {
      const { data } = await supabase.from("app_settings").select("value").eq("key", "oferta_24h").maybeSingle();
      if (data?.value) {
        const oferta = JSON.parse(data.value);
        oferta.followup = { ...(oferta.followup ?? {}), horaInicio, horaFim };
        const { error } = await supabase.from("app_settings")
          .upsert([{ key: "oferta_24h", value: JSON.stringify(oferta) }], { onConflict: "key" });
        if (error) throw error;
      }
    } catch (e) {
      setErroHorario(`Horário salvo nos Fluxos, mas não sincronizou com o follow-up da oferta: ${e instanceof Error ? e.message : "erro desconhecido"}`);
    }
  };
  const mutFluxo = (id: string, fn: (f: Fluxo) => Fluxo) =>
    salvar({ ...cfg, fluxos: cfg.fluxos.map((f) => (f.id === id ? fn(structuredClone(f)) : f)) });
  const mutBloco = (fluxoId: string, blocoId: string, patch: Partial<BlocoFluxo>) =>
    mutFluxo(fluxoId, (f) => ({ ...f, aprovacao: patch.texto !== undefined ? null : f.aprovacao,
      blocos: f.blocos.map((b) => (b.id === blocoId ? { ...b, ...patch } : b)) }));

  return (
    <div className="space-y-3 p-2 sm:p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-pink-300 bg-pink-50/60 p-3 shadow-sm">
        <h2 className="text-base font-bold tracking-tight">Fluxos de mensagens</h2>
        <span className="text-sm font-semibold">Disparo geral:</span>
        <Interruptor rotulo="Interruptor geral de disparo" ligado={cfg.disparoGeral}
          onChange={(v) => void salvar({ ...cfg, disparoGeral: v },
            v ? "Geral LIGADO — ainda precisa fluxo + coluna ligados e sua aprovação." : "Geral DESLIGADO: nada dispara.")} />
        <span className="text-xs opacity-80">
          Nasce desligado. Fluxo ou coluna desligados não disparam nem com o geral ligado.
          Janela {cfg.horaInicio}h–{cfg.horaFim}h. Atraso dos últimos {cfg.backfillDias} dias
          entra na fila alternada com quem chegou hoje, 1 a cada {cfg.intervaloFilaMinutos}min.
        </span>
      </div>

      <div className={`flex flex-wrap items-center gap-3 rounded-2xl border-2 p-3 shadow-sm ${cfg.followupRecuperacaoAtivo ? "border-red-500 bg-red-50" : "border-gray-400 bg-gray-50"}`}>
        <strong className="flex items-center gap-1.5 text-base"><IconeComNome icone="🚨" nome="Emergência" /> Emergência — follow-up e recuperação</strong>
        <button type="button"
          className={`rounded-full px-5 py-2 text-sm font-black text-white ${cfg.followupRecuperacaoAtivo ? "bg-red-600" : "bg-green-600"}`}
          onClick={() => void salvar({ ...cfg, followupRecuperacaoAtivo: !cfg.followupRecuperacaoAtivo },
            cfg.followupRecuperacaoAtivo
              ? "Follow-up e recuperação DESLIGADOS agora. Os outros disparos continuam como estão."
              : "Follow-up e recuperação liberados (ainda precisa geral + fluxo + coluna + sua aprovação).")}>
          {cfg.followupRecuperacaoAtivo ? "⛔ DESLIGAR follow-up/recuperação AGORA" : "▶ Ligar follow-up/recuperação"}
        </button>
        <span className="text-xs font-semibold">
          {cfg.followupRecuperacaoAtivo
            ? "Ligado. Um toque desliga só follow-up e recuperação, sem mexer nos outros disparos."
            : "DESLIGADO (nasce assim): follow-up e recuperação não disparam. Os outros disparos não são afetados."}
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
        <div className="flex flex-wrap items-end gap-2 rounded-xl border border-pink-300 bg-pink-50/60 p-2">
          <strong className="text-xs">🕗 Horário do follow-up (conversão)</strong>
          <label className="text-xs font-semibold">Das
            <input type="number" min={0} max={23} className="mx-1 w-16 rounded border px-2 py-1"
              value={horaInicioInput} onChange={(e) => setHoraInicioInput(e.target.value)} />h
          </label>
          <label className="text-xs font-semibold">às
            <input type="number" min={1} max={24} className="mx-1 w-16 rounded border px-2 py-1"
              value={horaFimInput} onChange={(e) => setHoraFimInput(e.target.value)} />h
          </label>
          <button type="button" onClick={() => void salvarHorario()}
            className="rounded-full bg-pink-600 px-4 py-1.5 text-xs font-black text-white">Salvar horário</button>
          <span className="text-xs opacity-80">Padrão 8h–20h (Brasília). Vale para quem cadastrou e não comprou; compra e reset de senha vão a qualquer hora.</span>
          {erroHorario && <p className="w-full text-sm font-semibold text-red-500">{erroHorario}</p>}
        </div>
      </div>


      <div className="rounded-2xl border-2 border-pink-500 bg-pink-50 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <strong className="text-base">🔀 Fila alternada: 1 atrasado + 1 do dia</strong>
          <Interruptor rotulo="Fila alternada atrasado e hoje" ligado={cfg.filaAlternada}
            onChange={(v) => void salvar({ ...cfg, filaAlternada: v },
              v ? "Fila alternada ligada: atrasado (15 dias) e hoje, um de cada vez."
                : "Fila alternada desligada: volta o lote pequeno antigo.")} />
          <label className="text-xs font-semibold">1 envio a cada
            <input type="number" min={30} max={240} step={5} className="mx-1 w-16 rounded border px-2 py-1"
              defaultValue={cfg.intervaloFilaMinutos} key={`fila-min-${cfg.intervaloFilaMinutos}`}
              onBlur={(e) => void salvar({ ...cfg,
                intervaloFilaMinutos: Math.min(240, Math.max(30, Number(e.target.value) || 30)) },
                "Intervalo da fila salvo (mínimo 30min, anti-ban).")} />
            minutos (mín. 30)
          </label>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-center md:grid-cols-4">
          <div className="rounded-xl bg-white p-3">
            <div className="text-2xl font-black text-pink-600">{filaResumo?.atrasados ?? "—"}</div>
            <div className="text-xs font-bold">atrasados (últimos 15 dias)</div>
          </div>
          <div className="rounded-xl bg-white p-3">
            <div className="text-2xl font-black text-green-600">{filaResumo?.hoje ?? "—"}</div>
            <div className="text-xs font-bold">chegaram hoje</div>
          </div>
          <div className="rounded-xl bg-white p-3">
            <div className="text-lg font-black">
              {filaResumo?.proximaOrigem === "hoje" ? "👉 pessoa de hoje" : "👉 atrasado"}</div>
            <div className="text-xs font-bold">próxima vez na fila</div>
          </div>
          <div className="rounded-xl bg-white p-3">
            <div className="text-lg font-black">{cfg.horaInicio}h–{cfg.horaFim}h</div>
            <div className="text-xs font-bold">conversão {cfg.horaInicio}h–{cfg.horaFim}h (Brasília) · compra e reset a qualquer hora</div>
          </div>
        </div>
        <p className="mt-2 text-xs opacity-80">
          Sequência: atrasado → hoje → atrasado → hoje… Um lado vazio, o outro anda.
          Antes de cada envio a API é conferida e o número sai do rodízio abaixo
          (principal protegido). Só sai da fila depois que a API confirma;
          falhou ou a API caiu, a pessoa continua na fila, na mesma vez.
          {filaResumo?.foraDos15Dias ? ` ${filaResumo.foraDos15Dias} pessoa(s) fora dos 15 dias não entram.` : ""}
        </p>
      </div>

      <div className="rounded-2xl border-2 border-green-500 p-3">
        <button type="button" onClick={() => setMostrarNumeros(!mostrarNumeros)}
          className="w-full rounded-xl bg-green-600 px-4 py-3 text-left text-base font-black text-white shadow">
          <IconeComNome icone="📱" nome="Números que mandam" /> Números que mandam — escolher quais entram no rodízio {mostrarNumeros ? "▲" : "▼"}
          <span className="block text-xs font-semibold opacity-90">
            {cfg.remetentes.filter((r) => r.ativo && !(cfg.protegerPrincipal && r.principal)).length} ativo(s) no rodízio ·
            principal {cfg.protegerPrincipal ? "protegido (não manda recuperação)" : "pode mandar"} ·
            teto por número + fila anti-ban
          </span>
        </button>
        {mostrarNumeros && (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={consultandoApi}
                className="rounded-full bg-green-700 px-4 py-2 text-sm font-black text-white disabled:opacity-60"
                onClick={async () => {
                  setConsultandoApi(true); setErro("");
                  try {
                    const r: any = await consultarNumerosApi();
                    setCfg({ ...cfg, remetentes: r.remetentes });
                    setMsg(`API consultada: ${r.conectados} conectado(s) de ${r.total} número(s). Novo entra desligado; final 47 é o padrão protegido.`);
                  } catch (e) { setErro(e instanceof Error ? e.message : "Erro ao consultar a API."); }
                  finally { setConsultandoApi(false); }
                }}>{consultandoApi ? "Consultando API…" : "🔎 Consultar API — quem está conectado"}</button>
              <span className="text-xs opacity-80">Consultar não liga disparo nem número. Desconectado sai do rodízio.</span>
            </div>
            {qrUrl && (
              <div className="rounded-xl border-2 border-green-600 bg-white p-3 text-sm">
                <strong>📷 Escaneie o QR com o celular do número novo:</strong>{" "}
                <a className="font-black text-green-700 underline" href={qrUrl} target="_blank" rel="noreferrer">abrir página do QR</a>
                <span className="block text-xs opacity-80">Depois de escanear, toque em “Consultar API” — o número entra na lista DESLIGADO e você liga se quiser.</span>
              </div>
            )}
            <label className="flex items-center gap-2 text-sm font-bold">
              <input type="checkbox" checked={cfg.protegerPrincipal}
                onChange={(e) => void salvar({ ...cfg, protegerPrincipal: e.target.checked },
                  e.target.checked ? "Principal protegido: fora do rodízio." : "Principal liberado para o rodízio (cuidado).")} />
              Proteger meu número principal (ele não entra no rodízio de recuperação)
            </label>
            {cfg.remetentes.length === 0 && (
              <p className="text-sm opacity-80">Nenhum número cadastrado ainda. Adicione os números conectados na API;
                sem número ativo no rodízio, a fila pausa e ninguém recebe pelo número principal.</p>
            )}
            <div className="grid gap-2 md:grid-cols-2">
              {cfg.remetentes.map((r) => (
                <article key={r.id} className={`rounded-xl border-2 p-3 ${r.ativo ? "border-green-500 bg-green-50" : "opacity-75"}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>{r.nome}</strong>
                    {r.principal && <span className="rounded-full bg-pink-600 px-2 text-[11px] font-bold text-white">PRINCIPAL{r.padrao ? " · final 47" : ""}</span>}
                    <span className={`rounded-full px-2 text-[11px] font-bold text-white ${r.statusApi === "conectado" ? "bg-green-600" : r.statusApi === "desconectado" ? "bg-red-600" : "bg-zinc-500"}`}>
                      {r.statusApi === "conectado" ? "● conectado na API" : r.statusApi === "desconectado" ? "○ desconectado" : "? não consultado"}</span>
                    <span className="text-sm">{r.numero}</span>
                    <span className="ml-auto">
                      <Interruptor rotulo={`Número ${r.nome} no rodízio`} ligado={r.ativo}
                        onChange={(v) => void salvar({ ...cfg, remetentes: cfg.remetentes.map((x) => x.id === r.id ? { ...x, ativo: v } : x) },
                          v ? `${r.nome} entrou no rodízio.` : `${r.nome} saiu do rodízio.`)} />
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span>Hoje: <strong>{enviadosPorRemetente[r.id] ?? 0}/{r.limitePorDia}</strong></span>
                    <label>máx/dia
                      <input type="number" min={1} max={30} className="ml-1 w-16 rounded border px-1 py-0.5"
                        defaultValue={r.limitePorDia} key={`${r.id}-${r.limitePorDia}`}
                        onBlur={(e) => void salvar({ ...cfg, remetentes: cfg.remetentes.map((x) => x.id === r.id
                          ? { ...x, limitePorDia: Math.min(30, Math.max(1, Number(e.target.value) || 10)) } : x) })} />
                    </label>
                    <label><input type="checkbox" checked={r.principal}
                      onChange={(e) => void salvar({ ...cfg, remetentes: cfg.remetentes.map((x) => ({
                        ...x, principal: x.id === r.id ? e.target.checked : (e.target.checked ? false : x.principal) })) })} /> é o principal</label>
                    <button className="ml-auto font-bold text-red-600"
                      onClick={() => { if (window.confirm(`Tirar ${r.nome} (${r.numero}) dos números que mandam?`))
                        void salvar({ ...cfg, remetentes: cfg.remetentes.filter((x) => x.id !== r.id) }); }}>
                      tirar</button>
                  </div>
                  {r.principal && cfg.protegerPrincipal && <p className="mt-1 text-[11px] font-semibold text-pink-700">Protegido: mesmo ligado, não manda recuperação.</p>}
                </article>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-2 rounded-xl bg-green-50 p-3">
              <label className="text-xs font-bold">Nome
                <input className="mt-1 block rounded border px-2 py-1" value={novoNome} placeholder="Ex.: Live 2"
                  onChange={(e) => setNovoNome(e.target.value)} /></label>
              <label className="text-xs font-bold">Número conectado na API
                <input className="mt-1 block rounded border px-2 py-1" value={novoNumero} placeholder="31 9...."
                  onChange={(e) => setNovoNumero(e.target.value)} /></label>
              <label className="text-xs font-bold">Máx/dia
                <input type="number" min={1} max={30} className="mt-1 block w-20 rounded border px-2 py-1"
                  value={novoLimite} onChange={(e) => setNovoLimite(Number(e.target.value) || 10)} /></label>
              <label className="text-xs font-bold"><input type="checkbox" checked={novoPrincipal}
                onChange={(e) => setNovoPrincipal(e.target.checked)} /> é meu principal</label>
              <button className="rounded bg-green-600 px-4 py-2 text-sm font-black text-white"
                onClick={() => {
                  const numero = novoNumero.replace(/\D/g, "");
                  if (numero.length < 10) { setErro("Número inválido: digite com DDD."); return; }
                  if (cfg.remetentes.some((r) => r.numero.replace(/\D/g, "") === numero)) { setErro("Esse número já está na lista."); return; }
                  const novo: RemetenteWhatsApp = { id: `remetente-${numero}`, nome: novoNome.trim() || "Número",
                    numero, principal: novoPrincipal, ativo: false,
                    limitePorDia: Math.min(30, Math.max(1, novoLimite)) };
                  void salvar({ ...cfg, remetentes: [...cfg.remetentes.map((r) => novoPrincipal ? { ...r, principal: false } : r), novo] },
                    "Número adicionado DESLIGADO. Ligue só os que vão mandar.");
                  setNovoNome(""); setNovoNumero(""); setNovoPrincipal(false);
                }}>+ Adicionar número</button>
              <button className="rounded bg-zinc-900 px-4 py-2 text-sm font-black text-white"
                onClick={async () => {
                  setErro(""); setQrUrl("");
                  try {
                    const r: any = await registrarNumeroQr({ data: { numero: novoNumero, nome: novoNome } });
                    setQrUrl(r.qrUrl);
                    setMsg("Sessão registrada. Abra a página do QR e escaneie com o celular desse número.");
                  } catch (e) { setErro(e instanceof Error ? e.message : "Erro ao gerar o QR."); }
                }}>📷 Adicionar por QR</button>
              <span className="w-full text-[11px] opacity-75">Nasce desligado. O rodízio alterna só entre os LIGADOS, respeitando o teto de cada um.
                Antes de cada envio a API é conferida; caiu ou bateu teto, a pessoa continua na fila.</span>
            </div>
          </div>
        )}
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
        {(["kanban", "fluxos", "campanha"] as const).map((s) => (
          <button key={s} onClick={() => setSecao(s)}
            className={`rounded-full px-4 py-1 text-sm font-bold capitalize ${secao === s ? "bg-pink-600 text-white" : "border"}`}>
            {s === "campanha" ? "Campanha / funil" : s === "kanban" ? "Quadro" : "Fluxos"}
          </button>
        ))}
      </nav>

      {secao === "fluxos" && (
        <div className="space-y-6">
          <p className="rounded-xl border p-3 text-sm">
            <strong>Reset de senha</strong> a qualquer hora · <strong>login/cadastro 15 min e não pagou</strong> e
            <strong> pagamento Pix/cartão pendente 15 min</strong> são conversão, só das 8h às 20h.
            Todos nascem desligados e só disparam com sua aprovação.
          </p>
          <BoasVindasExistentes />
          {cfg.fluxos.map((fluxo) => (
            <section key={fluxo.id} className="rounded-2xl border p-4">
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="font-bold">{fluxo.nome}</h3>
                <Interruptor rotulo={`Fluxo ${fluxo.nome}`} ligado={fluxo.ativo}
                  onChange={(v) => void mutFluxo(fluxo.id, (f) => ({ ...f, ativo: v }))} />
                <span className={`text-xs font-semibold ${fluxo.aprovacao ? "text-green-600" : "text-red-500"}`}>
                  {fluxo.aprovacao
                    ? <><IconeComNome icone="✅" nome="Aprovado" /> Aprovado por você para: {fluxo.aprovacao.quemAprovado}</>
                    : <><IconeComNome icone="⛔" nome="Sem aprovação" /> Sem sua aprovação inicial — não dispara</>}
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

      {secao === "kanban" && (<>
        <p className="text-xs opacity-80">Arraste o card pela mãozinha ⠿ e solte na coluna. Ao soltar, confirma antes de mover e acionar o fluxo.</p>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {cfg.colunas.map((coluna) => {
            const daColuna = pessoas.filter((p) => p.coluna === coluna.id);
            return (
              <section key={coluna.id} data-coluna-kanban={coluna.id}
                className={`rounded-2xl border p-3 ${colunaAlvo === coluna.id && arrastando && arrastando.origem !== coluna.id ? "border-pink-500 bg-pink-50 ring-2 ring-pink-300" : ""}`}>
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
                    <article key={p.id} className={`rounded-xl border bg-white/60 p-2 text-sm ${arrastando?.id === p.id ? "opacity-40" : ""}`}>
                      <span role="button" aria-label={`Arrastar ${p.nome}`} 
                        className="mr-1 cursor-grab touch-none select-none rounded bg-pink-100 px-1.5 py-0.5 font-black text-pink-700 active:cursor-grabbing"
                        onPointerDown={(e) => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture(e.pointerId);
                          setArrastando({ id: p.id, nome: p.nome, origem: coluna.id, x: e.clientX, y: e.clientY }); }}
                        onPointerMove={(e) => { if (!arrastando || arrastando.id !== p.id) return;
                          setArrastando({ ...arrastando, x: e.clientX, y: e.clientY });
                          const alvo = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-coluna-kanban]") as HTMLElement | null;
                          setColunaAlvo((alvo?.dataset.colunaKanban as ColunaId) ?? null); }}
                        onPointerUp={async (e) => { const destino = colunaAlvo; const arr = arrastando;
                          setArrastando(null); setColunaAlvo(null);
                          if (!arr || !destino || destino === arr.origem) return;
                          const colDestino = cfg.colunas.find((c) => c.id === destino);
                          const fluxo = cfg.fluxos.find((f) => f.id === colDestino?.fluxoId);
                          if (!window.confirm(`Mover ${arr.nome} para ${colDestino?.nome ?? destino}?${fluxo ? ` Aciona o fluxo "${fluxo.nome}" se geral + coluna + fluxo estiverem ligados e aprovados.` : " Coluna sem fluxo ligado."}`)) return;
                          try { const r = await moverManual({ data: { pessoaId: arr.id, destino, confirmado: true } });
                            setMsg(r.motivo + (r.disparou ? " Mensagem disparada." : "")); void carregar(); }
                          catch (err) { setErro(err instanceof Error ? err.message : "Erro ao mover."); } }}
                        onPointerCancel={() => { setArrastando(null); setColunaAlvo(null); }}><IconeComNome icone="⠿" nome="Arrastar para outra coluna" /></span>
                      <strong>{p.nome}</strong> <span className="opacity-75">{p.telefone}</span>
                      <div className="text-[11px] opacity-75">
                        {p.manual ? `movida por você (automático: ${p.automatica}) · ` : "automático · "}
                        {coluna.id === "pendentes" && p.diasParado > 0 ? `parada há ${p.diasParado} dia(s) · ` : ""}
                        {p.minutosNaColuna}min na coluna
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
        {arrastando && <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 border-pink-500 bg-white px-3 py-2 text-sm font-bold shadow-xl"
          style={{ left: arrastando.x, top: arrastando.y }}>{arrastando.nome}</div>}
      </>)}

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
