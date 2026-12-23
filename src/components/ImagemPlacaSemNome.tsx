// Tarja sobre o nome escrito embaixo da placa (ex.: "Golfe", "Mirante"),
// SÓ na tela da questão/quiz. O arquivo da imagem e o catálogo de placas
// ficam intactos, com o nome — quem cobre é esta camada por cima, na cor
// da placa (marrom no atrativo turístico, azul nos serviços), para a
// tarja sumir no fundo da placa e a aluna não ler a resposta.
export function ImagemPlacaSemNome({
  src,
  alt,
  className,
  cor = "#8a4a21",
  preencher = false,
}: {
  src: string;
  alt: string;
  className?: string;
  cor?: string;
  // preencher: ocupa a caixa quadrada do quiz (h-full + aspect-square)
  preencher?: boolean;
}) {
  return (
    <span
      className={
        preencher
          ? "relative block h-full aspect-square leading-none"
          : "relative inline-block leading-none"
      }
    >
      <img
        src={src}
        alt={alt}
        className={
          preencher ? "block h-full w-full object-contain" : `block ${className ?? ""}`
        }
      />
      <span
        aria-hidden="true"
        className="absolute left-[5%] right-[5%] bottom-[9%] h-[23%] rounded-[2px]"
        style={{ backgroundColor: cor }}
      />
    </span>
  );
}

// Questão do banco marca a placa turística com "#sem-nome" no fim da URL;
// é esse marcador que liga a tarja no simulado (catálogo não usa marcador).
export function ehPlacaSemNome(url: string | undefined | null): boolean {
  return !!url && url.endsWith("#sem-nome");
}
