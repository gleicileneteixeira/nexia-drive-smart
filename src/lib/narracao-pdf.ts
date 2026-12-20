/**
 * Narração JÁ EXISTENTE da plataforma (a mesma do PdfReader), extraída
 * para o livrinho reusar sem criar outra voz:
 * - speechSynthesis do navegador, voz pt-BR escolhida do sistema;
 * - blocos curtos de ~180 caracteres (o Safari iOS corta fala longa);
 * - keep-alive de 9s e vigia de fim de bloco (onend perdido no iPhone);
 * - sessão: parar/trocar de página invalida eventos residuais.
 * O PdfReader continua como está; aqui é o mesmo motor, chamável de fora.
 */

let sessao = 0;
let watchdog: number | null = null;
let startTimer: number | null = null;
let keepAlive: number | null = null;
let vozCache: SpeechSynthesisVoice | null = null;

function limparTimers() {
  if (watchdog !== null) window.clearTimeout(watchdog);
  if (startTimer !== null) window.clearTimeout(startTimer);
  if (keepAlive !== null) window.clearInterval(keepAlive);
  watchdog = startTimer = keepAlive = null;
}

/** Mesma escolha de voz do PdfReader: pt-BR do sistema. */
function pickVoice(): SpeechSynthesisVoice | null {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return null;
  const voices = synth.getVoices() || [];
  if (!voices.length) return vozCache;
  const pt = voices.filter((v) => /^pt/i.test(v.lang || ""));
  const br =
    pt.find((v) => /^pt[-_]BR$/i.test(v.lang || "")) ||
    pt.find((v) => /brasil|brazil/i.test(v.name || "")) ||
    pt[0] ||
    voices.find((v) => v.default) ||
    voices[0];
  vozCache = br;
  return br;
}

/** Mesma quebra em blocos curtos do PdfReader (~180 chars, fim de frase). */
function splitForSpeech(texto: string): string[] {
  const limpo = texto.replace(/\s+/g, " ").trim();
  if (!limpo) return [];
  const frases = limpo.match(/[^.!?;:]+[.!?;:]?/g) || [limpo];
  const blocos: string[] = [];
  let atual = "";
  const guardar = (v: string) => {
    const t = v.trim();
    if (t) blocos.push(t);
  };
  for (const f of frases) {
    const p = f.trim();
    if (!p) continue;
    if (!atual) atual = p;
    else if (atual.length + p.length + 1 <= 180) atual += " " + p;
    else {
      guardar(atual);
      atual = p;
    }
    while (atual.length > 180) {
      const corte = atual.lastIndexOf(" ", 180);
      const i = corte > 40 ? corte : 180;
      guardar(atual.slice(0, i));
      atual = atual.slice(i).trim();
    }
  }
  guardar(atual);
  return blocos;
}

export function pararNarracaoPdf() {
  sessao += 1; // invalida onend/onerror residuais antes de cancelar
  if (typeof window === "undefined") return;
  limparTimers();
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* ignora */
  }
}

/**
 * Narra o texto de UMA página. Ao terminar naturalmente chama `onEnd`
 * (o livrinho vira a página e narra a próxima, igual ao PdfReader).
 * Retorna false se o navegador não suporta ou o texto é vazio.
 */
export function narrarTextoPdf(
  texto: string,
  opts: { rate?: number; onEnd?: () => void; onError?: (msg: string) => void } = {},
): boolean {
  if (typeof window === "undefined" || !window.speechSynthesis) {
    opts.onError?.("Este navegador não suporta narração em voz alta.");
    return false;
  }
  const blocos = splitForSpeech(texto);
  if (!blocos.length) return false;
  const minha = ++sessao;
  limparTimers();
  const synth = window.speechSynthesis;
  // Cancel desnecessário logo antes do speak derruba a fala no iPhone.
  if (synth.speaking || synth.pending) synth.cancel();
  pickVoice();
  const rate = opts.rate ?? 1.0; // mesma velocidade padrão do PdfReader

  keepAlive = window.setInterval(() => {
    if (sessao === minha && synth.speaking && !synth.paused) {
      try {
        synth.resume();
      } catch {
        /* ignora */
      }
    }
  }, 9000);

  const falarBloco = (i: number) => {
    if (sessao !== minha) return;
    if (i >= blocos.length) {
      limparTimers();
      opts.onEnd?.();
      return;
    }
    const u = new SpeechSynthesisUtterance(blocos[i]);
    const voz = pickVoice();
    if (voz) u.voice = voz;
    u.lang = "pt-BR";
    u.rate = rate;
    let concluido = false;
    const concluir = () => {
      if (concluido) return false;
      concluido = true;
      if (watchdog !== null) window.clearTimeout(watchdog);
      if (startTimer !== null) window.clearTimeout(startTimer);
      watchdog = startTimer = null;
      return true;
    };
    const avancar = () => {
      if (concluir() && sessao === minha) falarBloco(i + 1);
    };
    u.onend = avancar;
    u.onerror = (ev) => {
      if (!concluir() || sessao !== minha) return;
      const err = (ev as SpeechSynthesisErrorEvent)?.error;
      if (err === "interrupted" || err === "canceled") return;
      limparTimers();
      opts.onError?.(
        err === "not-allowed"
          ? 'O navegador bloqueou a voz. Toque em "Ouvir" para liberar.'
          : "A narração foi interrompida pelo navegador.",
      );
    };
    try {
      synth.speak(u);
    } catch {
      if (concluir()) {
        limparTimers();
        opts.onError?.("Não foi possível iniciar a narração neste navegador.");
      }
      return;
    }
    // Vigia de início (Safari ignora fala sem gesto, em silêncio).
    startTimer = window.setTimeout(() => {
      if (concluido || sessao !== minha) return;
      if (!synth.speaking && !synth.pending && !synth.paused) {
        concluir();
        limparTimers();
        opts.onError?.('O navegador não iniciou a voz. Toque no som novamente.');
      }
    }, 2500);
    // Vigia de fim (onend perdido no iPhone): presume fim e avança.
    const previsao = Math.max(6000, (blocos[i].length / (12 * Math.max(0.5, rate))) * 1000 + 8000);
    const vigia = () => {
      watchdog = window.setTimeout(() => {
        if (concluido || sessao !== minha) return;
        if (synth.speaking || synth.pending) {
          try {
            synth.resume();
          } catch {
            /* ignora */
          }
          vigia();
          return;
        }
        avancar();
      }, previsao);
    };
    vigia();
  };
  falarBloco(0);
  return true;
}
