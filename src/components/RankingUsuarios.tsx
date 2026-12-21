import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Trophy } from "lucide-react";
import { fetchUserPointsRanking } from "@/lib/ranking.functions";

export function RankingUsuarios() {
  // Inicial compacta: top 5 à vista; "Ver todos" abre a lista inteira
  // com rolagem (regra de todos ordenados, sem corte, continua valendo).
  const [verTodos, setVerTodos] = useState(false);
  const { data: ranking = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["ranking-usuarios-pontos"],
    queryFn: () => fetchUserPointsRanking(),
    // Sempre relê ao abrir a tela (ponto gravado no simulado aparece
    // ao voltar) e falha rápido mostrando a causa, sem girar à toa.
    refetchOnMount: "always",
    retry: 1,
  });

  return (
    <section className="glass mx-auto max-w-4xl space-y-2 rounded-3xl p-3.5 shadow-card sm:p-4">
      <div>
        <h2 className="flex items-center gap-2 font-display text-base font-bold">
          <Trophy className="h-5 w-5 text-warning" />
          Ranking de usuários
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Melhores acertos da semana — todo mundo aparece, mesmo abaixo de 25. 💖
        </p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-4">
          <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Carregando ranking" />
        </div>
      ) : isError ? (
        <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-xs text-muted-foreground">
          Não foi possível carregar o ranking agora.
          {error instanceof Error && error.message ? ` (${error.message})` : ""}
          <button type="button" onClick={() => void refetch()} className="ml-2 font-bold text-primary underline">
            Tentar de novo
          </button>
        </p>
      ) : ranking.length === 0 ? (
        <p className="rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-muted-foreground">
          Ainda não há pontos nesta semana. Faça um simulado para entrar no ranking.
        </p>
      ) : (
        <>
        <ol className={verTodos ? "max-h-[520px] space-y-1.5 overflow-y-auto pr-1" : "space-y-1.5"}>
          {(verTodos ? ranking : ranking.slice(0, 5)).map((entry, index) => (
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
                <span className="block text-sm font-bold text-primary">
                  {entry.bestCorrect}/{entry.bestTotal} acertos
                </span>
                <span className="block text-[11px] text-muted-foreground">
                  {"★".repeat(entry.stars)} · {entry.points.toLocaleString("pt-BR")} pts
                </span>
              </span>
            </li>
          ))}
        </ol>
        {ranking.length > 5 && (
          <button type="button" onClick={() => setVerTodos((v) => !v)}
            className="w-full rounded-xl border py-2 text-xs font-semibold active:scale-95">
            {verTodos ? "Mostrar só o top 5" : `Ver todos os ${ranking.length} do ranking`}
          </button>
        )}
        </>
      )}
    </section>
  );
}
