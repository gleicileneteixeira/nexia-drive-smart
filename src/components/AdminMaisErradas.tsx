import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Download, Loader2, TrendingDown } from "lucide-react";
import { toast } from "sonner";
import { getMaisErradas } from "@/lib/admin-operations.server";
import { CATEGORY_LABELS, getQuestionBank, type Question } from "@/data/questions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Linha {
  question_id: string;
  acertos: number;
  erros: number;
  respostas: number;
  alunos: number;
  pctErro: number;
  q?: Question;
}

const LETRAS = ["A", "B", "C", "D", "E"];

function csvCell(v: string | number): string {
  const s = String(v ?? "");
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Questões mais erradas pelos alunos (dados reais das respostas do
 * simulado), com exportação em planilha e roteiro pronto para conteúdo.
 */
export function AdminMaisErradas() {
  const buscar = useServerFn(getMaisErradas);
  const [minRespostas, setMinRespostas] = useState(10);
  const [loading, setLoading] = useState(false);
  const [tabelaAusente, setTabelaAusente] = useState(false);
  const [linhas, setLinhas] = useState<Linha[] | null>(null);

  const bank = useMemo(() => {
    const map = new Map<string, Question>();
    for (const q of getQuestionBank()) map.set(q.id, q);
    return map;
  }, []);

  async function carregar() {
    setLoading(true);
    try {
      const res = await buscar({ data: { minRespostas } });
      setTabelaAusente(res.tabelaAusente);
      setLinhas(
        (res.questoes as Linha[]).map((l) => ({ ...l, q: bank.get(l.question_id) })),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível carregar.");
    } finally {
      setLoading(false);
    }
  }

  function exportarCsv() {
    if (!linhas?.length) return;
    const head = [
      "Posição", "% de erro", "Erros", "Respostas", "Alunos", "Categoria",
      "Pergunta", "Alternativa A", "Alternativa B", "Alternativa C", "Alternativa D",
      "Gabarito", "Explicação", "Pegadinha", "Base legal", "Código",
    ];
    const rows = linhas.map((l, i) => {
      const q = l.q;
      return [
        i + 1,
        String(l.pctErro).replace(".", ","),
        l.erros,
        l.respostas,
        l.alunos,
        q ? CATEGORY_LABELS[q.category] : "",
        q?.statement ?? "(questão não encontrada no banco)",
        q?.options[0] ?? "",
        q?.options[1] ?? "",
        q?.options[2] ?? "",
        q?.options[3] ?? "",
        q ? LETRAS[q.correctIndex] : "",
        q?.explanation ?? "",
        q?.commonMistake ?? "",
        q?.legalBase ?? "",
        l.question_id,
      ].map(csvCell).join(";");
    });
    const blob = new Blob(["\uFEFF" + [head.join(";"), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "questoes-mais-erradas.csv";
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success("Planilha baixada");
  }

  async function copiarRoteiro(l: Linha, pos: number) {
    const q = l.q;
    if (!q) return;
    const texto = [
      `🎯 Questão que ${l.pctErro}% dos alunos erram (${l.erros} erros em ${l.respostas} respostas)`,
      "",
      q.statement,
      ...q.options.map((o, i) => `${LETRAS[i]}) ${o}`),
      "",
      `✅ Gabarito: ${LETRAS[q.correctIndex]}) ${q.options[q.correctIndex]}`,
      q.explanation ? `\n💡 ${q.explanation}` : "",
      q.commonMistake ? `\n⚠️ Pegadinha: ${q.commonMistake}` : "",
      q.legalBase ? `\n📜 ${q.legalBase}` : "",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(texto);
      toast.success(`Roteiro da questão ${pos + 1} copiado`);
    } catch {
      toast.error("Não foi possível copiar.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="glass rounded-2xl p-4 space-y-3">
        <h2 className="flex items-center gap-2 font-display font-bold">
          <TrendingDown className="h-5 w-5 text-primary" />
          Questões mais erradas
        </h2>
        <p className="text-sm text-muted-foreground">
          Ranking real das respostas dos alunos no simulado, para você criar
          conteúdo em cima do que o pessoal mais erra. O mínimo de respostas
          evita questão com pouca gente distorcendo a porcentagem.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-semibold text-muted-foreground">
            Mínimo de respostas
            <Input
              type="number"
              min={1}
              value={minRespostas}
              onChange={(e) => setMinRespostas(Math.max(1, Number(e.target.value) || 1))}
              className="mt-1 w-32"
            />
          </label>
          <Button onClick={carregar} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            {linhas ? "Atualizar ranking" : "Carregar ranking"}
          </Button>
          {linhas && linhas.length > 0 && (
            <Button variant="outline" onClick={exportarCsv}>
              <Download className="h-4 w-4 mr-2" />
              Exportar planilha ({linhas.length})
            </Button>
          )}
        </div>
        {tabelaAusente && (
          <p className="rounded-xl border border-amber-400/50 bg-amber-400/10 p-3 text-sm">
            A tabela de respostas (<code>question_review</code>) ainda não existe no
            Supabase. Cole uma vez o SQL da migration{" "}
            <code>20261106000000_create_question_review.sql</code> no SQL Editor e
            o ranking começa a encher conforme os alunos respondem.
          </p>
        )}
      </div>

      {linhas && !tabelaAusente && (
        <div className="glass rounded-2xl p-4">
          {linhas.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nenhuma questão com pelo menos {minRespostas} respostas ainda.
              Abaixe o mínimo ou aguarde mais alunos responderem.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/40 text-left text-xs uppercase text-muted-foreground">
                    <th className="px-2 py-2 w-10">#</th>
                    <th className="px-2 py-2 w-24">% erro</th>
                    <th className="px-2 py-2 w-28">Erros/Resp.</th>
                    <th className="px-2 py-2">Pergunta</th>
                    <th className="px-2 py-2 w-24">Gabarito</th>
                    <th className="px-2 py-2 w-32">Roteiro</th>
                  </tr>
                </thead>
                <tbody>
                  {linhas.map((l, i) => (
                    <tr key={l.question_id} className="border-b border-border/20 align-top">
                      <td className="px-2 py-2 font-bold">{i + 1}</td>
                      <td className="px-2 py-2">
                        <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-xs font-bold text-destructive">
                          {String(l.pctErro).replace(".", ",")}%
                        </span>
                      </td>
                      <td className="px-2 py-2 text-muted-foreground">
                        {l.erros}/{l.respostas}
                        <span className="block text-[11px]">{l.alunos} alunos</span>
                      </td>
                      <td className="px-2 py-2">
                        <span className="line-clamp-2">
                          {l.q?.statement ?? `(não encontrada: ${l.question_id})`}
                        </span>
                        {l.q && (
                          <span className="text-[11px] text-muted-foreground">
                            {CATEGORY_LABELS[l.q.category]}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2 font-bold">
                        {l.q ? LETRAS[l.q.correctIndex] : "—"}
                      </td>
                      <td className="px-2 py-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => copiarRoteiro(l, i)}
                          disabled={!l.q}
                        >
                          <Copy className="h-3.5 w-3.5 mr-1" />
                          Copiar
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
