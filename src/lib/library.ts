import { supabase } from "@/integrations/supabase/client";
import { R2_ATIVO, urlArquivo } from "@/lib/storage-url";

export type LibraryItemType = "pdf" | "heyzine" | "link" | "video" | "image" | "carousel" | "audio";

export interface LibraryItem {
  id: string;
  title: string;
  description: string | null;
  item_type: LibraryItemType;
  url: string;
  cover_url: string | null;
  is_paid: boolean;
  price_cents: number | null;
  sort_order: number;
  published: boolean;
  module_type: string; // 'teorico' | 'psicotecnico'
  /** Assunto do post (direção defensiva, legislação, mecânica básica…) p/ filtro no feed. */
  topic?: string | null;
  created_at: string;
  slides?: any[] | null;
  narrated?: boolean;
  /** Ocultar/Privado (super admin): só ela vê. Coluna `is_private` pode
   *  ainda não existir (SQL não rodado) — aí vale o mapa em app_settings
   *  + published=false (ver definirPrivadoLibraryItem). */
  is_private?: boolean | null;
}


/** Com R2 ativo, arquivo do nosso Storage serve direto do R2 (sem assinar). */
function urlDoItem(url: string): string | null {
  if (!R2_ATIVO) return null;
  const nova = urlArquivo(url);
  return nova && nova !== url ? nova : null;
}


/** Slides do carrossel: reescreve url/audio_url/capa quando o R2 está ativo. */
function slidesDoItem(item: LibraryItem) {
  if (!R2_ATIVO || !Array.isArray(item.slides)) return;
  item.slides = item.slides.map((sl: any) => {
    if (!sl || typeof sl !== "object") return sl;
    const copia = { ...sl };
    for (const campo of ["url", "image_url", "audio_url", "cover_url"]) {
      if (typeof copia[campo] === "string") copia[campo] = urlArquivo(copia[campo]) ?? copia[campo];
    }
    return copia;
  });
}

/** Mapa de privados pré-SQL: {itemId: true} em app_settings (mesmo padrão
 *  do pdf_modo_leitura, sem migration). Tolerante: sem linha/erro = {}. */
export const FEED_PRIVADOS_KEY = "feed_privados";

export async function fetchPrivadosFeed(): Promise<Record<string, boolean>> {
  try {
    const { data, error } = await supabase
      .from("app_settings").select("value").eq("key", FEED_PRIVADOS_KEY).maybeSingle();
    if (error || !data?.value) return {};
    const v = typeof data.value === "string" ? JSON.parse(data.value) : data.value;
    return v && typeof v === "object" ? v : {};
  } catch { return {}; }
}

async function ehSuperAdminAtual(explicito?: boolean): Promise<boolean> {
  if (typeof explicito === "boolean") return explicito;
  try {
    const { data: { user } } = await supabase.auth.getUser();
    return user?.email === SUPER_ADMIN_EMAIL;
  } catch { return false; }
}

/** Privado de verdade = coluna is_private OU mapa pré-SQL. */
function marcarPrivado(item: LibraryItem, privados: Record<string, boolean>) {
  item.is_private = item.is_private === true || privados[item.id] === true;
}

export async function fetchLibraryItems(
  includeUnpublished = false,
  opts: { isSuperAdmin?: boolean } = {},
): Promise<LibraryItem[]> {
  const isSuper = await ehSuperAdminAtual(opts.isSuperAdmin);
  // includeUnpublished é do painel admin / Feed da super admin. Quem não é
  // admin não recebe rascunho/privado nem pedindo: cai para publicado.
  let incluirTudo = includeUnpublished && isSuper;
  if (includeUnpublished && !isSuper) incluirTudo = await checkIsAdmin();
  let q = supabase.from("library_items").select("*").order("sort_order", { ascending: true }).order("created_at", { ascending: false });
  if (!incluirTudo) q = q.eq("published", true);
  const { data, error } = await q;
  if (error) throw error;
  const privados = await fetchPrivadosFeed();
  // Filtra ANTES de assinar URL/R2: privado não vaza nem a URL assinada.
  const items = ((data ?? []) as LibraryItem[]).filter((item) => {
    marcarPrivado(item, privados);
    if (incluirTudo) return true;
    return item.published && !item.is_private;
  });
  await Promise.all(items.map(async (item) => {
    slidesDoItem(item);
    if (item.cover_url) {
      const r2 = urlDoItem(item.cover_url);
      if (r2) item.cover_url = r2;
      const path = r2 ? null : extractStoragePath(item.cover_url);
      if (path) {
        const { data: signed } = await supabase.storage.from("library").createSignedUrl(path, 60 * 60 * 6);
        if (signed?.signedUrl) item.cover_url = signed.signedUrl;
      }
    }
    if (item.url && (item.item_type === "image" || item.item_type === "pdf" || item.item_type === "carousel" || item.item_type === "audio")) {
      const r2 = urlDoItem(item.url);
      if (r2) item.url = r2;
      const path = r2 ? null : extractStoragePath(item.url);
      if (path) {
        const { data: signed } = await supabase.storage.from("library").createSignedUrl(path, 60 * 60 * 6);
        if (signed?.signedUrl) item.url = signed.signedUrl;
      }
    }
  }));
  return items;
}

