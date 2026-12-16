import { useEffect, useState } from "react";
import { X, Lightbulb, ArrowRight, Car } from "lucide-react";
import { DICAS_CARRINHO, TIPO_DICA_ROTULO, type DicaCarrinho } from "@/data/dicas-carrinho";

// ============================================================
// CARRINHO DE DICAS — mascote flutuante que, a cada clique,
// mostra uma dica NOVA da prova: palavra difícil, sigla
// ou regra. Embaralha todas e só repete depois de mostrar
// todas. Sem contador (sem "Dica X de 77").
// A imagem do mascote é /mascote-carrinho.png; se ela
// ainda não estiver publicada, aparece um carrinho em SVG.
// O botão fica no canto inferior ESQUERDO, do lado oposto ao
// botão do WhatsApp (que fica à direita).
// ============================================================

function embaralhar<T>(lista: T[]): T[] {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

const CORES_TIPO: Record<DicaCarrinho["tipo"], string> = {
  termo: "bg-pink-500/15 text-pink-500 border-pink-500/30",
  sigla: "bg-violet-500/15 text-violet-500 border-violet-500/30",
  regra: "bg-emerald-500/15 text-emerald-600 border-emerald-500/30",
};

function CarrinhoFallback() {
  return (
    <span
      className="flex h-full w-full items-center justify-center rounded-full bg-pink-500 text-white"
      aria-hidden="true"
    >
      <Car className="h-7 w-7" strokeWidth={2.2} />
    </span>
  );
}

export function CarrinhoDicas() {
  const [aberto, setAberto] = useState(false);
  const [imagemOk, setImagemOk] = useState(true);
  const [ordem, setOrdem] = useState<DicaCarrinho[]>(() => embaralhar(DICAS_CARRINHO));
  const [indice, setIndice] = useState(0);
  const [jaAbriu, setJaAbriu] = useState(false);

  const dica = ordem[indice] ?? DICAS_CARRINHO[0];

  function avancar() {
    if (indice + 1 >= ordem.length) {
      // Já mostrou todas: embaralha de novo e recomeça.
      setOrdem(embaralhar(DICAS_CARRINHO));
      setIndice(0);
    } else {
      setIndice(indice + 1);
    }
  }

  function abrir() {
    // Cada clique no carrinho mostra uma dica NOVA: na primeira vez
    // mostra a primeira; nas seguintes, avança antes de abrir.
    if (jaAbriu) avancar();
    setJaAbriu(true);
    setAberto(true);
  }

  useEffect(() => {
    const abrirDoMenu = () => abrir();
    window.addEventListener("nexia:carrinho-dicas:abrir", abrirDoMenu);
    return () => window.removeEventListener("nexia:carrinho-dicas:abrir", abrirDoMenu);
  });

  function fechar() {
    setAberto(false);
  }

  function proximaDica() {
    avancar();
  }

  return (
    <>
      {/* Botão flutuante do carrinho — canto inferior esquerdo */}
      <button
        type="button"
        onClick={abrir}
        className="fixed z-30 bottom-24 left-4 lg:bottom-6 lg:left-6 flex h-16 w-16 items-center justify-center rounded-full shadow-[0_10px_30px_rgba(0,0,0,0.35)] ring-2 ring-pink-400/70 hover:scale-105 active:scale-95 transition-transform duration-200 cursor-pointer overflow-hidden bg-pink-100"
        title="Carrinho de Dicas — toque para aprender uma dica da prova"
        aria-label="Carrinho de Dicas — toque para aprender uma dica da prova"
      >
        {imagemOk ? (
          <img
            src="/mascote-carrinho.png"
            alt="Carrinho de Dicas"
            className="h-full w-full object-cover"
            onError={() => setImagemOk(false)}
          />
        ) : (
          <CarrinhoFallback />
        )}
        <span className="absolute -top-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-pink-500 text-white shadow">
          <Lightbulb className="h-3 w-3" />
        </span>
      </button>

      {/* Cartão da dica */}
      {aberto && (
        <div
          className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Dica da prova"
        >
          {/* Fundo para fechar clicando fora */}
          <button
            type="button"
            aria-label="Fechar"
            onClick={fechar}
            className="absolute inset-0 bg-black/60 backdrop-blur-[2px] cursor-pointer"
          />
          <div className="relative w-full max-w-md rounded-3xl bg-card text-card-foreground border border-border shadow-2xl p-5 sm:p-6">
            <button
              type="button"
              onClick={fechar}
              className="absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-muted text-muted-foreground hover:bg-muted/70 cursor-pointer"
              aria-label="Fechar dica"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full overflow-hidden bg-pink-100 ring-2 ring-pink-400/60">
                {imagemOk ? (
                  <img
                    src="/mascote-carrinho.png"
                    alt=""
                    className="h-full w-full object-cover"
                    onError={() => setImagemOk(false)}
                  />
                ) : (
                  <Car className="h-5 w-5 text-pink-500" />
                )}
              </span>
              <div>
                <p className="text-sm font-bold leading-tight">Carrinho de Dicas</p>
              </div>
              <span
                className={`ml-auto rounded-full border px-2.5 py-1 text-[11px] font-bold ${CORES_TIPO[dica.tipo]}`}
              >
                {TIPO_DICA_ROTULO[dica.tipo]}
              </span>
            </div>

            <h3 className="mt-4 text-xl font-extrabold leading-snug">{dica.titulo}</h3>
            <p className="mt-2 text-sm leading-relaxed text-foreground/90">{dica.texto}</p>

            {dica.legalBase && (
              <p className="mt-3 rounded-xl bg-muted px-3 py-2 text-xs font-medium text-muted-foreground">
                Base legal: {dica.legalBase}
              </p>
            )}

            <button
              type="button"
              onClick={proximaDica}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-pink-500 px-4 py-3 text-sm font-bold text-white shadow hover:bg-pink-600 active:scale-[0.98] transition cursor-pointer"
            >
              Próxima dica
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
