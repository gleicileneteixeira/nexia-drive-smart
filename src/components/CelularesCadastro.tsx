import { useEffect, useRef, useState } from "react";
import { CADASTRO_CELULARES, RUA_CADASTRO_SRC } from "@/lib/cadastro-celulares";

// Painel que roda no cadastro = o mesmo da landing page, sem recriar:
// mesmos celulares (arquivos 1080x1984 aprovados), mesma geometria
// (palco 430x430, celular 218px, perspective 1100px, rotateY/translateZ
// das posições, transição .85s cubic-bezier(.22,.9,.28,1), giro a cada
// 2800ms, clique no lateral/ponto traz para a frente e recomeça a
// contagem). A única adaptação é a escala do conjunto inteiro para
// caber no Criar Conta sem rolagem + pausa enquanto digita.
//
// Rua atrás dos celulares: camada de fundo preparada (absolute, atrás,
// sem tampar nada e sem aumentar a altura). O arquivo final da rua
// aguarda o envio da usuária — RUA_CADASTRO_SRC vazio = camada vazia,
// nenhuma rua inventada em CSS.

const PALCO = 430; // largura/altura do palco da landing

export function CelularesCadastro({ pausado = false }: { pausado?: boolean }) {
  const [frente, setFrente] = useState(1);
  const [ciclo, setCiclo] = useState(0);
  const caixaRef = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(248 / PALCO);

  // Reduz o conjunto inteiro (sem recortar nem deformar) para a altura
  // disponível no cadastro.
  useEffect(() => {
    const caixa = caixaRef.current;
    if (!caixa) return;
    const medir = () => setEscala(caixa.clientHeight / PALCO);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(caixa);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (pausado) return;
    const t = setInterval(
      () => setFrente((f) => (f + 1) % CADASTRO_CELULARES.length),
      2800,
    );
    return () => clearInterval(t);
  }, [pausado, ciclo]);

  function trazer(i: number) {
    setFrente(i);
    setCiclo((c) => c + 1); // recomeça a contagem do giro, igual à landing
  }

  return (
    <div
      ref={caixaRef}
      className="relative mx-auto h-[clamp(216px,29.5dvh,248px)] w-full max-w-[380px] overflow-hidden [@media(max-height:760px)]:h-[190px]"
      aria-label="Simulado no celular"
    >
      {/* Camada da rua (fundo, atrás dos celulares) */}
      <div
        aria-hidden="true"
        data-rua-cadastro={RUA_CADASTRO_SRC ? "com-arquivo" : "aguardando-envio"}
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[42%]"
      >
        {RUA_CADASTRO_SRC && (
          <img
            src={RUA_CADASTRO_SRC}
            alt=""
            className="h-full w-full object-cover object-bottom"
          />
        )}
      </div>

      {/* Palco idêntico ao da landing, só escalado */}
      <div
        className="absolute left-1/2 top-0"
        style={{
          width: PALCO,
          height: PALCO,
          perspective: 1100,
          transform: `translateX(-50%) scale(${escala})`,
          transformOrigin: "top center",
        }}
      >
        {CADASTRO_CELULARES.map((cel, i) => {
          const pos =
            (i - frente + CADASTRO_CELULARES.length) % CADASTRO_CELULARES.length;
          const estilo =
            pos === 0
              ? {
                  transform: "translateX(-50%) translateZ(90px) scale(1)",
                  opacity: 1,
                  zIndex: 3,
                  filter: "none",
                }
              : pos === 1
                ? {
                    transform: "translateX(18%) translateZ(-70px) rotateY(-24deg) scale(.82)",
                    opacity: 0.72,
                    zIndex: 1,
                    filter: "saturate(.85)",
                  }
                : {
                    transform: "translateX(-118%) translateZ(-70px) rotateY(24deg) scale(.82)",
                    opacity: 0.72,
                    zIndex: 2,
                    filter: "saturate(.85)",
                  };
          return (
            <button
              key={cel.alt}
              type="button"
              tabIndex={pos === 0 ? -1 : 0}
              aria-label={pos === 0 ? undefined : `Trazer celular ${i + 1} para a frente`}
              onClick={() => trazer(i)}
              className="absolute left-1/2 top-2 w-[218px] cursor-pointer overflow-hidden rounded-[34px] bg-transparent shadow-[0_26px_50px_-18px_rgba(190,24,93,0.5)] will-change-transform"
              style={{
                ...estilo,
                transition:
                  "transform .85s cubic-bezier(.22,.9,.28,1), opacity .85s, filter .85s",
              }}
            >
              <img src={cel.src} alt={cel.alt} className="block h-auto w-full" draggable={false} />
            </button>
          );
        })}

        {/* Pontos iguais aos da landing */}
        <div
          className="absolute left-0 right-0 flex items-center justify-center gap-[7px]"
          style={{ top: PALCO - 8 }}
        >
          {CADASTRO_CELULARES.map((cel, i) => (
            <button
              key={cel.alt}
              type="button"
              aria-label={`Mostrar celular ${i + 1}`}
              onClick={() => trazer(i)}
              className="h-2 cursor-pointer rounded-full transition-all duration-300"
              style={{
                width: i === frente ? 26 : 8,
                backgroundColor: i === frente ? "#db2777" : "#f9a8d4",
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
