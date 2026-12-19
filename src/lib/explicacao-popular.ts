// Explicação em linguagem popular (pedido dela, 2026-12-17 21:15):
// professora paciente, leitura fluida. Termo difícil do CTB continua na
// explicação (a prova usa a palavra difícil), mas na primeira vez que ele
// aparece entra, entre parênteses, o que ele quer dizer em linguagem do
// dia a dia. E toda explicação ganha uma comparação com coisa do dia a
// dia, para a pessoa entender e guardar na memória.
//
// Isto é só a forma de MOSTRAR a explicação: enunciado, alternativas e
// gabarito não são alterados.

type Termo = { chave: string; padrao: string; querDizer: string };

// Do mais comprido para o mais curto na hora de casar (ex.: "guia de
// calçada rebaixada" antes de "guia de calçada").
const TERMOS: Termo[] = [
  { chave: "guia-rebaixada", padrao: "guia de calçada \\(meio-fio\\) rebaixada|guia de calçada rebaixada|guia rebaixada", querDizer: "aquele pedaço baixinho do meio-fio, na entrada da garagem" },
  { chave: "guia-calcada", padrao: "guia de calçada \\(meio-fio\\)|guia de calçada|guia da calçada", querDizer: "o meio-fio, a beirinha da calçada" },
  { chave: "pista-rolamento", padrao: "pista de rolamento", querDizer: "a parte da rua ou da rodovia onde os carros andam" },
  { chave: "faixa-rolamento", padrao: "faixas? de rolamento", querDizer: "cada corredor da pista, um do ladinho do outro" },
  { chave: "sinalizacao-horizontal", padrao: "sinalização horizontal", querDizer: "a pintura no chão" },
  { chave: "sinalizacao-vertical", padrao: "sinalização vertical", querDizer: "as placas" },
  { chave: "marca-canalizacao", padrao: "marcas? de canalização", querDizer: "a pintura no chão que organiza para onde cada um deve ir" },
  { chave: "medida-administrativa", padrao: "medida administrativa", querDizer: "o que o agente faz na hora, além da multa" },
  { chave: "remocao", padrao: "remoção do veículo", querDizer: "o guincho leva o veículo para o pátio" },
  { chave: "retencao", padrao: "retenção do veículo", querDizer: "o veículo fica parado no local até resolver o problema" },
  { chave: "suspensao", padrao: "suspensão do direito de dirigir", querDizer: "ficar um tempo proibido de dirigir" },
  { chave: "distancia-seguimento", padrao: "distância de seguimento", querDizer: "o espaço que você deixa do carro da frente" },
  { chave: "distancia-reacao", padrao: "distância de reação", querDizer: "o quanto o carro ainda anda enquanto você percebe o perigo e pisa no freio" },
  { chave: "distancia-frenagem", padrao: "distância de frenagem", querDizer: "o quanto o carro anda depois que você pisa no freio, até parar" },
  { chave: "distancia-parada", padrao: "distância de parada", querDizer: "reação mais frenagem: do susto até o carro parar de vez" },
  { chave: "passagem-nivel", padrao: "passagem de nível", querDizer: "onde a rua cruza a linha do trem" },
  { chave: "canteiro-central", padrao: "canteiro central", querDizer: "aquela faixa no meio que separa um sentido do outro" },
  { chave: "transposicao", padrao: "transposição de faixa|transposição", querDizer: "trocar de faixa" },
  { chave: "orgao-normativo", padrao: "órgãos? normativos?", querDizer: "quem cria a regra" },
  { chave: "orgao-executivo", padrao: "órgãos? executivos?( de trânsito)?", querDizer: "quem cumpre e fiscaliza a regra na rua" },
  { chave: "aptidao", padrao: "exame de aptidão física e mental|aptidão física e mental", querDizer: "o exame médico da CNH" },
  { chave: "avaliacao-psicologica", padrao: "avaliação psicológica", querDizer: "o exame com o psicólogo" },
  { chave: "veiculo-automotor", padrao: "veículos? automotores?", querDizer: "veículo com motor" },
  { chave: "veiculo-passeio", padrao: "veículo de passeio", querDizer: "o carro comum, de levar pessoas" },
  { chave: "via-transito-rapido", padrao: "via de trânsito rápido", querDizer: "via grande, sem cruzamento e sem semáforo" },
  { chave: "via-arterial", padrao: "via arterial", querDizer: "avenida grande, que liga os bairros" },
  { chave: "via-coletora", padrao: "via coletora", querDizer: "rua que recolhe o trânsito dos bairros e leva para a avenida" },
  { chave: "via-local", padrao: "via local", querDizer: "a ruazinha do bairro, de pouco movimento" },
  { chave: "ponto-cego", padrao: "pontos? cegos?", querDizer: "o pedaço que o espelho não mostra" },
  { chave: "advertencia-escrito", padrao: "advertência por escrito", querDizer: "um aviso oficial no lugar da multa" },
  { chave: "acostamento", padrao: "acostamento", querDizer: "a faixa da beirinha, só para emergência" },
  { chave: "intersecao", padrao: "intersecç(ão|ões)|interseç(ão|ões)", querDizer: "o cruzamento, onde as vias se encontram" },
  { chave: "conversao", padrao: "convers(ão|ões)", querDizer: "virar para outra rua ou direção" },
  { chave: "ultrapassagem", padrao: "ultrapassagem", querDizer: "passar outro veículo que vai no mesmo sentido que você" },
  { chave: "preferencia", padrao: "preferência", querDizer: "quem pode passar primeiro" },
  { chave: "eixo", padrao: "eixo", querDizer: "a linha do meio da via, que separa os sentidos" },
  { chave: "adjacente", padrao: "adjacentes?", querDizer: "do ladinho, a vizinha" },
  { chave: "perpendicular", padrao: "perpendicular(es)?", querDizer: "cruzando em forma de cruz" },
  { chave: "transversal", padrao: "transversa(l|is)", querDizer: "que atravessa, que cruza a sua via" },
  { chave: "longitudinal", padrao: "longitudina(l|is)", querDizer: "de comprido, no sentido em que a via anda" },
  { chave: "paralelo", padrao: "paralel(a|as|o|os)", querDizer: "lado a lado, sem se cruzar, igual trilho de trem" },
  { chave: "aclive", padrao: "aclive", querDizer: "subida" },
  { chave: "declive", padrao: "declive", querDizer: "descida" },
  { chave: "bordo", padrao: "bordo", querDizer: "a beira" },
  { chave: "lindeiro", padrao: "lindeiros?", querDizer: "quem mora ou tem imóvel do lado da via" },
  { chave: "ciclovia", padrao: "ciclovia", querDizer: "caminho separado, só para bicicleta" },
  { chave: "ciclofaixa", padrao: "ciclofaixa", querDizer: "a faixa pintada na rua para a bicicleta" },
  { chave: "ciclomotor", padrao: "ciclomotor(es)?", querDizer: "a motinha fraquinha, de até 50 cilindradas" },
  { chave: "infracao", padrao: "infraç(ão|ões)", querDizer: "desrespeito a uma regra de trânsito" },
  { chave: "penalidade", padrao: "penalidade", querDizer: "a punição prevista na lei" },
  { chave: "autuacao", padrao: "autuação", querDizer: "o registro oficial da infração, o papel da multa" },
  { chave: "cassacao", padrao: "cassação", querDizer: "perder a CNH e só poder tirar de novo depois do prazo da lei" },
  { chave: "reincidencia", padrao: "reincidência", querDizer: "cometer a mesma infração de novo dentro do prazo" },
  { chave: "reciclagem", padrao: "curso de reciclagem|reciclagem", querDizer: "o curso para poder voltar a dirigir" },
  { chave: "multiplicador", padrao: "multiplicador", querDizer: "o número que multiplica o valor da multa" },
  { chave: "sinistro", padrao: "sinistro", querDizer: "acidente de trânsito" },
  { chave: "derrapagem", padrao: "derrapagem", querDizer: "o carro desliza e perde o rumo" },
  { chave: "aquaplanagem", padrao: "aquaplanagem", querDizer: "o pneu desliza sobre a água e perde o contato com o chão" },
  { chave: "tracao", padrao: "tração", querDizer: "a força que faz as rodas empurrarem o carro" },
  { chave: "embreagem", padrao: "embreagem", querDizer: "o pedal que separa o motor das marchas para você trocar de marcha" },
  { chave: "arrefecimento", padrao: "arrefecimento", querDizer: "o sistema que esfria o motor" },
  { chave: "catalisador", padrao: "catalisador", querDizer: "a peça do escapamento que limpa os gases" },
  { chave: "lotacao", padrao: "lotação", querDizer: "quantas pessoas cabem" },
  { chave: "credencial", padrao: "credencial", querDizer: "o cartãozinho de autorização que fica no painel" },
  { chave: "rotatoria", padrao: "rotatória", querDizer: "aquele círculo onde os carros giram para trocar de rua" },
  // Siglas: a prova cobra a sigla, então ela fica — com o nome por extenso do lado.
  { chave: "pbt", padrao: "PBT", querDizer: "peso bruto total, o peso máximo do veículo já carregado" },
  { chave: "ear", padrao: "EAR", querDizer: "exercício de atividade remunerada, dirigir trabalhando e ganhando dinheiro" },
  { chave: "ppd", padrao: "PPD", querDizer: "permissão para dirigir, a sua primeira habilitação, que vale por 1 ano" },
  { chave: "cnh", padrao: "CNH", querDizer: "carteira nacional de habilitação, a sua carteira de motorista" },
  { chave: "ctb", padrao: "CTB", querDizer: "código de trânsito brasileiro, o livro de regras do trânsito" },
  { chave: "contran", padrao: "CONTRAN", querDizer: "conselho nacional de trânsito, quem cria as regras" },
  { chave: "senatran", padrao: "SENATRAN", querDizer: "secretaria nacional de trânsito, o órgão nacional que organiza o trânsito" },
  { chave: "detran", padrao: "DETRAN", querDizer: "departamento estadual de trânsito, onde você tira a CNH no seu estado" },
  { chave: "snt", padrao: "SNT", querDizer: "sistema nacional de trânsito, o conjunto de todos os órgãos do trânsito" },
  { chave: "jari", padrao: "JARI", querDizer: "a junta que julga o recurso de multa" },
  { chave: "renach", padrao: "RENACH", querDizer: "o registro nacional da sua habilitação" },
  { chave: "renavam", padrao: "RENAVAM", querDizer: "o registro nacional do veículo" },
  { chave: "conama", padrao: "CONAMA", querDizer: "conselho nacional do meio ambiente" },
];

