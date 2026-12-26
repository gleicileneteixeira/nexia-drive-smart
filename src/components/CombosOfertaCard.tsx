// Combos na tela inicial (2026-12-21): só psicotécnico R$29,90,
// só teórico R$29,90, Kit Completo 🚀 mais vantajoso (as duas
// partes + material/pré-teste/grupo). Valores exibidos são os
// padrão da oferta; o preço cobrado é sempre recalculado no
// servidor (precoServidor) ao gerar Pix/cartão no checkout.
import { Link } from "@tanstack/react-router";
import { CONFIG_PADRAO, combosOferta, valoresItensKit } from "@/lib/oferta-24h";

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function CombosOfertaCard() {
  const combos = combosOferta(CONFIG_PADRAO);
  const kit = combos.find((c) => c.destaque)!;
  return (
    <section aria-label="Combos de estudo" className="w-full overflow-hidden rounded-3xl border border-pink-500/40 bg-gradient-to-b from-[#17102e] to-[#0d0a1f] p-4 text-white shadow-[0_0_30px_rgba(236,72,153,0.2)]">
      <p className="text-center text-sm font-extrabold">Escolha seu combo — acesso só do que comprar</p>
      <div className="mt-4 grid gap-2.5 grid-cols-1 min-[400px]:grid-cols-2">
        {combos.map((c) => (
          <Link key={c.item} to="/checkout"
            className={c.destaque
              ? "relative min-w-0 overflow-hidden rounded-2xl border-2 border-pink-500 bg-pink-600/20 p-3 text-center shadow-[0_0_24px_rgba(236,72,153,0.45)]"
              : "min-w-0 overflow-hidden rounded-2xl border border-white/15 bg-white/5 p-3 text-center"}>
            {c.destaque && (
              <span className="absolute top-2 left-1/2 -translate-x-1/2 max-w-[calc(100%-1rem)] whitespace-normal text-center leading-snug rounded-full bg-gradient-to-r from-pink-600 to-amber-500 px-3 py-0.5 text-[11px] font-extrabold">
                🚀 MAIS VANTAJOSO
              </span>
            )}
            <p className="mt-5 text-sm font-extrabold leading-snug break-words">
              {c.item === "psicotecnico" ? "🧠 Só Psicotécnico" : c.item === "teorico" ? "📘 Só Teórico" : c.item === "grupo-preteste" ? "👥🎯 Grupo + Pré-teste" : "🚀 Kit Completo"}
            </p>
            {c.item === "grupo-preteste"
              ? <p className="text-base font-black text-pink-500 leading-snug break-words">Grupo {fmt(CONFIG_PADRAO.adicionais.grupo.preco ?? 9.9)}<br />Pré-teste {fmt(CONFIG_PADRAO.precoPreTeste)}</p>
              : <p className="text-2xl font-black text-pink-500 whitespace-nowrap">{fmt(c.preco)}</p>}
            <p className="text-[11px] leading-snug text-white/70 break-words">
              {c.item === "psicotecnico" ? "Treino psicotécnico completo"
                : c.item === "teorico" ? "Simulado + placas"
                : c.item === "grupo-preteste" ? "Complemento flagado do simulador, não vende sozinho"
                 : `Tudo junto; separado ${fmt(kit.separado ?? 89.9)}`}
            </p>
          </Link>
        ))}
      </div>
      <div className="mt-3 rounded-2xl border border-white/10 bg-black/30 p-3 text-xs space-y-1">
        <p className="font-extrabold text-center">🚀 Kit completo nas 3h: {fmt(kit.preco)} — valor de cada item separado</p>
        {valoresItensKit(CONFIG_PADRAO).map(v=><p key={v.item} className="flex justify-between gap-2"><span className="min-w-0 break-words">{v.titulo}</span><b className="whitespace-nowrap">{fmt(v.preco)}</b></p>)}
        <p className="flex justify-between border-t border-white/15 pt-1 font-extrabold"><span>Separado</span><span>{fmt(kit.separado ?? 89.9)}</span></p>
        <p className="text-center font-extrabold text-amber-300 leading-relaxed break-words">Separado: {fmt(kit.separado ?? 89.9)} • No kit: {fmt(kit.preco)} — Você economiza {fmt(kit.economia ?? 60)}</p>
      </div>
    </section>
  );
}
