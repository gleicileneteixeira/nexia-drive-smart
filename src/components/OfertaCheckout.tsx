// Oferta 2 (Kit 3h) e Oferta 3 (pedido depois das 3h, grupo
// DENTRO do pedido — sem oferta 4). Preços da config do admin;
// total final sempre confirmado no servidor ao gerar o Pix.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2, Clock, CreditCard } from "lucide-react";
import { IMAGENS_COMBO } from "@/lib/combo-imagens";
import { combosOferta, dentroDaJanela, totalSeparado, valoresItensKit, type ConfigOferta, type ItemOferta } from "@/lib/oferta-24h";

const fmt = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

// Símbolo do Pix (losango verde-água oficial), par do ícone de cartão.
function PixIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="#32BCAD" fillRule="evenodd">
      <path d="M12 1.8 22.2 12 12 22.2 1.8 12Z M12 6.6 17.4 12 12 17.4 6.6 12Z" />
    </svg>
  );
}

export function OfertaCheckout({ cfg, cadastroEm, loading, cardEnabled = false, onPagar, relogioReinicia = false, onJanelaExpirar }: {
  cfg: ConfigOferta; cadastroEm: string; loading: boolean;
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
  const [preteste, setPreteste] = useState(true); // só com simulado
  const [cupom, setCupom] = useState("");
  const [cupomMsg, setCupomMsg] = useState("");
  const [kitLive, setKitLive] = useState(false); // código da live válido
  const [restam, setRestam] = useState(() => {
    const fim = new Date(cadastroEm).getTime() + cfg.janelaHoras * 3600_000;
    return Number.isFinite(fim) ? Math.max(0, Math.floor((fim - Date.now()) / 1000)) : 0;
  });
  // Janela expirou com a página aberta: painel do Kit sai e entra o
  // pedido separado, sem precisar recarregar.
  const dentro = dentroBruto && restam > 0;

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
  const descontoPct = cfg.precoAncora > 0 ? Math.max(0, Math.min(99, Math.floor((1 - cfg.precoKit / cfg.precoAncora) * 100))) : 0;
  if ((dentro && cfg.ofertas.oferta2) || kitLive) return (
    <div className="max-w-md mx-auto rounded-3xl overflow-hidden border border-pink-500/40 bg-[#0d0a1f] text-white shadow-[0_0_40px_rgba(236,72,153,0.25)]">
      <img src={IMAGENS_COMBO.kitCaixinha} alt="Kit CNH Fora da Caixinha" className="w-full max-h-56 object-cover" />
      <div className="p-5 space-y-4 bg-gradient-to-b from-[#17102e] to-[#0d0a1f]">
        <p className="text-center">
          <span className="inline-block rounded-full px-4 py-1.5 text-[11px] font-extrabold tracking-wide text-white bg-gradient-to-r from-pink-600 via-rose-500 to-amber-500">
            ⏰ {kitLive && !dentro ? "CÓDIGO DA LIVE — KIT LIBERADO" : "OFERTA EXCLUSIVA: SÓ NAS PRÓXIMAS 3 HORAS!"}
          </span>
        </p>
        <h2 className="text-center text-3xl font-display font-black leading-tight">Kit CNH Fora da Caixinha</h2>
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
        <div className="grid grid-cols-2 gap-2.5">
          {ITENS_KIT.map(([icone, titulo, desc]) => (
            <div key={titulo} className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <p className="text-sm font-bold leading-snug">{icone} {titulo}</p>
              <p className="mt-1 text-xs leading-snug text-white/70">{desc}</p>
            </div>
          ))}
        </div>
        <div className="rounded-2xl border border-white/10 bg-black/30 p-3 text-sm space-y-1">
          <p className="font-extrabold text-center">Valor de cada item separado</p>
          {valoresItensKit(cfg).map(v=><p key={v.item} className="flex justify-between gap-2"><span>{v.titulo}</span><b>{fmt(v.preco)}</b></p>)}
          <p className="flex justify-between border-t border-white/15 pt-1 font-extrabold"><span>Separado</span><span>{fmt(totalSeparado(cfg) ?? 89.6)}</span></p>
        </div>
        <p className="text-center text-sm text-white/80">De {fmt(totalSeparado(cfg) ?? cfg.precoAncora)} por apenas</p>
        <p className="text-center text-5xl font-black text-pink-500 -mt-2">{fmt(cfg.precoKit)}</p>
        <p className="text-center text-xs text-white/70 -mt-2">Preço único • Sem mensalidades • Acesso imediato</p>
        {dentro ? (
        <div className="rounded-2xl border border-white/15 bg-black/60 text-center py-3">
          <small className="block text-[11px] tracking-widest text-white/70">SUA OFERTA EXPIRA EM:</small>
          <span className="text-4xl font-black tracking-widest inline-flex items-center gap-2">
            <Clock className="h-7 w-7" />{relogio}</span>
          <small className="block text-[11px] tracking-widest text-white/70">{relogioReinicia ? "O DESCONTO PODE ACABAR A QUALQUER MOMENTO" : "RESTA APENAS ESTA CHANCE!"}</small>
        </div>) : (
        <p className="rounded-2xl border border-white/15 bg-black/60 text-center py-3 text-sm font-bold">✅ Código da live aplicado: Kit completo por {fmt(cfg.precoKit)} enquanto a live estiver aberta.</p>)}
        <Button disabled={loading} onClick={() => onPagar(["kit"], kitLive ? cupom : "", cfg.precoKit, "pix")}
          className="w-full h-14 rounded-2xl font-extrabold text-base bg-pink-600 hover:bg-pink-500 text-white cursor-pointer shadow-[0_0_24px_rgba(236,72,153,0.55)]">
          {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <><PixIcon className="h-5 w-5 mr-2 shrink-0" /> 👉 QUERO O KIT COMPLETO POR {fmt(cfg.precoKit)}</>}
        </Button>
        {cardEnabled && (
          <Button type="button" disabled={loading}
            onClick={() => onPagar(["kit"], kitLive ? cupom : "", cfg.precoKit, "cartao")}
            className="w-full h-12 rounded-2xl font-extrabold text-sm bg-transparent border border-pink-500/60 text-pink-400 hover:bg-pink-500/10 cursor-pointer">
            <CreditCard className="h-4 w-4 mr-2" /> Pagar {fmt(cfg.precoKit)} em 1x no cartão de crédito
          </Button>
        )}
        <p className="text-center text-xs text-white/70">Acesso imediato • Compra 100% segura • Satisfação garantida</p>
        {/* Combos: só uma parte por R$29,90; kit segue o mais
            vantajoso (foguetinho). Preço confirmado no servidor. */}
        <div className="space-y-2">
          <p className="text-center text-xs font-bold text-white/70">OU ESCOLHA SÓ UMA PARTE — ACESSO SÓ DO QUE COMPRAR</p>
          <div className="grid grid-cols-2 gap-2">
            {combosOferta(cfg).filter((c) => !c.destaque).map((c) => (
              <div key={c.item} className="rounded-2xl border border-white/15 bg-white/5 p-3 text-center space-y-2">
                <p className="text-sm font-extrabold">{c.item === "psicotecnico" ? "🧠" : "📘"} {c.titulo}</p>
                <p className="text-2xl font-black text-pink-500">{fmt(c.preco)}</p>
                <Button disabled={loading} onClick={() => onPagar([c.item], "", c.preco, "pix")}
                  className="w-full h-10 rounded-xl font-extrabold text-sm bg-white/10 hover:bg-white/20 text-white cursor-pointer">
                  Quero só {c.item === "psicotecnico" ? "o psicotécnico" : "o teórico"}
                </Button>
                {cardEnabled && (
                  <button type="button" disabled={loading} onClick={() => onPagar([c.item], "", c.preco, "cartao")}
                    className="w-full text-xs underline text-white/60 cursor-pointer">ou 1x no cartão</button>
                )}
              </div>
            ))}
          </div>
          <p className="text-center text-xs text-amber-300 font-bold">🚀 Separado sai {fmt(combosOferta(cfg)[2].separado ?? 89.6)} — no Kit Completo você leva tudo por {fmt(cfg.precoKit)}.</p>
        </div>
      </div>
    </div>
  );

  // ── Oferta 3: pedido separado, bumps flagados, grupo dentro ──
  // Adicional desligado/sem preço no admin não aparece nem entra no
  // total (antes aparecia e o servidor recusava o pedido inteiro).
  const materialDisp = cfg.adicionais.material.ativo && (cfg.adicionais.material.preco ?? 0) > 0;
  const grupoDisp = cfg.adicionais.grupo.ativo && (cfg.adicionais.grupo.preco ?? 0) > 0;
  const precoMaterial = cfg.adicionais.material.preco ?? 0;
  const precoGrupo = cfg.adicionais.grupo.preco ?? 0;
  const materialEfetivo = material && materialDisp;
  const grupoEfetivo = grupo && grupoDisp;
  const subtotal = cfg.precoSimulado + (materialEfetivo ? precoMaterial : 0) + (grupoEfetivo ? precoGrupo : 0) + (preteste ? cfg.precoPreTeste : 0);
  const total = Math.round(subtotal * 100) / 100;
  const itens: ItemOferta[] = ["simulado", ...(materialEfetivo ? ["material" as const] : []), ...(grupoEfetivo ? ["grupo" as const] : []), ...(preteste ? ["preteste" as const] : [])];
  const bump = (ativo: boolean, set: (v: boolean) => void, img: string, titulo: string, desc: string, de: number, por: number, nao: string) => (
    <div className={`rounded-2xl border-2 border-dashed p-4 space-y-3 ${ativo ? "border-pink-500 bg-white/5" : "border-white/15 bg-black/40"}`}>
      <span className="inline-block bg-gradient-to-r from-pink-600 via-rose-500 to-amber-500 text-white rounded-full px-3 py-0.5 text-[11px] font-extrabold">OFERTA ESPECIAL</span>
      <label className="flex gap-3 items-start cursor-pointer">
        <input type="checkbox" checked={ativo} onChange={(e) => set(e.target.checked)} className="w-6 h-6 mt-1 accent-pink-600 shrink-0" />
        <img src={img} alt="" className="w-[72px] h-[72px] object-cover rounded-xl shrink-0" />
        <span className="text-sm"><b className="text-base">{titulo}</b><br />{desc}<br />
          <s className="text-white/50">{fmt(de)}</s> <b className="text-pink-500 text-lg">+ {fmt(por)}</b></span>
      </label>
      <Button type="button" onClick={() => set(true)} className="w-full h-11 rounded-xl font-extrabold bg-pink-600 hover:bg-pink-500 text-white shadow-[0_0_24px_rgba(236,72,153,0.55)] cursor-pointer">
        {ativo ? "✓ Adicionado ao meu pedido" : "Adicionar ao meu pedido"}</Button>
      <button type="button" onClick={() => set(false)} className="w-full text-sm underline text-white/60 cursor-pointer">{nao}</button>
    </div>
  );
  return (
    <div className="max-w-md mx-auto rounded-3xl border border-pink-500/40 bg-gradient-to-b from-[#17102e] to-[#0d0a1f] text-white shadow-[0_0_40px_rgba(236,72,153,0.25)] p-6 space-y-4">
      <p className="text-center text-sm font-semibold">Dicas simples, fora da caixinha, de fácil aprendizado.</p>
      <p className="font-black tracking-[0.2em] text-xs text-white/70">SEU PEDIDO — DEPOIS DAS 3H, SEPARADO</p>
      <div className="rounded-2xl border border-amber-500/40 bg-black/30 p-3 text-xs space-y-1">
        <p className="flex justify-between"><span>🧠 Psicotécnico separado</span><b>{fmt(cfg.precoPsicotecnico)}</b></p>
        <p className="flex justify-between"><span>📘 Teórico + simulado separado</span><b>{fmt(cfg.precoTeorico)}</b></p>
        <p className="flex justify-between"><span>🎯 Pré-teste (só com simulado)</span><b>+ {fmt(cfg.precoPreTeste)}</b></p>
        <p className="flex justify-between"><span>👥 Grupo de estudos</span><b>+ {fmt(precoGrupo || 9.9)}</b></p>
        <p className="font-extrabold text-amber-300">🚀 Separado tudo sai {fmt(totalSeparado(cfg) ?? 89.6)}; no Kit das 3h era {fmt(cfg.precoKit)} — o kit é o mais vantajoso.</p>
      </div>
      <div className="flex gap-3 items-center border-b border-white/15 pb-3">
        <input type="checkbox" checked disabled aria-label="Simulado DETRAN (item obrigatório)"
          className="w-6 h-6 accent-pink-600 shrink-0 cursor-not-allowed" />
        <img src={IMAGENS_COMBO.kitCaixinha} alt="" className="w-[72px] h-[72px] object-cover rounded-xl" />
        <span className="flex-1 text-sm"><b className="text-base">Simulado DETRAN</b><br />
          <small className="text-white/70">Acesso ao simulado completo</small><br />
          <small className="font-bold text-amber-400">Item obrigatório</small></span>
        <span className="text-right"><s className="text-white/50">{fmt(cfg.precoAncora)}</s><br />
          <b className="text-pink-500 text-xl">{fmt(cfg.precoSimulado)}</b></span>
      </div>
      <h3 className="font-bold">Espere! Quer chegar mais preparada para a prova?</h3>
      {materialDisp && bump(material, setMaterial, IMAGENS_COMBO.simuladoCelulares, "Kit de materiais de apoio",
        "Resumos, macetes, dicas e jogos de aprendizagem.", Math.max(29.9, precoMaterial), precoMaterial, "Não, quero somente o simulado.")}
      {bump(preteste, setPreteste, IMAGENS_COMBO.simuladoCelulares, "Pré-teste — só com o simulado",
        "Pré-teste com questões de prova. Não vende sozinho: entra junto do simulado deste pedido.", 29.9, cfg.precoPreTeste, "Não, quero sem pré-teste.")}
      {grupoDisp && bump(grupo, setGrupo, IMAGENS_COMBO.grupoEstudos, "Grupo de estudos — não estude sozinha!",
        "Dicas, orientações e apoio para a preparação, com troca de conhecimento e aprendizado.", Math.max(19.9, precoGrupo), precoGrupo, "Não, obrigada.")}
      <div className="flex gap-2">
        <input value={cupom} onChange={(e) => { setCupom(e.target.value.toUpperCase()); setKitLive(false); }}
          placeholder="Código da live (participante da live)"
          className="flex-1 px-3 py-2 text-sm rounded-xl bg-black/60 border border-white/15 text-white placeholder:text-white/50 uppercase" />
        <Button type="button" variant="secondary" onClick={aplicarCupom} className="cursor-pointer bg-transparent border border-pink-500/50 text-pink-400 hover:bg-pink-500/10">Aplicar</Button>
      </div>
      <p className="text-xs text-white/70">{cupomMsg || "Com o código da live, o Kit completo volta a R$ 29,90. Só vale enquanto a live estiver aberta."}</p>
      <div className="space-y-1 text-sm">
        <p className="flex justify-between"><span>Subtotal</span><span>{fmt(subtotal)}</span></p>
        <p className="flex justify-between text-xl font-black border-t border-white/15 pt-2">
          <span>{cardEnabled ? "Total" : "Total no Pix"}</span><span className="text-pink-500">{fmt(total)}</span></p>
      </div>
      <Button disabled={loading} onClick={() => onPagar(itens, "", total, "pix")}
        className="w-full h-12 rounded-xl font-extrabold text-base cursor-pointer bg-pink-600 hover:bg-pink-500 text-white shadow-[0_0_24px_rgba(236,72,153,0.55)]">
        {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <><PixIcon className="h-5 w-5 mr-2" /> Pagar com Pix →</>}
      </Button>
      {cardEnabled && (
        <Button type="button" disabled={loading} onClick={() => onPagar(itens, "", total, "cartao")}
          className="w-full h-12 rounded-xl font-extrabold text-sm cursor-pointer bg-transparent border border-pink-500/60 text-pink-400 hover:bg-pink-500/10">
          <CreditCard className="h-4 w-4 mr-2" /> Pagar {fmt(total)} em 1x no cartão de crédito
        </Button>
      )}
      <p className="text-xs text-center text-white/70">O simulador é item obrigatório. Os adicionais são opcionais e só entram no pedido se você escolher.</p>
    </div>
  );
}