export async function fetchLibraryItem(
  id: string,
  opts: { isSuperAdmin?: boolean } = {},
): Promise<LibraryItem | null> {
  const { data, error } = await supabase.from("library_items").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const item = data as LibraryItem;
  marcarPrivado(item, await fetchPrivadosFeed());
  // Link direto de privado/rascunho: aluna recebe "não encontrado" ANTES
  // de qualquer URL assinada/R2 ser gerada. Super admin (e admin) entra.
  if ((item.is_private || !item.published) && !(await ehSuperAdminAtual(opts.isSuperAdmin))) {
    if (!(await checkIsAdmin())) return null;
  }
  slidesDoItem(item);
  if (item.cover_url) {
    const r2 = urlDoItem(item.cover_url);
    if (r2) item.cover_url = r2;
    const path = r2 ? null : extractStoragePath(item.cover_url);
    if (path) {
      const { data: signed } = await supabase.storage.from("library").createSignedUrl(path, 60 * 60 * 6);
      if (signed?.signedUrl) item.cover_url = signed.signedUrl;
    }
  }
  if (item.url) {
    const r2 = urlDoItem(item.url);
    if (r2) item.url = r2;
    const path = r2 ? null : extractStoragePath(item.url);
    if (path) {
      const { data: signed } = await supabase.storage.from("library").createSignedUrl(path, 60 * 60 * 6);
      if (signed?.signedUrl) item.url = signed.signedUrl;
    }
  }
  return item;
}