const SIGLAS = new Set(["pbt", "ear", "ppd", "cnh", "ctb", "contran", "senatran", "detran", "snt", "jari", "renach", "renavam", "conama"]);

/**
 * Devolve o texto com o significado entre parênteses na primeira vez que
 * cada termo difícil aparece. Se o texto já explica entre parênteses logo
 * depois do termo, não repete.
 */
export function explicacaoPopular(texto: string | null | undefined): string {
  if (!texto) return "";
  const limpo = texto.replace(/\s+/g, " ").trim();
  type Achado = { inicio: number; fim: number; chave: string; querDizer: string };
  const achados: Achado[] = [];
  for (const termo of TERMOS) {
    const flags = SIGLAS.has(termo.chave) ? "g" : "gi";
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${termo.padrao})(?![\\p{L}\\p{N}])`, flags + "u");
    let m: RegExpExecArray | null;
    while ((m = re.exec(limpo)) !== null) {
      achados.push({ inicio: m.index, fim: m.index + m[0].length, chave: termo.chave, querDizer: termo.querDizer });
      if (m[0].length === 0) re.lastIndex++;
    }
  }
  // Na ordem em que aparecem; em empate, o trecho mais comprido ganha.
  achados.sort((a, b) => a.inicio - b.inicio || b.fim - b.inicio - (a.fim - a.inicio));
  const usados = new Set<string>();
  let saida = "";
  let cursor = 0;
  for (const achado of achados) {
    if (achado.inicio < cursor) continue; // dentro de um termo já explicado
    if (usados.has(achado.chave)) continue; // só na primeira vez
    const depois = limpo.slice(achado.fim, achado.fim + 3);
    const antes = limpo.slice(Math.max(0, achado.inicio - 2), achado.inicio);
    usados.add(achado.chave);
    if (depois.startsWith(" (") || antes.includes("(")) continue; // já explicado no texto
    saida += limpo.slice(cursor, achado.fim) + ` (quer dizer: ${achado.querDizer})`;
    cursor = achado.fim;
  }
  saida += limpo.slice(cursor);
  return saida;
}

/** Quebra a explicação em parágrafos curtos, para a leitura fluir. */
export function paragrafosPopulares(texto: string | null | undefined): string[] {
  const popular = explicacaoPopular(texto);
  if (!popular) return [];
  const frases = popular
    .split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú0-9“"✅])/)
    .map((f) => f.trim())
    .filter(Boolean);
  if (frases.length <= 2) return [popular];
  const paragrafos: string[] = [];
  for (let i = 0; i < frases.length; i += 2) {
    paragrafos.push(frases.slice(i, i + 2).join(" "));
  }
  return paragrafos;
}

type QuestaoMinima = {
  statement: string;
  explanation?: string | null;
  detailedExplanation?: string | null;
  category: string;
};

// Comparação com o dia a dia, pelo assunto da questão. A primeira que casar vence.
const ANALOGIAS: { quando: RegExp; pensaAssim: string }[] = [
  { quando: /guia.*rebaixada|entrada.*garagem|saída de veículos/i, pensaAssim: "É igual à porta da casa de alguém: você não estaciona bem na frente da porta, porque a pessoa precisa entrar e sair. A guia rebaixada é a “porta” do carro." },
  { quando: /rotatória/i, pensaAssim: "Pensa numa roda de conversa girando: quem já está girando na roda continua, e quem vai entrar espera a sua vez. Na rotatória é igual: quem já está dentro passa primeiro." },
  { quando: /linha férrea|passagem de nível|trem|VLT/i, pensaAssim: "O trem é igual a um caminhão gigante que não consegue desviar nem frear de repente: ele só anda no trilho. Por isso, quem espera é sempre o carro." },
  { quando: /faixa contínua|linha contínua/i, pensaAssim: "A linha contínua é igual a uma cerca baixinha no meio da pista: você enxerga o outro lado, mas não atravessa. A tracejada é a cerquinha com portão: por ela pode passar." },
  { quando: /aquaplanagem|pista molhada|chuva/i, pensaAssim: "É igual a andar de chinelo em piso molhado: o pé desliza e você não manda mais no passo. Com o pneu na água é a mesma coisa, por isso a gente tira o pé do acelerador devagarinho." },
  { quando: /derrapagem|derrapar/i, pensaAssim: "É igual a escorregar no sabão: quanto mais você se debate, mais escorrega. No carro, nada de frear de uma vez nem virar o volante com força." },
  { quando: /ponto cego/i, pensaAssim: "É igual a olhar pelo espelho do banheiro: sempre fica um cantinho que você não enxerga. Antes de trocar de faixa, vira a cabeça rapidinho para conferir esse cantinho." },
  { quando: /distância de seguimento|distância.*veículo da frente|distância de segurança/i, pensaAssim: "É igual à fila do mercado: se você fica colado na pessoa da frente, qualquer paradinha vira trombada. Deixa um espaço para ter tempo de parar." },
  { quando: /cinto de segurança/i, pensaAssim: "O cinto é igual ao abraço que segura a criança no colo: numa freada forte, é ele que impede o corpo de voar para a frente." },
  { quando: /celular/i, pensaAssim: "Olhar o celular dirigindo é igual a andar de olhos fechados por alguns passos: o carro continua andando, mas você não está vendo nada." },
  { quando: /álcool|bebida|embriaguez/i, pensaAssim: "Beber e dirigir é igual a tentar enfiar a linha na agulha com a mão tremendo: o olho enxerga, mas o corpo não obedece direito." },
  { quando: /acostamento/i, pensaAssim: "O acostamento é igual ao sofá da sala: é lugar de parar e descansar numa emergência, não é corredor para ficar andando." },
  { quando: /ultrapassagem|ultrapassar/i, pensaAssim: "Ultrapassar é igual a passar na frente de alguém na fila: só faz se tiver espaço, se enxergar bem o caminho e sem empurrar ninguém." },
  { quando: /conversão|virar à (esquerda|direita)/i, pensaAssim: "Virar é igual a dobrar a esquina andando na calçada: você avisa antes (a seta), diminui o passo e olha se não vem ninguém." },
  { quando: /pedestre|faixa de pedestres/i, pensaAssim: "Na faixa, o pedestre é igual a uma visita atravessando a sua sala: você para e deixa ela passar com calma." },
  { quando: /semáforo|sinal vermelho|sinal verde/i, pensaAssim: "O semáforo é igual ao porteiro da escola: verde, pode passar; amarelo, atenção que vai fechar; vermelho, para e espera a sua vez." },
  { quando: /placa/i, pensaAssim: "Placa é igual a recado colado na geladeira: formato e cor já contam metade do recado. Triângulo amarelo avisa, círculo vermelho proíbe, retângulo azul informa." },
  { quando: /pontos|pontuação/i, pensaAssim: "Pensa nos pontos como figurinhas num álbum que você não quer completar: leve 3, média 4, grave 5 e gravíssima 7. Juntou demais, perde o direito de dirigir por um tempo." },
  { quando: /categoria [ABCDE]|habilitação.*categoria/i, pensaAssim: "Categoria é igual a tamanho de roupa: cada uma serve para um tamanho de veículo. A B é o carro comum; para veículo maior, precisa do tamanho certo." },
  { quando: /primeiros socorros|vítima|hemorragia|fratura/i, pensaAssim: "Socorrer é igual a cuidar de uma panela pegando fogo: primeiro se protege e chama ajuda, só depois mexe. Proteger, avisar e socorrer, nessa ordem." },
  { quando: /óleo|radiador|bateria|pneu|freio|motor/i, pensaAssim: "O carro é igual ao nosso corpo: óleo é o sangue, água do radiador é o suor que esfria, bateria é o coração que dá a partida. Cuidando um pouquinho por semana, ele não te deixa na mão." },
  { quando: /fumaça|poluição|meio ambiente|buzina/i, pensaAssim: "É igual a fumar dentro de casa com criança perto: o incômodo e o mal vão para todo mundo em volta. No trânsito, fumaça e buzina sem necessidade também têm punição." },
  { quando: /preferência|prioridade|cruzamento/i, pensaAssim: "Cruzamento sem sinal é igual a porta estreita: um passa de cada vez, e quem está do seu lado direito tem a vez primeiro. Ninguém ganha empurrando." },
  { quando: /velocidade/i, pensaAssim: "Velocidade é igual a correr com uma bandeja cheia de copos: quanto mais rápido, menos tempo para desviar e maior o estrago se tropeçar." },
  { quando: /estacionar|estacionamento|parar o veículo/i, pensaAssim: "Estacionar é igual a guardar a bicicleta no quintal: tem que deixar num lugar que não atrapalhe a passagem de ninguém." },
];

const ANALOGIA_POR_CATEGORIA: Record<string, string> = {
  legislacao: "Pensa na lei como a regra do jogo de tabuleiro: quem conhece a regra não perde ponto à toa. A resposta certa é sempre a que a regra manda, não a que parece mais fácil.",
  placas: "Placa é igual a recado colado na geladeira: formato e cor já contam metade do recado. Triângulo amarelo avisa, círculo vermelho proíbe, retângulo azul informa.",
  "direcao-defensiva": "Dirigir na defensiva é igual a atravessar a rua segurando a mão de uma criança: você olha, imagina o que pode dar errado e só então atravessa.",
  "primeiros-socorros": "Socorrer é igual a cuidar de uma panela pegando fogo: primeiro se protege e chama ajuda, só depois mexe. Proteger, avisar e socorrer, nessa ordem.",
  infracoes: "Pensa nos pontos como figurinhas num álbum que você não quer completar: leve 3, média 4, grave 5 e gravíssima 7.",
  "meio-ambiente": "É igual a cuidar da sua casa: o que você joga no chão da rua volta para você em forma de sujeira, fumaça e barulho.",
  mecanica: "O carro é igual ao nosso corpo: óleo é o sangue, água do radiador é o suor que esfria e bateria é o coração que dá a partida.",
  prioridade: "Cruzamento sem sinal é igual a porta estreita: um passa de cada vez, e quem está do seu lado direito tem a vez primeiro.",
  cidadania: "Cidadania no trânsito é igual a boa vizinhança: respeitar a vaga, a calçada e a vez do outro deixa a rua boa para todo mundo.",
};

/** Comparação com o dia a dia para a questão, em linguagem de professora paciente. */
export function analogiaDoDiaADia(q: QuestaoMinima): string {
  const texto = `${q.statement} ${q.detailedExplanation ?? q.explanation ?? ""}`;
  for (const analogia of ANALOGIAS) {
    if (analogia.quando.test(texto)) return analogia.pensaAssim;
  }
  return ANALOGIA_POR_CATEGORIA[q.category] ?? ANALOGIA_POR_CATEGORIA.legislacao;
}

/** Primeira palavra difícil do enunciado, para o Bloco 1 da lampadazinha. */
export function palavraDificilDaQuestao(enunciado: string): { palavra: string; querDizer: string } | null {
  let melhor: { palavra: string; querDizer: string; inicio: number } | null = null;
  for (const termo of TERMOS) {
    if (SIGLAS.has(termo.chave)) continue;
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${termo.padrao})(?![\\p{L}\\p{N}])`, "iu");
    const m = re.exec(enunciado);
    if (m && (!melhor || m.index < melhor.inicio)) melhor = { palavra: m[0], querDizer: termo.querDizer, inicio: m.index };
  }
  return melhor ? { palavra: melhor.palavra, querDizer: melhor.querDizer } : null;
}
