import { createFileRoute, useNavigate, useRouterState, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchLibraryItems, checkIsAdmin, SUPER_ADMIN_EMAIL, CRONOGRAMA_BOOK_KEY, fetchCronogramaBookId, fetchPdfModos, salvarPdfModo, type PdfModo, type LibraryItem, type LibraryItemType } from "@/lib/library";
import { QUESTIONS, CATEGORY_LABELS, INCIDENCE_META, getQuestionBank, getDisabledQuestionIds, setQuestionOverrides, shuffleOptions, PRE_TESTE_IDS, MATERIAIS_ESTUDO, MATERIAL_ESTUDO_LABELS, materialDaQuestao, contarMateriais, isMaterialEstudoId, materialEstudoDeValor, type MaterialEstudoId, type Question, type Category } from "@/data/questions";
import { PRE_TESTE_TOTAL, PRE_TESTE_PASS_SCORE } from "@/lib/pre-teste";
import { useQuestionBank } from "@/hooks/use-question-bank";
import { Placa, PLACA_SVG_IDS, type PlacaId } from "@/components/Placa";
import { cn } from "@/lib/utils";
import { OptionImage } from "@/components/OptionImage";
import { VideoExplainerButton } from "@/components/VideoExplainerButton";

// Catálogo oficial de placas (146 entradas) — fonte do campo buscabível do
// editor de questão. O nome vem com entidades HTML ("&quot;"), decodificadas
// aqui para exibição.
const normalizarBusca = (s: string): string =>
  s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const PLACAS_CATALOGO = catalogoPlacas.map((p) => ({
  code: p.code ?? null,
  name: p.name.replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;/g, "'"),
  public_url: p.public_url,
}));
// Só as placas com código oficial entram no seletor (o campo "placa" da questão
// guarda o código — as demais do catálogo não têm código na norma).
const PLACAS_COM_CODIGO = PLACAS_CATALOGO.filter((p) => p.code);
import { 
  fetchVideoTutorials, 
  addVideoTutorial, 
  updateVideoTutorial, 
  deleteVideoTutorial,
  type VideoTutorial 
} from "@/lib/video-tutorials";
import { SimuladoEspelho } from "@/components/SimuladoEspelho";
import { AdminDetranStats } from "@/components/AdminDetranStats";
import { AdminMigPreview } from "@/components/AdminMigPreview";
import { AdminMaisErradas } from "@/components/AdminMaisErradas";
import { AdminCopiarR2 } from "@/components/AdminCopiarR2";
import { AdminOferta24h } from "@/components/AdminOferta24h";
import { comoConheceuLabel } from "@/lib/perfil";
import { AdminWhatsAppFila } from "@/components/AdminWhatsAppFila";
import { AdminPreTesteConvites } from "@/components/AdminPreTesteConvites";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import catalogoPlacas from "@/data/placas-catalog-named.json";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Loader2, Upload, Trash2, Pencil, Ban, LogOut, ArrowLeft, ArrowUpDown, ArrowUp, ArrowDown, Search, Download, Users, KeyRound, UserX, X, XCircle, Star, Heart, Volume2, CheckCircle2, Check, AlertTriangle, Settings, ExternalLink, ShoppingBag, MessageCircle, LockOpen, Video, BadgeDollarSign, Gift, CheckCheck, CalendarClock, Lock, ChevronUp, ChevronDown, ChevronsUpDown, GripVertical, BarChart3, Brain, Play, Eye, EyeOff, ListChecks, ClipboardList, Copy, TrendingDown, Sparkles } from "lucide-react";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import * as XLSX from "xlsx";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useServerFn } from "@tanstack/react-start";
import { adminResetUserPassword, getSalesReport, getAdminCentralReport, type SalesReportProfile } from "@/lib/admin-users.functions";
import { calcularMetricasCentral, type CentralBar } from "@/lib/admin-central-metrics";
import { getIndiceVideos, setVideoFeito, setVideoQuestao } from "@/lib/indice-videos.functions";
import { montarIndiceVideos, alternarVideoFeito, aplicarVinculoVideo, removerVinculoVideo, normalizarVideoQuestao, type JanelaErradas, type VinculoVideoQuestao, type FonteVideoQuestao } from "@/lib/indice-videos";
import { METODO_PAGAMENTO_LABEL, pacotePagamentoLabel, type MetodoPagamento } from "@/lib/metodo-pagamento";
import { sendPasswordReset, deleteUser, deactivateUser, sendViperConnectWelcome, sendWaTest, listViperSessions, listPaidNotInGroup, addUsersToGroup, mintPreTesteLink } from "@/lib/admin-operations.server";
import {
  WA_TEMPLATE_META,
  WA_DEFAULT_MESSAGES,
  WELCOME_ACCESS_DEFAULT,
  parseStoredMessage,
  type WaTemplateKey,
} from "@/lib/viperconnect";
import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

export const Route = createFileRoute("/admin")({
  component: AdminPage,
  head: () => ({ meta: [{ title: "Admin — Biblioteca" }] }),
});

function AdminPage() {
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  useEffect(() => {
    // Se a sessão morrer (ex.: sair em outra aba), volta pro login na hora
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        navigate({ to: "/auth" });
      }
    });
    return () => subscription.unsubscribe();
  }, [navigate]);

  useEffect(() => {
    (async () => {
      try {
        const primeiro = await supabase.auth.getUser();
        let user = primeiro.data.user;
        if (!user) {
          // Token vencido/instável: renova a sessão UMA vez antes de deslogar
          const r = await supabase.auth.refreshSession();
          user = r.data.user;
        }
        if (!user) {
          await supabase.auth.signOut();
          navigate({ to: "/auth" });
          return;
        }
        setUserEmail(user.email ?? null);
        const ok = await checkIsAdmin();
        setIsAdmin(ok);
      } catch {
        // Falha inesperada (ex.: rede caiu no meio do reload): tenta renovar e,
        // só se não der, manda pro login — nunca derruba a sessão de prima.
        const r = await supabase.auth.refreshSession().catch(() => null);
        if (!r?.data?.user) {
          navigate({ to: "/auth" });
          return;
        }
        setUserEmail(r.data.user.email ?? null);
        setIsAdmin(await checkIsAdmin().catch(() => false));
      } finally {
        setChecking(false);
      }
    })();
  }, [navigate]);

  async function signOut() {
    await supabase.auth.signOut();
    navigate({ to: "/auth" });
  }

  if (checking) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="glass rounded-3xl p-8">
          <h1 className="text-xl font-display font-bold mb-2">Acesso restrito</h1>
          <p className="text-sm text-muted-foreground mb-4">
            Sua conta ({userEmail}) ainda não é administradora.
            Peça pro suporte liberar acesso admin.
          </p>
          <Button variant="outline" onClick={signOut} className="w-full">
            <LogOut className="h-4 w-4 mr-2" /> Sair
          </Button>
          <Link to="/" className="block mt-3 text-xs text-muted-foreground">← Voltar ao início</Link>
        </div>
      </div>
    );
  }

  return <AdminDashboard email={userEmail} onSignOut={signOut} />;
}

function AdminDashboard({ email, onSignOut }: { email: string | null; onSignOut: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: items = [], refetch } = useQuery({
    queryKey: ["library", "all"],
    queryFn: () => fetchLibraryItems(true),
  });
  const [editing, setEditing] = useState<LibraryItem | null>(null);
  // Id do PDF vinculado como livrinho do cronograma (vínculo único)
  const { data: cronogramaBookId = null } = useQuery({
    queryKey: ["admin", "cronograma-book"],
    queryFn: fetchCronogramaBookId,
  });
  
  // Read tab from URL query parameter
  const getInitialTab = () => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam) return tabParam;
    }
    return "central";
  };
  
  const [tab, setTab] = useState(getInitialTab);
  const [categoryFilter, setCategoryFilter] = useState<"all" | "teorico" | "psicotecnico" | "direcao" | "tutorial">("all");
  const isSuper = email === SUPER_ADMIN_EMAIL;

  // A seção ativa vive na URL (?tab=...). Sincroniza aqui: quem navega de
  // fora (folha "Mais" no mobile, sidebar no desktop, link salvo) precisa
  // trocar de seção mesmo com a página já montada — sem isto o painel fica
  // preso na primeira seção.
  const locationSearch = useRouterState({ select: (s) => s.location.searchStr });
  useEffect(() => {
    const t = new URLSearchParams(locationSearch).get("tab");
    if (t && t !== tab) setTab(t);
  }, [locationSearch, tab]);

  /** Troca de seção: atualiza a tela E o endereço (?tab=). */
  const goTab = (id: string) => {
    setTab(id);
    navigate({ to: "/admin", search: { tab: id } });
  };

  // Filter items by selected category
  const filteredItems = categoryFilter === "all"
    ? items
    : items.filter((item) => item.module_type === categoryFilter);

  async function onDelete(item: LibraryItem) {
    if (!confirm(`Apagar "${item.title}"?`)) return;
    const { error } = await supabase.from("library_items").delete().eq("id", item.id);
    if (error) return toast.error(error.message);
    // Se era o livrinho do cronograma, limpa o vínculo junto
    if (cronogramaBookId === item.id) {
      await supabase.from("app_settings").delete().eq("key", CRONOGRAMA_BOOK_KEY);
      qc.invalidateQueries({ queryKey: ["admin", "cronograma-book"] });
    }
    toast.success("Apagado");
    qc.invalidateQueries({ queryKey: ["library"] });
  }

  async function handleOnDragEnd(result: DropResult) {
    if (!result.destination) return;
    if (result.source.index === result.destination.index) return;

    const newItems = Array.from(items);
    const [movedItem] = newItems.splice(result.source.index, 1);
    newItems.splice(result.destination.index, 0, movedItem);

    // Update sort_order based on new positions
    const updatedItems = newItems.map((item, index) => ({
      ...item,
      sort_order: index + 1,
    }));

    // Instant UI update
    qc.setQueryData(["library", "all"], updatedItems);

    // Persist to Supabase
    try {
      const updates = updatedItems.map((item) =>
        supabase.from("library_items").update({ sort_order: item.sort_order }).eq("id", item.id)
      );
      await Promise.all(updates);
    } catch (error) {
      console.error("Erro ao salvar ordem:", error);
      qc.setQueryData(["library", "all"], items); // Revert on error
    }
  }

  const menuItems = [
    { id: "sales", label: "Vendas", icon: ShoppingBag },
    { id: "users", label: "Usuários", icon: Users },
    { id: "library", label: "Postar", icon: Upload },
    { id: "videos", label: "Vídeos", icon: Video },
    { id: "questoes", label: "Questões", icon: ListChecks },
    { id: "ratings", label: "Avaliações", icon: Star },
    { id: "settings", label: "Configurações", icon: Settings },
  ];

  const superItems = [
    { id: "preteste", label: "Pré-teste", icon: ClipboardList },
    { id: "detran", label: "DETRAN", icon: BarChart3 },
    { id: "mig", label: "Teste MIG (Preview Admin)", icon: Brain },
    { id: "maiserradas", label: "Mais erradas", icon: TrendingDown },
    { id: "copiarr2", label: "Copiar para o R2", icon: Copy },
    { id: "oferta", label: "Oferta 3h", icon: Sparkles },
    { id: "whatsappfila", label: "Fila WhatsApp", icon: Sparkles },
    { id: "espelho", label: "Simulado p/ divulgação", icon: Video },
  ];

  // Central: uma entrada só, com as funções antigas agrupadas dentro.
  // Os ids antigos continuam valendo nos links (?tab=sales, ?tab=users...).
  const centralGroups = [
    { id: "central", label: "Central", icon: BarChart3, tabs: ["central"] },
    { id: "sales", label: "Vendas", icon: ShoppingBag, tabs: ["sales"] },
    { id: "users", label: "Usuários", icon: Users, tabs: ["users"] },
    { id: "library", label: "Conteúdo", icon: Upload, tabs: ["library", "videos"] },
    { id: "questoes", label: "Questões", icon: ListChecks, tabs: ["questoes", "preteste", "maiserradas"] },
    { id: "ratings", label: "Avaliações", icon: Star, tabs: ["ratings"] },
    { id: "detran", label: "Ferramentas", icon: Sparkles, tabs: ["detran", "mig", "espelho", "copiarr2", "oferta", "whatsappfila"] },
    { id: "settings", label: "Configurações", icon: Settings, tabs: ["settings"] },
  ].filter((g) => isSuper || !["questoes", "detran"].includes(g.id) || g.id === "questoes");
  const subItems = [...menuItems, ...(isSuper ? superItems : [])].filter((m) =>
    centralGroups.find((g) => g.tabs.includes(tab))?.tabs.includes(m.id),
  );

  return (
    <div className="min-h-screen bg-background">
      {/* Back button */}
      <div className="p-4 pb-0">
        <Link to="/app" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="h-4 w-4" />
          Voltar
        </Link>
      </div>

      {/* Seções do painel — no mobile NÃO existe a sidebar lateral (ela é
          desktop-only), então as seções viram chips roláveis aqui. No desktop
          a sidebar continua mandando; por isso `lg:hidden`. */}
      <nav
        aria-label="Seções do painel"
        className="lg:hidden sticky top-14 z-20 px-4 py-2 bg-background/80 backdrop-blur-xl border-b border-white/10"
      >
        <div className="flex gap-2 overflow-x-auto no-scrollbar">
          {centralGroups.map((m) => {
            const Icon = m.icon;
            const active = m.tabs.includes(tab);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => goTab(m.id)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "shrink-0 flex items-center gap-1.5 h-9 px-3 rounded-full",
                  "text-xs font-semibold border transition-all",
                  active
                    ? "bg-primary/15 border-primary/40 text-primary"
                    : "bg-white/6 border-white/12 text-muted-foreground",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {m.label}
              </button>
            );
          })}
        </div>
        {subItems.length > 1 && (
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar mt-2" aria-label="Dentro desta seção">
            {subItems.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => goTab(m.id)}
                aria-current={tab === m.id ? "page" : undefined}
                className={cn(
                  "shrink-0 h-7 px-2.5 rounded-full text-[11px] font-semibold border",
                  tab === m.id ? "bg-primary text-primary-foreground border-primary" : "bg-white/6 border-white/12 text-muted-foreground",
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}
      </nav>

      {/* Main Content */}
      <main className="overflow-y-auto">
        <div className="p-3 sm:p-6 max-w-[1400px] mx-auto w-full">
          <div className="hidden lg:flex flex-wrap gap-2 mb-4" aria-label="Central do super admin">
            {centralGroups.map((g) => {
              const Icon = g.icon;
              const active = g.tabs.includes(tab);
              return (
                <button key={g.id} type="button" onClick={() => goTab(g.id)} aria-current={active ? "page" : undefined}
                  className={cn("flex items-center gap-1.5 h-9 px-3 rounded-full text-xs font-semibold border",
                    active ? "bg-primary text-primary-foreground border-primary" : "bg-white/6 border-white/12 text-muted-foreground hover:text-foreground")}>
                  <Icon className="h-3.5 w-3.5" />{g.label}
                </button>
              );
            })}
            {subItems.length > 1 && subItems.map((m) => (
              <button key={m.id} type="button" onClick={() => goTab(m.id)} aria-current={tab === m.id ? "page" : undefined}
                className={cn("h-9 px-3 rounded-full text-xs font-semibold border",
                  tab === m.id ? "bg-primary/15 border-primary/40 text-primary" : "bg-transparent border-white/12 text-muted-foreground")}>
                {m.label}
              </button>
            ))}
          </div>
          {tab === "central" && <CentralPanel isSuper={isSuper} goTab={goTab} />}
          {tab === "espelho" && <SimuladoEspelho onExit={() => goTab("central")} />}
          {tab === "sales" && <SalesPanel />}
          {tab === "users" && <UsersPanel />}
          {tab === "ratings" && <RatingsPanel />}
          {tab === "settings" && <SettingsPanel />}
          {tab === "videos" && <VideoTutorialsPanel />}
          {tab === "questoes" && <QuestionsPanel />}
          {tab === "detran" && <AdminDetranStats />}
          {tab === "mig" && <AdminMigPreview />}
          {tab === "preteste" && isSuper && <PreTestePanel />}
          {tab === "maiserradas" && isSuper && <AdminMaisErradas />}
          {tab === "copiarr2" && isSuper && <AdminCopiarR2 />}
          {tab === "oferta" && isSuper && <AdminOferta24h isSuper={isSuper} />}
          {tab === "whatsappfila" && isSuper && <AdminWhatsAppFila />}
          {tab === "library" && (
            <div className="space-y-6">
              <ItemForm
                editing={editing}
                onDone={() => {
                  setEditing(null);
                  refetch();
                  qc.invalidateQueries({ queryKey: ["library"] });
                }}
              />
              <div className="glass rounded-2xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-display font-bold">Itens ({filteredItems.length})</h2>
                  <Tabs value={categoryFilter} onValueChange={(v) => setCategoryFilter(v as "all" | "teorico" | "psicotecnico" | "direcao" | "tutorial")} className="flex-1 max-w-md">
                    <TabsList className="grid grid-cols-5">
                      <TabsTrigger value="all">Todos</TabsTrigger>
                      <TabsTrigger value="teorico">Teórico</TabsTrigger>
                      <TabsTrigger value="psicotecnico">Psicotécnico</TabsTrigger>
                      <TabsTrigger value="direcao">Prático</TabsTrigger>
                      <TabsTrigger value="tutorial">Tutorial</TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>
                <DragDropContext onDragEnd={handleOnDragEnd}>
                  <Droppable droppableId="library-items">
                    {(provided, snapshot) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.droppableProps}
                        className="space-y-2"
                      >
                        {filteredItems.map((item, index) => (
                          <Draggable key={item.id} draggableId={item.id} index={index}>
                            {(provided, snapshot) => (
                              <div
                                ref={provided.innerRef}
                                {...provided.draggableProps}
                                {...provided.dragHandleProps}
                            className={`flex items-center justify-between gap-3 p-3 rounded-xl bg-background/50 transition-shadow ${
                              snapshot.isDragging ? "shadow-xl ring-2 ring-primary" : ""
                            }`}
                          >
                            <div
                              {...provided.dragHandleProps}
                              className="cursor-grab active:cursor-grabbing text-muted-foreground/50 hover:text-muted-foreground p-2"
                              aria-label="Arrastar para reordenar"
                            >
                              <GripVertical className="h-5 w-5" />
                            </div>
                            <div className="flex items-center gap-2">
                              <p className="font-semibold truncate">{item.title}</p>
                              {cronogramaBookId === item.id && (
                                <Badge className="text-xs bg-primary/15 text-primary border border-primary/30 shrink-0">
                                  📖 Livro do cronograma
                                </Badge>
                              )}
                              <Badge variant="secondary" className="text-xs">
                                {item.module_type === "teorico" ? "Teórico" :
                                 item.module_type === "psicotecnico" ? "Psicotécnico" :
                                 item.module_type === "direcao" ? "Prático" :
                                 item.module_type === "tutorial" ? "Tutorial" : item.module_type}
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">
                              {item.item_type.toUpperCase()} · {item.published ? "Publicado" : "Rascunho"}
                              {item.is_paid && ` · R$ ${((item.price_cents ?? 0) / 100).toFixed(2)}`}
                            </p>
                            <div className="flex items-center gap-1">
                              <Button size="icon" variant="ghost" onClick={() => setEditing(item)}><Pencil className="h-4 w-4" /></Button>
                              <Button size="icon" variant="ghost" onClick={() => onDelete(item)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                            </div>
                          </div>
                        )}
                      </Draggable>
                    ))}
                  </div>
                )}
              </Droppable>
            </DragDropContext>
            {filteredItems.length === 0 && <p className="text-sm text-muted-foreground text-center py-6">Nenhum item encontrado. Adicione abaixo ou altere o filtro.</p>}
          </div>
        </div>
      )}
        </div>
      </main>
    </div>
  );
}

const salesChartConfig = {
  vendas: { label: "Vendas", color: "var(--chart-1)" },
  vendasHoje: { label: "Vendas hoje", color: "var(--chart-2)" },
} satisfies ChartConfig;

type SaleRow = {
  id: string;
  user_id: string;
  amount: number | null;
  plan_type: string | null;
  status: string;
  created_at: string;
  metodo_pagamento: MetodoPagamento;
  acesso_liberado: boolean | null;
  mensagem_compra: "enviada" | "pendente" | "falhou" | "sem_registro";
};

const PLAN_SALES_LABELS: Record<string, string> = {
  "1_month": "1 mês (legado)",
  "6_months": "1 ano",
};

function salesPlanLabel(plan: string | null): string {
  return plan ? PLAN_SALES_LABELS[plan] ?? pacotePagamentoLabel(plan) : "—";
}

const METODO_BADGE_CLASS: Record<MetodoPagamento, string> = {
  pix: "text-emerald-700 bg-emerald-500/10 border-emerald-500/30 dark:text-emerald-300",
  cartao: "text-sky-700 bg-sky-500/10 border-sky-500/30 dark:text-sky-300",
  manual: "text-amber-700 bg-amber-500/10 border-amber-500/30 dark:text-amber-300",
  nao_registrado: "text-muted-foreground bg-muted/40 border-border",
};

