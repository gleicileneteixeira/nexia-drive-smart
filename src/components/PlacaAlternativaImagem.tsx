import { PLACA_IMAGEM_ESCALA } from "@/data/placa-imagem-escala";

// Placa de alternativa (A-D) com enquadramento dinâmico por formato.
//
// As imagens-fonte têm margens e formas muito diferentes (losango,
// octógono, círculo, retângulo turístico/serviço, pictograma esparso).
// Só `object-contain` numa caixa quadrada fazia umas encostarem/cortarem
// na borda e outras parecerem bem menores. Aqui a escala vem dos
// metadados medidos de cada arquivo (bbox do conteúdo real +
// preenchimento): toda placa mira a mesma área visual, com teto de 88%
// da caixa — nunca corta, nunca passa do quadradinho, sempre centrada
// pelo conteúdo (não pela margem branca da fonte) e sem deformar.
// Imagem fora dos metadados (override novo, por exemplo) cai no
// enquadramento seguro com respiro de 7% de cada lado.

const AREA_VISUAL_ALVO = 0.42;
const TETO_CONTEUDO = 0.88;
const ESCALA_MIN = 0.58;
const ESCALA_MAX = 1.38;

function nomeArquivo(src: string): string {
  return src.split("#")[0].split("/").pop() ?? "";
}

export function PlacaAlternativaImagem({
  src,
  alt,
  tarja,
}: {
  src: string;
  alt: string;
  /** Cor da tarja que cobre o nome embaixo da placa, quando houver. */
  tarja?: string | null;
}) {
  const meta = PLACA_IMAGEM_ESCALA[nomeArquivo(src)];

  if (!meta) {
    return (
      <span className="relative block aspect-square w-full overflow-hidden">
        <img
          src={src}
          alt={alt}
          className="absolute inset-[7%] h-[86%] w-[86%] object-contain"
          draggable={false}
        />
        {tarja && (
          <span
            aria-hidden="true"
            className="absolute bottom-[13%] left-[11%] right-[11%] h-[20%] rounded-[2px]"
            style={{ backgroundColor: tarja }}
          />
        )}
      </span>
    );
  }

  const [proporcao, bx0, by0, bx1, by1, preenchimento] = meta;
  // Tamanho que a imagem inteira teria com object-contain na caixa 1x1.
  const baseW = proporcao >= 1 ? 1 : proporcao;
  const baseH = proporcao >= 1 ? 1 / proporcao : 1;
  const conteudoW = baseW * (bx1 - bx0);
  const conteudoH = baseH * (by1 - by0);
  const escalaArea = Math.sqrt(
    AREA_VISUAL_ALVO / Math.max(conteudoW * conteudoH * preenchimento, 1e-9),
  );
  const escalaTeto = TETO_CONTEUDO / Math.max(conteudoW, conteudoH);
  const escala = Math.min(ESCALA_MAX, Math.max(ESCALA_MIN, Math.min(escalaArea, escalaTeto)));

  const imgW = baseW * escala;
  const imgH = baseH * escala;
  // Centra pelo conteúdo real da placa, não pela margem da fonte.
  const imgLeft = 0.5 - ((bx0 + bx1) / 2) * imgW;
  const imgTop = 0.5 - ((by0 + by1) / 2) * imgH;
  const conteudoLeft = imgLeft + bx0 * imgW;
  const conteudoTop = imgTop + by0 * imgH;
  const conteudoFinalW = conteudoW * escala;
  const conteudoFinalH = conteudoH * escala;

  const pct = (v: number) => `${(v * 100).toFixed(3)}%`;

  return (
    <span className="relative block aspect-square w-full overflow-hidden">
      <img
        src={src}
        alt={alt}
        draggable={false}
        className="absolute max-w-none"
        style={{
          left: pct(imgLeft),
          top: pct(imgTop),
          width: pct(imgW),
          height: pct(imgH),
        }}
      />
      {tarja && (
        <span
          aria-hidden="true"
          className="absolute rounded-[2px]"
          style={{
            backgroundColor: tarja,
            left: pct(conteudoLeft + conteudoFinalW * 0.05),
            width: pct(conteudoFinalW * 0.9),
            top: pct(conteudoTop + conteudoFinalH * 0.68),
            height: pct(conteudoFinalH * 0.23),
          }}
        />
      )}
    </span>
  );
}
