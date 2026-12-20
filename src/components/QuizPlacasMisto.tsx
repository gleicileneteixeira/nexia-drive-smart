import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Flame,
  Gamepad2,
  Trophy,
  X,
} from "lucide-react";
import { ImagemPlacaSemNome, ehPlacaSemNome } from "@/components/ImagemPlacaSemNome";
import { Placa } from "@/components/Placa";
import { PlacaAlternativaImagem } from "@/components/PlacaAlternativaImagem";
import {
  ehQuatroPlacas,
  getQuestionBank,
  loadQuestionOverrides,
  sortearRodadaPlacas,
  type ModoQuizPlacas,
  type Question,
} from "@/data/questions";

// Quiz de placas (separado de Placas, banco único), três modos de 15:
// "quatro" = só 4 placas A-D; "uma" = só 1 placa grande com alternativas
// em texto; "misto" = 7 de 4 placas + 4 de 1 placa + 4 de placa sem
// imagem em texto. Sem repetir placa/fato na rodada. Nome da placa não
// aparece antes de responder (tarja na cor da placa quando a imagem tem
// nome embaixo); depois revela nome/código e explicação. Feedback,
// sequência, placar e revisão das erradas nos três modos. Sem som.
// Acesso: rota /placas atrás do GateAcesso "simulado" (quem tem
// simulador acessa; material/Feed segue gated).

const ROTULO_MODO: Record<ModoQuizPlacas, string> = {
  quatro: "Quiz 4 placas",
  uma: "Quiz 1 placa",
  misto: "Quiz misto",
};

const TAMANHO_RODADA = 15;
const LETRAS = ["A", "B", "C", "D"] as const;

interface Resposta {
  questao: Question;
  escolha: number;
}

