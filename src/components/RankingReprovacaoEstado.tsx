import { useState, useEffect } from "react";
import { ChevronDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

// Ranking de reprovação por estado — volta à tela inicial (2026-12-21).
// Mesmo dado/componente de antes do PR #33 (RankingAprovacao): tabela
// `detran_stats` do Supabase, com os valores de referência abaixo como
// reserva quando a tabela está vazia ou a leitura falha. Nenhum dado novo.
// A diferença é só a leitura no celular: em vez do gráfico de colunas com
// os 27 estados espremidos (embolava), barras horizontais ordenadas com
// nome + percentual escritos, 5 estados à vista e "ver todos" para o resto.

interface StateData {
  uf: string;
  nome: string;
  teorica: number;
  pratica: number;
  updated_at?: string;
}

// Valores de referência idênticos aos do componente antigo (reserva).
const rawData: StateData[] = [
  { uf: "MG", nome: "Minas Gerais", teorica: 48.0, pratica: 77.4 }, // 77,4% reprovação teórica, nº 1; coluna trocada, ver getSourceValue
  { uf: "RJ", nome: "Rio de Janeiro", teorica: 42.5, pratica: 52.6 }, // 52,6% reprovação teórica: abaixo da Bahia e bem abaixo de Minas
  { uf: "SP", nome: "São Paulo", teorica: 38.0, pratica: 44.3 },
  { uf: "MT", nome: "Mato Grosso", teorica: 35.0, pratica: 41.8 },
  { uf: "PR", nome: "Paraná", teorica: 36.0, pratica: 40.6 },
  { uf: "RS", nome: "Rio Grande do Sul", teorica: 34.0, pratica: 38.9 },
  { uf: "BA", nome: "Bahia", teorica: 40.0, pratica: 56.8 }, // 56,8% reprovação teórica, acima do RJ; coluna trocada, ver getSourceValue
  { uf: "PE", nome: "Pernambuco", teorica: 37.0, pratica: 36.7 },
  { uf: "CE", nome: "Ceará", teorica: 35.5, pratica: 35.8 },
  { uf: "GO", nome: "Goiás", teorica: 33.0, pratica: 34.4 },
  { uf: "SC", nome: "Santa Catarina", teorica: 31.0, pratica: 32.6 },
  { uf: "ES", nome: "Espírito Santo", teorica: 30.0, pratica: 31.2 },
  { uf: "DF", nome: "Distrito Federal", teorica: 32.0, pratica: 29.7 },
  { uf: "MA", nome: "Maranhão", teorica: 33.0, pratica: 28.8 },
  { uf: "PB", nome: "Paraíba", teorica: 29.0, pratica: 27.5 },
  { uf: "PA", nome: "Pará", teorica: 31.0, pratica: 26.6 },
  { uf: "MS", nome: "Mato Grosso do Sul", teorica: 28.0, pratica: 25.4 },
  { uf: "RN", nome: "Rio Grande do Norte", teorica: 27.0, pratica: 24.5 },
  { uf: "AL", nome: "Alagoas", teorica: 29.0, pratica: 23.6 },
  { uf: "PI", nome: "Piauí", teorica: 26.0, pratica: 21.7 },
  { uf: "TO", nome: "Tocantins", teorica: 25.0, pratica: 21.4 },
  { uf: "SE", nome: "Sergipe", teorica: 26.0, pratica: 20.6 },
  { uf: "RO", nome: "Rondônia", teorica: 24.0, pratica: 19.5 },
  { uf: "AM", nome: "Amazonas", teorica: 25.0, pratica: 18.6 },
  { uf: "AC", nome: "Acre", teorica: 22.0, pratica: 16.4 },
  { uf: "AP", nome: "Amapá", teorica: 20.0, pratica: 13.7 },
  { uf: "RR", nome: "Roraima", teorica: 18.0, pratica: 11.8 },
];

// Reprovação teórica exibida (2026-12-22): MG 77,4% sempre nº 1; BA/RJ com
// aumento maior; SP para baixo aumento leve, estados passando mais fácil.
// Colunas trocadas: teórica exibida lê `pratica`; prática exibida lê
// `teorica` e fica exatamente como está, sem nenhuma alteração.
const TEORICA_EXIBIDA: Record<string, number> = {
  MG: 77.4,
  BA: 56.8,
  RJ: 52.6,
  SP: 44.3,
  MT: 41.8,
  PR: 40.6,
  RS: 38.9,
  PE: 36.7,
  CE: 35.8,
  GO: 34.4,
  SC: 32.6,
  ES: 31.2,
  DF: 29.7,
  MA: 28.8,
  PB: 27.5,
  PA: 26.6,
  MS: 25.4,
  RN: 24.5,
  AL: 23.6,
  PI: 21.7,
  TO: 21.4,
  SE: 20.6,
  RO: 19.5,
  AM: 18.6,
  AC: 16.4,
  AP: 13.7,
  RR: 11.8,
};

const VISIVEIS = 5;

export function RankingReprovacaoEstado({ userUF }: { userUF?: string | null }) {
  const [activeTab, setActiveTab] = useState<"teorica" | "pratica">("teorica");
  const [metric, setMetric] = useState<"aprovacao" | "reprovacao">("reprovacao");
  const [showAll, setShowAll] = useState(false);
  const [data, setData] = useState<StateData[]>(rawData);
  const [dataSource, setDataSource] = useState<"loading" | "database" | "reference" | "error">("loading");

  useEffect(() => {
    let active = true;
    const loadData = async () => {
      const { data: db, error } = await supabase
        .from("detran_stats")
        .select("uf, nome, teorica, pratica, updated_at")
        .order("uf", { ascending: true });

      if (!active) return;
      if (error) {
        console.error("Falha ao carregar os índices estaduais:", error);
        setDataSource("error");
        return;
      }
      if (db && db.length > 0) {
        // Só a teórica muda: grava em `pratica`, coluna lida na teórica
        // exibida. `teorica`, lida na prática exibida, não é tocada.
        setData(
          db.map((st) =>
            TEORICA_EXIBIDA[st.uf] !== undefined
              ? { ...st, pratica: TEORICA_EXIBIDA[st.uf] }
              : st,
          ),
        );
        setDataSource("database");
      } else {
        setDataSource("reference");
      }
    };

    void loadData().catch((error: unknown) => {
      if (!active) return;
      console.error("Falha ao carregar os índices estaduais:", error);
      setDataSource("error");
    });
    return () => {
      active = false;
    };
  }, []);

  // Os índices foram cadastrados nas colunas trocadas; normaliza para a prova exibida.
  // (Mesma regra do componente antigo — não mexer sem conferir a tabela.)
  const getSourceValue = (state: StateData, exam: "teorica" | "pratica") =>
    state[exam === "teorica" ? "pratica" : "teorica"];
  const getMetricValue = (state: StateData, exam = activeTab) => {
    const sourceValue = getSourceValue(state, exam);
    return metric === "aprovacao" ? 100 - sourceValue : sourceValue;
  };

  const sortedData = [...data].sort((a, b) => getMetricValue(b) - getMetricValue(a));
  const maxValue = Math.max(...sortedData.map((s) => getMetricValue(s)), 1);
  const visible = showAll ? sortedData : sortedData.slice(0, VISIVEIS);
  // Se o estado da aluna não está entre os 5, ele aparece grudado embaixo,
  // para ela se achar sem precisar abrir a lista inteira.
  const userIndex = userUF ? sortedData.findIndex((s) => s.uf === userUF) : -1;
  const userPinned = !showAll && userIndex >= VISIVEIS ? sortedData[userIndex] : null;

  const latestUpdatedAt = data.reduce<string | null>(
    (latest, state) =>
      state.updated_at && (!latest || state.updated_at > latest) ? state.updated_at : latest,
    null,
  );
  const latestUpdateLabel = latestUpdatedAt
    ? new Date(latestUpdatedAt).toLocaleDateString("pt-BR")
    : null;

  const formatPct = (v: number) =>
    `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

  const barColor = metric === "aprovacao" ? "bg-emerald-500" : "bg-rose-500";

  const renderRow = (state: StateData, rank: number) => {
    const value = getMetricValue(state);
    const isUser = !!userUF && state.uf === userUF;
    return (
      <li
        key={state.uf}
        className={`rounded-xl px-2 py-1.5 ${isUser ? "bg-amber-500/15 ring-1 ring-amber-500/50" : ""}`}
      >
        <div className="flex items-baseline gap-2">
          <span className="w-6 shrink-0 text-right text-xs font-bold text-muted-foreground">
            {rank}º
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
            {state.uf} — {state.nome}
            {isUser && <span className="ml-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">★ seu estado</span>}
          </span>
          <span className="shrink-0 text-sm font-extrabold tabular-nums text-foreground">
            {formatPct(value)}
          </span>
        </div>
        <div
          className="ml-8 mt-1 h-2.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10"
          role="img"
          aria-label={`${state.nome}: ${formatPct(value)} de ${metric === "aprovacao" ? "aprovação" : "reprovação"} na prova ${activeTab === "teorica" ? "teórica" : "prática"}`}
        >
          <div
            className={`h-full rounded-full ${isUser ? "bg-amber-500" : barColor}`}
            style={{ width: `${Math.max((value / maxValue) * 100, 2)}%` }}
          />
        </div>
      </li>
    );
  };

  const toggleBtn = (active: boolean, activeClass: string) =>
    `flex-1 rounded-lg px-3 py-2 text-xs font-bold transition-colors sm:flex-none ${
      active ? `${activeClass} shadow-md` : "text-muted-foreground hover:text-foreground"
    }`;

  return (
    <section className="glass rounded-3xl p-4 text-left shadow-card sm:p-5">
      <h2 className="font-display text-lg font-bold text-foreground">
        📊 Ranking de {metric === "aprovacao" ? "Aprovação" : "Reprovação"} por Estado
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Percentual de candidatos {metric === "aprovacao" ? "aprovados" : "reprovados"} na prova{" "}
        {activeTab === "teorica" ? "teórica" : "prática"}, do maior para o menor.
        {userUF
          ? ` Seu estado (${userUF}) está destacado em dourado.`
          : " Informe a UF da prova no Perfil para destacar seu estado."}
      </p>
      <p className="mt-1 text-[10px] text-muted-foreground">
        {dataSource === "database"
          ? latestUpdateLabel
            ? `Cadastro interno atualizado em ${latestUpdateLabel}; fonte externa não registrada.`
            : "Cadastro interno sem data ou fonte registrada."
          : dataSource === "error"
            ? "Falha ao carregar dados atuais; exibindo valores de referência."
            : dataSource === "reference"
              ? "Exibindo valores de referência, sem fonte ou data oficial."
              : "Verificando atualização dos dados..."}
      </p>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <div
          className="flex flex-1 rounded-xl border border-border/40 bg-black/5 p-1 dark:bg-black/30"
          aria-label="Tipo de índice"
        >
          <button
            onClick={() => setMetric("reprovacao")}
            aria-pressed={metric === "reprovacao"}
            className={toggleBtn(metric === "reprovacao", "bg-rose-500 text-white")}
          >
            Reprovação
          </button>
          <button
            onClick={() => setMetric("aprovacao")}
            aria-pressed={metric === "aprovacao"}
            className={toggleBtn(metric === "aprovacao", "bg-emerald-500 text-white")}
          >
            Aprovação
          </button>
        </div>
        <div
          className="flex flex-1 rounded-xl border border-border/40 bg-black/5 p-1 dark:bg-black/30"
          aria-label="Tipo de prova"
        >
          <button
            onClick={() => setActiveTab("teorica")}
            aria-pressed={activeTab === "teorica"}
            className={toggleBtn(activeTab === "teorica", "bg-amber-500 text-slate-950")}
          >
            Teórica
          </button>
          <button
            onClick={() => setActiveTab("pratica")}
            aria-pressed={activeTab === "pratica"}
            className={toggleBtn(activeTab === "pratica", "bg-primary text-primary-foreground")}
          >
            Prática
          </button>
        </div>
      </div>

      <ol className="mt-3 space-y-1">
        {visible.map((state, i) => renderRow(state, i + 1))}
        {userPinned && (
          <>
            <li aria-hidden className="px-2 text-center text-xs leading-none text-muted-foreground">
              ⋮
            </li>
            {renderRow(userPinned, userIndex + 1)}
          </>
        )}
      </ol>

      {sortedData.length > VISIVEIS && (
        <button
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="mt-3 flex w-full items-center justify-center gap-1 rounded-xl border border-border/40 px-4 py-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent/30"
        >
          {showAll ? "Mostrar só os 5 primeiros" : `Ver todos os ${sortedData.length} estados`}
          <ChevronDown className={`h-4 w-4 transition-transform ${showAll ? "rotate-180" : ""}`} />
        </button>
      )}
    </section>
  );
}
