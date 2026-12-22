import { useEffect, useRef, useState } from "react";
import { X, Lightbulb, ArrowRight, Car } from "lucide-react";
import { DICAS_CARRINHO, TIPO_DICA_ROTULO, type DicaCarrinho } from "@/data/dicas-carrinho";

// ============================================================
// CARRINHO DE DICAS — mascote rosa semirrealista DIRIGINDO.
// Animação ao clicar (nada de teleporte):
//   1. "bi-bi" curtinho (buzina, só após o clique da pessoa)
//   2. o carrinho DIRIGE do canto até o meio da tela, rodas
//      girando (sem estrada desenhada)
//   3. SOLTA a dica no meio: o cartão SOBE a partir dele e o
//      carrinho ENTRA ATRÁS do cartão e FICA lá, espiando por
//      cima dele enquanto a dica está aberta — nada de sumir
//      do nada encolhendo/apagando no meio da tela
//   4. ao FECHAR, cartão e carrinho DESCEM JUNTOS e somem;
//      aí o carrinho REAPARECE SUAVE no canto dele
// Uma dica por vez, nunca sobrepondo outra: enquanto ele está
// dirigindo, cliques novos são ignorados.
// ONDE APARECE: só na tela inicial (/app), no Feed (/biblioteca)
// e com o Meu perfil aberto. Fora do simulado, da live e do
// pagamento/checkout — lista fechada, o resto não mostra.
// Embaralha todas as dicas e só repete depois de mostrar todas.
// Sem contador. Botão no canto inferior ESQUERDO (oposto ao
// WhatsApp). Imagem embutida otimizada (transparente).
// ============================================================

// Mascote aprovado embutido (WebP transparente otimizado): o conector
// nao sobe binario e o R2 ainda nao esta conectado; assim nao quebra.
const MASCOTE_CARRINHO =
  "data:image/webp;base64," +
  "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" ;

type Fase = "parado" | "indo" | "atras";

// Trava de lugar: inicial, Feed ou Meu perfil aberto. Simulado,
// live (simulado/MIG), pré-teste, checkout/pagamento, cadastro e
// admin ficam de fora porque não estão nesta lista.
export function carrinhoDeDicasPermitido(pathname: string, meuPerfilAberto = false): boolean {
  return (
    meuPerfilAberto ||
    pathname === "/app" ||
    pathname === "/biblioteca" ||
    pathname.startsWith("/biblioteca/")
  );
}

type Ponto = { x: number; y: number };
type Geometria = { inicio: Ponto; controle: Ponto; fim: Ponto; largura: number; altura: number };
type Pose = { dx: number; dy: number; rot: number; escala: number; opacidade: number };

const POSE_PARADO: Pose = { dx: 0, dy: 0, rot: 0, escala: 1, opacidade: 1 };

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

// Buzina "bi-bi": dois toques curtos, fortes e claros, sem estourar.
// Criada só na hora do toque/clique da pessoa, sem arquivo de som.
// Fundamental 740 Hz (ganho 0,30) + harmônico 1480 Hz (0,09),
// com compressor/limitador: pico medido ~0,34 (-9,3 dBFS).
function tocarBibi() {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 18;
    comp.ratio.value = 8;
    comp.attack.value = 0.003;
    comp.release.value = 0.12;
    comp.connect(ctx.destination);
    const bi = (inicio: number) => {
      const t = ctx.currentTime + inicio;
      const partes: Array<[number, number, OscillatorType]> = [
        [740, 0.3, "triangle"],
        [1480, 0.09, "sine"],
      ];
      for (const [freq, vol, tipo] of partes) {
        const osc = ctx.createOscillator();
        const ganho = ctx.createGain();
        osc.type = tipo;
        osc.frequency.value = freq;
        ganho.gain.setValueAtTime(0.0001, t);
        ganho.gain.exponentialRampToValueAtTime(vol, t + 0.012);
        ganho.gain.setValueAtTime(vol, t + 0.105);
        ganho.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
        osc.connect(ganho).connect(comp);
        osc.start(t);
        osc.stop(t + 0.19);
      }
    };
    bi(0);
    bi(0.22);
    window.setTimeout(() => ctx.close().catch(() => {}), 700);
  } catch {
    // Sem som, a animação continua igual.
  }
}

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

