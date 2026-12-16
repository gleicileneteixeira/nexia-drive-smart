import { createFileRoute, redirect } from "@tanstack/react-router";

// /livro foi excluído: os livros já estão na Biblioteca.
// Quem cair neste link antigo vai direto para lá.
export const Route = createFileRoute("/livro")({
  beforeLoad: () => {
    throw redirect({ to: "/biblioteca" });
  },
});
