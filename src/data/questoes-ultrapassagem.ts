/* Questao nova (2026-12-31): facilitar a ultrapassagem.
 * Fato conferido no CTB; enunciado e explicação escritos do zero,
 * explicacao propria. Etiqueta explícita (portão
 * 2026-12-24). Dos 7 posts inventariados, só esta entra: placas e
 * PPD já existem no banco (mesmo fato) e as 3 de raciocínio lógico
 * ficam em quarentena — não são conteúdo do simulado teórico nem
 * do psicotécnico atual (MIG/Rotas). */
import type { Question } from "./questions";

export const QUESTOES_ULTRAPASSAGEM: Question[] = [
  {
    id: "facilitar_ultrapassagem_obrigacao_01",
    category: "legislacao",
    subtema: "normas-circulacao",
    variante: "ultrapassagem-facilitar",
    temas: ["ultrapassagem"],
    group: "facilitar-ultrapassagem-obrigacao",
    statement:
      "Facilitar a ultrapassagem de outro veículo, quando solicitado, é:",
    options: [
      "só um gesto de cortesia entre condutores",
      "um dever previsto nas normas de circulação",
      "um favor opcional de quem vai mais devagar",
      "uma gentileza exigida só nas rodovias federais",
    ],
    correctIndex: 1,
    explanation:
      "Não é favor: o CTB manda quem vai ser ultrapassado facilitar a manobra, e deixar de dar passagem pela esquerda, quando solicitado, é infração média.",
    detailedExplanation:
      "💡 Primeiro, vamos entender a palavra facilitar: aqui é não atrapalhar quem está passando — quem está na esquerda vai para a direita sem acelerar, e quem está nas outras faixas se mantém nelas sem acelerar.\n🚗 Agora que entendemos, imagina o seguinte: o carro de trás pede passagem e você acelera junto ou segura a esquerda; a manobra demora, o risco cresce e ainda vira infração média.\n🧠 Macete Fora da Caixinha: facilitar ultrapassagem é dever, não favor.",
    legalBase: "CTB, art. 30 e art. 198 (infração média)",
    commonMistake:
      "Achar que é só educação/cortesia — a pegadinha é justamente a palavra cortesia.",
    tip: "Pediu passagem pela esquerda: facilita, sem acelerar.",
    incidence: "alta",
    trap: true,
    difficulty: 2,
  },
];
