// Pré-teste por link: rota não listada em nenhum menu, aba ou tela do app.
// O link é gerado na aba Pré-teste do admin e vale 24 horas
// (src/lib/pre-teste.server.ts). O link fixo antigo não funciona mais.

/** Quantas questões cada tentativa sorteia do banco de 91 do pré-teste. */
export const PRE_TESTE_TOTAL = 30;
/** Mínimo de acertos para passar, como na prova oficial. */
export const PRE_TESTE_PASS_SCORE = 20;

export interface PreTesteWrongItem {
  statement: string;
  correct: string;
}

/**
 * Monta as partes da mensagem de resultado enviada no WhatsApp de quem fez
 * o pré-teste. A primeira parte sempre começa com "Segue o resultado do seu
 * pré-teste...". As erradas vão em blocos de até 3 por mensagem, para nenhuma
 * estourar o limite do WhatsApp.
 */
export function buildPreTesteResultParts(args: {
  name: string;
  score: number;
  total: number;
  wrong: PreTesteWrongItem[];
}): string[] {
  const { name, score, total, wrong } = args;
  const passed = score >= PRE_TESTE_PASS_SCORE;
  const first = passed
    ? `Segue o resultado do seu pré-teste na CNH Fora da Caixinha! 🚗\n\nOlá, ${name}!\n\n✅ Você acertou ${score} de ${total} questões.\n🎉 Você PASSOU! (mínimo ${PRE_TESTE_PASS_SCORE} acertos para passar.)`
    : `Segue o resultado do seu pré-teste na CNH Fora da Caixinha! 🚗\n\nOlá, ${name}!\n\n✅ Você acertou ${score} de ${total} questões.\n❌ Você não passou desta vez — faltaram ${PRE_TESTE_PASS_SCORE - score} acertos. Continue treinando!`;
  const parts = [first];
  if (wrong.length === 0) {
    parts.push("🎉 Perfeito! Você não errou nenhuma questão.");
    return parts;
  }
  parts.push(`❌ Questões que você errou (${wrong.length}):`);
  for (let i = 0; i < wrong.length; i += 3) {
    const chunk = wrong.slice(i, i + 3);
    parts.push(
      chunk
        .map((w, j) => `${i + j + 1}. ${w.statement}\n✅ Resposta certa: ${w.correct}`)
        .join("\n\n"),
    );
  }
  return parts;
}