function MetodoPagamentoBadge({ metodo }: { metodo: MetodoPagamento }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${METODO_BADGE_CLASS[metodo]}`}>
      {METODO_PAGAMENTO_LABEL[metodo]}
    </span>
  );
}

function phoneForWhatsApp(phone: string | null): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  return digits.startsWith("55") ? digits : "55" + digits;
}

function dayKey(iso: string): string {
  const d = new Date(iso);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

// Pré-teste por link — aba só da super admin. Cada link é gerado aqui e vale
// 24 horas; depois do prazo, quem abrir vê "link expirou" (cópias repassadas
// morrem junto). Gerar outro link não cancela os anteriores.
export function PreTestePanel() {
  const [copied, setCopied] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState<{ link: string; expiresAt: string } | null>(null);
  const mintLinkFn = useServerFn(mintPreTesteLink);

  async function generateLink() {
    setGenerating(true);
    try {
      const res = await mintLinkFn();
      setGenerated({ link: `${window.location.origin}/pre-teste/${res.codigo}`, expiresAt: res.expiresAt });
      setCopied(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível gerar o link.");
    } finally {
      setGenerating(false);
    }
  }

  async function copyLink() {
    if (!generated) return;
    try {
      await navigator.clipboard.writeText(generated.link);
    } catch {
      // Fallback para navegadores sem acesso à área de transferência.
      const ta = document.createElement("textarea");
      ta.value = generated.link;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    toast.success("Link copiado");
    setTimeout(() => setCopied(false), 2000);
  }

  const expiresLabel = generated
    ? new Date(generated.expiresAt).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="space-y-6">
      <div className="glass rounded-2xl p-4 space-y-3">
        <h2 className="font-display font-bold">Pré-teste por link</h2>
        <p className="text-sm text-muted-foreground">
          Cada aluno faz {PRE_TESTE_TOTAL} questões sorteadas de {PRE_TESTE_IDS.length},
          com mínimo de {PRE_TESTE_PASS_SCORE} acertos para passar. O aluno não vê o
          resultado na tela — recebe no WhatsApp com a nota e as questões que errou.
          Você, como super admin, faz o teste pelo link e vê o resultado na tela.
        </p>
        <p className="text-sm text-muted-foreground">
          Gere um link válido por <strong>24 horas</strong> e envie para a pessoa. Depois
          do prazo o link expira — inclusive cópias que ela repassar. Gerar outro link
          não cancela os anteriores.
        </p>
        {generated ? (
          <>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                value={generated.link}
                readOnly
                onFocus={(e) => e.target.select()}
                aria-label="Link do pré-teste"
                className="flex-1"
              />
              <div className="flex gap-2">
                <Button onClick={copyLink}>
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? "Copiado!" : "Copiar link"}
                </Button>
                <Button variant="outline" onClick={() => window.open(generated.link, "_blank")}>
                  <ExternalLink className="h-4 w-4" />
                  Abrir pré-teste
                </Button>
                <Button variant="outline" onClick={generateLink} disabled={generating}>
                  {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Gerar outro
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Válido até {expiresLabel}.</p>
          </>
        ) : (
          <Button onClick={generateLink} disabled={generating}>
            {generating ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            Gerar link de 24h
          </Button>
        )}
      </div>
      <AdminPreTesteConvites />
    </div>
  );
}

// Ranking de horas (0h–23h) para os picos de horário: maior contagem
// primeiro, 3 melhores horas em destaque. Horas sem nada não aparecem.
function HourRanking({ title, rows, countLabel }: { title: string; rows: [number, number][]; countLabel: string }) {
  return (
    <div>
      <h3 className="text-sm font-semibold mb-2">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-6">Sem dados no período.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border/40">
          <table className="w-full text-sm">
            <thead className="bg-background/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-center px-3 py-2 w-16">#</th>
                <th className="text-left px-3 py-2">Hora</th>
                <th className="text-center px-3 py-2">{countLabel}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([hour, count], index) => (
                <tr key={hour} className={`border-t border-border/30 ${index < 3 ? "bg-primary/5" : ""}`}>
                  <td className="text-center px-3 py-2">
                    {index === 0 ? "🥇" : index === 1 ? "🥈" : index === 2 ? "🥉" : (
                      <span className="text-muted-foreground">{index + 1}º</span>
                    )}
                  </td>
                  <td className="px-3 py-2 font-medium">{String(hour).padStart(2, "0")}h</td>
                  <td className="text-center px-3 py-2">
                    <span className="font-bold text-primary">{count}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}


function CentralBars({ title, rows, empty = "Sem registro" }: { title: string; rows: CentralBar[]; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="glass rounded-2xl p-4 min-w-0">
      <h3 className="font-display font-bold mb-3">{title}</h3>
      {rows.length === 0 || rows.every((r) => r.value === 0) ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => (
            <div key={row.label} className="grid grid-cols-[minmax(110px,190px)_1fr_auto] items-center gap-2 text-xs">
              <span className="truncate font-medium" title={row.label}>{row.label}</span>
              <span className="h-4 rounded-full bg-muted/50 overflow-hidden">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(row.value ? 4 : 0, (row.value / max) * 100)}%` }} />
              </span>
              <span className="font-bold tabular-nums">{row.value}{row.detail ? <span className="ml-1 font-normal text-muted-foreground">{row.detail}</span> : null}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function CentralPanel({ isSuper, goTab }: { isSuper: boolean; goTab: (id: string) => void }) {
  const centralFn = useServerFn(getAdminCentralReport);
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin", "central"],
    queryFn: () => centralFn({ data: undefined }),
  });
  const metrics = useMemo(
    () => data ? calcularMetricasCentral(data.transactions, data.profiles) : null,
    [data],
  );
  const bancoCentral = useQuestionBank();
  const materiaisCentral = useMemo(() => contarMateriais(bancoCentral), [bancoCentral]);
  const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const pct = (v: number | null) => v === null ? "sem registro" : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (error || !metrics) {
    return <div className="glass rounded-2xl p-4 text-sm text-destructive">Não consegui carregar a Central: {error instanceof Error ? error.message : "erro desconhecido"}</div>;
  }

  const kpis = [
    ["Cadastros hoje", metrics.today.signups], ["Cadastros 7 dias", metrics.last7.signups], ["Cadastros 30 dias", metrics.last30.signups],
    ["Vendas hoje", metrics.today.sales], ["Vendas 7 dias", metrics.last7.sales], ["Vendas 30 dias", metrics.last30.sales],
    ["Receita 30 dias", currency.format(metrics.last30.revenue)], ["Ticket médio 30 dias", metrics.last30.ticket === null ? "sem registro" : currency.format(metrics.last30.ticket)],
    ["Conversão 30 dias", pct(metrics.last30.conversion)], ["Usuários ativos", metrics.active], ["Bloqueados", metrics.blocked], ["Pendentes", metrics.pendingUsers],
  ] as const;
  const alerts = [
    ["Pagos sem acesso", metrics.paidWithoutAccess, "users"],
    ["Mensagem pendente", metrics.messagePending, "whatsappfila"],
    ["Mensagem falhou", metrics.messageFailed, "whatsappfila"],
    ["Mensagem sem registro", metrics.messageNoRecord, "sales"],
    ["Pagamentos pendentes", metrics.pendingTransactions, "sales"],
    ["Pagamentos expirados/cancelados", metrics.expiredTransactions, "sales"],
    ["Acessos expirados", metrics.expiredUsers, "users"],
    ["Questões sem classificação", materiaisCentral.semClassificacao.length, "questoes"],
  ] as const;
  const shortcuts = [
    ["sales", "Vendas e pagamentos", "Quem pagou, método, pacote e mensagem"],
    ["users", "Usuários e bloqueios", "Pago, liberado, pendente, bloqueado e ações"],
    ["library", "Conteúdo / Feed", "Postar e organizar material"],
    ["videos", "Vídeos", "Tutoriais e vídeos do Feed"],
    ["questoes", "Questões", "Banco, edição e importação"],
    ...(isSuper ? [
      ["preteste", "Pré-teste", "Links e convites"],
      ["maiserradas", "Mais erradas", "Questões que mais derrubam"],
      ["detran", "DETRAN", "Estatísticas e índices"],
      ["mig", "Teste MIG", "Prévia do psicotécnico"],
      ["espelho", "Simulado divulgação", "Tela para live/divulgação"],
      ["oferta", "Oferta 3h", "Preços, cupom e janelas"],
      ["whatsappfila", "Fila WhatsApp", "Mensagens pendentes e falhas"],
      ["copiarr2", "Copiar para o R2", "Migração de arquivos"],
    ] as const : []),
    ["ratings", "Avaliações", "Notas, comentários e contribuições"],
    ["settings", "Configurações", "WhatsApp, grupo, suporte e mensagens"],
  ] as const;

  return (
    <div className="space-y-4">
      <header className="glass rounded-2xl p-4 sm:p-5">
        <p className="text-xs font-bold uppercase tracking-wider text-primary">Super admin</p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold">Central</h1>
        <p className="text-sm text-muted-foreground mt-1">Tudo num lugar só: vendas, quem pagou, bloqueios, métricas, conteúdo, questões e configurações.</p>
      </header>

      <section aria-label="Resumo" className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2 sm:gap-3">
        {kpis.map(([label, value]) => (
          <div key={label} className="glass rounded-2xl p-3 sm:p-4 min-w-0">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
            <p className="text-xl sm:text-2xl font-display font-bold mt-1 break-words">{value}</p>
          </div>
        ))}
      </section>

      <section className="glass rounded-2xl p-4">
        <h2 className="font-display font-bold mb-3">Precisa de atenção</h2>
        <div className="flex flex-wrap gap-2">
          {alerts.map(([label, value, tab]) => (
            <button key={label} type="button" onClick={() => goTab(tab)}
              className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold",
                value > 0 ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-border bg-muted/30 text-muted-foreground")}>
              {label}: {value}
            </button>
          ))}
        </div>
      </section>

      <CentralBars
        title={`Questões por material (${materiaisCentral.total.toLocaleString("pt-BR")} no Geral)`}
        rows={MATERIAIS_ESTUDO.map((m) => ({ label: m.label, value: materiaisCentral.porMaterial[m.id] }))}
      />
      {materiaisCentral.semClassificacao.length > 0 && (
        <p className="text-xs text-destructive">
          Sem classificação: {materiaisCentral.semClassificacao.map((q) => q.id).join(", ")} — abra Questões e escolha o material.
        </p>
      )}

      {isSuper && <IndiceVideosPanel />}

      <div className="grid gap-3 xl:grid-cols-2">
        <CentralBars title={`Vendas por dia — últimos 14 dias (média ${metrics.averageSalesPerDay14.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}/dia · pico ${metrics.peakDay14.label}: ${metrics.peakDay14.value})`} rows={metrics.last14} />
        <CentralBars title="Melhores dias da semana para compra" rows={metrics.weekdays} />
        <CentralBars title="Melhores horários de compra" rows={metrics.hours} />
        <CentralBars title="Vendas por método" rows={metrics.methods.map((r) => ({ ...r, label: METODO_PAGAMENTO_LABEL[r.label as MetodoPagamento] ?? r.label }))} />
        <CentralBars title="Vendas por pacote" rows={metrics.packages.map((r) => ({ ...r, label: r.label === "sem_registro" ? "Sem registro" : salesPlanLabel(r.label) }))} />
        <CentralBars title="Compradores por origem" rows={metrics.origins.map((r) => ({ ...r, label: r.label === "sem_registro" ? "Sem registro" : comoConheceuLabel(r.label) }))} />
      </div>

      <section className="glass rounded-2xl p-4">
        <h2 className="font-display font-bold mb-3">Todas as funções</h2>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {shortcuts.map(([tab, label, detail]) => (
            <button key={tab} type="button" onClick={() => goTab(tab)} className="text-left rounded-xl border border-border/60 bg-background/40 p-3 hover:border-primary/50">
              <span className="block font-semibold text-sm">{label}</span>
              <span className="block text-xs text-muted-foreground mt-0.5">{detail}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function IndiceVideosPanel() {
  const buscar = useServerFn(getIndiceVideos);
  const marcar = useServerFn(setVideoFeito);
  const salvarVideo = useServerFn(setVideoQuestao);
  const banco = useQuestionBank();
  const [janela, setJanela] = useState<JanelaErradas>(30);
  const [material, setMaterial] = useState<string | null>(null);
  const [feitos, setFeitos] = useState<Set<string>>(new Set());
  const [vinculos, setVinculos] = useState<Map<string, VinculoVideoQuestao>>(new Map());
  const [links, setLinks] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState<string | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin", "indice-videos", janela],
    queryFn: () => buscar({ data: { janela } }),
  });
  useEffect(() => {
    if (data) {
      setFeitos(new Set(data.videosFeitos));
      setVinculos(new Map((data.videos ?? []).map((v) => [v.question_id, v])));
    }
  }, [data]);
  const preTeste = useMemo(() => new Set(PRE_TESTE_IDS), []);
  const itens = useMemo(() => {
    if (!data) return [];
    const porId = new Map(banco.map((q) => [q.id, q]));
    const lista = montarIndiceVideos(
      banco.map((q) => ({
        id: q.id,
        statement: q.statement,
        material: materialDaQuestao(q),
        preTeste: preTeste.has(q.id),
        prova: q.incidence === "altissima" || q.incidence === "alta",
      })),
      data.stats,
      feitos,
      material,
      30,
      vinculos,
    );
    return lista.map((item) => ({ ...item, q: porId.get(item.id) }));
  }, [banco, data, feitos, material, preTeste, vinculos]);

  async function alternar(questionId: string) {
    // Desmarcar com vídeo postado = remover o vínculo (com confirmação).
    if (vinculos.has(questionId)) { await removerVideo(questionId); return; }
    const antes = feitos;
    const depois = alternarVideoFeito(feitos, questionId);
    setFeitos(depois);
    try {
      await marcar({ data: { questionId, feito: depois.has(questionId) } });
    } catch (err) {
      setFeitos(antes);
      toast.error(err instanceof Error ? err.message : "Não consegui salvar a marcação.");
    }
  }

  async function gravarVinculo(questionId: string, url: string, fonte: FonteVideoQuestao) {
    await salvarVideo({ data: { questionId, videoUrl: url, videoSource: fonte } });
    setVinculos((m) => aplicarVinculoVideo(m, { question_id: questionId, video_url: url, video_source: fonte }));
    setFeitos((f) => new Set(f).add(questionId)); // anexou = vídeo feito
    toast.success("Vídeo postado na questão. A aluna vê o play ao lado da cartinha.");
  }

  async function carregarVideo(questionId: string, file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("video/") && !/\.(mp4|webm|mov|m4v)$/i.test(file.name)) {
      toast.error("Escolha um arquivo de vídeo (MP4, WebM ou MOV)."); return;
    }
    setEnviando(questionId);
    try {
      const url = await uploadToBucket(file, "videos", { fileName: `questao-${questionId}-${Date.now().toString(36)}` });
      await gravarVinculo(questionId, url, "upload");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não consegui carregar o vídeo.");
    } finally { setEnviando(null); }
  }

  async function salvarLink(questionId: string) {
    const url = normalizarVideoQuestao(links[questionId]);
    if (!url) { toast.error("Cole um link https do YouTube, TikTok ou Instagram."); return; }
    setEnviando(questionId);
    try { await gravarVinculo(questionId, url, "link"); setLinks((l) => ({ ...l, [questionId]: "" })); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Não consegui salvar o link."); }
    finally { setEnviando(null); }
  }

  async function removerVideo(questionId: string) {
    if (!window.confirm("Remover o vídeo desta questão? O arquivo não é apagado, só sai o vínculo e o play some para a aluna.")) return;
    setEnviando(questionId);
    try {
      await salvarVideo({ data: { questionId, videoUrl: null } });
      setVinculos((m) => removerVinculoVideo(m, questionId));
      setFeitos((f) => { const n = new Set(f); n.delete(questionId); return n; });
      toast.success("Vínculo removido. O arquivo continua guardado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não consegui remover o vínculo.");
    } finally { setEnviando(null); }
  }

  const semTabela = Boolean(data && !data.tabelaPeriodoPronta);

  return (
    <section className="glass rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display font-bold">Índice para vídeos — mais erradas</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Ranking das 30 mais erradas, juntando prova/pré-teste. Clique numa questão para carregar, substituir ou ver o vídeo de explicação. Só você, super admin, vê estes números.
          </p>
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar mt-3" aria-label="Filtrar por material">
        <button type="button" onClick={() => setMaterial(null)}
          className={cn("shrink-0 h-7 px-2.5 rounded-full text-[11px] font-semibold border",
            material === null ? "bg-primary/15 border-primary/40 text-primary" : "bg-white/6 border-white/12 text-muted-foreground")}>
          Todos
        </button>
        {MATERIAIS_ESTUDO.map((m) => (
          <button key={m.id} type="button" onClick={() => setMaterial(m.id)}
            className={cn("shrink-0 h-7 px-2.5 rounded-full text-[11px] font-semibold border",
              material === m.id ? "bg-primary/15 border-primary/40 text-primary" : "bg-white/6 border-white/12 text-muted-foreground")}>
            {m.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : error ? (
        <p className="text-sm text-destructive mt-3">Não consegui carregar o índice: {error instanceof Error ? error.message : "erro desconhecido"}</p>
      ) : (
        <>
          {semTabela && (
            <p className="rounded-xl border border-amber-400/50 bg-amber-400/10 p-3 text-sm mt-3">
"O agregado ainda não existe: cole uma vez o SQL do índice de vídeos e o ranking começa a encher conforme as alunas respondem. Sem inventar número; questões de prova/pré-teste seguem listadas abaixo."
            </p>
          )}
          {data && !data.tabelaVideoPronta && (
            <p className="text-xs text-muted-foreground mt-2">Postar vídeo aguarda o mesmo SQL; a lista funciona sem ele e nada é salvo até colar.</p>
          )}
          {itens.length === 0 ? (
            <p className="text-sm text-muted-foreground mt-3">Sem registro neste recorte.</p>
          ) : (
            <ol className="mt-3 space-y-2">
              {itens.map((item, i) => (
                <li key={item.id} className="rounded-xl border border-border/60 bg-background/40 p-3">
                  <div className="flex items-start gap-3">
                    <span className="font-display font-bold text-primary w-7 shrink-0">{i + 1}º</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium leading-snug line-clamp-2">{item.statement}</p>
                      <p className="text-[11px] text-muted-foreground mt-1 flex flex-wrap gap-x-2 gap-y-1">
                        <span>{item.material ? MATERIAL_ESTUDO_LABELS[item.material as MaterialEstudoId] : "Sem classificação"}</span>
                        {item.preTeste && <span className="font-bold text-primary">Pré-teste/prova</span>}
                        {!item.preTeste && item.prova && <span className="font-bold text-primary">Cai na prova</span>}
                        {item.stat ? (
                          <span>{item.stat.erros} erros em {item.stat.respostas} respostas ({String(item.stat.pctErro).replace(".", ",")}%){item.stat.alunos !== null ? ` · ${item.stat.alunos} alunas` : ""}</span>
                        ) : (
                          <span>sem registro ainda</span>
                        )}
                      </p>
                      {item.q && (
                        <details className="mt-2 text-sm">
                          <summary className="cursor-pointer text-xs font-semibold text-primary">Gabarito, explicação e macete</summary>
                          <p className="mt-2 font-semibold">{"ABCD"[item.q.correctIndex]}) {item.q.options[item.q.correctIndex]}</p>
                          <p className="text-muted-foreground mt-1">{item.q.detailedExplanation ?? item.q.explanation}</p>
                          {(item.q.memoryHook ?? item.q.tip ?? item.q.commonMistake) && (
                            <p className="mt-1">🧠 {item.q.memoryHook ?? item.q.tip ?? item.q.commonMistake}</p>
                          )}
                        </details>
                      )}
                    </div>
                    <div className="shrink-0 w-44 space-y-2">
                      <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold", item.videoUrl ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300" : "bg-white/8 text-muted-foreground")}>
                        {item.videoUrl ? "▶ Vídeo postado" : "Sem vídeo"}
                      </span>
                      <label className="flex items-center gap-1.5 text-xs font-semibold">
                        <input type="checkbox" checked={item.videoFeito} onChange={() => alternar(item.id)} className="h-4 w-4 accent-pink-500" />
                        Vídeo feito
                      </label>
                      <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-primary px-2 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90">
                        {enviando === item.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                        {item.videoUrl ? "Substituir vídeo" : "Carregar vídeo"}
                        <input type="file" accept="video/*,.mp4,.webm,.mov,.m4v" className="hidden" disabled={enviando === item.id}
                          onChange={(e) => { void carregarVideo(item.id, e.target.files?.[0]); e.target.value = ""; }} />
                      </label>
                      {item.videoUrl && (
                        <div className="flex gap-1.5">
                          <a href={item.videoUrl} target="_blank" rel="noreferrer" className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-border px-2 py-1.5 text-xs font-bold hover:border-primary/50">
                            <Play className="h-3.5 w-3.5" /> Ver vídeo
                          </a>
                          <button type="button" disabled={enviando === item.id} onClick={() => void removerVideo(item.id)}
                            className="rounded-lg border border-border px-2 py-1.5 text-xs font-bold text-destructive hover:border-destructive/60">
                            Remover
                          </button>
                        </div>
                      )}
                      <div className="flex gap-1.5">
                        <input value={links[item.id] ?? ""} onChange={(e) => setLinks((l) => ({ ...l, [item.id]: e.target.value }))}
                          placeholder="ou cole o link do vídeo" className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2 py-1.5 text-xs" />
                        <button type="button" disabled={enviando === item.id} onClick={() => void salvarLink(item.id)}
                          className="shrink-0 rounded-lg border border-border px-2 py-1.5 text-xs font-bold hover:border-primary/50">Salvar</button>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

export function SalesPanel() {
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showBestDays, setShowBestDays] = useState(false);
  // Preset ativo (para destacar o botão); null = período personalizado (De/Até)
  const [activePreset, setActivePreset] = useState<string | null>("tudo");
  const salesFn = useServerFn(getSalesReport);

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "sales"],
    queryFn: async () => {
      const result = await salesFn({ data: undefined });
      const buyers = new Map<string, SalesReportProfile>(
        (result.profiles ?? []).map((p) => [p.id, p]),
      );
      return { sales: result.sales ?? [], buyers, registrations: result.registrations ?? [] };
    },
  });

  function withinRange(iso: string): boolean {
    if (!dateFrom && !dateTo) return true;
    const t = new Date(iso).getTime();
    if (dateFrom && t < new Date(dateFrom + "T00:00:00").getTime()) return false;
    if (dateTo && t > new Date(dateTo + "T23:59:59").getTime()) return false;
    return true;
  }

  const filtered = (data?.sales ?? []).filter((s) => withinRange(s.created_at));
  const totalSales = filtered.length;
  const revenue = filtered.reduce((acc, s) => acc + (s.amount ?? 0), 0);
  const uniqueBuyers = new Set(filtered.map((s) => s.user_id)).size;
  const metodoCounts = {
    pix: filtered.filter((s) => s.metodo_pagamento === "pix").length,
    cartao: filtered.filter((s) => s.metodo_pagamento === "cartao").length,
    manual: filtered.filter((s) => s.metodo_pagamento === "manual").length,
    nao_registrado: filtered.filter((s) => s.metodo_pagamento === "nao_registrado").length,
  };

  // Cadastros no período (mesmo filtro De/Até) e conversão por coorte: dos
  // cadastros do período, quantos têm Pix confirmado em qualquer data.
  const registrationsInPeriod = (data?.registrations ?? []).filter((r) => withinRange(r.created_at));
  const buyerIds = new Set((data?.sales ?? []).map((s) => s.user_id));
  const convertedCount = registrationsInPeriod.filter((r) => buyerIds.has(r.id)).length;
  const conversionRate =
    registrationsInPeriod.length > 0 ? convertedCount / registrationsInPeriod.length : null;

  // Picos de horário (hora local, mesma base do dayKey): ranking da maior
  // para a menor contagem. Hora 0h–23h.
  const rankHours = (items: { created_at: string }[]): [number, number][] => {
    const counts = new Map<number, number>();
    for (const it of items) {
      const h = new Date(it.created_at).getHours();
      counts.set(h, (counts.get(h) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  };
  const signupHours = rankHours(registrationsInPeriod);
  const salesHours = rankHours(filtered);

  const byDay = new Map<string, number>();
  for (const s of filtered) {
    const k = dayKey(s.created_at);
    byDay.set(k, (byDay.get(k) ?? 0) + 1);
  }
  const todayKey = dayKey(new Date().toISOString());
  const chartData = Array.from(byDay.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, count]) => {
      const [, m, d] = k.split("-").map(Number);
      return {
        label: `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`,
        vendas: count,
        isHoje: k === todayKey,
      };
    });

  const bestDaysData = Array.from(byDay.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([k, count], index) => {
      const [, m, d] = k.split("-").map(Number);
      const revenueForDay = filtered
        .filter((s) => dayKey(s.created_at) === k)
        .reduce((acc, s) => acc + (s.amount ?? 0), 0);
      return {
        rank: index + 1,
        date: `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`,
        fullDate: k,
        vendas: count,
        receita: revenueForDay,
        isHoje: k === todayKey,
      };
    });

  type PeriodPreset = "hoje" | "7" | "15" | "30" | "mes" | "tudo" | "bestDays";

  function applyPreset(preset: PeriodPreset) {
    setActivePreset(preset);
    if (preset === "bestDays") {
      setShowBestDays(true);
      return;
    }
    setShowBestDays(false);
    if (preset === "tudo") {
      setDateFrom("");
      setDateTo("");
      return;
    }
    const today = new Date();
    const fmt = (dt: Date) =>
      `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    // Último mês = mês civil anterior (ex.: em set/2026, 01/08 a 31/08)
    if (preset === "mes") {
      const first = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const last = new Date(today.getFullYear(), today.getMonth(), 0);
      setDateFrom(fmt(first));
      setDateTo(fmt(last));
      return;
    }
    const from = new Date(today);
    if (preset === "7") from.setDate(today.getDate() - 6);
    else if (preset === "15") from.setDate(today.getDate() - 14);
    else if (preset === "30") from.setDate(today.getDate() - 29);
    setDateFrom(fmt(from));
    setDateTo(fmt(today));
  }

  const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

  if (isLoading) {
    return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  }

  return (
    <div className="space-y-4">
      <div className="glass rounded-2xl p-4 flex flex-wrap items-end gap-3">
        <div>
          <Label className="text-xs">De</Label>
          <Input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setActivePreset(null); }} className="w-40" />
        </div>
        <div>
          <Label className="text-xs">Até</Label>
          <Input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setActivePreset(null); }} className="w-40" />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {(["hoje", "7", "15", "30", "mes", "tudo", "bestDays"] as const).map((p) => {
            const label =
              p === "hoje" ? "Hoje"
              : p === "7" ? "Últimos 7 dias"
              : p === "15" ? "Quinzena"
              : p === "30" ? "Últimos 30 dias"
              : p === "mes" ? "Último mês"
              : p === "bestDays" ? "🏆 Melhores Dias"
              : "Tudo";
            const selected = p === "bestDays" ? showBestDays : activePreset === p && !showBestDays;
            return (
              <Button
                key={p}
                size="sm"
                variant={selected ? "default" : "outline"}
                onClick={() => applyPreset(p)}
                title={
                  p === "mes" ? "Do dia 1 ao último dia do mês anterior"
                  : p === "15" ? "Últimos 15 dias"
                  : undefined
                }
              >
                {label}
              </Button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground ml-auto">
          Compradores com Pix confirmado (status CONCLUÍDA).
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <div className="glass rounded-2xl p-4">
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Vendas</p>
          <p className="text-3xl font-display font-bold mt-1 text-primary">{totalSales}</p>
        </div>
        <div className="glass rounded-2xl p-4">
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Receita</p>
          <p className="text-3xl font-display font-bold mt-1 text-success">{currency.format(revenue)}</p>
        </div>
        <div className="glass rounded-2xl p-4">
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Compradores únicos</p>
          <p className="text-3xl font-display font-bold mt-1 text-warning">{uniqueBuyers}</p>
        </div>
        <div className="glass rounded-2xl p-4">
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Dias com venda</p>
          <p className="text-3xl font-display font-bold mt-1 text-primary-glow">{chartData.filter((c) => c.vendas > 0).length}</p>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="glass rounded-2xl p-4">
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Cadastros no período</p>
          <p className="text-3xl font-display font-bold mt-1 text-primary">{registrationsInPeriod.length}</p>
        </div>
        <div className="glass rounded-2xl p-4">
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Cadastros que compraram</p>
          <p className="text-3xl font-display font-bold mt-1 text-success">{convertedCount}</p>
          <p className="text-xs text-muted-foreground mt-1">Dos cadastros do período, quantos compraram (em qualquer data).</p>
        </div>
        <div className="glass rounded-2xl p-4">
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Taxa de conversão</p>
          <p className="text-3xl font-display font-bold mt-1 text-warning">
            {conversionRate === null ? "—" : `${(conversionRate * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}
          </p>
          <p className="text-xs text-muted-foreground mt-1">Cadastros recentes ainda podem comprar depois.</p>
        </div>
      </div>

      <div className="glass rounded-2xl p-4">
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <h2 className="font-display font-bold">Vendas por dia</h2>
          <span className="text-xs text-muted-foreground">Passe o mouse nas barras para detalhes.</span>
        </div>
        {chartData.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-10">Nenhuma venda no período selecionado.</p>
        ) : (
          <ChartContainer config={salesChartConfig} className="aspect-auto h-[260px] w-full">
            <BarChart data={chartData}>
              <defs>
                <linearGradient id="fillVendas" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-vendas)" />
                  <stop offset="100%" stopColor="var(--color-vendas)" stopOpacity={0.35} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={30} />
              <ChartTooltip cursor={false} content={<ChartTooltipContent nameKey="vendas" />} />
              <Bar dataKey="vendas" radius={[6, 6, 2, 2]}>
                {chartData.map((entry) => (
                  <Cell key={entry.label} fill={entry.isHoje ? "var(--color-vendasHoje)" : "url(#fillVendas)"} />
                ))}
              </Bar>
            </BarChart>
          </ChartContainer>
        )}
      </div>

      <div className="glass rounded-2xl p-4">
        <h2 className="font-display font-bold mb-1">Picos de horário</h2>
        <p className="text-xs text-muted-foreground mb-3">
          Horário local, no período selecionado. As 3 melhores horas de cada um em destaque.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <HourRanking title="Cadastros por hora" rows={signupHours} countLabel="Cadastros" />
          <HourRanking title="Vendas por hora" rows={salesHours} countLabel="Vendas" />
        </div>
      </div>

      {/* Melhores Dias Ranking */}
      {showBestDays && bestDaysData.length > 0 && (
        <div className="glass rounded-2xl p-4">
          <h2 className="font-display font-bold mb-3 flex items-center gap-2">
            🏆 Ranking de Melhores Dias
            <span className="text-xs font-normal text-muted-foreground">(ordenado por vendas)</span>
          </h2>
          <div className="overflow-x-auto rounded-lg border border-border/40">
            <table className="w-full text-sm">
              <thead className="bg-background/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="text-center px-3 py-2 w-16">#</th>
                  <th className="text-left px-3 py-2">Data</th>
                  <th className="text-center px-3 py-2">Vendas</th>
                  <th className="text-right px-3 py-2">Receita</th>
                </tr>
              </thead>
              <tbody>
                {bestDaysData.map((day) => (
                  <tr 
                    key={day.fullDate} 
                    className={`border-t border-border/30 ${
                      day.rank <= 3 ? 'bg-primary/5' : ''
                    } ${day.isHoje ? 'bg-success/10' : ''}`}
                  >
                    <td className="text-center px-3 py-2">
                      {day.rank === 1 ? '🥇' : day.rank === 2 ? '🥈' : day.rank === 3 ? '🥉' : (
                        <span className="text-muted-foreground">{day.rank}º</span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-medium">
                      {day.date}
                      {day.isHoje && <span className="ml-2 text-xs text-success">(Hoje)</span>}
                    </td>
                    <td className="text-center px-3 py-2">
                      <span className="font-bold text-primary">{day.vendas}</span>
                    </td>
                    <td className="text-right px-3 py-2 text-success font-medium">
                      {currency.format(day.receita)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="glass rounded-2xl p-4">
        <h2 className="font-display font-bold mb-2">Compradores ({filtered.length})</h2>
        <div className="flex flex-wrap gap-1.5 mb-3" aria-label="Vendas por método de pagamento">
          <span className="text-xs text-muted-foreground self-center">Pagaram por:</span>
          <MetodoPagamentoBadge metodo="pix" /><span className="text-xs font-semibold self-center">{metodoCounts.pix}</span>
          <MetodoPagamentoBadge metodo="cartao" /><span className="text-xs font-semibold self-center">{metodoCounts.cartao}</span>
          <MetodoPagamentoBadge metodo="manual" /><span className="text-xs font-semibold self-center">{metodoCounts.manual}</span>
          {metodoCounts.nao_registrado > 0 && (<><MetodoPagamentoBadge metodo="nao_registrado" /><span className="text-xs font-semibold self-center">{metodoCounts.nao_registrado}</span></>)}
        </div>
        <div className="overflow-x-auto rounded-lg border border-border/40">
          <table className="w-full text-sm">
            <thead className="bg-background/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left px-3 py-2">Nome</th>
                <th className="text-left px-3 py-2">E-mail</th>
                <th className="text-left px-3 py-2">Telefone</th>
                <th className="text-left px-3 py-2">Pacote</th>
                <th className="text-left px-3 py-2">Pagamento</th>
                <th className="text-left px-3 py-2">Valor</th>
                <th className="text-left px-3 py-2">Status</th>
                <th className="text-left px-3 py-2">Acesso</th>
                <th className="text-left px-3 py-2">Mensagem</th>
                <th className="text-left px-3 py-2">Data</th>
                <th className="text-right px-3 py-2">WhatsApp</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((sale) => {
                const buyer = data?.buyers.get(sale.user_id);
                const wa = phoneForWhatsApp(buyer?.phone ?? null);
                return (
                  <tr key={sale.id} className="border-t border-border/30">
                    <td className="px-3 py-2">{buyer?.display_name ?? "—"}</td>
                    <td className="px-3 py-2">{buyer?.email ?? "—"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{buyer?.phone ?? "—"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{salesPlanLabel(sale.plan_type)}</td>
                    <td className="px-3 py-2"><MetodoPagamentoBadge metodo={sale.metodo_pagamento} /></td>
                    <td className="px-3 py-2 whitespace-nowrap">{currency.format(sale.amount ?? 0)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{sale.status === "CONCLUIDA" ? "Pago" : sale.status}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{sale.acesso_liberado === null ? "Sem registro" : sale.acesso_liberado ? "Liberado" : "Não liberado"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{{ enviada: "Enviada", pendente: "Pendente", falhou: "Falhou", sem_registro: "Sem registro" }[sale.mensagem_compra]}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {new Date(sale.created_at).toLocaleDateString("pt-BR")}{" "}
                      <span className="text-muted-foreground">
                        {new Date(sale.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      {wa ? (
                        <a
                          href={`https://wa.me/${wa}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-success bg-success/10 border border-success/30 px-2.5 py-1 rounded-full hover:bg-success/20 transition-colors"
                          title={`Chamar ${buyer?.display_name ?? "cliente"} no WhatsApp`}
                        >
                          <MessageCircle className="h-3.5 w-3.5" /> Chamar
                        </a>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">Sem telefone</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={11} className="text-center text-muted-foreground py-6">Nenhuma venda encontrada.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const EMPLOYMENT_LABELS: Record<string, string> = {
  clt: "CLT",
  carteira_assinada: "CLT",
  autonomo: "Autônomo(a)",
  estudante: "Estudante",
  trabalha_estuda: "Trabalha e Estuda",
  desempregado: "Desempregado(a)",
  nao_trabalha: "Não trabalha",
  outro: "Outros",
};

const PAGE_SIZES = [10, 100, 1000, 99999] as const;

type ProfileRow = {
  id: string;
  display_name: string | null;
  email: string | null;
  cpf: string | null;
  phone: string | null;
  employment_status: string | null;
  employment_other: string | null;
  status: string;
  expires_at: string | null;
  created_at: string;
  needs_new_password: boolean | null;
  access_status: string | null;
  access_reason: string | null;
  free_trial_enabled: boolean | null;
  como_conheceu?: string | null;
};

function StatusSelect({ user, isPaid, onRefresh }: { user: ProfileRow; isPaid: boolean; onRefresh: () => void }) {
  const [saving, setSaving] = useState(false);
  const [localValue, setLocalValue] = useState<string | null>(null);
  const qc = useQueryClient();

  const serverValue = user.status === "ativo" && isPaid
    ? "pago"
    : user.status === "ativo" && !isPaid
      ? "liberado"
      : user.status === "pendente_pagamento"
        ? "pendente_pagamento"
        : user.status ?? "pendente_pagamento";
  // Valor recém-escolhido aparece na hora, sem esperar recarregar a lista.
  const currentValue = localValue ?? serverValue;

  async function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const newValue = e.target.value;
    if (newValue === currentValue) return;
    setSaving(true);
    try {
      const ops = await import("@/lib/admin-operations.server");
      if (newValue === "pago") {
        // Pago: NÃO passar expiresAt — activateUser calcula do plano (1 ano)
        await ops.activateUser({
          data: {
            userId: user.id,
            reason: "pago",
          },
        });
      } else if (newValue === "liberado") {
        // Liberado (trial): sempre 30 dias a partir de agora
        await ops.activateUser({
          data: {
            userId: user.id,
            reason: "liberado",
          },
        });
      } else if (newValue === "pendente_pagamento") {
        await ops.deactivateUser({ data: { userId: user.id } });
      }
      setLocalValue(newValue);
      // Atualiza a linha no cache na hora (contadores e filtros acompanham).
      qc.setQueryData<ProfileRow[]>(["admin", "profiles"], (old) =>
        (old ?? []).map((u) =>
          u.id === user.id
            ? {
                ...u,
                status: newValue === "pendente_pagamento" ? "pendente_pagamento" : "ativo",
                access_reason: newValue === "pendente_pagamento" ? u.access_reason : newValue,
              }
            : u,
        ),
      );
      toast.success("Status atualizado");
      onRefresh();
    } catch (err) {
      setLocalValue(null);
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar");
    } finally {
      setSaving(false);
    }
  }

  const colorClass = currentValue === "pago"
    ? "text-success bg-success/10 border-success/30"
    : currentValue === "liberado"
      ? "text-warning bg-warning/10 border-warning/30"
      : "text-muted-foreground bg-muted/40 border-border/40";

  return (
    <div className="relative inline-flex items-center">
      <select
        value={currentValue}
        onChange={handleChange}
        disabled={saving}
        className={`appearance-none text-[11px] font-bold px-2 py-0.5 pr-5 rounded-full border cursor-pointer hover:opacity-80 transition-opacity bg-transparent ${colorClass} ${saving ? "opacity-50" : ""}`}
        style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")`, backgroundRepeat: "no-repeat", backgroundPosition: "right 4px center" }}
      >
        <option value="pago">Pago</option>
        <option value="liberado">Liberado</option>
        <option value="pendente_pagamento">Pendente</option>
      </select>
    </div>
  );
}

// Caixa suspensa do pacote comprado (super admin): Kit completo,
// só simulador etc. Ela altera na mão quando a pessoa faz um Pix
// separado; item adicionado dispara WhatsApp de parabéns no servidor.
const PACOTE_OPCOES = [
  { value: "kit", label: "🏆 Kit completo" },
  { value: "simulado", label: "Só Simulador" },
  { value: "simulado+material", label: "Simulador + Material" },
  { value: "simulado+grupo", label: "Simulador + Grupo" },
  { value: "simulado+material+grupo", label: "Simulador + Material + Grupo" },
];

function pacoteDosRecursos(recursos: string[] | undefined, isPaid: boolean): string {
  if (!recursos || recursos.length === 0) return isPaid ? "kit" : "";
  const tem = (r: string) => recursos.includes(r);
  const material = tem("material") || tem("feed") || tem("pre-teste");
  if (tem("simulado") && material && tem("grupo")) return "kit";
  if (tem("simulado") && material) return "simulado+material";
  if (tem("simulado") && tem("grupo")) return "simulado+grupo";
  if (tem("simulado")) return "simulado";
  return "";
}

function PacoteSelect({ user, recursos, isPaid, onRefresh }: {
  user: ProfileRow; recursos: string[] | undefined; isPaid: boolean; onRefresh: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [localValue, setLocalValue] = useState<string | null>(null);
  const currentValue = localValue ?? pacoteDosRecursos(recursos, isPaid);

  async function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const newValue = e.target.value;
    if (!newValue || newValue === currentValue) return;
    const label = PACOTE_OPCOES.find((o) => o.value === newValue)?.label ?? newValue;
    if (!window.confirm(
      `Alterar o pacote de "${user.display_name ?? user.email}" para "${label}"?\n\n` +
      `Use depois de conferir o Pix separado. Se entrar item novo, a pessoa recebe ` +
      `WhatsApp automático de parabéns e o acesso libera na hora.`,
    )) return;
    setSaving(true);
    try {
      const ops = await import("@/lib/admin-pacote.server");
      const res = await ops.alterarPacoteUsuario({ data: { userId: user.id, pacote: newValue } });
      setLocalValue(newValue);
      if (res.whatsapp === "enviado") {
        toast.success(`Pacote atualizado: ${res.label}. WhatsApp de parabéns enviado ✅`);
      } else if (res.whatsapp === "sem-telefone") {
        toast.warning(`Pacote atualizado: ${res.label}. Sem telefone cadastrado — WhatsApp de parabéns NÃO foi enviado.`);
      } else if (res.whatsapp === "falhou") {
        toast.warning(`Pacote atualizado: ${res.label}. WhatsApp de parabéns FALHOU: ${res.whatsappErro ?? "erro desconhecido"}`);
      } else {
        toast.success(`Pacote atualizado: ${res.label}.`);
      }
      if (res.grupo && !["added", "already", "invite_sent"].includes(res.grupo)) {
        toast.warning(`Grupo Mão na Roda: ${res.grupo} — confira a Fila WhatsApp.`);
      }
      onRefresh();
    } catch (err) {
      setLocalValue(null);
      toast.error(err instanceof Error ? err.message : "Erro ao alterar o pacote");
    } finally {
      setSaving(false);
    }
  }

  return (
    <select
      value={currentValue}
      onChange={handleChange}
      disabled={saving}
      title="Pacote comprado — altere na mão após conferir um Pix separado"
      className={`text-[11px] font-bold px-2 py-0.5 rounded-full border cursor-pointer bg-card text-foreground border-border/60 ${saving ? "opacity-50" : ""}`}
    >
      <option value="">— sem pacote —</option>
      {PACOTE_OPCOES.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

function BlockStatusSelect({ user, onRefresh }: { user: ProfileRow; onRefresh: () => void }) {
  const [saving, setSaving] = useState(false);

  const isBlocked = user.access_status === "blocked";
  const isExpired = user.expires_at ? new Date(user.expires_at).getTime() < Date.now() : false;
  const currentValue = isBlocked ? "blocked" : isExpired ? "expired" : "active";

  async function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const newValue = e.target.value;
    if (newValue === currentValue) return;
    setSaving(true);
    try {
      const ops = await import("@/lib/admin-operations.server");
      if (newValue === "active") {
        await ops.unblockUser({ data: { userId: user.id } });
      } else if (newValue === "blocked") {
        await ops.blockUser({ data: { userId: user.id } });
      }
      toast.success("Situação atualizada");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar");
    } finally {
      setSaving(false);
    }
  }

  const colorClass = currentValue === "active"
    ? "text-success bg-success/10 border-success/30"
    : currentValue === "expired"
      ? "text-warning bg-warning/10 border-warning/30"
      : "text-destructive bg-destructive/10 border-destructive/30";

  return (
    <div className="relative inline-flex items-center">
      <select
        value={currentValue}
        onChange={handleChange}
        disabled={saving}
        className={`appearance-none text-[11px] font-bold px-2 py-0.5 pr-5 rounded-full border cursor-pointer hover:opacity-80 transition-opacity bg-transparent ${colorClass} ${saving ? "opacity-50" : ""}`}
        style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")`, backgroundRepeat: "no-repeat", backgroundPosition: "right 4px center" }}
      >
        <option value="active">Ativo</option>
        <option value="expired">Trial expirado</option>
        <option value="blocked">Bloqueado</option>
      </select>
    </div>
  );
}

function EditUserModal({ user, onClose, onSaved }: { user: ProfileRow; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(user.display_name ?? "");
  const [email, setEmail] = useState(user.email ?? "");
  const [cpf, setCpf] = useState(user.cpf ?? "");
  const [phone, setPhone] = useState(user.phone ?? "");
  const [employment, setEmployment] = useState(user.employment_status ?? "");
  const [employmentOther, setEmploymentOther] = useState(user.employment_other ?? "");
  const [expires, setExpires] = useState(user.expires_at ? new Date(user.expires_at).toISOString().slice(0, 10) : "");
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (!name.trim()) return toast.error("Preencha o nome.");
    if (!email.trim()) return toast.error("Preencha o e-mail.");
    setSaving(true);
    try {
      const ops = await import("@/lib/admin-operations.server");
      await ops.updateUserProfile({
        data: {
          userId: user.id,
          display_name: name.trim(),
          email: email.trim(),
          cpf: cpf.trim() || null,
          phone: phone.trim() || null,
          employment_status: employment || null,
          employment_other: employmentOther.trim() || null,
          expires_at: expires ? `${expires}T23:59:59` : null,
        },
      });
      toast.success("Dados atualizados");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-card rounded-2xl p-6 max-w-md w-full shadow-xl border max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-display font-bold text-lg mb-4">Editar usuário</h3>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label className="text-xs">Nome</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome completo" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">E-mail (login)</Label>
            <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@exemplo.com" />
            <p className="text-[11px] text-muted-foreground">Trocar aqui atualiza também o login.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">CPF</Label>
              <Input value={cpf} onChange={(e) => setCpf(e.target.value)} placeholder="00000000000" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Telefone</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(00) 90000-0000" />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Ocupação</Label>
            <Select value={employment || "none"} onValueChange={(v) => setEmployment(v === "none" ? "" : v)}>
              <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Não informada</SelectItem>
                {Object.entries(EMPLOYMENT_LABELS).filter(([k]) => k !== "carteira_assinada").map(([k, v]) => (
                  <SelectItem key={k} value={k}>{v}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {employment === "outro" && (
            <div className="space-y-1">
              <Label className="text-xs">Qual ocupação?</Label>
              <Input value={employmentOther} onChange={(e) => setEmploymentOther(e.target.value)} placeholder="Descreva" />
            </div>
          )}
          <div className="space-y-1">
            <Label className="text-xs">Expiração do acesso</Label>
            <Input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
          </div>
        </div>
        <div className="flex gap-3 mt-5">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button className="flex-1" onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar"}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// QUESTÕES DO SIMULADO (super admin)
// Banco estático (QUESTIONS) + exceções da tabela `question_overrides`:
// editar estática = patch; apagar estática = disabled; nova = linha custom-*.
// ==========================================
type OverrideRow = { id: string; data: Record<string, unknown>; disabled: boolean };

const QCATS: Category[] = ["legislacao", "placas", "direcao-defensiva", "primeiros-socorros", "infracoes", "meio-ambiente", "mecanica", "prioridade", "cidadania"];
const QINC = ["altissima", "alta", "media", "baixa"] as const;
const LETTERS = ["A", "B", "C", "D"];

/**
 * Sorteia em qual posição entra cada fonte da questão:
 * 0 = resposta correta, 1/2/3 = distorções (falsas).
 * É isso que define a letra (A-D) que o aluno vê — e ela muda a cada questão.
 */
function sortearOrdem(): number[] {
  const ordem = [0, 1, 2, 3];
  for (let i = ordem.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
  }
  return ordem;
}

// Modelo oficial de importação (sem id: o sistema gera sozinho).
const IMPORT_TEMPLATE = [
  {
    category: "legislacao",
    assunto: "normas-circulacao-conduta",
    statement: "Enunciado objetivo da questão (100 a 200 caracteres).",
    options: ["Alternativa A plausível.", "Alternativa B plausível.", "Alternativa C correta.", "Alternativa D plausível."],
    correctIndex: 2,
    explanation: "Por que a correta é a certa (curta, com base no CTB).",
    detailedExplanation: "Explicação longa opcional.",
    legalBase: "Art. 29 do CTB",
    commonMistake: "Pegadinha comum (opcional).",
    tip: "Dica curta (opcional).",
    memoryHook: "Gancho de memória (opcional).",
    video_url: "https://youtu.be/... (opcional)",
    image_url: "https://... (opcional)",
    option_images: ["https://... (opcional, uma por alternativa — mesma ordem de options)"],
    incidence: "alta",
    difficulty: 2,
    trap: false,
  },
];

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function toTemplateShape(q: Question): Record<string, unknown> {
  const out: Record<string, unknown> = {
    category: q.category,
    assunto: materialDaQuestao(q),
    statement: q.statement,
    options: q.options,
    correctIndex: q.correctIndex,
    explanation: q.explanation,
  };
  if (q.detailedExplanation) out.detailedExplanation = q.detailedExplanation;
  if (q.legalBase) out.legalBase = q.legalBase;
  if (q.commonMistake) out.commonMistake = q.commonMistake;
  if (q.tip) out.tip = q.tip;
  if (q.memoryHook) out.memoryHook = q.memoryHook;
  if (q.video_url) out.video_url = q.video_url;
  if (q.image_url) out.image_url = q.image_url;
  if (q.option_images?.some(Boolean)) out.option_images = q.option_images;
  if (q.incidence) out.incidence = q.incidence;
  if (typeof q.difficulty === "number") out.difficulty = q.difficulty;
  if (q.trap) out.trap = true;
  return out;
}

function validateImportItem(it: any, idx: number): string | null {
  if (!it || typeof it !== "object") return `Item ${idx + 1}: objeto inválido.`;
  if (!QCATS.includes(it.category)) return `Item ${idx + 1}: categoria inválida (use: ${QCATS.join(", ")}).`;
  if (!isMaterialEstudoId(it.assunto)) return `Item ${idx + 1}: assunto obrigatório — escolha um dos 9 materiais (${MATERIAIS_ESTUDO.map((m) => m.id).join(", ")}).`;
  if (typeof it.statement !== "string" || !it.statement.trim()) return `Item ${idx + 1}: enunciado vazio.`;
  if (!Array.isArray(it.options) || it.options.length !== 4 || it.options.some((o: any) => typeof o !== "string" || !o.trim())) return `Item ${idx + 1}: precisa de 4 alternativas preenchidas.`;
  if (!Number.isInteger(it.correctIndex) || it.correctIndex < 0 || it.correctIndex > 3) return `Item ${idx + 1}: correctIndex deve ser 0, 1, 2 ou 3.`;
  if (typeof it.explanation !== "string" || !it.explanation.trim()) return `Item ${idx + 1}: explicação vazia.`;
  if (it.incidence !== undefined && !(QINC as readonly string[]).includes(it.incidence)) return `Item ${idx + 1}: incidence inválida (altissima/alta/media/baixa).`;
  if (it.difficulty !== undefined && ![1, 2, 3].includes(it.difficulty)) return `Item ${idx + 1}: difficulty inválida (1, 2 ou 3).`;
  if (it.option_images !== undefined) {
    if (!Array.isArray(it.option_images)) return `Item ${idx + 1}: option_images deve ser uma lista.`;
    if (it.option_images.length > 4) return `Item ${idx + 1}: option_images aceita até 4 itens.`;
  }
  return null;
}

function originOf(q: Question): "oficial" | "ia" | "custom" {
  if (q.id.startsWith("custom-")) return "custom";
  if (q.id.startsWith("detran_")) return "oficial";
  return "ia";
}

function originLabel(q: Question): string {
  if (q.origin === "real") return "Prova real";
  if (q.origin === "ia") return "Gerada por IA";
  if (q.origin === "souhabilitado") return "Sou Habilitado";
  if (q.origin === "saladetransito") return "Sala de Trânsito";
  if (q.origin === "detranmg") return "Detran MG";
  return originOf(q) === "oficial" ? "Prova real" : originOf(q) === "custom" ? "Personalizada" : "Gerada por IA";
}

function isOfficial(q: Question): boolean {
  return q.id.startsWith("detran_") || q.origin === "real";
}

export function QuestionsPanel() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [cat, setCat] = useState<Category | "all">("all");
  const [material, setMaterial] = useState<MaterialEstudoId | "all" | "sem">("all");
  const [orig, setOrig] = useState<"all" | "ia" | "oficial" | "custom" | "off">("all");
  const [idx, setIdx] = useState(0);
  const [editing, setEditing] = useState<Question | null>(null);
  const [creating, setCreating] = useState(false);
  const [preview, setPreview] = useState<Question | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [showModel, setShowModel] = useState(false);
  const [importText, setImportText] = useState("");
  const [importing, setImporting] = useState(false);
  const [qty, setQty] = useState<string>("");
  const [idList, setIdList] = useState<string>("");

  const { data: rows = [], refetch } = useQuery({
    queryKey: ["admin", "question-overrides"],
    queryFn: async (): Promise<OverrideRow[]> => {
      const { data, error } = await (supabase as any).from("question_overrides").select("id, data, disabled");
      if (error) throw error;
      setQuestionOverrides((data ?? []) as OverrideRow[]);
      return (data ?? []) as OverrideRow[];
    },
  });
  // Fonte única: estado do módulo (sincronizado pelo queryFn e pelo AppShell)
  // — assim `bank` e `disabledIds` nunca discordam.
  const disabledIds = getDisabledQuestionIds();
  // includeDisabled: o admin precisa ver as desabilitadas (listagem/badge).
  const bank = useQuestionBank(true);
  const contagemMateriais = contarMateriais(bank.filter((q) => !disabledIds.has(q.id)));

  const filtered = bank.filter((q) => {
    // Desabilitadas só aparecem no filtro "Desabilitadas"; nas demais
    // origens ficam de fora — é exatamente o que o aluno não vê.
    const off = disabledIds.has(q.id);
    if (orig === "off" ? !off : off) return false;
    if (cat !== "all" && q.category !== cat) return false;
    if (material === "sem" && materialDaQuestao(q)) return false;
    if (material !== "all" && material !== "sem" && materialDaQuestao(q) !== material) return false;
    const o = originOf(q);
    if (orig === "oficial" && !isOfficial(q)) return false;
    if (orig !== "all" && orig !== "off" && orig !== "oficial" && o !== orig) return false;
    const raw = search.trim().toLowerCase();
    // Aceita colar direto do simulado ("cód. qe16") removendo o prefixo
    const s = raw.replace(/^(c[oó]d\.?|código)\s+/, "");
    if (!s) return true;
    return (
      q.id.toLowerCase().includes(s) ||
      q.statement.toLowerCase().includes(s) ||
      q.options.some((op) => op.toLowerCase().includes(s))
    );
  });

  useEffect(() => { setIdx(0); }, [search, cat, material, orig]);
  const cur = filtered.length ? filtered[Math.min(idx, filtered.length - 1)] : null;
  const go = (d: number) => {
    if (!filtered.length) return;
    setIdx((i) => (i + d + filtered.length) % filtered.length);
  };

  async function reload() {
    await refetch();
    qc.invalidateQueries({ queryKey: ["admin", "question-overrides"] });
  }

  async function handleExport() {
    const wanted = idList.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
    let list: Question[];
    if (wanted.length) {
      const byId = new Map(bank.map((q) => [q.id, q]));
      const missing = wanted.filter((id) => !byId.has(id));
      if (missing.length) return toast.error(`IDs não encontrados: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? "..." : ""}`);
      list = wanted.map((id) => byId.get(id)!);
    } else {
      list = filtered;
    }
    const n = Math.max(0, parseInt(qty, 10) || list.length);
    list = list.slice(0, n);
    if (!list.length) return toast.error("Nada para exportar com esses filtros.");
    downloadJson(`questoes-${cat}-${list.length}.json`, list.map(toTemplateShape));
    toast.success(`${list.length} questões exportadas`);
  }

  async function handleCopyModel() {
    const txt = JSON.stringify(IMPORT_TEMPLATE, null, 2);
    try {
      await navigator.clipboard.writeText(txt);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    toast.success("Modelo copiado — cole na IA ou preencha e importe");
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setImportText(await f.text());
    e.target.value = "";
  }

  function nextCustomId(taken: Set<string>): string {
    let id = "";
    do {
      id = `custom-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
    } while (taken.has(id));
    taken.add(id);
    return id;
  }

  async function handleImport() {
    let parsed: any;
    try {
      parsed = JSON.parse(importText);
    } catch {
      return toast.error("JSON inválido. Confira o modelo.");
    }
    const items = Array.isArray(parsed) ? parsed : [parsed];
    if (!items.length) return toast.error("Nenhum item no JSON.");
    const problems: string[] = [];
    items.forEach((it, i) => {
      const err = validateImportItem(it, i);
      if (err) problems.push(err);
    });
    if (problems.length) return toast.error(problems.slice(0, 3).join(" | ") + (problems.length > 3 ? ` (+${problems.length - 3})` : ""));
    setImporting(true);
    try {
      const taken = new Set(bank.map((q) => q.id));
      const rows = items.map((it: any) => ({
        id: nextCustomId(taken),
        data: {
          category: it.category,
          assunto: it.assunto,
          statement: String(it.statement).trim(),
          options: it.options.map((o: any) => String(o).trim()),
          correctIndex: it.correctIndex,
          explanation: String(it.explanation).trim(),
          ...(it.detailedExplanation ? { detailedExplanation: String(it.detailedExplanation) } : {}),
          ...(it.legalBase ? { legalBase: String(it.legalBase) } : {}),
          ...(it.commonMistake ? { commonMistake: String(it.commonMistake) } : {}),
          ...(it.tip ? { tip: String(it.tip) } : {}),
          ...(it.memoryHook ? { memoryHook: String(it.memoryHook) } : {}),
          ...(it.video_url ? { video_url: String(it.video_url) } : {}),
          ...(it.image_url ? { image_url: String(it.image_url) } : {}),
          ...(Array.isArray(it.option_images) ? { option_images: it.option_images.map((u: any) => (u ? String(u) : null)) } : {}),
          incidence: it.incidence ?? "media",
          difficulty: it.difficulty ?? 2,
          ...(it.trap ? { trap: true } : {}),
        },
        disabled: false,
      }));
      const { error } = await (supabase as any).from("question_overrides").insert(rows);
      if (error) throw error;
      setImportText("");
      setShowImport(false);
      toast.success(`${rows.length} questões importadas com IDs automáticos`);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao importar");
    } finally {
      setImporting(false);
    }
  }

  // Desabilitar é "soft": a questão some dos sorteios dos alunos sem apagar
  // nada (estática OU custom) — o conteúdo salvo em `data` é preservado e
  // "Reativar" traz de volta. Serve para tirar do ar questão com erro sem
  // pressa de corrigir.
  async function handleDisable(q: Question) {
    if (!confirm(`Desabilitar "${q.id}"? Ela deixa de aparecer para os alunos e você pode reativar quando quiser.`)) return;
    // Lê a linha atual direto do banco antes de escrever: nunca sobrescreve
    // um patch/objeto custom salvo por outra sessão com `data: {}`.
    let data: Record<string, unknown> = {};
    try {
      const { data: current } = await (supabase as any)
        .from("question_overrides")
        .select("data")
        .eq("id", q.id)
        .maybeSingle();
      const cur = current?.data;
      if (cur && typeof cur === "object" && Object.keys(cur).length > 0) {
        data = cur;
      } else if (q.id.startsWith("custom-")) {
        data = { ...q }; // custom sem linha íntegra: guarda o objeto completo atual
      }
    } catch {
      // Sem linha prévia (questão estática nunca editada): `data: {}` mesmo.
    }
    const { error } = await (supabase as any).from("question_overrides").upsert({ id: q.id, data, disabled: true }, { onConflict: "id" });
    if (error) return toast.error(error.message);
    toast.success("Desabilitada — some dos sorteios dos alunos");
    setEditing(null);
    reload();
  }

  async function handleRestore(q: Question) {
    const { error } = await (supabase as any).from("question_overrides").update({ disabled: false }).eq("id", q.id);
    if (error) return toast.error(error.message);
    toast.success("Reativada");
    reload();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="font-display font-bold text-lg">
          {orig === "off"
            ? `Questões desabilitadas (${filtered.length})`
            : `Questões do simulado (${filtered.length}/${Math.max(0, bank.length - disabledIds.size)})`}
        </h2>
        <div className="flex gap-2 flex-wrap">
          <Button size="sm" variant="outline" onClick={() => { setShowImport(false); setShowModel((v) => !v); }}>Modelo</Button>
          <Button size="sm" variant="outline" onClick={handleExport}>Exportar</Button>
          <Button size="sm" variant="outline" onClick={() => { setShowModel(false); setShowImport((v) => !v); }}>Importar</Button>
          <Button size="sm" onClick={() => { setEditing(null); setCreating(true); }}>+ Nova questão</Button>
        </div>
      </div>

      {showModel && (
        <div className="glass rounded-2xl p-4 space-y-2">
          <p className="text-xs text-muted-foreground">Preencha manual ou peça para uma IA preencher neste padrão <strong>sem o campo id</strong> (o sistema gera sozinho). Depois importe por arquivo ou colando abaixo.</p>
          <pre className="text-[11px] bg-background/60 border border-border/40 rounded-xl p-3 overflow-x-auto max-h-64 overflow-y-auto">{JSON.stringify(IMPORT_TEMPLATE, null, 2)}</pre>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={handleCopyModel}>Copiar modelo</Button>
            <Button size="sm" variant="outline" onClick={() => downloadJson("modelo-questoes.json", IMPORT_TEMPLATE)}>Baixar modelo</Button>
          </div>
        </div>
      )}

      <div className="glass rounded-2xl p-4 space-y-2">
        <div className="grid sm:grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label className="text-xs">Quantidade p/ exportar (vazio = todas filtradas)</Label>
            <Input value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} placeholder={`Ex.: 20 (filtradas: ${filtered.length})`} inputMode="numeric" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">IDs específicos p/ exportar (um por linha ou separados por vírgula)</Label>
            <Input value={idList} onChange={(e) => setIdList(e.target.value)} placeholder="Ex.: qe60, qp01, detran_30q_004" />
          </div>
        </div>
      </div>

      {showImport && (
        <div className="glass rounded-2xl p-4 space-y-2">
          <p className="text-xs text-muted-foreground">Cole o JSON no padrão do modelo ou carregue um arquivo <strong>.json</strong>. Os IDs são gerados automaticamente (sem colisão).</p>
          <Textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={6} placeholder='[{"category": "legislacao", "assunto": "normas-circulacao-conduta", "statement": "...", "options": ["...", "...", "...", "..."], "correctIndex": 0, "explanation": "..."}]' className="font-mono text-xs" />
          <div className="flex gap-2 items-center">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-secondary/50 text-xs font-medium cursor-pointer hover:bg-accent/30 transition-colors">
              Escolher arquivo
              <input type="file" accept=".json,application/json" onChange={handleFile} className="hidden" />
            </label>
            <Button size="sm" onClick={handleImport} disabled={importing || !importText.trim()}>{importing ? "Importando..." : "Importar questões"}</Button>
          </div>
        </div>
      )}

      <div className="glass rounded-2xl p-4 space-y-3">
        <form className="relative flex gap-2" onSubmit={(e) => e.preventDefault()}>
          <div className="relative flex-1">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por ID, categoria, palavra da pergunta ou resposta..." className="pl-9" />
          </div>
          <Button type="submit" size="default">Buscar</Button>
        </form>
        <div className="flex gap-1.5 flex-wrap" aria-label="Contagem por material">
          {MATERIAIS_ESTUDO.map((m) => (
            <button key={m.id} type="button" onClick={() => setMaterial(material === m.id ? "all" : m.id)}
              className={cn("rounded-full border px-2.5 py-1 text-[11px] font-semibold",
                material === m.id ? "bg-primary text-primary-foreground border-primary" : "border-border bg-muted/30 text-muted-foreground")}>
              {m.label}: {contagemMateriais.porMaterial[m.id]}
            </button>
          ))}
          <button type="button" onClick={() => setMaterial(material === "sem" ? "all" : "sem")}
            className={cn("rounded-full border px-2.5 py-1 text-[11px] font-semibold",
              material === "sem" ? "bg-destructive text-white border-destructive" : "border-destructive/40 bg-destructive/10 text-destructive")}>
            Sem classificação: {contagemMateriais.semClassificacao.length}
          </button>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Select value={material} onValueChange={(v) => setMaterial(v as MaterialEstudoId | "all" | "sem")}>
            <SelectTrigger className="w-[240px]"><SelectValue placeholder="Material" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os materiais</SelectItem>
              {MATERIAIS_ESTUDO.map((m) => <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>)}
              <SelectItem value="sem">Sem classificação</SelectItem>
            </SelectContent>
          </Select>
          <Select value={cat} onValueChange={(v) => setCat(v as Category | "all")}>
            <SelectTrigger className="w-[200px]"><SelectValue placeholder="Categoria" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as categorias</SelectItem>
              {QCATS.map((c) => <SelectItem key={c} value={c}>{CATEGORY_LABELS[c]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={orig} onValueChange={(v) => setOrig(v as typeof orig)}>
            <SelectTrigger className="w-[200px]"><SelectValue placeholder="Origem" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as origens</SelectItem>
              <SelectItem value="ia">Geradas por IA</SelectItem>
              <SelectItem value="oficial">Prova real (detran_*)</SelectItem>
              <SelectItem value="custom">Personalizadas</SelectItem>
              <SelectItem value="off">Desabilitadas</SelectItem>
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant={orig === "off" ? "default" : "outline"}
            className={orig === "off" ? "" : "text-destructive border-destructive/40 hover:bg-destructive/10"}
            onClick={() => setOrig((v) => (v === "off" ? "all" : "off"))}
            title="Ver só as questões desabilitadas (elas não aparecem para os alunos)"
          >
            <Ban className="h-3.5 w-3.5 mr-1.5" /> Desabilitadas ({disabledIds.size})
          </Button>
        </div>
      </div>

      {preview && (
        <SimuladoPreviewModal q={preview} onClose={() => setPreview(null)} />
      )}

      {(editing || creating) && (
        <QuestionForm
          initial={editing}
          onCancel={() => { setEditing(null); setCreating(false); }}
          onSaved={() => { setEditing(null); setCreating(false); reload(); }}
        />
      )}

      {cur ? (
        <div className="glass rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Button size="sm" variant="outline" onClick={() => go(-1)}>‹ Anterior</Button>
            <p className="text-xs text-muted-foreground">{Math.min(idx, filtered.length - 1) + 1} / {filtered.length}</p>
            <Button size="sm" variant="outline" onClick={() => go(1)}>Próxima ›</Button>
          </div>
          <Button size="sm" variant="secondary" className="w-full" onClick={() => cur && setPreview(cur)}><Eye className="h-3.5 w-3.5 mr-1" /> Pré-visualizar no simulado</Button>
          <div className="rounded-xl border border-border/40 bg-background/40 p-4 space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant="secondary" className="text-xs font-mono">{cur.id}</Badge>
              <Badge variant="secondary" className="text-xs">{(() => { const m = materialDaQuestao(cur); return m ? MATERIAL_ESTUDO_LABELS[m] : "Sem classificação"; })()}</Badge>
              <Badge variant="outline" className="text-xs">{CATEGORY_LABELS[cur.category]}</Badge>
              <Badge variant="secondary" className="text-xs">{originLabel(cur)}</Badge>
              <Badge variant="secondary" className="text-xs">Nível {cur.difficulty} — {cur.difficulty === 1 ? "Fácil" : cur.difficulty === 2 ? "Média" : "Difícil"}</Badge>
              <Badge variant="secondary" className="text-xs">Incidência: {cur.incidence}</Badge>
              {cur.trap && <Badge className="text-xs bg-destructive/15 text-destructive border border-destructive/40">Pegadinha</Badge>}
              {disabledIds.has(cur.id) && <Badge className="text-xs bg-destructive/15 text-destructive border border-destructive/40">Desabilitada</Badge>}
              {cur.id.startsWith("detran_") && <Badge className="text-xs bg-warning/15 text-warning border border-warning/40">Oficial — edite com cautela</Badge>}
            </div>
            <p className="text-sm font-medium leading-relaxed">{cur.statement}</p>
            <div className="space-y-1.5">
              {cur.options.map((op, i) => (
                <p key={i} className={`text-xs rounded-lg px-3 py-2 border ${i === cur.correctIndex ? "border-success/50 bg-success/10 font-semibold" : "border-border/40 text-muted-foreground"}`}>
                  <span className="font-bold mr-1.5">{LETTERS[i]})</span>{op}
                </p>
              ))}
            </div>
            <p className="text-xs text-muted-foreground"><span className="font-semibold text-foreground">Explicação: </span>{cur.explanation}</p>
            <div className="flex gap-2 pt-1 flex-wrap">
              <Button size="sm" variant="outline" onClick={() => { setCreating(false); setEditing(cur); }}><Pencil className="h-3.5 w-3.5 mr-1" /> Editar</Button>
              {disabledIds.has(cur.id)
                ? <Button size="sm" variant="outline" onClick={() => handleRestore(cur)}><Ban className="h-3.5 w-3.5 mr-1" /> Reativar</Button>
                : <Button size="sm" variant="ghost" className="text-destructive" onClick={() => handleDisable(cur)}><Ban className="h-3.5 w-3.5 mr-1" /> Desabilitar</Button>}
            </div>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground text-center py-6">Nenhuma questão encontrada. Ajuste a busca ou os filtros.</p>
      )}
    </div>
  );
}

// Prévia idêntica ao simulado do aluno: sem a correta marcada; o admin
// clica numa opção, confere o acerto/erro e lê a explicação, como o usuário final.
function SimuladoPreviewModal({ q: original, onClose }: { q: Question; onClose: () => void }) {
  // Embaralha na hora de abrir — mesmas letras dinâmicas e mesmo gabarito do aluno
  const q = useMemo(() => shuffleOptions(original), [original]);
  const [selected, setSelected] = useState<number | null>(null);
  const incMeta = INCIDENCE_META[q.incidence];

  return (
    <div className="fixed inset-0 z-50 flex bg-background p-4 overflow-y-auto" onClick={onClose}>
      <div className="bg-card rounded-2xl md:rounded-3xl p-4 md:p-5 max-w-2xl w-full shadow-xl border max-h-fit md:max-h-[92vh] md:overflow-y-auto relative m-auto" onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} aria-label="Fechar" className="absolute top-3 right-3 inline-flex items-center justify-center h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors">
          <X className="h-4 w-4" />
        </button>
        <p className="text-[10px] uppercase tracking-widest text-primary-glow font-bold mb-2 text-center">Prévia no simulado — clique numa opção</p>
        <div className="flex flex-wrap gap-1.5 mb-2">
          <span className={`text-xs px-2.5 py-1 rounded-full border ${incMeta.className}`}>
            {incMeta.emoji} {incMeta.label}
          </span>
          <span className="text-xs px-2.5 py-1 rounded-full border border-border bg-secondary/50">
            {CATEGORY_LABELS[q.category]}
          </span>
          {q.trap && (
            <span className="text-xs px-2.5 py-1 rounded-full border border-destructive/30 bg-destructive/10 text-destructive flex items-center gap-1">
              <AlertTriangle className="h-3 w-3" /> Pegadinha clássica
            </span>
          )}
        </div>
        <h2 className="text-[15px] leading-snug md:text-xl font-medium md:leading-relaxed">
          {q.statement}
        </h2>
        {q.image_url ? (
          <div className="mt-2 flex justify-center">
            <img src={q.image_url} alt="imagem da questão" className="max-w-[140px] max-h-[140px] object-contain" />
          </div>
        ) : q.placa ? (
          <div className="mt-2 flex justify-center">
            <Placa id={q.placa} size={130} />
          </div>
        ) : null}
        <div className="mt-2 space-y-1.5">
          {q.options.map((opt, i) => {
            const isSel = selected === i;
            const isCorrect = i === q.correctIndex;
            const reveal = selected !== null;
            const state = !reveal ? "idle" : isCorrect ? "correct" : isSel ? "wrong" : "muted";
            return (
              <button
                key={i}
                onClick={() => setSelected(i)}
                disabled={selected !== null}
                className={`w-full text-left p-2 md:p-3 rounded-2xl border transition-all flex items-start gap-2.5 ${
                  state === "correct"
                    ? "border-success/50 bg-success/10"
                    : state === "wrong"
                      ? "border-destructive/50 bg-destructive/10"
                      : state === "muted"
                        ? "border-border bg-secondary/30"
                        : "border-border bg-secondary/50 hover:border-primary/40 hover:bg-secondary"
                } ${selected === null ? "cursor-pointer" : "cursor-default"}`}
              >
                <div className={`shrink-0 w-7 h-7 rounded-lg flex items-center justify-center font-semibold text-sm border ${
                  state === "correct"
                    ? "bg-success text-success-foreground border-success"
                    : state === "wrong"
                      ? "bg-destructive text-destructive-foreground border-destructive"
                      : "bg-background/40 border-border"
                }`}>
                  {state === "correct" ? <Check className="h-4 w-4" /> : state === "wrong" ? <X className="h-4 w-4" /> : LETTERS[i]}
                </div>
                <span className="text-[13px] md:text-base pt-0.5 flex items-center gap-2.5">
                  {q.option_images?.[i] && <OptionImage src={q.option_images[i]!} />}
                  {opt}
                </span>
              </button>
            );
          })}
        </div>
        {selected !== null && (
          <div className="mt-2 rounded-xl border border-border/60 bg-background/40 p-2.5 space-y-1.5">
            {selected === q.correctIndex ? (
              <p className="text-sm font-semibold text-success">Você acertou! 🎉</p>
            ) : (
              <p className="text-sm font-semibold text-destructive">Não foi dessa vez. A correta é a {LETTERS[q.correctIndex]}.</p>
            )}
            <p className="text-xs uppercase tracking-wide text-primary-glow font-semibold">Explicação</p>
            <p className="text-sm text-foreground/90 leading-relaxed">{q.detailedExplanation ?? q.explanation}</p>
            {q.legalBase && <p className="text-xs text-muted-foreground">Base: {q.legalBase}</p>}
          </div>
        )}
        <div className="flex gap-3 mt-3">
          <Button variant="outline" className="flex-1" onClick={() => setSelected(null)} disabled={selected === null}>Responder de novo</Button>
          <Button className="flex-1" onClick={onClose}>Fechar</Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Campo "Placa oficial" com filtro — TODAS as 146 placas do catálogo.
 * A pessoa digita o código ("A-10b") ou o nome ("entroncamento") e a lista
 * filtra na hora (sem acento/case-sensitivity). Salva só o código.
 */
function PlacaCombobox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [busca, setBusca] = useState("");
  const termo = normalizarBusca(busca);
  const opcoes = termo
    ? PLACAS_COM_CODIGO.filter(
        (p) => normalizarBusca(p.code || "").includes(termo) || normalizarBusca(p.name).includes(termo),
      )
    : PLACAS_COM_CODIGO;
  const atual = PLACAS_COM_CODIGO.find((p) => p.code === value);

  const fechar = () => {
    setOpen(false);
    setBusca("");
  };

  return (
    <Popover open={open} onOpenChange={(o) => (o ? setOpen(o) : fechar())}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Filtrar placa oficial"
          className="w-full justify-between font-normal"
        >
          <span className="truncate">
            {value ? (
              <>
                <span className="font-mono font-semibold">{value}</span>
                {atual ? <span className="text-muted-foreground"> — {atual.name}</span> : null}
              </>
            ) : (
              "Nenhuma"
            )}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Filtrar por código ou nome (ex.: A-10b, estreitamento)"
            value={busca}
            onValueChange={setBusca}
          />
          <CommandList>
            <CommandEmpty>Nenhuma placa encontrada.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="__nenhuma__" onSelect={() => { onChange(""); fechar(); }}>
                <Check className={cn("mr-2 h-4 w-4", value ? "opacity-0" : "opacity-100")} />
                Nenhuma
              </CommandItem>
              {opcoes.map((p) => (
                <CommandItem
                  key={p.code ?? p.name}
                  value={p.code ?? p.name}
                  onSelect={() => { onChange(p.code ?? ""); fechar(); }}
                >
                  <Check className={cn("mr-2 h-4 w-4", value === p.code ? "opacity-100" : "opacity-0")} />
                  <span className="mr-2 font-mono text-xs font-semibold">{p.code}</span>
                  <span className="truncate text-muted-foreground">{p.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function QuestionForm({ initial, onCancel, onSaved }: { initial: Question | null; onCancel: () => void; onSaved: () => void }) {
  const isNew = !initial;
  const [category, setCategory] = useState<Category>(initial?.category ?? "legislacao");
  // Material obrigatório: nova começa sem escolha; edição vem classificada
  // pela regra auditável e ela pode trocar — salvar já conta no material.
  const [assunto, setAssunto] = useState<MaterialEstudoId | "">(
    initial ? (materialDaQuestao(initial) ?? "") : "",
  );
  const [statement, setStatement] = useState(initial?.statement ?? "");
  // ---- Resposta correta + 3 distorções (o formulário NÃO tem letra fixa A/B/C/D) ----
  // Guardamos só o CONTEÚDO; a ordem (e a letra de cada alternativa) é decidida
  // por `ordem`, que é embaralhada — mesma lógica que o simulado usa na hora de exibir.
  const [correctAnswer, setCorrectAnswer] = useState(initial ? initial.options[initial.correctIndex] ?? "" : "");
  const [distractors, setDistractors] = useState<string[]>(() => {
    if (!initial) return ["", "", ""];
    const rest = initial.options.filter((_, i) => i !== initial.correctIndex);
    return [...rest, "", "", ""].slice(0, 3);
  });
  const [ordem, setOrdem] = useState<number[]>(() => {
    if (!initial) return sortearOrdem();
    // Editando: reconstrói a ORDEM original salva — explicações antigas citam
    // letras ("a C está correta") dessa ordem e precisam continuar válidas.
    const k = Math.min(Math.max(initial.correctIndex, 0), 3);
    return [0, 1, 2, 3].map((pos) => (pos === k ? 0 : pos < k ? pos + 1 : pos));
  });
  const [explanation, setExplanation] = useState(initial?.explanation ?? "");
  const [detailed, setDetailed] = useState(initial?.detailedExplanation ?? "");
  const [legalBase, setLegalBase] = useState(initial?.legalBase ?? "");
  const [commonMistake, setCommonMistake] = useState(initial?.commonMistake ?? "");
  const [tip, setTip] = useState(initial?.tip ?? "");
  const [memoryHook, setMemoryHook] = useState(initial?.memoryHook ?? "");
  const [videoUrl, setVideoUrl] = useState(initial?.video_url ?? "");
  const [imageUrl, setImageUrl] = useState(initial?.image_url ?? "");
  // Upload direto da imagem para o bucket (library/images) — sem depender de host externo
  const [imageFile, setImageFile] = useState<File | null>(null);
  // Nome que o arquivo terá no bucket. Padrão: slug do nome do arquivo enviado
  // (nome descritivo preservado). Editável — aceita também só o código da placa
  // (ex.: "A-6" -> placa-{nome-do-arquivo}-A-6).
  const [imageNome, setImageNome] = useState("");
  const [imageNomeUsado, setImageNomeUsado] = useState("");
  const [imgStatus, setImgStatus] = useState<{ kind: "idle" | "busy" | "ok" | "err"; msg: string }>(
    { kind: "idle", msg: "" }
  );
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  // Imagem por alternativa (opcional): permite a questão "qual destas placas...".
  // Guardada na ordem das FONTES (0 = correta, 1..3 = distorções) e reordenada
  // por `ordem` na hora de salvar, para casar posição a posição com `options`.
  const [optionImages, setOptionImages] = useState<(string | null)[]>(() => {
    const arr: (string | null)[] = [null, null, null, null];
    initial?.option_images?.forEach((url, pos) => {
      if (url) arr[ordem[pos] ?? pos] = url;
    });
    return arr;
  });
  const [optImgBusy, setOptImgBusy] = useState<number | null>(null);
  const [placa, setPlaca] = useState<string>(initial?.placa ?? "");
  const [incidence, setIncidence] = useState<string>(initial?.incidence ?? "media");
  const [difficulty, setDifficulty] = useState<number>(initial?.difficulty ?? 2);
  const [origin, setOrigin] = useState<"ia" | "real" | "souhabilitado" | "saladetransito" | "detranmg">(initial?.origin ?? (initial?.id.startsWith("detran_") ? "real" : "ia"));
  const [trap, setTrap] = useState<boolean>(!!initial?.trap);
  const [saving, setSaving] = useState(false);

  // Array temporário exibido na prova: junta resposta + 3 distorções na ordem sorteada.
  // `correctIndex` é o mapeamento do gabarito — é ele que a correção automática usa.
  const fontes = [correctAnswer, ...distractors];
  const options = ordem.map((s) => fontes[s] ?? "");
  const correctIndex = ordem.indexOf(0);

  /**
   * Selecionou uma imagem: envia para `library/images` na hora e grava a URL
   * pública em `imageUrl` — que é o que vai para o banco ao salvar a questão.
   */
  async function onImagePick(f: File | null) {
    if (!f) {
      setImageFile(null);
      setImgStatus({ kind: "idle", msg: "" });
      return;
    }
    if (f.type && !f.type.startsWith("image/")) {
      setImageFile(null);
      if (imageInputRef.current) imageInputRef.current.value = "";
      setImgStatus({ kind: "err", msg: `❌ "${f.name}" não é uma imagem. Escolha um arquivo .png, .jpg ou .webp.` });
      return;
    }
    if (f.size > 15 * 1024 * 1024) {
      setImageFile(null);
      if (imageInputRef.current) imageInputRef.current.value = "";
      setImgStatus({ kind: "err", msg: `❌ "${f.name}" tem ${(f.size / 1024 / 1024).toFixed(1)} MB. Imagem de questão deve ter no máximo 15 MB.` });
      return;
    }
    setImageFile(f);
    const nome = nomeBaseParaBucket(f, "");
    setImageNome(nome);
    setImageNomeUsado(nome);
    setImgStatus({ kind: "busy", msg: `Enviando ${f.name} (${(f.size / 1024 / 1024).toFixed(2)} MB) como ${nome}…` });
    try {
      const url = await uploadToBucket(f, "images", { fileName: nome });
      setImageUrl(url);
      setImgStatus({ kind: "ok", msg: `✅ Imagem enviada como "${nome}" — a URL vai salva junto com a questão.` });
    } catch (err) {
      setImageFile(null);
      setImageNome("");
      setImageNomeUsado("");
      if (imageInputRef.current) imageInputRef.current.value = "";
      setImgStatus({
        kind: "err",
        msg: `❌ Falha no upload: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  function limparImagem() {
    setImageUrl("");
    setImageFile(null);
    setImageNome("");
    setImageNomeUsado("");
    if (imageInputRef.current) imageInputRef.current.value = "";
    setImgStatus({ kind: "idle", msg: "" });
  }

  /**
   * O admin digitou um nome/código novo em `imageNome`: reenvia o MESMO arquivo
   * com o nome escolhido, remove o arquivo anterior (o que acabou de subir nesta
   * sessão) para não duplicar no bucket e troca a URL da questão.
   */
  async function reenviarImagemComNome() {
    if (!imageFile) return;
    const nome = nomeBaseParaBucket(imageFile, imageNome);
    if (nome === imageNomeUsado) return;
    setImgStatus({ kind: "busy", msg: `Reenviando a imagem como ${nome}…` });
    try {
      const url = await uploadToBucket(imageFile, "images", { fileName: nome });
      const caminhoNovo = caminhoDaUrlPublica(url);
      const caminhoAntigo = imageNomeUsado ? caminhoDaUrlPublica(imageUrl) : null;
      if (caminhoAntigo && caminhoNovo && caminhoAntigo !== caminhoNovo) {
        // só remove o arquivo enviado nesta sessão; falha de permissão não
        // pode quebrar o formulário (a URL nova já está valendo)
        try {
          const { error: rmError } = await supabase.storage.from("library").remove([caminhoAntigo]);
          if (!rmError && caminhoAntigo.startsWith("images/")) {
            // arquivo apagado: tira também do catálogo src/data/placas-catalog-named.json
            try {
              const { removerImagemDoCatalogo } = await import("@/lib/placas-catalog.server");
              await removerImagemDoCatalogo({ data: { file: caminhoAntigo.replace(/^images\//, "") } });
            } catch {
              /* sem repositório local (produção): nada a sincronizar */
            }
          }
        } catch {
          /* segue o baile */
        }
      }
      setImageUrl(url);
      setImageNome(nome);
      setImageNomeUsado(nome);
      setImgStatus({ kind: "ok", msg: `✅ Imagem salva como "${nome}" no bucket.` });
    } catch (err) {
      setImgStatus({
        kind: "err",
        msg: `❌ Falha ao reenviar: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  /**
   * Envia a imagem de UMA alternativa para `library/images` e guarda a URL
   * pública na posição correspondente. É o que permite a questão do tipo
   * "qual destas placas proíbe a entrada..." com 4 imagens diferentes.
   */
  async function onOptionImagePick(pos: number, f: File | null) {
    const rotulo = pos === 0 ? "correta" : `distorção ${pos}`;
    if (!f) {
      setOptionImages((arr) => arr.map((v, i) => (i === pos ? null : v)));
      return;
    }
    if (f.type && !f.type.startsWith("image/")) {
      return toast.error(`"${f.name}" não é uma imagem. Use .png, .jpg ou .webp.`);
    }
    if (f.size > 15 * 1024 * 1024) {
      return toast.error(`"${f.name}" tem ${(f.size / 1024 / 1024).toFixed(1)} MB (máximo 15 MB).`);
    }
    setOptImgBusy(pos);
    try {
      const url = await uploadToBucket(f, "images");
      setOptionImages((arr) => arr.map((v, i) => (i === pos ? url : v)));
      const nomeSalvo = decodeURIComponent(url.split("/").pop() ?? "");
      toast.success(`Imagem da alternativa (${rotulo}) enviada como "${nomeSalvo}".`);
    } catch (err) {
      toast.error(`Falha no upload: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setOptImgBusy(null);
    }
  }

  async function handleSave() {
    if (!assunto) return toast.error("Escolha o material desta questão (um dos 9).");
    if (!statement.trim()) return toast.error("Preencha o enunciado.");
    if (!correctAnswer.trim()) return toast.error("Preencha a Resposta Correta.");
    const distVazia = distractors.findIndex((d) => !d.trim());
    if (distVazia >= 0) return toast.error(`Preencha a Distorção ${distVazia + 1} (alternativa falsa).`);
    if (!explanation.trim()) return toast.error("Preencha a explicação.");
    if (!isNew && initial.id.startsWith("detran_")) {
      if (!confirm(`"${initial.id}" é questão OFICIAL de prova real. Salvar cria uma exceção local só neste app. Continuar?`)) return;
    }
    setSaving(true);
    try {
      // `optionImages` está na ordem das FONTES; a questão salva usa a ordem
      // exibida (`options`), então a imagem é buscada pela mesma permutação.
      const imagensOrdenadas = ordem.map((s) => optionImages[s] ?? null);
      const temImagemOpcao = imagensOrdenadas.some(Boolean);
      const patch: Record<string, unknown> = {
        category, assunto, statement: statement.trim(), options: options.map((o) => o.trim()), correctIndex,
        explanation: explanation.trim(), detailedExplanation: detailed.trim() || undefined,
        legalBase: legalBase.trim() || undefined, commonMistake: commonMistake.trim() || undefined,
        tip: tip.trim() || undefined, memoryHook: memoryHook.trim() || undefined,
        video_url: videoUrl.trim() || undefined,
        image_url: imageUrl.trim() || undefined, placa: (placa as PlacaId) || undefined,
        option_images: temImagemOpcao ? imagensOrdenadas : null,
        incidence, difficulty, trap: trap || undefined, origin,
      };
      if (isNew) {
        const id = `custom-${Date.now().toString(36)}`;
        const { error } = await (supabase as any).from("question_overrides").insert({ id, data: patch, disabled: false });
        if (error) throw error;
      } else {
        // Preserve o estado de desabilitada: salvar uma edição não pode
        // reativar a questão silenciosamente.
        const stillDisabled = getDisabledQuestionIds().has(initial.id);
        const { error } = await (supabase as any).from("question_overrides").upsert({ id: initial.id, data: patch, disabled: stillDisabled }, { onConflict: "id" });
        if (error) throw error;
      }
      toast.success(isNew ? "Questão criada" : "Questão atualizada");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao salvar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="glass rounded-2xl p-4 space-y-3">
      <h3 className="font-display font-bold">{isNew ? "Nova questão" : `Editar ${initial.id}`}</h3>
      <div className="grid sm:grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label className="text-xs">Material *</Label>
          <Select value={assunto} onValueChange={(v) => setAssunto(v as MaterialEstudoId)}>
            <SelectTrigger><SelectValue placeholder="Escolha o material" /></SelectTrigger>
            <SelectContent>
              {MATERIAIS_ESTUDO.map((m) => <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-[11px] text-muted-foreground">Ao salvar, a questão já conta neste material.</p>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Categoria do sorteio</Label>
          <Select value={category} onValueChange={(v) => setCategory(v as Category)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {QCATS.map((c) => <SelectItem key={c} value={c}>{CATEGORY_LABELS[c]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Incidência</Label>
          <Select value={incidence} onValueChange={setIncidence}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="altissima">Altíssima</SelectItem>
              <SelectItem value="alta">Alta</SelectItem>
              <SelectItem value="media">Média</SelectItem>
              <SelectItem value="baixa">Baixa</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Dificuldade</Label>
          <Select value={String(difficulty)} onValueChange={(v) => setDifficulty(Number(v))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="1">1 — Fácil</SelectItem>
              <SelectItem value="2">2 — Média</SelectItem>
              <SelectItem value="3">3 — Difícil</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Enunciado</Label>
        <Textarea value={statement} onChange={(e) => setStatement(e.target.value)} rows={3} />
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-xs">Resposta correta e distorções</Label>
          <Button type="button" size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => setOrdem(sortearOrdem())}>
            🎲 Sortear letras (A–D)
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground leading-relaxed">
          Aqui você digita só o <strong>conteúdo</strong>: a alternativa verdadeira e as 3 falsas. As letras A–C/D são
          sorteadas na prova e mudam a cada tentativa — o que é salvo é o gabarito, não a posição. Se citar uma letra na
          explicação, use a ordem que aparece na <strong>Prévia no simulado</strong> lá embaixo.
        </p>

        <div className="rounded-xl border border-success/40 bg-success/10 p-2.5 space-y-1">
          <Label className="text-xs text-success font-semibold">✅ Resposta correta</Label>
          <Textarea
            value={correctAnswer}
            onChange={(e) => setCorrectAnswer(e.target.value)}
            rows={2}
            placeholder="Digite a alternativa verdadeira"
          />
          <OptionImageField
            pos={0}
            url={optionImages[0]}
            busy={optImgBusy === 0}
            onPick={onOptionImagePick}
          />
        </div>

        {distractors.map((d, i) => (
          <div key={i} className="rounded-xl border border-border/40 bg-background/30 p-2.5 space-y-1">
            <Label className="text-xs text-muted-foreground">❌ Distorção {i + 1} (alternativa falsa)</Label>
            <Textarea
              value={d}
              onChange={(e) => setDistractors((arr) => arr.map((v, j) => (j === i ? e.target.value : v)))}
              rows={2}
              placeholder={`Alternativa falsa plausível ${i + 1}`}
            />
            <OptionImageField
              pos={i + 1}
              url={optionImages[i + 1]}
              busy={optImgBusy === i + 1}
              onPick={onOptionImagePick}
            />
          </div>
        ))}
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Explicação (curta)</Label>
        <Textarea value={explanation} onChange={(e) => setExplanation(e.target.value)} rows={2} />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Explicação detalhada (opcional)</Label>
        <Textarea value={detailed} onChange={(e) => setDetailed(e.target.value)} rows={3} />
      </div>
      <div className="grid sm:grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label className="text-xs">Base legal (opcional)</Label>
          <Input value={legalBase} onChange={(e) => setLegalBase(e.target.value)} placeholder="Art. 29 do CTB" />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label className="text-xs">Link do Vídeo (YouTube, TikTok ou Instagram)</Label>
          <Input
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
            placeholder="Ex: https://www.tiktok.com/@... ou https://youtu.be/... ou https://www.instagram.com/reel/..."
          />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label className="text-xs">Imagem da questão (opcional)</Label>
          <FileDrop
            label="Enviar imagem do computador"
            hint="O arquivo sobe sozinho para o bucket library/images com um nome descritivo (slug do nome do arquivo) e a URL pública é preenchida aqui — não precisa hospedar em lugar nenhum."
            accept="image/*"
            file={imageFile}
            inputRef={imageInputRef}
            onPick={onImagePick}
          />

          {/* Nome do arquivo no bucket: preserva o nome descritivo por padrão e
              permite definir o nome/código da placa na hora do upload. */}
          {imageFile && (
            <div className="flex items-end gap-2">
              <div className="flex-1 space-y-1 min-w-0">
                <Label className="text-xs">Nome do arquivo no bucket</Label>
                <Input
                  value={imageNome}
                  onChange={(e) => setImageNome(e.target.value)}
                  placeholder="placa-cruzamento-de-vias-A-6"
                />
                <p className="text-[11px] text-muted-foreground">
                  Padrão: nome do arquivo enviado (sem acento/caixa). Também aceita só o
                  código da placa (ex.: A-6), que vira {"placa-{nome}-A-6"}. Toda imagem
                  entra no catálogo <code>src/data/placas-catalog-named.json</code>.
                </p>
              </div>
              {imageNome.trim() !== imageNomeUsado && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  disabled={imgStatus.kind === "busy"}
                  onClick={reenviarImagemComNome}
                >
                  Aplicar e reenviar
                </Button>
              )}
            </div>
          )}

          {imgStatus.msg && (
            <p
              role={imgStatus.kind === "err" ? "alert" : "status"}
              className={`text-xs rounded-lg px-2.5 py-1.5 border ${
                imgStatus.kind === "err"
                  ? "border-destructive/40 bg-destructive/10 text-destructive"
                  : imgStatus.kind === "ok"
                    ? "border-success/40 bg-success/10 text-success"
                    : "border-warning/40 bg-warning/10 text-warning"
              }`}
            >
              {imgStatus.kind === "busy" && <Loader2 className="inline h-3 w-3 animate-spin mr-1.5" />}
              {imgStatus.msg}
            </p>
          )}

          {/* Pré-visualização: confira se a foto/placa certa antes de salvar */}
          {imageUrl && (
            <div className="flex items-center gap-3 rounded-xl border border-border/40 bg-background/40 p-2">
              <img
                src={imageUrl}
                alt="Pré-visualização da imagem da questão"
                className="h-16 w-16 shrink-0 rounded-lg object-contain bg-background"
                onError={(e) => {
                  const el = e.currentTarget;
                  el.style.display = "none";
                  const fb = el.parentElement?.querySelector("[data-img-fb]") as HTMLElement | null;
                  if (fb) fb.style.display = "flex";
                }}
              />
              <span
                data-img-fb
                style={{ display: "none" }}
                className="h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-destructive/40 bg-destructive/10 text-[10px] text-center text-destructive px-1"
              >
                link não carregou
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium">Pré-visualização — confira antes de salvar</p>
                <p className="text-[11px] text-muted-foreground truncate">{imageUrl}</p>
              </div>
              <Button size="sm" variant="ghost" onClick={limparImagem} type="button">Remover</Button>
            </div>
          )}

          <details className="mt-1">
            <summary className="text-[11px] text-muted-foreground cursor-pointer hover:text-foreground">
              Ou use um link de imagem já hospedada
            </summary>
            <Input
              className="mt-2"
              value={imageUrl}
              onChange={(e) => {
                setImageUrl(e.target.value);
                setImageFile(null);
                if (imageInputRef.current) imageInputRef.current.value = "";
              }}
              placeholder="https://.../imagem.png"
            />
          </details>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Placa oficial (opcional) — digite para filtrar (146 placas)</Label>
          <PlacaCombobox value={placa} onChange={setPlaca} />
        </div>
      </div>
      <div className="grid sm:grid-cols-3 gap-2">
        <div className="space-y-1">
          <Label className="text-xs">Pegadinha comum (opcional)</Label>
          <Input value={commonMistake} onChange={(e) => setCommonMistake(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Dica (opcional)</Label>
          <Input value={tip} onChange={(e) => setTip(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Gancho de memória (opcional)</Label>
          <Input value={memoryHook} onChange={(e) => setMemoryHook(e.target.value)} />
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label className="text-xs">Origem do conteúdo</Label>
          <Select value={origin} onValueChange={(v) => setOrigin(v as "ia" | "real" | "souhabilitado" | "saladetransito" | "detranmg")}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ia">Gerada por IA</SelectItem>
              <SelectItem value="real">Prova real (DETRAN)</SelectItem>
              <SelectItem value="souhabilitado">Sou Habilitado</SelectItem>
              <SelectItem value="saladetransito">Sala de Trânsito</SelectItem>
              <SelectItem value="detranmg">Detran MG</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-end gap-2 pb-1">
          <Switch checked={trap} onCheckedChange={setTrap} id="q-trap" />
          <Label htmlFor="q-trap" className="text-xs">Pegadinha clássica</Label>
        </div>
      </div>
      <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 space-y-3">
        <p className="text-[10px] uppercase tracking-widest text-primary-glow font-bold">Prévia no simulado</p>
        <div className="flex flex-wrap gap-2">
          <span className="text-xs px-2.5 py-1 rounded-full border border-border bg-secondary/50">{CATEGORY_LABELS[category]}</span>
          <span className="text-xs px-2.5 py-1 rounded-full border border-success/30 bg-success/10 text-success font-semibold">Correta aqui: {LETTERS[correctIndex]} (letra sorteada)</span>
        </div>
        <p className="text-sm font-medium leading-relaxed">{statement.trim() || "Enunciado da questão..."}</p>
        {videoUrl.trim() ? (
          <div>
            <VideoExplainerButton url={videoUrl} />
          </div>
        ) : null}
        {imageUrl.trim() ? (
          <div className="flex justify-center">
            <img src={imageUrl.trim()} alt="imagem da questão" className="max-w-[170px]" />
          </div>
        ) : placa ? (
          <div className="flex justify-center">
            {PLACA_SVG_IDS.includes(placa as PlacaId) ? (
              <Placa id={placa as PlacaId} size={120} />
            ) : PLACAS_CATALOGO.find((p) => p.code === placa) ? (
              <img
                src={PLACAS_CATALOGO.find((p) => p.code === placa)!.public_url}
                alt={`Placa ${placa}`}
                className="max-w-[170px]"
              />
            ) : (
              <span className="text-xs text-muted-foreground">Sem imagem de “{placa}” no catálogo oficial.</span>
            )}
          </div>
        ) : null}
        <div className="space-y-2">
          {options.map((op, i) => (
            <div key={i} className={`w-full text-left p-3 rounded-2xl border flex items-start gap-2.5 ${i === correctIndex ? "border-success/50 bg-success/10" : "border-border bg-secondary/50"}`}>
              <div className={`shrink-0 w-7 h-7 rounded-lg flex items-center justify-center font-semibold text-xs border ${i === correctIndex ? "bg-success text-success-foreground border-success" : "bg-background/40 border-border"}`}>
                {LETTERS[i]}
              </div>
              <span className="text-[13px] pt-0.5">{op.trim() || `Alternativa ${LETTERS[i]}...`}</span>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground leading-relaxed">
          Esta é a ordem que será salva. Na prova, as alternativas são embaralhadas de novo e as letras (A, B, C, D)
          seguem a posição — a correção automática compara pela <strong>alternativa certa</strong>, nunca pela letra.
        </p>
      </div>
      <div className="flex gap-2 justify-end">
        <Button variant="outline" onClick={onCancel}>Cancelar</Button>
        <Button onClick={handleSave} disabled={saving}>{saving ? "Salvando..." : isNew ? "Criar questão" : "Salvar alterações"}</Button>
      </div>
    </div>
  );
}

export function UsersPanel() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [passwordFilter, setPasswordFilter] = useState<string>("all");
  const [blockFilter, setBlockFilter] = useState<string>("all");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [expiresFrom, setExpiresFrom] = useState("");
  const [expiresTo, setExpiresTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [sortField, setSortField] = useState<"name" | "email" | "plan" | "status" | "password" | "block" | "created" | "expires">("created");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [resetUser, setResetUser] = useState<ProfileRow | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetLoading, setResetLoading] = useState(false);
  const [waResetLoading, setWaResetLoading] = useState(false);
  const [releaseTarget, setReleaseTarget] = useState<ProfileRow | null>(null);
  const [releaseReason, setReleaseReason] = useState<string>("pago");
  const [releaseDate, setReleaseDate] = useState<string>("");
  const [releaseLoading, setReleaseLoading] = useState(false);
  const [pixTarget, setPixTarget] = useState<ProfileRow | null>(null);
  const [pixAmount, setPixAmount] = useState<string>("29.90");
  const [pixPlan, setPixPlan] = useState<string>("6_months");
  const [pixDate, setPixDate] = useState<string>("");
  const [pixLoading, setPixLoading] = useState(false);
  const resetPasswordFn = useServerFn(adminResetUserPassword);

  // Admin: gera temporária, salva no banco e envia no WhatsApp do cadastro
  // (troca obrigatória no 1º acesso). Fallback: e-mail.
  async function handleWaReset() {
    if (!resetUser) return;
    setWaResetLoading(true);
    try {
      const ops = await import("@/lib/admin-operations.server");
      const res = await ops.adminSendPasswordReset({ data: { userId: resetUser.id } });
      toast.success(
        res.channel === "whatsapp"
          ? `Temporária enviada no WhatsApp de ${resetUser.display_name ?? resetUser.email}.`
          : `WhatsApp indisponível — temporária enviada no e-mail de ${resetUser.display_name ?? resetUser.email}.`
      );
      setResetUser(null);
      setNewPassword("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar reset.");
    } finally {
      setWaResetLoading(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    if (!resetUser) return;
    setResetLoading(true);
    try {
      await resetPasswordFn({ data: { userId: resetUser.id, newPassword } });
      toast.success(`Senha de ${resetUser.display_name ?? resetUser.email} redefinida.`);
      setResetUser(null);
      setNewPassword("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao redefinir senha.");
    } finally {
      setResetLoading(false);
    }
  }

  const [deleteTarget, setDeleteTarget] = useState<ProfileRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editTarget, setEditTarget] = useState<ProfileRow | null>(null);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkModal, setBulkModal] = useState<null | "release" | "expiry" | "expire" | "block" | "unblock" | "delete">(null);
  const [bulkReason, setBulkReason] = useState<string>("pago");
  const [bulkReleaseDate, setBulkReleaseDate] = useState<string>("");
  const [bulkExpiryDate, setBulkExpiryDate] = useState<string>("");
  const [bulkLoading, setBulkLoading] = useState(false);

  const { data: users = [], isLoading } = useQuery({
    queryKey: ["admin", "profiles"],
    queryFn: async () => {
      const allProfiles: ProfileRow[] = [];
      let from = 0;
      const batchSize = 1000;
      let hasMore = true;

      while (hasMore) {
        const cols = "id, display_name, email, cpf, phone, employment_status, employment_other, status, expires_at, created_at, needs_new_password, access_status, access_reason, free_trial_enabled";
        let { data, error } = await supabase.from("profiles")
          .select(`${cols}, como_conheceu`)
          .order("created_at", { ascending: false })
          .range(from, from + batchSize - 1);
        if (error && /como_conheceu|column/i.test(error.message)) {
          ({ data, error } = await supabase.from("profiles").select(cols)
            .order("created_at", { ascending: false })
            .range(from, from + batchSize - 1));
        }
        if (error) throw error;
        if (data && data.length > 0) {
          allProfiles.push(...(data as ProfileRow[]));
          from += batchSize;
          hasMore = data.length === batchSize;
        } else {
          hasMore = false;
        }
      }
      return allProfiles;
    },
  });

  const { data: paidTx = [] } = useQuery({
    queryKey: ["admin", "paidTx"],
    queryFn: async () => {
      const allTx: { user_id: string; plan_type: string | null }[] = [];
      let from = 0;
      const batchSize = 1000;
      let hasMore = true;

      while (hasMore) {
        const { data, error } = await supabase
          .from("pix_transactions")
          .select("user_id, plan_type")
          .eq("status", "CONCLUIDA")
          .range(from, from + batchSize - 1);
        if (error) throw error;
        if (data && data.length > 0) {
          allTx.push(...(data as { user_id: string; plan_type: string | null }[]));
          from += batchSize;
          hasMore = data.length === batchSize;
        } else {
          hasMore = false;
        }
      }
      return allTx;
    },
  });

  const { data: pacotesUsuarios = {} } = useQuery({
    queryKey: ["admin", "pacotes"],
    queryFn: async () => {
      const ops = await import("@/lib/admin-pacote.server");
      const res = await ops.listarPacotesUsuarios();
      return res.pacotes as Record<string, string[]>;
    },
  });

  const paidUserIds = new Set(paidTx.map((t) => t.user_id));
  const isPaid = (u: ProfileRow) => u.access_reason === "pago" || paidUserIds.has(u.id);
  const userPlanMap = new Map(paidTx.map((t) => [t.user_id, t.plan_type]));

  const filtered = users.filter((u) => {
    if (filter !== "all" && u.employment_status !== filter) return false;
    if (statusFilter === "pago_real" && !(u.status === "ativo" && isPaid(u))) return false;
    if (statusFilter === "liberado" && !(u.status === "ativo" && !isPaid(u))) return false;
    if (statusFilter !== "all" && statusFilter !== "pago_real" && statusFilter !== "liberado" && u.status !== statusFilter) return false;
    if (passwordFilter === "sem_senha" && (u.needs_new_password !== true)) return false;
    if (passwordFilter === "com_senha" && u.needs_new_password === true) return false;
    if (blockFilter === "bloqueados" && u.access_status !== "blocked") return false;
    if (blockFilter === "ativos" && u.access_status === "blocked") return false;
    if (createdFrom || createdTo) {
      const t = new Date(u.created_at).getTime();
      if (createdFrom && t < new Date(createdFrom + "T00:00:00").getTime()) return false;
      if (createdTo && t > new Date(createdTo + "T23:59:59").getTime()) return false;
    }
    if (expiresFrom || expiresTo) {
      if (!u.expires_at) return false;
      const t = new Date(u.expires_at).getTime();
      if (expiresFrom && t < new Date(expiresFrom + "T00:00:00").getTime()) return false;
      if (expiresTo && t > new Date(expiresTo + "T23:59:59").getTime()) return false;
    }
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (u.display_name ?? "").toLowerCase().includes(q) ||
      (u.email ?? "").toLowerCase().includes(q) ||
      (u.cpf ?? "").toLowerCase().includes(q) ||
      (u.phone ?? "").toLowerCase().includes(q)
    );
  }).sort((a, b) => {
    function valueOf(u: typeof a): string {
      switch (sortField) {
        case "email": return u.email ?? "";
        case "plan": return salesPlanLabel(userPlanMap.get(u.id) ?? null);
        case "status":
          return u.status === "ativo" && isPaid(u)
            ? "pago"
            : u.status === "ativo"
              ? "liberado gratis"
              : u.status === "pendente_pagamento" ? "pendente" : (u.status ?? "");
        case "password": return u.needs_new_password === true ? "sem senha" : "ok";
        case "block": return u.access_status === "blocked" ? "bloqueado" : "ativo";
        case "created": return u.created_at ?? "";
        case "expires": return u.expires_at ?? "";
        default: return u.display_name ?? "";
      }
    }
    const cmp = valueOf(a).localeCompare(valueOf(b));
    return sortDir === "asc" ? cmp : -cmp;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedUsers = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const allOnPageSelected = paginatedUsers.length > 0 && paginatedUsers.every((u) => selected.has(u.id));
  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleSelectAllPage = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        paginatedUsers.forEach((u) => next.delete(u.id));
      } else {
        paginatedUsers.forEach((u) => next.add(u.id));
      }
      return next;
    });
  };
  const selectedUsers = filtered.filter((u) => selected.has(u.id));
  const bulkSelectedIds = () => Array.from(selected);

  async function runBulk(action: "release" | "expiry" | "expire" | "block" | "unblock" | "delete") {
    if (selected.size === 0) return;
    setBulkLoading(true);
    try {
      const ops = await import("@/lib/admin-operations.server");
      if (action === "release") {
        await ops.bulkReleaseUserAccess({
          data: {
            userIds: bulkSelectedIds(),
            reason: bulkReason,
            expiresAt: bulkReleaseDate ? `${bulkReleaseDate}T23:59:59` : null,
          },
        });
      }
      if (action === "expiry") {
        await ops.bulkSetExpiry({
          data: { userIds: bulkSelectedIds(), expiresAt: bulkExpiryDate ? `${bulkExpiryDate}T23:59:59` : null },
        });
      }
      if (action === "expire") await ops.bulkExpireUsers({ data: { userIds: bulkSelectedIds() } });
      if (action === "block") await ops.bulkBlockUsers({ data: { userIds: bulkSelectedIds() } });
      if (action === "unblock") await ops.bulkUnblockUsers({ data: { userIds: bulkSelectedIds() } });
      if (action === "delete") await ops.bulkDeleteUsers({ data: { userIds: bulkSelectedIds() } });

      toast.success(`Ação aplicada a ${selected.size} usuário(s).`);
      setSelected(new Set());
      setBulkModal(null);
      qc.invalidateQueries({ queryKey: ["admin", "profiles"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao executar ação em massa.");
    } finally {
      setBulkLoading(false);
    }
  }

  function buildRows() {
    return filtered.map((u) => ({
      Nome: u.display_name ?? "",
      "E-mail": u.email ?? "",
      CPF: u.cpf ?? "",
      Telefone: u.phone ?? "",
      Motivo: u.status === "ativo" && isPaid(u)
        ? "Pago"
        : u.status === "ativo"
          ? "Liberado grátis/campanha"
          : u.status === "pendente_pagamento" ? "Pendente de pagamento" : (u.status ?? ""),
      "Situação profissional":
        u.employment_status === "outro"
          ? `Outros: ${u.employment_other ?? ""}`
          : EMPLOYMENT_LABELS[u.employment_status ?? ""] ?? (u.employment_status ?? ""),
      "Como conheceu": comoConheceuLabel(u.como_conheceu),
      "Data de cadastro": new Date(u.created_at).toLocaleString("pt-BR"),
      "Data de expiração": u.expires_at ? new Date(u.expires_at).toLocaleString("pt-BR") : "",
    }));
  }

  function exportXlsx() {
    const ws = XLSX.utils.json_to_sheet(buildRows());
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Usuários");
    XLSX.writeFile(wb, `usuarios-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  function exportCsv() {
    const rows = buildRows();
    if (!rows.length) return;
    const headers = Object.keys(rows[0]);
    const escape = (v: unknown) => {
      const s = String(v ?? "");
      return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv =
      headers.join(",") + "\n" +
      rows.map((r) => headers.map((h) => escape((r as Record<string, unknown>)[h])).join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `usuarios-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function SortableTh({ field, label, className }: {
    field: "name" | "email" | "plan" | "status" | "password" | "block" | "created" | "expires";
    label: string;
    className?: string;
  }) {
    return (
      <th className={`px-3 py-2 ${className ?? "text-left"}`}>
        <button
          onClick={() => {
            if (sortField === field) setSortDir((d) => d === "asc" ? "desc" : "asc");
            else { setSortField(field); setSortDir("asc"); }
          }}
          className={`inline-flex items-center gap-1 hover:text-foreground transition-colors ${className === "text-right" ? "flex-row-reverse" : ""}`}
        >
          {label}
          {sortField === field ? (
            sortDir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
          ) : <ArrowUpDown className="h-3 w-3 opacity-40" />}
        </button>
      </th>
    );
  }

  return (
    <div className="glass rounded-2xl p-4 space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[200px]">
          <Label htmlFor="search" className="text-xs">Pesquisar</Label>
          <div className="relative">
            <Search className="h-4 w-4 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input id="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Nome, e-mail, CPF ou telefone" className="pl-8" />
          </div>
        </div>
        <div className="min-w-[160px]">
          <Label className="text-xs">Situação</Label>
          <select value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}
            className="flex h-9 w-full rounded-md border border-border/20 bg-card/60 backdrop-blur-md px-3 py-1 text-sm text-foreground shadow-sm">
            <option className="bg-card text-foreground" value="all">Todas</option>
            <option className="bg-card text-foreground" value="clt">CLT</option>
            <option className="bg-card text-foreground" value="autonomo">Autônomo(a)</option>
            <option className="bg-card text-foreground" value="estudante">Estudante</option>
            <option className="bg-card text-foreground" value="trabalha_estuda">Trabalha e Estuda</option>
            <option className="bg-card text-foreground" value="desempregado">Desempregado(a)</option>
            <option className="bg-card text-foreground" value="outro">Outros</option>
          </select>
        </div>
        <div className="min-w-[140px]">
          <Label className="text-xs">Motivo</Label>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="flex h-9 w-full rounded-md border border-border/20 bg-card/60 backdrop-blur-md px-3 py-1 text-sm text-foreground shadow-sm">
            <option className="bg-card text-foreground" value="all">Todos</option>
            <option className="bg-card text-foreground" value="pago_real">Pago (Pix confirmado)</option>
            <option className="bg-card text-foreground" value="liberado">Liberado grátis/campanha</option>
            <option className="bg-card text-foreground" value="ativo">Ativo</option>
            <option className="bg-card text-foreground" value="pendente_pagamento">Pendente</option>
          </select>
        </div>
        <div className="min-w-[140px]">
          <Label className="text-xs">Senha</Label>
          <select value={passwordFilter} onChange={(e) => { setPasswordFilter(e.target.value); setPage(1); }}
            className="flex h-9 w-full rounded-md border border-border/20 bg-card/60 backdrop-blur-md px-3 py-1 text-sm text-foreground shadow-sm">
            <option className="bg-card text-foreground" value="all">Todos</option>
            <option className="bg-card text-foreground" value="sem_senha">Sem senha</option>
            <option className="bg-card text-foreground" value="com_senha">Com senha</option>
          </select>
        </div>
        <div className="min-w-[140px]">
          <Label className="text-xs">Situação</Label>
          <select value={blockFilter} onChange={(e) => { setBlockFilter(e.target.value); setPage(1); }}
            className="flex h-9 w-full rounded-md border border-border/20 bg-card/60 backdrop-blur-md px-3 py-1 text-sm text-foreground shadow-sm">
            <option className="bg-card text-foreground" value="all">Todas</option>
            <option className="bg-card text-foreground" value="bloqueados">Bloqueadas</option>
            <option className="bg-card text-foreground" value="ativos">Ativas</option>
          </select>
        </div>
        <div className="min-w-[90px]">
          <Label className="text-xs">Por página</Label>
          <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
            className="flex h-9 w-full rounded-md border border-border/20 bg-card/60 backdrop-blur-md px-3 py-1 text-sm text-foreground shadow-sm">
            {PAGE_SIZES.map((size) => (
              <option className="bg-card text-foreground" key={size} value={size}>{size === 99999 ? "Todos" : size}</option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={!filtered.length}>
            <Download className="h-4 w-4 mr-1" /> CSV
          </Button>
          <Button size="sm" onClick={exportXlsx} disabled={!filtered.length}>
            <Download className="h-4 w-4 mr-1" /> Excel
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3 border-t border-border/20 pt-3">
        <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold self-center">Filtro por data</p>
        <div>
          <Label className="text-xs">Cadastro de</Label>
          <Input type="date" value={createdFrom} onChange={(e) => { setCreatedFrom(e.target.value); setPage(1); }} className="w-40" />
        </div>
        <div>
          <Label className="text-xs">Cadastro até</Label>
          <Input type="date" value={createdTo} onChange={(e) => { setCreatedTo(e.target.value); setPage(1); }} className="w-40" />
        </div>
        <div>
          <Label className="text-xs">Expiração de</Label>
          <Input type="date" value={expiresFrom} onChange={(e) => { setExpiresFrom(e.target.value); setPage(1); }} className="w-40" />
        </div>
        <div>
          <Label className="text-xs">Expiração até</Label>
          <Input type="date" value={expiresTo} onChange={(e) => { setExpiresTo(e.target.value); setPage(1); }} className="w-40" />
        </div>
        {(createdFrom || createdTo || expiresFrom || expiresTo) && (
          <Button variant="ghost" size="sm" onClick={() => { setCreatedFrom(""); setCreatedTo(""); setExpiresFrom(""); setExpiresTo(""); setPage(1); }}>
            Limpar datas
          </Button>
        )}
      </div>

      <div className="text-xs text-muted-foreground">
        {isLoading ? "Carregando…" : (
          <span>
            {filtered.length} de {users.length} usuários &middot;
            <span className="text-success font-semibold"> {users.filter(u => u.status === "ativo" && isPaid(u)).length} pago</span>
            &middot;
            <span className="text-warning"> {users.filter(u => u.status === "ativo" && !isPaid(u)).length} liberado grátis/campanha</span>
            &middot;
            <span className="text-warning"> {users.filter(u => u.status === "pendente_pagamento").length} pendente</span>
            &middot;
            <span className="text-destructive"> {users.filter(u => u.needs_new_password === true).length} sem senha</span>
            &middot;
            <span className="text-destructive font-semibold"> {users.filter(u => u.access_status === "blocked").length} bloqueados</span>
          </span>
        )}
      </div>

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-2.5">
          <span className="text-sm font-semibold text-primary px-1">
            <CheckCheck className="inline h-4 w-4 mr-1 -mt-0.5" />
            {selected.size} selecionado(s)
          </span>
          <Button variant="outline" size="sm" onClick={() => { setBulkReason("pago"); setBulkReleaseDate(""); setBulkModal("release"); }}>
            <CheckCircle2 className="h-4 w-4 mr-1" /> Liberar acesso
          </Button>
          <Button variant="outline" size="sm" onClick={() => { setBulkExpiryDate(""); setBulkModal("expiry"); }}>
            <CalendarClock className="h-4 w-4 mr-1" /> Data de expiração
          </Button>
          <Button variant="outline" size="sm" onClick={() => { if (window.confirm(`Expirar/desativar ${selected.size} usuário(s)?`)) setBulkModal("expire"); }}>
            <XCircle className="h-4 w-4 mr-1" /> Expirar
          </Button>
          <Button variant="outline" size="sm" onClick={() => { if (window.confirm(`Bloquear ${selected.size} usuário(s)?`)) setBulkModal("block"); }}>
            <Lock className="h-4 w-4 mr-1" /> Bloquear
          </Button>
          <Button variant="outline" size="sm" onClick={() => { if (window.confirm(`Desbloquear ${selected.size} usuário(s)?`)) setBulkModal("unblock"); }}>
            <LockOpen className="h-4 w-4 mr-1" /> Desbloquear
          </Button>
          <Button variant="destructive" size="sm" onClick={() => { if (window.confirm(`Excluir ${selected.size} usuário(s)? Esta ação não pode ser desfeita.`)) setBulkModal("delete"); }}>
            <Trash2 className="h-4 w-4 mr-1" /> Excluir
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
            Limpar
          </Button>
        </div>
      )}

      {editTarget && (
        <EditUserModal
          user={editTarget}
          onClose={() => setEditTarget(null)}
          onSaved={() => {
            setEditTarget(null);
            qc.invalidateQueries({ queryKey: ["admin", "profiles"] });
          }}
        />
      )}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setDeleteTarget(null)}>
          <div className="bg-card rounded-2xl p-6 max-w-sm w-full mx-4 shadow-xl border" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg mb-2 text-destructive">Excluir usuário</h3>
            <p className="text-sm text-muted-foreground mb-1">
              Tem certeza? Esta ação <strong>não pode ser desfeita</strong>.
            </p>
            <p className="text-sm mb-4">
              {deleteTarget.display_name} &lt;{deleteTarget.email}&gt;
            </p>
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                Cancelar
              </Button>
              <Button variant="destructive" className="flex-1" disabled={deleting} onClick={async () => {
                setDeleting(true);
                try {
                  await deleteUser({ data: { userId: deleteTarget.id } });
                  toast.success("Usuário excluído");
                  setDeleteTarget(null);
                  qc.invalidateQueries({ queryKey: ["admin", "profiles"] });
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Erro");
                } finally {
                  setDeleting(false);
                }
              }}>
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Excluir"}
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-border/40">
        <table className="w-full text-sm">
          <thead className="bg-background/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2 w-10">
                <input
                  type="checkbox"
                  checked={allOnPageSelected}
                  onChange={toggleSelectAllPage}
                  title="Selecionar todos da página"
                />
              </th>
              <SortableTh field="name" label="Nome" />
              <SortableTh field="email" label="E-mail" />
              <th className="text-left px-3 py-2">Plano</th>
              <th className="text-left px-3 py-2">Pacote comprado</th>
              <th className="text-left px-3 py-2">CPF</th>
              <th className="text-left px-3 py-2">Telefone</th>
              <SortableTh field="status" label="Motivo" />
              <SortableTh field="password" label="Senha" />
              <SortableTh field="block" label="Situação" />
              <th className="text-left px-3 py-2">Ocupação</th>
              <th className="text-left px-3 py-2">Como conheceu</th>
              <SortableTh field="created" label="Cadastro" />
              <SortableTh field="expires" label="Expiração" />
              <th className="text-right px-3 py-2">Ações</th>
            </tr>
          </thead>
          <tbody>
            {paginatedUsers.map((u) => (
              <tr key={u.id} className="border-t border-border/30">
                <td className="px-3 py-2 w-10">
                  <input type="checkbox" checked={selected.has(u.id)} onChange={() => toggleSelect(u.id)} />
                </td>
                <td className="px-3 py-2">{u.display_name ?? "—"}</td>
                <td className="px-3 py-2">{u.email ?? "—"}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {(() => {
                    const plan = userPlanMap.get(u.id);
                    if (!plan) return <span className="text-muted-foreground">—</span>;
                    return (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold text-sky-400 bg-sky-500/10 border border-sky-500/30">
                        {salesPlanLabel(plan)}
                      </span>
                    );
                  })()}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <PacoteSelect
                    user={u}
                    recursos={pacotesUsuarios[u.id]}
                    isPaid={isPaid(u)}
                    onRefresh={() => {
                      qc.invalidateQueries({ queryKey: ["admin", "pacotes"] });
                      qc.invalidateQueries({ queryKey: ["admin", "profiles"] });
                    }}
                  />
                </td>
                <td className="px-3 py-2 whitespace-nowrap">{u.cpf ?? "—"}</td>
                <td className="px-3 py-2">{u.phone ?? "—"}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <StatusSelect user={u} isPaid={isPaid(u)} onRefresh={() => qc.invalidateQueries({ queryKey: ["admin", "profiles"] })} />
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {u.needs_new_password === true ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-destructive bg-destructive/10 border border-destructive/30 px-2 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-destructive" />
                      Sem senha
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-success bg-success/10 border border-success/30 px-2 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-success" />
                      OK
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <BlockStatusSelect user={u} onRefresh={() => qc.invalidateQueries({ queryKey: ["admin", "profiles"] })} />
                </td>
                <td className="px-3 py-2">
                  {u.employment_status === "outro"
                    ? `Outro: ${u.employment_other ?? ""}`
                    : EMPLOYMENT_LABELS[u.employment_status ?? ""] ?? (u.employment_status ?? "—")}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">{comoConheceuLabel(u.como_conheceu)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{new Date(u.created_at).toLocaleDateString("pt-BR")}</td>
                <td className="px-3 py-2 whitespace-nowrap">{u.expires_at ? new Date(u.expires_at).toLocaleDateString("pt-BR") : "—"}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap">
                  {u.status === "ativo" ? (
                    <button
                      title="Usuário ativo — clique para desativar"
                      onClick={async () => {
                        if (!window.confirm(`Tem certeza que deseja DESATIVAR "${u.display_name ?? u.email}"?`)) return;
                        try {
                          await deactivateUser({ data: { userId: u.id } });
                          toast.success("Usuário desativado");
                          qc.invalidateQueries({ queryKey: ["admin", "profiles"] });
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : "Erro ao desativar");
                        }
                      }}
                      className="inline-flex items-center justify-center h-8 w-8 rounded-md text-success hover:text-success/80 hover:bg-success/10"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                    </button>
                  ) : (
                    <button
                      title="Usuário inativo — clique para liberar acesso"
                      onClick={() => {
                        setReleaseReason(u.access_reason ?? "pago");
                        setReleaseDate(u.expires_at ? new Date(u.expires_at).toISOString().slice(0, 10) : "");
                        setReleaseTarget(u);
                      }}
                      className="inline-flex items-center justify-center h-8 w-8 rounded-md text-destructive hover:text-destructive/80 hover:bg-destructive/10"
                    >
                      <XCircle className="h-4 w-4" />
                    </button>
                  )}
                  {u.access_status === "blocked" ? (
                    <button
                      title="Desbloquear conta"
                      onClick={() => {
                        setReleaseReason(u.access_reason ?? "pago");
                        setReleaseDate(u.expires_at ? new Date(u.expires_at).toISOString().slice(0, 10) : "");
                        setReleaseTarget(u);
                      }}
                      className="inline-flex items-center justify-center h-8 w-8 rounded-md text-warning hover:text-warning/80 hover:bg-warning/10"
                    >
                      <LockOpen className="h-4 w-4" />
                    </button>
                  ) : null}
                  <button
                    title="Baixa por confirmação de Pix"
                    onClick={() => {
                      setPixAmount("29.90");
                      setPixPlan("6_months");
                      setPixDate(u.expires_at ? new Date(u.expires_at).toISOString().slice(0, 10) : "");
                      setPixTarget(u);
                    }}
                    className="inline-flex items-center justify-center h-8 w-8 rounded-md text-muted-foreground hover:text-success hover:bg-success/10"
                  >
                    <BadgeDollarSign className="h-4 w-4" />
                  </button>
                  <button
                    title={u.free_trial_enabled === true ? "Teste grátis liberado — clique para remover" : u.free_trial_enabled === false ? "Teste grátis negado — clique para seguir config global" : "Liberar teste grátis para este usuário"}
                    onClick={async () => {
                      try {
                        const next = u.free_trial_enabled === true ? null : true;
                        await supabase.from("profiles").update({ free_trial_enabled: next }).eq("id", u.id);
                        toast.success(next === true ? "Teste grátis liberado para este usuário" : "Teste grátis removido do usuário");
                        qc.invalidateQueries({ queryKey: ["admin", "profiles"] });
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : "Erro ao atualizar");
                      }
                    }}
                    className={`inline-flex items-center justify-center h-8 w-8 rounded-md ${
                      u.free_trial_enabled === true
                        ? "text-primary hover:text-primary/80 hover:bg-primary/10"
                        : "text-muted-foreground hover:text-primary hover:bg-primary/10"
                    }`}
                  >
                    <Gift className="h-4 w-4" />
                  </button>
                  <button
                    title="Editar dados (nome, e-mail, CPF, telefone, ocupação, expiração)"
                    onClick={() => setEditTarget(u)}
                    className="inline-flex items-center justify-center h-8 w-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-background/80"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    title="Redefinir senha"
                    onClick={() => { setResetUser(u); setNewPassword(""); }}
                    className="inline-flex items-center justify-center h-8 w-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-background/80"
                  >
                    <KeyRound className="h-4 w-4" />
                  </button>
                  <button
                    title="Excluir usuário"
                    onClick={() => setDeleteTarget(u)}
                    className="inline-flex items-center justify-center h-8 w-8 rounded-md text-muted-foreground hover:text-destructive hover:bg-background/80"
                  >
                    <UserX className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
            {!isLoading && filtered.length === 0 && (
              <tr><td colSpan={15} className="text-center text-muted-foreground py-6">Nenhum usuário encontrado.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {filtered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="text-muted-foreground">
            Página {safePage} de {totalPages}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
            >
              Anterior
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
            >
              Próxima
            </Button>
          </div>
        </div>
      )}

      <Dialog open={!!resetUser} onOpenChange={(o) => { if (!o) { setResetUser(null); setNewPassword(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Redefinir senha</DialogTitle>
            <DialogDescription>
              Nova senha para <strong>{resetUser?.display_name ?? resetUser?.email}</strong>. A pessoa poderá entrar imediatamente com esta senha.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReset} className="space-y-4">
            <div>
              <Label htmlFor="newpw">Nova senha (mínimo 6 caracteres)</Label>
              <Input id="newpw" type="text" required minLength={6} maxLength={72}
                value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Ex: Nexi@2026!" />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={resetLoading} className="w-full">
                {resetLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Confirmar
              </Button>
            </DialogFooter>
          </form>
          <div className="relative text-center text-xs text-muted-foreground">
            <span className="bg-card px-2 relative z-10">ou</span>
            <div className="absolute inset-x-0 top-1/2 border-t border-border/40" />
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={waResetLoading || resetLoading}
            onClick={handleWaReset}
            className="w-full"
          >
            {waResetLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
            📲 Gerar temporária e enviar no WhatsApp
          </Button>
          <p className="text-[11px] text-muted-foreground text-center">
            Gera senha automática, salva no banco e manda no WhatsApp do cadastro (troca obrigatória no 1º acesso).
          </p>
        </DialogContent>
      </Dialog>

      <Dialog open={!!releaseTarget} onOpenChange={(o) => { if (!o) { setReleaseTarget(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Liberar acesso</DialogTitle>
            <DialogDescription>
              Liberar acesso para <strong>{releaseTarget?.display_name ?? releaseTarget?.email}</strong>.
              Informe o motivo e até quando o acesso vale.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!releaseTarget) return;
              setReleaseLoading(true);
              try {
                const { releaseUserAccess } = await import("@/lib/admin-operations.server");
                await releaseUserAccess({
                  data: {
                    userId: releaseTarget.id,
                    reason: releaseReason,
                    expiresAt: releaseDate ? `${releaseDate}T23:59:59` : null,
                  },
                });
                toast.success("Acesso liberado com sucesso!");
                setReleaseTarget(null);
                qc.invalidateQueries({ queryKey: ["admin", "profiles"] });
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Erro ao liberar acesso");
              } finally {
                setReleaseLoading(false);
              }
            }}
          >
            <div>
              <Label htmlFor="release-reason">Motivo da liberação</Label>
              <Select value={releaseReason} onValueChange={setReleaseReason}>
                <SelectTrigger id="release-reason" className="w-full">
                  <SelectValue placeholder="Selecione o motivo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pago">Pagou</SelectItem>
                  <SelectItem value="interno">Liberado internamente</SelectItem>
                  <SelectItem value="campanha">Campanha</SelectItem>
                  <SelectItem value="sorteio">Sorteio</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="release-date">Até qual data (opcional)</Label>
              <Input
                id="release-date"
                type="date"
                value={releaseDate}
                onChange={(e) => setReleaseDate(e.target.value)}
              />
              <p className="text-xs text-muted-foreground mt-1">
                Deixe em branco para manter a data atual ou calcular pelo plano.
              </p>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={releaseLoading} className="w-full">
                {releaseLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Liberar acesso
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!pixTarget} onOpenChange={(o) => { if (!o) { setPixTarget(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Baixa por confirmação de Pix</DialogTitle>
            <DialogDescription>
              Registrar que <strong>{pixTarget?.display_name ?? pixTarget?.email}</strong> pagou, mesmo sem o comprovante automático
              (caso de pagamento feito durante o desenvolvimento). Isso cria a transação como CONCLUÍDA e libera o acesso.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!pixTarget) return;
              setPixLoading(true);
              try {
                const { registerPixPayment } = await import("@/lib/admin-operations.server");
                const parsed = parseFloat(pixAmount.replace(",", "."));
                await registerPixPayment({
                  data: {
                    userId: pixTarget.id,
                    amount: isNaN(parsed) ? undefined : parsed,
                    planType: pixPlan,
                    expiresAt: pixDate ? `${pixDate}T23:59:59` : null,
                  },
                });
                toast.success("Pagamento registrado e acesso liberado!");
                setPixTarget(null);
                qc.invalidateQueries({ queryKey: ["admin", "profiles"] });
                qc.invalidateQueries({ queryKey: ["admin", "paidTx"] });
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Erro ao registrar pagamento");
              } finally {
                setPixLoading(false);
              }
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="pix-amount">Valor (R$)</Label>
                <Input
                  id="pix-amount"
                  type="text"
                  inputMode="decimal"
                  value={pixAmount}
                  onChange={(e) => setPixAmount(e.target.value)}
                  placeholder="29.90"
                />
              </div>
              <div>
                <Label htmlFor="pix-plan">Plano</Label>
                <Select value={pixPlan} onValueChange={setPixPlan}>
                  <SelectTrigger id="pix-plan" className="w-full">
                    <SelectValue placeholder="Plano" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="6_months">1 ano (R$ 29,90)</SelectItem>
                    <SelectItem value="1_month">1 mês legado (R$ 19,90)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="pix-date">Data de expiração (opcional)</Label>
              <Input
                id="pix-date"
                type="date"
                value={pixDate}
                onChange={(e) => setPixDate(e.target.value)}
              />
              <p className="text-xs text-muted-foreground mt-1">
                Em branco = calculada automaticamente pelo plano escolhido.
              </p>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={pixLoading} className="w-full">
                {pixLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Confirmar baixa
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={bulkModal !== null} onOpenChange={(o) => { if (!o) setBulkModal(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {bulkModal === "release" && "Liberar acesso em massa"}
              {bulkModal === "expiry" && "Atualizar data de expiração em massa"}
              {bulkModal === "expire" && "Expirar acesso em massa"}
              {bulkModal === "block" && "Bloquear usuários em massa"}
              {bulkModal === "unblock" && "Desbloquear usuários em massa"}
              {bulkModal === "delete" && "Excluir usuários em massa"}
            </DialogTitle>
            <DialogDescription>
              {selected.size > 0 && `Aplicando a ${selected.size} usuário(s) selecionado(s).`}
            </DialogDescription>
          </DialogHeader>
          {bulkModal === "release" && (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); runBulk("release"); }}>
              <div>
                <Label>Motivo da liberação</Label>
                <Select value={bulkReason} onValueChange={setBulkReason}>
                  <SelectTrigger className="w-full"><SelectValue placeholder="Selecione o motivo" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pago">Pagou</SelectItem>
                    <SelectItem value="interno">Liberado internamente</SelectItem>
                    <SelectItem value="campanha">Campanha</SelectItem>
                    <SelectItem value="sorteio">Sorteio</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="bulk-release-date">Até qual data (opcional)</Label>
                <Input id="bulk-release-date" type="date" value={bulkReleaseDate} onChange={(e) => setBulkReleaseDate(e.target.value)} />
                <p className="text-xs text-muted-foreground mt-1">Em branco = calcula 1 ano a partir de hoje.</p>
              </div>
              <DialogFooter>
                <Button type="submit" disabled={bulkLoading} className="w-full">
                  {bulkLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Liberar acesso
                </Button>
              </DialogFooter>
            </form>
          )}
          {bulkModal === "expiry" && (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); runBulk("expiry"); }}>
              <div>
                <Label htmlFor="bulk-expiry-date">Nova data de expiração</Label>
                <Input id="bulk-expiry-date" type="date" value={bulkExpiryDate} onChange={(e) => setBulkExpiryDate(e.target.value)} />
                <p className="text-xs text-muted-foreground mt-1">Deixe em branco para remover a expiração (acesso sem data limite).</p>
              </div>
              <DialogFooter>
                <Button type="submit" disabled={bulkLoading} className="w-full">
                  {bulkLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Atualizar data
                </Button>
              </DialogFooter>
            </form>
          )}
          {bulkModal === "expire" && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Os usuários selecionados terão o acesso expirado (status pendente de pagamento).</p>
              <DialogFooter>
                <Button variant="destructive" disabled={bulkLoading} className="w-full" onClick={() => runBulk("expire")}>
                  {bulkLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Confirmar expiração
                </Button>
              </DialogFooter>
            </div>
          )}
          {bulkModal === "block" && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Bloquear o login dos usuários selecionados?</p>
              <DialogFooter>
                <Button variant="destructive" disabled={bulkLoading} className="w-full" onClick={() => runBulk("block")}>
                  {bulkLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Confirmar bloqueio
                </Button>
              </DialogFooter>
            </div>
          )}
          {bulkModal === "unblock" && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Desbloquear o login dos usuários selecionados?</p>
              <DialogFooter>
                <Button disabled={bulkLoading} className="w-full" onClick={() => runBulk("unblock")}>
                  {bulkLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Confirmar desbloqueio
                </Button>
              </DialogFooter>
            </div>
          )}
          {bulkModal === "delete" && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Excluir definitivamente <strong>{selected.size}</strong> usuário(s)? Esta ação <strong>não pode ser desfeita</strong>.
              </p>
              <DialogFooter>
                <Button variant="destructive" disabled={bulkLoading} className="w-full" onClick={() => runBulk("delete")}>
                  {bulkLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Excluir definitivamente
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * Campo de arquivo à prova de "o sistema não reconhece":
 * - input nativo SEMPRE visível (dá pra clicar e escolher);
 * - arrastar e soltar também funciona;
 * - mostra o arquivo escolhido com nome e tamanho (e botão "trocar");
 * - o pai pode ler o arquivo pelo ref, mesmo se o estado se perder.
 */
function FileDrop({
  label,
  hint,
  accept,
  file,
  inputRef,
  onPick,
}: {
  label: string;
  hint?: string;
  accept?: string;
  file: File | null;
  inputRef: RefObject<HTMLInputElement | null>;
  onPick: (f: File | null) => void;
}) {
  const [over, setOver] = useState(false);
  // ícone do chip conforme o tipo de arquivo esperado no campo
  const emoji = accept?.startsWith("image") ? "🖼️" : accept?.startsWith("audio") ? "🎧" : "📄";

  function pick(f: File | null) {
    if (!f && inputRef.current) inputRef.current.value = "";
    onPick(f);
  }

  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer?.files?.[0] ?? null;
          if (f) pick(f);
        }}
        className={`rounded-xl border-2 border-dashed p-3 transition-colors ${
          over ? "border-primary bg-primary/10" : "border-border/40 bg-background/30"
        }`}
      >
        <Input
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={(e) => pick(e.target.files?.[0] ?? null)}
        />
        <p className="text-[11px] text-muted-foreground mt-2">
          {hint ?? "Clique em “Escolher arquivo” ou arraste o arquivo até aqui."}
        </p>
      </div>
      {file && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-600">
          <span className="truncate flex-1 min-w-0">
            {emoji} {file.name} ({(file.size / 1024 / 1024).toFixed(2)} MB)
          </span>
          <button
            type="button"
            className="underline shrink-0 hover:text-emerald-700"
            onClick={() => pick(null)}
          >
            trocar
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Envio de imagem DENTRO de uma alternativa. O upload dispara assim que o
 * arquivo é escolhido (a URL pública volta para o estado do formulário), então
 * a questão pode ter 4 placas diferentes — uma por opção.
 */
function OptionImageField({
  pos,
  url,
  busy,
  onPick,
}: {
  pos: number;
  url: string | null;
  busy: boolean;
  onPick: (pos: number, f: File | null) => void;
}) {
  return (
    <div className="flex items-center gap-2 pt-1">
      <label className="inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-lg border border-border/60 bg-background/50 hover:bg-background cursor-pointer">
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <span>🖼️</span>}
        {url ? "Trocar imagem" : "Imagem da alternativa (opcional)"}
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            onPick(pos, e.target.files?.[0] ?? null);
            e.currentTarget.value = "";
          }}
        />
      </label>
      {url && (
        <>
          <img src={url} alt="" className="h-10 w-10 rounded-md object-contain bg-white/80 border border-border/40" />
          <button
            type="button"
            className="text-[11px] underline text-muted-foreground hover:text-foreground"
            onClick={() => onPick(pos, null)}
          >
            remover
          </button>
        </>
      )}
    </div>
  );
}

/** Qualquer formato de link do YouTube (watch, youtu.be, shorts, embed, live) → ID. */
function youtubeIdDe(url: string): string | null {
  const m = url.match(
    /(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );
  return m ? m[1] : null;
}

/** ID do vídeo no Vimeo (vimeo.com/123 ou vimeo.com/video/123). */
function vimeoIdDe(url: string): string | null {
  const m = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  return m ? m[1] : null;
}

function ehUrlTikTok(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "tiktok.com" || host.endsWith(".tiktok.com");
  } catch {
    return false;
  }
}

/**
 * Capa automática de um link de vídeo.
 * YouTube: direto da miniatura oficial (i.ytimg.com). Vimeo e TikTok: consultam
 * o endpoint oEmbed oficial.
 * Retorna null quando não é um link de vídeo reconhecido.
 */
async function capaAutomaticaDeVideo(url: string): Promise<string | null> {
  const limpa = url.trim();
  const yt = youtubeIdDe(limpa);
  if (yt) return `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`;
  if (ehUrlTikTok(limpa)) {
    try {
      const r = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(limpa)}`);
      if (r.ok) {
        const j: unknown = await r.json();
        if (
          typeof j === "object" &&
          j !== null &&
          "thumbnail_url" in j &&
          typeof j.thumbnail_url === "string"
        ) {
          return j.thumbnail_url;
        }
      }
    } catch {
      // The upload or external-cover URL remains available when oEmbed is blocked.
    }
    return null;
  }
  const vm = vimeoIdDe(limpa);
  if (vm) {
    try {
      const r = await fetch(
        `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(`https://vimeo.com/${vm}`)}`
      );
      if (r.ok) {
        const j = await r.json();
        if (j?.thumbnail_url) return j.thumbnail_url as string;
      }
    } catch {
      // CORS/rede fora: cai no fallback abaixo
    }
    return `https://vumbnail.com/${vm}.jpg`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Upload de arquivos no bucket `library` (módulo, para uso de QUALQUER formulário:
// ItemForm [PDF/capa] e QuestionForm [imagem da questão]).
// ---------------------------------------------------------------------------

const isAuthStorageError = (m: string | undefined) => {
  const s = (m ?? "").toLowerCase();
  return (
    s.includes("jwt") ||
    s.includes("jws") ||
    s.includes("session") ||
    s.includes("expired") ||
    s.includes("unauthorized") ||
    s.includes("row-level security")
  );
};

/**
 * Caminho alternativo: envia o arquivo com fetch puro usando o token da sessão.
 * Serve para contornar falhas do SDK e, principalmente, para capturar o status
 * e o corpo EXATOS que o servidor devolveu (é isso que aparece no erro).
 */
async function uploadDirect(file: File, path: string): Promise<{ ok: boolean; detail: string }> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return { ok: false, detail: "nenhuma sessão ativa no navegador" };

    const base = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
    const key =
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      "";
    if (!base || !key) return { ok: false, detail: "VITE_SUPABASE_URL/ANON_KEY ausentes no build" };

    const fd = new FormData();
    fd.append("file", file, file.name);

    const r = await fetch(`${base}/storage/v1/object/library/${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        apikey: key,
        "x-upsert": "false",
      },
      body: fd,
    });
    const body = await r.text();
    return { ok: r.ok, detail: `HTTP ${r.status}${body ? ` — ${body.slice(0, 300)}` : ""}` };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Base do arquivo (sem extensão) escolhida no formulário:
 * - vazia       -> preserva o nome descritivo do arquivo enviado (slug);
 * - "A-6"       -> só o código da placa: vira `placa-{slug-do-arquivo}-A-6`;
 * - texto livre -> slug do texto digitado pelo admin.
 * O padrão casa com o catálogo src/data/placas-catalog-named.json
 * (`placa-{nome-da-placa}-{código}.png`), o que permite achar a imagem
 * depois tanto pelo nome quanto pelo código.
 */
const CODIGO_PLACA_RE = /^[A-Za-z]{1,4}-\d{1,2}[a-zA-Z]?$/;

function slugDeNome(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
}

function nomeBaseParaBucket(file: File, digitado?: string): string {
  const proprio = slugDeNome(file.name.replace(/\.[^.]+$/, "")) || "arquivo";
  const valor = (digitado ?? "").trim();
  if (!valor) return proprio;
  if (CODIGO_PLACA_RE.test(valor)) {
    const base = proprio.replace(/^placa-/, "");
    if (base.toLowerCase().endsWith(`-${valor.toLowerCase()}`)) return `placa-${base}`;
    return `placa-${base}-${valor}`;
  }
  return slugDeNome(valor) || proprio;
}

/** Caminho `library/...` de uma URL pública deste bucket (null se não for daqui). */
function caminhoDaUrlPublica(url: string): string | null {
  const m = url.match(/\/storage\/v1\/object\/public\/library\/(.+)$/);
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * Registra a imagem enviada em src/data/placas-catalog-named.json (via server
 * function) para o catálogo ficar sempre atualizado. Falha silenciosa quando o
 * painel roda fora da máquina do repositório (produção) — no dev local o arquivo
 * é atualizado a cada upload.
 */
async function catalogarImagemEnviada(d: {
  path: string;
  publicUrl: string;
  bytes: number;
  nomeOriginal: string;
  definidoPeloUsuario: boolean;
}): Promise<void> {
  try {
    const { registrarImagemNoCatalogo } = await import("@/lib/placas-catalog.server");
    await registrarImagemNoCatalogo({
      data: {
        file: d.path.replace(/^images\//, ""),
        publicUrl: d.publicUrl,
        bytes: d.bytes,
        nomeOriginal: d.nomeOriginal,
        origem: d.definidoPeloUsuario ? "painel-nome-definido" : "painel-nome-do-arquivo",
      },
    });
  } catch {
    /* sem repositório local no servidor de produção: catálogo só sincroniza no dev */
  }
}

/**
 * Envia um arquivo para `library/<folder>/<nome descritivo>.<ext>` e devolve o
 * CAMINHO no bucket. O nome vem de `fileName` (se o formulário definiu um) ou
 * preserva o nome original do arquivo — nada mais de `{timestamp}-{random}`.
 * 3 camadas: SDK -> renova sessão e tenta de novo -> fetch direto com status/corpo.
 */
async function enviarParaBucket(file: File, folder: string, fileName?: string): Promise<{ path: string; r2: boolean }> {
  const ext = (file.name.split(".").pop() || "bin").replace(/[^\w.-]/g, "").slice(0, 10) || "bin";
  const base = nomeBaseParaBucket(file, fileName);
  let path = `${folder}/${base}.${ext}`;

  // Upload novo vai direto para o R2 (URL assinada pelo servidor, chave
  // nunca no navegador). Se a ponte falhar, cai para o Supabase abaixo.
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
          if (up.ok) return { path, r2: true };
        }
      }
    }
  } catch {
    /* sem ponte R2: segue para o Supabase */
  }

  // 1) tentativa oficial do SDK
  const attempt = () =>
    supabase.storage.from("library").upload(path, file, { cacheControl: "3600", upsert: false });

  let { error } = await attempt();

  // 1b) já existe um arquivo com esse nome descritivo? Sufixo único em vez de
  // sobrescrever — o nome base continua legível na busca.
  if (error && /already exists|duplicate/i.test(error.message)) {
    path = `${folder}/${base}-${Date.now().toString(36)}.${ext}`;
    ({ error } = await attempt());
  }

  // 2) erro de autenticação? renova a sessão e tenta de novo
  if (error && isAuthStorageError(error.message)) {
    const { error: re } = await supabase.auth.refreshSession();
    if (!re) error = (await attempt()).error;
  }

  // 3) ainda falhou? tenta o envio direto (captura status/corpo do servidor)
  if (error) {
    const direct = await uploadDirect(file, path);
    if (direct.ok) return { path, r2: false };
    if (isAuthStorageError(error.message) || isAuthStorageError(direct.detail)) {
      throw new Error(
        `O servidor recusou o upload por autenticação. Saia e entre de novo no painel. Detalhe: ${direct.detail}`
      );
    }
    throw new Error(`Falha no upload de ${folder}: ${direct.detail}`);
  }

  return { path, r2: false };
}

/**
 * Envia um arquivo para `library/<folder>/...` e devolve a URL pública.
 * Imagens (folder `images`) também entram no catálogo placas-catalog-named.json.
 */
async function uploadToBucket(
  file: File,
  folder: string,
  opts?: { fileName?: string }
): Promise<string> {
  const { path, r2 } = await enviarParaBucket(file, folder, opts?.fileName);
  const r2Base = (import.meta.env?.VITE_R2_PUBLIC_URL || "").trim().replace(/\/+$/, "");
  const { data } = supabase.storage.from("library").getPublicUrl(path);
  const publicUrl = r2 && r2Base
    ? `${r2Base}/${path.split("/").map(encodeURIComponent).join("/")}`
    : data.publicUrl;
  if (folder === "images") {
    void catalogarImagemEnviada({
      path,
      publicUrl,
      bytes: file.size,
      nomeOriginal: file.name.replace(/\.[^.]+$/, ""),
      definidoPeloUsuario: !!opts?.fileName?.trim(),
    });
  }
  return publicUrl;
}

/** Hashtags do post moram na descrição (sem coluna nova no banco). */
const HASHTAGS_SUGERIDAS = ["#prova-teorica", "#psicotecnico", "#pratico", "#placas", "#regulamentacao", "#parada-obrigatoria", "#legislacao", "#infracoes", "#direcao-defensiva", "#primeiros-socorros", "#mecanica"];
function extrairHashtags(texto: string): string[] {
  return [...new Set(texto.match(/#[\p{L}\p{N}][\p{L}\p{N}_-]*/gu) ?? [])];
}
function normalizarHashtags(entrada: string): string[] {
  return [...new Set(entrada.split(/[\s,;]+/).map((t) => t.trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^#+/, "").replace(/[^a-z0-9_-]/g, ""))
    .filter(Boolean).map((t) => `#${t}`))];
}
/** Descrição final = texto sem hashtags antigas + hashtags do campo, no fim. */
function descricaoComHashtags(descricao: string, hashtags: string): string {
  const texto = descricao.replace(/#[\p{L}\p{N}][\p{L}\p{N}_-]*/gu, "").replace(/[ \t]+\n/g, "\n").trim();
  const tags = normalizarHashtags(hashtags).join(" ");
  return [texto, tags].filter(Boolean).join("\n\n");
}

function ItemForm({ editing, onDone }: { editing: LibraryItem | null; onDone: () => void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [topic, setTopic] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [topicSuggestions, setTopicSuggestions] = useState<string[]>([
    ...MATERIAIS_ESTUDO.map((m) => m.label),
    "Resumão",
    "Placas",
  ]);

  // Sugestões de tópico: os que já existem nos posts + os exemplos.
  useEffect(() => {
    supabase
      .from("library_items")
      .select("topic, description")
      .not("topic", "is", null)
      .then(({ data }) => {
        const existentes = [...new Set((data ?? []).map((r) => r.topic).filter(Boolean))] as string[];
        const tagsExistentes = [...new Set((data ?? []).flatMap((r) => extrairHashtags(r.description ?? "")))];
        if (tagsExistentes.length) setHashtagSuggestions((prev) => [...new Set([...tagsExistentes, ...prev])]);
        if (existentes.length) {
          setTopicSuggestions((prev) => [...new Set([...existentes, ...prev])]);
        }
      });
  }, []);
  const [hashtagSuggestions, setHashtagSuggestions] = useState<string[]>(HASHTAGS_SUGERIDAS);
  const [itemType, setItemType] = useState<LibraryItemType>("pdf");
  const [url, setUrl] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [isPaid, setIsPaid] = useState(false);
  const [priceCents, setPriceCents] = useState("");
  const [published, setPublished] = useState(true);
  const [moduleType, setModuleType] = useState<"teorico" | "psicotecnico" | "direcao" | "tutorial">("teorico");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  // Refs do input: se o estado se perder por qualquer motivo (re-render, HMR,
  // rascunho restaurado), o envio ainda encontra o arquivo escolhido no DOM.
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  // ---- Capa automática de vídeo (YouTube / Vimeo / TikTok) ----
  // O admin não precisa subir imagem: a capa vem da própria miniatura do vídeo,
  // mas um switch permite trocar por arquivo ou por link de imagem.
  const [capaAuto, setCapaAuto] = useState<string | null>(null);
  const [capaAutoAtiva, setCapaAutoAtiva] = useState(true);

  // ---- Classificação do arquivo escolhido (evita o "campo errado") ----
  const ehPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
  const ehImagem = (f: File) =>
    f.type.startsWith("image/") || /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(f.name);
  const ehAudio = (f: File) =>
    f.type.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(f.name);

  function avisoTamanho(f: File) {
    if (f.size > 30 * 1024 * 1024) {
      return ` Arquivo grande (${(f.size / 1024 / 1024).toFixed(1)} MB) — o envio pode demorar um pouco, aguarde o aviso verde.`;
    }
    return "";
  }

  /** Arquivo solto/escolhido no campo PRINCIPAL (PDF, imagem ou áudio). */
  function onMainPick(f: File | null) {
    if (!f) {
      setPdfFile(null);
      setBanner(null);
      return;
    }
    const esperado =
      itemType === "pdf" ? ehPdf(f) : itemType === "image" ? ehImagem(f) : ehAudio(f);
    if (!esperado) {
      // Limpa o input: senão o arquivo rejeitado continuaria no DOM e seria
      // enviado na hora do submit (o envio também lê input.files).
      if (pdfInputRef.current) pdfInputRef.current.value = "";
      setPdfFile(null);
      setBanner({
        kind: "err",
        msg:
          itemType === "pdf"
            ? ehImagem(f)
              ? `"${f.name}" é uma imagem, não um PDF. Se quiser usá-la como capa, solte-a no campo "Capa (imagem)" mais abaixo. Para publicar o conteúdo, escolha um arquivo .pdf aqui em cima.`
              : `"${f.name}" não é um PDF (nem imagem). Escolha um arquivo .pdf, ou use a dobra "usar um link (URL) do PDF" logo abaixo do campo.`
            : `"${f.name}" não combina com o tipo "${itemType}". Escolha o arquivo correto.`,
      });
      return;
    }
    setPdfFile(f);
    setBanner({
      kind: "busy",
      msg: `Arquivo selecionado: ${f.name} (${(f.size / 1024 / 1024).toFixed(2)} MB) — clique em "Postar".${avisoTamanho(f)}`,
    });
  }

  /** Arquivo solto/escolhido no campo CAPA — se não for imagem, manda pro campo certo. */
  function onCoverPick(f: File | null) {
    if (!f) {
      setCoverFile(null);
      return;
    }
    if (!ehImagem(f)) {
      // Erro clássico: PDF (ou áudio) solto na capa. Mova sozinho pro campo principal.
      setCoverFile(null);
      if (coverInputRef.current) coverInputRef.current.value = "";
      const vaiParaPdf = itemType === "pdf" && ehPdf(f);
      const vaiParaAudio = itemType === "audio" && ehAudio(f);
      if (vaiParaPdf || vaiParaAudio) {
        setPdfFile(f);
        setBanner({
          kind: "busy",
          msg: `Atenção: "${f.name}" ${
            vaiParaPdf ? "é um PDF" : "não é uma imagem"
          } e não serve de capa — MOVI para o campo "${
            vaiParaPdf ? "Arquivo PDF" : "Arquivo de Áudio"
          }" lá em cima. Confira o chip verde e clique em "Postar".`,
        });
        return;
      }
      setBanner({
        kind: "err",
        msg: `"${f.name}" não é uma imagem, então não pode ser capa. Para usar este arquivo, selecione o tipo de item correspondente no campo "Tipo".`,
      });
      return;
    }
    setCoverFile(f);
    setBanner({ kind: "busy", msg: `Capa selecionada: ${f.name} (${(f.size / 1024 / 1024).toFixed(2)} MB).` });
    setCapaAutoAtiva(false); // escolha manual desliga a automática
  }

  // Descobre a capa automática sempre que a URL do item muda (só para vídeo/link).
  useEffect(() => {
    if (itemType !== "video" && itemType !== "link") {
      setCapaAuto(null);
      return;
    }
    setCapaAuto(null);
    const alvo = url.trim();
    if (!alvo) {
      return;
    }
    // debounce: evita uma consulta a cada tecla digitada
    let active = true;
    const t = setTimeout(() => {
      capaAutomaticaDeVideo(alvo).then((c) => {
        if (active) setCapaAuto(c);
      });
    }, 450);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [url, itemType]);

  // Item já existente: a automática só assume se for exatamente a capa já salva.
  // Nunca sobrescreve uma capa que o admin escolheu antes.
  useEffect(() => {
    if (!editing) return;
    setCapaAutoAtiva(
      !editing.cover_url || (!!capaAuto && editing.cover_url === capaAuto)
    );
  }, [editing, capaAuto]);

  const [saving, setSaving] = useState(false);
  // Feedback VISÍVEL dentro do form: progresso, sucesso ou o erro exato do servidor.
  // (o Toaster sozinho não bastava — quem está no painel precisa ver o passo a passo)
  const [banner, setBanner] = useState<{ kind: "busy" | "ok" | "err"; msg: string } | null>(null);
  const [slides, setSlides] = useState<{ id: string; file: File | null; image_url: string; text: string; audioFile?: File | null; audio_url?: string }[]>([
    { id: Math.random().toString(), file: null, image_url: "", text: "", audioFile: null, audio_url: "" },
  ]);
  const [narrated, setNarrated] = useState(false);
  // Marcado = este PDF é O livrinho do cronograma (botão Ouvir do painel)
  const [isCronogramaBook, setIsCronogramaBook] = useState(false);
  const [pdfModo, setPdfModo] = useState<PdfModo>("livrinho");

  // Carregar rascunho do localStorage ao montar
  useEffect(() => {
    if (!editing && typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("nexia:admin:draft_library_item");
        if (raw) {
          const draft = JSON.parse(raw);
          if (draft.title) setTitle(draft.title);
          if (draft.description) setDescription(draft.description);
          if (draft.topic) setTopic(draft.topic);
          if (draft.hashtags) setHashtags(draft.hashtags);
          if (draft.itemType) setItemType(draft.itemType);
          if (draft.url) setUrl(draft.url);
          if (draft.coverUrl) setCoverUrl(draft.coverUrl);
          if (draft.isPaid !== undefined) setIsPaid(draft.isPaid);
          if (draft.priceCents) setPriceCents(draft.priceCents);
          if (draft.published !== undefined) setPublished(draft.published);
          if (draft.moduleType) setModuleType(draft.moduleType);
          if (draft.narrated !== undefined) setNarrated(draft.narrated);
          if (draft.slides) {
            setSlides(draft.slides.map((s: any) => ({ ...s, id: s.id || Math.random().toString(), file: null, audioFile: null })));
          }
        }
      } catch (err) {
        console.error("Failed to load draft from localStorage", err);
      }
    }
  }, [editing]);

  // Salvar rascunho no localStorage a cada alteração
  useEffect(() => {
    if (!editing && typeof window !== "undefined") {
      const draft = {
        title,
        description,
        topic,
        hashtags,
        itemType,
        url,
        coverUrl,
        isPaid,
        priceCents,
        published,
        moduleType,
        narrated,
        slides: slides.map((s) => ({ id: s.id, image_url: s.image_url, text: s.text, audio_url: s.audio_url })),
      };
      localStorage.setItem("nexia:admin:draft_library_item", JSON.stringify(draft));
    }
  }, [editing, title, description, topic, hashtags, itemType, url, coverUrl, isPaid, priceCents, published, moduleType, narrated, slides]);

  useEffect(() => {
    if (editing) {
      setTitle(editing.title);
      setDescription((editing.description ?? "").replace(/#[\p{L}\p{N}][\p{L}\p{N}_-]*/gu, "").trim());
      setHashtags(extrairHashtags(editing.description ?? "").join(" "));
      setTopic(editing.topic ?? "");
      setItemType(editing.item_type);
      setUrl(editing.url);
      setCoverUrl(editing.cover_url ?? "");
      setIsPaid(editing.is_paid);
      setPriceCents(editing.price_cents ? String(editing.price_cents) : "");
      setPublished(editing.published);
      setModuleType((editing.module_type as "teorico" | "psicotecnico" | "direcao") || "teorico");
      setNarrated(editing.narrated ?? false);
      // Marca o checkbox se este item é o vinculado atualmente
      setIsCronogramaBook(false);
      supabase
        .from("app_settings")
        .select("value")
        .eq("key", CRONOGRAMA_BOOK_KEY)
        .maybeSingle()
        .then(({ data }) => {
          if (data?.value === editing.id) setIsCronogramaBook(true);
        });
      fetchPdfModos().then((m) => setPdfModo(m[editing.id] ?? "livrinho")).catch(() => {});
      if (editing.item_type === "carousel" && Array.isArray(editing.slides)) {
        setSlides(
          editing.slides.map((s: any) => ({
            id: Math.random().toString(),
            file: null,
            image_url: s.image_url ?? "",
            text: s.text ?? "",
            audioFile: null,
            audio_url: s.audio_url ?? "",
          }))
        );
      } else {
        setSlides([{ id: Math.random().toString(), file: null, image_url: "", text: "", audioFile: null, audio_url: "" }]);
      }
    } else {
      setIsCronogramaBook(false);
    }
  }, [editing]);

  function reset() {
    setTitle(""); setDescription(""); setTopic(""); setHashtags(""); setItemType("pdf"); setUrl("");
    setCoverUrl(""); setIsPaid(false); setPriceCents(""); setPublished(true);
    setCapaAutoAtiva(true);
    setPdfFile(null); setCoverFile(null); setModuleType("teorico");
    setSlides([{ id: Math.random().toString(), file: null, image_url: "", text: "", audioFile: null, audio_url: "" }]);
    setNarrated(false);
    setIsCronogramaBook(false); setPdfModo("livrinho");
    if (typeof window !== "undefined") {
      localStorage.removeItem("nexia:admin:draft_library_item");
    }
  }

  // Valida a sessão com o servidor. Antes de derrubar o login, tenta RENOVAR
  // a sessão uma vez — assim um erro pontual de rede não desloga o painel.
  async function ensureValidSession(): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) return;

    const { data: { user: renewed }, error: re } = await supabase.auth.refreshSession();
    if (renewed && !re) return;

    await supabase.auth.signOut();
    throw new Error(
      "Sua sessão expirou. Entre novamente no painel com o e-mail do administrador e refaça o envio."
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();

    // Arquivo escolhido: estado OU o input real (o DOM nunca "esquece" o arquivo,
    // então mesmo se o estado zerar por re-render o envio continua encontrando o PDF).
    const chosenFile: File | null = pdfFile ?? pdfInputRef.current?.files?.[0] ?? null;
    if (chosenFile !== pdfFile) setPdfFile(chosenFile);
    const chosenCover: File | null = coverFile ?? coverInputRef.current?.files?.[0] ?? null;

    // Validação VISÍVEL antes de qualquer requisição
    if (!title.trim()) {
      setBanner({ kind: "err", msg: "Digite o título do item antes de salvar." });
      return;
    }
    if (moduleType === "teorico" && !materialEstudoDeValor(topic)) {
      setBanner({ kind: "err", msg: "Escolha o material deste post teórico (um dos 9) antes de salvar." });
      return;
    }
    if (!editing) {
      if ((itemType === "pdf" || itemType === "image" || itemType === "audio") && !chosenFile && !url.trim()) {
        setBanner({
          kind: "err",
          msg:
            itemType === "pdf"
              ? "Escolha o arquivo PDF (clique em “Escolher arquivo” — o nome deve aparecer logo abaixo — ou cole a URL) antes de salvar."
              : itemType === "image"
                ? "Escolha a imagem antes de salvar."
                : "Escolha o arquivo de áudio antes de salvar.",
        });
        return;
      }
      if ((itemType === "heyzine" || itemType === "link") && !url.trim()) {
        setBanner({ kind: "err", msg: "Cole a URL antes de salvar." });
        return;
      }
    }

    setSaving(true);
    setBanner({ kind: "busy", msg: "Verificando sua sessão…" });
    try {
      await ensureValidSession();
      let finalUrl = url;
      let finalCover = coverUrl;
      let finalSlides: any = null;

      if ((itemType === "pdf" || itemType === "image" || itemType === "audio" || itemType === "video") && chosenFile) {
        const pasta = itemType === "pdf" ? "pdfs" : itemType === "image" ? "images" : itemType === "video" ? "videos" : "audios";
        setBanner({
          kind: "busy",
          msg: `Enviando o arquivo ${chosenFile.name} (${(chosenFile.size / 1024 / 1024).toFixed(1)} MB)…`,
        });
        finalUrl = await uploadToBucket(chosenFile, pasta);
      }
      if (itemType === "carousel") {
        const uploadedSlides = [];
        for (let i = 0; i < slides.length; i++) {
          const slide = slides[i];
          setBanner({ kind: "busy", msg: `Enviando slide ${i + 1} de ${slides.length}…` });
          let imageUrl = slide.image_url;
          if (slide.file) {
            imageUrl = await uploadToBucket(slide.file, "slides");
          }
          if (!imageUrl) {
            throw new Error("Cada slide do carrossel precisa de uma imagem.");
          }

          let audioUrl = slide.audio_url ?? "";
          if (slide.audioFile) {
            audioUrl = await uploadToBucket(slide.audioFile, "slides_audios");
          }

          uploadedSlides.push({ image_url: imageUrl, text: slide.text, audio_url: audioUrl });
        }
        if (uploadedSlides.length === 0) {
          throw new Error("Adicione pelo menos um slide no carrossel.");
        }
        finalSlides = uploadedSlides;
        finalUrl = uploadedSlides[0].image_url;
      }
      if (chosenCover) {
        setBanner({ kind: "busy", msg: "Enviando a capa…" });
        finalCover = await uploadToBucket(chosenCover, "covers");
      } else if (capaAutoAtiva && capaAuto) {
        // Usa a miniatura hospedada pelo provedor, sem consumir o bucket da biblioteca.
        finalCover = capaAuto;
      }

      if (!finalUrl) throw new Error("Informe a URL ou faça upload do arquivo");

      const payload = {
        title,
        description: descricaoComHashtags(description, hashtags) || null,
        topic: topic.trim() || null,
        item_type: itemType,
        url: finalUrl,
        cover_url: finalCover || null,
        is_paid: isPaid,
        price_cents: isPaid && priceCents ? parseInt(priceCents, 10) : null,
        published,
        module_type: moduleType,
        slides: finalSlides,
        narrated,
      };

      let savedId: string | null = editing ? editing.id : null;
      setBanner({ kind: "busy", msg: "Postando…" });
      const tentarSalvar = async (p: Record<string, unknown>) => {
        if (editing) {
          const { error } = await supabase.from("library_items").update(p).eq("id", editing.id);
          return { error, id: editing.id as string | null };
        }
        const { data: { user } } = await supabase.auth.getUser();
        const { data: ins, error } = await supabase
          .from("library_items")
          .insert({ ...p, created_by: user?.id })
          .select("id")
          .single();
        return { error, id: (ins?.id as string | undefined) ?? null };
      };
      let salvo = await tentarSalvar(payload);
      // Antes da atualização do banco, a coluna topic não existe: salva sem
      // o tópico em vez de perder o post.
      if (salvo.error && /topic/i.test(salvo.error.message)) {
        const { topic: _ignorado, ...semTopico } = payload;
        salvo = await tentarSalvar(semTopico);
        if (!salvo.error) {
          toast.warning("Post salvo — o tópico só grava depois da atualização do banco.");
        }
      }
      if (salvo.error) throw salvo.error;
      savedId = salvo.id;
      toast.success(editing ? "Atualizado" : "Postado");
      // VÍNCULO ÚNICO do livrinho do cronograma (só vale p/ PDF): upsert por
      // chave sobrescreve o anterior — sempre há no máximo um vinculado.
      if (itemType === "pdf" && savedId) {
        if (isCronogramaBook) {
          const { error: linkErr } = await supabase
            .from("app_settings")
            .upsert({ key: CRONOGRAMA_BOOK_KEY, value: savedId }, { onConflict: "key" });
          if (linkErr) throw linkErr;
          toast.success("📖 Vinculado como livrinho do cronograma");
        } else {
          const { data: cur } = await supabase
            .from("app_settings")
            .select("value")
            .eq("key", CRONOGRAMA_BOOK_KEY)
            .maybeSingle();
          if (cur?.value === savedId) {
            await supabase.from("app_settings").delete().eq("key", CRONOGRAMA_BOOK_KEY);
          }
        }
        qc.invalidateQueries({ queryKey: ["admin", "cronograma-book"] });
        await salvarPdfModo(savedId, pdfModo);
        qc.invalidateQueries({ queryKey: ["pdf-modos"] });
      }

      const resumo =
        `${editing ? "✅ Item atualizado" : "✅ Item salvo"}: "${title}"` +
        ` — ${published ? "PUBLICADO" : "RASCUNHO (não publicado)"}` +
        (finalUrl ? ` — ${finalUrl}` : "");
      setBanner({ kind: "ok", msg: resumo });
      toast.success(editing ? "Item atualizado" : "Postado no feed");

      reset();
      onDone();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro desconhecido ao salvar o item";
      setBanner({ kind: "err", msg: `❌ ${msg}` });
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  // noValidate: a bolha nativa do navegador ("Preencha este campo") passava
  // despercebida e o form simplesmente "não fazia nada". A validação é nossa,
  // com aviso em destaque dentro do formulário.
  return (
    <form onSubmit={onSubmit} noValidate className="glass rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display font-bold">{editing ? "Editar item" : "Adicionar item"}</h2>
        {editing && (
          <Button type="button" variant="ghost" size="sm" onClick={() => { reset(); onDone(); }}>
            Cancelar edição
          </Button>
        )}
      </div>

      {/* Feedback sempre visível: progresso, sucesso ou erro exato */}
      {banner && (
        <div
          role={banner.kind === "err" ? "alert" : "status"}
          aria-live="polite"
          className={
            banner.kind === "err"
              ? "rounded-xl border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive break-words"
              : banner.kind === "ok"
                ? "rounded-xl border border-emerald-500/50 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-600 break-words"
                : "rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm font-medium text-foreground flex items-center gap-2"
          }
        >
          {banner.kind === "busy" && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
          <span className="min-w-0 break-words">{banner.msg}</span>
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-4">
        <div>
          <Label>Título *</Label>
          <Input
            required
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              // limpa o aviso antigo assim que a pessoa começa um novo item
              if (banner && banner.kind !== "busy") setBanner(null);
            }}
          />
        </div>
        <div>
          <Label>Tipo *</Label>
          <Select value={itemType} onValueChange={(v) => setItemType(v as LibraryItemType)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pdf">Livrinho (PDF — vira página)</SelectItem>
              <SelectItem value="heyzine">Embed Heyzine (link de flipbook)</SelectItem>
              <SelectItem value="video">Vídeo (arquivo direto ou YouTube/Vimeo/TikTok)</SelectItem>
              <SelectItem value="image">Imagem (foto/ilustração)</SelectItem>
              <SelectItem value="link">Link externo (site)</SelectItem>
              <SelectItem value="carousel">Carrossel de Imagens</SelectItem>
              <SelectItem value="audio">Áudio (MP3 — player embutido)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Categoria *</Label>
          <Select value={moduleType} onValueChange={(v) => setModuleType(v as "teorico" | "psicotecnico" | "direcao" | "tutorial")}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="teorico">Teórico</SelectItem>
              <SelectItem value="psicotecnico">Psicotécnico</SelectItem>
              <SelectItem value="direcao">Prático (direção)</SelectItem>
              <SelectItem value="tutorial">Tutorial</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div>
        <Label>Descrição</Label>
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
        <p className="text-xs text-muted-foreground mt-1">
          É a legenda do post. Use #hashtags (ex.: #cadeirinha) — a busca do feed acha por elas.
        </p>
      </div>

      <div>
        {moduleType === "teorico" ? (
          <>
            <Label>Material *</Label>
            <Select
              value={materialEstudoDeValor(topic) ?? ""}
              onValueChange={(v) => setTopic(MATERIAL_ESTUDO_LABELS[v as MaterialEstudoId])}
            >
              <SelectTrigger><SelectValue placeholder="Escolha o material" /></SelectTrigger>
              <SelectContent>
                {MATERIAIS_ESTUDO.map((m) => <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground mt-1">
              Ao postar, já conta neste material e vira filtro no Feed. Psicotécnico, prático, toxicológico e placas seguem nas categorias/hashtags próprias, sem misturar.
            </p>
          </>
        ) : (
          <>
            <Label>Tópico</Label>
            <Input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Ex.: Resumão, Placas…"
              list="library-topics"
            />
            <datalist id="library-topics">
              {topicSuggestions.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </>
        )}
      </div>

      <div>
        <Label>Hashtags</Label>
        <Input
          value={hashtags}
          onChange={(e) => setHashtags(e.target.value)}
          placeholder="#prova-teorica #placas #parada-obrigatoria"
          list="library-hashtags"
        />
        <datalist id="library-hashtags">
          {hashtagSuggestions.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        <div className="flex flex-wrap gap-1.5 mt-2">
          {hashtagSuggestions.slice(0, 11).map((t) => {
            const ativa = normalizarHashtags(hashtags).includes(t);
            return (
              <button key={t} type="button"
                onClick={() => setHashtags(ativa
                  ? normalizarHashtags(hashtags).filter((x) => x !== t).join(" ")
                  : [...normalizarHashtags(hashtags), t].join(" "))}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold border cursor-pointer ${ativa ? "bg-primary text-primary-foreground border-primary" : "text-primary border-primary/30 bg-primary/5"}`}>
                {t}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          Coloque em tudo que postar. A aluna acha o post buscando a hashtag ou a palavra
          (ex.: pesquisar “placa pare” encontra #placas #parada-obrigatoria), sem acento.
        </p>
      </div>

      {itemType === "pdf" && (
        <div>
          <FileDrop
            label={`Arquivo PDF ${editing ? "(opcional — manter atual se vazio)" : "*"}`}
            hint="Clique em “Escolher arquivo” para abrir o seletor, ou arraste o PDF até aqui. O arquivo escolhido aparece logo abaixo com nome e tamanho."
            accept="application/pdf,.pdf"
            file={pdfFile}
            inputRef={pdfInputRef}
            onPick={onMainPick}
          />
          {editing && url && <p className="text-xs text-muted-foreground mt-1">Atual: {url.split("/").pop()}</p>}
          <details className="mt-2">
            <summary className="text-[11px] text-muted-foreground cursor-pointer hover:text-foreground">
              Não tenho o arquivo agora — usar um link (URL) do PDF
            </summary>
            <Input
              className="mt-2"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://.../arquivo.pdf"
            />
          </details>
          <div className="flex items-start gap-2 mt-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
            <Switch checked={isCronogramaBook} onCheckedChange={setIsCronogramaBook} id="cronobook" />
            <div>
              <Label htmlFor="cronobook">📖 Livrinho do cronograma (botão Ouvir)</Label>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Só um por vez — marcar este desvincula o anterior automaticamente.
              </p>
            </div>
          </div>
          <div className="mt-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
            <Label>📖 Como o aluno abre este PDF</Label>
            <div className="flex gap-2 mt-2">
              <button type="button" onClick={() => setPdfModo("livrinho")}
                className={`px-4 py-1.5 rounded-full text-sm font-semibold ${pdfModo === "livrinho" ? "gradient-primary text-primary-foreground" : "glass text-muted-foreground"}`}>
                Livrinho (virar páginas)
              </button>
              <button type="button" onClick={() => setPdfModo("normal")}
                className={`px-4 py-1.5 rounded-full text-sm font-semibold ${pdfModo === "normal" ? "gradient-primary text-primary-foreground" : "glass text-muted-foreground"}`}>
                PDF normal
              </button>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1.5">Livrinho abre dentro da plataforma, sem sair para site de fora. O aluno pode trocar na tela.</p>
          </div>
        </div>
      )}

      {itemType === "video" && (
        <div>
          <FileDrop
            label="Arquivo de vídeo (vai direto para o R2)"
            hint="Clique em “Escolher arquivo” ou arraste o vídeo (MP4/WebM/MOV). Ou cole um link do YouTube/Vimeo/TikTok abaixo."
            accept="video/*,.mp4,.webm,.mov,.m4v"
            file={pdfFile}
            inputRef={pdfInputRef}
            onPick={onMainPick}
          />
          <Label className="mt-3 block">Ou URL do vídeo (YouTube/Vimeo/TikTok)</Label>
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." />
        </div>
      )}

      {(itemType === "heyzine" || itemType === "link") && (
        <div>
          <Label>URL {itemType === "heyzine" ? "(ex: https://heyzine.com/flip-book/xxx.html)" : "(site externo)"} *</Label>
          <Input required={!editing} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." />
        </div>
      )}

      {itemType === "image" && (
        <div>
          <FileDrop
            label={`Arquivo de Imagem (opcional se usar uma URL)`}
            hint="Clique em “Escolher arquivo” ou arraste a imagem. Também é possível usar uma imagem hospedada fora do Nexia."
            accept="image/*"
            file={pdfFile}
            inputRef={pdfInputRef}
            onPick={onMainPick}
          />
          {editing && url && <p className="text-xs text-muted-foreground mt-1">Atual: {url}</p>}
          <div className="mt-3">
            <Label>URL externa da imagem (opcional)</Label>
            <Input
              type="url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                if (e.target.value) {
                  setPdfFile(null);
                  if (pdfInputRef.current) pdfInputRef.current.value = "";
                }
              }}
              placeholder="https://seu-hospedador.com/imagem.jpg"
            />
            <p className="text-[11px] text-muted-foreground mt-1">
              A imagem fica hospedada no serviço indicado e não ocupa o armazenamento do Nexia.
            </p>
          </div>
        </div>
      )}

      {itemType === "audio" && (
        <div>
          <FileDrop
            label={`Arquivo de Áudio (MP3/WAV/M4A) ${editing ? "(opcional — manter atual se vazio)" : "*"}`}
            hint="Clique em “Escolher arquivo” ou arraste o áudio até aqui."
            accept="audio/*"
            file={pdfFile}
            inputRef={pdfInputRef}
            onPick={onMainPick}
          />
          {editing && url && <p className="text-xs text-muted-foreground mt-1">Atual: {url.split("/").pop()}</p>}
          <p className="text-[11px] text-muted-foreground mt-1">
            O aluno ouve com o player embutido na página do item, sem sair do app.
          </p>
        </div>
      )}

      {itemType === "carousel" && (
        <div className="space-y-4 border border-border/20 rounded-2xl p-4 bg-background/20">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm">Slides do Carrossel</h3>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setSlides([
                  ...slides,
                  { id: Math.random().toString(), file: null, image_url: "", text: "" },
                ])
              }
            >
              + Adicionar Slide
            </Button>
          </div>

          {slides.map((slide, idx) => (
            <div key={slide.id} className="p-3 bg-background/40 border border-border/10 rounded-xl space-y-3 relative">
              <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold">
                <span>Slide #{idx + 1}</span>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 p-0 flex items-center justify-center"
                    disabled={idx === 0}
                    onClick={() => {
                      const copy = [...slides];
                      const temp = copy[idx];
                      copy[idx] = copy[idx - 1];
                      copy[idx - 1] = temp;
                      setSlides(copy);
                    }}
                  >
                    ↑
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 p-0 flex items-center justify-center"
                    disabled={idx === slides.length - 1}
                    onClick={() => {
                      const copy = [...slides];
                      const temp = copy[idx];
                      copy[idx] = copy[idx + 1];
                      copy[idx + 1] = temp;
                      setSlides(copy);
                    }}
                  >
                    ↓
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 p-0 flex items-center justify-center text-destructive hover:text-destructive"
                    disabled={slides.length === 1}
                    onClick={() => {
                      setSlides(slides.filter((s) => s.id !== slide.id));
                    }}
                  >
                    X
                  </Button>
                </div>
              </div>

              <div className="grid md:grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs">
                    Arquivo de imagem do slide (opcional se usar URL)
                  </Label>
                  <Input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      const copy = [...slides];
                      copy[idx].file = file;
                      setSlides(copy);
                    }}
                  />
                  <Label className="text-xs mt-2 block">URL externa da imagem (opcional)</Label>
                  <Input
                    type="url"
                    value={slide.image_url}
                    onChange={(e) => {
                      const copy = [...slides];
                      copy[idx].image_url = e.target.value;
                      if (e.target.value) copy[idx].file = null;
                      setSlides(copy);
                    }}
                    placeholder="https://seu-hospedador.com/slide.jpg"
                  />
                  {slide.image_url && !slide.file && (
                    <div className="mt-1 flex items-center gap-2">
                      <img src={slide.image_url} className="h-10 w-10 object-cover rounded" />
                      <span className="text-[10px] text-muted-foreground truncate max-w-[200px]">
                        Imagem do slide
                      </span>
                    </div>
                  )}
                </div>
                <div>
                  <Label className="text-xs">Áudio Narração (Opcional)</Label>
                  <Input
                    type="file"
                    accept="audio/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      const copy = [...slides];
                      copy[idx].audioFile = file;
                      setSlides(copy);
                    }}
                  />
                  {slide.audio_url && !slide.audioFile && (
                    <div className="mt-1">
                      <button
                        type="button"
                        onClick={() => {
                          const a = new Audio(slide.audio_url);
                          a.play().catch(() => {});
                        }}
                        className="text-[10px] text-primary hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        🔊 Ouvir áudio salvo
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <Label className="text-xs">Texto de Narração / Legenda</Label>
                    {slide.text && (
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof window !== "undefined") {
                            window.speechSynthesis.cancel();
                            const u = new SpeechSynthesisUtterance(slide.text);
                            u.lang = "pt-BR";
                            u.rate = 1.05;
                            window.speechSynthesis.speak(u);
                          }
                        }}
                        className="text-xs text-primary hover:text-primary-glow flex items-center gap-1 cursor-pointer"
                        title="Ouvir teste de voz"
                      >
                        <Volume2 className="h-3.5 w-3.5" /> Ouvir teste
                      </button>
                    )}
                  </div>
                  <Textarea
                    rows={1}
                    placeholder="Digite o texto que será narrado..."
                    value={slide.text}
                    onChange={(e) => {
                      const copy = [...slides];
                      copy[idx].text = e.target.value;
                      setSlides(copy);
                    }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-3">
        {/* Capa automática do vídeo — ligada por padrão */}
        {capaAuto && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">🖼️ Capa automática do vídeo</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  É a própria imagem do vídeo, buscada sozinha. Desligue o switch para usar outra capa.
                </p>
              </div>
              <Switch
                checked={capaAutoAtiva}
                onCheckedChange={(v) => {
                  setCapaAutoAtiva(v);
                  if (v) {
                    setCoverFile(null);
                    if (coverInputRef.current) coverInputRef.current.value = "";
                  }
                }}
              />
            </div>
            {capaAutoAtiva && (
              <div className="relative aspect-video rounded-lg overflow-hidden border border-border/40 bg-background/60">
                <img
                  src={capaAuto}
                  alt="Capa automática do vídeo"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    const el = e.currentTarget;
                    el.style.display = "none";
                    const fb = el.parentElement?.querySelector("[data-capa-fb]") as HTMLElement | null;
                    if (fb) fb.style.display = "flex";
                  }}
                />
                <span
                  data-capa-fb
                  style={{ display: "none" }}
                  className="absolute inset-0 items-center justify-center p-3 text-center text-[11px] text-muted-foreground"
                >
                  Não deu para carregar a capa automática. Desligue o switch acima e escolha uma imagem.
                </span>
                <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">
                  capa automática
                </span>
              </div>
            )}
          </div>
        )}

        <FileDrop
          label={capaAuto ? "Capa personalizada (opcional)" : "Capa (imagem — opcional)"}
          hint={
            capaAuto && capaAutoAtiva
              ? "A capa automática está ligada — escolha um arquivo só se quiser trocar (isso desliga a automática)."
              : "Imagem de capa do item. Se o objetivo é subir o PDF, use o campo “Arquivo PDF” lá em cima."
          }
          accept="image/*"
          file={coverFile}
          inputRef={coverInputRef}
          onPick={onCoverPick}
        />
        {coverUrl && !coverFile && !capaAutoAtiva && (
          <p className="text-xs text-muted-foreground mt-1">Capa atual definida.</p>
        )}

        <details className="mt-1">
          <summary className="text-[11px] text-muted-foreground cursor-pointer hover:text-foreground">
            Usar capa por link de imagem (hospedada fora do Nexia)
          </summary>
          <Input
            type="url"
            className="mt-2"
            value={coverUrl}
            onChange={(e) => {
              setCoverUrl(e.target.value);
              if (e.target.value) {
                setCapaAutoAtiva(false);
                setCoverFile(null);
                if (coverInputRef.current) coverInputRef.current.value = "";
              }
            }}
            placeholder="https://seu-hospedador.com/capa.jpg"
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            A URL é salva diretamente; a imagem não é enviada nem ocupa espaço no armazenamento do Nexia.
          </p>
        </details>

        {/* Captura de frame só quando NÃO há capa automática e a URL é de arquivo de vídeo. */}
        {itemType === "video" && url && !capaAuto && !ehUrlTikTok(url) && (
          <div className="mt-3 space-y-2">
            <p className="text-xs text-muted-foreground">
              Se a URL for de um arquivo de vídeo direto, selecione um frame como capa.
              Para redes sociais, use o upload ou uma URL de imagem.
            </p>
            {(
              <>
                <div className="relative rounded-lg overflow-hidden border border-border/40">
                  <video
                    src={url}
                    controls
                    className="w-full h-auto max-h-48"
                    onLoadedMetadata={(e) => {
                      const video = e.currentTarget;
                      video.currentTime = 1;
                    }}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const video = document.querySelector('video[src="' + url + '"]') as HTMLVideoElement;
                    if (video) {
                      const canvas = document.createElement('canvas');
                      canvas.width = video.videoWidth;
                      canvas.height = video.videoHeight;
                      const ctx = canvas.getContext('2d');
                      if (ctx) {
                        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                        canvas.toBlob((blob) => {
                          if (blob) {
                            const file = new File([blob], 'frame-capa.jpg', { type: 'image/jpeg' });
                            setCoverFile(file);
                            setCoverUrl(URL.createObjectURL(blob));
                          }
                        }, 'image/jpeg', 0.9);
                      }
                    }
                  }}
                  className="w-full"
                >
                  📷 Capturar frame atual como capa
                </Button>
              </>
            )}
          </div>
        )}
        {itemType === "video" && url && !capaAuto && ehUrlTikTok(url) && (
          <p className="text-xs text-muted-foreground">
            Não foi possível obter a miniatura automaticamente. Você ainda pode escolher uma
            foto acima ou informar uma URL de capa hospedada fora do Nexia.
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 items-end">
        <div className="flex items-center gap-2">
          <Switch checked={isPaid} onCheckedChange={setIsPaid} id="paid" />
          <Label htmlFor="paid">Conteúdo pago</Label>
        </div>
        {isPaid && (
          <div>
            <Label>Preço (centavos)</Label>
            <Input type="number" value={priceCents} onChange={(e) => setPriceCents(e.target.value)} placeholder="ex: 1990 = R$ 19,90" />
          </div>
        )}
        <div className="flex items-center gap-2">
          <Switch checked={published} onCheckedChange={setPublished} id="pub" />
          <Label htmlFor="pub">Publicado</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch checked={narrated} onCheckedChange={setNarrated} id="narrated" />
          <Label htmlFor="narrated">Narrado por voz</Label>
        </div>
      </div>

      {/* Resumo do que será enviado — sempre visível acima do botão */}
      {(pdfFile || coverFile || (capaAuto && capaAutoAtiva)) && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-600 space-y-0.5">
          <p className="font-medium">✅ Pronto para enviar:</p>
          {pdfFile && (
            <p className="truncate">
              📄 {pdfFile.name} ({(pdfFile.size / 1024 / 1024).toFixed(2)} MB)
            </p>
          )}
          {coverFile && (
            <p className="truncate">
              🖼️ Capa: {coverFile.name} ({(coverFile.size / 1024 / 1024).toFixed(2)} MB)
            </p>
          )}
          {!coverFile && capaAuto && capaAutoAtiva && (
            <p className="truncate">🖼️ Capa automática do vídeo (buscada sozinha)</p>
          )}
        </div>
      )}

      <Button type="submit" disabled={saving} className="w-full">
        {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}
        {saving
          ? "Enviando…"
          : editing
            ? "Salvar alterações"
            : banner?.kind === "ok"
              ? "Postar outro"
              : "Postar"}
      </Button>
    </form>
  );
}

type RatingRow = {
  user_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  updated_at: string;
};

export function RatingsPanel() {
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");

  function withinDateRange(iso: string): boolean {
    if (!dateFrom && !dateTo) return true;
    const t = new Date(iso).getTime();
    if (dateFrom) {
      const from = new Date(dateFrom + "T00:00:00").getTime();
      if (t < from) return false;
    }
    if (dateTo) {
      const to = new Date(dateTo + "T23:59:59").getTime();
      if (t > to) return false;
    }
    return true;
  }

  const { data: ratings = [], isLoading } = useQuery({
    queryKey: ["admin", "ratings"],
    queryFn: async (): Promise<Array<RatingRow & { display_name: string | null; email: string | null }>> => {
      const { data: r, error } = await supabase
        .from("app_ratings")
        .select("user_id, rating, comment, created_at, updated_at")
        .order("updated_at", { ascending: false });
      if (error) throw error;
      const rows = (r ?? []) as RatingRow[];
      if (rows.length === 0) return [];
      const ids = rows.map((x) => x.user_id);
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name, email")
        .in("id", ids);
      const byId = new Map((profs ?? []).map((p) => [p.id, p]));
      return rows.map((row) => ({
        ...row,
        display_name: byId.get(row.user_id)?.display_name ?? null,
        email: byId.get(row.user_id)?.email ?? null,
      }));
    },
  });
  const [filter, setFilter] = useState<number | "all">("all");

  const dateFilteredRatings = ratings.filter((r) => withinDateRange(r.updated_at));
  const total = dateFilteredRatings.length;
  const avg = total > 0 ? dateFilteredRatings.reduce((s, r) => s + r.rating, 0) / total : 0;
  const dist = [5, 4, 3, 2, 1].map((n) => ({
    n,
    count: dateFilteredRatings.filter((r) => r.rating === n).length,
  }));
  const filtered =
    filter === "all" ? dateFilteredRatings : dateFilteredRatings.filter((r) => r.rating === filter);

  function exportXlsx() {
    const rows = filtered.map((r) => ({
      Nome: r.display_name ?? "",
      Email: r.email ?? "",
      Nota: r.rating,
      Comentário: r.comment ?? "",
      "Atualizado em": new Date(r.updated_at).toLocaleString("pt-BR"),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Avaliações");
    XLSX.writeFile(wb, `avaliacoes-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  if (isLoading) {
    return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  }

  return (
    <div className="space-y-4">
      <div className="glass rounded-2xl p-4 flex flex-wrap items-end gap-3">
        <div>
          <Label className="text-xs">De</Label>
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-40"
          />
        </div>
        <div>
          <Label className="text-xs">Até</Label>
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-40"
          />
        </div>
        {(dateFrom || dateTo) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setDateFrom("");
              setDateTo("");
            }}
          >
            Limpar filtro
          </Button>
        )}
        <p className="text-xs text-muted-foreground ml-auto">
          Filtro de data aplica em avaliações e contribuições.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="glass rounded-2xl p-4">
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Média geral</p>
          <p className="text-3xl font-display font-bold flex items-center gap-2 mt-1">
            {avg.toFixed(1)}
            <Star className="h-6 w-6 fill-warning text-warning" />
          </p>
          <p className="text-xs text-muted-foreground mt-1">{total} avaliação{total === 1 ? "" : "ões"}</p>
        </div>
        <div className="glass rounded-2xl p-4 md:col-span-2">
          <p className="text-xs text-muted-foreground uppercase tracking-wider mb-2">Distribuição</p>
          <div className="space-y-1.5">
            {dist.map((d) => {
              const pct = total > 0 ? (d.count / total) * 100 : 0;
              return (
                <div key={d.n} className="flex items-center gap-2 text-xs">
                  <span className="w-8 text-right font-semibold">{d.n}★</span>
                  <div className="flex-1 h-2 rounded-full bg-secondary overflow-hidden">
                    <div className="h-full bg-warning" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="w-8 text-muted-foreground">{d.count}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="glass rounded-2xl p-4">
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Select value={String(filter)} onValueChange={(v) => setFilter(v === "all" ? "all" : Number(v))}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as notas</SelectItem>
                {[5, 4, 3, 2, 1].map((n) => (
                  <SelectItem key={n} value={String(n)}>{n} estrela{n > 1 ? "s" : ""}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">{filtered.length} resultado{filtered.length === 1 ? "" : "s"}</span>
          </div>
          <Button size="sm" variant="outline" onClick={exportXlsx} disabled={filtered.length === 0}>
            <Download className="h-4 w-4 mr-2" /> Exportar Excel
          </Button>
        </div>

        <div className="space-y-2">
          {filtered.map((r) => (
            <div key={r.user_id} className="p-3 rounded-xl bg-background/50 border border-border/40">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">{r.display_name ?? "Sem nome"}</p>
                  <p className="text-xs text-muted-foreground truncate">{r.email ?? "—"}</p>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} className={`h-4 w-4 ${n <= r.rating ? "fill-warning text-warning" : "text-muted-foreground/30"}`} />
                  ))}
                </div>
              </div>
              {r.comment && (
                <p className="mt-2 text-sm text-foreground/90 whitespace-pre-wrap">{r.comment}</p>
              )}
              <p className="mt-2 text-[10px] uppercase tracking-wider text-muted-foreground">
                {new Date(r.updated_at).toLocaleString("pt-BR")}
              </p>
            </div>
          ))}
          {filtered.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-6">Nenhuma avaliação ainda.</p>
          )}
        </div>
      </div>

      <ContributionsPanel dateFrom={dateFrom} dateTo={dateTo} />
    </div>
  );
}

type ContributionRow = {
  id: string;
  user_id: string;
  clicked_at: string;
};

function ContributionsPanel({ dateFrom, dateTo }: { dateFrom: string; dateTo: string }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);

  const { data: clicks = [], isLoading } = useQuery({
    queryKey: ["admin", "contribution_clicks"],
    queryFn: async (): Promise<Array<ContributionRow & { display_name: string | null; email: string | null }>> => {
      const { data: rows, error } = await supabase
        .from("contribution_clicks")
        .select("id, user_id, clicked_at")
        .order("clicked_at", { ascending: false });
      if (error) throw error;
      const list = (rows ?? []) as ContributionRow[];
      if (list.length === 0) return [];
      const ids = Array.from(new Set(list.map((r) => r.user_id)));
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name, email")
        .in("id", ids);
      const byId = new Map((profs ?? []).map((p) => [p.id, p]));
      return list.map((row) => ({
        ...row,
        display_name: byId.get(row.user_id)?.display_name ?? null,
        email: byId.get(row.user_id)?.email ?? null,
      }));
    },
  });

  function within(iso: string): boolean {
    if (!dateFrom && !dateTo) return true;
    const t = new Date(iso).getTime();
    if (dateFrom && t < new Date(dateFrom + "T00:00:00").getTime()) return false;
    if (dateTo && t > new Date(dateTo + "T23:59:59").getTime()) return false;
    return true;
  }

  const filtered = clicks.filter((c) => within(c.clicked_at));
  const total = filtered.length;
  const now = Date.now();
  const last7 = filtered.filter(
    (c) => now - new Date(c.clicked_at).getTime() < 1000 * 60 * 60 * 24 * 7,
  ).length;
  const uniqueUsers = new Set(filtered.map((c) => c.user_id)).size;

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  function exportXlsx() {
    const rows = filtered.map((c) => ({
      Nome: c.display_name ?? "",
      Email: c.email ?? "",
      "Data do clique": new Date(c.clicked_at).toLocaleString("pt-BR"),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Contribuições");
    XLSX.writeFile(wb, `contribuicoes-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return (
    <div className="glass rounded-2xl p-4 space-y-4">
      <div className="flex items-center gap-2">
        <Heart className="h-4 w-4 text-pink-500" />
        <h2 className="font-display font-bold">Histórico de Cliques em Contribuição</h2>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-xl p-3 bg-background/50 border border-border/40">
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Total de cliques</p>
          <p className="text-2xl font-display font-bold mt-1">{total}</p>
        </div>
        <div className="rounded-xl p-3 bg-background/50 border border-border/40">
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Últimos 7 dias</p>
          <p className="text-2xl font-display font-bold mt-1">{last7}</p>
        </div>
        <div className="rounded-xl p-3 bg-background/50 border border-border/40">
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Usuários únicos</p>
          <p className="text-2xl font-display font-bold mt-1">{uniqueUsers}</p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Label className="text-xs">Por página</Label>
          <select
            value={pageSize}
            onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
            className="flex h-9 rounded-md border border-input bg-transparent px-2 py-1 text-sm"
          >
            {PAGE_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <Button size="sm" variant="outline" onClick={exportXlsx} disabled={filtered.length === 0}>
          <Download className="h-4 w-4 mr-2" /> Exportar Excel
        </Button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border/40">
        <table className="w-full text-sm">
          <thead className="bg-background/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="text-left px-3 py-2">Nome</th>
              <th className="text-left px-3 py-2">E-mail</th>
              <th className="text-left px-3 py-2">Data / Hora do clique</th>
            </tr>
          </thead>
          <tbody>
            {paginated.map((c) => (
              <tr key={c.id} className="border-t border-border/30">
                <td className="px-3 py-2">{c.display_name ?? "—"}</td>
                <td className="px-3 py-2">{c.email ?? "—"}</td>
                <td className="px-3 py-2 whitespace-nowrap">{new Date(c.clicked_at).toLocaleString("pt-BR")}</td>
              </tr>
            ))}
            {!isLoading && filtered.length === 0 && (
              <tr><td colSpan={3} className="text-center text-muted-foreground py-6">Nenhum clique registrado ainda.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {filtered.length > 0 && (
        <div className="flex items-center justify-between gap-3 text-sm">
          <div className="text-muted-foreground">Página {safePage} de {totalPages}</div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={safePage <= 1}>
              Anterior
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={safePage >= totalPages}>
              Próxima
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function VideoTutorialsPanel() {
  const qc = useQueryClient();
  const [videos, setVideos] = useState<VideoTutorial[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<VideoTutorial | null>(null);
  const [showForm, setShowForm] = useState(false);
  
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [url, setUrl] = useState("");
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [module, setModule] = useState<"hub" | "psicotecnico" | "teorico" | "direcao">("hub");

  useEffect(() => {
    loadVideos();
  }, []);

  async function loadVideos() {
    setLoading(true);
    const data = await fetchVideoTutorials();
    setVideos(data.sort((a, b) => a.sort_order - b.sort_order));
    setLoading(false);
  }

  function resetForm() {
    setTitle("");
    setDescription("");
    setUrl("");
    setThumbnailUrl("");
    setModule("hub");
    setEditing(null);
    setShowForm(false);
  }

  function startEdit(video: VideoTutorial) {
    setEditing(video);
    setTitle(video.title);
    setDescription(video.description);
    setUrl(video.url);
    setThumbnailUrl(video.thumbnail_url);
    setModule(video.module);
    setShowForm(true);
  }

  async function handleSave() {
    if (!title || !url) {
      toast.error("Título e URL são obrigatórios");
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await updateVideoTutorial(editing.id, {
          title,
          description,
          url,
          thumbnail_url: thumbnailUrl,
          module,
        });
        toast.success("Vídeo atualizado!");
      } else {
        await addVideoTutorial({
          title,
          description,
          url,
          thumbnail_url: thumbnailUrl,
          module,
          sort_order: videos.length,
        });
        toast.success("Vídeo adicionado!");
      }
      resetForm();
      await loadVideos();
      qc.invalidateQueries({ queryKey: ["video-tutorials"] });
    } catch (error) {
      toast.error("Erro ao salvar vídeo");
    }
    setSaving(false);
  }

  async function handleDelete(id: string) {
    if (!confirm("Apagar este vídeo?")) return;
    
    try {
      await deleteVideoTutorial(id);
      toast.success("Vídeo apagado!");
      await loadVideos();
      qc.invalidateQueries({ queryKey: ["video-tutorials"] });
    } catch (error) {
      toast.error("Erro ao apagar vídeo");
    }
  }

  async function handleMove(id: string, direction: "up" | "down") {
    const index = videos.findIndex((v) => v.id === id);
    if (index === -1) return;
    
    const newIndex = direction === "up" ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= videos.length) return;
    
    const newVideos = [...videos];
    [newVideos[index], newVideos[newIndex]] = [newVideos[newIndex], newVideos[index]];
    
    const orderedIds = newVideos.map((v) => v.id);
    const { reorderVideoTutorials } = await import("@/lib/video-tutorials");
    await reorderVideoTutorials(orderedIds);
    setVideos(newVideos);
  }

  const moduleLabels = {
    hub: "Início",
    psicotecnico: "Psicotécnico",
    teorico: "Teórico",
    direcao: "Prático",
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-display font-bold flex items-center gap-2">
            <Video className="h-5 w-5 text-primary" />
            Vídeos Tutoriais
          </h2>
          <p className="text-sm text-muted-foreground">
            Gerencie os vídeos que aparecem na página inicial
          </p>
        </div>
        <Button 
          onClick={() => setShowForm(true)}
          className="gradient-primary"
        >
          <Video className="h-4 w-4 mr-2" /> Adicionar Vídeo
        </Button>
      </div>

      {/* Form Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar Vídeo" : "Adicionar Vídeo"}</DialogTitle>
            <DialogDescription>
              Adicione um vídeo do YouTube ou outra plataforma
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Título *</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Como funciona o sistema"
              />
            </div>
            
            <div className="space-y-2">
              <Label>Descrição</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Breve descrição do vídeo"
                rows={2}
              />
            </div>
            
            <div className="space-y-2">
              <Label>URL do Vídeo *</Label>
              <Input
                value={url}
                onChange={(e) => {
                  const newUrl = e.target.value;
                  setUrl(newUrl);
                  // Auto-fetch thumbnail for YouTube URLs
                  const ytMatch = newUrl.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
                  if (ytMatch && !thumbnailUrl) {
                    setThumbnailUrl(`https://img.youtube.com/vi/${ytMatch[1]}/maxresdefault.jpg`);
                  }
                }}
                placeholder="https://www.youtube.com/watch?v=... ou https://www.tiktok.com/..."
              />
              <p className="text-xs text-muted-foreground">
                YouTube (busca capa automática), TikTok, Instagram, Facebook ou qualquer URL de vídeo.
              </p>
            </div>
            
            <div className="space-y-2">
              <Label>URL da Thumbnail (opcional)</Label>
              <Input
                value={thumbnailUrl}
                onChange={(e) => setThumbnailUrl(e.target.value)}
                placeholder="Buscada automaticamente do YouTube"
              />
              {thumbnailUrl && (
                <div className="mt-2 rounded-lg overflow-hidden border border-border/40 w-full h-24">
                  <img src={thumbnailUrl} alt="Prévia da capa" className="w-full h-full object-cover" />
                </div>
              )}
            </div>
            
            <div className="space-y-2">
              <Label>Módulo</Label>
              <Select value={module} onValueChange={(v) => setModule(v as any)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="hub">Início</SelectItem>
                  <SelectItem value="psicotecnico">Psicotécnico</SelectItem>
                  <SelectItem value="teorico">Teórico</SelectItem>
                  <SelectItem value="direcao">Prático</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          
          <DialogFooter>
            <Button variant="outline" onClick={resetForm}>
              Cancelar
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              {editing ? "Salvar" : "Adicionar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Videos List */}
      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : videos.length === 0 ? (
        <div className="glass rounded-2xl p-8 text-center">
          <Video className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">
            Nenhum vídeo cadastrado. Clique em "Adicionar Vídeo" para começar.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {videos.map((video, index) => (
            <div
              key={video.id}
              className="glass rounded-xl p-4 flex items-center gap-4"
            >
              <div className="w-32 h-20 rounded-lg overflow-hidden bg-background/50 shrink-0">
                {video.thumbnail_url ? (
                  <img 
                    src={video.thumbnail_url} 
                    alt={video.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Play className="h-8 w-8 text-muted-foreground" />
                  </div>
                )}
              </div>
              
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold truncate">{video.title}</h3>
                <p className="text-xs text-muted-foreground truncate">
                  {video.description || "Sem descrição"}
                </p>
                <div className="flex items-center gap-2 mt-1">
                  <Badge variant="outline" className="text-xs">
                    {moduleLabels[video.module]}
                  </Badge>
                </div>
              </div>
              
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleMove(video.id, "up")}
                  disabled={index === 0}
                >
                  <ChevronUp className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleMove(video.id, "down")}
                  disabled={index === videos.length - 1}
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => startEdit(video)}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDelete(video.id)}
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export interface ViperSession {
  id: string;
  name: string;
  number: string;
  status?: string;
}

/** Seletor do número que dispara (sessão conectada) + busca oficial na API. */
function SessionPicker({
  value,
  onChange,
  sessions,
  loading,
  onSearch,
  canSearch,
}: {
  value: string;
  onChange: (v: string) => void;
  sessions: ViperSession[];
  loading: boolean;
  onSearch: () => void;
  canSearch: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs font-semibold">Número que vai disparar</Label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onSearch}
          disabled={loading || !canSearch}
        >
          {loading && <Loader2 className="h-3 w-3 mr-1 animate-spin" />}
          Buscar números conectados
        </Button>
      </div>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="flex-1">
          <SelectValue placeholder="Selecione a sessão (número conectado)" />
        </SelectTrigger>
        <SelectContent>
          {sessions.length === 0 ? (
            <SelectItem value="__none" disabled>
              Clique em "Buscar números conectados"
            </SelectItem>
          ) : (
            sessions.map((inst) => (
              <SelectItem key={inst.id} value={inst.number || inst.id}>
                {inst.number}
                {inst.status ? ` • ${inst.status}` : ""}
              </SelectItem>
            ))
          )}
        </SelectContent>
      </Select>
    </div>
  );
}

export function SettingsPanel() {
  const qc = useQueryClient();
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const busy = savingKey !== null;
  const [groupLink, setGroupLink] = useState("");
  const [supportLink, setSupportLink] = useState("");
  const [tiktokLink, setTiktokLink] = useState("");
  const [showPopup, setShowPopup] = useState(true);
  const [showTiktokPopup, setShowTiktokPopup] = useState(true);
  const [whatsappCover, setWhatsappCover] = useState("");
  const [tiktokCover, setTiktokCover] = useState("");
  const [showButton, setShowButton] = useState(true);
  const [freeTrialEnabled, setFreeTrialEnabled] = useState(true);
  const [freeTrialQuestions, setFreeTrialQuestions] = useState(7);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // ViperConnect / Uno API
  const [vApiUrl, setVApiUrl] = useState("");
  const [vToken, setVToken] = useState("");
  const [showVToken, setShowVToken] = useState(false);
  const [vInstance, setVInstance] = useState("");
  const [vWelcomeEnabled, setVWelcomeEnabled] = useState(true);
  const [vWelcomeMessage, setVWelcomeMessage] = useState(
    "Olá {nome}! Seja muito bem-vindo(a) à CNH Fora da Caixinha. Seu acesso já está liberado! 🚀"
  );
  const [vWelcomeMedia, setVWelcomeMedia] = useState("");
  // Mensagem final da boas-vindas com os dados de acesso (usuário) do aluno
  const [vAccessEnabled, setVAccessEnabled] = useState(true);
  const [vAccessMessage, setVAccessMessage] = useState(WELCOME_ACCESS_DEFAULT);
  // Templates de mensagens automáticas WhatsApp (liga/desliga + texto + mídia)
  const [waTpl, setWaTpl] = useState<Record<WaTemplateKey, { enabled: boolean; message: string; media_url: string; delay_sec: number }>>({
    reset: { enabled: true, message: "", media_url: "", delay_sec: 3 },
    reminder: { enabled: false, message: "", media_url: "", delay_sec: 3 },
    billing: { enabled: false, message: "", media_url: "", delay_sec: 3 },
    abandoned: { enabled: false, message: "", media_url: "", delay_sec: 3 },
  });
  const [waHours, setWaHours] = useState("48");
  // Envio manual de senha (busca de cliente + disparo)
  const [manualQ, setManualQ] = useState("");
  const [manualResults, setManualResults] = useState<Array<{ id: string; display_name: string | null; email: string | null; cpf: string | null; phone: string | null }>>([]);
  const [manualSearching, setManualSearching] = useState(false);
  const [manualSearchError, setManualSearchError] = useState<string | null>(null);
  const [manualSelected, setManualSelected] = useState<{ id: string; display_name: string | null; email: string | null; cpf: string | null; phone: string | null } | null>(null);
  const [manualSending, setManualSending] = useState(false);
  // Confirmação visível do último envio (nome + canal + hora)
  const [manualSent, setManualSent] = useState<{ name: string; channel: string; at: string } | null>(null);
  // Erro visível do último envio (não some como o toast)
  const [manualError, setManualError] = useState<string | null>(null);
  // Cartão com mensagem em edição (só um por vez); demais exibem o texto fixo em cinza
  const [editingTpl, setEditingTpl] = useState<WaTemplateKey | null>(null);
  // Boas-vindas em edição (fecha qualquer cartão e vice-versa — mesma lista de caixas)
  const [editingWelcome, setEditingWelcome] = useState(false);
  // Caixas de mensagem do cartão em edição (uma caixa = um disparo)
  const [editParts, setEditParts] = useState<string[]>([]);
  const updateParts = (k: WaTemplateKey, parts: string[]) => {
    const normalized = parts.length ? parts : [""];
    setEditParts(normalized);
    // Salva a lista explícita de caixas (quebra de linha NÃO divide mais nada)
    setWa(k, { message: JSON.stringify(normalized) });
  };
  const WELCOME_DEFAULT =
    "Olá {nome}! Seja muito bem-vindo(a) à CNH Fora da Caixinha. Seu acesso já está liberado! 🚀";
  const updateWelcomeParts = (parts: string[]) => {
    const normalized = parts.length ? parts : [""];
    setEditParts(normalized);
    setVWelcomeMessage(JSON.stringify(normalized));
  };
  const setWa = (k: WaTemplateKey, patch: Partial<{ enabled: boolean; message: string; media_url: string; delay_sec: number }>) =>
    setWaTpl((p) => ({ ...p, [k]: { ...p[k], ...patch } }));
  const [viperInstances, setViperInstances] = useState<Array<{ id: string; name: string; number: string; status?: string }>>([]);
  const [loadingViperInstances, setLoadingViperInstances] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookEnabled, setWebhookEnabled] = useState(true);
  const [testPhone, setTestPhone] = useState("");
  const [testName, setTestName] = useState("");
  const [testEmail, setTestEmail] = useState("");
  // Telefone de teste por template (cada cartão testa no seu número)
  const [waTestPhone, setWaTestPhone] = useState<Record<WaTemplateKey, string>>({
    reset: "",
    reminder: "",
    billing: "",
    abandoned: "",
  });
  // Qual teste está em andamento ("welcome" ou `wa-<template>`) — spinner só no botão certo
  const [testingKey, setTestingKey] = useState<string | null>(null);

  // Busca as sessões/números conectados na API oficial (GET /sessions).
  // Roda no servidor: o token nunca trafega no navegador além do que você digitou.
  const listViperSessionsFn = useServerFn(listViperSessions);

  async function fetchViperInstances() {
    if (!vApiUrl || !vToken) return;
    setLoadingViperInstances(true);
    try {
      const sessions = await listViperSessionsFn({ data: { apiUrl: vApiUrl, token: vToken } });
      const formatted = (sessions as Array<{ number: string; status?: string }>).map((s) => ({
        id: s.number,
        name: s.number,
        number: s.number,
        status: s.status,
      }));
      setViperInstances(formatted.filter((i) => i.id));
      if (formatted.length === 0) {
        toast.warning("Nenhuma sessão encontrada na API. Confira se há número conectado.");
      } else {
        toast.success(`${formatted.length} sessão(ões) encontrada(s)! Escolha o número.`);
      }
    } catch (error) {
      console.error("Erro ao buscar sessões da ViperConnect:", error);
      toast.error(error instanceof Error ? error.message : "Não foi possível buscar as sessões da ViperConnect.");
    } finally {
      setLoadingViperInstances(false);
    }
  }

  // Dispara a busca automaticamente quando URL e Token estiverem preenchidos.
  useEffect(() => {
    if (vApiUrl && vToken && vToken.length > 5) {
      fetchViperInstances();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vApiUrl, vToken]);

  // Cartão de mensagem reutilizável (seção do reset + demais templates).
  // Todo o estado é do painel (closure) — sem hooks aqui dentro.
  const renderTemplateCard = (k: WaTemplateKey) => (
    <div key={k} className="rounded-xl border border-border/40 p-3 space-y-2 bg-background/20">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold">{WA_TEMPLATE_META[k].title}</p>
          <p className="text-[11px] text-muted-foreground">{WA_TEMPLATE_META[k].description}</p>
        </div>
        {k !== "reset" && (
          <Switch checked={waTpl[k].enabled} onCheckedChange={(v) => setWa(k, { enabled: v })} />
        )}
      </div>
      {editingTpl === k ? (
        <>
          {editParts.map((part, idx) => (
            <div key={idx} className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-muted-foreground">Mensagem {idx + 1}</span>
                {editParts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => updateParts(k, editParts.filter((_, i) => i !== idx))}
                    title="Remover esta mensagem"
                    className="inline-flex items-center justify-center h-6 w-6 rounded-md text-muted-foreground hover:text-destructive hover:bg-background/60 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <Textarea
                value={part}
                onChange={(e) => updateParts(k, editParts.map((p, i) => (i === idx ? e.target.value : p)))}
                rows={2}
                placeholder={idx === 0 ? "Ex.: Oi, tudo bem? 👋" : "Ex.: Boa tarde! ..."}
                className="flex-1 text-xs"
              />
            </div>
          ))}
          <button
            type="button"
            onClick={() => updateParts(k, [...editParts, ""])}
            className="text-[11px] text-primary hover:underline cursor-pointer self-start"
          >
            + Adicionar mensagem
          </button>
          {k !== "reset" && (
            <Input
              value={waTpl[k].media_url}
              onChange={(e) => setWa(k, { media_url: e.target.value })}
              placeholder="URL de imagem/figurinha (opcional — vai na 1ª mensagem)"
              className="flex-1 text-xs"
            />
          )}
        </>
      ) : (
        // Texto pré-definido do sistema (cinza, só leitura)
        <div className="rounded-md bg-muted/40 border border-border/30 px-3 py-2 text-xs text-muted-foreground whitespace-pre-wrap">
          {parseStoredMessage(waTpl[k].message || WA_DEFAULT_MESSAGES[k]).join("\n\n")}
        </div>
      )}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => {
            if (editingTpl === k) {
              setEditingTpl(null);
            } else {
              setEditingTpl(k);
              setEditingWelcome(false);
              setEditParts(parseStoredMessage(waTpl[k].message || WA_DEFAULT_MESSAGES[k]));
            }
          }}
          className="text-[11px] text-primary hover:underline cursor-pointer"
        >
          {editingTpl === k ? "Cancelar edição" : "✏️ Editar mensagem"}
        </button>
      </div>
      {k === "abandoned" && (
        <div className="flex items-center gap-2">
          <Label className="text-xs font-semibold shrink-0">Cobrar após (horas)</Label>
          <Input
            type="number"
            min={1}
            value={waHours}
            onChange={(e) => setWaHours(e.target.value)}
            className="w-24 text-xs"
          />
          <p className="text-[11px] text-muted-foreground">Só contas recentes (até +48h do prazo). Conta antiga nunca recebe.</p>
        </div>
      )}
      <div className="flex items-center gap-2">
        <Label className="text-xs font-semibold shrink-0">Intervalo entre partes (seg)</Label>
        <Input
          type="number"
          min={0}
          max={60}
          value={waTpl[k].delay_sec}
          onChange={(e) => setWa(k, { delay_sec: Math.max(0, parseInt(e.target.value || "0", 10) || 0) })}
          className="w-20 text-xs"
        />
        <p className="text-[11px] text-muted-foreground">Cada caixa acima = uma mensagem enviada em sequência.</p>
      </div>
      {/* Número que dispara: o da Conexão acima (bloco separado) */}
      <div className="flex justify-end gap-2 items-center">
        {k === "reset" && (
          <label className="flex items-center gap-2 text-xs font-semibold mr-auto cursor-pointer">
            <Switch checked={waTpl.reset.enabled} onCheckedChange={(v) => setWa("reset", { enabled: v })} />
            Envio ativo
          </label>
        )}
        <Button size="sm" onClick={() => { setEditingTpl(null); saveTemplate(k); }} disabled={busy}>
          {savingKey === `wa-${k}` ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
          Salvar mensagem
        </Button>
      </div>
      <div className="flex gap-2">
        <Input
          value={waTestPhone[k]}
          onChange={(e) => setWaTestPhone((p) => ({ ...p, [k]: e.target.value.replace(/[^\d]/g, "").slice(0, 13) }))}
          placeholder="Seu número p/ testar (ex.: 5531991777947)"
          className="flex-1 text-xs"
        />
        <Button variant="outline" size="sm" onClick={() => handleTestWa(k)} disabled={testingKey !== null} className="shrink-0">
          {testingKey === `wa-${k}` ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
          Enviar teste
        </Button>
      </div>
      {k === "reset" && (
        <>
          <div className="space-y-2 pt-1">
            <Label className="text-xs font-semibold">Buscar aluno (e-mail, CPF, telefone ou nome)</Label>
            <div className="relative">
              <Input
                value={manualQ}
                onChange={(e) => { setManualQ(e.target.value); setManualSent(null); setManualSearchError(null); setManualError(null); }}
                placeholder="Ex.: a aluna pediu reset — digite para buscar…"
                className="flex-1 text-xs"
              />
              {manualSearching && (
                <Loader2 className="h-4 w-4 animate-spin absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              )}
              {manualResults.length > 0 && (
                <div className="absolute z-20 mt-1 w-full rounded-xl border border-border/40 bg-card shadow-xl max-h-56 overflow-auto">
                  {manualResults.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setManualSelected(r);
                        setManualResults([]);
                        setManualSent(null);
                        setManualSearchError(null);
                        setManualError(null);
                        setManualQ("");
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-accent/40 border-b border-border/20 last:border-0 cursor-pointer"
                    >
                      <p className="text-xs font-semibold">{r.display_name ?? "Sem nome"}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {[r.email, r.cpf, r.phone].filter(Boolean).join(" • ") || "sem dados"}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {manualSearchError ? (
              <p className="text-[11px] text-destructive">⚠️ {manualSearchError}</p>
            ) : !manualSearching && manualQ.trim().length >= 2 && manualResults.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">Nenhum aluno encontrado para essa busca.</p>
            ) : (
              <p className="text-[11px] text-muted-foreground">Digite 2+ letras e <strong>clique no aluno</strong> para liberar o botão de envio.</p>
            )}
          </div>
          {manualSelected && (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold truncate">{manualSelected.display_name ?? manualSelected.email}</p>
                <p className="text-[11px] text-muted-foreground truncate">
                  E-mail: <strong className="text-foreground">{manualSelected.email ?? "—"}</strong>
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Vai receber em: <strong className="text-foreground">{manualSelected.phone ?? "sem WhatsApp cadastrado"}</strong>
                </p>
              </div>
              <Button onClick={handleManualSend} disabled={manualSending || !manualSelected.phone} size="sm" className="shrink-0">
                {manualSending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                Gerar e Enviar Senha
              </Button>
              <button
                type="button"
                onClick={() => setManualSelected(null)}
                title="Trocar de aluno"
                className="shrink-0 inline-flex items-center justify-center h-8 w-8 rounded-md text-muted-foreground hover:text-destructive hover:bg-background/80 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          {manualError && (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 flex items-start gap-2">
              <p className="text-xs flex-1">
                ⚠️ <strong>Não foi enviado:</strong> {manualError}
              </p>
              <button
                type="button"
                onClick={() => setManualError(null)}
                title="Dispensar"
                className="shrink-0 inline-flex items-center justify-center h-6 w-6 rounded-md text-muted-foreground hover:text-foreground hover:bg-background/60 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {manualSent && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-start gap-2">
              <p className="text-xs flex-1">
                ✅ <strong>Enviado com sucesso!</strong> Senha temporária para <strong>{manualSent.name}</strong> via {manualSent.channel} às {manualSent.at}.
              </p>
              <button
                type="button"
                onClick={() => setManualSent(null)}
                title="Dispensar"
                className="shrink-0 inline-flex items-center justify-center h-6 w-6 rounded-md text-muted-foreground hover:text-foreground hover:bg-background/60 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );

  useQuery({
    queryKey: ["admin", "settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("app_settings").select("key, value");
      if (error) {
        setLoadError(error.message);
        throw error;
      }
      const map = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
      setGroupLink(map.whatsapp_group_link ?? "");
      setSupportLink(map.whatsapp_support_link ?? "https://wa.link/6sc2qc");
      setTiktokLink(map.tiktok_group_link ?? "");
      setShowPopup(map.show_group_popup !== "false");
      setShowTiktokPopup(map.show_tiktok_popup !== "false");
      setWhatsappCover(map.whatsapp_group_cover ?? "");
      setTiktokCover(map.tiktok_group_cover ?? "");
      setShowButton(map.show_whatsapp_button !== "false");
      setFreeTrialEnabled(map.free_trial_enabled !== "false");
      setFreeTrialQuestions(map.free_trial_questions ? parseInt(map.free_trial_questions, 10) : 7);

      // Configurações sensíveis da ViperConnect (somente admin)
      const { data: vData, error: vError } = await supabase
        .from("system_settings")
        .select("key, value")
        .in("key", [
          "viperconnect_api_url",
          "viperconnect_token",
          "viperconnect_instance_id",
          "viperconnect_welcome_enabled",
          "viperconnect_welcome_message",
          "viperconnect_welcome_media_url",
          "viperconnect_welcome_access_enabled",
          "viperconnect_welcome_access_message",
          "wa_reset_enabled",
          "wa_reset_message",
          "wa_reset_media_url",
          "wa_reset_delay_sec",
          "wa_reminder_enabled",
          "wa_reminder_message",
          "wa_reminder_media_url",
          "wa_reminder_delay_sec",
          "wa_billing_enabled",
          "wa_billing_message",
          "wa_billing_media_url",
          "wa_billing_delay_sec",
          "wa_abandoned_enabled",
          "wa_abandoned_message",
          "wa_abandoned_media_url",
          "wa_abandoned_hours",
          "wa_abandoned_delay_sec",
          "global_webhook_url",
          "global_webhook_enabled",
        ]);
      if (vError) {
        // Tabela pode ainda não existir (404/PGRST116): não trava a tela,
        // apenas deixa os campos ViperConnect vazios com seus defaults.
        console.warn("Aviso ao carregar system_settings:", vError.message);
      }
      const vmap = Object.fromEntries((vData ?? []).map((r) => [r.key, r.value ?? ""]));
      setVApiUrl(vmap.viperconnect_api_url ?? "");
      setVToken(vmap.viperconnect_token ?? "");
      setVInstance(vmap.viperconnect_instance_id ?? "");
      setVWelcomeEnabled(vmap.viperconnect_welcome_enabled !== "false");
      setVWelcomeMessage(
        vmap.viperconnect_welcome_message ??
          "Olá {nome}! Seja muito bem-vindo(a) à CNH Fora da Caixinha. Seu acesso já está liberado! 🚀"
      );
      setVWelcomeMedia(vmap.viperconnect_welcome_media_url ?? "");
      // Nascem ligados (o serviço também usa default "true" se a chave não existir)
      setVAccessEnabled(vmap.viperconnect_welcome_access_enabled !== "false");
      setVAccessMessage(vmap.viperconnect_welcome_access_message || WELCOME_ACCESS_DEFAULT);

      // Templates de mensagens automáticas WhatsApp
      const waKeys: WaTemplateKey[] = ["reset", "reminder", "billing", "abandoned"];
      setWaTpl((p) => {
        const next = { ...p };
        for (const k of waKeys) {
          const delay = parseInt(vmap[`wa_${k}_delay_sec`] ?? "", 10);
          const raw = vmap[`wa_${k}_enabled`];
          next[k] = {
            enabled: k === "reset" ? raw !== "false" : raw === "true",
            message: vmap[`wa_${k}_message`] ?? "",
            media_url: vmap[`wa_${k}_media_url`] ?? "",
            delay_sec: Number.isFinite(delay) && delay >= 0 ? delay : 3,
          };
        }
        return next;
      });
      setWaHours(vmap.wa_abandoned_hours ?? "48");

      // Webhook global de eventos do sistema (somente admin)
      setWebhookUrl(vmap.global_webhook_url ?? "");
      setWebhookEnabled(vmap.global_webhook_enabled !== "false");

      setLoaded(true);
      return { map, vmap };
    },
  });

  const sendViperWelcomeFn = useServerFn(sendViperConnectWelcome);
  const sendWaTestFn = useServerFn(sendWaTest);
  const listGroupMissingFn = useServerFn(listPaidNotInGroup);
  const addUsersToGroupFn = useServerFn(addUsersToGroup);

  // Grupo "Mão na Roda": quem pagou nos últimos dias e ainda não entrou.
  type GroupMissing = { userId: string; name: string; phone: string; paidAt: string };
  const [groupDays, setGroupDays] = useState("3");
  const [groupMissing, setGroupMissing] = useState<{ totalPaid: number; inGroup: number; missing: GroupMissing[] } | null>(null);

  async function handleListGroupMissing() {
    const days = Math.min(30, Math.max(1, parseInt(groupDays || "3", 10) || 3));
    setTestingKey("group-list");
    try {
      const res = await listGroupMissingFn({ data: { days } });
      setGroupMissing(res);
      if (res.missing.length === 0) {
        toast.success(`Ninguém faltando: ${res.inGroup} de ${res.totalPaid} já estão no grupo.`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível listar o grupo.");
    } finally {
      setTestingKey(null);
    }
  }

  async function handleAddGroupMissing() {
    if (!groupMissing || groupMissing.missing.length === 0) return;
    setTestingKey("group-add");
    try {
      const res = await addUsersToGroupFn({ data: { userIds: groupMissing.missing.map((m) => m.userId) } });
      const byId = new Map(groupMissing.missing.map((m) => [m.userId, m]));
      const added = res.results.filter((r) => r.result === "added").length;
      const already = res.results.filter((r) => r.result === "already").length;
      const invited = res.results.filter((r) => r.result === "invite_sent").length;
      const failed = res.results.filter((r) => !["added", "already", "invite_sent"].includes(r.result));
      toast.success(`${added} adicionado(s)${already ? `, ${already} já estava(m)` : ""}${invited ? `, ${invited} receberam o link de convite` : ""}.`);
      if (failed.length > 0) {
        toast.error(`Não deu para ${failed.length}: ${failed.map((f) => byId.get(f.userId)?.name ?? f.userId).join(", ")}.`);
      }
      setGroupMissing({ ...groupMissing, missing: groupMissing.missing.filter((m) => failed.some((f) => f.userId === m.userId)), inGroup: groupMissing.inGroup + added + already + invited });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao adicionar ao grupo.");
    } finally {
      setTestingKey(null);
    }
  }

  // Busca de cliente com debounce (e-mail, CPF, telefone ou nome)
  useEffect(() => {
    if (manualQ.trim().length < 2) {
      setManualResults([]);
      return;
    }
    setManualSearching(true);
    const t = setTimeout(async () => {
      try {
        const ops = await import("@/lib/admin-operations.server");
        const res = await ops.searchProfilesAdmin({ data: { q: manualQ.trim() } });
        setManualResults(res ?? []);
        setManualSearchError(null);
      } catch (err) {
        setManualResults([]);
        setManualSearchError(err instanceof Error ? err.message : "Falha na busca.");
      } finally {
        setManualSearching(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [manualQ]);

  // Disparo manual: mesma lógica do reset automático, pelo número selecionado
  async function handleManualSend() {
    if (!manualSelected) return;
    if (!manualSelected.phone) {
      setManualError("Este aluno não tem WhatsApp cadastrado.");
      return;
    }
    if (!vInstance) {
      setManualError("Selecione acima o número que vai disparar.");
      return;
    }
    setManualSending(true);
    setManualError(null);
    setManualSent(null);
    try {
      const ops = await import("@/lib/admin-operations.server");
      const res = await ops.adminSendPasswordReset({
        data: { userId: manualSelected.id, sessionPhone: vInstance },
      });
      const sentName = manualSelected.display_name ?? manualSelected.email ?? "aluno";
      setManualSent({
        name: sentName,
        channel: res.channel === "whatsapp" ? "WhatsApp" : "e-mail",
        at: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      });
      toast.success(
        res.channel === "whatsapp"
          ? `Senha temporária enviada no WhatsApp de ${sentName}.`
          : `WhatsApp indisponível — senha enviada no e-mail de ${sentName}.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Falha ao enviar.";
      setManualError(msg);
      toast.error(msg);
    } finally {
      setManualSending(false);
    }
  }

  async function handleTestWa(template: WaTemplateKey) {
    const phone = (waTestPhone[template] || "").trim();
    if (!phone) {
      toast.error("Digite seu número abaixo para testar esta mensagem.");
      return;
    }
    setTestingKey(`wa-${template}`);
    try {
      await sendWaTestFn({ data: { template, phone, name: testName || "Teste" } });
      toast.success("Teste enviado! Verifique o WhatsApp.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao enviar teste");
    } finally {
      setTestingKey(null);
    }
  }

  async function handleTestWelcome() {
    if (!testPhone) {
      toast.error("Informe um número de telefone para o teste.");
      return;
    }
    setTestingKey("welcome");
    try {
      await sendViperWelcomeFn({
        data: { phone: testPhone, name: testName || "Teste", email: testEmail },
      });
      toast.success("Mensagem de teste enviada! Verifique o WhatsApp.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao enviar teste");
    } finally {
      setTestingKey(null);
    }
  }

  // Salvamento POR BLOCO: conexão (URL+token+instância) é fixa e salva uma
  // vez; cada mensagem é variável e tem seu próprio salvar.
  type KV = { key: string; value: string };

  async function upsertApp(pairs: KV[]) {
    for (const s of pairs) {
      const { error } = await supabase.from("app_settings").upsert(s, { onConflict: "key" });
      if (error) throw error;
    }
  }

  async function upsertSys(pairs: KV[]) {
    for (const s of pairs) {
      const { error } = await supabase.from("system_settings").upsert(s, { onConflict: "key" });
      if (error) console.warn(`Falha ao salvar system_settings (${s.key}):`, error.message);
    }
  }

  async function runSave(saveKey: string, fn: () => Promise<void>, okMsg: string) {
    if (savingKey) return;
    setSavingKey(saveKey);
    try {
      await fn();
      qc.invalidateQueries({ queryKey: ["admin", "settings"] });
      toast.success(okMsg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar");
    } finally {
      setSavingKey(null);
    }
  }

  // FIXO — conexão (URL + token; o número vai junto em cada salvar de mensagem)
  const saveConnection = () =>
    runSave("conn", () => upsertSys([
      { key: "viperconnect_api_url", value: vApiUrl },
      { key: "viperconnect_token", value: vToken },
    ]), "Conexão salva!");

  // VARIÁVEL — boas-vindas (leva o número junto)
  const saveWelcome = () =>
    runSave(
      "welcome",
      () =>
        upsertSys([
          { key: "viperconnect_instance_id", value: vInstance },
          { key: "viperconnect_welcome_enabled", value: vWelcomeEnabled ? "true" : "false" },
          { key: "viperconnect_welcome_message", value: vWelcomeMessage },
          { key: "viperconnect_welcome_media_url", value: vWelcomeMedia },
          { key: "viperconnect_welcome_access_enabled", value: vAccessEnabled ? "true" : "false" },
          { key: "viperconnect_welcome_access_message", value: vAccessMessage },
        ]),
      "Boas-vindas salvas!",
    );

  // VARIÁVEL — uma mensagem automática por vez (leva o número junto)
  const saveTemplate = (k: WaTemplateKey) => {
    const pairs: KV[] = [
      { key: "viperconnect_instance_id", value: vInstance },
      { key: `wa_${k}_enabled`, value: waTpl[k].enabled ? "true" : "false" },
      { key: `wa_${k}_message`, value: waTpl[k].message },
      { key: `wa_${k}_media_url`, value: waTpl[k].media_url },
      { key: `wa_${k}_delay_sec`, value: String(waTpl[k].delay_sec) },
    ];
    if (k === "abandoned") pairs.push({ key: "wa_abandoned_hours", value: waHours });
    return runSave(`wa-${k}`, () => upsertSys(pairs), `"${WA_TEMPLATE_META[k].title}" salva!`);
  };

  const saveWebhook = () =>
    runSave("webhook", () => upsertSys([
      { key: "global_webhook_url", value: webhookUrl },
      { key: "global_webhook_enabled", value: webhookEnabled ? "true" : "false" },
    ]), "Webhook salvo!");

  // Salva tudo (atalho no fim da página)
  async function handleSave() {
    if (savingKey) return;
    setSavingKey("all");
    try {
      await upsertApp([
        { key: "whatsapp_support_link", value: supportLink },
        { key: "show_whatsapp_button", value: showButton ? "true" : "false" },
        { key: "whatsapp_group_link", value: groupLink },
        { key: "show_group_popup", value: showPopup ? "true" : "false" },
        { key: "tiktok_group_link", value: tiktokLink },
        { key: "show_tiktok_popup", value: showTiktokPopup ? "true" : "false" },
        { key: "whatsapp_group_cover", value: whatsappCover },
        { key: "tiktok_group_cover", value: tiktokCover },
        { key: "free_trial_enabled", value: freeTrialEnabled ? "true" : "false" },
        { key: "free_trial_questions", value: String(freeTrialQuestions) },
      ]);
      await upsertSys([
        { key: "viperconnect_api_url", value: vApiUrl },
        { key: "viperconnect_token", value: vToken },
        { key: "viperconnect_instance_id", value: vInstance },
        { key: "viperconnect_welcome_enabled", value: vWelcomeEnabled ? "true" : "false" },
        { key: "viperconnect_welcome_message", value: vWelcomeMessage },
        { key: "viperconnect_welcome_media_url", value: vWelcomeMedia },
        { key: "viperconnect_welcome_access_enabled", value: vAccessEnabled ? "true" : "false" },
        { key: "viperconnect_welcome_access_message", value: vAccessMessage },
        { key: "wa_reset_enabled", value: waTpl.reset.enabled ? "true" : "false" },
        { key: "wa_reset_message", value: waTpl.reset.message },
        { key: "wa_reset_media_url", value: waTpl.reset.media_url },
        { key: "wa_reminder_enabled", value: waTpl.reminder.enabled ? "true" : "false" },
        { key: "wa_reminder_message", value: waTpl.reminder.message },
        { key: "wa_reminder_media_url", value: waTpl.reminder.media_url },
        { key: "wa_billing_enabled", value: waTpl.billing.enabled ? "true" : "false" },
        { key: "wa_billing_message", value: waTpl.billing.message },
        { key: "wa_billing_media_url", value: waTpl.billing.media_url },
        { key: "wa_abandoned_enabled", value: waTpl.abandoned.enabled ? "true" : "false" },
        { key: "wa_abandoned_message", value: waTpl.abandoned.message },
        { key: "wa_abandoned_media_url", value: waTpl.abandoned.media_url },
        { key: "wa_abandoned_hours", value: waHours },
        { key: "global_webhook_url", value: webhookUrl },
        { key: "global_webhook_enabled", value: webhookEnabled ? "true" : "false" },
      ]);
      qc.invalidateQueries({ queryKey: ["admin", "settings"] });
      toast.success("Configurações salvas!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar");
    } finally {
      setSavingKey(null);
    }
  }

  if (loadError) {
    return (
      <div className="glass rounded-2xl p-6 max-w-2xl">
        <p className="text-sm text-destructive mb-2">Erro ao carregar configurações.</p>
        <p className="text-xs text-muted-foreground mb-4">{loadError}</p>
        <p className="text-xs text-muted-foreground">
          Verifique se a migration <code className="text-primary">20260731000001_add_app_settings.sql</code> foi executada no SQL Editor do Supabase.
        </p>
      </div>
    );
  }

  if (!loaded) return <div className="text-sm text-muted-foreground py-8 text-center">Carregando configurações…</div>;

  return (
    <div className="glass rounded-2xl p-6 max-w-2xl space-y-8">
      <div>
        <h2 className="font-display font-bold text-lg">Configurações do WhatsApp</h2>
        <p className="text-sm text-muted-foreground">Links e exibição dos canais de comunicação do app.</p>
      </div>

      <div className="space-y-4">
        <h3 className="font-display font-bold text-sm">Botão de Suporte (todas as telas)</h3>
        <div className="space-y-2">
          <Label className="text-xs font-semibold">Link de Suporte</Label>
          <div className="flex gap-2">
            <Input value={supportLink} onChange={(e) => setSupportLink(e.target.value)} placeholder="https://wa.me/55…" className="flex-1" />
            <Button variant="outline" size="icon" onClick={() => window.open(supportLink, "_blank")} title="Abrir link">
              <ExternalLink className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <Label className="text-xs font-semibold">Exibir Botão Flutuante do WhatsApp</Label>
            <p className="text-xs text-muted-foreground">Mostrar botão de suporte do WhatsApp no canto da tela.</p>
          </div>
          <Switch checked={showButton} onCheckedChange={setShowButton} />
        </div>
      </div>

      <div className="space-y-4 border-t border-border/40 pt-6">
        <h3 className="font-display font-bold text-sm">Grupo de Alunos</h3>
        <div className="space-y-2">
          <Label className="text-xs font-semibold">Link do Grupo</Label>
          <div className="flex gap-2">
            <Input value={groupLink} onChange={(e) => setGroupLink(e.target.value)} placeholder="https://chat.whatsapp.com/…" className="flex-1" />
            <Button variant="outline" size="icon" onClick={() => window.open(groupLink, "_blank")} title="Abrir link">
              <ExternalLink className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="space-y-2">
          <Label className="text-xs font-semibold">Capa do Grupo (URL da imagem)</Label>
          <Input value={whatsappCover} onChange={(e) => setWhatsappCover(e.target.value)} placeholder="https://exemplo.com/capa.jpg" />
          <p className="text-xs text-muted-foreground">URL da imagem que aparece no topo do popup. Se vazio, mostra ícone padrão.</p>
          {whatsappCover && (
            <div className="mt-2 rounded-lg overflow-hidden border border-border/40 w-full h-24">
              <img src={whatsappCover} alt="Prévia da capa" className="w-full h-full object-cover" />
            </div>
          )}
        </div>
        <div className="flex items-center justify-between">
          <div>
            <Label className="text-xs font-semibold">Exibir Pop-up do Grupo</Label>
            <p className="text-xs text-muted-foreground">Mostrar modal de convite do WhatsApp para alunos ativos.</p>
          </div>
          <Switch checked={showPopup} onCheckedChange={setShowPopup} />
        </div>
      </div>

      <div className="space-y-4 border-t border-border/40 pt-6">
        <h3 className="font-display font-bold text-sm">Grupo de Conversa (TikTok)</h3>
        <div className="space-y-2">
          <Label className="text-xs font-semibold">Link do Grupo</Label>
          <div className="flex gap-2">
            <Input value={tiktokLink} onChange={(e) => setTiktokLink(e.target.value)} placeholder="https://tiktok.me/group/…" className="flex-1" />
            <Button variant="outline" size="icon" onClick={() => window.open(tiktokLink, "_blank")} title="Abrir link">
              <ExternalLink className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="space-y-2">
          <Label className="text-xs font-semibold">Capa do Grupo (URL da imagem)</Label>
          <Input value={tiktokCover} onChange={(e) => setTiktokCover(e.target.value)} placeholder="https://exemplo.com/capa.jpg" />
          <p className="text-xs text-muted-foreground">URL da imagem que aparece no topo do popup. Se vazio, mostra ícone padrão.</p>
          {tiktokCover && (
            <div className="mt-2 rounded-lg overflow-hidden border border-border/40 w-full h-24">
              <img src={tiktokCover} alt="Prévia da capa" className="w-full h-full object-cover" />
            </div>
          )}
        </div>
        <div className="flex items-center justify-between">
          <div>
            <Label className="text-xs font-semibold">Exibir Pop-up do Grupo</Label>
            <p className="text-xs text-muted-foreground">Mostrar modal de convite do grupo de conversa para alunos ativos.</p>
          </div>
          <Switch checked={showTiktokPopup} onCheckedChange={setShowTiktokPopup} />
        </div>
      </div>

      <div className="space-y-4 border-t border-border/40 pt-6">
        <h3 className="font-display font-bold text-sm">Teste Grátis no Cadastro</h3>
        <div className="flex items-center justify-between">
          <div>
            <Label className="text-xs font-semibold">Oferecer teste grátis</Label>
            <p className="text-xs text-muted-foreground">
              Quando ativo, quem se cadastra tem a opção de fazer o simulado grátis antes de ver os planos. Quando inativo, vai direto para o checkout. Você também pode liberar individualmente na lista de usuários.
            </p>
          </div>
          <Switch checked={freeTrialEnabled} onCheckedChange={setFreeTrialEnabled} />
        </div>

        <div className="flex items-center justify-between pt-2">
          <div>
            <Label className="text-xs font-semibold">Número de questões do teste grátis</Label>
            <p className="text-xs text-muted-foreground">Quantas questões o aluno responde no simulado grátis (máximo 7).</p>
          </div>
          <div className="flex items-center gap-1.5">
            {[3, 5, 7].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setFreeTrialQuestions(n)}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors border ${
                  freeTrialQuestions === n
                    ? "bg-primary text-primary-foreground border-primary shadow-glow"
                    : "bg-secondary/40 text-muted-foreground border-border/40 hover:bg-secondary/70"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-4 border-t border-border/40 pt-6">
        <h3 className="font-display font-bold text-sm">Conexão WhatsApp (API)</h3>
        <p className="text-xs text-muted-foreground">
          Dados fixos do disparo — preencha uma vez. As mensagens abaixo usam este número.
        </p>

        <div className="space-y-2">
          <Label className="text-xs font-semibold">URL da Instância (API)</Label>
          <Input value={vApiUrl} onChange={(e) => setVApiUrl(e.target.value)} placeholder="https://sua-instancia-viperconnect.com" className="flex-1" />
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-semibold">Token da API</Label>
          <div className="relative">
            <Input type={showVToken ? "text" : "password"} value={vToken} onChange={(e) => setVToken(e.target.value)} placeholder="Token de acesso" className="flex-1 pr-10" />
            <button
              type="button"
              onClick={() => setShowVToken((s) => !s)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label={showVToken ? "Ocultar token" : "Mostrar token"}
            >
              {showVToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <SessionPicker
          value={vInstance}
          onChange={setVInstance}
          sessions={viperInstances}
          loading={loadingViperInstances}
          onSearch={fetchViperInstances}
          canSearch={!!vApiUrl && !!vToken}
        />

        <div className="space-y-2">
          <div className="flex justify-end">
            <Button onClick={saveConnection} disabled={busy} size="sm">
              {savingKey === "conn" ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
              Salvar conexão
            </Button>
          </div>
        </div>
      </div>

      <div className="space-y-4 border-t border-border/40 pt-6">
        <h3 className="font-display font-bold text-sm">Reset de senha (uso diário)</h3>
        <p className="text-xs text-muted-foreground">
          Gera senha temporária, salva no banco e envia no WhatsApp do aluno (troca obrigatória no 1º acesso).
        </p>
        {renderTemplateCard("reset")}
      </div>

      <div className="space-y-4 border-t border-border/40 pt-6">
        <h3 className="font-display font-bold text-sm">WhatsApp de Boas-Vindas (ViperConnect / Uno API)</h3>
        <p className="text-xs text-muted-foreground">
          Envia uma mensagem automática via WhatsApp quando o pagamento (Pix) é confirmado. As credenciais ficam restritas a administradores.
        </p>

        <div className="flex items-center justify-between">
          <div>
            <Label className="text-xs font-semibold">Ativar envio de boas-vindas</Label>
            <p className="text-xs text-muted-foreground">Liga/desliga o disparo após a confirmação do Pix.</p>
          </div>
          <Switch checked={vWelcomeEnabled} onCheckedChange={setVWelcomeEnabled} />
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-semibold">Mensagem de Boas-Vindas</Label>
          {editingWelcome ? (
            <>
              {editParts.map((part, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-muted-foreground">Mensagem {idx + 1}</span>
                    {editParts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => updateWelcomeParts(editParts.filter((_, i) => i !== idx))}
                        title="Remover esta mensagem"
                        className="inline-flex items-center justify-center h-6 w-6 rounded-md text-muted-foreground hover:text-destructive hover:bg-background/60 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <Textarea
                    value={part}
                    onChange={(e) => updateWelcomeParts(editParts.map((p, i) => (i === idx ? e.target.value : p)))}
                    rows={2}
                    placeholder={idx === 0 ? "Ex.: {saudacao}! Seja bem-vindo(a)! 🎉" : "Ex.: Aqui está seu acesso…"}
                    className="flex-1 text-xs"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() => updateWelcomeParts([...editParts, ""])}
                className="text-[11px] text-primary hover:underline cursor-pointer self-start"
              >
                + Adicionar mensagem
              </button>
              <Input value={vWelcomeMedia} onChange={(e) => setVWelcomeMedia(e.target.value)} placeholder="URL de imagem/figurinha (opcional — vai na 1ª mensagem)" className="flex-1 text-xs" />
            </>
          ) : (
            <div className="rounded-md bg-muted/40 border border-border/30 px-3 py-2 text-xs text-muted-foreground whitespace-pre-wrap">
              {parseStoredMessage(vWelcomeMessage || WELCOME_DEFAULT).join("\n\n")}
            </div>
          )}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                if (editingWelcome) {
                  setEditingWelcome(false);
                } else {
                  setEditingTpl(null);
                  setEditingWelcome(true);
                  setEditParts(parseStoredMessage(vWelcomeMessage || WELCOME_DEFAULT));
                }
              }}
              className="text-[11px] text-primary hover:underline cursor-pointer"
            >
              {editingWelcome ? "Cancelar edição" : "✏️ Editar mensagem"}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">Use <code className="text-primary">{"{nome}"}</code> e <code className="text-primary">{"{saudacao}"}</code> (Bom dia/Boa tarde/Boa noite por Brasília). Cada caixa = uma mensagem.</p>
        </div>

        {/* ÚLTIMA mensagem da sequência: dados de acesso — resolve o */}
        {/* "oi, qual é meu usuário e senha?" logo depois de contratar. */}
        <div className="space-y-2 border-t border-border/30 pt-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <Label className="text-xs font-semibold">Mensagem final com dados de acesso</Label>
              <p className="text-xs text-muted-foreground">
                Enviada por último, com o usuário (e-mail de login) do aluno — corta a
                dúvida "qual é meu login?" na hora da contratação.
              </p>
            </div>
            <Switch checked={vAccessEnabled} onCheckedChange={setVAccessEnabled} />
          </div>
          <Textarea
            value={vAccessMessage}
            onChange={(e) => setVAccessMessage(e.target.value)}
            rows={4}
            className="text-xs"
            placeholder={WELCOME_ACCESS_DEFAULT}
          />
          <p className="text-xs text-muted-foreground">
            Use <code className="text-primary">{"{email}"}</code> para o usuário de login.
            Linha em branco cria uma nova caixa (mensagem); quebra simples de linha fica na
            mesma mensagem. Senha não é enviada (fica guardada em forma de hash) —
            oriente o aluno a usar a que criou no cadastro.
          </p>
        </div>

        <div className="rounded-lg bg-secondary/30 border border-border/40 p-3 space-y-2">
          <p className="text-xs font-semibold">Testar envio</p>
          <div className="flex flex-col sm:flex-row gap-2">
            <Input value={testPhone} onChange={(e) => setTestPhone(e.target.value.replace(/[^\d]/g, "").slice(0, 13))} placeholder="Ex.: 5531991777947 ou 31991777947" className="flex-1" />
            <Input value={testName} onChange={(e) => setTestName(e.target.value)} placeholder="Nome de teste" className="flex-1" />
            <Input
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
              placeholder="E-mail de teste (usuário)"
              className="flex-1"
              type="email"
            />
            <Button onClick={() => { setEditingWelcome(false); saveWelcome(); }} disabled={busy} className="shrink-0" size="sm">
              {savingKey === "welcome" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Salvar boas-vindas
            </Button>
            <Button variant="outline" onClick={handleTestWelcome} disabled={testingKey !== null} className="shrink-0">
              {testingKey === "welcome" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Enviar teste
            </Button>
          </div>
        </div>
        <div className="rounded-lg bg-secondary/30 border border-border/40 p-3 space-y-2">
          <p className="text-xs font-semibold">Grupo "Mão na Roda" — quem pagou e não entrou</p>
          <p className="text-xs text-muted-foreground">
            Lista os alunos que pagaram nos últimos dias e ainda não estão no grupo, e adiciona quem faltar. Só conta quem está com o acesso ativo.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <Input value={groupDays} onChange={(e) => setGroupDays(e.target.value.replace(/[^\d]/g, "").slice(0, 2))} placeholder="Dias (ex.: 3)" className="flex-1" />
            <Button variant="outline" onClick={handleListGroupMissing} disabled={testingKey !== null} className="shrink-0">
              {testingKey === "group-list" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Ver quem falta
            </Button>
            {groupMissing && groupMissing.missing.length > 0 && (
              <Button onClick={handleAddGroupMissing} disabled={testingKey !== null} className="shrink-0">
                {testingKey === "group-add" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                Adicionar {groupMissing.missing.length} ao grupo
              </Button>
            )}
          </div>
          {groupMissing && (
            <div className="text-xs text-muted-foreground space-y-1">
              <p>
                {groupMissing.totalPaid} pagaram no período · {groupMissing.inGroup} já no grupo · {groupMissing.missing.length} faltando.
              </p>
              {groupMissing.missing.length > 0 && (
                <ul className="space-y-1">
                  {groupMissing.missing.map((m) => (
                    <li key={m.userId}>
                      {m.name} — {m.phone}
                      {m.paidAt ? ` — pagou em ${new Date(m.paidAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-4 border-t border-border/40 pt-6">
        <h3 className="font-display font-bold text-sm">Mensagens automáticas WhatsApp</h3>
        <p className="text-xs text-muted-foreground">
          Lembrete, cobrança e abandono — cada uma já vem com texto padrão (em cinza); clique em <strong>Editar mensagem</strong> para personalizar em caixas (cada caixa = uma mensagem) com <code className="text-primary">{"{nome}"}</code> e <code className="text-primary">{"{saudacao}"}</code>; emojis liberados. O reset nasce <strong>ligado</strong> (desligue se precisar); as demais começam <strong>desligadas</strong>. O reset de senha fica na seção acima (uso diário).
        </p>

        {(["reminder", "billing", "abandoned"] as WaTemplateKey[]).map((k) => renderTemplateCard(k))}
      </div>

      <div className="space-y-4 border-t border-border/40 pt-6">
        <h3 className="font-display font-bold text-sm">Webhook Global de Eventos</h3>
        <p className="text-xs text-muted-foreground">
          Envia um POST (JSON) para a URL abaixo sempre que eventos importantes acontecerem na plataforma (cadastro, solicitação de senha, pagamento aprovado/recusado etc.). Use para integrar com N8N, Make, webhook.site ou qualquer sistema externo.
        </p>

        <div className="flex items-center justify-between">
          <div>
            <Label className="text-xs font-semibold">Status do Webhook</Label>
            <p className="text-xs text-muted-foreground">Liga/desliga o envio de eventos para a URL cadastrada.</p>
          </div>
          <Switch checked={webhookEnabled} onCheckedChange={setWebhookEnabled} />
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-semibold">URL do Webhook Global</Label>
          <div className="flex gap-2">
            <Input
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://webhook.site/…  ou  https://n8n.seudominio.com/webhook/…"
              className="flex-1"
            />
            {webhookUrl ? (
              <Button variant="outline" size="icon" onClick={() => window.open(webhookUrl, "_blank")} title="Abrir URL">
                <ExternalLink className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">Se vazia ou desativada, o sistema ignora o envio sem causar lentidão.</p>
          <div className="flex justify-end">
            <Button onClick={saveWebhook} disabled={busy} size="sm">
              {savingKey === "webhook" ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
              Salvar webhook
            </Button>
          </div>
        </div>
      </div>

      <div className="pt-2">
        <Button onClick={handleSave} disabled={busy}>
          {savingKey === "all" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
          Salvar tudo
        </Button>
      </div>
    </div>
  );
}
