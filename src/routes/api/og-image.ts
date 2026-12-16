import { createFileRoute } from "@tanstack/react-router";
import { CADASTRO_IMAGEM } from "@/lib/cadastro-imagem";

// Prévia do link (WhatsApp/Google): imagem dos celulares do simulado.
export const Route = createFileRoute("/api/og-image")({
  server: { handlers: { GET: async () => {
    const base64 = CADASTRO_IMAGEM.split(",")[1] ?? "";
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return new Response(bytes, { headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=86400, immutable",
    } });
  } } },
});
