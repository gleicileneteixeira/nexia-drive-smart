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
  const [typeTab, setTypeTab] = useState<"all" | "images" | "videos" | "docs">("all");
  const [topicTab, setTopicTab] = useState<string>("all");
  const [query, setQuery] = useState("");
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

  // Feed: mais novo primeiro (created_at desc). O fetch já ordena por
  // sort_order + created_at, mas o feed manda a data: reordena aqui.
  const items = (data ?? [])
    .filter((i) => {
      if (moduleTab !== "all" && i.module_type !== moduleTab) return false;
      if (topicTab !== "all" && (i.topic?.trim() ?? "") !== topicTab) return false;
      if (typeTab === "images") return i.item_type === "image" || i.item_type === "carousel";
      if (typeTab === "videos") return i.item_type === "video";
      if (typeTab === "docs") return i.item_type === "pdf" || i.item_type === "heyzine" || i.item_type === "link";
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
    <div className="mx-auto max-w-2xl px-4 py-8 md:py-12 space-y-6">
      <header>
        <p className="text-sm uppercase tracking-widest text-primary-glow font-semibold">Feed de Aprendizado</p>
        <h1 className="text-3xl md:text-5xl font-display font-bold mt-2">
          Feed de <span className="gradient-text">Aprendizado</span>
        </h1>
        <p className="text-muted-foreground mt-2 max-w-2xl text-sm md:text-base">
          Livrinhos virtuais, apostilas, vídeos e conteúdo premium pra turbinar sua aprovação.
        </p>

        {/* Busca pela descrição e hashtags (ex.: cadeirinha, #placas) */}
        <div className="relative mt-6">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por palavra ou #hashtag…"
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
        {query.trim() && !isLoading && (
          <p className="text-xs text-muted-foreground mt-2">
            {items.length} {items.length === 1 ? "resultado" : "resultados"} para “{query.trim()}”
          </p>
        )}

        {/* Filtro por módulo */}
        <div className="flex gap-1.5 p-1 rounded-xl bg-background/50 border border-border/20 self-start shrink-0 mt-4 w-fit">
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
            <span>🧠</span> Psico
          </button>
          <button
            onClick={() => setModuleTab("direcao")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
              moduleTab === "direcao"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span>🚗</span> Direção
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
            <Play className="h-3 w-3" /> Vídeos
          </button>
          <button
            onClick={() => setTypeTab("docs")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
              typeTab === "docs"
                ? "bg-success text-success-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <FileText className="h-3 w-3" /> Documentos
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
      <div className="space-y-5">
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
          />
        ))}
      </div>
    </div>
  );
}

