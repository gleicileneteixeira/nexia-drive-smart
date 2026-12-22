import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Loader2, Trophy } from "lucide-react";
import { fetchUserPointsRanking, type RankingPeriodo } from "@/lib/ranking.functions";

// Ranking consultável por período, desenho dela: SÓ diário e semanal
// (sem mensal). Diário = melhor pontuação de hoje; semanal = soma dos
// acertos da semana (segunda a domingo). Vale igual para aluna e
// super admin — ninguém fica sem ver, sem corte e mesmo abaixo de 25.
const PERIODOS: { id: RankingPeriodo; rotulo: string; descricao: string; vazio: string }[] = [
  {
    id: "dia",
    rotulo: "Diário",
    descricao: "Melhor pontuação de hoje — todo mundo aparece, mesmo abaixo de 25. 💖",
    vazio: "Ainda não há pontos hoje. Faça um simulado para entrar no ranking do dia.",
  },
  {
    id: "semana",
    rotulo: "Semanal",
    descricao: "Soma dos acertos da semana (segunda a domingo) — todo mundo aparece. 💖",
    vazio: "Ainda não há pontos nesta semana. Faça um simulado para entrar no ranking.",
  },
];

export function RankingUsuarios() {
  // Inicial compacta: top 3 à vista; a setinha abre a pontuação de
  // todo mundo, lista inteira com rolagem, sem corte.
  const [periodo, setPeriodo] = useState<RankingPeriodo>("dia");
  const [verTodos, setVerTodos] = useState(false);
  const atual = PERIODOS.find((p) => p.id === periodo) ?? PERIODOS[0];
  const { data: ranking = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["ranking-usuarios-pontos", periodo],
    queryFn: () => fetchUserPointsRanking({ data: { periodo } }),
    // Sempre relê ao abrir a tela/trocar de aba (ponto gravado no
    // simulado aparece ao voltar) e falha rápido mostrando a causa,
    // sem girar à toa nem tela vazia silenciosa.
    refetchOnMount: "always",
    retry: 1,
  });

  const trocarPeriodo = (p: RankingPeriodo) => {
    setPeriodo(p);
    setVerTodos(false);
  };

  return (
    <section className="glass mx-auto max-w-4xl space-y-2 rounded-3xl p-3.5 shadow-card sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold">
            <Trophy className="h-5 w-5 text-warning" />
            Ranking de usuários
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">{atual.descricao}</p>
        </div>
        <div
          role="tablist"
          aria-label="Período do ranking"
          className="flex shrink-0 rounded-full border border-white/10 bg-white/5 p-0.5"
        >
          {PERIODOS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={periodo === p.id}
              onClick={() => trocarPeriodo(p.id)}
              className={`rounded-full px-3 py-1 text-xs font-bold transition active:scale-95 ${
                periodo === p.id
                  ? "bg-primary text-primary-foreground shadow-card"
                  : "text-muted-foreground"
              }`}
            >
              {p.rotulo}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-4">
          <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Carregando ranking" />
        </div>
      ) : isError ? (
        <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-xs text-muted-foreground">
          Não foi possível carregar o ranking {periodo === "dia" ? "do dia" : "da semana"} agora.
          {error instanceof Error && error.message ? ` (${error.message})` : ""}
          <button type="button" onClick={() => void refetch()} className="ml-2 font-bold text-primary underline">
            Tentar de novo
          </button>
        </p>
      ) : ranking.length === 0 ? (
        <p className="rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-muted-foreground">
          {atual.vazio}
        </p>
      ) : (
        <>
        <ol className={verTodos ? "max-h-[520px] space-y-1.5 overflow-y-auto pr-1" : "space-y-1.5"}>
          {(verTodos ? ranking : ranking.slice(0, 3)).map((entry, index) => (
            <li
              key={entry.userId}
              className={`flex items-center gap-2.5 rounded-2xl border p-2 ${
                entry.isCurrentUser
                  ? "border-primary/40 bg-primary/10"
                  : "border-white/10 bg-white/5"
              }`}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-white/10 text-xs font-bold">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                {entry.displayName}
                {entry.isCurrentUser && (
                  <span className="ml-2 text-[10px] font-bold uppercase text-primary">Você</span>
                )}
              </span>
              <span className="shrink-0 text-right">
                {periodo === "semana" ? (
                  <>
                    <span className="block text-sm font-bold text-primary">
                      {entry.totalCorrect.toLocaleString("pt-BR")} acertos na semana
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      melhor {entry.bestCorrect}/{entry.bestTotal} · {"★".repeat(entry.stars)} · {entry.simulados} simulado{entry.simulados === 1 ? "" : "s"}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="block text-sm font-bold text-primary">
                      {entry.bestCorrect}/{entry.bestTotal} acertos
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      {"★".repeat(entry.stars)} · {entry.points.toLocaleString("pt-BR")} pts
                    </span>
                  </>
                )}
              </span>
            </li>
          ))}
        </ol>
        {ranking.length > 3 && (
          <button type="button" onClick={() => setVerTodos((v) => !v)} aria-expanded={verTodos}
            aria-label={verTodos ? "Mostrar só o top 3" : "Ver pontuação de todo mundo"}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold active:scale-95">
            {verTodos ? "Mostrar só o top 3" : `Pontuação de todo mundo (${ranking.length})`}
            <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${verTodos ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
        )}
        </>
      )}
    </section>
  );
}
