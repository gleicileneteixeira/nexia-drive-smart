import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Loader2, Copy, CheckCircle2, AlertTriangle } from "lucide-react";

type Resposta = {
  ok?: boolean; dryRun?: boolean; total?: number; totalMB?: number;
  porPasta?: Record<string, number>; amostras?: string[];
  offset?: number; processados?: number; copiados?: number; pulados?: number;
  falhas?: string[]; proximoOffset?: number | null; concluido?: boolean; error?: string;
};

export function AdminCopiarR2() {
  const [rodando, setRodando] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [feitos, setFeitos] = useState(0);
  const [copiados, setCopiados] = useState(0);
  const [pulados, setPulados] = useState(0);
  const [falhas, setFalhas] = useState(0);
  const [fim, setFim] = useState<"ok" | "erro" | null>(null);
  const parar = useRef(false);

  const log = (m: string) => setLogs((l) => [...l.slice(-199), `${new Date().toLocaleTimeString("pt-BR")} ${m}`]);

  async function chamar(token: string, corpo: object): Promise<Resposta> {
    const r = await fetch("/api/migrar-r2", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(corpo),
    });
    const d = (await r.json().catch(() => ({}))) as Resposta;
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  }

  async function copiar() {
    parar.current = false;
    setRodando(true); setFim(null); setLogs([]); setFeitos(0); setCopiados(0); setPulados(0); setFalhas(0);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Sessão não encontrada. Entre de novo na plataforma.");
      log("Contando arquivos no Supabase (dryRun)…");
      const conta = await chamar(token, { dryRun: true });
      setTotal(conta.total ?? 0);
      log(`Total: ${conta.total ?? 0} arquivos (${conta.totalMB ?? 0} MB)`);
      if (conta.porPasta) log(`Por pasta: ${Object.entries(conta.porPasta).map(([p, n]) => `${p}=${n}`).join(", ")}`);
      let offset: number | null = 0;
      let c = 0, p = 0, f = 0;
      while (offset !== null) {
        if (parar.current) { log("Parado por você. Pode clicar de novo que continua de onde parou (pula os já copiados)."); break; }
        const d: Resposta = await chamar(token, { offset, limit: 40 });
        c += d.copiados ?? 0; p += d.pulados ?? 0; f += d.falhas?.length ?? 0;
        setCopiados(c); setPulados(p); setFalhas(f);
        const feitosAgora = (d.offset ?? offset) + (d.processados ?? 0);
        setFeitos(feitosAgora);
        log(`Lote ${d.offset}–${feitosAgora} de ${d.total}: copiados ${d.copiados}, já existiam ${d.pulados}, falhas ${d.falhas?.length ?? 0}`);
        d.falhas?.forEach((x) => log(`  ⚠️ ${x}`));
        offset = d.proximoOffset ?? null;
        if (d.concluido) log("✅ Cópia concluída. Nada foi apagado do Supabase.");
      }
      setFim(f === 0 ? "ok" : "erro");
    } catch (e) {
      log(`❌ ${e instanceof Error ? e.message : "Erro inesperado"}`);
      setFim("erro");
    } finally {
      setRodando(false);
    }
  }

  const pct = total ? Math.min(100, Math.round((feitos / total) * 100)) : 0;

  return (
    <div className="glass rounded-2xl p-5 space-y-4 max-w-2xl">
      <h2 className="font-display font-bold text-lg">Copiar arquivos para o R2</h2>
      <p className="text-sm text-muted-foreground">
        Copia imagens, PDFs e áudios do Supabase para o bucket novo (Cloudflare R2),
        com o mesmo nome. <strong>Não apaga nada do Supabase.</strong> Pode clicar de
        novo se parar no meio: o que já copiou é pulado.
      </p>
      <div className="flex gap-2">
        <Button onClick={copiar} disabled={rodando}>
          {rodando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
          Copiar arquivos para o R2
        </Button>
        {rodando && (
          <Button variant="outline" onClick={() => { parar.current = true; }}>Parar</Button>
        )}
      </div>
      {total > 0 && (
        <div className="space-y-1">
          <div className="h-3 rounded-full bg-white/10 overflow-hidden">
            <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-sm">
            {feitos}/{total} ({pct}%) · copiados {copiados} · já existiam {pulados} · falhas {falhas}
          </p>
        </div>
      )}
      {fim === "ok" && <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4" /> Terminou sem falhas. Me avisa aqui no chat que eu confiro e ligo a leitura pelo R2.</p>}
      {fim === "erro" && <p className="flex items-center gap-2 text-sm"><AlertTriangle className="h-4 w-4" /> Terminou com falhas ou parou — olha o registro abaixo e me manda um print.</p>}
      {logs.length > 0 && (
        <pre className="text-xs whitespace-pre-wrap rounded-xl bg-black/30 p-3 max-h-80 overflow-y-auto">{logs.join("\n")}</pre>
      )}
    </div>
  );
}
