import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Loader2, CheckCircle2, Copy, Clock, CreditCard, Sparkles, Terminal, BookOpen } from "lucide-react";
import { getExpiryDate, isProfileExpired } from "@/lib/subscription";
import { GroupPopups } from "@/components/WhatsAppGroupPopup";
import { OfertaCheckout } from "@/components/OfertaCheckout";
import { CompletarPerfil } from "@/components/CompletarPerfil";
import { InstalarAppPrimeiroAcesso } from "@/components/InstalarAppPopup";
import { trackSite } from "@/lib/track-site";
import { refAfiliadaAtual } from "@/lib/afiliadas-client";
import { parseConfig, CONFIG_PADRAO, dentroDaJanela, inicioJanelaOferta, relogioReiniciaAoAceitar, type ConfigOferta, type ItemOferta } from "@/lib/oferta-24h";

// Símbolo do Pix (losango verde-água oficial), par do ícone de cartão.
function PixIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="#32BCAD" fillRule="evenodd">
      <path d="M12 1.8 22.2 12 12 22.2 1.8 12Z M12 6.6 17.4 12 12 17.4 6.6 12Z" />
    </svg>
  );
}

export const Route = createFileRoute("/checkout")({
  validateSearch: (s: Record<string, unknown>) => ({
    retornoPreTeste: typeof s.retornoPreTeste === "string" ? s.retornoPreTeste : undefined,
  }),
  component: CheckoutPage,
  head: () => ({ meta: [{ title: "Checkout Pix — CNH Fora da Caixinha Detran" }] }),
});

function playWinChime() {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.50];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.12, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.5);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now + idx * 0.12); osc.stop(now + idx * 0.12 + 0.5);
    });
  } catch (e) { console.warn("Failed to play audio chime:", e); }
}

function startConfetti() {
  const canvas = document.createElement("canvas");
  canvas.id = "confetti-canvas";
  canvas.style.cssText = "position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:9999";
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const width = canvas.width = window.innerWidth;
  const height = canvas.height = window.innerHeight;
  const colors = ["#2563eb", "#3b82f6", "#eab308", "#10b981", "#ef4444", "#a855f7"];
  const particles: Array<{
    x: number; y: number; size: number; color: string;
    speedX: number; speedY: number; rotation: number; rotationSpeed: number;
  }> = [];
  for (let i = 0; i < 150; i++) {
    const isLeft = Math.random() > 0.5;
    particles.push({
      x: isLeft ? 0 : width, y: height - 50,
      size: Math.random() * 8 + 6,
      color: colors[Math.floor(Math.random() * colors.length)],
      speedX: (isLeft ? 1 : -1) * (Math.random() * 15 + 8),
      speedY: -(Math.random() * 20 + 15),
      rotation: Math.random() * 360,
      rotationSpeed: Math.random() * 10 - 5,
    });
  }
  function update() {
    let alive = false;
    ctx!.clearRect(0, 0, width, height);
    particles.forEach(p => {
      p.x += p.speedX; p.y += p.speedY; p.speedY += 0.5; p.speedX *= 0.98; p.rotation += p.rotationSpeed;
      ctx!.save(); ctx!.translate(p.x, p.y); ctx!.rotate((p.rotation * Math.PI) / 180);
      ctx!.fillStyle = p.color; ctx!.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx!.restore();
      if (p.y < height + 50 && p.x > -50 && p.x < width + 50) alive = true;
    });
    if (alive) requestAnimationFrame(update); else canvas.remove();
  }
  requestAnimationFrame(update);
}

// Cartão de crédito Efí: BLOQUEADO por padrão. Só aparece com
// VITE_EFI_CARD_ENABLED=true E VITE_EFI_PAYEE_CODE preenchido (e
// EFI_CARD_ENABLED=true + EFI_PAYEE_CODE no servidor), quando a
// conta Efí liberar ramo de atividade + limite. Flag sem payee NÃO
// mostra aba quebrada (era a causa de botão que não fazia nada).
const EFI_PAYEE_CODE = (import.meta.env.VITE_EFI_PAYEE_CODE as string | undefined)?.trim() || undefined;
const CARD_ENABLED = import.meta.env.VITE_EFI_CARD_ENABLED === "true" && !!EFI_PAYEE_CODE;

const fmtBRL = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

// Pedido que a pessoa escolheu (oferta ou venda simples). É ELE que
// o cartão cobra — não um "plano selecionado" que no fluxo da oferta
// nunca era marcado (causa da venda perdida: handlePayCard retornava
// em silêncio). totalExibido é só p/ a tela; o servidor recalcula o
// total por calcularPedido e ignora valor vindo do navegador.
type PedidoCartao = {
  itens?: ItemOferta[]; cupom?: string;
  planType?: "1_month" | "3_months" | "6_months";
  totalExibido: number; nome: string;
};

function cpfValido(cpfBruto: string): boolean {
  const cpf = cpfBruto.replace(/\D/g, "");
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  for (const tamanho of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) soma += Number(cpf[i]) * (tamanho + 1 - i);
    const digito = (soma * 10) % 11 % 10;
    if (digito !== Number(cpf[tamanho])) return false;
  }
  return true;
}

