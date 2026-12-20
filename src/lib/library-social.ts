import { supabase } from "@/integrations/supabase/client";

// Curtidas e comentários do feed da biblioteca (galeria social).
// Se as tabelas ainda não existirem (migration não aplicada), tudo volta
// vazio/falso e o feed continua funcionando — só curtir/comentar não salva.

export interface SocialCounts {
  likes: Map<string, number>;
  comments: Map<string, number>;
  myLikes: Set<string>;
  /** false quando as tabelas ainda não existem no banco. */
  available: boolean;
}

export async function fetchSocialCounts(
  itemIds: string[],
  myUserId: string | null,
): Promise<SocialCounts> {
  const likes = new Map<string, number>();
  const comments = new Map<string, number>();
  const myLikes = new Set<string>();
  if (itemIds.length === 0) return { likes, comments, myLikes, available: true };
  try {
    const [likesRes, commentsRes] = await Promise.all([
      supabase.from("library_likes").select("item_id, user_id").in("item_id", itemIds),
      supabase.from("library_comments").select("item_id").in("item_id", itemIds),
    ]);
    if (likesRes.error || commentsRes.error) {
      return { likes, comments, myLikes, available: false };
    }
    for (const row of likesRes.data ?? []) {
      likes.set(row.item_id, (likes.get(row.item_id) ?? 0) + 1);
      if (myUserId && row.user_id === myUserId) myLikes.add(row.item_id);
    }
    for (const row of commentsRes.data ?? []) {
      comments.set(row.item_id, (comments.get(row.item_id) ?? 0) + 1);
    }
    return { likes, comments, myLikes, available: true };
  } catch {
    return { likes, comments, myLikes, available: false };
  }
}

/** Alterna a curtida. Retorna true se salvou. */
export async function toggleLike(
  itemId: string,
  userId: string,
  currentlyLiked: boolean,
): Promise<boolean> {
  try {
    if (currentlyLiked) {
      const { error } = await supabase
        .from("library_likes")
        .delete()
        .eq("item_id", itemId)
        .eq("user_id", userId);
      return !error;
    }
    const { error } = await supabase
      .from("library_likes")
      .insert({ item_id: itemId, user_id: userId });
    // Conflito = já curtido (ex.: dois toques rápidos) — conta como sucesso.
    return !error || error.code === "23505";
  } catch {
    return false;
  }
}

export interface LibraryComment {
  id: string;
  item_id: string;
  user_id: string;
  author_name: string;
  body: string;
  created_at: string;
}

export async function fetchComments(itemId: string): Promise<LibraryComment[]> {
  try {
    const { data, error } = await supabase
      .from("library_comments")
      .select("id, item_id, user_id, author_name, body, created_at")
      .eq("item_id", itemId)
      .order("created_at", { ascending: true })
      .limit(100);
    if (error) return [];
    return (data ?? []) as LibraryComment[];
  } catch {
    return [];
  }
}

export async function postComment(
  itemId: string,
  userId: string,
  authorName: string,
  body: string,
): Promise<LibraryComment | null> {
  try {
    const { data, error } = await supabase
      .from("library_comments")
      .insert({
        item_id: itemId,
        user_id: userId,
        author_name: authorName.slice(0, 80) || "Aluno(a)",
        body: body.trim().slice(0, 500),
      })
      .select("id, item_id, user_id, author_name, body, created_at")
      .single();
    if (error) return null;
    return data as LibraryComment;
  } catch {
    return null;
  }
}

export async function deleteComment(id: string): Promise<boolean> {
  try {
    const { error } = await supabase.from("library_comments").delete().eq("id", id);
    return !error;
  } catch {
    return false;
  }
}

/** Fixados POR USUÁRIA (favoritos dela no topo do Feed dela).
 *  Tabela library_pins; sem a tabela, volta vazio e o Feed segue normal. */
export async function fetchMyPins(userId: string): Promise<Set<string>> {
  try {
    const { data, error } = await supabase
      .from("library_pins")
      .select("item_id")
      .eq("user_id", userId);
    if (error) return new Set();
    return new Set((data ?? []).map((r: any) => r.item_id as string));
  } catch {
    return new Set();
  }
}

/** Alterna o fixado dela. Retorna true se salvou. */
export async function togglePin(
  itemId: string,
  userId: string,
  currentlyPinned: boolean,
): Promise<boolean> {
  try {
    if (currentlyPinned) {
      const { error } = await supabase
        .from("library_pins")
        .delete()
        .eq("item_id", itemId)
        .eq("user_id", userId);
      return !error;
    }
    const { error } = await supabase
      .from("library_pins")
      .insert({ item_id: itemId, user_id: userId });
    return !error || error.code === "23505";
  } catch {
    return false;
  }
}
