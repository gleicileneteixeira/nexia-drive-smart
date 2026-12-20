import { supabase } from "@/integrations/supabase/client";

/**
 * Upload do corte de vídeo da live para a questão.
 * Mesmo caminho do painel: R2 por URL assinada (chave nunca no
 * navegador); se a ponte falhar, Supabase Storage `library`.
 * Devolve a URL pública https do arquivo.
 */
export async function uploadVideoQuestao(file: File, questionId: string): Promise<string> {
  const ext = (file.name.split(".").pop() || "mp4").replace(/[^\w.-]/g, "").slice(0, 10) || "mp4";
  const seguro = questionId.replace(/[^\w-]/g, "-").slice(0, 80);
  const path = `videos/questao-${seguro}-${Date.now().toString(36)}.${ext}`;

  try {
    const { data: sessao } = await supabase.auth.getSession();
    const token = sessao.session?.access_token;
    if (token) {
      const r = await fetch("/api/upload-r2", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ caminho: path }),
      });
      if (r.ok) {
        const dados = (await r.json()) as { uploadUrl?: string };
        if (dados.uploadUrl) {
          const up = await fetch(dados.uploadUrl, {
            method: "PUT",
            headers: { "Content-Type": file.type || "video/mp4" },
            body: file,
          });
          if (up.ok) {
            const base = ((import.meta.env?.VITE_R2_PUBLIC_URL as string) || "https://pub-1731db1b52e84fc39536d65b347a9b0d.r2.dev")
              .trim().replace(/\/+$/, "");
            return `${base}/${path.split("/").map(encodeURIComponent).join("/")}`;
          }
        }
      }
    }
  } catch {
    /* sem ponte R2: segue para o Supabase */
  }

  const { error } = await supabase.storage
    .from("library")
    .upload(path, file, { cacheControl: "3600", upsert: false });
  if (error) throw new Error(`Falha no upload do vídeo: ${error.message}`);
  const { data } = supabase.storage.from("library").getPublicUrl(path);
  return data.publicUrl;
}
