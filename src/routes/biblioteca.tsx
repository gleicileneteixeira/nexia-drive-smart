import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useState, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchLibraryItems, definirPrivadoLibraryItem, excluirLibraryItem, trocarCapaLibraryItem, SUPER_ADMIN_EMAIL, CRONOGRAMA_BOOK_KEY, fetchCronogramaBookId, type LibraryItem } from "@/lib/library";
import { FeedItemForm } from "@/components/FeedPostarForm";
import { VideoTutorialsPanel } from "@/components/FeedVideosTutoriais";
import { supabase } from "@/integrations/supabase/client";
import {
  fetchSocialCounts,
  toggleLike,
  fetchMyPins,
  togglePin,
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
  Pin,
  Send,
  Trash2,
  SlidersHorizontal,
  LayoutGrid,
  Rows3,
  Check,
  Plus,
  Pencil,
  Eye,
  EyeOff,
  ImagePlus,
  ArrowUp,
  ArrowDown,
  Video,
  MoreVertical,
  Scale,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { baixarArquivo, nomeArquivoPdf } from "@/lib/download";
import { useAcessoOferta } from "@/lib/entitlements";
import { useVerComoUsuaria } from "@/lib/ver-como";
import { PdfLivrinhoFeed } from "@/components/PdfLivrinhoFeed";
import { VisualizadorImagemFeed } from "@/components/VisualizadorImagemFeed";
import { narrarTextoPdf, pararNarracaoPdf } from "@/lib/narracao-pdf";
import { MATERIAIS_ESTUDO, materialEstudoDeValor } from "@/lib/materiais-estudo";

export const Route = createFileRoute("/biblioteca")({
  component: BibliotecaPage,
  head: () => ({
    meta: [
      { title: "Sala de Aula — CNH Fora da Caixinha" },
      { name: "description", content: "Livros, apostilas e materiais complementares para sua prova do DETRAN." },
    ],
  }),
});

// Feed da Galeria estilo rede social: vídeo/imagem primeiro, legenda embaixo
// (com ler mais/ler menos e hashtags), curtir e comentar em cada post, e
// busca pela descrição/hashtags. Postar/editar é aqui no Feed (super
// admin): botão Postar abre os mesmos campos de antes; a grade de
// postados concentra editar/ocultar/privado/excluir/capa/subir novo.
function BibliotecaPage() {
  const { user, profile } = useAuth();
  const isSuperReal = user?.email === SUPER_ADMIN_EMAIL;
  const isSuper = isSuperReal && !useVerComoUsuaria(isSuperReal);
  const acesso = useAcessoOferta(user?.id, profile?.access_reason, isSuper);
  const queryClient = useQueryClient();
  // Super admin vê também os privados (published=false + is_private/mapa);
  // aluna só recebe publicado e não-privado (filtro em fetchLibraryItems,
  // antes de assinar URL). Rascunho comum não entra no Feed nem para ela.
  const { data, isLoading, error } = useQuery({
    queryKey: ["library", "published", isSuper],
    queryFn: () => fetchLibraryItems(isSuper, { isSuperAdmin: isSuper }),
  });

  async function handleTogglePrivate(item: LibraryItem, privado: boolean) {
    try {
      await definirPrivadoLibraryItem(item, privado);
      toast.success(privado ? "Ocultado: privado, só você vê." : "Visível para as alunas de novo.");
      await queryClient.invalidateQueries({ queryKey: ["library"] });
    } catch (e: any) {
      toast.error(`Não foi possível ${privado ? "ocultar" : "mostrar"}: ${e?.message ?? "erro"}`);
    }
  }

  async function handleChangeCover(item: LibraryItem, file: File | null) {
    try {
      await trocarCapaLibraryItem(item, file);
      toast.success(file ? "Capa trocada." : "Voltou a capa do PDF.");
      await queryClient.invalidateQueries({ queryKey: ["library"] });
    } catch (e: any) {
      toast.error(`Não foi possível trocar a capa: ${e?.message ?? "erro"}`);
    }
  }

  // Formulário de postar/editar dentro do Feed (só super admin).
  const [formulario, setFormulario] = useState<{ editing: LibraryItem | null } | null>(null);
  const [videosAbertos, setVideosAbertos] = useState(false);
  const { data: cronogramaBookId = null } = useQuery({
    queryKey: ["admin", "cronograma-book"],
    queryFn: fetchCronogramaBookId,
    enabled: isSuper,
  });

  async function handleDeleteItem(item: LibraryItem) {
    if (!confirm(`Excluir "${item.title}" da Sala de Aula?`)) return;
    try {
      await excluirLibraryItem(item);
      if (cronogramaBookId === item.id) {
        await supabase.from("app_settings").delete().eq("key", CRONOGRAMA_BOOK_KEY);
        await queryClient.invalidateQueries({ queryKey: ["admin", "cronograma-book"] });
      }
      toast.success("Post/PDF excluído.");
      await queryClient.invalidateQueries({ queryKey: ["library"] });
    } catch (e: any) {
      toast.error(`Não foi possível excluir: ${e?.message ?? "erro"}`);
    }
  }

  // Reordenar na grade de postados (antes era arrastar no Super Admin):
  // troca o sort_order com o vizinho e grava os dois; erro aparece.
  async function moverItem(item: LibraryItem, dir: -1 | 1, lista: LibraryItem[]) {
    const i = lista.findIndex((x) => x.id === item.id);
    const vizinho = lista[i + dir];
    if (!vizinho) return;
    try {
      const a = item.sort_order ?? i + 1;
      const b = vizinho.sort_order ?? i + dir + 1;
      const r1 = await supabase.from("library_items").update({ sort_order: b }).eq("id", item.id);
      if (r1.error) throw r1.error;
      const r2 = await supabase.from("library_items").update({ sort_order: a }).eq("id", vizinho.id);
      if (r2.error) throw r2.error;
      await queryClient.invalidateQueries({ queryKey: ["library"] });
    } catch (e: any) {
      toast.error(`Não foi possível reordenar: ${e?.message ?? "erro"}`);
    }
  }

  const [moduleTab, setModuleTab] = useState<"all" | "teorico" | "psicotecnico" | "direcao" | "toxicologico">("all");
  // Regra dela (2026-12-20): Feed da página inicial é o ÚNICO que mostra
  // todas as categorias — e ele agora pede isso explicitamente com
  // ?module_type=todas. Dentro de uma categoria o Feed fica TRAVADO nela
  // por qualquer porta de entrada (barra de baixo, Meu perfil, paleta ou
  // link antigo sem parâmetro): vale o ?module_type=<categoria> da URL e,
  // sem parâmetro, a categoria ativa salva no aparelho. Busca, grade,
  // perfis, hashtags e "limpar filtros" nunca trazem outra categoria e
  // não existe opção "todos" dentro da categoria.
  const searchStr = useRouterState({ select: (st) => st.location.searchStr });
  const [moduloSalvo, setModuloSalvo] = useState<string | null>(() => {
    try { return localStorage.getItem("nexia:active_module"); } catch { return null; }
  });
  useEffect(() => {
    const atualizar = () => {
      try { setModuloSalvo(localStorage.getItem("nexia:active_module")); } catch { /* sem storage */ }
    };
    window.addEventListener("nexia:active_module:change", atualizar);
    return () => window.removeEventListener("nexia:active_module:change", atualizar);
  }, []);
  const categoriaParam = new URLSearchParams(searchStr).get("module_type") || new URLSearchParams(searchStr).get("category");
  const CATEGORIAS_FEED = ["teorico", "psicotecnico", "direcao", "toxicologico"] as const;
  const categoriaDaUrl = CATEGORIAS_FEED.find((c) => c === categoriaParam) ?? null;
  const categoriaDoAparelho = CATEGORIAS_FEED.find((c) => c === moduloSalvo) ?? null;
  const categoriaTravada = categoriaParam === "todas" ? null : (categoriaDaUrl ?? categoriaDoAparelho);
  const rotuloCategoriaTravada = categoriaTravada === "teorico" ? "Teórico"
    : categoriaTravada === "psicotecnico" ? "Psicotécnico"
    : categoriaTravada === "toxicologico" ? "Toxicológico" : "Prática";
  const [typeTab, setTypeTab] = useState<"all" | "images" | "videos" | "carousel" | "links" | "pdfs">("all");
  const [topicTab, setTopicTab] = useState<string>("all");
  // Macetes: entrada ÚNICA na fileira de assuntos, ao lado do Todos
  // (ideia de aluna aprovada por ela, 2026-12-21). Sem botão duplicado
  // no topo: o assunto marcado (perfil "macetes") é a fonte única.
  // Dentro da categoria, só macetes dela; na inicial, de todas. Post é
  // macete pela hashtag #macetes (campo "É macete") ou tópico "Macetes".
  const [query, setQuery] = useState("");
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [rolagemAuto, setRolagemAuto] = useState(() => {
    try { return localStorage.getItem("feed-rolagem-auto") === "1"; } catch { return false; }
  });
  const [social, setSocial] = useState<SocialCounts | null>(null);
  // Fixados POR USUÁRIA: os favoritos dela sobem para o topo do Feed DELA
  // (não muda o Feed de ninguém). Tabela library_pins, RLS só as linhas dela.
  const [meusFixados, setMeusFixados] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!user?.id) { setMeusFixados(new Set()); return; }
    let cancelled = false;
    fetchMyPins(user.id).then((pins) => { if (!cancelled) setMeusFixados(pins); });
    return () => { cancelled = true; };
  }, [user?.id]);
  async function handleTogglePin(itemId: string) {
    if (!user) { toast.error("Entre na sua conta para fixar."); return; }
    const fixado = meusFixados.has(itemId);
    setMeusFixados((prev) => { const n = new Set(prev); if (fixado) n.delete(itemId); else n.add(itemId); return n; });
    const ok = await togglePin(itemId, user.id, fixado);
    if (!ok) {
      setMeusFixados((prev) => { const n = new Set(prev); if (fixado) n.add(itemId); else n.delete(itemId); return n; });
      toast.error("Não foi possível fixar agora. Tente de novo.");
    } else {
      toast.success(fixado ? "Desfixado da sua Sala de Aula." : "Fixado no topo da sua Sala de Aula 📌");
    }
  }
  // Grade SÓ se ela marcar "Grade" (decisão dela, 2026-12-21): entrar no
  // Feed sempre abre no Feed, sem lembrar a grade da visita anterior.
  const [visao, setVisao] = useState<"feed" | "grade">("feed");
  // Carregamento preguiçoso tipo WhatsApp (pedido dela, 2026-12-30):
  // monta só um lote por vez e o próximo lote entra quando a pessoa
  // rola até perto do fim — nunca a Sala inteira de uma vez pesando.
  const [quantosFeed, setQuantosFeed] = useState(6);
  const [quantosGrade, setQuantosGrade] = useState(24);
  // Post só APARECE depois que a mídia carregou (pedido dela, 2026-12-30):
  // enquanto carrega fica escondido — sem tela preta, sem capa rosa de
  // espera, sem buraco. E libera ESTRITAMENTE NA ORDEM da Sala (correção
  // dela no mesmo dia): se o 2 carregar antes do 1, o 2 espera escondido
  // e só aparece depois do 1 — senão o 1 surgiria atrasado lá em cima,
  // onde a pessoa já passou e não volta para ver.
  const [prontosFeed, setProntosFeed] = useState<Set<string>>(new Set());
  const [prontosGrade, setProntosGrade] = useState<Set<string>>(new Set());
  // Quem já apareceu nunca some da tela (ex.: post novo entra no topo
  // ainda carregando): guarda os já liberados por filtro/visão atual.
  const [aparecidosFeed, setAparecidosFeed] = useState<{ ctx: string; chaves: Set<string> }>({ ctx: "", chaves: new Set() });
  const [aparecidosGrade, setAparecidosGrade] = useState<{ ctx: string; chaves: Set<string> }>({ ctx: "", chaves: new Set() });
  const marcarPronto = (setter: typeof setProntosFeed) => (chave: string) =>
    setter((prev) => { if (prev.has(chave)) return prev; const n = new Set(prev); n.add(chave); return n; });
  const sentinelaFeedRef = useRef<HTMLDivElement>(null);
  const sentinelaGradeRef = useRef<HTMLDivElement>(null);
  const [perfil, setPerfil] = useState<string | null>(null);
  // "Já visto" com dado real: só o que ESTA usuária abriu neste aparelho
  // (não há tabela de visualizações no servidor — sem registro, sem selo).
  const [vistos, setVistos] = useState<Set<string>>(new Set());
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`feed-vistos-${user?.id ?? "anon"}`);
      setVistos(new Set(raw ? (JSON.parse(raw) as string[]) : []));
    } catch { setVistos(new Set()); }
  }, [user?.id]);
  function marcarVisto(itemId: string) {
    setVistos((prev) => {
      if (prev.has(itemId)) return prev;
      const next = new Set(prev);
      next.add(itemId);
      try { localStorage.setItem(`feed-vistos-${user?.id ?? "anon"}`, JSON.stringify([...next])); } catch { /* sem storage */ }
      return next;
    });
  }
  function trocarVisao(v: "feed" | "grade") {
    setVisao(v);
  }
  function abrirPerfil(id: string | null) {
    // Trocou de assunto, continua onde está (decisão dela, 2026-12-21):
    // no Feed segue no Feed filtrado pelo assunto; a grade só aparece se
    // ela marcar "Grade". Limpa os outros filtros que esconderiam itens.
    setPerfil(id);
    setModuleTab(categoriaTravada ?? "all"); setTypeTab("all"); setTopicTab("all"); setQuery("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Filtro de módulo vem da URL (?module_type=teorico|psicotecnico|direcao)
  // e é reaplicado a cada mudança: assim "Estudar" cai direto no material
  // da categoria escolhida, mesmo já estando na biblioteca.
  useEffect(() => {
    setModuleTab(categoriaTravada ?? "all");
    setPerfil(null);
  }, [categoriaTravada]);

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

  // Desmarcou o kit de materiais no pedido = sem Sala de Aula.
  if (!acesso.carregando && !acesso.feed) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center space-y-4">
        <Lock className="h-10 w-10 mx-auto text-primary" />
        <h1 className="text-2xl font-display font-bold">Sala de Aula</h1>
        <p className="text-sm text-muted-foreground">
          A Sala de Aula faz parte do <b>Kit de materiais de apoio</b>. Como ela não foi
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
  // Base travada na categoria (Feed da inicial = tudo).
  const baseCategoria = categoriaTravada
    ? (data ?? []).filter((i) => i.module_type === categoriaTravada)
    : (data ?? []);
  // Todos de cada categoria (confirmação dela, 2026-12-21): puxa os
  // conteúdos completos classificados naquela categoria E os completos
  // SEM categoria, para completo sem classificação não sumir. Nunca
  // puxa completo classificado em OUTRA categoria. Na inicial
  // (categoriaTravada null), todos os completos. Macetes não usa esta
  // exceção: continua só da categoria travada.
  const semCategoria = (i: LibraryItem) =>
    ["", "all", "todas", "geral", "sem-categoria", "sem categoria"].includes((i.module_type ?? "").trim().toLowerCase());
  const completoDoTodos = (i: LibraryItem) =>
    ehCompleto(i) && (!categoriaTravada || i.module_type === categoriaTravada || semCategoria(i));
  const topics = [...new Set(baseCategoria.map((i) => i.topic?.trim()).filter(Boolean))] as string[];
  const hashtags = [...new Set(baseCategoria.flatMap((i) => hashtagsDe(i)))].sort();
  const filtroAtivo = (moduleTab !== "all" && moduleTab !== categoriaTravada) || typeTab !== "all" || topicTab !== "all" || !!query.trim() || !!perfil;
  function limparFiltros() {
    setModuleTab(categoriaTravada ?? "all"); setTypeTab("all"); setTopicTab("all"); setQuery(""); setPerfil(null);
  }

  // Assunto marcado (bolinha de material/categoria/macetes): vale no
  // Feed E na grade, sempre dentro da categoria travada.
  const itemDoPerfil = (i: LibraryItem) => {
    if (!perfil) return true;
    if (perfil === "todos") return completoDoTodos(i);
    if (perfil === "macetes") return ehMacete(i);
    if (perfil.startsWith("modulo:")) return i.module_type === perfil.slice(7);
    if (perfil.startsWith("topico:")) return (i.topic?.trim() ?? "") === perfil.slice(7);
    return materialDoItem(i) === perfil;
  };

  // Feed: mais novo primeiro (created_at desc). O fetch já ordena por
  // sort_order + created_at, mas o feed manda a data: reordena aqui.
  const filtrarItens = (lista: LibraryItem[]) => lista
    .filter((i) => {
      // Exceção só do Todos aberto: completo sem categoria entra junto
      // dos completos da categoria travada (nunca o de outra categoria).
      const excecaoTodosSemCategoria = perfil === "todos" && completoDoTodos(i) && semCategoria(i);
      if (categoriaTravada && i.module_type !== categoriaTravada && !excecaoTodosSemCategoria) return false;
      if (moduleTab !== "all" && i.module_type !== moduleTab && !excecaoTodosSemCategoria) return false;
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
    .filter((i) => matchesQuery(i, query));
  const items = filtrarItens((data ?? []).filter((i) => i.published || (isSuper && i.is_private)))
    .filter(itemDoPerfil)
    .sort((a, b) => {
      // Fixados dela primeiro; dentro de cada grupo, mais novo primeiro.
      const pa = meusFixados.has(a.id) ? 0 : 1;
      const pb = meusFixados.has(b.id) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
      if (tb !== ta) return tb - ta;
      return (a.sort_order ?? 0) - (b.sort_order ?? 0);
    });

  // Perfis clicáveis: os 9 materiais + categorias existentes (módulos e
  // tópicos que não são um dos 9). Contagem real dos itens visíveis.
  const visiveis = baseCategoria.filter((i) => i.published || (isSuper && i.is_private));
  const perfis = [
    {
      // "Todos" NÃO é tudo do Feed (correção dela, 2026-12-21): é o
      // conteúdo COMPLETO da categoria — resumão, livrinho/manual com
      // todos os conteúdos juntos. Dentro da categoria, só os completos
      // dela + os completos sem categoria (para não sumirem); na
      // inicial, os completos de todas. Sempre visível.
      id: "todos",
      label: "Todos",
      icon: "✨",
      // Contagem da MESMA fonte que abre: classificados da categoria
      // + completos sem categoria (visiveis é só a categoria travada).
      count: (data ?? []).filter((i) => (i.published || (isSuper && i.is_private)) && completoDoTodos(i)).length,
    },
    {
      id: "macetes",
      label: "Macetes",
      icon: "🪄",
      count: visiveis.filter((i) => ehMacete(i)).length,
    },
    ...MATERIAIS_ESTUDO.map((m) => ({
      id: m.id as string,
      label: m.label,
      icon: m.icon,
      count: visiveis.filter((i) => materialDoItem(i) === m.id).length,
    })),
    ...(["psicotecnico", "direcao", "toxicologico"] as const).map((mod) => ({
      id: `modulo:${mod}`,
      label: mod === "psicotecnico" ? "Psicotécnico" : mod === "toxicologico" ? "Toxicológico" : "Prático",
      icon: mod === "psicotecnico" ? "🧠" : mod === "toxicologico" ? "🧪" : "🚗",
      count: visiveis.filter((i) => i.module_type === mod).length,
    })),
    ...topics
      .filter((t) => !materialEstudoDeValor(t))
      .map((t) => ({
        id: `topico:${t}`,
        label: t,
        icon: "🏷️",
        count: visiveis.filter((i) => (i.topic?.trim() ?? "") === t).length,
      })),
  ].filter((pf) => !categoriaTravada || pf.id === "todos" || pf.id === "macetes" || pf.id === `modulo:${categoriaTravada}` || (categoriaTravada === "teorico" && MATERIAIS_ESTUDO.some((m) => m.id === pf.id)))
    .filter((pf) => pf.count > 0 || pf.id === "todos" || pf.id === "macetes" || MATERIAIS_ESTUDO.some((m) => m.id === pf.id));
  const perfilAtual = perfis.find((pf) => pf.id === perfil) ?? null;
  // Grade de postados da super admin inclui rascunho e privado (para
  // editar); aluna vê na grade só o publicado, igual ao Feed.
  const gradeBase = isSuper
    ? filtrarItens(data ?? []).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    : items;
  const gradeItems = [...new Map(gradeBase.map((i) => [i.id, i])).values()]
    // Grade só da categoria travada e do assunto marcado.
    .filter((i) => !categoriaTravada || i.module_type === categoriaTravada || (perfil === "todos" && completoDoTodos(i) && semCategoria(i)))
    .filter(itemDoPerfil);

  // Lote atual + fila de carregamento: só alguns carregam por vez
  // (feed 2, grade 6) para não pesar; conforme um fica pronto, o
  // próximo da fila começa (aparecer é outra trava, a da ordem,
  // logo abaixo). Pronto é por id+capa+url:
  // trocou a capa/assinatura, espera carregar de novo escondido.
  const chaveMidia = (i: LibraryItem) => `${i.id}|${i.cover_url ?? ""}|${i.url ?? ""}`;
  const loteFeed = items.slice(0, quantosFeed);
  const loteGrade = gradeItems.slice(0, quantosGrade);
  const liberados = (lote: LibraryItem[], prontos: Set<string>, simultaneos: number) => {
    let vagas = simultaneos;
    const livres = new Set<string>();
    for (const i of lote) {
      const chave = chaveMidia(i);
      if (prontos.has(chave)) livres.add(chave);
      else if (vagas > 0) { livres.add(chave); vagas -= 1; }
    }
    return livres;
  };
  const liberadosFeed = liberados(loteFeed, prontosFeed, 2);
  const liberadosGrade = liberados(loteGrade, prontosGrade, 6);
  const loteFeedPronto = loteFeed.every((i) => prontosFeed.has(chaveMidia(i)));
  const loteGradePronto = loteGrade.every((i) => prontosGrade.has(chaveMidia(i)));

  // Liberação na ordem: só aparece a fila inicial já carregada, sem
  // pular ninguém — o primeiro ainda carregando segura todos os de
  // baixo, mesmo os que já carregaram escondidos. Quando ele fica
  // pronto, ele e os seguintes já prontos aparecem juntos, na ordem.
  const prefixoPronto = (lote: LibraryItem[], prontos: Set<string>) => {
    const vis = new Set<string>();
    for (const i of lote) {
      const chave = chaveMidia(i);
      if (!prontos.has(chave)) break;
      vis.add(chave);
    }
    return vis;
  };
  const contextoSala = [visao, perfil ?? "", moduleTab, typeTab, topicTab, query, categoriaTravada ?? ""].join("|");
  const prefixoFeed = prefixoPronto(loteFeed, prontosFeed);
  const prefixoGrade = prefixoPronto(loteGrade, prontosGrade);
  const visiveisFeed = new Set([...(aparecidosFeed.ctx === contextoSala ? aparecidosFeed.chaves : []), ...prefixoFeed]);
  const visiveisGrade = new Set([...(aparecidosGrade.ctx === contextoSala ? aparecidosGrade.chaves : []), ...prefixoGrade]);
  const chavePrefixoFeed = [...prefixoFeed].join("\n");
  const chavePrefixoGrade = [...prefixoGrade].join("\n");
  useEffect(() => {
    if (!prefixoFeed.size) return;
    setAparecidosFeed((prev) => {
      const base = prev.ctx === contextoSala ? prev.chaves : new Set<string>();
      if ([...prefixoFeed].every((c) => base.has(c))) return prev.ctx === contextoSala ? prev : { ctx: contextoSala, chaves: base };
      return { ctx: contextoSala, chaves: new Set([...base, ...prefixoFeed]) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chavePrefixoFeed, contextoSala]);
  useEffect(() => {
    if (!prefixoGrade.size) return;
    setAparecidosGrade((prev) => {
      const base = prev.ctx === contextoSala ? prev.chaves : new Set<string>();
      if ([...prefixoGrade].every((c) => base.has(c))) return prev.ctx === contextoSala ? prev : { ctx: contextoSala, chaves: base };
      return { ctx: contextoSala, chaves: new Set([...base, ...prefixoGrade]) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chavePrefixoGrade, contextoSala]);

  // Trocou filtro/assunto/visão: volta ao primeiro lote.
  useEffect(() => { setQuantosFeed(6); setQuantosGrade(24); },
    [visao, perfil, moduleTab, typeTab, topicTab, query, categoriaTravada]);
  // Sentinelas: perto do fim da rolagem, monta o próximo lote — mas só
  // depois que o lote atual inteiro já apareceu (senão, com os posts
  // escondidos carregando, a sentinela nasceria visível e puxaria a
  // Sala inteira de uma vez).
  useEffect(() => {
    const alvos: [HTMLElement | null, () => void][] = [
      [sentinelaFeedRef.current, () => { if (loteFeedPronto) setQuantosFeed((q) => Math.min(q + 6, items.length)); }],
      [sentinelaGradeRef.current, () => { if (loteGradePronto) setQuantosGrade((q) => Math.min(q + 24, gradeItems.length)); }],
    ];
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) {
        const alvo = alvos.find(([el]) => el === e.target);
        alvo?.[1]();
      }
    }, { rootMargin: "900px" });
    alvos.forEach(([el]) => { if (el) io.observe(el); });
    return () => io.disconnect();
  }, [items.length, gradeItems.length, quantosFeed, quantosGrade, visao, loteFeedPronto, loteGradePronto]);

  // "Subir novo" dentro de um material/categoria herda automaticamente:
  // categoria (module_type), material/tópico e as hashtags mais usadas
  // ali — ela só confere, sem redigitar. Editável no formulário.
  const herancaSubirNovo = (() => {
    const modulo = categoriaTravada ?? (perfil?.startsWith("modulo:") ? perfil.slice(7) : moduleTab !== "all" ? moduleTab : undefined);
    const material = perfil && MATERIAIS_ESTUDO.some((m) => m.id === perfil)
      ? MATERIAIS_ESTUDO.find((m) => m.id === perfil)?.label
      : perfil?.startsWith("topico:") ? perfil.slice(7)
      : topicTab !== "all" ? topicTab : undefined;
    const base = gradeItemsHeranca(modulo, material);
    const contagem = new Map<string, number>();
    base.forEach((i) => hashtagsDe(i).forEach((t) => contagem.set(t, (contagem.get(t) ?? 0) + 1)));
    const tags = [...contagem.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t]) => t);
    if (query.trim().startsWith("#") && !tags.includes(query.trim())) tags.unshift(query.trim());
    if (perfil === "macetes" && !tags.includes("#macetes")) tags.unshift("#macetes");
    if (perfil === "todos" && !tags.includes("#conteudo-completo")) tags.unshift("#conteudo-completo");
    return { moduleType: material ? "teorico" : modulo, topic: material, hashtags: tags.join(" ") };
    function gradeItemsHeranca(mod?: string, mat?: string) {
      return (data ?? []).filter((i) =>
        (!mod || i.module_type === mod) &&
        (!mat || (i.topic?.trim() ?? "") === mat || materialDoItem(i) === perfil));
    }
  })();

  return (
    <div className="mx-auto w-full max-w-[1150px] px-2 sm:px-4 py-3 md:py-5 space-y-4">
      <header>
        {/* Busca pela descrição e hashtags (ex.: cadeirinha, #placas) */}
        <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar: placa pare, #placas, #prova-teorica…"
            aria-label="Buscar na Sala de Aula"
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
        <div className="flex rounded-full border border-border/40 overflow-hidden shrink-0" role="tablist" aria-label="Ver como lista ou grade">
          <button type="button" role="tab" aria-selected={visao === "feed"} onClick={() => trocarVisao("feed")}
            className={`h-11 px-3 font-bold text-sm flex items-center gap-1.5 cursor-pointer ${visao === "feed" ? "bg-primary text-primary-foreground" : "bg-background/60 text-muted-foreground"}`}>
            <Rows3 className="h-4 w-4" /> Lista
          </button>
          <button type="button" role="tab" aria-selected={visao === "grade"} onClick={() => trocarVisao("grade")}
            className={`h-11 px-3 font-bold text-sm flex items-center gap-1.5 cursor-pointer ${visao === "grade" ? "bg-primary text-primary-foreground" : "bg-background/60 text-muted-foreground"}`}>
            <LayoutGrid className="h-4 w-4" /> Grade
          </button>
        </div>
        <button type="button" onClick={() => setFiltrosAbertos((v) => !v)} aria-expanded={filtrosAbertos}
          className={`h-11 px-4 rounded-full font-bold text-sm flex items-center gap-2 shrink-0 cursor-pointer border transition-colors ${filtrosAbertos || filtroAtivo ? "bg-primary text-primary-foreground border-primary" : "bg-background/60 border-border/40 hover:border-primary/60"}`}>
          <SlidersHorizontal className="h-4 w-4" /> Filtro{filtroAtivo ? " •" : ""}
        </button>
        {isSuper && (
          <button type="button" onClick={() => setFormulario({ editing: null })}
            className="h-11 px-4 rounded-full font-bold text-sm flex items-center gap-2 shrink-0 cursor-pointer bg-primary text-primary-foreground shadow-glow">
            <Plus className="h-4 w-4" /> Postar
          </button>
        )}
        {isSuper && (
          <button type="button" onClick={() => setVideosAbertos((v) => !v)} aria-expanded={videosAbertos}
            className="h-11 px-4 rounded-full font-bold text-sm flex items-center gap-2 shrink-0 cursor-pointer border border-primary/40 bg-primary/10 text-primary">
            <Video className="h-4 w-4" /> Vídeos
          </button>
        )}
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

        {/* Filtro por módulo: só no Feed da página inicial (todas as
            categorias). Dentro de uma categoria ele some — o Feed já
            está travado naquela categoria. */}
        {categoriaTravada ? (
          <p className="mt-3 w-fit rounded-full bg-primary/10 border border-primary/30 text-primary text-xs font-bold px-3 py-1.5">
            Sala de Aula só de {rotuloCategoriaTravada}
          </p>
        ) : (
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
        )}

        {/* Filtro por tipo — Todos os tipos / Imagens / Vídeos / Documentos
            (dentro da categoria, continua só daquela categoria) */}
        <div className="flex gap-1.5 p-1 rounded-xl bg-background/50 border border-border/20 self-start shrink-0 mt-3 w-fit flex-wrap">
          <button
            onClick={() => setTypeTab("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              typeTab === "all"
                ? "bg-success text-success-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Todos os tipos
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

      {isSuper && formulario && (
        <section aria-label={formulario.editing ? "Editar post da Sala de Aula" : "Postar na Sala de Aula"} className="glass rounded-3xl p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="font-display font-bold text-lg">{formulario.editing ? `Editar: ${formulario.editing.title}` : "Postar na Sala de Aula"}</h2>
            <button type="button" onClick={() => setFormulario(null)} aria-label="Fechar formulário"
              className="h-9 w-9 rounded-full border border-border/40 flex items-center justify-center cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
          <FeedItemForm
            key={formulario.editing?.id ?? `novo-${herancaSubirNovo.moduleType ?? ""}-${herancaSubirNovo.topic ?? ""}`}
            editing={formulario.editing}
            padrao={formulario.editing ? undefined : herancaSubirNovo}
            onDone={() => {
              setFormulario(null);
              trocarVisao("grade");
              void queryClient.invalidateQueries({ queryKey: ["library"] });
            }}
          />
        </section>
      )}

      {isSuper && videosAbertos && (
        <section aria-label="Vídeos da tela inicial" className="glass rounded-3xl p-4 sm:p-6">
          <VideoTutorialsPanel />
        </section>
      )}

      {/* Assuntos: Todos (conteúdos completos), Macetes logo ao lado e
          materiais. Clicar filtra sem sair do Feed (grade só no botão
          Grade). Tocar de novo no assunto marcado volta ao Feed inteiro
          da categoria. */}
      <nav className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" aria-label="Perfis por material">
        {perfis.map((pf) => (
          <button key={pf.id} type="button" onClick={() => abrirPerfil(perfil === pf.id ? null : pf.id)}
            className="shrink-0 flex flex-col items-center gap-1 w-[76px] cursor-pointer"
            aria-pressed={perfil === pf.id}
            aria-label={pf.id === "todos" ? `Ver conteúdos completos (${pf.count})` : `Ver ${pf.label} (${pf.count})`}>
            <span className={`h-14 w-14 rounded-full flex items-center justify-center text-xl border-2 ${perfil === pf.id ? "border-primary bg-primary/15" : pf.id === "macetes" || pf.id === "todos" ? "border-primary/60 bg-primary/10" : "border-border/40 bg-background/60"}`}>{pf.icon}</span>
            <span className="text-[11px] font-semibold text-center leading-tight line-clamp-2">{pf.label}</span>
            <span className="text-[10px] text-muted-foreground">{pf.count}</span>
          </button>
        ))}
      </nav>

      {perfil === "todos" && (
        <div className="rounded-3xl border border-primary/30 bg-primary/10 p-4" role="note">
          <p className="font-display font-bold leading-tight">✨ Todos = conteúdos completos{categoriaTravada ? ` do ${rotuloCategoriaTravada}` : " de todas as categorias"}</p>
          <p className="text-sm text-muted-foreground leading-snug mt-1">
            Aqui só entra material com todos os conteúdos juntos, tipo resumão e
            livrinho/manual do primeiro condutor{categoriaTravada ? ` — os do ${rotuloCategoriaTravada} e os completos ainda sem categoria, para nenhum sumir` : ""}. Não é tudo que está na Sala de Aula.
          </p>
        </div>
      )}

      {/* Guia de Infrações do CTB: lugar ÚNICO (decisão dela, 2026-12-21).
          Antes o atalho morava no Meu perfil, longe do assunto, e a aluna
          via infrações em três lugares. Agora o guia fica aqui, dentro do
          material Infrações e penalidades do Feed do Teórico, junto das
          dicas e dos PDFs do mesmo tema. Questões de infrações continuam
          no Simulador (treino), sem duplicar o guia. */}
      {perfil === "infracoes-penalidades" && (
        <Link
          to="/infracoes"
          className="flex items-center gap-3 rounded-3xl border border-primary/30 bg-primary/10 p-4 hover:bg-primary/15 transition-colors"
          aria-label="Abrir o Guia de Infrações do CTB"
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl gradient-primary text-primary-foreground">
            <Scale className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display font-bold leading-tight">Guia de Infrações do CTB</span>
            <span className="block text-sm text-muted-foreground leading-snug">
              Consulte gravidade, pontos, valor da multa, penalidade e medida administrativa.
            </span>
          </span>
          <span className="shrink-0 rounded-full bg-primary px-3 py-2 text-sm font-bold text-primary-foreground">
            Abrir guia
          </span>
        </Link>
      )}

      {isLoading && (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin mr-2" /> Carregando...
        </div>
      )}
      {error && <p className="text-destructive">Erro ao carregar biblioteca.</p>}

      {!isLoading && perfil !== "infracoes-penalidades" && (visao === "grade" ? gradeItems.length === 0 : items.length === 0) && (
        <div className="glass rounded-3xl p-12 text-center">
          <Book className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
          <p className="text-muted-foreground">
            {query.trim()
              ? `Nada encontrado para “${query.trim()}”. Tente outra palavra ou hashtag.`
              : perfil === "todos"
                ? "Nenhum conteúdo completo aqui ainda. Para aparecer no Todos, poste ou edite marcando “Conteúdo completo” no formulário — resumão e manual/livrinho do primeiro condutor já entram pelo título."
                : "Nenhum item disponível ainda."}
          </p>
        </div>
      )}

      {visao === "grade" ? (
        <section aria-label={perfilAtual ? `Grade: ${perfilAtual.id === "todos" ? "conteúdos completos" : perfilAtual.label}` : categoriaTravada ? `Grade: ${rotuloCategoriaTravada}` : "Grade: todas as categorias"}>
          <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
            <h2 className="font-display font-bold text-lg">
              {isSuper ? "Grade de postados" : perfilAtual ? `${perfilAtual.icon} ${perfilAtual.id === "todos" ? "Todos · conteúdos completos" : perfilAtual.label}` : categoriaTravada ? `✨ ${rotuloCategoriaTravada}` : "✨ Todas as categorias"}
              {isSuper && perfilAtual ? ` · ${perfilAtual.label}` : ""}
              <span className="text-sm font-normal text-muted-foreground"> · {gradeItems.length} {gradeItems.length === 1 ? "item" : "itens"}</span>
            </h2>
            {isSuper && (
              <button type="button" onClick={() => { setFormulario({ editing: null }); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                className="h-9 px-3 rounded-full font-bold text-sm flex items-center gap-1.5 cursor-pointer bg-primary text-primary-foreground">
                <Plus className="h-4 w-4" /> Subir novo
              </button>
            )}
          </div>
          {/* Capas menores com respiro (decisão dela, 2026-12-21): grade
              3 colunas no celular com espaço de verdade entre os cartões,
              capa quadrada (antes 3/4, alta e colada) e título embaixo da
              capa, legível sem embolar sobre a imagem. */}
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-x-3 gap-y-4 sm:gap-x-4 sm:gap-y-5">
            {loteGrade.map((item) => {
              const chave = chaveMidia(item);
              // Na fila ainda nem monta; carregando monta escondido;
              // só aparece com a capa pronta E na vez dele na ordem
              // (capa pronta fora de ordem espera escondida).
              if (!liberadosGrade.has(chave)) return null;
              return (
              <div key={item.id} className={`min-w-0 rounded-[20px] border border-border/40 bg-card p-2 shadow-sm ${visiveisGrade.has(chave) ? "" : "hidden"}`}>
              <GradeCard
                item={item}
                visto={vistos.has(item.id)}
                onAbrir={() => marcarVisto(item.id)}
                isSuper={isSuper}
                onPronta={() => marcarPronto(setProntosGrade)(chave)}
              />
              {isSuper && (
                <div className="mt-1.5 space-y-1.5">
                  {(!item.published || cronogramaBookId === item.id) && (
                    <p className="flex flex-wrap gap-1">
                      {!item.published && <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-600 dark:text-amber-300 text-[10px] font-bold">Rascunho</span>}
                      {cronogramaBookId === item.id && <span className="px-1.5 py-0.5 rounded-md bg-primary/15 text-primary text-[10px] font-bold">📖 Livro do cronograma</span>}
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-1 text-[10px] font-semibold">
                    <button type="button" className="h-8 rounded-lg border border-border/40 flex items-center justify-center gap-1 cursor-pointer"
                      onClick={() => { setFormulario({ editing: item }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                      <Pencil className="h-3 w-3" /> Editar
                    </button>
                    <button type="button" className="h-8 rounded-lg border border-border/40 flex items-center justify-center gap-1 cursor-pointer"
                      onClick={() => void handleTogglePrivate(item, !item.is_private)}>
                      {item.is_private ? <><Eye className="h-3 w-3" /> Mostrar</> : <><EyeOff className="h-3 w-3" /> Ocultar · privado</>}
                    </button>
                    <label className="h-8 rounded-lg border border-border/40 flex items-center justify-center gap-1 cursor-pointer">
                      <ImagePlus className="h-3 w-3" /> Trocar capa
                      <input type="file" accept="image/*" className="hidden"
                        onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleChangeCover(item, f); e.currentTarget.value = ""; }} />
                    </label>
                    <button type="button" className="h-8 rounded-lg border border-destructive/40 text-destructive flex items-center justify-center gap-1 cursor-pointer"
                      onClick={() => void handleDeleteItem(item)}>
                      <Trash2 className="h-3 w-3" /> Excluir
                    </button>
                    <button type="button" aria-label="Mover para cima" className="h-8 rounded-lg border border-border/40 flex items-center justify-center cursor-pointer"
                      onClick={() => void moverItem(item, -1, gradeItems)}>
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button type="button" aria-label="Mover para baixo" className="h-8 rounded-lg border border-border/40 flex items-center justify-center cursor-pointer"
                      onClick={() => void moverItem(item, 1, gradeItems)}>
                      <ArrowDown className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )}
              </div>
              );
            })}
          </div>
          {loteGrade.length > 0 && !loteGrade.some((i) => visiveisGrade.has(chaveMidia(i))) && (
            <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando a Sala de Aula…
            </p>
          )}
          {quantosGrade < gradeItems.length && (
            <div ref={sentinelaGradeRef} className="h-1" aria-hidden="true" />
          )}
        </section>
      ) : (
      /* Feed vertical: um post por item, do mais novo para o mais antigo */
      <div className="flex flex-col gap-4 md:gap-6">
        {loteFeed.map((item) => {
          const chave = chaveMidia(item);
          if (!liberadosFeed.has(chave)) return null;
          return (
          <FeedPost
            key={item.id}
            item={item}
            podeAparecer={visiveisFeed.has(chave)}
            onMidiaPronta={() => marcarPronto(setProntosFeed)(chave)}
            likeCount={social?.likes.get(item.id) ?? 0}
            commentCount={social?.comments.get(item.id) ?? 0}
            liked={social?.myLikes.has(item.id) ?? false}
            onToggleLike={() => void handleToggleLike(item.id)}
            pinned={meusFixados.has(item.id)}
            onTogglePin={() => void handleTogglePin(item.id)}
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
            onTogglePrivate={isSuper ? (privado) => void handleTogglePrivate(item, privado) : undefined}
            onDeleteItem={isSuper ? () => void handleDeleteItem(item) : undefined}
            onChangeCover={isSuper ? (file) => void handleChangeCover(item, file) : undefined}
            onAbrir={() => marcarVisto(item.id)}
          />
          );
        })}
        {loteFeed.length > 0 && !loteFeed.some((i) => visiveisFeed.has(chaveMidia(i))) && (
          <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando a Sala de Aula…
          </p>
        )}
        {quantosFeed < items.length && (
          <div ref={sentinelaFeedRef} className="h-1" aria-hidden="true" />
        )}
      </div>
      )}
    </div>
  );
}

/** Material (dos 9) de um post: tópico escolhido no admin manda; sem ele,
 *  palavra-chave no tópico/título (Legislação cai em Normas). Sem casar,
 *  null — aparece em Todos/categoria, nunca chute. */
function materialDoItem(item: LibraryItem): string | null {
  const direto = materialEstudoDeValor(item.topic);
  if (direto) return direto;
  const texto = normalizar(`${item.topic ?? ""} ${item.title ?? ""}`);
  const regras: [string, string[]][] = [
    ["direcao-defensiva", ["direcao defensiva"]],
    ["primeiros-socorros", ["primeiros socorros"]],
    ["mecanica-basica", ["mecanica"]],
    ["infracoes-penalidades", ["infracoes", "penalidades", "multa"]],
    ["sinalizacao-viaria", ["sinalizacao", "placas", "placa"]],
    ["cidadania-meio-ambiente", ["cidadania", "meio ambiente"]],
    ["conceitos-definicoes", ["conceitos", "definicoes"]],
    ["processo-habilitacao", ["processo de habilitacao", "habilitacao", "cnh"]],
    ["normas-circulacao-conduta", ["normas de circulacao", "legislacao", "circulacao e conduta", "normas"]],
  ];
  for (const [id, termos] of regras) {
    if (termos.some((t) => texto.includes(t))) return id;
  }
  return null;
}

/** Capa da grade: capa própria (cover_url) ou capa do post; PDF sem capa
 *  própria mostra a 1ª página do PDF (render leve, só quando aparece na
 *  tela). Pago não renderiza página — só capa/cadeado, igual ao Feed. */
function CapaGrade({ item, onPronta }: { item: LibraryItem; onPronta?: () => void }) {
  const [pdfCapa, setPdfCapa] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const avisouRef = useRef(false);
  const avisarPronta = () => { if (!avisouRef.current) { avisouRef.current = true; onPronta?.(); } };
  const ytGrade = item.item_type === "video" ? youtubeIdDe(item.url || "") : null;
  const capaPropria = item.cover_url || (item.item_type === "image" || item.item_type === "carousel" ? item.url : null)
    || (ytGrade ? `https://i.ytimg.com/vi/${ytGrade}/hqdefault.jpg` : null);
  // Sem capa para esperar (link/áudio/pago sem capa): o cartão com
  // ícone É o conteúdo, aparece direto. Com capa, só no onLoad dela.
  useEffect(() => {
    if (!capaPropria && !(item.item_type === "pdf" && !item.is_paid && item.url)) avisarPronta();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capaPropria, item.item_type, item.is_paid, item.url]);
  // Rede de segurança: mídia quebrada/lenta demais não some da Sala —
  // depois de 30s o cartão aparece mesmo assim.
  useEffect(() => {
    const t = setTimeout(avisarPronta, 30000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (capaPropria || item.item_type !== "pdf" || item.is_paid || !item.url) return;
    // Sem IntersectionObserver: o cartão nasce escondido esperando a
    // capa, então esperar "aparecer na tela" travaria para sempre.
    // A fila da grade (6 por vez) é quem segura o peso.
    let vivo = true;
    (async () => {
        try {
          // @ts-ignore - pdfjs-dist já é dependência do projeto
          const pdfjsLib: any = await import("pdfjs-dist");
          try {
            // @ts-ignore - worker do Vite, mesmo padrão do PdfFlipbook
            const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
            pdfjsLib.GlobalWorkerOptions.workerSrc = worker.default;
          } catch { /* fallback do pdf.js */ }
          const resp = await fetch(item.url);
          if (!resp.ok) { if (vivo) avisarPronta(); return; }
          const pdf = await pdfjsLib.getDocument({ data: await resp.arrayBuffer() }).promise;
          const pg = await pdf.getPage(1);
          const vp = pg.getViewport({ scale: 0.6 });
          const canvas = document.createElement("canvas");
          canvas.width = vp.width;
          canvas.height = vp.height;
          const ctx = canvas.getContext("2d");
          if (!ctx) { if (vivo) avisarPronta(); return; }
          await pg.render({ canvasContext: ctx, viewport: vp }).promise;
          if (vivo) setPdfCapa(canvas.toDataURL("image/jpeg", 0.8));
        } catch { if (vivo) avisarPronta(); /* sem capa do PDF: cartão com ícone */ }
      })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capaPropria, item.item_type, item.is_paid, item.url]);
  const src = capaPropria || pdfCapa;
  return (
    <div ref={ref} className="absolute inset-0 bg-gradient-to-br from-rose-300 via-pink-500 to-rose-700">
      {src ? (
        <img src={src} alt="" className="absolute inset-0 w-full h-full object-cover" loading="lazy" decoding="async"
          onLoad={avisarPronta} onError={avisarPronta} />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          {item.item_type === "video"
            ? <span className="w-12 h-12 rounded-full bg-white flex items-center justify-center shadow-xl"><Play className="h-6 w-6 text-rose-600 ml-0.5" fill="currentColor" /></span>
            : <BookOpen className="h-10 w-10 text-white/80" />}
        </div>
      )}
    </div>
  );
}

function GradeCard({
  item,
  visto,
  onAbrir,
  isSuper = false,
  onPronta,
}: {
  item: LibraryItem;
  visto: boolean;
  onAbrir: () => void;
  isSuper?: boolean;
  onPronta?: () => void;
}) {
  const conteudo = (
    <>
      {/* Capa quadrada e menor; título embaixo, fora da imagem. */}
      <span className="relative block w-full aspect-square sm:aspect-[4/5] rounded-xl overflow-hidden bg-rose-200 shadow">
        <CapaGrade item={item} onPronta={onPronta} />
        {item.is_paid && (
          <span className="absolute top-1.5 right-1.5 z-10 px-1.5 py-0.5 rounded-md bg-warning/90 text-warning-foreground text-[10px] font-bold flex items-center gap-0.5">
            <Lock className="h-2.5 w-2.5" /> R$ {((item.price_cents ?? 0) / 100).toFixed(2)}
          </span>
        )}
        {item.is_private && (
          <span className="absolute top-1.5 left-1.5 z-10 px-1.5 py-0.5 rounded-md bg-pink-600 text-white text-[10px] font-bold">
            Privado
          </span>
        )}
        {visto && (
          <span className="absolute bottom-1.5 left-1.5 z-10 px-1.5 py-0.5 rounded-md bg-black/65 text-white text-[10px] font-semibold flex items-center gap-0.5">
            <Check className="h-3 w-3 text-emerald-300" /> Já visto
          </span>
        )}
      </span>
      <span className="block px-0.5 pt-2">
        <span className="block text-xs font-semibold leading-snug line-clamp-2 min-h-[2.2em]">{item.title}</span>
        <span className="block pt-0.5 text-[10px] text-muted-foreground">
          {item.item_type === "pdf" ? "Livrinho" : item.item_type === "video" ? "Vídeo" : item.item_type === "image" ? "Imagem" : item.item_type === "carousel" ? "Carrossel" : item.item_type === "audio" ? "Áudio" : "Link"}
          {item.topic?.trim() ? ` · ${item.topic.trim()}` : ""}
        </span>
      </span>
    </>
  );
  const classe = "block w-full cursor-pointer text-left";
  if (item.is_paid && !isSuper) {
    return (
      <button type="button" className={classe} aria-label={`${item.title} (conteúdo premium)`}
        onClick={() => alert("Conteúdo premium — em breve disponível para compra.")}>
        {conteudo}
      </button>
    );
  }
  if (item.item_type === "heyzine" && item.url) {
    return (
      <a href={item.url} target="_blank" rel="noreferrer" className={classe}
        aria-label={`Abrir flipbook: ${item.title}`} onClick={onAbrir}>
        {conteudo}
      </a>
    );
  }
  // Clicou na grade, abre SÓ o item (decisão dela, 2026-12-21): imagem
  // abre só a imagem, vídeo só o vídeo, PDF o livrinho — nunca joga a
  // pessoa de volta para o Feed rolando até o post.
  return (
    <Link to="/biblioteca/$id" params={{ id: item.id }} className={classe}
      aria-label={`Abrir: ${item.title}`} onClick={onAbrir}>
      {conteudo}
    </Link>
  );
}

/** Sem acento, minúsculo, hífen/underline viram espaço: "#parada-obrigatoria" = "parada obrigatoria". */
function normalizar(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[#\-_]+/g, " ");
}

/** Macete = hashtag #macetes (campo da postagem) ou tópico Macetes. */
function ehMacete(item: LibraryItem): boolean {
  return (item.topic?.trim().toLowerCase() ?? "") === "macetes"
    || hashtagsDe(item).some((t) => t.toLowerCase() === "#macetes");
}

/**
 * Conteúdo COMPLETO (bolinha "Todos", correção dela 2026-12-21): material
 * com todos os conteúdos juntos — resumão, livrinho/manual do primeiro
 * condutor. NÃO é tudo do Feed. Entra de dois jeitos, sem chute:
 * 1) ela marcou no formulário (hashtag #conteudo-completo) — vale p/ tudo;
 * 2) já postado claramente completo pelo título/tópico (resumão, manual/
 *    livrinho do primeiro condutor, conteúdo completo), só em PDF/livrinho.
 * Dica, vídeo curto e macete nunca entram pelo título.
 */
function ehCompleto(item: LibraryItem): boolean {
  const tags = hashtagsDe(item).map((t) => normalizar(t).trim().replace(/\s+/g, "-"));
  if (tags.some((t) => ["conteudo-completo", "conteudos-completos", "todos-os-conteudos"].includes(t))) return true;
  if (ehMacete(item)) return false;
  if (item.item_type !== "pdf" && item.item_type !== "heyzine") return false;
  const titulo = ` ${normalizar(item.title)} `;
  const topico = normalizar(item.topic ?? "").trim();
  if (["resumao", "conteudo completo", "conteudos completos", "todos os conteudos"].includes(topico)) return true;
  return [
    " resumao ",
    " manual do primeiro condutor ",
    " manual primeiro condutor ",
    " livrinho do primeiro condutor ",
    " primeiro condutor completo ",
    " conteudo completo ",
    " todos os conteudos ",
  ].some((frase) => titulo.includes(frase));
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

/** Legenda do post, EMBAIXO da mídia (nunca sobre a imagem):
 *  o título é a legenda; a descrição é o texto de apoio, recolhido
 *  em 2 linhas com "ler mais" para quem quiser ler a respeito.
 *  Fundo sólido (rosa clarinho / rosa escuro) = letra sempre legível. */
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
  // Descrição que repete o título no começo não duplica na tela.
  let texto = (description ?? "").trim();
  if (texto.toLowerCase().startsWith(title.trim().toLowerCase())) {
    texto = texto.slice(title.trim().length).replace(/^[\s:–—-]+/, "").trim();
  }
  const longa = texto.length > 160 || texto.split("\n").length > 2;

  const renderTexto = (t: string) =>
    t.split(/(#[\p{L}\p{N}][\p{L}\p{N}_-]*)/gu).map((parte, i) =>
      parte.startsWith("#") ? (
        <button
          key={i}
          type="button"
          onClick={() => onHashtag(parte)}
          className="text-rose-600 dark:text-rose-300 font-bold hover:underline cursor-pointer"
        >
          {parte}
        </button>
      ) : (
        <span key={i}>{parte}</span>
      ),
    );

  return (
    <div className="bg-rose-50 dark:bg-rose-950 px-4 md:px-6 pt-3.5 pb-1 text-rose-950 dark:text-rose-50">
      <h2 className="font-extrabold leading-snug text-base md:text-xl">{title}</h2>
      {texto && (
        <p className={`text-sm md:text-[15px] text-rose-950/80 dark:text-rose-100/85 mt-1 leading-relaxed whitespace-pre-wrap ${longa && !expanded ? "line-clamp-2" : ""}`}>
          {renderTexto(texto)}
        </p>
      )}
      {longa && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="text-sm font-extrabold text-rose-600 dark:text-rose-300 hover:underline mt-1 cursor-pointer"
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
function VideoFeedPlayer({ src, rolagemAuto, poster, onPronto }: { src: string; rolagemAuto: boolean; poster?: string | null; onPronto?: () => void }) {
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
        poster={poster || undefined}
        src={src}
        onLoadedData={onPronto}
        onCanPlay={onPronto}
        onError={onPronto}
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
  pinned,
  onTogglePin,
  onHashtag,
  onTopic,
  currentUserId,
  authorName,
  isSuper,
  onCommentDelta,
  rolagemAuto,
  onTogglePrivate,
  onDeleteItem,
  onChangeCover,
  onAbrir,
  onMidiaPronta,
  podeAparecer = true,
}: {
  item: LibraryItem;
  onMidiaPronta?: () => void;
  // Ordem da Sala: mídia pronta fora de ordem espera escondida até
  // todos os de cima aparecerem (o 2 só depois do 1).
  podeAparecer?: boolean;
  likeCount: number;
  commentCount: number;
  liked: boolean;
  onToggleLike: () => void;
  pinned: boolean;
  onTogglePin: () => void;
  onHashtag: (tag: string) => void;
  onTopic: (topic: string) => void;
  currentUserId: string | null;
  authorName: string;
  isSuper: boolean;
  onCommentDelta: (delta: number) => void;
  rolagemAuto: boolean;
  onTogglePrivate?: (privado: boolean) => void;
  onDeleteItem?: () => void;
  onChangeCover?: (file: File | null) => void;
  onAbrir?: () => void;
}) {
  const [showLightbox, setShowLightbox] = useState(false);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("nexia:midia-aberta", { detail: { aberta: showLightbox } }));
    if (!showLightbox) return;
    const anterior = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = anterior; document.body.style.overflow = ""; };
  }, [showLightbox]);
  const [commentsOpen, setCommentsOpen] = useState(false);
  // O post nasce ESCONDIDO e só aparece quando a mídia carregou
  // (pedido dela, 2026-12-30): nada de tela preta nem capa rosa de
  // espera. E só na vez dele na ordem (podeAparecer): carregou antes
  // dos de cima, espera escondido — nada surge atrasado lá em cima.
  // A fila do pai (2 por vez) segura o peso.
  const artigoRef = useRef<HTMLElement>(null);
  const [midiaPronta, setMidiaPronta] = useState(false);
  const avisouProntaRef = useRef(false);
  const confirmarPronta = () => {
    if (avisouProntaRef.current) return;
    avisouProntaRef.current = true;
    setMidiaPronta(true);
    onMidiaPronta?.();
  };
  const [youtubeTocou, setYoutubeTocou] = useState(false);
  const [menuAdminAberto, setMenuAdminAberto] = useState(false);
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
  // Super admin abre tudo (inclusive premium): o cadeado é para aluna.
  const locked = item.is_paid && !isSuper;
  const youtubeId = isVideo ? youtubeIdDe(item.url || "") : null;
  const isDirectVideo = isVideo && /\.(mp4|webm|mov|m4v)(\?|$)/i.test(item.url || "");
  const videoInline = !locked && (youtubeId || isDirectVideo);

  // Sem mídia para esperar (link, flipbook/vídeo externo sem capa,
  // pago sem capa): o cartão com ícone é o conteúdo, aparece direto.
  const semMidiaParaEsperar = isLink
    || (!cover && !youtubeId && !isDirectVideo && !isPdf && !isAudio)
    || (locked && !cover);
  useEffect(() => {
    if (semMidiaParaEsperar) confirmarPronta();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [semMidiaParaEsperar]);
  // Rede de segurança: mídia quebrada/lenta demais não some da Sala —
  // depois de 30s o post aparece mesmo assim (erro também confirma).
  useEffect(() => {
    const t = setTimeout(confirmarPronta, 30000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // PDF: pronto quando a capa carregou; sem capa, quando a 1ª página
  // do PDF já foi baixada/renderizada uma vez (o livrinho reaproveita
  // o cache e abre sem tela de espera).
  useEffect(() => {
    if (!isPdf) return;
    if (cover) {
      const img = new Image();
      img.onload = confirmarPronta;
      img.onerror = confirmarPronta;
      img.src = cover;
      return;
    }
    if (!item.url) { confirmarPronta(); return; }
    let vivo = true;
    (async () => {
      try {
        // @ts-ignore - pdfjs-dist já é dependência do projeto
        const pdfjsLib: any = await import("pdfjs-dist");
        try {
          // @ts-ignore - worker do Vite, mesmo padrão do PdfFlipbook
          const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
          pdfjsLib.GlobalWorkerOptions.workerSrc = worker.default;
        } catch { /* fallback do pdf.js */ }
        const resp = await fetch(item.url);
        if (!resp.ok) { if (vivo) confirmarPronta(); return; }
        const pdf = await pdfjsLib.getDocument({ data: await resp.arrayBuffer() }).promise;
        const pg = await pdf.getPage(1);
        const vp = pg.getViewport({ scale: 0.6 });
        const canvas = document.createElement("canvas");
        canvas.width = vp.width;
        canvas.height = vp.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) { if (vivo) confirmarPronta(); return; }
        await pg.render({ canvasContext: ctx, viewport: vp }).promise;
        if (vivo) confirmarPronta();
      } catch { if (vivo) confirmarPronta(); }
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPdf, locked, cover, item.url]);

  // Download direto só de PDF gratuito (premium continua bloqueado).
  const podeBaixar = isPdf && !locked && !!item.url;

  // Toque duplo na mídia = curtir (estilo Instagram), com coraçãozão.
  function handleMediaTap() {
    if (isPdf) return; // clique no PDF abre o livrinho, sem coraçãozão junto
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
    if (locked) {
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
  const externalHref =
    (isVideo && !videoInline) || isHeyzine ? item.url : undefined;

  return (
    <article ref={artigoRef} id={`post-${item.id}`} className={`relative rounded-[24px] md:rounded-[28px] overflow-hidden bg-rose-100 dark:bg-rose-950 text-white shadow-2xl scroll-mt-20 ${midiaPronta && podeAparecer ? "" : "hidden"}`}>
      {/* Cabeçalho do post */}
      <div className="absolute top-0 inset-x-0 z-20 flex items-center justify-between gap-3 px-4 pt-4 md:px-6 pointer-events-none [&_button]:pointer-events-auto">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md text-white text-xs font-bold shrink-0 border border-white/25" style={{ color: "#fff" }}>
            {typeLabel}
          </span>
          {pinned && (
            <span className="px-2.5 py-1 rounded-full bg-rose-600 text-white text-xs font-bold shrink-0 flex items-center gap-1 shadow-lg" style={{ color: "#fff" }}>
              <Pin className="h-3.5 w-3.5" fill="currentColor" /> Fixado por você
            </span>
          )}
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
          <div className="relative w-full h-[68dvh] md:h-[calc(100dvh-240px)] md:max-h-[820px] min-h-[380px] overflow-hidden bg-gradient-to-br from-rose-300 via-pink-500 to-rose-950 [&_iframe]:w-full [&_iframe]:h-full [&_video]:object-contain">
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
              youtubeTocou ? (
                <iframe
                  src={`https://www.youtube.com/embed/${youtubeId}?autoplay=1&rel=0`}
                  className="w-full h-full border-0"
                  loading="lazy"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  title={item.title}
                />
              ) : (
                /* Fachada do YouTube: miniatura + play; o player pesado
                   só monta quando ela toca (nunca preto carregando). */
                <button type="button" onClick={() => setYoutubeTocou(true)}
                  aria-label={`Assistir: ${item.title}`}
                  className="absolute inset-0 w-full h-full cursor-pointer">
                  <img src={cover || `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`} alt="" loading="lazy" decoding="async"
                    onLoad={confirmarPronta} onError={confirmarPronta}
                    className="absolute inset-0 w-full h-full object-cover" />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/15">
                    <span className="w-[72px] h-[52px] rounded-2xl bg-rose-600 flex items-center justify-center shadow-2xl">
                      <Play className="h-8 w-8 text-white ml-1" fill="white" />
                    </span>
                  </span>
                </button>
              )
            ) : (
              <VideoFeedPlayer src={item.url} rolagemAuto={rolagemAuto} poster={cover} onPronto={confirmarPronta} />
            )}
          </div>
        ) : isAudio && !locked ? (
          <div className="min-h-[46dvh] flex flex-col justify-center bg-gradient-to-br from-rose-400 via-pink-600 to-rose-800 p-6 md:p-10">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-11 h-11 rounded-full gradient-primary flex items-center justify-center shrink-0 shadow-glow">
                <Headphones className="h-5 w-5 text-primary-foreground" />
              </div>
              <p className="text-sm font-medium">Ouvir áudio</p>
            </div>
            <audio controls preload="metadata" src={item.url} className="w-full"
              onLoadedMetadata={confirmarPronta} onCanPlay={confirmarPronta} onError={confirmarPronta} />
          </div>
        ) : isLink ? (
          locked ? (
            <button
              type="button"
              onClick={handleOpen}
              className="w-full min-h-[46dvh] flex items-center gap-3 bg-gradient-to-br from-rose-400 via-pink-600 to-rose-800 p-6 md:p-10 cursor-pointer text-left"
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
              className="min-h-[46dvh] flex items-center gap-3 bg-gradient-to-br from-rose-400 via-pink-600 to-rose-800 p-6 md:p-10"
            >
              <ExternalLink className="h-8 w-8 text-primary shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium truncate">{item.url}</span>
                <span className="block text-xs text-muted-foreground">Abrir site em nova aba</span>
              </span>
            </a>
          )
        ) : isPdf ? (
          <div className="relative w-full h-[68dvh] md:h-[calc(100dvh-240px)] md:max-h-[820px] min-h-[380px] flex items-center justify-center overflow-hidden bg-gradient-to-br from-rose-300 via-pink-500 to-rose-700">
            <PdfLivrinhoFeed
              title={item.title}
              pdfUrl={item.url}
              coverUrl={item.cover_url}
              locked={locked}
              onLockedClick={() =>
                alert("Conteúdo premium — em breve disponível para compra.")
              }
              onDownload={
                podeBaixar
                  ? () => void baixarArquivo(item.url, nomeArquivoPdf(item.title))
                  : undefined
              }
              onNarrationToggle={(enabled, _page, texto, aoTerminar) => {
                if (enabled) narrarTextoPdf(texto, { onEnd: aoTerminar, onError: (m) => toast.error(m) });
                else pararNarracaoPdf();
              }}
              isPrivate={!!item.is_private}
              isSuperAdmin={isSuper}
              onTogglePrivate={onTogglePrivate}
              onDelete={onDeleteItem}
              onChangeCover={onChangeCover}
              className="w-full max-w-[560px]"
            />
          </div>
        ) : (
          <a
            href={viewerHref ?? externalHref}
            target={externalHref ? "_blank" : undefined}
            rel={externalHref ? "noreferrer" : undefined}
            onClick={handleOpen}
            className="group block relative w-full h-[68dvh] md:h-[calc(100dvh-240px)] md:max-h-[820px] min-h-[380px] overflow-hidden bg-gradient-to-br from-rose-400 to-rose-700 cursor-pointer"
          >
            {cover ? (
              <img src={cover} alt={item.title} loading="lazy" decoding="async" onLoad={confirmarPronta} onError={confirmarPronta} className="absolute inset-0 w-full h-full object-cover bg-rose-200" />
            ) : (
              /* Sem capa NÃO é tela preta: cartão rosa com o título grande,
                 para ela saber o que é antes de abrir (flipbook/PDF/link). */
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 px-8 text-center bg-gradient-to-br from-rose-400 via-pink-600 to-rose-700">
                <span className="w-24 h-24 rounded-full bg-white flex items-center justify-center shadow-2xl">
                  <Icon className="h-12 w-12 text-rose-600" />
                </span>
                {/* Título NÃO vai sobre a mídia: ele é a legenda embaixo. */}
                <span className="font-extrabold text-lg md:text-2xl leading-tight" style={{ color: "#fff", textShadow: "0 2px 14px rgba(0,0,0,.45)" }}>
                  {typeLabel}
                </span>
                <span className="px-4 py-2 rounded-full bg-white text-rose-700 text-sm font-extrabold shadow-lg">
                  Toque para abrir
                </span>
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
              <div className="absolute bottom-4 right-24 px-4 py-2.5 rounded-full bg-rose-600 text-white text-sm font-extrabold flex items-center gap-1.5 shadow-xl border border-white/40" style={{ color: "#fff" }}>
                <BookOpen className="h-4 w-4" /> {isPdf ? "Ler" : "Abrir"}
              </div>
            )}
            {podeBaixar && (
              <button
                type="button"
                onClick={handleDownload}
                aria-label={`Baixar ${item.title} em PDF`}
                title="Baixar PDF"
                className="absolute top-14 right-3 z-10 p-1.5 rounded-full bg-black/45 text-white/80 backdrop-blur-md border border-white/10 hover:bg-black/75 hover:text-white transition-colors cursor-pointer"
              >
                <Download className="h-4 w-4" />
              </button>
            )}
          </a>
        )}

      {/* Lateral do Feed FIXA, sempre visível (2026-12-21): sem setinha,
          sem recolher, sem sumir no hover/vídeo. Fica acima da barra de
          baixo fixa (bottom-28) para não ficar atrás dela — era por isso
          que ela "sumia". Cápsula discreta, legível claro/escuro, sem
          cobrir a legenda (que fica embaixo da mídia). Super admin ganha
          os 3 pontinhos: fixar, ocultar/privado, excluir. */}
      <div className="absolute right-2 bottom-28 z-40 opacity-100 pointer-events-auto flex flex-col items-center gap-0.5 px-1 py-1.5 rounded-[22px] bg-rose-950/65 backdrop-blur-xl border border-white/60 shadow-[0_8px_24px_rgba(0,0,0,.5)]">
        {isSuper && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuAdminAberto((v) => !v)}
              aria-label="Opções da super admin: fixar, ocultar, privado, excluir"
              aria-expanded={menuAdminAberto}
              className="flex flex-col items-center gap-0.5 cursor-pointer group"
              style={{ color: "#fff" }}
            >
              <span className="inline-flex p-1.5 rounded-full bg-gradient-to-br from-rose-400 to-rose-700 border border-white/60 shadow-lg group-hover:scale-105 transition-transform">
                <MoreVertical className="h-[18px] w-[18px]" style={{ color: "#fff" }} />
              </span>
              <span className="text-[8px] font-extrabold leading-none" style={{ color: "#fff", textShadow: "0 1px 6px rgba(0,0,0,.7)" }}>Opções</span>
            </button>
            {menuAdminAberto && (
              <div className="absolute right-full mr-3 bottom-0 w-52 rounded-2xl bg-white text-rose-950 shadow-2xl border border-rose-100 p-2 space-y-1" role="menu">
                <p className="px-3 pt-1.5 pb-1 text-[11px] font-extrabold uppercase tracking-wide text-rose-500">Super admin</p>
                <button type="button" role="menuitem" className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl hover:bg-rose-50 font-bold text-[13px] cursor-pointer text-left"
                  onClick={() => { setMenuAdminAberto(false); onTogglePin(); }}>
                  <Pin className="h-4 w-4 text-rose-600" fill={pinned ? "currentColor" : "none"} />
                  {pinned ? "Desfixar da minha Sala de Aula" : "Fixar no topo da minha Sala de Aula"}
                </button>
                <button type="button" role="menuitem" className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl hover:bg-rose-50 font-bold text-[13px] cursor-pointer text-left"
                  onClick={() => { setMenuAdminAberto(false); onTogglePrivate?.(!item.is_private); }}>
                  {item.is_private ? <Eye className="h-4 w-4 text-rose-600" /> : <EyeOff className="h-4 w-4 text-rose-600" />}
                  {item.is_private ? "Mostrar para as alunas" : "Ocultar · privado (só você vê)"}
                </button>
                {item.is_private && (
                  <p className="px-3 py-1 text-xs font-semibold text-rose-500">🔒 Este post está privado agora.</p>
                )}
                <button type="button" role="menuitem" className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl hover:bg-red-50 font-bold text-[13px] text-red-600 cursor-pointer text-left"
                  onClick={() => { setMenuAdminAberto(false); onDeleteItem?.(); }}>
                  <Trash2 className="h-4 w-4" /> Excluir da Sala de Aula
                </button>
              </div>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={onTogglePin}
          aria-label={pinned ? "Desfixar da minha Sala de Aula" : "Fixar no topo da minha Sala de Aula"}
          title={pinned ? "Desfixar" : "Fixar no topo da minha Sala de Aula"}
          className="flex flex-col items-center gap-0.5 cursor-pointer group"
          style={{ color: "#fff" }}
        >
          <span className={`inline-flex p-1.5 rounded-full border shadow-lg group-hover:scale-105 transition-transform ${pinned ? "bg-gradient-to-br from-amber-300 to-rose-600 border-white/70" : "bg-white border-white shadow-md"}`}>
            <Pin className="h-[18px] w-[18px]" style={{ color: pinned ? "#fff" : "#be123c" }} fill={pinned ? "currentColor" : "none"} />
          </span>
          <span className="text-[8px] font-extrabold leading-none" style={{ color: "#fff", textShadow: "0 1px 6px rgba(0,0,0,.7)" }}>{pinned ? "Fixado" : "Fixar"}</span>
        </button>
        <button
          type="button"
          onClick={onToggleLike}
          aria-label={liked ? "Descurtir" : "Curtir"}
          className="flex flex-col items-center gap-0.5 cursor-pointer group"
          style={{ color: "#fff" }}
        >
          <motion.span whileTap={{ scale: 1.35 }} className={`inline-flex p-1.5 rounded-full border shadow-lg group-hover:scale-105 transition-transform ${liked ? "bg-gradient-to-br from-rose-400 to-rose-700 border-white/70" : "bg-white border-white shadow-md"}`}>
            <Heart className="h-[18px] w-[18px]" style={{ color: liked ? "#fff" : "#be123c" }} fill={liked ? "currentColor" : "none"} />
          </motion.span>
          <span className="text-[8px] font-extrabold leading-none" style={{ color: "#fff", textShadow: "0 1px 6px rgba(0,0,0,.7)" }}>{likeCount}</span>
        </button>
        <button
          type="button"
          onClick={() => setCommentsOpen((v) => !v)}
          aria-label="Comentários"
          className="flex flex-col items-center gap-0.5 cursor-pointer group"
          style={{ color: "#fff" }}
        >
          <span className="inline-flex p-1.5 rounded-full bg-white border border-white shadow-md group-hover:scale-105 transition-transform">
            <MessageCircle className="h-[18px] w-[18px]" style={{ color: "#be123c" }} />
          </span>
          <span className="text-[8px] font-extrabold leading-none" style={{ color: "#fff", textShadow: "0 1px 6px rgba(0,0,0,.7)" }}>{commentCount}</span>
        </button>
        {podeBaixar && (
          <button
            type="button"
            onClick={handleDownload}
            aria-label={`Baixar ${item.title} em PDF`}
            title="Baixar PDF"
            className="flex flex-col items-center gap-0.5 cursor-pointer group"
            style={{ color: "#fff" }}
          >
            <span className="inline-flex p-1.5 rounded-full bg-white border border-white shadow-md group-hover:scale-105 transition-transform">
              <Download className="h-[18px] w-[18px]" style={{ color: "#be123c" }} />
            </span>
            <span className="text-[8px] font-extrabold leading-none" style={{ color: "#fff", textShadow: "0 1px 6px rgba(0,0,0,.7)" }}>Baixar</span>
          </button>
        )}
      </div>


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

      {/* Legenda EMBAIXO da mídia: título é a legenda, descrição com
          "ler mais" — nada de texto sobre a imagem/vídeo. */}
      <Legenda title={item.title} description={item.description} onHashtag={onHashtag} />

      {/* Ações do post */}
      <div className="flex items-center gap-2 bg-rose-50 dark:bg-rose-950 px-4 md:px-6 pt-2.5 pb-4">
        {isPdf && !locked && (
          <Link
            to="/biblioteca/$id"
            params={{ id: item.id }}
            onClick={onAbrir}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl gradient-primary text-primary-foreground text-sm font-semibold shadow-glow"
          >
            <BookOpen className="h-4 w-4" /> Ler livrinho
          </Link>
        )}
        {isPdf && locked && (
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
            onClick={onAbrir}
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
            onClick={onAbrir}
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

      {showLightbox && isImage && (
        <VisualizadorImagemFeed
          src={item.url || item.cover_url || ""}
          title={item.title}
          description={item.description}
          onClose={() => setShowLightbox(false)}
        />
      )}
      <AnimatePresence>
        {showLightbox && !isImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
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
                <video controls autoPlay playsInline poster={cover || undefined} src={item.url} className="w-full max-h-[80vh] rounded-xl bg-rose-950" />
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
