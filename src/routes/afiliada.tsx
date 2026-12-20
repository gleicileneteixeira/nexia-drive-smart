import { createFileRoute } from "@tanstack/react-router";
import { PainelAfiliada } from "@/components/PainelAfiliada";

// Painel próprio da afiliada: /afiliada
// Servidor deve buscar cadastro/vendas filtrando pelo user_id da sessão
// e passar em `afiliada`/`vendas`; cadastro e chave Pix salvam via endpoint
// autenticado. Sem isso, a tela mostra o cadastro (nenhum Pix é enviado aqui).
export const Route = createFileRoute("/afiliada")({
  component: () => <PainelAfiliada />,
  head: () => ({ meta: [{ title: "Indique e ganhe — CNH Fora da Caixinha" }] }),
});
