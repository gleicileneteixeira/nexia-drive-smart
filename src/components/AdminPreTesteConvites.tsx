import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Users } from "lucide-react";
import { toast } from "sonner";
import { listarConvitesPreTeste } from "@/lib/admin-operations.server";
import { Button } from "@/components/ui/button";

interface Convite {
  id: string;
  nome: string | null;
  whatsapp: string | null;
  origem: string;
  status: string;
  nota_simulado: number | null;
  score: number | null;
  total: number | null;
  created_at: string;
  concluido_at: string | null;
  prova_agendada: string | null;
}

const STATUS_LABEL: Record<string, { texto: string; cls: string }> = {
  convidado: { texto: "Convidado", cls: "bg-secondary text-muted-foreground" },
  aceitou: { texto: "Aceitou", cls: "bg-primary/15 text-primary" },
  recusou: { texto: "Recusou", cls: "bg-destructive/15 text-destructive" },
  concluiu: { texto: "Concluiu ✓", cls: "bg-success/15 text-success" },
};

function fmtData(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Acompanhamento do pré-teste: quem foi convidado, aceitou, recusou, fez. */
export function AdminPreTesteConvites() {
  const listar = useServerFn(listarConvitesPreTeste);
  const [loading, setLoading] = useState(false);
  const [tabelaAusente, setTabelaAusente] = useState(false);
  const [convites, setConvites] = useState<Convite[] | null>(null);

  async function carregar() {
    setLoading(true);
    try {
      const res = await listar();
      setTabelaAusente(res.tabelaAusente);
      setConvites(res.convites as Convite[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível carregar.");
    } finally {
      setLoading(false);
    }
  }

  const resumo = convites
    ? {
        convidados: convites.length,
        aceitaram: convites.filter((c) => c.status === "aceitou").length,
        recusaram: convites.filter((c) => c.status === "recusou").length,
        concluiram: convites.filter((c) => c.status === "concluiu").length,
      }
    : null;

  return (
    <div className="glass rounded-2xl p-4 space-y-3">
      <h2 className="flex items-center gap-2 font-display font-bold">
        <Users className="h-5 w-5 text-primary" />
        Acompanhamento do pré-teste
      </h2>
      <p className="text-sm text-muted-foreground">
        Quem você chamou pelo link, quem fez e com que nota — para você
        cutucar o povo e acompanhar como cada pessoa está, inclusive quem
        está com prova agendada. Cada link vale uma vez só.
      </p>
      <Button onClick={carregar} disabled={loading}>
        {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
        {convites ? "Atualizar lista" : "Ver quem está fazendo"}
      </Button>

      {tabelaAusente && (
        <p className="rounded-xl border border-amber-400/50 bg-amber-400/10 p-3 text-sm">
          A tabela de acompanhamento (<code>pre_teste_convites</code>) ainda não
          existe no Supabase. Cole uma vez o SQL da migration{" "}
          <code>20261214120000_pre_teste_convites.sql</code> no SQL Editor e a
          lista começa a registrar.
        </p>
      )}

      {resumo && !tabelaAusente && (
        <>
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            <span className="rounded-full bg-secondary px-3 py-1">{resumo.convidados} convites</span>
            <span className="rounded-full bg-primary/15 px-3 py-1 text-primary">{resumo.aceitaram} aceitaram</span>
            <span className="rounded-full bg-destructive/15 px-3 py-1 text-destructive">{resumo.recusaram} recusaram</span>
            <span className="rounded-full bg-success/15 px-3 py-1 text-success">{resumo.concluiram} concluíram</span>
          </div>
          {convites && convites.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Ninguém convidado ainda. Assim que alguém fizer 25+ no simulado
              ou você gerar um link, aparece aqui.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/40 text-left text-xs uppercase text-muted-foreground">
                    <th className="px-2 py-2">Pessoa</th>
                    <th className="px-2 py-2">Origem</th>
                    <th className="px-2 py-2">Status</th>
                    <th className="px-2 py-2">Simulado</th>
                    <th className="px-2 py-2">Pré-teste</th>
                    <th className="px-2 py-2">Prova agendada</th>
                    <th className="px-2 py-2">Quando</th>
                  </tr>
                </thead>
                <tbody>
                  {convites?.map((c) => {
                    const st = STATUS_LABEL[c.status] ?? STATUS_LABEL.convidado;
                    return (
                      <tr key={c.id} className="border-b border-border/20">
                        <td className="px-2 py-2">
                          <span className="font-semibold">{c.nome || "—"}</span>
                          {c.whatsapp && (
                            <span className="block text-[11px] text-muted-foreground">{c.whatsapp}</span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-muted-foreground">
                          {c.origem === "popup-simulado" ? "Pop-up 25+" : "Link do admin"}
                        </td>
                        <td className="px-2 py-2">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${st.cls}`}>
                            {st.texto}
                          </span>
                        </td>
                        <td className="px-2 py-2">{c.nota_simulado ?? "—"}</td>
                        <td className="px-2 py-2 font-semibold">
                          {c.score !== null && c.total !== null ? `${c.score}/${c.total}` : "—"}
                        </td>
                        <td className="px-2 py-2 font-semibold">
                          {c.prova_agendada
                            ? new Date(`${String(c.prova_agendada).slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR")
                            : "—"}
                        </td>
                        <td className="px-2 py-2 text-muted-foreground">
                          {fmtData(c.concluido_at ?? c.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
