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

export async function fetchLibraryItems(includeUnpublished = false): Promise<LibraryItem[]> {
  let q = supabase.from("library_items").select("*").order("sort_order", { ascending: true }).order("created_at", { ascending: false });
  if (!includeUnpublished) q = q.eq("published", true);
  const { data, error } = await q;
  if (error) throw error;
  const items = (data ?? []) as LibraryItem[];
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

export async function fetchLibraryItem(id: string): Promise<LibraryItem | null> {
  const { data, error } = await supabase.from("library_items").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const item = data as LibraryItem;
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
