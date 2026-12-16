// Oferta 2 (Kit 24h) e Oferta 3 (pedido depois das 24h, grupo
// DENTRO do pedido — sem oferta 4). Preços da config do admin;
// total final sempre confirmado no servidor ao gerar o Pix.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2, CheckCircle2, Clock } from "lucide-react";
import { IMAGENS_COMBO } from "@/lib/combo-imagens";
import { LISTA_KIT, dentroDaJanela, type ConfigOferta, type ItemOferta } from "@/lib/oferta-24h";

const fmt = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

export function OfertaCheckout({ cfg, cadastroEm, loading, onPagar }: {
  cfg: ConfigOferta; cadastroEm: string; loading: boolean;
  onPagar: (itens: ItemOferta[], cupom: string) => void;
}) {
  const dentro = dentroDaJanela(cadastroEm, cfg);
  const [material, setMaterial] = useState(true); // flagado
  const [grupo, setGrupo] = useState(true);       // flagado
  const [cupom, setCupom] = useState("");
  const [cupomMsg, setCupomMsg] = useState("");
  const [desconto, setDesconto] = useState(0);
  const [restam, setRestam] = useState(0);

  useEffect(() => {
    const fim = new Date(cadastroEm).getTime() + cfg.janelaHoras * 3600_000;
    const tick = () => setRestam(Math.max(0, Math.floor((fim - Date.now()) / 1000)));
    tick(); const id = setInterval(tick, 1000); return () => clearInterval(id);
  }, [cadastroEm, cfg.janelaHoras]);
  const relogio = [restam / 3600, (restam / 60) % 60, restam % 60]
    .map((n) => String(Math.floor(n)).padStart(2, "0")).join(":");

  async function aplicarCupom() {
    if (!cupom.trim()) return;
    try {
      const r = await fetch("/api/cupom/validar", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigo: cupom }) });
      const d = await r.json();
      if (d.valido) {
        setDesconto(d.tipo === "percentual" ? subtotal * (d.valor / 100) : d.valor);
        setCupomMsg(`✅ Cupom da live aplicado: ${d.tipo === "percentual" ? `${d.valor}%` : fmt(d.valor)} de desconto!`);
      } else { setDesconto(0); setCupomMsg("❌ Cupom inválido ou live fechada."); }
    } catch { setCupomMsg("❌ Não foi possível validar o cupom agora."); }
  }

  // ── Oferta 2: Kit completo nas primeiras 24h ──
  if (dentro && cfg.ofertas.oferta2) return (
    <div className="max-w-md mx-auto glass rounded-3xl overflow-hidden border border-primary/30">
      <img src={IMAGENS_COMBO.kitCaixinha} alt="Kit CNH Fora da Caixinha" className="w-full max-h-72 object-cover" />
      <div className="p-6 space-y-4">
        <span className="inline-block bg-primary text-primary-foreground rounded-full px-3 py-1 text-xs font-extrabold">OFERTA SÓ NAS PRIMEIRAS 24H</span>
        <h2 className="text-2xl font-display font-bold">Kit CNH Fora da Caixinha <span className="text-primary">COMPLETO</span></h2>
        <p className="font-bold">Tudo que vem no seu Kit:</p>
        <ul className="space-y-1.5 text-sm">
          {LISTA_KIT.map((i) => (
            <li key={i} className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-success shrink-0 mt-0.5" />{i}</li>
          ))}
        </ul>
        <p><s className="text-muted-foreground text-lg">{fmt(cfg.precoAncora)}</s>{" "}
          <span className="text-4xl font-black text-primary">{fmt(cfg.precoKit)}</span></p>
        <div className="rounded-2xl bg-black text-white text-center py-3">
          <small className="block text-[11px] tracking-widest text-pink-300">SUA OFERTA ACABA EM</small>
          <span className="text-3xl font-black tracking-widest inline-flex items-center gap-2">
            <Clock className="h-6 w-6" />{relogio}</span>
        </div>
        <Button disabled={loading} onClick={() => onPagar(["kit"], "")}
          className="w-full h-12 rounded-xl font-extrabold text-base cursor-pointer">
          {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Quero meu kit de estudo agora 💗"}
        </Button>
      </div>
    </div>
  );

  // ── Oferta 3: pedido separado, bumps flagados, grupo dentro ──
  const precoMaterial = cfg.adicionais.material.preco ?? 14.9;
  const precoGrupo = cfg.adicionais.grupo.preco ?? 9.9;
  const subtotal = cfg.precoSimulado + (material ? precoMaterial : 0) + (grupo ? precoGrupo : 0);
  const total = Math.max(0.01, Math.round((subtotal - desconto) * 100) / 100);
  const itens: ItemOferta[] = ["simulado", ...(material ? ["material" as const] : []), ...(grupo ? ["grupo" as const] : [])];
  const bump = (ativo: boolean, set: (v: boolean) => void, img: string, titulo: string, desc: string, de: number, por: number, nao: string) => (
    <div className={`rounded-2xl border-2 border-dashed p-4 space-y-3 ${ativo ? "border-success bg-success/5" : "border-primary/50"}`}>
      <span className="inline-block bg-primary text-primary-foreground rounded-full px-3 py-0.5 text-[11px] font-extrabold">OFERTA ESPECIAL</span>
      <label className="flex gap-3 items-start cursor-pointer">
        <input type="checkbox" checked={ativo} onChange={(e) => set(e.target.checked)} className="w-6 h-6 mt-1 accent-pink-600 shrink-0" />
        <img src={img} alt="" className="w-[72px] h-[72px] object-cover rounded-xl shrink-0" />
        <span className="text-sm"><b className="text-base">{titulo}</b><br />{desc}<br />
          <s className="text-muted-foreground">{fmt(de)}</s> <b className="text-primary text-lg">+ {fmt(por)}</b></span>
      </label>
      <Button type="button" onClick={() => set(true)} className="w-full h-11 rounded-xl font-extrabold bg-success hover:bg-success/90 text-white cursor-pointer">
        {ativo ? "✓ Adicionado ao meu pedido" : "Adicionar ao meu pedido"}</Button>
      <button type="button" onClick={() => set(false)} className="w-full text-sm underline text-muted-foreground cursor-pointer">{nao}</button>
    </div>
  );
  return (
    <div className="max-w-md mx-auto glass rounded-3xl border border-border/40 p-6 space-y-4">
      <p className="text-center text-sm font-semibold">Dicas simples, fora da caixinha, de fácil aprendizado.</p>
      <p className="font-black tracking-[0.2em] text-xs text-muted-foreground">SEU PEDIDO</p>
      <div className="flex gap-3 items-center border-b border-border/20 pb-3">
        <img src={IMAGENS_COMBO.kitCaixinha} alt="" className="w-[72px] h-[72px] object-cover rounded-xl" />
        <span className="flex-1 text-sm"><b className="text-base">Simulado DETRAN</b><br />
          <small className="text-muted-foreground">Acesso ao simulado completo</small></span>
        <span className="text-right"><s className="text-muted-foreground">{fmt(cfg.precoAncora)}</s><br />
          <b className="text-primary text-xl">{fmt(cfg.precoSimulado)}</b></span>
      </div>
      <h3 className="font-bold">Espere! Quer chegar mais preparada para a prova?</h3>
      {bump(material, setMaterial, IMAGENS_COMBO.simuladoCelulares, "Kit de materiais de apoio",
        "Resumos, macetes, dicas e jogos de aprendizagem.", 29.9, precoMaterial, "Não, quero somente o simulado.")}
      {bump(grupo, setGrupo, IMAGENS_COMBO.grupoEstudos, "Grupo de estudos — não estude sozinha!",
        "Dicas, orientações e apoio para a preparação, com troca de conhecimento e aprendizado.", 19.9, precoGrupo, "Não, obrigada.")}
      <div className="flex gap-2">
        <input value={cupom} onChange={(e) => setCupom(e.target.value.toUpperCase())}
          placeholder="Aplique ainda mais desconto no seu material"
          className="flex-1 px-3 py-2 text-sm rounded-xl bg-background/50 border border-border/30 uppercase" />
        <Button type="button" variant="secondary" onClick={aplicarCupom} className="cursor-pointer">Aplicar</Button>
      </div>
      <p className="text-xs text-muted-foreground">{cupomMsg || "Cupom só vale enquanto a live estiver aberta."}</p>
      <div className="space-y-1 text-sm">
        <p className="flex justify-between"><span>Subtotal</span><span>{fmt(subtotal)}</span></p>
        {desconto > 0 && <p className="flex justify-between text-success"><span>Desconto do cupom</span><span>− {fmt(desconto)}</span></p>}
        <p className="flex justify-between text-xl font-black border-t border-border/20 pt-2">
          <span>Total no Pix</span><span>{fmt(total)}</span></p>
      </div>
      <Button disabled={loading} onClick={() => onPagar(itens, desconto > 0 ? cupom : "")}
        className="w-full h-12 rounded-xl font-extrabold text-base cursor-pointer">
        {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Pagar com Pix →"}
      </Button>
      <p className="text-xs text-center text-muted-foreground">O adicional é opcional e só entra no pedido se você escolher.</p>
    </div>
  );
}
