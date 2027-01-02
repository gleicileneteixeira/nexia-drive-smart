// Oferta 2 (Kit 3h) e Oferta 3 (pedido depois das 3h, grupo
// DENTRO do pedido — sem oferta 4). Preços da config do admin;
// total final sempre confirmado no servidor ao gerar o Pix.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2, Clock, CreditCard } from "lucide-react";
import { dentroDaJanela, totalSeparado, valoresItensKit, PILULAS_KIT, type ConfigOferta, type ItemOferta, type ModoCobranca } from "@/lib/oferta-24h";

const fmt = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

// Símbolo do Pix (losango verde-água oficial), par do ícone de cartão.
function PixIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="#32BCAD" fillRule="evenodd">
      <path d="M12 1.8 22.2 12 12 22.2 1.8 12Z M12 6.6 17.4 12 12 17.4 6.6 12Z" />
    </svg>
  );
}

// Caixinha de presente do HTML aprovado (rosa, fita amarela),
// balançando na beirada do cartão do kit.
function CaixinhaPresente({ className = "w-14" }: { className?: string }) {
  return (
    <svg viewBox="0 0 140 132" className={className} role="img" aria-label="Caixinha de presente balançando"
      style={{ transformOrigin: "50% 88%", animation: "cnh-gift-swing 1.15s ease-in-out infinite", filter: "drop-shadow(0 8px 10px rgba(0,0,0,.45))" }}>
      <rect x="22" y="52" width="96" height="68" rx="8" fill="#ec1c7c" stroke="#c40e63" strokeWidth="3" />
      <rect x="62" y="52" width="16" height="68" fill="#ffc61a" />
      <rect x="14" y="34" width="112" height="24" rx="8" fill="#ff4d9d" stroke="#c40e63" strokeWidth="3" />
      <rect x="62" y="34" width="16" height="24" fill="#ffc61a" />
      <path d="M70 34 C52 8 26 12 30 26 C33 37 56 36 70 34 Z" fill="#ffc61a" stroke="#e0a800" strokeWidth="3" />
      <path d="M70 34 C88 8 114 12 110 26 C107 37 84 36 70 34 Z" fill="#ffc61a" stroke="#e0a800" strokeWidth="3" />
      <circle cx="70" cy="33" r="7" fill="#ffdf6b" stroke="#e0a800" strokeWidth="3" />
    </svg>
  );
}
const ESTILO_CAIXINHA = `@keyframes cnh-gift-swing{0%,100%{transform:rotate(-7deg) translateY(0)}50%{transform:rotate(7deg) translateY(-5px)}}@keyframes cnh-kit-sway{0%,100%{transform:rotate(-.55deg)}50%{transform:rotate(.55deg)}}`;
// Pílulas do que tem dentro do kit, item a item (HTML aprovado).
function PilulasKit({ escuro = true }: { escuro?: boolean }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="O que vem dentro do kit completo">
      {PILULAS_KIT.map((item) => (
        <li key={item} className={escuro
          ? "rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-[13px] font-bold text-white"
          : "rounded-full border border-[#f3c9dc] bg-[#ffe3f0] px-3 py-1.5 text-[13px] font-bold text-[#c40e63]"}>
          <span className="text-[#ff7ab5] font-extrabold">✓ </span>{item}
        </li>
      ))}
    </ul>
  );
}