export function QuizPlacasMisto({
  onSair,
  modo = "misto",
}: {
  onSair: () => void;
  modo?: ModoQuizPlacas;
}) {
  const [rodada, setRodada] = useState<Question[]>(() =>
    sortearRodadaPlacas(modo, getQuestionBank(), TAMANHO_RODADA),
  );
  const [idx, setIdx] = useState(0);
  const [escolha, setEscolha] = useState<number | null>(null);
  const [respostas, setRespostas] = useState<Resposta[]>([]);
  const [sequencia, setSequencia] = useState(0);
  const [maiorSequencia, setMaiorSequencia] = useState(0);
  const [fim, setFim] = useState(false);

  // Overrides do Supabase podem desligar/corrigir questão: recarrega a
  // rodada uma vez ao abrir, antes de qualquer resposta.
  useEffect(() => {
    let vivo = true;
    loadQuestionOverrides()
      .then(() => {
        if (vivo) {
          setRodada(sortearRodadaPlacas(modo, getQuestionBank(), TAMANHO_RODADA));
        }
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [modo]);

  const acertos = useMemo(
    () => respostas.filter((r) => r.escolha === r.questao.correctIndex).length,
    [respostas],
  );
  const erradas = useMemo(
    () => respostas.filter((r) => r.escolha !== r.questao.correctIndex),
    [respostas],
  );

  if (!rodada.length) {
    return (
      <div className="glass rounded-3xl p-8 text-center text-muted-foreground">
        Nenhuma questão de placas disponível nesta rodada.
      </div>
    );
  }

  const q = rodada[Math.min(idx, rodada.length - 1)];
  const respondeu = escolha !== null;
  const acertou = respondeu && escolha === q.correctIndex;
  const quatro = ehQuatroPlacas(q);

  function responder(i: number) {
    if (respondeu || fim) return;
    setEscolha(i);
    setRespostas((r) => [...r, { questao: q, escolha: i }]);
    if (i === q.correctIndex) {
      const nova = sequencia + 1;
      setSequencia(nova);
      setMaiorSequencia((m) => Math.max(m, nova));
    } else {
      setSequencia(0);
    }
  }

  function proxima() {
    if (idx + 1 >= rodada.length) {
      setFim(true);
    } else {
      setIdx(idx + 1);
      setEscolha(null);
    }
  }

  function jogarDeNovo() {
    setRodada(sortearRodadaPlacas(modo, getQuestionBank(), TAMANHO_RODADA));
    setIdx(0);
    setEscolha(null);
    setRespostas([]);
    setSequencia(0);
    setMaiorSequencia(0);
    setFim(false);
  }

  if (fim) {
    const pct = Math.round((acertos / rodada.length) * 100);
    return (
      <div className="glass rounded-3xl p-5 md:p-8">
        <div className="text-center">
          <Trophy className="mx-auto h-12 w-12 text-amber-400" />
          <h2 className="mt-2 text-2xl md:text-3xl font-display font-bold">
            {acertos} de {rodada.length} certas ({pct}%)
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Maior sequência: {maiorSequencia} acerto{maiorSequencia === 1 ? "" : "s"} seguidos
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={jogarDeNovo}
              className="rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground cursor-pointer"
            >
              Jogar de novo
            </button>
            <button
              type="button"
              onClick={onSair}
              className="rounded-full border border-border px-5 py-2.5 text-sm font-bold cursor-pointer"
            >
              Voltar às placas
            </button>
          </div>
        </div>

        {erradas.length > 0 && (
          <div className="mt-8">
            <h3 className="text-base font-bold flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive" />
              Revisão das que você errou ({erradas.length})
            </h3>
            <div className="mt-3 space-y-3">
              {erradas.map((r) => (
                <div
                  key={r.questao.id}
                  className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4"
                >
                  <p className="text-sm font-semibold">{r.questao.statement}</p>
                  <div className="mt-2 flex items-center gap-3">
                    {ehQuatroPlacas(r.questao) &&
                    r.questao.option_images?.[r.questao.correctIndex] ? (
                      <span className="block h-16 w-16 shrink-0 rounded-lg bg-white p-1">
                        <PlacaAlternativaImagem
                          src={r.questao.option_images[r.questao.correctIndex] as string}
                          alt={r.questao.options[r.questao.correctIndex]}
                          tarja={r.questao.option_tarjas?.[r.questao.correctIndex]}
                        />
                      </span>
                    ) : (r.questao.image_url ?? r.questao.imagem_revisao_url) ? (
                      <span className="block h-16 w-16 shrink-0 rounded-lg bg-white p-1">
                        {ehPlacaSemNome((r.questao.image_url ?? r.questao.imagem_revisao_url)!) ? (
                          <ImagemPlacaSemNome
                            src={(r.questao.image_url ?? r.questao.imagem_revisao_url)!}
                            alt={r.questao.options[r.questao.correctIndex]}
                            className="h-14 w-14 object-contain"
                          />
                        ) : (
                          <PlacaAlternativaImagem
                            src={(r.questao.image_url ?? r.questao.imagem_revisao_url)!}
                            alt={r.questao.options[r.questao.correctIndex]}
                          />
                        )}
                      </span>
                    ) : null}
                    <div className="text-sm">
                      <p>
                        <span className="font-semibold text-destructive">Você marcou: </span>
                        {LETRAS[r.escolha]}) {r.questao.options[r.escolha]}
                      </p>
                      <p>
                        <span className="font-semibold text-success">Certa: </span>
                        {LETRAS[r.questao.correctIndex]}){" "}
                        {r.questao.options[r.questao.correctIndex]}
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-foreground/90">
                    {r.questao.explanation}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="glass rounded-3xl p-4 md:p-7">
      {/* Placar da rodada */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
        <span className="inline-flex items-center gap-1.5">
          <Gamepad2 className="h-4 w-4 text-primary-glow" />
          {ROTULO_MODO[modo]} · Placa {idx + 1} de {rodada.length}
        </span>
        <span className="inline-flex items-center gap-3">
          {sequencia >= 2 && (
            <span className="inline-flex items-center gap-1 text-orange-500">
              <Flame className="h-4 w-4" /> {sequencia} seguidas
            </span>
          )}
          <span className="text-success">{acertos} certa{acertos === 1 ? "" : "s"}</span>
        </span>
      </div>
      <div className="mt-2 h-2 rounded-full bg-muted overflow-hidden">
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${((idx + (respondeu ? 1 : 0)) / rodada.length) * 100}%` }}
        />
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={q.id}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }}
          transition={{ duration: 0.18 }}
        >
          <h2 className="mt-4 text-lg md:text-xl font-bold leading-snug">{q.statement}</h2>

          {quatro ? (
            /* 4 placas A-D: lado a lado no computador, 2x2 no celular */
            <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3">
              {q.options.map((rotulo, i) => {
                const img = q.option_images?.[i];
                const tarja = q.option_tarjas?.[i];
                const estado = !respondeu
                  ? "border-border hover:border-pink-400"
                  : i === q.correctIndex
                    ? "border-success ring-2 ring-success/50"
                    : i === escolha
                      ? "border-destructive ring-2 ring-destructive/50"
                      : "border-border opacity-70";
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={respondeu}
                    onClick={() => responder(i)}
                    aria-label={`Placa da alternativa ${LETRAS[i]}`}
                    className={`relative rounded-2xl border-2 bg-white p-2 text-center transition cursor-pointer disabled:cursor-default ${estado}`}
                  >
                    <span className="absolute -left-1 -top-1 z-10 flex h-7 w-7 items-center justify-center rounded-lg bg-pink-600 text-sm font-black text-white ring-2 ring-white">
                      {LETRAS[i]}
                    </span>
                    {img && (
                      <PlacaAlternativaImagem
                        src={img}
                        tarja={tarja}
                        alt={`Placa da alternativa ${LETRAS[i]}`}
                      />
                    )}
                    {respondeu && (
                      <span className="mt-1 block text-xs font-bold leading-tight text-slate-800">
                        {rotulo}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              {/* 1 placa com alternativas em texto, ou placa sem imagem */}
              {(q.image_url || q.placa) && (
                <div className="mt-4 flex justify-center">
                  {/* 1 placa grande: caixa quadrada fixa + escala dinâmica
                      por formato (mesma do 4 placas) — nunca corta. */}
                  <div className="w-52 max-w-[70vw] rounded-2xl bg-white p-2 md:w-64">
                    {q.image_url ? (
                      ehPlacaSemNome(q.image_url) ? (
                        <span className="block aspect-square w-full p-[4%]">
                          <ImagemPlacaSemNome
                            src={q.image_url}
                            alt="placa de trânsito"
                            preencher
                          />
                        </span>
                      ) : (
                        <PlacaAlternativaImagem src={q.image_url} alt="placa de trânsito" />
                      )
                    ) : q.placa ? (
                      <span className="flex aspect-square w-full items-center justify-center">
                        <Placa id={q.placa as never} size={200} />
                      </span>
                    ) : null}
                  </div>
                </div>
              )}
              <div className="mt-4 space-y-2.5">
                {q.options.map((opt, i) => {
                  const estado = !respondeu
                    ? "border-border hover:border-pink-400"
                    : i === q.correctIndex
                      ? "border-success bg-success/10"
                      : i === escolha
                        ? "border-destructive bg-destructive/10"
                        : "border-border opacity-70";
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={respondeu}
                      onClick={() => responder(i)}
                      className={`flex w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left text-[15px] font-semibold leading-snug transition cursor-pointer disabled:cursor-default ${estado}`}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-pink-600 text-sm font-black text-white">
                        {LETRAS[i]}
                      </span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {respondeu && (
            <div
              className={`mt-4 rounded-2xl border p-4 ${
                acertou
                  ? "border-success/40 bg-success/10"
                  : "border-destructive/40 bg-destructive/10"
              }`}
            >
              <p className="flex items-center gap-2 font-black">
                {acertou ? (
                  <>
                    <Check className="h-5 w-5 text-success" /> Acertou!
                  </>
                ) : (
                  <>
                    <X className="h-5 w-5 text-destructive" /> Não foi dessa vez — a certa é a{" "}
                    {LETRAS[q.correctIndex]}) {q.options[q.correctIndex]}
                  </>
                )}
              </p>
              {q.imagem_revisao_url && (
                <span className="mt-2 block h-20 w-20 rounded-lg bg-white p-1">
                  <PlacaAlternativaImagem src={q.imagem_revisao_url} alt={q.options[q.correctIndex]} />
                </span>
              )}
              <p className="mt-1 text-sm leading-relaxed">{q.explanation}</p>
              <button
                type="button"
                onClick={proxima}
                className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground cursor-pointer"
              >
                {idx + 1 >= rodada.length ? "Ver resultado" : "Próxima placa"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