function extractStoragePath(url: string): string | null {
  const m = url.match(/\/storage\/v1\/object\/(?:public|sign)\/library\/(.+?)(?:\?|$)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export const SUPER_ADMIN_EMAIL = "gleicileneteixeira.gd@gmail.com";

/**
 * VÍNCULO ÚNICO do livrinho do cronograma: o id do library_item (PDF) que o
 * botão "Ouvir" do painel abre na página da meta. Guardado em app_settings
 * (upsert por chave = só um por vez; marcar outro desvincula o anterior).
 */
export const CRONOGRAMA_BOOK_KEY = "cronograma_book_item_id";

export async function fetchCronogramaBookId(): Promise<string | null> {
  const { data, error } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", CRONOGRAMA_BOOK_KEY)
    .maybeSingle();
  if (error) return null;
  return (data as { value?: string } | null)?.value ?? null;
}

/** Livrinho vinculado (com URL assinada pronta p/ o leitor). Null se nenhum. */
export async function fetchCronogramaBook(): Promise<LibraryItem | null> {
  const id = await fetchCronogramaBookId();
  if (!id) return null;
  try {
    return await fetchLibraryItem(id);
  } catch {
    return null;
  }
}

export async function checkIsAdmin(): Promise<boolean> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return false;
  if (user.email === SUPER_ADMIN_EMAIL) return true;
  const { data, error } = await supabase.rpc("has_role", { _user_id: user.id, _role: "admin" });
  if (error) {
    console.error("[checkIsAdmin] has_role RPC error:", error);
    return false;
  }
  return data === true;
}

/** Modo de leitura do PDF escolhido no admin: livrinho (flipbook) ou normal.
 *  Mapa {itemId: "livrinho"|"normal"} em app_settings — sem migration.
 *  Sem registro = livrinho (padrão novo). */
export const PDF_MODO_KEY = "pdf_modo_leitura";
export type PdfModo = "livrinho" | "normal";

export async function fetchPdfModos(): Promise<Record<string, PdfModo>> {
  const { data, error } = await supabase
    .from("app_settings").select("value").eq("key", PDF_MODO_KEY).maybeSingle();
  if (error || !data?.value) return {};
  try {
    const v = typeof data.value === "string" ? JSON.parse(data.value) : data.value;
    return v && typeof v === "object" ? v : {};
  } catch { return {}; }
}

export async function salvarPdfModo(itemId: string, modo: PdfModo): Promise<void> {
  const atuais = await fetchPdfModos();
  atuais[itemId] = modo;
  const { error } = await supabase
    .from("app_settings")
    .upsert({ key: PDF_MODO_KEY, value: JSON.stringify(atuais) }, { onConflict: "key" });
  if (error) throw error;
}

/**
 * Ocultar/Privado (super admin), tolerante ANTES do SQL:
 * 1) tenta gravar is_private + published (pós-SQL, RLS barra no servidor);
 * 2) se a coluna ainda não existe, grava só published=false/true — a
 *    aluna já não recebe o item (fetch filtra published) nem por link
 *    direto (fetchLibraryItem barra), e o mapa em app_settings marca
 *    "privado" para a super admin distinguir de rascunho no Feed.
 * Desocultar republica. Erro de verdade (RLS/permissão) sobe para a tela.
 */
export async function definirPrivadoLibraryItem(item: LibraryItem, privado: boolean): Promise<void> {
  const comColuna = await supabase
    .from("library_items")
    .update({ is_private: privado, published: !privado })
    .eq("id", item.id);
  if (comColuna.error) {
    const semColuna = await supabase
      .from("library_items")
      .update({ published: !privado })
      .eq("id", item.id);
    if (semColuna.error) throw semColuna.error;
  }
  const privados = await fetchPrivadosFeed();
  if (privado) privados[item.id] = true;
  else delete privados[item.id];
  const { error } = await supabase
    .from("app_settings")
    .upsert({ key: FEED_PRIVADOS_KEY, value: JSON.stringify(privados) }, { onConflict: "key" });
  if (error) throw error;
}

/**
 * Excluir post/PDF (super admin, já confirmado na tela): apaga a linha
 * (aluna perde Feed e link direto na hora) e tenta apagar o arquivo do
 * Storage. Arquivo só no R2 não dá para apagar do navegador (sem chave
 * no cliente) — a linha some, mas URL pública do R2 já conhecida
 * continua abrindo até apagar no bucket. Limpa o mapa de privados.
 */
export async function excluirLibraryItem(item: LibraryItem): Promise<void> {
  const { error } = await supabase.from("library_items").delete().eq("id", item.id);
  if (error) throw error;
  const path = item.url ? extractStoragePath(item.url) : null;
  if (path) {
    try { await supabase.storage.from("library").remove([path]); } catch { /* best-effort */ }
  }
  try {
    const privados = await fetchPrivadosFeed();
    if (privados[item.id]) {
      delete privados[item.id];
      await supabase
        .from("app_settings")
        .upsert({ key: FEED_PRIVADOS_KEY, value: JSON.stringify(privados) }, { onConflict: "key" });
    }
  } catch { /* best-effort */ }
}

/**
 * Capa do post/PDF (super admin): ela escolhe capa própria OU mantém a
 * que já está (capa do PDF = 1ª página na prévia do livrinho).
 * - file: sobe para covers/ pelo mesmo caminho do painel admin
 *   (/api/upload-r2 assinado; se a ponte falhar, bucket `library` do
 *   Supabase) e grava em cover_url.
 * - null: limpa cover_url — volta a valer a capa do PDF/post.
 * "Manter capa atual" na tela não chama isto: nada muda.
 */
export async function trocarCapaLibraryItem(item: LibraryItem, file: File | null): Promise<void> {
  if (!file) {
    const { error } = await supabase.from("library_items").update({ cover_url: null }).eq("id", item.id);
    if (error) throw error;
    return;
  }
  if (!file.type.startsWith("image/")) throw new Error("A capa precisa ser uma imagem.");
  const ext = (file.name.split(".").pop() || "jpg").replace(/[^\w.-]/g, "").slice(0, 10) || "jpg";
  const slug = item.title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "material";
  const path = `covers/capa-${slug}-${Date.now().toString(36)}.${ext}`;
  let publicUrl: string | null = null;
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
            headers: { "Content-Type": file.type || "application/octet-stream" },
            body: file,
          });
          if (up.ok) {
            const r2Base = ((import.meta as any).env?.VITE_R2_PUBLIC_URL || "").trim().replace(/\/+$/, "");
            publicUrl = r2Base ? `${r2Base}/${path.split("/").map(encodeURIComponent).join("/")}` : null;
          }
        }
      }
    }
  } catch { /* sem ponte R2: cai para o Supabase abaixo */ }
  if (!publicUrl) {
    const { error } = await supabase.storage.from("library").upload(path, file, { cacheControl: "3600", upsert: false });
    if (error) throw error;
    publicUrl = supabase.storage.from("library").getPublicUrl(path).data.publicUrl;
  }
  const { error } = await supabase.from("library_items").update({ cover_url: publicUrl }).eq("id", item.id);
  if (error) throw error;
}
