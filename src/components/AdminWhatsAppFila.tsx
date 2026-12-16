import { useCallback, useEffect, useState } from "react";
import { listarFilaWhatsApp, reenviarFilaWhatsApp } from "@/lib/whatsapp-fila.server";

type Item = {
  id: string; nome: string; telefone: string; tipo: string;
  status: string; tentativas: number; erro: string | null; horario: string;
};

const STATUS_LABEL: Record<string, string> = {
  pendente: "⏳ Pendente (aguardando API)",
  processando: "🔄 Enviando…",
  enviado: "✅ Enviado",
  falhou: "❌ Falhou",
};

export function AdminWhatsAppFila() {
  const [itens, setItens] = useState<Item[]>([]);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const r = await listarFilaWhatsApp({ data: {} });
      setItens(r.itens as Item[]);
      setApiOnline(r.apiOnline);
      setErro("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar a fila.");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { void carregar(); }, [carregar]);

  const pendentes = itens.filter((i) => i.status === "pendente").length;

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-bold">Fila WhatsApp</h2>
        <span className={apiOnline ? "text-green-500" : "text-red-500"}>
          {apiOnline === null ? "Testando API…" : apiOnline ? "🟢 API online" : "🔴 API caída — pendentes aguardam ela voltar"}
        </span>
        <span>{pendentes} pendente(s)</span>
        <button className="rounded bg-pink-600 px-3 py-1 text-white" onClick={() => void carregar()}>
          Atualizar
        </button>
      </div>
      <p className="text-sm opacity-80">
        Boas-vindas e grupo que falharam ficam aqui. O sistema testa a API de tempos em tempos:
        voltou online, reenvia sozinho, sem duplicar.
      </p>
      {erro && <p className="text-red-500">{erro} (a migration da fila já foi colada no Supabase?)</p>}
      {carregando ? <p>Carregando…</p> : itens.length === 0 ? (
        <p>Nenhum envio na fila ainda.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left opacity-70">
                <th className="p-2">Nome</th><th className="p-2">WhatsApp</th><th className="p-2">Tipo</th>
                <th className="p-2">Status</th><th className="p-2">Tentativas</th><th className="p-2">Horário</th>
                <th className="p-2">Erro</th><th className="p-2"></th>
              </tr>
            </thead>
            <tbody>
              {itens.map((i) => (
                <tr key={i.id} className="border-t border-white/10">
                  <td className="p-2">{i.nome}</td>
                  <td className="p-2">{i.telefone}</td>
                  <td className="p-2">{i.tipo}</td>
                  <td className="p-2">{STATUS_LABEL[i.status] ?? i.status}</td>
                  <td className="p-2">{i.tentativas}</td>
                  <td className="p-2">{new Date(i.horario).toLocaleString("pt-BR")}</td>
                  <td className="max-w-xs truncate p-2" title={i.erro ?? ""}>{i.erro ?? "—"}</td>
                  <td className="p-2">
                    {i.status !== "enviado" && (
                      <button
                        className="rounded bg-green-600 px-2 py-1 text-white"
                        onClick={async () => { await reenviarFilaWhatsApp({ data: { id: i.id } }); await carregar(); }}
                      >
                        Reenviar agora
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