// Ponto e direção na curva do trajeto (t de 0 a 1).
function pontoNoTrajeto(g: Geometria, t: number): { p: Ponto; angulo: number } {
  const u = 1 - t;
  const p = {
    x: u * u * g.inicio.x + 2 * u * t * g.controle.x + t * t * g.fim.x,
    y: u * u * g.inicio.y + 2 * u * t * g.controle.y + t * t * g.fim.y,
  };
  const dx = 2 * u * (g.controle.x - g.inicio.x) + 2 * t * (g.fim.x - g.controle.x);
  const dy = 2 * u * (g.controle.y - g.inicio.y) + 2 * t * (g.fim.y - g.controle.y);
  return { p, angulo: (Math.atan2(dy, dx) * 180) / Math.PI };
}

const suavizar = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

// Roda girando: elipse (perspectiva da imagem) recortando raios
// que rodam dentro dela. Posições medidas no mascote 640x414.
function Roda({ left, top, width, height, girando, reverso }: {
  left: string; top: string; width: string; height: string;
  girando: boolean; reverso: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute overflow-hidden rounded-[50%]"
      style={{ left, top, width, height, transform: "translate(-50%, -50%)" }}
    >
      <span
        className={girando ? "roda-girando" : undefined}
        style={{
          position: "absolute",
          top: 0,
          left: "50%",
          height: "100%",
          aspectRatio: "1",
          transform: "translateX(-50%)",
          borderRadius: "50%",
          background:
            "repeating-conic-gradient(from 0deg, rgba(226,232,240,0.95) 0deg 14deg, rgba(30,27,35,0.25) 14deg 72deg)",
          animationDirection: reverso ? "reverse" : "normal",
        }}
      />
      <span
        className="absolute left-1/2 top-1/2 h-[26%] w-[46%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] bg-slate-200 shadow-inner"
      />
    </span>
  );
}

