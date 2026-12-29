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
//
// APK (TWA) — preparação 2026-12-29, ainda SEM APK gerado/assinado:
// - Android: o botão do menu inicial baixa o .apk (link fixo abaixo).
//   Só ligar de verdade quando o arquivo existir, estiver assinado e
//   provado instalado no aparelho dela; até lá APK_ATIVO = false e o
//   Android segue no PWA (beforeinstallprompt / passo a passo).
// - iPhone: continua PWA (APK é só Android).
// - A casca (ícone/nome/cor) só muda com APK novo; conteúdo/telas são
//   do site e atualizam sozinhos. AvisoCascaNova avisa quem já tem o
//   APK quando sair casca nova (comparando ?casca=N do start_url com
//   /app-versao.json publicado no site).
// - Sininho (pedido dela, 2026-12-29): ao lado da inicial do nome no
//   topo, só aparece com bolinha quando há APK novo; clicar baixa a
//   atualização. Dentro do menu da inicial fica "Baixar aplicativo"
//   (ou "Atualização disponível — Atualizar"). Atualização de tela/
//   simulado NÃO acende o sininho: ela já chega sozinha pelo site,
//   sem baixar APK de novo.
const APK_ATIVO = false;
const APK_URL = "/baixar/minha-primeira-habilitacao.apk";

export function apkAtivo() {
  return APK_ATIVO;
}

/** Baixa o APK (instalação ou atualização por cima, mantém o login). */
export function baixarApk(url: string = APK_URL) {
  if (typeof window !== "undefined") window.location.href = url;
}

export type AtualizacaoApk = { casca: number; versao: string; apk: string };

/**
 * Sininho de atualização do APK (só dentro do APK/TWA): o start_url
 * traz ?source=twa&casca=N; guardamos N e comparamos com
 * /app-versao.json ao abrir e ao voltar para a tela. Fora do APK
 * (navegador/PWA) nunca acende. Fechar o aviso da tela inicial NÃO
 * apaga o sininho: ele fica até a pessoa atualizar de verdade.
 */
export function useAtualizacaoApk(): AtualizacaoApk | null {
  const [nova, setNova] = useState<AtualizacaoApk | null>(null);

  useEffect(() => {
    let vivo = true;
    const verificar = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        if (params.get("source") === "twa" && params.get("casca")) {
          localStorage.setItem("cnh-casca-instalada", params.get("casca") as string);
        }
        const instalada = Number(localStorage.getItem("cnh-casca-instalada") || 0);
        if (!instalada) return; // navegador/PWA: nada a avisar
        fetch("/app-versao.json", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((v) => {
            if (!vivo || !v || Number(v.casca) <= instalada) return;
            setNova({
              casca: Number(v.casca),
              versao: String(v.versao || ""),
              apk: String(v.apk || APK_URL),
            });
          })
          .catch(() => null);
      } catch {
        /* sem armazenamento/rede: sem sininho, nunca trava a tela */
      }
    };
    verificar();
    const aoVoltar = () => {
      if (document.visibilityState === "visible") verificar();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      vivo = false;
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, []);

  return nova;
}

export function ehAndroid() {
  return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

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

export function PassosInstalacao() {
  return (
    <div className="mt-3 rounded-2xl bg-white/10 p-3 text-sm leading-relaxed text-white/90">
      {ehIOS() ? (
        <p>
          Toque em <Share className="inline h-4 w-4 align-[-2px]" />{" "}
          <strong>Compartilhar</strong> e depois em{" "}
          <strong>Adicionar à Tela de Início</strong>.
        </p>
      ) : APK_ATIVO && ehAndroid() ? (
        <p>
          Toque em <strong>Baixar aplicativo</strong>, abra o arquivo baixado e toque em{" "}
          <strong>Instalar</strong>. Se o Android perguntar, permita instalar deste
          navegador — é o aplicativo oficial do <strong>CNH Fora da Caixinha</strong>.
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
    if (APK_ATIVO && ehAndroid()) {
      setMostrarPassos(true);
      window.location.href = APK_URL;
      return;
    }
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

/**
 * Aviso de casca nova (só dentro do APK/TWA): o start_url do APK traz
 * ?source=twa&casca=N; guardamos N e comparamos com /app-versao.json.
 * Conteúdo/telas atualizam pelo site sozinhos — este aviso é só para
 * ícone/nome/cor novos, que exigem baixar o APK de novo por cima
 * (mantém login). Fechar guarda a versão dispensada.
 */
export function AvisoCascaNova() {
  const nova = useAtualizacaoApk();
  const [dispensada, setDispensada] = useState<string | null>(() => {
    try {
      return localStorage.getItem("cnh-casca-dispensada");
    } catch {
      return null;
    }
  });

  if (!nova || dispensada === String(nova.casca)) return null;
  return (
    <div
      role="status"
      className="mx-auto mb-3 flex w-full max-w-md items-start gap-3 rounded-2xl border border-pink-300/40 bg-gradient-to-b from-[#17102e]/95 to-[#0d0a1f]/95 p-3 text-white shadow-lg"
    >
      <Download className="mt-0.5 h-5 w-5 shrink-0 text-pink-400" />
      <div className="min-w-0 flex-1 text-sm leading-snug">
        <p className="font-bold">Nova versão do aplicativo{nova.versao ? ` (v${nova.versao})` : ""} 📲</p>
        <p className="text-white/80">
          Baixe e instale por cima — seu login e seu acesso continuam os mesmos.
        </p>
        <a
          href={nova.apk}
          download
          className="mt-2 inline-flex items-center gap-2 rounded-xl bg-pink-500 px-3 py-2 text-sm font-bold text-white active:scale-[0.98]"
        >
          <Download className="h-4 w-4" /> Baixar nova versão
        </a>
      </div>
      <button
        type="button"
        aria-label="Agora não, fechar aviso"
        onClick={() => {
          try { localStorage.setItem("cnh-casca-dispensada", String(nova.casca)); } catch { /* só fecha */ }
          setDispensada(String(nova.casca));
        }}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80 active:scale-95"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