function numeroCartaoValido(numeroBruto: string): boolean {
  const numero = numeroBruto.replace(/\D/g, "");
  if (numero.length < 13 || numero.length > 19) return false;
  let soma = 0;
  for (let i = 0; i < numero.length; i++) {
    let d = Number(numero[numero.length - 1 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    soma += d;
  }
  return soma % 10 === 0;
}

function CheckoutPage() {
  const navigate = useNavigate();
  const { retornoPreTeste } = Route.useSearch();
  const { user, profile, loading: authLoading, refreshProfile } = useAuth();
  // Veio pelo link do pré-teste sem pagar: pagou, cai no pré-teste
  // dentro da plataforma completa (acesso conforme o kit comprado).
  const codigoRetorno = retornoPreTeste
    || (typeof window !== "undefined" ? sessionStorage.getItem("nexia:retorno_pre_teste") || undefined : undefined);
  const irParaDestino = () => {
    if (codigoRetorno) {
      try { sessionStorage.removeItem("nexia:retorno_pre_teste"); } catch { /* segue */ }
      navigate({ to: "/pre-teste/$codigo", params: { codigo: codigoRetorno }, replace: true });
    } else {
      irParaDestino();
    }
  };

  useEffect(() => { trackSite("oferta_view"); }, []);
  const [pedidoCartao, setPedidoCartao] = useState<PedidoCartao | null>(null);
  const [pixLoading, setPixLoading] = useState(false);
  const [pixData, setPixData] = useState<{
    txid: string; pixCopiaECola: string; qrcodeBase64: string | null;
  } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [timeLeft, setTimeLeft] = useState(3600);
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  // Pós-pagamento, nesta ordem: baixar app (1º acesso) -> grupo -> dados.
  const [appDecidido, setAppDecidido] = useState(false);
  const [grupoDecidido, setGrupoDecidido] = useState(false);
  const [isGiftOpened, setIsGiftOpened] = useState(false);
  const [isOpening, setIsOpening] = useState(false);
  const [flashCards, setFlashCards] = useState(false);
  const [showGiftDialog, setShowGiftDialog] = useState(false);
  const [discountTimeLeft, setDiscountTimeLeft] = useState(120 * 60);
  const [payMethod, setPayMethod] = useState<"pix" | "cartao">("pix");
  const [ofertaCfg, setOfertaCfg] = useState<ConfigOferta>(CONFIG_PADRAO);
  // Valor temporário R$ 29,90: relógio de 3h que, depois de zerar,
  // conta de novo na próxima entrada (carrinho desligado).
  const [ofertaAceitaEm, setOfertaAceitaEm] = useState<string | null>(null);
  const [ofertaCfgCarregada, setOfertaCfgCarregada] = useState(false);
  // Zerou com a página aberta: só volta a contar na próxima entrada.
  const relogioZerouNestaEntradaRef = useRef(false);
  const [relogioZerouNestaEntrada, setRelogioZerouNestaEntrada] = useState(false);
  useEffect(() => {
    if (!user) return;
    try { setOfertaAceitaEm(localStorage.getItem(`nexia:oferta_aceita_em:${user.id}`)); } catch { /* sem storage */ }
  }, [user]);
  const aceitarOferta = () => {
    const agora = new Date().toISOString();
    setOfertaAceitaEm(agora);
    if (user) { try { localStorage.setItem(`nexia:oferta_aceita_em:${user.id}`, agora); } catch { /* segue na tela */ } }
  };
  const [itensComprados, setItensComprados] = useState<ItemOferta[]>(["kit"]);
  const [cardLoading, setCardLoading] = useState(false);
  const [card, setCard] = useState({ holder: "", number: "", expiry: "", cvv: "", cpf: "", phone: "", street: "", numberAddr: "", neighborhood: "", zipcode: "", city: "", state: "" });

  // Cada vez que o usuário sem plano ativo entrar, reinicia o presente e o cronômetro
  useEffect(() => {
    if (!user || !profile) return;
    
    if (isProfileExpired(profile)) {
      setIsGiftOpened(false);
      setDiscountTimeLeft(120 * 60);
      if (typeof window !== "undefined") {
        sessionStorage.setItem(`nexia:discount_timer:${user.id}`, String(Date.now() + 120 * 60 * 1000));
        localStorage.removeItem(`nexia:gift_opened:${user.id}`);
      }
    } else {
      setIsGiftOpened(true);
    }
  }, [user, profile]);

  useEffect(() => {
    if (!isGiftOpened || !user) return;
    const interval = setInterval(() => {
      setDiscountTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isGiftOpened, user]);
  
  const [showTrialDialog, setShowTrialDialog] = useState(false);
  const [freeTrialGlobalEnabled, setFreeTrialGlobalEnabled] = useState<boolean | null>(null);
  const [freeTrialQuestions, setFreeTrialQuestions] = useState(7);

  useEffect(() => {
    supabase.from("app_settings").select("key, value").then(({ data }) => {
      if (data) {
        const map = Object.fromEntries(data.map((r) => [r.key, r.value]));
        setFreeTrialGlobalEnabled(map.free_trial_enabled !== "false");
        try { if (map.oferta_24h) setOfertaCfg(parseConfig(JSON.parse(map.oferta_24h))); } catch { /* padrão */ }
        setOfertaCfgCarregada(true);
        const n = parseInt(map.free_trial_questions ?? "", 10);
        if (n === 3 || n === 5 || n === 7) setFreeTrialQuestions(n);
      }
    });
  }, []);

  const freeTrialEnabled = profile?.free_trial_enabled != null
    ? profile.free_trial_enabled
    : freeTrialGlobalEnabled === true;

  useEffect(() => {
    if (!authLoading && user && profile && isProfileExpired(profile)) {
      const trialCompleted = localStorage.getItem(`nexia:trial_completed:${user.id}`) === "true";
      if (!trialCompleted && freeTrialEnabled) {
        setShowTrialDialog(true);
      }
    }
  }, [user, profile, authLoading, freeTrialEnabled]);

  const pollingRef = useRef<NodeJS.Timeout | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const groupVisibleRef = useRef(false);
  const ofertaAtivaRef = useRef(false);
  // Trava anti-duplo-clique: cada seleção gera uma cobrança Pix
  const selectingRef = useRef(false);
  const payMethodRef = useRef<"pix" | "cartao">("pix");
  const cardPollRef = useRef<NodeJS.Timeout | null>(null);
  const stopCardPoll = () => { if (cardPollRef.current) { clearInterval(cardPollRef.current); cardPollRef.current = null; } };

  useEffect(() => {
    if (!isGiftOpened && user) {
      const timer = setTimeout(() => setShowGiftDialog(true), 2500);
      return () => clearTimeout(timer);
    }
  }, [isGiftOpened, user]);

  const handleOpenGift = () => {
    if (isGiftOpened || isOpening || !user) return;
    setIsOpening(true);
    playWinChime();
    startConfetti();
    setTimeout(() => {
      setIsGiftOpened(true);
      setFlashCards(true);
      if (typeof window !== "undefined") {
        localStorage.setItem(`nexia:gift_opened:${user.id}`, "true");
      }
      setTimeout(() => setFlashCards(false), 800);
    }, 600);
  };

  // Quem já pagou nunca vê o painel da oferta: entra direto na plataforma,
  // mesmo se o status ficou pendente ou a validade venceu no banco
  // (restaurado da main 17cce0a/PR #63 — a base do pacote único era anterior).
  const jaPagou = Boolean(profile && (
    profile.access_reason === "pago" ||
    (profile.status === "ativo" && !isProfileExpired(profile))));

  useEffect(() => {
    if (!authLoading && user && profile && !paymentConfirmed && jaPagou) {
      irParaDestino();
    }
  }, [user, profile, authLoading, navigate, paymentConfirmed, jaPagou]);

  // Próxima entrada depois que o relógio zerou: conta de novo
  // sozinho, sem tela de aceitar (valor temporário ligado e
  // carrinho desligado). Quem já pagou nunca entra nisto.
  useEffect(() => {
    if (!ofertaCfgCarregada || !user || !profile || jaPagou) return;
    if (relogioZerouNestaEntradaRef.current) return;
    if (!relogioReiniciaAoAceitar(ofertaCfg)) return;
    if (inicioJanelaOferta(profile.created_at, ofertaAceitaEm, ofertaCfg)) return;
    aceitarOferta();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ofertaCfgCarregada, user, profile, jaPagou, ofertaCfg, ofertaAceitaEm]);

  // Reconciliação automática: se o perfil ainda está pendente/expirado mas a
  // pessoa já pagou (webhook pode não ter chegado), confirmamos de novo e
  // ativamos o acesso na hora — inclusive consultando a EFI se preciso.
  useEffect(() => {
    if (authLoading || !user || !profile) return;
    if (profile.status === "ativo" && !isProfileExpired(profile)) return;
    let cancelled = false;
    let tentativas = 0;
    // Tenta de novo a cada 15s (até ~3 min): se a Efí ainda não tinha
    // confirmado na primeira consulta, ou a consulta falhou/travou, quem
    // já pagou não fica preso na tela da oferta esperando F5.
    const tentar = async () => {
      try {
        const { receivePixConfirmation } = await import("@/lib/admin-operations.server");
        const res = await receivePixConfirmation({ data: { userId: user.id } });
        if (!cancelled && res.activated) {
          await refreshProfile();
          trackSite("pagamento_confirmado"); toast.success("Pagamento confirmado com sucesso!");
          setTimeout(irParaDestino, 1200);
          return true;
        }
      } catch (err) {
        console.warn("Reconciliação de pagamento falhou:", err);
      }
      return false;
    };
    void tentar();
    const interval = setInterval(() => {
      tentativas += 1;
      if (tentativas >= 12) { clearInterval(interval); return; }
      void tentar().then((ok) => { if (ok) clearInterval(interval); });
    }, 15000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [user, profile, authLoading, navigate, refreshProfile]);

  useEffect(() => {
    return () => { stopTimer(); stopPolling(); stopCardPoll(); };
  }, []);

  const startTimer = () => {
    stopTimer(); setTimeLeft(3600);
    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          stopTimer(); stopPolling(); setPixData(null);
          if (payMethodRef.current === "cartao") {
            toast.info("O código Pix expirou, mas você pode pagar no cartão aqui mesmo.");
          } else {
            setModalOpen(false); toast.error("O código Pix expirou. Gere uma nova cobrança.");
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };
  const stopTimer = () => { if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; } };

  const startPolling = (txid: string) => {
    stopPolling();
    if (typeof window !== "undefined" && localStorage.getItem("nexia:use_mock_mode") === "true") return;
    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        const response = await fetch(`/api/pix/status?txid=${txid}`, { cache: "no-store" });
        if (!response.ok) throw new Error("Erro ao consultar status");
        const data = await response.json();
        if (data.status === "CONCLUIDA" || data.status === "paid") {
          // Confirma a tela ANTES de atualizar o perfil: se o refresh
          // travar, a pessoa não fica presa no QR já tendo pago.
          stopPolling(); stopTimer(); setPaymentConfirmed(true); setModalOpen(false);
          trackSite("pagamento_confirmado"); toast.success("Pagamento confirmado com sucesso!");
          void refreshProfile().catch(() => {});
          // Sem navegar sozinho: primeiro baixar app, depois grupo.
        }
      } catch (err) { console.error("Erro no polling:", err); }
      finally { checking = false; }
    };
    void check();
    pollingRef.current = setInterval(check, 3000);
  };
  const stopPolling = () => { if (pollingRef.current) { clearInterval(pollingRef.current); pollingRef.current = null; } };

  // Gera o Pix do pedido marcado (oferta ou venda simples). Usado na
  // abertura pelo Pix e ao trocar da aba cartão p/ Pix no modal —
  // o pedido é o mesmo, nada se perde na troca.
  const gerarPixDoPedido = async (pedido: PedidoCartao, manterModal = false) => {
    if (!user) { toast.error("Entre na sua conta para pagar."); return; }
    setPixLoading(true); setPixData(null); setModalOpen(true);
    try {
      const response = await fetch("/api/pix/create", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pedido.itens?.length
          ? { userId: user.id, itens: pedido.itens, cupom: pedido.cupom || undefined, ref: refAfiliadaAtual() || undefined }
          : { userId: user.id, planType: pedido.planType, amount: pedido.totalExibido, ref: refAfiliadaAtual() || undefined }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Não foi possível gerar a cobrança Pix.");
      trackSite("pix_gerado", false);
      setPixData({ txid: data.txid, pixCopiaECola: data.pixCopiaECola, qrcodeBase64: data.qrcodeBase64 || null });
      startTimer(); startPolling(data.txid);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar o Pix.");
      if (!manterModal) setModalOpen(false);
    } finally { setPixLoading(false); }
  };

  const handleSelectPlan = async (planId: "1_month" | "3_months" | "6_months", price: number, planName: string, metodo: "pix" | "cartao" = "pix") => {
    if (!user) { toast.error("Entre na sua conta para pagar."); return; }
    const pedido: PedidoCartao = { planType: planId, totalExibido: price, nome: planName };
    setPedidoCartao(pedido);
    setItensComprados(["kit"]);
    setPayMethod(metodo); payMethodRef.current = metodo;
    if (metodo === "cartao") { setPixData(null); setModalOpen(true); return; }
    await gerarPixDoPedido(pedido);
  };

  // Cartão inteiro clicável usa este wrapper (trava cobrança duplicada)
  const selectPlanSafe = (planId: "1_month" | "3_months" | "6_months", price: number, planName: string, metodo: "pix" | "cartao" = "pix") => {
    if (selectingRef.current) return;
    selectingRef.current = true;
    void handleSelectPlan(planId, price, planName, metodo).finally(() => { selectingRef.current = false; });
  };

  // Confirma na tela igual ao Pix: primeiro a tela de confirmado,
  // depois o perfil (refresh travado não prende quem já pagou).
  // Ordem pós-pago preservada: baixar app -> grupo -> completar.
  const confirmarPagamentoNaTela = () => {
    stopPolling(); stopTimer(); stopCardPoll();
    setPaymentConfirmed(true); setModalOpen(false);
    trackSite("pagamento_confirmado"); trackSite("acesso_liberado"); toast.success("Pagamento confirmado com sucesso!");
    void refreshProfile().catch(() => {});
  };

  const pollCartao = (txid: string) => {
    stopCardPoll();
    let tentativas = 0; let falhas = 0;
    cardPollRef.current = setInterval(async () => {
      tentativas += 1;
      if (tentativas > 75) { // ~5 min
        stopCardPoll();
        toast.info("Pagamento ainda em análise na Efí. Não pague de novo: o acesso libera sozinho quando confirmar.");
        return;
      }
      try {
        const r = await fetch(`/api/cartao/status?txid=${txid}`, { cache: "no-store" });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "status");
        falhas = 0;
        if (d.status === "CONCLUIDA") confirmarPagamentoNaTela();
        else if (d.status === "CANCELADA") {
          stopCardPoll();
          toast.error("Pagamento não aprovado. Tente outro cartão ou pague no Pix.");
        }
      } catch {
        falhas += 1;
        if (falhas === 3) toast.info("Não consegui confirmar ainda. Aguarde e não pague de novo.");
      }
    }, 4000);
  };

  const handlePayCard = async () => {
    // NENHUM retorno silencioso: cada falta vira aviso na tela.
    if (cardLoading) return;
    if (!user) { toast.error("Entre na sua conta para pagar."); return; }
    if (!pedidoCartao) {
      toast.error("Pedido não identificado. Feche esta janela, escolha a oferta de novo e tente outra vez.");
      return;
    }
    if (!CARD_ENABLED || !EFI_PAYEE_CODE) {
      toast.error("Cartão indisponível no momento. Pague no Pix, por favor.");
      return;
    }
    // Validação de todos os campos ANTES de tokenizar.
    const [mm, yy] = card.expiry.split("/").map((v) => v.trim());
    const mes = Number(mm); const ano = yy?.length === 2 ? 2000 + Number(yy) : Number(yy);
    const validadeOk = /^\d{2}\/\d{2}$/.test(card.expiry.trim()) && mes >= 1 && mes <= 12
      && new Date(ano, mes, 0, 23, 59, 59) >= new Date();
    const problema =
      card.holder.trim().length < 3 ? "Confira o nome impresso no cartão."
      : !numeroCartaoValido(card.number) ? "Confira o número do cartão."
      : !validadeOk ? "Confira a validade do cartão (MM/AA)."
      : !/^\d{3,4}$/.test(card.cvv.trim()) ? "Confira o CVV (código de segurança)."
      : !cpfValido(card.cpf) ? "Confira o CPF do titular do cartão."
      : ![10, 11].includes(card.phone.replace(/\D/g, "").length) ? "Confira o telefone com DDD."
      : !card.street.trim() || !card.numberAddr.trim() || !card.neighborhood.trim()
        ? "Confira o endereço de cobrança (rua, número e bairro)."
      : card.zipcode.replace(/\D/g, "").length !== 8 ? "Confira o CEP do endereço de cobrança."
      : !card.city.trim() || !/^[A-Za-z]{2}$/.test(card.state.trim()) ? "Confira cidade e UF do endereço de cobrança."
      : !user.email ? "Sua conta está sem e-mail. Fale com o suporte antes de pagar no cartão."
      : null;
    if (problema) { toast.error(problema); return; }

    setCardLoading(true);
    let tentouPagar = false;
    try {
      tentouPagar = true;
      // @ts-ignore - biblioteca oficial Efí, sem tipos
      const EfiPay = (await import("payment-token-efi")).default;
      const brand = await EfiPay.CreditCard
        .setCardNumber(card.number.replace(/\D/g, "")).verifyCardBrand();
      if (!brand) throw new Error("Bandeira do cartão não reconhecida. Confira o número ou tente outro cartão.");
      const { payment_token } = await EfiPay.CreditCard.setAccount(EFI_PAYEE_CODE)
        .setCreditCardData({
          brand,
          number: card.number.replace(/\D/g, ""),
          cvv: card.cvv.trim(),
          expirationMonth: mm,
          expirationYear: String(ano),
          holderName: card.holder.trim(),
          holderDocument: card.cpf.replace(/\D/g, ""),
          reuse: false,
        })
        .getPaymentToken();
      if (!payment_token) throw new Error("Não foi possível validar o cartão. Confira os dados e tente de novo.");
      // Sem "amount": o total é calculado no servidor (calcularPedido).
      trackSite("cartao_tentativa", false);
      const response = await fetch("/api/cartao/create", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          ref: refAfiliadaAtual() || undefined,
          ...(pedidoCartao.itens?.length
            ? { itens: pedidoCartao.itens, cupom: pedidoCartao.cupom || undefined }
            : { planType: pedidoCartao.planType }),
          paymentToken: payment_token,
          customer: {
            name: card.holder.trim(), cpf: card.cpf, email: user.email ?? "", phone: card.phone,
            billingAddress: { street: card.street, number: card.numberAddr, neighborhood: card.neighborhood, zipcode: card.zipcode.replace(/\D/g, ""), city: card.city, state: card.state.trim().toUpperCase() },
          },
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Cartão recusado. Confira os dados.");
      setItensComprados(pedidoCartao.itens?.length ? pedidoCartao.itens : ["kit"]);
      if (data.status === "CONCLUIDA") {
        confirmarPagamentoNaTela();
      } else if (data.status === "CANCELADA") {
        toast.error("Pagamento não aprovado. Tente outro cartão ou pague no Pix.");
      } else if (data.txid) {
        toast.info(data.error
          || (data.liberacaoPendente
            ? "Pagamento recebido, liberação em conferência. Não pague de novo."
            : "Pagamento em análise na Efí. Aguardando confirmação, não pague de novo."));
        pollCartao(data.txid);
      } else {
        toast.error("Não foi possível confirmar o pagamento. Não pague de novo; aguarde alguns minutos e recarregue a página.");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message
        : (err as any)?.message || (err as any)?.error_description || "";
      toast.error(msg || "Não foi possível processar o cartão. Confira os dados e tente de novo.");
    } finally {
      setCardLoading(false);
      // Número/CVV somem da tela depois de qualquer tentativa.
      if (tentouPagar) setCard((c) => ({ ...c, number: "", cvv: "" }));
    }
  };

  const handlePagarOferta = async (itens: ItemOferta[], cupom: string, totalExibido: number, metodo: "pix" | "cartao") => {
    if (!user) { toast.error("Entre na sua conta para pagar."); return; }
    if (selectingRef.current) return;
    selectingRef.current = true;
    try {
      const pedido: PedidoCartao = {
        itens, cupom: cupom || undefined, totalExibido,
        nome: itens.includes("kit") ? "Kit CNH Fora da Caixinha" : "Pedido CNH Fora da Caixinha",
      };
      setItensComprados(itens);
      setPedidoCartao(pedido);
      setPayMethod(metodo); payMethodRef.current = metodo;
      if (metodo === "cartao") { setPixData(null); setModalOpen(true); return; }
      await gerarPixDoPedido(pedido);
    } finally { selectingRef.current = false; }
  };

  const copyToClipboard = () => {
    if (!pixData) return;
    navigator.clipboard.writeText(pixData.pixCopiaECola);
    setCopied(true); toast.success("Código Pix copiado!");
    setTimeout(() => setCopied(false), 2000);
  };

  const formatTime = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    if (hrs > 0) {
      return `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    }
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  // Ordem pós-pago: baixar app -> grupo -> completar cadastro.
  // Sem grupo para mostrar, libera o completar (oferta) ou entra no
  // /app (venda simples) após uma espera curta p/ o pop-up montar.
  // (Hook ANTES de qualquer return condicional.)
  useEffect(() => {
    if (!paymentConfirmed || !appDecidido || grupoDecidido) return;
    const t = setTimeout(() => {
      if (!groupVisibleRef.current) {
        setGrupoDecidido(true);
        if (!ofertaAtivaRef.current) irParaDestino();
      }
    }, 2500);
    return () => clearTimeout(t);
  }, [paymentConfirmed, appDecidido, grupoDecidido, navigate]);

  if (authLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="h-6 w-6 animate-spin text-pink-500" />
      </div>
    );
  }

  const giftOfferActive = isGiftOpened && discountTimeLeft > 0;
  const inicioJanela = profile ? inicioJanelaOferta(profile.created_at, ofertaAceitaEm, ofertaCfg) : null;
  const dentroJanela = inicioJanela ? dentroDaJanela(inicioJanela, ofertaCfg) : false;
  // Carrinho desligado + relógio zerado nesta entrada = tela de
  // zerou; na próxima entrada o relógio conta de novo sozinho.
  const aguardandoAceite = Boolean(profile) && relogioReiniciaAoAceitar(ofertaCfg) && !inicioJanela;
  const ofertaAtiva = ofertaCfg.ativa && !aguardandoAceite && (
    (dentroJanela && ofertaCfg.ofertas.oferta2) ||
    (!dentroJanela && ofertaCfg.ofertas.oferta3) ||
    (!ofertaCfg.ofertas.oferta2 && ofertaCfg.ofertas.oferta3));
  ofertaAtivaRef.current = ofertaAtiva;

  const plans = [
    {
      id: "6_months" as const,
      name: "Acesso Completo (1 ano)",
      description: "Tudo que você precisa para passar no teórico, psicotécnico e prática.",
      price: 29.90,
      oldPrice: 59.90,
      discount: "50% OFF",
      badge: giftOfferActive ? "50% OFF — 1 ANO" : "PLANO ANUAL",
      bulletPoints: [
        "Acesso total vitalício",
        "Simulados inteligentes ilimitados",
        "Banco de questões atualizado do DETRAN",
        "Módulo Psicotécnico Completo (atenção, memória e palitinhos)",
        "Guia da Prova Prática (baliza e erros que reprovam)",
        "Suporte via WhatsApp",
        "Atualizações de legislação inclusas",
      ],
      buttonText: giftOfferActive
        ? "Liberar com 50% OFF — R$ 29,90"
        : "Liberar 1 ano por R$ 59,90",
      priceLegend: giftOfferActive
        ? "De R$ 59,90 por R$ 29,90 — pagamento único no Pix, acesso vitalício"
        : "Pagamento único no Pix, acesso vitalício",
    },
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 md:py-16 space-y-8">
      <style>{`
        @keyframes flash-reveal {
          0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(236,72,153,0); }
          30% { transform: scale(1.03); box-shadow: 0 0 20px 4px rgba(236,72,153,0.3); }
          60% { transform: scale(0.99); box-shadow: 0 0 10px 2px rgba(236,72,153,0.15); }
          100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(236,72,153,0); }
        }
        .flash-card { animation: flash-reveal 0.7s ease-out; }
        @keyframes slide-down-fade {
          from { opacity: 0; transform: translateY(-12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-slide-down { animation: slide-down-fade 0.5s ease-out; }
        @keyframes float-gentle {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-10px); }
        }
        .animate-float { animation: float-gentle 3s ease-in-out infinite; }
        @keyframes gift-open {
          0% { transform: scale(1) rotate(0deg); }
          20% { transform: scale(1.12) rotate(-6deg); }
          40% { transform: scale(0.92) rotate(4deg); }
          60% { transform: scale(1.06) rotate(-2deg); }
          100% { transform: scale(0) rotate(10deg); opacity: 0; }
        }
        .animate-gift-open { animation: gift-open 0.6s ease-in forwards; }
        @keyframes gift-entrance {
          from { opacity: 0; transform: scale(0.6) translateY(20px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
        .animate-gift-entrance { animation: gift-entrance 0.6s cubic-bezier(0.34, 1.56, 0.64, 1); }
        @keyframes check-entrance {
          from { opacity: 0; transform: scale(0); }
          to { opacity: 1; transform: scale(1); }
        }
        .animate-check-entrance { animation: check-entrance 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) 0.3s both; }
      `}</style>

      {/* Top banner — ONLY after gift reveal */}
      {isGiftOpened && (
        <div className="animate-slide-down rounded-2xl p-5 border border-pink-500/40 bg-gradient-to-b from-[#17102e] to-[#0d0a1f] text-white shadow-[0_0_40px_rgba(236,72,153,0.25)] flex flex-col md:flex-row items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-pink-400">Cadastro Realizado com Sucesso!</h2>
            <p className="text-sm text-white/70 mt-1">
              Conta criada para <strong className="text-white">{user?.email}</strong>. Falta apenas liberar seu acesso para usar o simulador.
            </p>
          </div>
          <div className="px-3 py-1.5 rounded-full bg-pink-600 text-white text-xs font-semibold">
            Aguardando Pagamento
          </div>
        </div>
      )}

      <div className="text-center space-y-3 max-w-lg mx-auto">
        <h1 className="text-3xl font-display font-bold">Escolha seu plano de estudos</h1>
        <p className="text-sm text-muted-foreground">
          Acesso imediato com simulados inteligentes, vídeos explicativos de dicas do psicotécnico e jogos interativos.
        </p>
      </div>

      {/* Gift activation banner — ONLY after reveal and while timer is active */}
      {isGiftOpened && discountTimeLeft > 0 && (
        <div className="animate-slide-down max-w-2xl mx-auto p-4 rounded-2xl border border-amber-500/50 bg-[#3a2410] text-white text-center space-y-2">
          <p className="text-sm font-semibold text-amber-400 flex items-center justify-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400 fill-amber-400" />
            ⚡ Oferta Relâmpago: Super Desconto Ativado! ⚡
            <Sparkles className="h-4 w-4 text-amber-400 fill-amber-400" />
          </p>
          <p className="text-xs text-white/85 leading-relaxed">
            O plano anual saiu de <strong className="text-pink-400">R$ 59,90 por R$ 29,90</strong> (50% OFF). Aproveite!
          </p>
          <p className="text-[10px] text-amber-400 font-semibold flex items-center justify-center gap-1.5 animate-pulse">
            <Clock className="h-3.5 w-3.5" />
            Esta oferta especial expira em: <span className="font-mono text-xs bg-black/60 border border-white/15 text-white px-2 py-0.5 rounded font-bold">{formatTime(discountTimeLeft)}</span>
          </p>
        </div>
      )}
 
      

      {/* Plans grid with gift box dialog on top */}
      <div className="max-w-4xl mx-auto">

      {/* GIFT BOX DIALOG — centered modal with glassmorphism */}
      <Dialog open={showGiftDialog && !isGiftOpened && !ofertaAtiva && !aguardandoAceite && !jaPagou} onOpenChange={(open) => {
        if (!open && !isGiftOpened) {
          return;
        }
        setShowGiftDialog(open);
      }}>
        <DialogContent
          hideClose
          className="sm:max-w-sm p-0 border-0 bg-transparent shadow-none"
        >
          <div className={`p-8 md:p-10 rounded-3xl border border-pink-500/40 max-w-sm w-full mx-auto space-y-5 text-center text-white bg-gradient-to-b from-[#17102e] to-[#0d0a1f] shadow-[0_0_40px_rgba(236,72,153,0.25)] ${isOpening ? "" : "animate-gift-entrance"}`}>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-pink-600 via-rose-500 to-amber-500 text-[10px] font-bold text-white animate-pulse">
              <Sparkles className="h-3 w-3" /> Presente de Boas-Vindas!
            </span>

            {/* Animated SVG Gift Box */}
            <div className="py-2">
              <div className="relative mx-auto w-28 h-28 flex items-center justify-center">
                <div className={`relative w-24 h-24 animate-float ${isOpening ? "animate-gift-open" : ""}`}>
                  <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-[0_10px_20px_rgba(236,72,153,0.35)]">
                    <g>
                      <rect x="22" y="32" width="56" height="12" rx="3" fill="url(#gLid)" stroke="#ec4899" strokeWidth="1.5" />
                      <rect x="45" y="32" width="10" height="12" fill="#f59e0b" />
                      <path d="M50 32 C38 20, 36 28, 48 32 Z" fill="#f59e0b" stroke="#b45309" strokeWidth="1" />
                      <path d="M50 32 C62 20, 64 28, 52 32 Z" fill="#f59e0b" stroke="#b45309" strokeWidth="1" />
                    </g>
                    <g>
                      <rect x="25" y="44" width="50" height="42" rx="5" fill="url(#gBody)" stroke="#ec4899" strokeWidth="1.5" />
                      <rect x="45" y="44" width="10" height="42" fill="#f59e0b" />
                      <rect x="25" y="60" width="50" height="6" fill="#f59e0b" />
                      <circle cx="50" cy="63" r="7" fill="#f59e0b" stroke="#b45309" strokeWidth="1" />
                      <path d="M50 59 L52 62 L55 63 L53 65 L54 68 L50 66 L46 68 L47 65 L45 63 L48 62 Z" fill="#ffffff" />
                    </g>
                    <defs>
                      <linearGradient id="gLid" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#ec4899" />
                        <stop offset="100%" stopColor="#be185d" />
                      </linearGradient>
                      <linearGradient id="gBody" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#f472b6" />
                        <stop offset="100%" stopColor="#db2777" />
                      </linearGradient>
                    </defs>
                  </svg>
                  <div className="absolute inset-0 pointer-events-none">
                    <Sparkles className="absolute -top-2 left-0 h-4 w-4 text-amber-400 animate-bounce" />
                    <Sparkles className="absolute -bottom-1 right-0 h-3.5 w-3.5 text-amber-400 animate-ping" />
                    <Sparkles className="absolute top-5 -right-3 h-4 w-4 text-amber-400 animate-pulse" />
                  </div>
                </div>
              </div>
            </div>

            <p className="text-xs text-white/70 leading-relaxed">
              Clique no presente para destravar seu <strong className="text-pink-400">Super Desconto</strong> nos planos!
            </p>
            <p className="text-[10px] text-amber-400 font-semibold">⚠️ Oferta especial expira em 3 horas.</p>
 
            <Button
              onClick={handleOpenGift}
              disabled={isOpening}
              className="w-full h-11 rounded-xl font-bold bg-pink-600 hover:bg-pink-500 text-white shadow-[0_0_24px_rgba(236,72,153,0.55)] cursor-pointer"
            >
              {isOpening ? "Abrindo..." : "Abrir"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
 

 
      {/* TRIAL ONBOARDING DIALOG */}
      <Dialog open={showTrialDialog && !ofertaAtiva && !jaPagou} onOpenChange={(open) => {
        setShowTrialDialog(open);
      }}>
        <DialogContent className="sm:max-w-md border-pink-500/40 bg-gradient-to-b from-[#17102e] to-[#0d0a1f] text-white">
          <DialogHeader className="space-y-3 text-center">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-pink-600/20 border border-pink-500/40 flex items-center justify-center text-pink-400 animate-bounce mt-2">
              <BookOpen className="h-6 w-6" />
            </div>
            <DialogTitle className="font-display text-xl text-white font-bold text-center">
              Teste Grátis Liberado! 🚦
            </DialogTitle>
            <DialogDescription className="text-sm text-white/70 leading-relaxed text-center">
              Adoramos ter você aqui! Liberamos um **mini-simulado gratuito com {freeTrialQuestions} questões** para você testar seus conhecimentos e experimentar a nossa plataforma agora mesmo.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 pt-4">
            <Button
              onClick={() => {
                setShowTrialDialog(false);
                navigate({ to: "/simulado-demo" });
              }}
              className="w-full h-11 rounded-xl font-bold bg-pink-600 hover:bg-pink-500 text-white shadow-[0_0_24px_rgba(236,72,153,0.55)] cursor-pointer flex items-center justify-center gap-2"
            >
              <Sparkles className="h-4 w-4" />
              Fazer Teste Grátis
            </Button>
            
            <Button
              variant="ghost"
              onClick={() => {
                if (user) {
                  localStorage.setItem(`nexia:trial_completed:${user.id}`, "true");
                }
                setShowTrialDialog(false);
                setIsGiftOpened(false);
                setTimeout(() => setShowGiftDialog(true), 2000);
              }}
              className="w-full h-11 rounded-xl font-medium text-xs text-white/70 hover:text-white cursor-pointer hover:bg-white/10"
            >
              Pular e Ver Planos
            </Button>
          </div>
        </DialogContent>
      </Dialog>
 
        {jaPagou && !paymentConfirmed && (
          <div className="max-w-md mx-auto rounded-xl border border-success/40 bg-success/10 px-4 py-6 text-center font-bold">
            ✅ Pagamento confirmado! Entrando na plataforma…
          </div>
        )}
        {aguardandoAceite && !paymentConfirmed && !jaPagou && (
          <div className="max-w-md mx-auto rounded-3xl border border-pink-500/40 bg-gradient-to-b from-[#17102e] to-[#0d0a1f] text-white shadow-[0_0_40px_rgba(236,72,153,0.25)] p-6 space-y-4 text-center">
            <p className="text-4xl" aria-hidden="true">⏰</p>
            <h2 className="text-2xl font-display font-black">{relogioZerouNestaEntrada ? "O relógio zerou ⏰" : "Começando seu relógio de novo…"}</h2>
            <p className="text-sm text-white/80 leading-relaxed">
              {relogioZerouNestaEntrada ? (<>Seu tempo de <b className="text-pink-400">3 horas</b> do valor temporário de
              <b className="text-pink-400"> R$ 29,90</b> acabou. Na sua próxima entrada o relógio
              começa a contar de novo — mas <b>o desconto pode acabar a qualquer momento</b>.</>)
              : (<>Valor temporário de <b className="text-pink-400">R$ 29,90</b> com relógio de
              <b className="text-pink-400"> 3 horas</b> na tela. O desconto pode acabar a qualquer momento.</>)}
            </p>
            <Button onClick={aceitarOferta}
              className="w-full h-14 rounded-2xl font-extrabold text-base bg-pink-600 hover:bg-pink-500 text-white cursor-pointer shadow-[0_0_24px_rgba(236,72,153,0.55)]">
              Começar as 3 horas de novo — R$ 29,90
            </Button>
          </div>
        )}
        {ofertaAtiva && profile && !paymentConfirmed && !jaPagou && (
          <OfertaCheckout cfg={ofertaCfg} cadastroEm={(inicioJanela ?? new Date(profile.created_at)).toISOString()}
            relogioReinicia={relogioReiniciaAoAceitar(ofertaCfg)}
            onJanelaExpirar={() => { relogioZerouNestaEntradaRef.current = true; setRelogioZerouNestaEntrada(true); setOfertaAceitaEm(null); }}
            loading={pixLoading} cardEnabled={CARD_ENABLED} onPagar={handlePagarOferta} />
        )}
        {/* Plans grid (venda simples, oferta desligada) */}
        {!ofertaAtiva && !aguardandoAceite && !jaPagou && (
        <div className="grid grid-cols-1 gap-6 max-w-md mx-auto">
          {plans.map((plan) => (
            <Card
              key={plan.id}
              role="button"
              tabIndex={0}
              title="Clique para gerar o Pix deste plano"
              onClick={() => selectPlanSafe(plan.id, 29.90, plan.name)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  selectPlanSafe(plan.id, 29.90, plan.name);
                }
              }}
              className={`relative overflow-hidden bg-gradient-to-b from-[#17102e] to-[#0d0a1f] text-white flex flex-col justify-between transition-all duration-300 cursor-pointer hover:-translate-y-1 hover:shadow-[0_0_40px_rgba(236,72,153,0.25)] ${
                flashCards ? "flash-card" : ""
              } ${
                plan.id === "6_months"
                  ? "border-pink-500/40 shadow-[0_0_40px_rgba(236,72,153,0.25)] scale-[1.01]"
                  : "border-pink-500/40"
              }`}
            >
              <CardHeader className="pb-4 pt-6">
                {plan.badge && (
                  <div className={`self-start inline-block mb-3 border text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider max-w-full truncate ${
                    giftOfferActive
                      ? "bg-pink-600 border-pink-500 text-white"
                      : "bg-pink-600 border-pink-500 text-white"
                  }`}>
                    {plan.badge}
                  </div>
                )}
                <CardTitle className="text-xl flex items-center gap-1.5">
                  {plan.name}
                  {giftOfferActive && (
                    <Sparkles className="h-4 w-4 text-amber-400 fill-amber-400" />
                  )}
                </CardTitle>
                <CardDescription className="text-white/70">{plan.description}</CardDescription>
              </CardHeader>
 
              <CardContent className="space-y-4">
                <div className="space-y-1">
                  {giftOfferActive ? (
                  <div className="flex flex-col">
                    <span className="text-[11px] text-white/50 line-through">
                      De R$ {plan.oldPrice.toFixed(2).replace(".", ",")}
                    </span>
                    <div className="flex items-baseline gap-2">
                      <span className="text-4xl font-bold font-display text-pink-500">
                        R$ {plan.price.toFixed(2).replace(".", ",")}
                      </span>
                      <span className="inline-block text-[10px] font-bold text-amber-400 bg-[#3a2410] border border-amber-500/50 px-1.5 py-0.5 rounded">
                        {plan.discount}
                      </span>
                    </div>
                    <div className="mt-1.5 mb-1">
                      <span className="inline-block bg-pink-600 text-white border border-pink-500 px-3 py-1 rounded-full font-bold text-sm">
                        🔥 Menos de R$ 2,50 por mês
                      </span>
                    </div>
                    <span className="text-xs text-white/70 block">
                      {plan.priceLegend}
                    </span>
                  </div>
                  ) : (
                    <div className="flex flex-col">
                      <span className="text-4xl font-bold font-display text-white">
                        R$ {plan.oldPrice.toFixed(2).replace(".", ",")}
                      </span>
                      <span className="text-xs text-white/70 block mt-1">
                        {plan.priceLegend}
                      </span>
                    </div>
                  )}
                </div>
                <ul className="text-sm text-white/85 space-y-2 pt-2 border-t border-white/10">
                  {plan.bulletPoints.map((bp, index) => (
                      <li key={index} className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-pink-400 shrink-0" />
                        {bp}
                      </li>
                  ))}
                </ul>
              </CardContent>
 
              <CardFooter className="pt-4 flex flex-col gap-2">
                <Button
                  onClick={(e) => { e.stopPropagation(); selectPlanSafe(plan.id, 29.90, plan.name); }}
                  className="w-full h-11 rounded-xl font-bold cursor-pointer bg-pink-600 hover:bg-pink-500 text-white shadow-[0_0_24px_rgba(236,72,153,0.55)]"
                >
                  {plan.buttonText}
                </Button>
                {CARD_ENABLED && (
                  <Button type="button"
                    onClick={(e) => { e.stopPropagation(); selectPlanSafe(plan.id, 29.90, plan.name, "cartao"); }}
                    className="w-full h-11 rounded-xl font-bold cursor-pointer bg-transparent border border-pink-500/60 text-pink-400 hover:bg-pink-500/10"
                  >
                    <CreditCard className="h-4 w-4 mr-2" /> Pagar R$ 29,90 em 1x no cartão de crédito
                  </Button>
                )}
              </CardFooter>
            </Card>
          ))}
        </div>
        )}
      </div>

      {/* Complete seu cadastro para continuar (pós-pagamento) */}
      {paymentConfirmed && appDecidido && grupoDecidido && ofertaAtiva && profile && (
        <div className="max-w-md mx-auto space-y-3">
          <div className="rounded-xl border border-pink-500/40 bg-gradient-to-b from-[#17102e] to-[#0d0a1f] text-white px-4 py-3 text-center font-bold">
            ✅ Pagamento confirmado! Acesso liberado.</div>
          <CompletarPerfil perfil={profile as any} email={user?.email ?? ""}
            onPronto={irParaDestino} />
        </div>
      )}

      {/* Payment Modal */}
      <Dialog open={modalOpen} onOpenChange={(open) => {
        setModalOpen(open);
        if (!open) {
          stopTimer(); stopPolling(); stopCardPoll();
          setCard((c) => ({ ...c, number: "", cvv: "" }));
          setPayMethod("pix"); payMethodRef.current = "pix";
        }
      }}>
        <DialogContent className="sm:max-w-md border-pink-500/40 bg-gradient-to-b from-[#17102e] to-[#0d0a1f] text-white">
          <DialogHeader>
            <DialogTitle className="text-center font-display text-xl">
              {CARD_ENABLED && payMethod === "cartao" ? "Pagamento com cartão" : "Pagamento via Pix"}
            </DialogTitle>
            <DialogDescription className="text-center text-white/70">
              {CARD_ENABLED && payMethod === "cartao"
                ? `${fmtBRL(pedidoCartao?.totalExibido ?? 29.9)} em 1x no cartão de crédito. Dados criptografados pela Efí.`
                : "Acesse o app do seu banco e escaneie o QR Code ou copie a chave abaixo."}
            </DialogDescription>
            {CARD_ENABLED && !paymentConfirmed && (
              <div className="flex gap-2 pt-2">
                <Button variant={payMethod === "pix" ? "default" : "outline"} className="flex-1" onClick={() => {
                  setPayMethod("pix"); payMethodRef.current = "pix";
                  // Veio do botão direto do cartão: gera o Pix do MESMO pedido.
                  if (!pixData && !pixLoading && pedidoCartao && !selectingRef.current) {
                    selectingRef.current = true;
                    void gerarPixDoPedido(pedidoCartao, true).finally(() => { selectingRef.current = false; });
                  }
                }}><PixIcon className="h-4 w-4 mr-1" /> Pix</Button>
                <Button variant={payMethod === "cartao" ? "default" : "outline"} className="flex-1" onClick={() => { setPayMethod("cartao"); payMethodRef.current = "cartao"; }}>
                  <CreditCard className="h-4 w-4 mr-1" /> Cartão de crédito
                </Button>
              </div>
            )}
          </DialogHeader>

          {CARD_ENABLED && payMethod === "cartao" && !paymentConfirmed ? (
            <div className="space-y-2 pt-3 max-h-[65vh] overflow-y-auto pr-1">
              {!pedidoCartao && (
                <p className="rounded-xl border border-amber-500/50 bg-[#3a2410] px-3 py-2 text-xs text-amber-200">
                  Pedido não identificado. Feche esta janela, escolha a oferta de novo e tente outra vez.
                </p>
              )}
              {([
                ["holder", "Nome impresso no cartão", "cc-name", undefined],
                ["number", "Número do cartão", "cc-number", "numeric"],
                ["expiry", "Validade MM/AA", "cc-exp", "numeric"],
                ["cvv", "CVV", "cc-csc", "numeric"],
                ["cpf", "CPF do titular", "off", "numeric"],
                ["phone", "Telefone com DDD", "tel", "tel"],
                ["street", "Rua", "street-address", undefined],
                ["numberAddr", "Número", "off", undefined],
                ["neighborhood", "Bairro", "off", undefined],
                ["zipcode", "CEP", "postal-code", "numeric"],
                ["city", "Cidade", "address-level2", undefined],
                ["state", "UF", "address-level1", undefined],
              ] as const).map(([key, label, autoComplete, inputMode]) => (
                <input key={key} placeholder={label} value={(card as any)[key]}
                  autoComplete={autoComplete} inputMode={inputMode as any}
                  onChange={(e) => {
                    let v = e.target.value;
                    if (key === "number") v = v.replace(/\D/g, "").slice(0, 19).replace(/(\d{4})(?=\d)/g, "$1 ");
                    else if (key === "expiry") { const d = v.replace(/\D/g, "").slice(0, 4); v = d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d; }
                    else if (key === "cvv") v = v.replace(/\D/g, "").slice(0, 4);
                    else if (key === "state") v = v.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase();
                    else if (key === "zipcode") v = v.replace(/\D/g, "").slice(0, 8);
                    setCard((c) => ({ ...c, [key]: v }));
                  }}
                  className="w-full px-3 py-2 text-sm rounded-xl bg-black/60 border border-white/15 text-white placeholder:text-white/50" />
              ))}
              <Button onClick={handlePayCard} disabled={cardLoading} className="w-full">
                {cardLoading
                  ? <><Loader2 className="h-4 w-4 animate-spin mr-2" /> Processando...</>
                  : `Pagar ${fmtBRL(pedidoCartao?.totalExibido ?? 29.9)} em 1x no cartão`}
              </Button>
              <p className="text-center text-[11px] text-white/60">
                🔒 Seus dados do cartão são criptografados e protegidos. Ninguém aqui vê seu número. Pagamento único, sem parcelar.
              </p>
            </div>
          ) : pixLoading ? (
            <div className="py-12 flex flex-col items-center justify-center space-y-4">
              <Loader2 className="h-8 w-8 animate-spin text-pink-500" />
              <p className="text-sm text-white/70">Gerando cobrança Pix...</p>
            </div>
          ) : paymentConfirmed ? (
            <div className="py-12 flex flex-col items-center justify-center text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-pink-600/20 border border-pink-500/40 flex items-center justify-center text-pink-400 animate-bounce">
                <CheckCircle2 className="h-10 w-10" />
              </div>
              <h3 className="text-lg font-bold">Pagamento Confirmado!</h3>
              <p className="text-sm text-white/70">
                Liberando seu acesso e redirecionando para a plataforma...
              </p>
            </div>
          ) : pixData ? (
            <div className="space-y-5 pt-3">
              <div className="flex flex-col items-center justify-center">
                <div className="p-3 bg-white rounded-2xl w-48 h-48 flex items-center justify-center shadow-card relative border border-border/20">
                  {pixData.qrcodeBase64 ? (
                    <img src={pixData.qrcodeBase64} alt="QR Code Pix" className="w-full h-full" />
                  ) : (
                    <div className="w-full h-full bg-slate-100 flex flex-col items-center justify-center text-[10px] text-destructive font-mono text-center px-2">
                      <CreditCard className="h-8 w-8 text-destructive mb-1" />
                      <span className="font-bold">QR Code não disponível</span>
                      <span className="text-[8px] mt-1 text-slate-500">Utilize a chave Copia e Cola abaixo para pagar.</span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-white/70 mt-4 font-mono">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Código expira em: </span>
                  <span className="font-semibold text-white">{formatTime(timeLeft)}</span>
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-xs text-white/70 block font-medium">Chave Pix Copia e Cola:</label>
                <div className="flex gap-2">
                  <input
                    type="text" readOnly value={pixData.pixCopiaECola}
                    className="flex-1 px-3 py-2 text-xs rounded-xl bg-black/60 border border-white/15 text-white/80 font-mono truncate"
                  />
                  <Button onClick={copyToClipboard} className="shrink-0 h-9 px-3 rounded-xl cursor-pointer bg-pink-600 hover:bg-pink-500 text-white">
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center gap-3">
                <Loader2 className="h-4 w-4 animate-spin text-pink-500 shrink-0" />
                <span className="text-xs text-white/70">Aguardando confirmação de pagamento do Pix...</span>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* 1º acesso pago: baixar o aplicativo ANTES do grupo */}
      {paymentConfirmed && user && !appDecidido && (
        <InstalarAppPrimeiroAcesso userId={user.id} onDecidido={() => setAppDecidido(true)} />
      )}

      {/* Caixinha surpresa do grupo — só depois de decidir o aplicativo */}
      {paymentConfirmed && appDecidido && (
        <GroupPopups
          userId={user?.id ?? ""}
          whatsappInviteStatus={profile?.whatsapp_invite_status ?? null}
          laterAt={profile?.whatsapp_invite_later_at ?? null}
          declines={(profile as any)?.whatsapp_invite_declines ?? null}
          groupStatus={profile?.group_status ?? null}
          canInviteWhatsappGroup={itensComprados.includes("kit") || itensComprados.includes("grupo")}
          onVisibleChange={(v) => { groupVisibleRef.current = v; }}
          onDone={() => { setGrupoDecidido(true); if (!ofertaAtiva) irParaDestino(); }}
        />
      )}
    </div>
  );
}
