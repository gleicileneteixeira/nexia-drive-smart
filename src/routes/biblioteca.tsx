import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchLibraryItems, SUPER_ADMIN_EMAIL, type LibraryItem } from "@/lib/library";
import {
  fetchSocialCounts,
  toggleLike,
  fetchComments,
  postComment,
  deleteComment,
  type SocialCounts,
  type LibraryComment,
} from "@/lib/library-social";
import { useAuth } from "@/hooks/use-auth";
import { toast } from "sonner";
import {
  Book,
  ExternalLink,
  Lock,
  FileText,
  BookOpen,
  Loader2,
  Play,
  Image as ImageIcon,
  X,
  Headphones,
  Download,
  Search,
  Heart,
  MessageCircle,
  Send,
  Trash2,
  SlidersHorizontal,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { baixarArquivo, nomeArquivoPdf } from "@/lib/download";
import { useAcessoOferta } from "@/lib/entitlements";

export const Route = createFileRoute("/biblioteca")({
  component: BibliotecaPage,
  head: () => ({
    meta: [
      { title: "Feed de Aprendizado — CNH Fora da Caixinha" },
      { name: "description", content: "Livros, apostilas e materiais complementares para sua prova do DETRAN." },
    ],
  }),
});

// Feed da Galeria estilo rede social: vídeo/imagem primeiro, legenda embaixo
// (com ler mais/ler menos e hashtags), curtir e comentar em cada post, e
// busca pela descrição/hashtags. A postagem continua no painel admin.
function BibliotecaPage() {
  const { user, profile } = useAuth();
  const isSuper = user?.email === SUPER_ADMIN_EMAIL;
  const acesso = useAcessoOferta(user?.id, profile?.access_reason, isSuper);
  const { data, isLoading, error } = useQuery({
    queryKey: ["library", "published"],
    queryFn: () => fetchLibraryItems(false),
  });

  const [moduleTab, setModuleTab] = useState<"all" | "teorico" | "psicotecnico" | "direcao">("all");
  const [typeTab, setTypeTab] = useState<"all" | "images" | "videos" | "carousel" | "links" | "pdfs">("all");
  const [topicTab, setTopicTab] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [rolagemAuto, setRolagemAuto] = useState(() => {
    try { return localStorage.getItem("feed-rolagem-auto") === "1"; } catch { return false; }
  });
  const [social, setSocial] = useState<SocialCounts | null>(null);

  // Filtro de módulo vem da URL (?module_type=teorico|psicotecnico|direcao)
  // e é reaplicado a cada mudança: assim "Estudar" cai direto no material
  // da categoria escolhida, mesmo já estando na biblioteca.
  const location = useLocation();
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const mod = params.get("module_type") || params.get("category");
    setModuleTab(mod === "teorico" || mod === "psicotecnico" || mod === "direcao" ? mod : "all");
  }, [location.search]);

  // Curtidas/comentários de todos os posts de uma vez.
  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    fetchSocialCounts(
      data.map((i) => i.id),
      user?.id ?? null,
    ).then((s) => {
      if (!cancelled) setSocial(s);
    });
    return () => {
      cancelled = true;
    };
  }, [data, user?.id]);

  // Desmarcou o kit de materiais no pedido = sem Feed de Aprendizado.
  if (!acesso.carregando && !acesso.feed) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center space-y-4">
        <Lock className="h-10 w-10 mx-auto text-primary" />
        <h1 className="text-2xl font-display font-bold">Feed de Aprendizado</h1>
        <p className="text-sm text-muted-foreground">
          O Feed faz parte do <b>Kit de materiais de apoio</b>. Como ele não foi
          incluído no seu pedido, esta área fica bloqueada para você.
        </p>
        <Link to="/checkout" className="inline-block rounded-xl bg-primary px-5 py-3 font-extrabold text-primary-foreground">
          Ver o Kit de materiais</Link>
      </div>
    );
  }

  async function handleToggleLike(itemId: string) {
    if (!user) {
      toast.error("Entre na sua conta para curtir.");
      return;
    }
    const liked = social?.myLikes.has(itemId) ?? false;
    // Otimista: o coração responde na hora; se falhar, volta atrás.
    setSocial((s) => {
      if (!s) return s;
      const likes = new Map(s.likes);
      const myLikes = new Set(s.myLikes);
      likes.set(itemId, Math.max(0, (likes.get(itemId) ?? 0) + (liked ? -1 : 1)));
      if (liked) myLikes.delete(itemId);
      else myLikes.add(itemId);
      return { ...s, likes, myLikes };
    });
    const ok = await toggleLike(itemId, user.id, liked);
    if (!ok) {
      setSocial((s) => {
        if (!s) return s;
        const likes = new Map(s.likes);
        const myLikes = new Set(s.myLikes);
        likes.set(itemId, Math.max(0, (likes.get(itemId) ?? 0) + (liked ? 1 : -1)));
        if (liked) myLikes.add(itemId);
        else myLikes.delete(itemId);
        return { ...s, likes, myLikes };
      });
      toast.error("Não foi possível salvar a curtida.");
    }
  }

  function handleCommentDelta(itemId: string, delta: number) {
    setSocial((s) => {
      if (!s) return s;
      const comments = new Map(s.comments);
      comments.set(itemId, Math.max(0, (comments.get(itemId) ?? 0) + delta));
      return { ...s, comments };
    });
  }

  function searchHashtag(tag: string) {
    setQuery(tag);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Tópicos que existem nos posts (direção defensiva, mecânica básica…).
  const topics = [...new Set((data ?? []).map((i) => i.topic?.trim()).filter(Boolean))] as string[];
  const hashtags = [...new Set((data ?? []).flatMap((i) => hashtagsDe(i)))].sort();
  const filtroAtivo = moduleTab !== "all" || typeTab !== "all" || topicTab !== "all" || !!query.trim();
  function limparFiltros() {
    setModuleTab("all"); setTypeTab("all"); setTopicTab("all"); setQuery("");
  }

  // Feed: mais novo primeiro (created_at desc). O fetch já ordena por
  // sort_order + created_at, mas o feed manda a data: reordena aqui.
  const items = (data ?? [])
    .filter((i) => {
      if (moduleTab !== "all" && i.module_type !== moduleTab) return false;
      if (topicTab !== "all" && (i.topic?.trim() ?? "") !== topicTab) return false;
      if (typeTab === "images") return i.item_type === "image";
      if (typeTab === "videos") return i.item_type === "video" && !ehVideoExterno(i.url);
      if (typeTab === "carousel") return i.item_type === "carousel";
      if (typeTab === "links")
        return i.item_type === "link" || i.item_type === "heyzine" ||
          (i.item_type === "video" && ehVideoExterno(i.url));
      if (typeTab === "pdfs") return i.item_type === "pdf";
      return true;
    })
    .filter((i) => matchesQuery(i, query))
    .sort((a, b) => {
      const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
      if (tb !== ta) return tb - ta;
      return (a.sort_order ?? 0) - (b.sort_order ?? 0);
    });

  return (
    <div className="mx-auto w-full max-w-[1150px] px-2 sm:px-4 py-3 md:py-5 space-y-4">
      <header>
        {/* Busca pela descrição e hashtags (ex.: cadeirinha, #placas) */}
        <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar: placa pare, #placas, #prova-teorica…"
            aria-label="Buscar no Feed de Aprendizado"
            className="w-full h-11 rounded-full bg-background/60 border border-border/40 pl-10 pr-10 text-sm outline-none focus:border-primary/60 transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Limpar busca"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <button type="button" onClick={() => setFiltrosAbertos((v) => !v)} aria-expanded={filtrosAbertos}
          className={`h-11 px-4 rounded-full font-bold text-sm flex items-center gap-2 shrink-0 cursor-pointer border transition-colors ${filtrosAbertos || filtroAtivo ? "bg-primary text-primary-foreground border-primary" : "bg-background/60 border-border/40 hover:border-primary/60"}`}>
          <SlidersHorizontal className="h-4 w-4" /> Filtro{filtroAtivo ? " •" : ""}
        </button>
        </div>
        {filtroAtivo && !isLoading && (
          <p className="text-xs text-muted-foreground mt-2 flex items-center gap-2">
            <span>{items.length} {items.length === 1 ? "resultado" : "resultados"}{query.trim() ? ` para “${query.trim()}”` : ""}</span>
            <button type="button" onClick={limparFiltros} className="font-semibold text-primary cursor-pointer">Limpar filtros</button>
          </p>
        )}
        {filtrosAbertos && (<div className="mt-1">
        {hashtags.length > 0 && (
          <div className="flex gap-1.5 mt-3 overflow-x-auto pb-1 -mx-1 px-1" aria-label="Hashtags do feed">
            {hashtags.map((tag) => (
              <button key={tag} type="button" onClick={() => setQuery(query === tag ? "" : tag)}
                className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold border cursor-pointer ${query === tag ? "bg-primary text-primary-foreground border-primary" : "text-primary border-primary/30 bg-primary/5"}`}>
                {tag}
              </button>
            ))}
          </div>
        )}

        {/* Filtro por módulo */}
        <div className="flex gap-1.5 p-1 rounded-xl bg-background/50 border border-border/20 self-start shrink-0 mt-3 w-fit max-w-full overflow-x-auto">
          <button
            onClick={() => setModuleTab("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              moduleTab === "all"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Tudo
          </button>
          <button
            onClick={() => setModuleTab("teorico")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
              moduleTab === "teorico"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span>📘</span> Teórico
          </button>
          <button
            onClick={() => setModuleTab("psicotecnico")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
              moduleTab === "psicotecnico"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span>🧠</span> Psicotécnico
          </button>
          <button
            onClick={() => setModuleTab("direcao")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
              moduleTab === "direcao"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span>🚗</span> Prático
          </button>
        </div>

        {/* Filtro por tipo — estilo WhatsApp: Todos / Imagens / Vídeos / Documentos */}
        <div className="flex gap-1.5 p-1 rounded-xl bg-background/50 border border-border/20 self-start shrink-0 mt-3 w-fit flex-wrap">
          <button
            onClick={() => setTypeTab("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              typeTab === "all"
                ? "bg-success text-success-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Todos
          </button>
          <button
            onClick={() => setTypeTab("images")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
              typeTab === "images"
                ? "bg-success text-success-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <ImageIcon className="h-3 w-3" /> Imagens
          </button>
          <button
            onClick={() => setTypeTab("videos")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
              typeTab === "videos"
                ? "bg-success text-success-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Play className="h-3 w-3" /> Vídeos da plataforma
          </button>
          <button
            onClick={() => setTypeTab("carousel")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
              typeTab === "carousel"
                ? "bg-success text-success-foreground"
                : "text-muted-foreground hover:text-foreground"
            }}`}
          >
            Carrossel
          </button>
          <button
            onClick={() => setTypeTab("links")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
              typeTab === "links"
                ? "bg-success text-success-foreground"
                : "text-muted-foreground hover:text-foreground"
            }}`}
          >
            Links
          </button>
          <button
            onClick={() => setTypeTab("pdfs")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
              typeTab === "pdfs"
                ? "bg-success text-success-foreground"
                : "text-muted-foreground hover:text-foreground"
            }}`}
          >
            PDFs
          </button>
          <button
            onClick={() => {
              const v = !rolagemAuto;
              setRolagemAuto(v);
              try { localStorage.setItem("feed-rolagem-auto", v ? "1" : "0"); } catch { /* sem storage */ }
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              rolagemAuto ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
            title="Quando o vídeo termina, rola sozinho para o próximo"
          >
            Rolagem automática {rolagemAuto ? "ligada" : "desligada"}
          </button>
        </div>

        {/* Filtro por tópico — só aparece quando há tópicos nos posts */}
        {topics.length > 0 && (
          <div className="flex gap-1.5 mt-3 flex-wrap">
            <button
              onClick={() => setTopicTab("all")}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer border ${
                topicTab === "all"
                  ? "bg-primary text-primary-foreground border-primary"
                  : "text-muted-foreground hover:text-foreground border-border/40 bg-background/50"
              }`}
            >
              Todos os tópicos
            </button>
            {topics.map((t) => (
              <button
                key={t}
                onClick={() => setTopicTab(topicTab === t ? "all" : t)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer border ${
                  topicTab === t
                    ? "bg-primary text-primary-foreground border-primary"
                    : "text-muted-foreground hover:text-foreground border-border/40 bg-background/50"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        )}
        </div>)}
      </header>

      {isLoading && (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin mr-2" /> Carregando...
        </div>
      )}
      {error && <p className="text-destructive">Erro ao carregar biblioteca.</p>}

      {!isLoading && items.length === 0 && (
        <div className="glass rounded-3xl p-12 text-center">
          <Book className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
          <p className="text-muted-foreground">
            {query.trim()
              ? `Nada encontrado para “${query.trim()}”. Tente outra palavra ou hashtag.`
              : "Nenhum item disponível ainda."}
          </p>
        </div>
      )}

      {/* Feed vertical: um post por item, do mais novo para o mais antigo */}
      <div className="space-y-4 md:space-y-6">
        {items.map((item) => (
          <FeedPost
            key={item.id}
            item={item}
            likeCount={social?.likes.get(item.id) ?? 0}
            commentCount={social?.comments.get(item.id) ?? 0}
            liked={social?.myLikes.has(item.id) ?? false}
            onToggleLike={() => void handleToggleLike(item.id)}
            onHashtag={searchHashtag}
            onTopic={(t) => {
              setTopicTab(t);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            currentUserId={user?.id ?? null}
            authorName={profile?.display_name ?? "Aluno(a)"}
            isSuper={isSuper}
            onCommentDelta={(delta) => handleCommentDelta(item.id, delta)}
            rolagemAuto={rolagemAuto}
          />
        ))}
      </div>
    </div>
  );
}

/** Sem acento, minúsculo, hífen/underline viram espaço: "#parada-obrigatoria" = "parada obrigatoria". */
function normalizar(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[#\-_]+/g, " ");
}

function hashtagsDe(item: LibraryItem): string[] {
  return [...new Set((item.description ?? "").match(/#[\p{L}\p{N}][\p{L}\p{N}_-]*/gu) ?? [])];
}

/** Vídeo de fora (YouTube/TikTok/Vimeo) entra em Links; arquivo da plataforma, em Vídeos. */
function ehVideoExterno(url: string | null | undefined): boolean {
  return /youtube\.com|youtu\.be|tiktok\.com|vimeo\.com/i.test(url ?? "");
}

/**
 * Busca por palavra/hashtag sem acento nem maiúscula, no título, descrição,
 * hashtags, tópico e categoria. Todos os termos precisam casar:
 * "placa pare" acha o post com #placas + #parada-obrigatoria / título Pare.
 * Termo casa por começo de palavra, então "placa" acha "#placas".
 */
function matchesQuery(item: LibraryItem, q: string): boolean {
  const termos = normalizar(q).split(/\s+/).filter(Boolean);
  if (termos.length === 0) return true;
  const categoria = item.module_type === "psicotecnico" ? "psicotecnico psico"
    : item.module_type === "direcao" ? "pratico direcao" : "teorico prova teorica";
  const tipo = item.item_type === "video" ? (ehVideoExterno(item.url) ? "video link youtube tiktok" : "video plataforma")
    : item.item_type === "pdf" ? "pdf documento livrinho apostila"
    : item.item_type === "carousel" ? "carrossel imagens"
    : item.item_type === "image" ? "imagem foto" : item.item_type;
  const alvo = normalizar(`${item.title} ${item.description ?? ""} ${item.topic ?? ""} ${categoria} ${tipo}`);
  const palavras = alvo.split(/\s+/).filter(Boolean);
  return termos.every((t) => palavras.some((w) => w.startsWith(t) || (t.length > 3 && t.startsWith(w) && w.length > 3)));
}

/** ID do YouTube em qualquer formato de link (watch, youtu.be, shorts, embed, live). */
function youtubeIdDe(url: string): string | null {
  const m = url.match(
    /(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  );
  return m ? m[1] : null;
}

function formatData(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
}

/** Legenda do post: descrição com hashtags clicáveis e ler mais/ler menos. */
function Legenda({
  title,
  description,
  onHashtag,
}: {
  title: string;
  description: string | null;
  onHashtag: (tag: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const texto = (description ?? "").trim();
  const longa = texto.length > 160;

  const renderTexto = (t: string) =>
    t.split(/(#[\p{L}\p{N}][\p{L}\p{N}_-]*)/gu).map((parte, i) =>
      parte.startsWith("#") ? (
        <button
          key={i}
          type="button"
          onClick={() => onHashtag(parte)}
          className="text-rose-300 font-semibold hover:underline cursor-pointer"
        >
          {parte}
        </button>
      ) : (
        <span key={i}>{parte}</span>
      ),
    );

  return (
    <div className="px-4 md:px-6 text-white">
      <h2 className="font-bold leading-tight text-lg md:text-2xl drop-shadow">{title}</h2>
      {texto && (
        <p className={`text-sm md:text-base text-white/90 mt-1 leading-relaxed whitespace-pre-wrap drop-shadow ${longa && !expanded ? "line-clamp-2" : ""}`}>
          {renderTexto(texto)}
        </p>
      )}
      {longa && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="text-xs font-semibold text-white/90 hover:text-white mt-1 cursor-pointer"
        >
          {expanded ? "ler menos" : "ler mais"}
        </button>
      )}
    </div>
  );
}

/** Tempo relativo curto para os comentários ("agora", "há 5 min", "há 2 h"). */
function tempoRelativo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `há ${d} ${d === 1 ? "dia" : "dias"}`;
  return formatData(iso);
}

function PostComments({
  itemId,
  currentUserId,
  authorName,
  isSuper,
  onCommentDelta,
}: {
  itemId: string;
  currentUserId: string | null;
  authorName: string;
  isSuper: boolean;
  onCommentDelta: (delta: number) => void;
}) {
  const [comments, setComments] = useState<LibraryComment[] | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchComments(itemId).then((list) => {
      if (!cancelled) setComments(list);
    });
    return () => {
      cancelled = true;
    };
  }, [itemId]);

  async function handleSend() {
    const body = draft.trim();
    if (!body || sending) return;
    if (!currentUserId) {
      toast.error("Entre na sua conta para comentar.");
      return;
    }
    setSending(true);
    const created = await postComment(itemId, currentUserId, authorName, body);
    setSending(false);
    if (!created) {
      toast.error("Não foi possível enviar o comentário.");
      return;
    }
    setComments((list) => [...(list ?? []), created]);
    setDraft("");
    onCommentDelta(1);
  }

  async function handleDelete(comment: LibraryComment) {
    const ok = await deleteComment(comment.id);
    if (!ok) {
      toast.error("Não foi possível apagar o comentário.");
      return;
    }
    setComments((list) => (list ?? []).filter((c) => c.id !== comment.id));
    onCommentDelta(-1);
  }

  return (
    <div className="absolute inset-x-0 bottom-0 z-30 bg-background text-foreground px-4 md:px-6 py-4 space-y-3 max-h-[60dvh] overflow-y-auto rounded-t-3xl shadow-2xl">
      {comments === null ? (
        <p className="text-xs text-muted-foreground flex items-center gap-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando comentários…
        </p>
      ) : comments.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nenhum comentário ainda. Seja a primeira pessoa a comentar!</p>
      ) : (
        <ul className="space-y-2.5">
          {comments.map((c) => (
            <li key={c.id} className="flex items-start gap-2 text-sm">
              <span className="w-7 h-7 rounded-full gradient-primary text-primary-foreground text-[11px] font-bold flex items-center justify-center shrink-0">
                {(c.author_name || "A").trim().charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1 leading-snug">
                <span className="font-semibold">{c.author_name}</span>{" "}
                <span className="text-foreground/90 whitespace-pre-wrap break-words">{c.body}</span>
                <span className="block text-[11px] text-muted-foreground mt-0.5">{tempoRelativo(c.created_at)}</span>
              </span>
              {(c.user_id === currentUserId || isSuper) && (
                <button
                  type="button"
                  onClick={() => void handleDelete(c)}
                  aria-label="Apagar comentário"
                  className="text-muted-foreground hover:text-destructive shrink-0 cursor-pointer p-1"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, 500))}
          onKeyDown={(e) => {
            if (e.key === "Enter") void handleSend();
          }}
          placeholder={currentUserId ? "Escreva um comentário…" : "Entre na sua conta para comentar"}
          aria-label="Escrever comentário"
          className="flex-1 h-10 rounded-full bg-background/60 border border-border/40 px-4 text-sm outline-none focus:border-primary/60 transition-colors"
        />
        <button
          type="button"
          onClick={() => void handleSend()}
          disabled={!draft.trim() || sending}
          aria-label="Enviar comentário"
          className="w-10 h-10 rounded-full gradient-primary text-primary-foreground flex items-center justify-center shrink-0 disabled:opacity-40 cursor-pointer"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}

/** Player do feed: tocar pausa/continua, velocidade 1x/1.5x/2x, arrastar
 *  para cima pula para o próximo post e, com a rolagem automática ligada,
 *  ao terminar rola sozinho para o próximo vídeo/post. */
function VideoFeedPlayer({ src, rolagemAuto }: { src: string; rolagemAuto: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const toqueY = useRef<number | null>(null);
  const [velocidade, setVelocidade] = useState(1);

  function proximoPost() {
    const atual = ref.current?.closest("article");
    const proximo = atual?.nextElementSibling as HTMLElement | null;
    proximo?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div
      className="relative w-full h-full"
      onTouchStart={(e) => { toqueY.current = e.touches[0]?.clientY ?? null; }}
      onTouchEnd={(e) => {
        const inicio = toqueY.current;
        toqueY.current = null;
        const fim = e.changedTouches[0]?.clientY;
        if (inicio != null && fim != null && inicio - fim > 60) proximoPost();
      }}
    >
      <video
        ref={ref}
        controls
        playsInline
        preload="metadata"
        src={src}
        className="w-full h-full"
        onClick={() => {
          const v = ref.current;
          if (!v) return;
          if (v.paused) void v.play(); else v.pause();
        }}
        onEnded={() => { if (rolagemAuto) proximoPost(); }}
      />
      <div className="absolute bottom-12 right-2 z-10 flex gap-1">
        {[1, 1.5, 2].map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => {
              setVelocidade(v);
              if (ref.current) ref.current.playbackRate = v;
            }}
            className={`px-2 py-1 rounded-full text-[11px] font-bold backdrop-blur-md cursor-pointer ${
              velocidade === v ? "bg-primary text-primary-foreground" : "bg-black/55 text-white/90"
            }`}
          >
            {v}x
          </button>
        ))}
      </div>
    </div>
  );
}

function FeedPost({
  item,
  likeCount,
  commentCount,
  liked,
  onToggleLike,
  onHashtag,
  onTopic,
  currentUserId,
  authorName,
  isSuper,
  onCommentDelta,
  rolagemAuto,
}: {
  item: LibraryItem;
  likeCount: number;
  commentCount: number;
  liked: boolean;
  onToggleLike: () => void;
  onHashtag: (tag: string) => void;
  onTopic: (topic: string) => void;
  currentUserId: string | null;
  authorName: string;
  isSuper: boolean;
  onCommentDelta: (delta: number) => void;
  rolagemAuto: boolean;
}) {
  const [showLightbox, setShowLightbox] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [burst, setBurst] = useState(0);
  const lastTapRef = useRef(0);
  const isVideo = item.item_type === "video";
  const isImage = item.item_type === "image";
  const isCarousel = item.item_type === "carousel";
  const isAudio = item.item_type === "audio";
  const isPdf = item.item_type === "pdf";
  const isHeyzine = item.item_type === "heyzine";
  const isLink = item.item_type === "link";
  const cover = item.cover_url || (isImage || isCarousel ? item.url : null);
  const Icon = isCarousel ? BookOpen : isAudio ? Headphones : isImage ? ImageIcon : isVideo ? Play : isPdf ? BookOpen : isHeyzine ? FileText : ExternalLink;
  const typeLabel = isCarousel ? "Carrossel" : isAudio ? "Áudio" : isImage ? "Imagem" : isVideo ? "Vídeo" : isPdf ? "Livrinho" : isHeyzine ? "Flipbook" : "Link";

  // Vídeo inline: YouTube embutido, arquivo direto em <video>, resto abre fora.
  // Pago NÃO toca inline: mostra só a capa com o cadeado (mesma regra do card antigo).
  const locked = item.is_paid;
  const youtubeId = isVideo ? youtubeIdDe(item.url || "") : null;
  const isDirectVideo = isVideo && /\.(mp4|webm|mov|m4v)(\?|$)/i.test(item.url || "");
  const videoInline = !locked && (youtubeId || isDirectVideo);

  // Download direto só de PDF gratuito (premium continua bloqueado).
  const podeBaixar = isPdf && !item.is_paid && !!item.url;

  // Toque duplo na mídia = curtir (estilo Instagram), com coraçãozão.
  function handleMediaTap() {
    const now = Date.now();
    if (now - lastTapRef.current < 320) {
      lastTapRef.current = 0;
      if (!liked) onToggleLike();
      setBurst((b) => b + 1);
    } else {
      lastTapRef.current = now;
    }
  }

  const handleOpen = (e: React.MouseEvent) => {
    if (item.is_paid) {
      e.preventDefault();
      alert("Conteúdo premium — em breve disponível para compra.");
      return;
    }
    if (isImage && !item.narrated) {
      e.preventDefault();
      setShowLightbox(true);
      return;
    }
  };

  const handleDownload = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void baixarArquivo(item.url, nomeArquivoPdf(item.title));
  };

  // PDF abre na página do leitor (PDF grandão para ler), não no arquivo cru.
  // Carrossel/flipbook/imagem narrada também abrem o visualizador;
  // vídeo não embutível abre fora, em nova aba.
  const viewerHref =
    isCarousel || (isImage && item.narrated) || (isPdf && !locked)
      ? `/biblioteca/${item.id}`
      : undefined;
  const externalHref = isVideo && !videoInline ? item.url : undefined;

  return (
    <article className="relative rounded-[24px] md:rounded-[28px] overflow-hidden bg-black text-white shadow-2xl scroll-mt-3">
      {/* Cabeçalho do post */}
      <div className="absolute top-0 inset-x-0 z-20 flex items-center justify-between gap-3 px-4 pt-4 md:px-6 pointer-events-none [&_button]:pointer-events-auto">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md text-white text-xs font-semibold shrink-0">
            {typeLabel}
          </span>
          {item.topic?.trim() && (
            <button
              type="button"
              onClick={() => onTopic(item.topic!.trim())}
              className="px-2.5 py-1 rounded-full bg-primary/85 text-primary-foreground text-xs font-semibold shrink-0 hover:bg-primary transition-colors cursor-pointer"
            >
              {item.topic.trim()}
            </button>
          )}
          {formatData(item.created_at) && (
            <span className="text-xs text-white/85 drop-shadow shrink-0">{formatData(item.created_at)}</span>
          )}
        </div>
        {item.is_paid && (
          <span className="px-2 py-1 rounded-lg bg-warning/90 text-warning-foreground text-xs font-bold flex items-center gap-1 shrink-0">
            <Lock className="h-3 w-3" />
            R$ {((item.price_cents ?? 0) / 100).toFixed(2)}
          </span>
        )}
      </div>

      {/* Mídia primeiro, igual rede social */}
      <div className="relative w-full" onDoubleClick={handleMediaTap} onTouchEnd={handleMediaTap}>
        {isVideo && videoInline ? (
          <div className="relative w-full h-[76dvh] md:h-[calc(100dvh-110px)] md:max-h-[940px] min-h-[420px] overflow-hidden bg-black [&_iframe]:w-full [&_iframe]:h-full [&_video]:object-contain">
            <button
              type="button"
              onClick={() => setShowLightbox(true)}
              aria-label="Abrir vídeo maior"
              title="Abrir maior"
              className="absolute top-14 right-3 z-10 px-2.5 py-1 rounded-full bg-black/55 text-white/90 text-[11px] font-semibold backdrop-blur-md hover:bg-black/80 transition-colors cursor-pointer"
            >
              Abrir maior
            </button>
            {youtubeId ? (
              <iframe
                src={`https://www.youtube.com/embed/${youtubeId}`}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                title={item.title}
              />
            ) : (
              <VideoFeedPlayer src={item.url} rolagemAuto={rolagemAuto} />
            )}
          </div>
        ) : isAudio && !locked ? (
          <div className="min-h-[46dvh] flex flex-col justify-center bg-gradient-to-br from-primary/30 to-black p-6 md:p-10">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-11 h-11 rounded-full gradient-primary flex items-center justify-center shrink-0 shadow-glow">
                <Headphones className="h-5 w-5 text-primary-foreground" />
              </div>
              <p className="text-sm font-medium">Ouvir áudio</p>
            </div>
            <audio controls preload="metadata" src={item.url} className="w-full" />
          </div>
        ) : isLink ? (
          locked ? (
            <button
              type="button"
              onClick={handleOpen}
              className="w-full min-h-[46dvh] flex items-center gap-3 bg-gradient-to-br from-primary/30 to-black p-6 md:p-10 cursor-pointer text-left"
            >
              <Lock className="h-8 w-8 text-warning shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium truncate">{item.url}</span>
                <span className="block text-xs text-muted-foreground">Conteúdo premium</span>
              </span>
            </button>
          ) : (
            <a
              href={item.url}
              target="_blank"
              rel="noreferrer"
              className="min-h-[46dvh] flex items-center gap-3 bg-gradient-to-br from-primary/30 to-black p-6 md:p-10"
            >
              <ExternalLink className="h-8 w-8 text-primary shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium truncate">{item.url}</span>
                <span className="block text-xs text-muted-foreground">Abrir site em nova aba</span>
              </span>
            </a>
          )
        ) : (
          <a
            href={viewerHref ?? externalHref}
            target={externalHref ? "_blank" : undefined}
            rel={externalHref ? "noreferrer" : undefined}
            onClick={handleOpen}
            className="group block relative w-full h-[76dvh] md:h-[calc(100dvh-110px)] md:max-h-[940px] min-h-[420px] overflow-hidden bg-gradient-to-br from-primary/30 to-black cursor-pointer"
          >
            {cover ? (
              <img src={cover} alt={item.title} className="absolute inset-0 w-full h-full object-cover" />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                <Icon className="h-24 w-24 text-white/40" />
              </div>
            )}
            {(isVideo || isImage) && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                <div className="w-14 h-14 rounded-full bg-black/60 flex items-center justify-center">
                  {isVideo ? (
                    <Play className="h-6 w-6 text-white ml-0.5" fill="white" />
                  ) : (
                    <ImageIcon className="h-6 w-6 text-white" />
                  )}
                </div>
              </div>
            )}
            {(isCarousel || isHeyzine || isPdf) && !locked && (
              <div className="absolute bottom-36 right-20 px-2.5 py-1.5 rounded-full bg-black/60 backdrop-blur-md text-white text-xs font-semibold flex items-center gap-1">
                <BookOpen className="h-3 w-3" /> {isPdf ? "Ler" : "Abrir"}
              </div>
            )}
            {podeBaixar && (
              <button
                type="button"
                onClick={handleDownload}
                aria-label={`Baixar ${item.title} em PDF`}
                title="Baixar PDF"
                className="absolute top-14 right-3 z-10 p-2.5 rounded-full bg-black/45 text-white/80 backdrop-blur-md border border-white/10 hover:bg-black/75 hover:text-white transition-colors cursor-pointer"
              >
                <Download className="h-4 w-4" />
              </button>
            )}
          </a>
        )}

        {/* Coraçãozão do toque duplo */}
        <AnimatePresence>
          {burst > 0 && (
            <motion.div
              key={burst}
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1.15, opacity: 1 }}
              exit={{ scale: 1.4, opacity: 0 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
              onAnimationComplete={() => setBurst(0)}
              className="absolute inset-0 flex items-center justify-center pointer-events-none"
            >
              <Heart className="h-24 w-24 text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.45)]" fill="currentColor" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Curtir e comentar */}
      <div className="absolute right-3 bottom-32 md:bottom-36 z-20 flex flex-col items-center gap-5">
        <button
          type="button"
          onClick={onToggleLike}
          aria-label={liked ? "Descurtir" : "Curtir"}
          className="flex flex-col items-center gap-1 cursor-pointer group text-white drop-shadow"
        >
          <motion.span whileTap={{ scale: 1.35 }} className="inline-flex">
            <Heart
              className={`h-9 w-9 md:h-10 md:w-10 transition-colors ${liked ? "text-rose-500" : "text-white group-hover:text-rose-400"}`}
              fill={liked ? "currentColor" : "none"}
            />
          </motion.span>
          <span className="text-xs font-bold">{likeCount}</span>
        </button>
        <button
          type="button"
          onClick={() => setCommentsOpen((v) => !v)}
          aria-label="Comentários"
          className="flex flex-col items-center gap-1 cursor-pointer group text-white drop-shadow"
        >
          <MessageCircle className="h-9 w-9 md:h-10 md:w-10 text-white group-hover:text-rose-300 transition-colors" />
          <span className="text-xs font-bold">{commentCount}</span>
        </button>
      </div>

      {/* Legenda sobreposta embaixo, estilo TikTok */}
      <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/85 via-black/45 to-transparent pt-20 pb-4 pr-20 pointer-events-none [&_button]:pointer-events-auto [&_a]:pointer-events-auto">
        <Legenda title={item.title} description={item.description} onHashtag={onHashtag} />
      </div>

      {/* Ações do post */}
      <div className="flex items-center gap-2 px-4 md:px-6 pt-3">
        {isPdf && !item.is_paid && (
          <Link
            to="/biblioteca/$id"
            params={{ id: item.id }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl gradient-primary text-primary-foreground text-sm font-semibold shadow-glow"
          >
            <BookOpen className="h-4 w-4" /> Ler livrinho
          </Link>
        )}
        {isPdf && item.is_paid && (
          <button
            type="button"
            onClick={handleOpen}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border bg-secondary/50 text-sm font-semibold text-muted-foreground cursor-pointer"
          >
            <Lock className="h-4 w-4" /> Conteúdo premium
          </button>
        )}
        {isCarousel && (
          <Link
            to="/biblioteca/$id"
            params={{ id: item.id }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl gradient-primary text-primary-foreground text-sm font-semibold shadow-glow"
          >
            <BookOpen className="h-4 w-4" /> Ver carrossel
          </Link>
        )}
        {isHeyzine && (
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl gradient-primary text-primary-foreground text-sm font-semibold shadow-glow"
          >
            <ExternalLink className="h-4 w-4" /> Abrir flipbook
          </a>
        )}
        {isImage && item.narrated && (
          <Link
            to="/biblioteca/$id"
            params={{ id: item.id }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl gradient-primary text-primary-foreground text-sm font-semibold shadow-glow"
          >
            <BookOpen className="h-4 w-4" /> Ver com narração
          </Link>
        )}
      </div>

      {/* Comentários */}
      {commentsOpen && (
        <PostComments
          itemId={item.id}
          currentUserId={currentUserId}
          authorName={authorName}
          isSuper={isSuper}
          onCommentDelta={onCommentDelta}
        />
      )}

      <AnimatePresence>
        {showLightbox && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
            onClick={() => setShowLightbox(false)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative max-w-4xl max-h-[90vh] w-full"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                onClick={() => setShowLightbox(false)}
                className="absolute -top-3 -right-3 z-10 w-8 h-8 rounded-full bg-background/80 flex items-center justify-center hover:bg-background transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
              {isVideo && youtubeId ? (
                <div className="w-full aspect-video rounded-xl overflow-hidden bg-black">
                  <iframe
                    src={`https://www.youtube.com/embed/${youtubeId}?autoplay=1`}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    title={item.title}
                  />
                </div>
              ) : isVideo && isDirectVideo ? (
                <video controls autoPlay src={item.url} className="w-full max-h-[80vh] rounded-xl bg-black" />
              ) : (
                <img
                  src={item.url || item.cover_url || ""}
                  alt={item.title}
                  className="w-full h-full object-contain rounded-xl"
                />
              )}
              <div className="mt-3 text-center">
                <h3 className="font-semibold text-white">{item.title}</h3>
                {item.description && (
                  <p className="text-sm text-white/70 mt-1">{item.description}</p>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </article>
  );
}
