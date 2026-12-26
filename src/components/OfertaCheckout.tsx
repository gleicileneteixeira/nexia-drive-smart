// Oferta 2 (Kit 3h) e Oferta 3 (pedido depois das 3h, grupo
// DENTRO do pedido — sem oferta 4). Preços da config do admin;
// total final sempre confirmado no servidor ao gerar o Pix.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2, Clock, CreditCard } from "lucide-react";
import { IMAGENS_COMBO } from "@/lib/combo-imagens";
import { dentroDaJanela, totalSeparado, valoresItensKit, type ConfigOferta, type ItemOferta, type ModoCobranca } from "@/lib/oferta-24h";

const fmt = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

// Símbolo do Pix (losango verde-água oficial), par do ícone de cartão.
function PixIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="#32BCAD" fillRule="evenodd">
      <path d="M12 1.8 22.2 12 12 22.2 1.8 12Z M12 6.6 17.4 12 12 17.4 6.6 12Z" />
    </svg>
  );
}

export function OfertaCheckout({ cfg, cadastroEm, loading, cardEnabled = false, onPagar, relogioReinicia = false, onJanelaExpirar, modo }: {
  cfg: ConfigOferta; cadastroEm: string; loading: boolean;
  // Modo de cobrança do Admin: 1 kit sempre renovando, 2 compra
  // individual (psicotécnico ou teórico + liberados no pagamento).
  modo?: ModoCobranca;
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
  // (oferta exclusiva 3h, 66% desconto, aviso, grade, contador)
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
  const separadoTotal = totalSeparado(cfg) ?? 89.9;
  const economia = Math.max(0, Math.round((separadoTotal - cfg.precoKit) * 100) / 100);
  const descontoPct = separadoTotal > 0 ? Math.max(0, Math.min(99, Math.floor((1 - cfg.precoKit / separadoTotal) * 100))) : 0;
  // ── Modo 2 (2026-12-26), duas telas: 1) a pessoa marca se
  // quer simulado psicotécnico ou simulado teórico; 2) só
  // depois cai na tela de pagamento, com o simulado escolhido
  // em cima e, embaixo, "Você também tem liberados para você"
  // (oferta especial porque está comprando o simulado): grupo
  // de estudo + material de apoio marcados, desmarcáveis,
  // total recalculando e botão gerar Pix na mesma tela.
  // Grupo/material não vendem sozinhos. SEM kit no modo 2
  // (2026-12-26): kit completo por R$ 29,90 é só o modo 1;
  // o modo 2 é justamente quando acabou essa primeira opção. ──
  if (modo === 2) {
    const grupoDisp = cfg.adicionais.grupo.ativo && (cfg.adicionais.grupo.preco ?? 0) > 0;
    const materialDisp = cfg.adicionais.material.ativo && (cfg.adicionais.material.preco ?? 0) > 0;
    // Tela 1: marcar psicotécnico ou teórico.
    if (!simuladoSel) {
      const opcao = (item: "psicotecnico" | "teorico", icone: string, titulo: string, desc: string, preco: number) => (
        <button key={item} type="button" onClick={() => setSimuladoSel(item)}
          className="min-w-0 overflow-hidden rounded-2xl border-2 border-white/15 bg-white/5 p-4 text-center space-y-1 cursor-pointer transition hover:border-pink-500 hover:bg-pink-600/15">
          <p className="text-base font-extrabold leading-snug break-words">{icone} {titulo}</p>
          <p className="text-xs leading-snug text-white/60 break-words">{desc}</p>
          <p className="text-2xl sm:text-3xl font-black text-pink-500 whitespace-nowrap">{fmt(preco)}</p>
          <p className="text-xs font-bold text-pink-400">Toque para escolher →</p>
        </button>
      );
      return (
        <div className="w-full max-w-md mx-auto rounded-3xl overflow-hidden border border-pink-500/40 bg-[#0d0a1f] text-white shadow-[0_0_40px_rgba(236,72,153,0.25)]">
          <div className="p-4 sm:p-5 space-y-4 bg-gradient-to-b from-[#17102e] to-[#0d0a1f]">
            <h2 className="text-center text-2xl font-display font-black leading-tight">Qual simulado você quer?</h2>
            <p className="text-center text-sm text-white/85">Pagamento único, sem mensalidade. Acesso só do que você comprar.</p>
            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2.5">
              {opcao("psicotecnico", "🧠", "Simulado do Psicotécnico", "Acesso só ao psicotécnico", cfg.precoPsicotecnico)}
              {opcao("teorico", "📘", "Simulado do Teórico", "Acesso só ao teórico e simulado", cfg.precoTeorico)}
            </div>
            <p className="text-center text-xs text-white/70">Marque uma opção para continuar para o pagamento.</p>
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
            <button type="button" onClick={() => setSimuladoSel(null)} className="text-xs underline text-white/60 cursor-pointer">trocar de simulado</button>
          </div>
          <div className="rounded-2xl border border-dashed border-amber-500/50 bg-white/5 p-3.5 space-y-2.5 overflow-hidden">
            <p className="text-center"><span className="inline-block max-w-full rounded-full bg-gradient-to-r from-pink-600 via-rose-500 to-amber-500 px-3 py-1 text-[11px] font-extrabold tracking-wide leading-snug">OFERTA ESPECIAL PARA VOCÊ</span></p>
            <p className="text-base font-extrabold text-center">Você também tem liberados para você</p>
            <p className="text-xs text-white/70 text-center">Porque você está comprando o simulado, estes também ficaram disponíveis para você:</p>
            {grupoDisp && (
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={grupo} onChange={(e) => setGrupo(e.target.checked)} className="w-5 h-5 accent-pink-600 shrink-0" />
              <span className="flex-1 min-w-0 break-words">👥 Grupo de estudo</span><b className="whitespace-nowrap">+ {fmt(cfg.adicionais.grupo.preco ?? 9.9)}</b>
            </label>)}
            {materialDisp && (
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={material} onChange={(e) => setMaterial(e.target.checked)} className="w-5 h-5 accent-pink-600 shrink-0" />
              <span className="flex-1 min-w-0 break-words">📚 Material de apoio</span><b className="whitespace-nowrap">+ {fmt(cfg.adicionais.material.preco ?? 14.9)}</b>
            </label>)}
            <p className="text-xs text-white/70 text-center">Grupo de estudo e material de apoio não vendem sozinhos: só junto do simulado. Não quer algum? É só desmarcar.</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/30 p-3 text-sm space-y-1">
            <p className="flex justify-between gap-2"><span className="min-w-0 break-words">{tituloSel}</span><b className="whitespace-nowrap">{fmt(precoSel)}</b></p>
            {grupoEfetivo && <p className="flex justify-between gap-2"><span className="min-w-0 break-words">👥 Grupo de estudo</span><b className="whitespace-nowrap">{fmt(cfg.adicionais.grupo.preco ?? 9.9)}</b></p>}
            {materialEfetivo && <p className="flex justify-between gap-2"><span className="min-w-0 break-words">📚 Material de apoio</span><b className="whitespace-nowrap">{fmt(cfg.adicionais.material.preco ?? 14.9)}</b></p>}
            <p className="flex flex-wrap justify-between gap-x-2 gap-y-1 border-t border-white/15 pt-2 text-xl font-black"><span>Você vai pagar</span><span className="text-pink-500 whitespace-nowrap">{fmt(totalSel)}</span></p>
          </div>
          <Button disabled={loading} onClick={() => onPagar(itensSel, "", totalSel, "pix")}
            className="w-full min-h-14 h-auto py-3 whitespace-normal leading-snug rounded-2xl font-extrabold text-base bg-pink-600 hover:bg-pink-500 text-white cursor-pointer shadow-[0_0_24px_rgba(236,72,153,0.55)]">
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <><PixIcon className="h-5 w-5 mr-2 shrink-0" /> Gerar Pix — {fmt(totalSel)}</>}
          </Button>
          {cardEnabled && (
            <Button type="button" disabled={loading} onClick={() => onPagar(itensSel, "", totalSel, "cartao")}
              className="w-full min-h-12 h-auto py-2.5 whitespace-normal leading-snug rounded-2xl font-extrabold text-sm bg-transparent border border-pink-500/60 text-pink-400 hover:bg-pink-500/10 cursor-pointer">
              <CreditCard className="h-4 w-4 mr-2" /> Pagar {fmt(totalSel)} em 1x no cartão de crédito
            </Button>
          )}
          <p className="text-center text-xs text-white/70">Acesso imediato • Compra 100% segura • Sem mensalidade</p>
        </div>
      </div>
    );
  }

  if (modo !== 2 || kitLive) return (
    <div className="w-full max-w-md mx-auto rounded-3xl overflow-hidden border border-pink-500/40 bg-[#0d0a1f] text-white shadow-[0_0_40px_rgba(236,72,153,0.25)]">
      <img src={IMAGENS_COMBO.kitCaixinha} alt="Kit CNH Fora da Caixinha" className="w-full max-h-56 object-cover" />
      <div className="p-4 sm:p-5 space-y-4 bg-gradient-to-b from-[#17102e] to-[#0d0a1f]">
        <p className="text-center">
          <span className="inline-block rounded-full px-4 py-1.5 text-[11px] font-extrabold tracking-wide text-white bg-gradient-to-r from-pink-600 via-rose-500 to-amber-500">
            ⏰ {kitLive && !dentro ? "CÓDIGO DA LIVE — KIT LIBERADO" : "Sua condição especial expira em 3 horas"}
          </span>
        </p>
        <h2 className="text-center text-2xl sm:text-3xl font-display font-black leading-tight break-words">Kit CNH Fora da Caixinha</h2>
        <p className="text-center">
          <span className="inline-block rounded-full bg-pink-600 px-4 py-1 text-xs font-extrabold tracking-wide">
            🚀 MAIS VANTAJOSO — KIT COMPLETO COM {descontoPct}% DE DESCONTO
          </span>
        </p>
        <p className="text-center text-sm text-white/85">
          Tudo para você passar de primeira na prova do Detran, sem travar nas pegadinhas!
        </p>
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
        {dentro ? (
        <div className="rounded-2xl border border-white/15 bg-black/60 text-center py-3">
          <small className="block text-[11px] tracking-widest text-white/70">SUA OFERTA EXPIRA EM:</small>
          <span className="text-3xl sm:text-4xl font-black tracking-widest inline-flex items-center gap-2 whitespace-nowrap">
            <Clock className="h-7 w-7" />{relogio}</span>
          <small className="block text-[11px] tracking-widest text-white/70">O RELÓGIO CONTA DO SEU CADASTRO, MESMO SE VOCÊ SAIR DA TELA</small>
        </div>) : (
        <p className="rounded-2xl border border-white/15 bg-black/60 text-center py-3 text-sm font-bold">✅ Código da live aplicado: Kit completo por {fmt(cfg.precoKit)} enquanto a live estiver aberta.</p>)}
        <Button disabled={loading} onClick={() => onPagar(["kit"], kitLive ? cupom : "", cfg.precoKit, "pix")}
          className="w-full min-h-14 h-auto py-3 whitespace-normal leading-snug rounded-2xl font-extrabold text-base bg-pink-600 hover:bg-pink-500 text-white cursor-pointer shadow-[0_0_24px_rgba(236,72,153,0.55)]">
          {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <><PixIcon className="h-5 w-5 mr-2 shrink-0" /> 👉 QUERO O KIT COMPLETO POR {fmt(cfg.precoKit)}</>}
        </Button>
        {cardEnabled && (
          <Button type="button" disabled={loading}
            onClick={() => onPagar(["kit"], kitLive ? cupom : "", cfg.precoKit, "cartao")}
            className="w-full min-h-12 h-auto py-2.5 whitespace-normal leading-snug rounded-2xl font-extrabold text-sm bg-transparent border border-pink-500/60 text-pink-400 hover:bg-pink-500/10 cursor-pointer">
            <CreditCard className="h-4 w-4 mr-2" /> Pagar {fmt(cfg.precoKit)} em 1x no cartão de crédito
          </Button>
        )}
        <p className="text-center text-xs text-white/70">Acesso imediato • Compra 100% segura • Satisfação garantida</p>
        {/* Separado em CINZA, só explicação (2026-12-26): sem botão
            chamando. A pessoa sabe que, se não conseguir o kit
            agora, depois os R$ 29,90 dela ainda servem para uma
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
  );

}