export function CarrinhoDicas() {
  const [aberto, setAberto] = useState(false);
  const [fase, setFase] = useState<Fase>("parado");
  const [geometria, setGeometria] = useState<Geometria | null>(null);
  const [pose, setPose] = useState<Pose>(POSE_PARADO);
  const [imagemOk, setImagemOk] = useState(true);
  const [ordem, setOrdem] = useState<DicaCarrinho[]>(() => embaralhar(DICAS_CARRINHO));
  const [indice, setIndice] = useState(0);
  const [jaAbriu, setJaAbriu] = useState(false);
  const [trocaDica, setTrocaDica] = useState(0); // reinicia a subida do cartão
  const [visivel, setVisivel] = useState(true); // entra atrás da dica, volta ao fechar
  const [reaparece, setReaparece] = useState(0); // reinicia a volta suave no canto
  const [fechando, setFechando] = useState(false); // cartão descendo antes de fechar
  const botaoRef = useRef<HTMLButtonElement>(null);
  const cartaoRef = useRef<HTMLDivElement>(null);
  const inicioRef = useRef<Ponto | null>(null); // centro do canto, p/ posicionar atrás
  const timers = useRef<number[]>([]);
  const quadro = useRef<number>(0);

  const dica = ordem[indice] ?? DICAS_CARRINHO[0];
  const dirigindo = fase !== "parado";
  const rodasGirando = fase === "indo";

  function avancar() {
    if (indice + 1 >= ordem.length) {
      setOrdem(embaralhar(DICAS_CARRINHO));
      setIndice(0);
    } else {
      setIndice(indice + 1);
    }
  }

  function depois(ms: number, fn: () => void) {
    timers.current.push(window.setTimeout(fn, ms));
  }

  // Dirige pela curva: de t0 até t1 em `duracao` ms, quadro a quadro.
  function dirigir(g: Geometria, de: number, ate: number, duracao: number, aoChegar: () => void) {
    const comeco = performance.now();
    const passo = (agora: number) => {
      const bruto = limitar((agora - comeco) / duracao, 0, 1);
      const t = de + (ate - de) * suavizar(bruto);
      const { p, angulo } = pontoNoTrajeto(g, t);
      const balanco = Math.sin(bruto * Math.PI * 14) * 1.6 * (1 - bruto);
      setPose({
        dx: p.x - g.inicio.x,
        dy: p.y - g.inicio.y + balanco,
        // Inclina só um pouquinho seguindo o trajeto.
        rot: limitar(angulo, -12, 8) * 0.7,
        escala: 1 + 0.55 * t,
        opacidade: 1,
      });
      if (bruto < 1) {
        quadro.current = requestAnimationFrame(passo);
      } else {
        aoChegar();
      }
    };
    quadro.current = requestAnimationFrame(passo);
  }

  function abrir() {
    if (aberto && fase === "atras") { proximaDica(); return; } // dica aberta: só troca
    if (dirigindo) return; // já está dirigindo: não sobrepõe outra dica
    if (jaAbriu) avancar();
    setJaAbriu(true);
    tocarBibi();

    const semMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rect = botaoRef.current?.getBoundingClientRect();
    if (semMovimento || !rect) {
      setAberto(true);
      setTrocaDica((n) => n + 1);
      setVisivel(false);
      return;
    }

    const inicio = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    inicioRef.current = inicio;
    const fim = { x: window.innerWidth / 2, y: window.innerHeight * 0.8 };
    const g: Geometria = {
      inicio,
      // Controle baixo e adiantado: trajeto deitado, sai do canto,
      // faz a curva suave e chega reto no meio.
      controle: {
        x: inicio.x + (fim.x - inicio.x) * 0.35,
        y: fim.y + window.innerHeight * 0.07,
      },
      fim,
      largura: window.innerWidth,
      altura: window.innerHeight,
    };
    setGeometria(g);
    setPose(POSE_PARADO);
    depois(180, () => {
      setFase("indo");
      dirigir(g, 0, 1, 1500, () => {
        // Solta a dica: o cartão sobe a partir dele e, ao mesmo
        // tempo, o carrinho entra ATRÁS do cartão (z abaixo do
        // cartão, subindo para o centro dele). Ele não some do
        // nada: vai sendo tampado pelo cartão que sobe.
        setFase("atras");
        setAberto(true);
        setTrocaDica((n) => n + 1);
        // A posição atrás do cartão (espiando por cima) é
        // ajustada no efeito abaixo, medindo o cartão de verdade.
        // Ele FICA lá enquanto a dica estiver aberta.
      });
    });
  }

  useEffect(() => {
    const abrirDoMenu = () => abrir();
    window.addEventListener("nexia:carrinho-dicas:abrir", abrirDoMenu);
    return () => window.removeEventListener("nexia:carrinho-dicas:abrir", abrirDoMenu);
  });

  useEffect(
    () => () => {
      timers.current.forEach((t) => window.clearTimeout(t));
      cancelAnimationFrame(quadro.current);
    },
    [],
  );

  // Com a dica aberta, estaciona atrás do cartão espiando por
  // cima dele (centro do carrinho na borda de cima do cartão).
  useEffect(() => {
    if (!aberto || fase !== "atras" || fechando) return;
    const id = requestAnimationFrame(() => {
      const cartao = cartaoRef.current?.getBoundingClientRect();
      const inicio = inicioRef.current;
      if (!cartao || !inicio) return;
      setPose({
        dx: cartao.left + cartao.width / 2 - inicio.x,
        dy: cartao.top - 16 - inicio.y,
        rot: 0,
        escala: 1.15,
        opacidade: 1,
      });
    });
    return () => cancelAnimationFrame(id);
  }, [aberto, fase, fechando, trocaDica]);

  function fechar() {
    if (fechando) return;
    const semMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (semMovimento) {
      setAberto(false);
      setPose(POSE_PARADO);
      setFase("parado");
      setVisivel(true);
      return;
    }
    // Cartão e carrinho descem JUNTOS e somem; só então o
    // carrinho reaparece no canto, suave (fade + sobe).
    setFechando(true);
    setPose((atual) => ({ ...atual, dy: atual.dy + 90, opacidade: 0 }));
    depois(330, () => {
      setAberto(false);
      setFechando(false);
      setPose(POSE_PARADO);
      setFase("parado");
      setGeometria(null);
      setVisivel(true);
      setReaparece((n) => n + 1);
    });
  }

  function proximaDica() {
    if (fechando) return;
    avancar();
    setTrocaDica((n) => n + 1); // cartão novo sobe de novo, um por vez
  }


  return (
    <>
      <style>{`
        @keyframes dica-sobe {
          0% { opacity: 0; transform: translateY(90px) scale(0.75); }
          60% { opacity: 1; transform: translateY(-8px) scale(1.02); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes dica-desce {
          0% { opacity: 1; transform: translateY(0) scale(1); }
          100% { opacity: 0; transform: translateY(90px) scale(0.85); }
        }
        @keyframes carrinho-reaparece {
          0% { opacity: 0; transform: translateY(18px) scale(0.65); }
          70% { opacity: 1; transform: translateY(-2px) scale(1.03); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes roda-gira {
          from { transform: translateX(-50%) rotate(0deg); }
          to { transform: translateX(-50%) rotate(360deg); }
        }
        .dica-sobe { animation: dica-sobe 0.55s cubic-bezier(0.22, 1.4, 0.36, 1) both; transform-origin: bottom center; }
        .roda-girando { animation: roda-gira 0.42s linear infinite; }
        .dica-desce { animation: dica-desce 0.33s ease-in both; transform-origin: bottom center; }
        .carrinho-reaparece { animation: carrinho-reaparece 0.55s cubic-bezier(0.22, 1, 0.36, 1) both; }
      `}</style>

      {/* Carrinho flutuante — canto inferior esquerdo; dirige até o meio */}
      <button
        key={reaparece}
        ref={botaoRef}
        type="button"
        onClick={abrir}
        disabled={dirigindo || !visivel}
        aria-hidden={!visivel}
        tabIndex={visivel ? undefined : -1}
        style={{
          transform: `translate(${pose.dx}px, ${pose.dy}px) rotate(${pose.rot}deg) scale(${pose.escala})`,
          opacity: visivel ? pose.opacidade : 0,
          pointerEvents: visivel ? undefined : "none",
          transition: fechando
            ? "transform 0.33s ease-in, opacity 0.33s ease-in"
            : fase === "atras"
              ? "transform 0.7s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.3s ease"
              : undefined,
        }}
        className={`fixed bottom-24 left-3 lg:bottom-6 lg:left-6 flex h-20 w-24 items-end justify-center cursor-pointer ${
          fase === "indo"
            ? "z-[70]"
            : fase === "atras"
              ? "z-[58]"
              : "z-30 transition-transform hover:scale-105 active:scale-95"
        } ${reaparece > 0 && fase === "parado" ? "carrinho-reaparece" : ""}`}
        title="Carrinho de Dicas — toque para aprender uma dica da prova"
        aria-label="Carrinho de Dicas — toque para aprender uma dica da prova"
      >
        {imagemOk ? (
          <span
            className="relative block w-full"
            style={{
              aspectRatio: "640 / 414",
            }}
          >
            <img
              src={MASCOTE_CARRINHO}
              alt="Carrinho de Dicas"
              className="h-full w-full object-contain drop-shadow-[0_10px_16px_rgba(219,39,119,0.35)]"
              onError={() => setImagemOk(false)}
              draggable={false}
            />
            <Roda left="36.3%" top="82%" width="9.5%" height="26%" girando={rodasGirando} reverso={false} />
            <Roda left="14.1%" top="68%" width="6.6%" height="20%" girando={rodasGirando} reverso={false} />
          </span>
        ) : (
          <span className="flex h-16 w-16">
            <CarrinhoFallback />
          </span>
        )}
        <span className="absolute top-0 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-pink-500 text-white shadow ring-2 ring-white">
          <Lightbulb className="h-3.5 w-3.5" />
        </span>
      </button>

      {/* Cartão da dica — sobe a partir do carrinho, um por vez */}
      {aberto && (
        <>
          <button
            type="button"
            aria-label="Fechar"
            onClick={fechar}
            className={`fixed inset-0 z-[55] bg-black/60 backdrop-blur-[2px] cursor-pointer transition-opacity duration-300 ${
              fechando ? "opacity-0" : "opacity-100"
            }`}
          />
          <div
            className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center p-4 pb-40 sm:pb-4"
            role="dialog"
            aria-modal="true"
            aria-label="Dica da prova"
          >
          <div
            key={trocaDica}
            ref={cartaoRef}
            className={`${fechando ? "dica-desce" : "dica-sobe"} pointer-events-auto relative w-full max-w-md rounded-3xl bg-card text-card-foreground border-2 border-pink-400/50 shadow-[0_24px_60px_rgba(219,39,119,0.35)] p-5 sm:p-6`}
          >
            <button
              type="button"
              onClick={fechar}
              className="absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-muted text-muted-foreground hover:bg-muted/70 cursor-pointer"
              aria-label="Fechar dica"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2 pr-10">
              <span className="flex h-11 w-14 shrink-0 items-center justify-center">
                {imagemOk ? (
                  <img
                    src={MASCOTE_CARRINHO}
                    alt=""
                    className="w-full object-contain"
                    onError={() => setImagemOk(false)}
                  />
                ) : (
                  <Car className="h-5 w-5 text-pink-500" />
                )}
              </span>
              <p className="text-sm font-bold leading-tight">Carrinho de Dicas</p>
              <span
                className={`ml-auto shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${CORES_TIPO[dica.tipo]}`}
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
        </>
      )}
    </>
  );
}
