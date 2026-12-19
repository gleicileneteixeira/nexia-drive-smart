import { useEffect, useRef, useState } from "react";
import { Download, Share, X } from "lucide-react";

// Baixar o aplicativo (PWA) — regra dela (2026-12-18):
// - O convite NÃO aparece para quem ainda não pagou (saiu do __root).
// - Aparece só no PRIMEIRO acesso depois de pagar, ANTES do convite
//   do grupo: o grupo só entra depois que a pessoa decide baixar ou não.
// - Depois dessa primeira vez, nunca mais o pop-up: fica um botão
//   "Baixar aplicativo" na tela de simulados (BotaoBaixarApp) para
//   quem quiser instalar depois.
// Android/Chrome: beforeinstallprompt instala direto. iPhone e
// navegadores sem o evento: passo a passo curto do menu.

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

// O navegador dispara beforeinstallprompt uma vez só, cedo; guardar
// aqui para o botão/pop-up usarem mesmo montando depois.
let promptGuardado: BeforeInstallPromptEvent | null = null;
const ouvintes = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (evento) => {
    evento.preventDefault();
    promptGuardado = evento as BeforeInstallPromptEvent;
    ouvintes.forEach((fn) => fn());
  });
  window.addEventListener("appinstalled", () => {
    promptGuardado = null;
    ouvintes.forEach((fn) => fn());
  });
}

function usePromptNativo() {
  const [, setVersao] = useState(0);
  useEffect(() => {
    const fn = () => setVersao((v) => v + 1);
    ouvintes.add(fn);
    return () => {
      ouvintes.delete(fn);
    };
  }, []);
  return promptGuardado;
}

export function jaInstalado() {
  if (typeof window === "undefined") return true;
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: fullscreen)").matches;
  const iosStandalone = (window.navigator as { standalone?: boolean }).standalone === true;
  return standalone || iosStandalone;
}

function ehCelular() {
  if (typeof window === "undefined") return false;
  const toque = window.matchMedia?.("(pointer: coarse)").matches;
  return window.innerWidth < 820 && (toque || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
}

function ehIOS() {
  return typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent);
}

const chaveDecidido = (userId: string) => `cnh-instalar-app-primeiro-acesso:${userId}`;

function PassosInstalacao() {
  return (
    <div className="mt-3 rounded-2xl bg-white/10 p-3 text-sm leading-relaxed text-white/90">
      {ehIOS() ? (
        <p>
          Toque em <Share className="inline h-4 w-4 align-[-2px]" />{" "}
          <strong>Compartilhar</strong> e depois em{" "}
          <strong>Adicionar à Tela de Início</strong>.
        </p>
      ) : (
        <p>
          Toque nos <strong>três pontinhos ⋮</strong> do navegador e depois em{" "}
          <strong>Instalar aplicativo</strong> ou{" "}
          <strong>Adicionar à tela inicial</strong>.
        </p>
      )}
    </div>
  );
}

/**
 * Pop-up do primeiro acesso pago. Chama onDecidido quando a pessoa
 * instala, recusa ou quando não há o que convidar (já instalado,
 * computador ou já decidiu antes) — só então o grupo pode aparecer.
 */
