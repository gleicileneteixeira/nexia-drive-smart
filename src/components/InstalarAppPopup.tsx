import { useEffect, useRef, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { Download, Share, X } from "lucide-react";

// Convite para instalar o aplicativo (PWA) assim que a pessoa abre o link
// no celular: salvar na tela inicial pelo próprio navegador, sem loja.
// Android/Chrome: usa o evento beforeinstallprompt (botão instala direto).
// iPhone/Safari e navegadores sem o evento: mostra o passo a passo curto.
// Não aparece: no computador, já instalado (standalone), durante o
// simulado/pré-teste/checkout (não atrapalhar prova nem pagamento) e por
// 7 dias depois que a pessoa dispensa.

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const CHAVE_DISPENSA = "cnh-instalar-app-dispensado-em";
const DIAS_PARA_RECONVIDAR = 7;
const ROTAS_SEM_CONVITE = ["/simulado", "/pre-teste", "/checkout"];

function jaInstalado() {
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
  return /iPhone|iPad|iPod/i.test(navigator.userAgent);
}

export function InstalarAppPopup() {
  const { pathname } = useLocation();
  const [visivel, setVisivel] = useState(false);
  const [mostrarPassos, setMostrarPassos] = useState(false);
  const promptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const [temPromptNativo, setTemPromptNativo] = useState(false);

  useEffect(() => {
    const aoPedirInstalacao = (evento: Event) => {
      evento.preventDefault();
      promptRef.current = evento as BeforeInstallPromptEvent;
      setTemPromptNativo(true);
    };
    const aoInstalar = () => {
      setVisivel(false);
      try {
        localStorage.setItem(CHAVE_DISPENSA, String(Date.now()));
      } catch {
        /* sem armazenamento: só fecha */
      }
    };
    window.addEventListener("beforeinstallprompt", aoPedirInstalacao);
    window.addEventListener("appinstalled", aoInstalar);
    return () => {
      window.removeEventListener("beforeinstallprompt", aoPedirInstalacao);
      window.removeEventListener("appinstalled", aoInstalar);
    };
  }, []);

  useEffect(() => {
    if (ROTAS_SEM_CONVITE.some((rota) => pathname.startsWith(rota))) {
      setVisivel(false);
      return;
    }
    if (!ehCelular() || jaInstalado()) return;
    try {
      const dispensadoEm = Number(localStorage.getItem(CHAVE_DISPENSA) || 0);
      if (dispensadoEm && Date.now() - dispensadoEm < DIAS_PARA_RECONVIDAR * 24 * 60 * 60 * 1000) {
        return;
      }
    } catch {
      /* sem armazenamento: convida mesmo assim */
    }
    const temporizador = setTimeout(() => setVisivel(true), 1600);
    return () => clearTimeout(temporizador);
  }, [pathname]);

  const dispensar = () => {
    setVisivel(false);
    try {
      localStorage.setItem(CHAVE_DISPENSA, String(Date.now()));
    } catch {
      /* sem armazenamento: só fecha */
    }
  };

  const instalar = async () => {
    const prompt = promptRef.current;
    if (prompt) {
      await prompt.prompt();
      const escolha = await prompt.userChoice.catch(() => null);
      promptRef.current = null;
      setTemPromptNativo(false);
      if (escolha?.outcome === "accepted") {
        setVisivel(false);
      } else {
        dispensar();
      }
      return;
    }
    // Sem instalação direta neste navegador: ensina o caminho do menu.
    setMostrarPassos(true);
  };

  if (!visivel) return null;

  return (
    <div
      role="dialog"
      aria-label="Instalar o aplicativo CNH Fora da Caixinha"
      className="fixed inset-x-3 bottom-3 z-[70] mx-auto max-w-md rounded-3xl border border-pink-300/40 bg-[#0d1f42]/95 p-4 text-white shadow-[0_18px_50px_rgba(0,0,0,0.55)] backdrop-blur"
    >
      <button
        type="button"
        onClick={dispensar}
        aria-label="Fechar convite de instalação"
        className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 active:scale-95"
      >
        <X className="h-4 w-4" />
      </button>
      <div className="flex items-start gap-3 pr-8">
        <img
          src="/icons/icon.svg"
          alt=""
          className="h-14 w-14 shrink-0 rounded-2xl shadow-lg"
        />
        <div className="min-w-0">
          <p className="text-base font-bold leading-tight">Baixe o aplicativo 📲</p>
          <p className="mt-1 text-sm leading-snug text-white/80">
            Salve o <strong className="text-white">CNH Fora da Caixinha</strong> na tela
            inicial do celular e entre com um toque, sem procurar o link.
          </p>
        </div>
      </div>

      {mostrarPassos && (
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
      )}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={instalar}
          className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-pink-500 px-4 py-3 text-base font-bold text-white shadow-[0_10px_25px_rgba(236,72,153,0.45)] active:scale-[0.98]"
        >
          <Download className="h-5 w-5" />
          {temPromptNativo ? "Instalar aplicativo" : "Quero instalar"}
        </button>
        <button
          type="button"
          onClick={dispensar}
          className="rounded-2xl bg-white/10 px-4 py-3 text-sm font-semibold text-white/85 active:scale-[0.98]"
        >
          Agora não
        </button>
      </div>
    </div>
  );
}
