import { useQuery } from "@tanstack/react-query";
import { Loader2, Trophy } from "lucide-react";
import { fetchUserPointsRanking } from "@/lib/ranking.functions";

export function RankingUsuarios() {
  const { data: ranking = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["ranking-usuarios-pontos"],
    queryFn: () => fetchUserPointsRanking(),
    // Sempre relê ao abrir a tela (ponto gravado no simulado aparece
    // ao voltar) e falha rápido mostrando a causa, sem girar à toa.
    refetchOnMount: "always",
    retry: 1,
  });

  return (
    <section className="glass mx-auto max-w-4xl space-y-3 rounded-3xl p-4 shadow-card sm:p-5">
      <div>
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <Trophy className="h-5 w-5 text-warning" />
          Ranking de usuários
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Melhores pontuações e mais acertos desta semana (segunda a domingo).
          Todo mundo aparece, sem corte — cada acerto conta, mesmo abaixo de 25. 💖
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
        <p className="text-xs font-semibold text-muted-foreground">
          {ranking.length} pessoa(s) no ranking — role para ver todas, em ordem.
        </p>
        <ol className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
          {ranking.map((entry, index) => (
            <li
              key={entry.userId}
              className={`flex items-center gap-3 rounded-2xl border p-3 ${
                entry.isCurrentUser
                  ? "border-primary/40 bg-primary/10"
                  : "border-white/10 bg-white/5"
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 text-sm font-bold">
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
        </>
      )}
    </section>
  );
}