export function InstalarAppPrimeiroAcesso({
  userId,
  onDecidido,
}: {
  userId: string;
  onDecidido: () => void;
}) {
  const [visivel, setVisivel] = useState(false);
  const [mostrarPassos, setMostrarPassos] = useState(false);
  const prompt = usePromptNativo();
  const avisouRef = useRef(false);

  const decidir = () => {
    try {
      localStorage.setItem(chaveDecidido(userId), String(Date.now()));
    } catch {
      /* sem armazenamento: só fecha */
    }
    setVisivel(false);
    if (!avisouRef.current) {
      avisouRef.current = true;
      onDecidido();
    }
  };

  useEffect(() => {
    avisouRef.current = false;
    if (!userId) {
      // Sem conta identificada não trava a sequência (grupo) para sempre.
      avisouRef.current = true;
      onDecidido();
      return;
    }
    let jaDecidiu = false;
    try {
      jaDecidiu = !!localStorage.getItem(chaveDecidido(userId));
    } catch {
      /* sem armazenamento: convida */
    }
    if (jaDecidiu || jaInstalado() || !ehCelular()) {
      if (!avisouRef.current) {
        avisouRef.current = true;
        onDecidido();
      }
      return;
    }
    const temporizador = setTimeout(() => setVisivel(true), 600);
    return () => clearTimeout(temporizador);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const instalar = async () => {
    if (prompt) {
      try {
        await prompt.prompt();
        await prompt.userChoice.catch(() => null);
      } catch {
        /* prompt já usado/recusado pelo navegador: conta como decisão */
      }
      promptGuardado = null;
      decidir();
      return;
    }
    setMostrarPassos(true);
  };

  if (!visivel) return null;

  return (
    <div
      role="dialog"
      aria-label="Baixar o aplicativo CNH Fora da Caixinha"
      className="fixed inset-x-3 bottom-3 z-[70] mx-auto max-w-md rounded-3xl border border-pink-300/40 bg-gradient-to-b from-[#17102e]/95 to-[#0d0a1f]/95 p-4 text-white shadow-[0_18px_50px_rgba(0,0,0,0.55)] backdrop-blur"
    >
      <button
        type="button"
        onClick={decidir}
        aria-label="Agora não, fechar"
        className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 active:scale-95"
      >
        <X className="h-4 w-4" />
      </button>
      <div className="flex items-start gap-3 pr-8">
        <img src="https://pub-1731db1b52e84fc39536d65b347a9b0d.r2.dev/images/logo/icon-192.png" alt="" className="h-14 w-14 shrink-0 rounded-2xl shadow-lg" />
        <div className="min-w-0">
          <p className="text-base font-bold leading-tight">Baixe o aplicativo 📲</p>
          <p className="mt-1 text-sm leading-snug text-white/80">
            Pagamento confirmado! Salve o{" "}
            <strong className="text-white">CNH Fora da Caixinha</strong> na tela inicial do
            celular e entre com um toque, sem procurar o link.
          </p>
        </div>
      </div>

      {mostrarPassos && <PassosInstalacao />}

      <div className="mt-4 flex gap-2">
        {mostrarPassos ? (
          <button
            type="button"
            onClick={decidir}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-pink-500 px-4 py-3 text-base font-bold text-white shadow-[0_10px_25px_rgba(236,72,153,0.45)] active:scale-[0.98]"
          >
            Entendi, continuar
          </button>
        ) : (
          <button
            type="button"
            onClick={instalar}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-pink-500 px-4 py-3 text-base font-bold text-white shadow-[0_10px_25px_rgba(236,72,153,0.45)] active:scale-[0.98]"
          >
            <Download className="h-5 w-5" />
            {prompt ? "Instalar aplicativo" : "Quero baixar"}
          </button>
        )}
        <button
          type="button"
          onClick={decidir}
          className="rounded-2xl bg-white/10 px-4 py-3 text-sm font-semibold text-white/85 active:scale-[0.98]"
        >
          Agora não
        </button>
      </div>
    </div>
  );
}

/**
 * Botão permanente na tela de simulados: quem não baixou no primeiro
 * acesso baixa quando quiser. Some se já estiver instalado.
 */
export function BotaoBaixarApp() {
  const [mostrarPassos, setMostrarPassos] = useState(false);
  const prompt = usePromptNativo();

  if (jaInstalado()) return null;

  const instalar = async () => {
    if (prompt) {
      try {
        await prompt.prompt();
        await prompt.userChoice.catch(() => null);
      } catch {
        /* prompt já usado: mostra o passo a passo */
        setMostrarPassos(true);
      }
      promptGuardado = null;
      return;
    }
    setMostrarPassos((v) => !v);
  };

  return (
    <div className="mx-auto w-full max-w-md text-left">
      <button
        type="button"
        onClick={instalar}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border border-pink-300/40 bg-gradient-to-b from-[#17102e]/95 to-[#0d0a1f]/95 px-4 py-3 text-sm font-bold text-white shadow-lg active:scale-[0.98]"
      >
        <Download className="h-5 w-5 text-pink-400" />
        Baixar aplicativo 📲
      </button>
      {mostrarPassos && (
        <div className="rounded-b-2xl bg-gradient-to-b from-[#17102e]/95 to-[#0d0a1f]/95 px-3 pb-3 text-white">
          <PassosInstalacao />
        </div>
      )}
    </div>
  );
}
