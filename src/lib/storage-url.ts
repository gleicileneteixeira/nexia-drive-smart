/**
 * Base pública dos arquivos (imagens, PDFs, áudios do bucket `library`).
 *
 * Migração Supabase Storage -> Cloudflare R2 sem trocar nome de arquivo:
 * os objetos sobem no R2 com o MESMO caminho (ex.: `images/placa-R-1.png`,
 * `pdfs/apostila.pdf`). Com `VITE_R2_PUBLIC_URL` definida (ex.:
 * `https://pub-xxxx.r2.dev` ou domínio próprio), toda URL do Supabase
 * Storage é reescrita para o R2 na leitura. Sem a variável, nada muda:
 * continua servindo do Supabase — é assim que se volta atrás se der
 * problema (apagar a variável no Vercel e redeployar). Nada é excluído
 * do Supabase nesta etapa.
 */
const R2_PUBLIC_URL: string =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_R2_PUBLIC_URL) || "";
// Trava de segurança da migração: só troca as URLs depois que a cópia for
// conferida e VITE_R2_ATIVO=1 for ligado no Vercel (redeploy). Sem isso,
// mesmo com VITE_R2_PUBLIC_URL presente, continua servindo do Supabase.
const R2_LIGADO: string =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_R2_ATIVO) || "";

export const R2_ATIVO = R2_PUBLIC_URL.trim().length > 0 && R2_LIGADO.trim() === "1";

const R2_BASE = R2_PUBLIC_URL.trim().replace(/\/+$/, "");

/** Caminho dentro do bucket `library` a partir de uma URL pública/assinada. */
export function caminhoStorage(url: string): string | null {
  const m = url.match(/\/storage\/v1\/object\/(?:public|sign)\/library\/(.+?)(?:\?|$)/);
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * URL final para exibir/baixar: R2 quando ativo e a URL é do nosso
 * Storage; caso contrário devolve a URL original (YouTube, Heyzine,
 * links externos e o próprio Supabase no fallback).
 */
export function urlArquivo(url: string | null | undefined): string | null | undefined {
  if (!url || !R2_ATIVO) return url;
  const caminho = caminhoStorage(url);
  if (!caminho) return url;
  return `${R2_BASE}/${caminho.split("/").map(encodeURIComponent).join("/")}`;
}

/** Base das imagens do bucket (placas/MIG): R2 ou Supabase. */
export function baseImagens(supabaseUrl: string): string {
  return R2_ATIVO
    ? `${R2_BASE}/images`
    : `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/library/images`;
}
