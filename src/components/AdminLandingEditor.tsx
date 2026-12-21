import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { LANDING_CAMPOS, landingPadrao, validarLanding, type LandingTextos } from "@/lib/landing-editavel";

// Editar a tela de início (landing) e o ano sem mexer em código:
// campos simples, salvar confirma no banco, erro aparece na tela.
export function AdminLandingEditor() {
  const [textos, setTextos] = useState<LandingTextos>(landingPadrao());
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvoEm, setSalvoEm] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase
        .from("app_settings")
        .select("key, value")
        .in("key", LANDING_CAMPOS.map((c) => c.key));
      if (error) {
        setErro(`Não consegui carregar os textos salvos: ${error.message}`);
      } else {
        const map = Object.fromEntries((data ?? []).map((r) => [r.key, r.value ?? ""]));
        setTextos((p) => {
          const next = { ...p };
          for (const c of LANDING_CAMPOS) if (map[c.key]?.trim()) next[c.key] = map[c.key];
          return next;
        });
      }
      setCarregando(false);
    })();
  }, []);

  async function salvar() {
    const problema = validarLanding(textos);
    if (problema) { setErro(problema); return; }
    setSalvando(true); setErro(null); setSalvoEm(null);
    try {
      for (const c of LANDING_CAMPOS) {
        const { error } = await supabase.from("app_settings")
          .upsert({ key: c.key, value: textos[c.key].trim() }, { onConflict: "key" });
        if (error) throw new Error(`${c.label}: ${error.message}`);
      }
      // Confirma relendo: só diz que salvou se o banco devolver igual.
      const { data, error } = await supabase.from("app_settings").select("key, value")
        .in("key", LANDING_CAMPOS.map((c) => c.key));
      if (error) throw new Error(`Salvei, mas não consegui conferir: ${error.message}`);
      const map = Object.fromEntries((data ?? []).map((r) => [r.key, r.value ?? ""]));
      const diferente = LANDING_CAMPOS.find((c) => map[c.key] !== textos[c.key].trim());
      if (diferente) throw new Error(`O banco não guardou "${diferente.label}". Tente salvar de novo.`);
      setSalvoEm(new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
      toast.success("Tela de início salva!");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao salvar.";
      setErro(msg); toast.error(msg);
    } finally { setSalvando(false); }
  }

  if (carregando) return <p className="text-sm text-muted-foreground py-8 text-center">Carregando textos da tela de início…</p>;

  return (
    <div className="glass rounded-2xl p-4 sm:p-6 max-w-2xl space-y-4">
      <div>
        <h2 className="font-display font-bold text-lg">Tela de início</h2>
        <p className="text-sm text-muted-foreground">Mude os textos e o ano aqui, sem código. Salvou, a primeira tela já mostra o novo.</p>
      </div>

      {LANDING_CAMPOS.map((c) => (
        <div key={c.key} className="space-y-1.5">
          <Label className="text-xs font-semibold">{c.label}</Label>
          {c.key === "landing_subtitulo" ? (
            <Textarea value={textos[c.key]} maxLength={c.max} rows={3}
              onChange={(e) => setTextos((p) => ({ ...p, [c.key]: e.target.value }))} />
          ) : (
            <Input value={textos[c.key]} maxLength={c.max} inputMode={c.key === "landing_ano" ? "numeric" : undefined}
              onChange={(e) => setTextos((p) => ({ ...p, [c.key]: e.target.value }))} />
          )}
        </div>
      ))}

      {/* Prévia simples do topo */}
      <div className="rounded-2xl border border-pink-300/50 bg-[#fff7fb] p-4 text-center space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-wide text-pink-600">Prévia do topo</p>
        <span className="inline-block rounded-full bg-pink-600 text-white text-xs font-bold px-3 py-1">🇧🇷 {textos.landing_frase_estados}</span>
        <p className="font-display font-extrabold text-xl leading-tight text-neutral-900">{textos.landing_titulo}</p>
        <p className="text-sm text-neutral-600">{textos.landing_subtitulo}</p>
        <span className="inline-block rounded-full bg-pink-600 text-white text-sm font-extrabold px-5 py-2.5">{textos.landing_botao}</span>
        <p className="text-[11px] text-neutral-500">CNH Fora da Caixinha · {textos.landing_ano}</p>
      </div>

      {erro && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">⚠️ {erro}</p>}
      {salvoEm && <p className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm">✅ Salvo às {salvoEm} e conferido no banco.</p>}

      <div className="flex gap-2">
        <Button onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar tela de início"}</Button>
        <Button variant="outline" disabled={salvando} onClick={() => { setTextos(landingPadrao()); setErro(null); }}>Voltar ao texto aprovado</Button>
      </div>
    </div>
  );
}
