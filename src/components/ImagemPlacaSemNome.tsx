// Placa de atrativo turístico/serviço COM o nome na frente (ex.: "Museu",
// "Golfe", "Cachoeira"): decisão da Gleice em 2026-12-22 — sem tarja
// cobrindo o nome. Componente mantido com a mesma API; só exibe a imagem.
export function ImagemPlacaSemNome({
  src,
  alt,
  className,
  cor: _cor = "#8a4a21",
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
    </span>
  );
}

// Questão do banco marca a placa turística com "#sem-nome" no fim da URL;
// marcador mantido para identificar a placa (nome agora visível, sem tarja).
export function ehPlacaSemNome(url: string | undefined | null): boolean {
  return !!url && url.endsWith("#sem-nome");
}