/** Sem acento, minúsculo — para a busca casar "cadeirinha" com "#Cadeirinha". */
function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/** Busca no título + descrição (as hashtags moram na descrição). */
function matchesQuery(item: LibraryItem, q: string): boolean {
  const termos = normalizar(q).replace(/#/g, " ").split(/\s+/).filter(Boolean);
  if (termos.length === 0) return true;
  const alvo = normalizar(`${item.title} ${item.description ?? ""}`);
  return termos.every((t) => alvo.includes(t));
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
    t.split(/(#[\p{L}\p{N}_]+)/gu).map((parte, i) =>
      parte.startsWith("#") ? (
        <button
          key={i}
          type="button"
          onClick={() => onHashtag(parte)}
          className="text-primary font-medium hover:underline cursor-pointer"
        >
          {parte}
        </button>
      ) : (
        <span key={i}>{parte}</span>
      ),
    );

  return (
    <div className="px-4 md:px-5">
      <h2 className="font-semibold leading-tight text-base md:text-lg">{title}</h2>
      {texto && (
        <p className={`text-sm text-muted-foreground mt-1 leading-relaxed whitespace-pre-wrap ${longa && !expanded ? "line-clamp-2" : ""}`}>
          {renderTexto(texto)}
        </p>
      )}
      {longa && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="text-xs font-semibold text-foreground/80 hover:text-foreground mt-1 cursor-pointer"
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
    <div className="px-4 md:px-5 pb-4 space-y-3">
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
    <article className="glass rounded-3xl overflow-hidden">
      {/* Cabeçalho do post */}
      <div className="flex items-center justify-between gap-3 px-4 pt-4 md:px-5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2 py-1 rounded-lg glass text-xs font-medium shrink-0">
            {typeLabel}
          </span>
          {item.topic?.trim() && (
            <button
              type="button"
              onClick={() => onTopic(item.topic!.trim())}
              className="px-2 py-1 rounded-lg bg-primary/15 text-primary text-xs font-semibold shrink-0 hover:bg-primary/25 transition-colors cursor-pointer"
            >
              {item.topic.trim()}
            </button>
          )}
          {formatData(item.created_at) && (
            <span className="text-xs text-muted-foreground shrink-0">{formatData(item.created_at)}</span>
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
      <div className="relative px-4 pt-3 md:px-5" onDoubleClick={handleMediaTap} onTouchEnd={handleMediaTap}>
        {isVideo && videoInline ? (
          <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black">
            <button
              type="button"
              onClick={() => setShowLightbox(true)}
              aria-label="Abrir vídeo maior"
              title="Abrir maior"
              className="absolute top-2 right-2 z-10 px-2.5 py-1 rounded-full bg-black/55 text-white/90 text-[11px] font-semibold backdrop-blur-md hover:bg-black/80 transition-colors cursor-pointer"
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
              <video controls preload="metadata" src={item.url} className="w-full h-full" />
            )}
          </div>
        ) : isAudio && !locked ? (
          <div className="rounded-2xl border border-border bg-secondary/40 p-4">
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
              className="w-full flex items-center gap-3 rounded-2xl border border-border bg-secondary/40 p-4 hover:bg-accent/30 transition-colors cursor-pointer text-left"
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
              className="flex items-center gap-3 rounded-2xl border border-border bg-secondary/40 p-4 hover:bg-accent/30 transition-colors"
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
            className="group block relative rounded-2xl overflow-hidden bg-gradient-to-br from-primary/20 to-primary-glow/20 cursor-pointer"
          >
            {cover ? (
              <img src={cover} alt={item.title} className="w-full max-h-[520px] object-cover" />
            ) : (
              <div className="w-full aspect-[16/9] flex items-center justify-center">
                <Icon className="h-16 w-16 text-primary/50" />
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
              <div className="absolute bottom-3 right-3 px-2 py-1 rounded-lg bg-black/60 text-white text-xs font-medium flex items-center gap-1">
                <BookOpen className="h-3 w-3" /> {isPdf ? "Ler" : "Abrir"}
              </div>
            )}
            {podeBaixar && (
              <button
                type="button"
                onClick={handleDownload}
                aria-label={`Baixar ${item.title} em PDF`}
                title="Baixar PDF"
                className="absolute bottom-2 right-2 z-10 p-2 rounded-full bg-black/45 text-white/80 backdrop-blur-md border border-white/10 hover:bg-black/75 hover:text-white transition-colors cursor-pointer"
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
      <div className="flex items-center gap-4 px-4 md:px-5 pt-3">
        <button
          type="button"
          onClick={onToggleLike}
          aria-label={liked ? "Descurtir" : "Curtir"}
          className="flex items-center gap-1.5 cursor-pointer group"
        >
          <motion.span whileTap={{ scale: 1.35 }} className="inline-flex">
            <Heart
              className={`h-6 w-6 transition-colors ${liked ? "text-rose-500" : "text-foreground/80 group-hover:text-rose-500"}`}
              fill={liked ? "currentColor" : "none"}
            />
          </motion.span>
          <span className="text-sm font-semibold">{likeCount}</span>
        </button>
        <button
          type="button"
          onClick={() => setCommentsOpen((v) => !v)}
          aria-label="Comentários"
          className="flex items-center gap-1.5 cursor-pointer group"
        >
          <MessageCircle className="h-6 w-6 text-foreground/80 group-hover:text-primary transition-colors" />
          <span className="text-sm font-semibold">{commentCount}</span>
        </button>
      </div>

      {/* Legenda embaixo da mídia */}
      <div className="pt-2">
        <Legenda title={item.title} description={item.description} onHashtag={onHashtag} />
      </div>

      {/* Ações do post */}
      <div className="flex items-center gap-2 px-4 md:px-5 pt-3 pb-4">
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