export function OfertaCheckout({ cfg, cadastroEm, loading, cardEnabled = false, onPagar, relogioReinicia = false, onJanelaExpirar, modo, descontoRevelado = true }: {
  cfg: ConfigOferta; cadastroEm: string; loading: boolean;
  // Modo de cobrança do Admin: 1 kit sempre renovando, 2 compra
  // individual (psicotécnico ou teórico + liberados no pagamento).
  modo?: ModoCobranca;
  // Fluxo original da caixinha: false = só o valor cheio no topo;
  // true (clicou em Abrir e estourou) = desconto + gerar
  // pagamento logo abaixo do valor, detalhes abaixo.
  descontoRevelado?: boolean;
  // Oferta 3 desligada: expirou, volta para ela aceitar de novo e
  // o relógio de 3h reinicia (nunca cai no pedido separado).
  relogioReinicia?: boolean; onJanelaExpirar?: () => void;
  // Cartão 1x: botão direto só quando ligado (flag + payee no
  // checkout). Desligado, as duas telas ficam idênticas às atuais.
  cardEnabled?: boolean;
  // totalExibido é só p/ a tela do modal; o servidor recalcula.
  onPagar: (itens: ItemOferta[], cupom: string, totalExibido: number, metodo: "pix" | "cartao") => void;
}) {
  const dentroBruto = dentroDaJanela(cadastroEm, cfg);
  const [material, setMaterial] = useState(true); // flagado
  const [grupo, setGrupo] = useState(true);       // flagado
  // Modo 2, duas telas: primeiro a pessoa marca psicotécnico
  // ou teórico; só depois cai na tela de pagamento.
  const [simuladoSel, setSimuladoSel] = useState<"psicotecnico" | "teorico" | null>(null);
  const [kit39Sel, setKit39Sel] = useState(false); // kit completo R$ 49,90 da terceira tela
  const [cupom, setCupom] = useState("");
  const [cupomMsg, setCupomMsg] = useState("");
  const [kitLive, setKitLive] = useState(false); // código da live válido
  const [restam, setRestam] = useState(() => {
    const fim = new Date(cadastroEm).getTime() + cfg.janelaHoras * 3600_000;
    return Number.isFinite(fim) ? Math.max(0, Math.floor((fim - Date.now()) / 1000)) : 0;
  });
  // Janela expirou com a página aberta: painel do Kit sai e entra o
  // pedido separado, sem precisar recarregar.
  const dentro = (modo === 1 || dentroBruto) && restam > 0;

  const expirouRef = useRef(false);
  useEffect(() => {
    expirouRef.current = false;
    const fim = new Date(cadastroEm).getTime() + cfg.janelaHoras * 3600_000;
    const tick = () => {
      const r = Number.isFinite(fim) ? Math.min(cfg.janelaHoras * 3600, Math.max(0, Math.floor((fim - Date.now()) / 1000))) : 0;
      setRestam(r);
      if (r <= 0 && relogioReinicia && !expirouRef.current) {
        expirouRef.current = true; onJanelaExpirar?.();
      }
    };
    tick(); const id = setInterval(tick, 1000); return () => clearInterval(id);
  }, [cadastroEm, cfg.janelaHoras, relogioReinicia]);
  const relogio = [restam / 3600, (restam / 60) % 60, restam % 60]
    .map((n) => String(Math.floor(n)).padStart(2, "0")).join(":");

  async function aplicarCupom() {
    if (!cupom.trim()) return;
    try {
      const r = await fetch("/api/cupom/validar", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigo: cupom }) });
      const d = await r.json();
      if (d.valido) { setKitLive(true); setCupomMsg(""); }
      else { setKitLive(false); setCupomMsg("❌ Código inválido ou live fechada."); }
    } catch { setCupomMsg("❌ Não foi possível validar o código agora."); }
  }

  // ── Oferta 2: painel Kit igual ao print aprovado por ela ──
  // (oferta exclusiva 3h, 67% desconto, aviso, grade, contador)
  const ITENS_KIT = [
    ["📋", "Simulado (+2.000 questões)", "As oficiais e mais cobradas no Detran, atualizadas."],
    ["🚫", "+50 Pegadinhas Reveladas", "Aprenda a não cair nas armadilhas da prova."],
    ["🔤", "Jogo das Palavras Difíceis", "Termos e siglas explicados de forma simples."],
    ["📖", "Apostila do Primeiro Condutor", "Toda a teoria descomplicada, direto ao ponto."],
    ["🛑", "Quiz de Placas de Trânsito", "Treino interativo para fixar a sinalização."],
    ["🎯", "Pré-Teste Ilimitado", "Simule a prova oficial à vontade (depois será pago por uso!)."],
    ["👥", "Grupo & Suporte Individual", "Tire suas dúvidas e não estude sozinha!"],
    ["♾️", "Acesso Vitalício", "Pague uma única vez e use até passar."],
  ];
  const separadoTotal = totalSeparado(cfg) ?? 111.8;
  // ── Modo 2 (2026-12-26), duas telas: 1) a pessoa marca se
  // quer simulado psicotécnico ou simulado teórico; 2) só
  // depois cai na tela de pagamento, com o simulado escolhido
  // em cima e, embaixo, "Você também tem liberados para você"
  // (oferta especial porque está comprando o simulado): grupo
  // de estudo + material de apoio marcados, desmarcáveis,
  // total recalculando e botão gerar Pix na mesma tela.
  // Grupo/material não vendem sozinhos. SEM kit no modo 2
  // (2026-12-26): kit completo por R$ 37,00 é só o modo 1;
  // o modo 2 é justamente quando acabou essa primeira opção. ──
  // Modo 2 dentro das 3h: igual já é hoje, kit R$ 37,00 com
  // caixinha e relógio (painel abaixo). Passou de 3h: compra
  // individual, segunda tela só psicotécnico ou teórico.
  if (modo === 2 && !dentro) {
    const grupoDisp = cfg.adicionais.grupo.ativo && (cfg.adicionais.grupo.preco ?? 0) > 0;
    const materialDisp = cfg.adicionais.material.ativo && (cfg.adicionais.material.preco ?? 0) > 0;
    // Tela 1: marcar psicotécnico ou teórico.
    if (!simuladoSel) {
      const opcao = (item: "psicotecnico" | "teorico", icone: string, titulo: string, desc: string, preco: number) => (
        <button key={item} type="button" onClick={() => { setKit39Sel(false); setSimuladoSel(item); }}
          className="min-w-0 overflow-hidden rounded-3xl border-[3px] border-[#f3c9dc] bg-white p-5 text-left space-y-1.5 cursor-pointer shadow-[0_14px_30px_-18px_rgba(196,14,99,.5)] transition hover:border-[#ec1c7c] active:scale-[.985]">
          <span className="block text-3xl" aria-hidden="true">{icone}</span>
          <p className="text-xl font-extrabold leading-snug break-words text-[#241722]">{titulo}</p>
          <p className="text-sm leading-snug text-[#6f5a68] font-semibold break-words">{desc}</p>
          <p className="text-3xl font-black text-[#c40e63] whitespace-nowrap">{fmt(preco)}</p>
          <span className="block text-center rounded-xl bg-gradient-to-b from-[#ff2e8f] to-[#c40e63] text-white font-extrabold text-base py-3.5">
            {item === "psicotecnico" ? "Quero o psicotécnico" : "Quero o teórico"}
          </span>
        </button>
      );
      return (
        <div className="w-full max-w-md mx-auto rounded-3xl overflow-hidden border border-[#f3c9dc] bg-[#fff3f8] text-[#241722] shadow-[0_18px_40px_-18px_rgba(196,14,99,.45)]">
          <div className="p-4 sm:p-5 space-y-4">
            <p className="text-center"><span className="inline-block rounded-full bg-[#ffe3f0] text-[#c40e63] px-3 py-1.5 text-xs font-extrabold tracking-wide uppercase">Você escolhe</span></p>
            <h2 className="text-center text-2xl sm:text-3xl font-display font-black leading-tight">Você quer comprar o <span className="text-[#ec1c7c]">psicotécnico</span> ou o <span className="text-[#ec1c7c]">teórico</span>?</h2>
            <p className="text-center text-sm text-[#6f5a68] font-semibold">Toque no simulado que você quer. Só isso nesta tela.</p>
            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2.5">
              {opcao("psicotecnico", "🧠", "Simulado do Psicotécnico", "Acesso só ao psicotécnico", cfg.precoPsicotecnico)}
              {opcao("teorico", "📘", "Simulado do Teórico", "Acesso só ao teórico e simulado", cfg.precoTeorico)}
            </div>
            <p className="text-center text-xs text-[#6f5a68] font-semibold">Pagamento único, sem mensalidade. Acesso só do que você comprar.</p>
          </div>
        </div>
      );
    }
    // Tela 2: pagamento, escolhido em cima, liberados embaixo.
    const precoSel = simuladoSel === "psicotecnico" ? cfg.precoPsicotecnico : cfg.precoTeorico;
    const tituloSel = simuladoSel === "psicotecnico" ? "🧠 Simulado do Psicotécnico" : "📘 Simulado do Teórico";
    const grupoEfetivo = grupo && grupoDisp;
    const materialEfetivo = material && materialDisp;
    const totalSel = Math.round((precoSel
      + (grupoEfetivo ? (cfg.adicionais.grupo.preco ?? 0) : 0)
      + (materialEfetivo ? (cfg.adicionais.material.preco ?? 0) : 0)) * 100) / 100;
    const itensSel: ItemOferta[] = [simuladoSel,
      ...(grupoEfetivo ? ["grupo" as const] : []),
      ...(materialEfetivo ? ["material" as const] : [])];
    return (
      <div className="w-full max-w-md mx-auto rounded-3xl overflow-hidden border border-pink-500/40 bg-[#0d0a1f] text-white shadow-[0_0_40px_rgba(236,72,153,0.25)]">
        <div className="p-4 sm:p-5 space-y-4 bg-gradient-to-b from-[#17102e] to-[#0d0a1f]">
          <div className="rounded-2xl border-2 border-pink-500 bg-pink-600/15 p-4 text-center space-y-1 shadow-[0_0_24px_rgba(236,72,153,0.4)]">
            <p className="text-xs font-bold tracking-wide text-pink-400">✓ VOCÊ ESCOLHEU</p>
            <p className="text-lg sm:text-xl font-extrabold leading-snug break-words">{tituloSel}</p>
            <p className="text-3xl font-black text-pink-500 whitespace-nowrap">{fmt(precoSel)}</p>
          </div>
          <div className="rounded-2xl border border-dashed border-amber-500/50 bg-white/5 p-3.5 space-y-2.5 overflow-hidden">
            <p className="text-center"><span className="inline-block max-w-full rounded-full bg-gradient-to-r from-pink-600 via-rose-500 to-amber-500 px-3 py-1 text-[11px] font-extrabold tracking-wide leading-snug">OFERTA ESPECIAL PARA VOCÊ</span></p>
            <p className="text-base font-extrabold text-center">Você também tem liberados para você</p>
            <p className="text-xs text-white/70 text-center">Porque você está comprando o simulado, estes também ficaram disponíveis para você:</p>
            {grupoDisp && (
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={grupo} onChange={(e) => setGrupo(e.target.checked)} className="w-5 h-5 accent-pink-600 shrink-0" />
              <span className="flex-1 min-w-0 break-words">👥 Grupo de estudo</span><b className="whitespace-nowrap">+ {fmt(cfg.adicionais.grupo.preco ?? 12.9)}</b>
            </label>)}
            {materialDisp && (
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={material} onChange={(e) => setMaterial(e.target.checked)} className="w-5 h-5 accent-pink-600 shrink-0" />
              <span className="flex-1 min-w-0 break-words">📚 Material de apoio</span><b className="whitespace-nowrap">+ {fmt(cfg.adicionais.material.preco ?? 18.9)}</b>
            </label>)}
            <p className="text-xs text-white/70 text-center">Grupo de estudo e material de apoio não vendem sozinhos: só junto do simulado. Não quer algum? É só desmarcar.</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/30 p-3 text-sm space-y-1">
            <p className="flex justify-between gap-2"><span className="min-w-0 break-words">{tituloSel}</span><b className="whitespace-nowrap">{fmt(precoSel)}</b></p>
            {grupoEfetivo && <p className="flex justify-between gap-2"><span className="min-w-0 break-words">👥 Grupo de estudo</span><b className="whitespace-nowrap">{fmt(cfg.adicionais.grupo.preco ?? 12.9)}</b></p>}
            {materialEfetivo && <p className="flex justify-between gap-2"><span className="min-w-0 break-words">📚 Material de apoio</span><b className="whitespace-nowrap">{fmt(cfg.adicionais.material.preco ?? 18.9)}</b></p>}
            <p className="flex flex-wrap justify-between gap-x-2 gap-y-1 border-t border-white/15 pt-2 text-xl font-black"><span>{kit39Sel ? "Kit completo — você vai pagar" : "Você vai pagar"}</span><span className="text-pink-500 whitespace-nowrap">{fmt(kit39Sel ? cfg.precoKitSegundaTela : totalSel)}</span></p>
          </div>
          {/* Gerar pagamento logo abaixo do valor (topo), grudado
              ao rolar: ninguém precisa descer até o fim da tela.
              O kit de R$ 49,90 e os detalhes ficam abaixo. */}
          <div className="sticky bottom-24 lg:bottom-4 z-20 space-y-2 rounded-3xl border border-pink-500/40 bg-[#17102e]/95 backdrop-blur p-2 shadow-[0_18px_40px_-16px_rgba(236,72,153,0.65)]">
            <Button disabled={loading} onClick={() => onPagar(kit39Sel ? ["kit39"] : itensSel, "", kit39Sel ? cfg.precoKitSegundaTela : totalSel, "pix")}
              className="w-full min-h-14 h-auto py-3 whitespace-normal leading-snug rounded-2xl font-extrabold text-base bg-pink-600 hover:bg-pink-500 text-white cursor-pointer shadow-[0_0_24px_rgba(236,72,153,0.55)]">
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <><PixIcon className="h-5 w-5 mr-2 shrink-0" /> Gerar QR Code no Pix — {fmt(kit39Sel ? cfg.precoKitSegundaTela : totalSel)}</>}
            </Button>
            {cardEnabled && (
              <Button type="button" disabled={loading} onClick={() => onPagar(kit39Sel ? ["kit39"] : itensSel, "", kit39Sel ? cfg.precoKitSegundaTela : totalSel, "cartao")}
                className="w-full min-h-11 h-auto py-2 whitespace-normal leading-snug rounded-2xl font-extrabold text-sm bg-transparent border border-pink-500/60 text-pink-300 hover:bg-pink-500/10 cursor-pointer">
                <CreditCard className="h-4 w-4 mr-2" /> Pagar {fmt(kit39Sel ? cfg.precoKitSegundaTela : totalSel)} em 1x no cartão
              </Button>
            )}
          </div>
          {/* Kit completo R$ 49,90 embaixo (HTML aprovado): caixinha
              pequenininha balançando na beirada, selo de desconto
              verdadeiro, sem falar que perdeu a oferta. Ou continua
              no simulado escolhido ou vai para o kit. */}
          <style>{ESTILO_CAIXINHA}</style>
          <p className="text-center text-xs font-extrabold tracking-widest text-white/60 uppercase">— ou leva tudo junto —</p>
          <button type="button" aria-pressed={kit39Sel} onClick={() => setKit39Sel(!kit39Sel)}
            className={`relative w-full overflow-hidden rounded-3xl border-[3px] text-left text-white p-5 cursor-pointer bg-gradient-to-br from-[#2a1220] to-[#161016] shadow-[0_20px_42px_-18px_rgba(22,16,22,.65)] ${kit39Sel ? "border-[#ec1c7c]" : "border-transparent"}`}
            style={kit39Sel ? undefined : { transformOrigin: "50% 100%", animation: "cnh-kit-sway 2.6s ease-in-out infinite" }}>
            {kit39Sel && <span className="absolute top-4 right-4 z-[2] grid h-8 w-8 place-items-center rounded-full bg-[#ec1c7c] font-extrabold" aria-hidden="true">✓</span>}
            <span className="inline-block rounded-full bg-[#ec1c7c] px-3 py-1.5 text-[11px] font-extrabold tracking-wide uppercase">Mais vantajoso</span>
            <span className="mt-2.5 block text-2xl font-extrabold">Kit Completo</span>
            <span className="mt-1 block pr-24 text-sm font-semibold leading-relaxed text-[#e9c9da]">Tudo junto, sem montar peça por peça:</span>
            <span className="mt-3 block pr-16"><PilulasKit /></span>
            <span className="absolute right-4 top-16 z-[2] rotate-[5deg] rounded-2xl bg-[#ffc61a] px-3 py-2 text-center font-extrabold leading-none text-[#161016] shadow-lg">
              <span className="block text-2xl">{Math.floor((1 - cfg.precoKitSegundaTela / separadoTotal) * 100)}%</span>
              <span className="block text-[11px] tracking-[.14em]">OFF</span>
            </span>
            <span className="absolute right-3 top-36 z-[3] pointer-events-none"><CaixinhaPresente className="w-14" /></span>
            <span className="mt-4 flex flex-wrap items-baseline gap-2.5 pr-20">
              <span className="text-base font-bold text-[#c9a7ba] line-through">{fmt(separadoTotal)}</span>
              <span className="text-5xl font-black leading-none whitespace-nowrap"><small className="text-[.45em]">R$</small> {cfg.precoKitSegundaTela.toFixed(2).replace(".", ",")}</span>
            </span>
            <span className="mt-1.5 block text-[13px] font-semibold text-[#e9c9da]">Comprando separado sairia {fmt(separadoTotal)}. No kit, tudo junto por {fmt(cfg.precoKitSegundaTela)}.</span>
            <span className={`mt-4 block rounded-xl py-3.5 text-center text-base font-extrabold ${kit39Sel ? "bg-[#ec1c7c] text-white" : "bg-white text-[#c40e63]"}`}>
              {kit39Sel ? "✓ Kit completo escolhido" : "Quero meu kit completo"}
            </span>
          </button>
          <p className="text-center text-xs text-white/70">Acesso imediato • Compra 100% segura • Sem mensalidade</p>
        </div>
      </div>
    );
  }

  // Antes de abrir a caixinha: só o valor cheio no topo, sem
  // desconto e sem botão de pagamento (fluxo original).
  if ((modo !== 2 || kitLive) && !descontoRevelado) return (
    <div className="w-full max-w-md mx-auto">
      <style>{ESTILO_CAIXINHA}</style>
      <section aria-label="Kit completo, valor cheio"
        className="relative overflow-hidden rounded-3xl bg-[#161016] text-white p-5 shadow-[0_18px_40px_-18px_rgba(196,14,99,.55)]">
        <div className="pointer-events-none absolute -top-28 -right-20 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(236,28,124,.55),transparent_65%)]" aria-hidden="true" />
        <div className="relative space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xl font-extrabold">Kit Completo</p>
              <p className="mt-0.5 text-sm font-semibold text-[#e9c9da]">Tudo da plataforma, junto, num preço só</p>
            </div>
            <span className="shrink-0 rotate-3 rounded-full bg-[#ffc61a] px-3 py-1.5 text-sm font-extrabold text-[#161016]">Oferta especial</span>
          </div>
          <p className="flex flex-wrap items-baseline gap-2.5">
            <span className="text-5xl font-black leading-none whitespace-nowrap"><small className="text-[.45em]">R$</small> {separadoTotal.toFixed(2).replace(".", ",")}</span>
            <span className="text-[13px] font-semibold text-[#e9c9da]">valor cheio • pagamento único</span>
          </p>
          <PilulasKit />
          <p className="text-sm text-white/85">Tudo para você passar de primeira na prova do Detran, sem travar nas pegadinhas!</p>
        </div>
      </section>
    </div>
  );

  if (modo !== 2 || kitLive) return (
    <div className="w-full max-w-md mx-auto space-y-4">
      <style>{ESTILO_CAIXINHA}</style>
      {/* Primeira tela no visual aprovado do HTML (2026-12-26):
          cartão preto, rosa #ec1c7c, selo amarelo "Oferta
          especial", pílulas do que tem dentro do kit. */}
      <section aria-label="Oferta do kit completo"
        className="relative overflow-hidden rounded-3xl bg-[#161016] text-white p-5 shadow-[0_18px_40px_-18px_rgba(196,14,99,.55)]">
        <div className="pointer-events-none absolute -top-28 -right-20 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(236,28,124,.55),transparent_65%)]" aria-hidden="true" />
        <div className="relative space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xl font-extrabold">Kit Completo</p>
              <p className="mt-0.5 text-sm font-semibold text-[#e9c9da]">Tudo da plataforma, junto, num preço só</p>
            </div>
            <span className="shrink-0 rotate-3 rounded-full bg-[#ffc61a] px-3 py-1.5 text-sm font-extrabold text-[#161016]">
              {kitLive && !dentro ? "Código da live" : "Oferta especial"}
            </span>
          </div>
          <p className="flex flex-wrap items-baseline gap-2.5">
            <span className="text-lg font-bold text-[#c9a7ba] line-through">{fmt(separadoTotal)}</span>
            <span className="text-5xl font-black leading-none whitespace-nowrap"><small className="text-[.45em]">R$</small> {cfg.precoKit.toFixed(2).replace(".", ",")}</span>
            <span className="text-[13px] font-semibold text-[#e9c9da]">pagamento único</span>
          </p>
        </div>
      </section>
      <div className="rounded-3xl overflow-hidden border border-pink-500/40 bg-[#0d0a1f] text-white shadow-[0_0_40px_rgba(236,72,153,0.25)]">
      <div className="p-4 sm:p-5 space-y-4 bg-gradient-to-b from-[#17102e] to-[#0d0a1f]">
        {/* Gerar pagamento logo abaixo do valor, no topo:
            desconto estourou, a pessoa já gera o Pix/QR sem
            rolar. Direitos e detalhes ficam abaixo. */}
        <div className="rounded-2xl border border-pink-500/40 bg-black/30 p-3 space-y-2.5">
          {dentro ? (
            <p className="flex items-center justify-center gap-2 text-sm font-extrabold text-white/85">
              <Clock className="h-4 w-4 text-pink-400" /> Essa oferta fica por <span className="tabular-nums text-pink-400">{relogio}</span>
            </p>
          ) : (
            <p className="text-center text-sm font-bold">✅ Código da live aplicado enquanto a live estiver aberta.</p>
          )}
        <Button disabled={loading} onClick={() => onPagar(["kit"], kitLive ? cupom : "", cfg.precoKit, "pix")}
          className="w-full min-h-14 h-auto py-3 whitespace-normal leading-snug rounded-2xl font-extrabold text-base bg-pink-600 hover:bg-pink-500 text-white cursor-pointer shadow-[0_0_24px_rgba(236,72,153,0.55)]">
          {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <><PixIcon className="h-5 w-5 mr-2 shrink-0" /> Gerar QR Code no Pix — {fmt(cfg.precoKit)}</>}
        </Button>
        {cardEnabled && (
          <Button type="button" disabled={loading}
            onClick={() => onPagar(["kit"], kitLive ? cupom : "", cfg.precoKit, "cartao")}
            className="w-full min-h-12 h-auto py-2.5 whitespace-normal leading-snug rounded-2xl font-extrabold text-sm bg-transparent border border-pink-500/60 text-pink-400 hover:bg-pink-500/10 cursor-pointer">
            <CreditCard className="h-4 w-4 mr-2" /> Pagar {fmt(cfg.precoKit)} em 1x no cartão de crédito
          </Button>
        )}
          <p className="text-center text-xs text-white/70">Acesso imediato • Compra 100% segura • Sem mensalidade</p>
        </div>
        <PilulasKit />
        <p className="text-sm text-white/85">Tudo para você passar de primeira na prova do Detran, sem travar nas pegadinhas!</p>
        <div className="rounded-2xl border border-amber-500/50 bg-[#3a2410] p-4 text-sm leading-relaxed">
          <b className="text-amber-400">⚠️ IMPORTANTE:</b> Nas próximas 3 horas, você leva o KIT COMPLETO por
          apenas {fmt(cfg.precoKit)}. Após esse prazo, os materiais serão vendidos de forma 100% individual e
          cada pré-teste será cobrado por tentativa! Garanta o pacote completo agora.
        </div>
        <p className="font-extrabold">O que vem no seu Kit Completo:</p>
        <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2.5">
          {ITENS_KIT.map(([icone, titulo, desc]) => (
            <div key={titulo} className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-white/5 p-3">
              <p className="text-sm font-bold leading-snug break-words">{icone} {titulo}</p>
              <p className="mt-1 text-xs leading-snug text-white/70 break-words">{desc}</p>
            </div>
          ))}
        </div>
        <div className="rounded-2xl border border-white/10 bg-black/30 p-3 text-sm space-y-1">
          <p className="font-extrabold text-center">Valor de cada item separado</p>
          {valoresItensKit(cfg).map(v=><p key={v.item} className="flex justify-between gap-2"><span className="min-w-0 break-words">{v.titulo}</span><b className="whitespace-nowrap">{fmt(v.preco)}</b></p>)}
          <p className="flex justify-between border-t border-white/15 pt-1 font-extrabold"><span>Separado</span><span>{fmt(separadoTotal)}</span></p>
        </div>
        <p className="text-center text-sm text-white/80">De {fmt(separadoTotal)} por apenas</p>
        <p className="text-center text-4xl sm:text-5xl font-black text-pink-500 -mt-2 whitespace-nowrap">{fmt(cfg.precoKit)}</p>
        <p className="text-center text-xs text-white/70 -mt-2">Preço único • Sem mensalidades • Acesso imediato</p>
        <p className="text-center text-xs text-white/70">Acesso imediato • Compra 100% segura • Satisfação garantida</p>
        {/* Separado em CINZA, só explicação (2026-12-26): sem botão
            chamando. A pessoa sabe que, se não conseguir o kit
            agora, depois os R$ 37,00 dela ainda servem para uma
            parte — e ela volta. */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-center space-y-1 opacity-70">
          <p className="text-xs font-bold tracking-wide text-white/50">ENTENDA</p>
          <p className="text-sm text-white/60 leading-relaxed">
            Depois do prazo, você ainda pode comprar separado. Só o simulado, só o teórico ou só o
            psicotécnico por {fmt(cfg.precoTeorico)} cada. Tudo separado sairia por {fmt(separadoTotal)}.
          </p>
        </div>
      </div>
      </div>
    </div>
  );

}
