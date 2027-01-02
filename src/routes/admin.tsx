import { createFileRoute, useNavigate, useRouterState, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { checkIsAdmin, SUPER_ADMIN_EMAIL } from "@/lib/library";
import { QUESTIONS, CATEGORY_LABELS, INCIDENCE_META, getQuestionBank, getDisabledQuestionIds, setQuestionOverrides, shuffleOptions, PRE_TESTE_IDS, MATERIAIS_ESTUDO, MATERIAL_ESTUDO_LABELS, materialDaQuestao, contarMateriais, isMaterialEstudoId, materialEstudoDeValor, type MaterialEstudoId, type Question, type Category } from "@/data/questions";
import { PRE_TESTE_TOTAL, PRE_TESTE_PASS_SCORE } from "@/lib/pre-teste";
import { copiarTexto as copiarTextoSeguro, gerarECopiarLink } from "@/lib/copiar-link";
import { definirVerComo } from "@/lib/ver-como";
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
import { SimuladoEspelho } from "@/components/SimuladoEspelho";
import { AdminDetranStats } from "@/components/AdminDetranStats";
import { AdminMigPreview } from "@/components/AdminMigPreview";
import { AdminMaisErradas } from "@/components/AdminMaisErradas";
import { AdminOferta24h } from "@/components/AdminOferta24h";
import { comoConheceuLabel } from "@/lib/perfil";
import { cleanCpf, formatCpf } from "@/lib/cpf";
import { AdminWhatsAppFila } from "@/components/AdminWhatsAppFila";
import { AdminFluxosPotentes } from "@/components/AdminFluxosPotentes";
import { AdminAfiliadas } from "@/components/AdminAfiliadas";
import { AdminParcerias } from "@/components/AdminParcerias";
import { AdminLandingEditor } from "@/components/AdminLandingEditor";
import { FileDrop, caminhoDaUrlPublica, nomeBaseParaBucket, uploadToBucket } from "@/components/FeedPostarForm";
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
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Loader2, Upload, Trash2, Pencil, Ban, LogOut, ArrowLeft, ArrowUpDown, ArrowUp, ArrowDown, Search, Download, Users, KeyRound, UserX, X, XCircle, Star, Heart, Volume2, CheckCircle2, Check, AlertTriangle, Settings, ExternalLink, ShoppingBag, MessageCircle, LockOpen, Video, BadgeDollarSign, Gift, CheckCheck, CalendarClock, Lock, ChevronUp, ChevronDown, ChevronsUpDown, BarChart3, Brain, Play, Eye, EyeOff, ListChecks, ClipboardList, Copy, TrendingDown, Sparkles } from "lucide-react";
import * as XLSX from "xlsx";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useServerFn } from "@tanstack/react-start";
import { adminResetUserPassword, getSalesReport, getAdminCentralReport, type SalesReportProfile } from "@/lib/admin-users.functions";
import { calcularMetricasCentral } from "@/lib/admin-central-metrics";
import { getIndiceVideos, setVideoFeito, setVideoQuestao } from "@/lib/indice-videos.functions";
import { getFunilSite } from "@/lib/site-events.functions";
import { alertasCentralRecuperacao } from "@/lib/followup-oferta.server";
import { montarIndiceVideos, alternarVideoFeito, aplicarVinculoVideo, removerVinculoVideo, normalizarVideoQuestao, type JanelaErradas, validarPeriodo, type VinculoVideoQuestao, type FonteVideoQuestao } from "@/lib/indice-videos";
import { METODO_PAGAMENTO_LABEL, pacotePagamentoLabel, type MetodoPagamento } from "@/lib/metodo-pagamento";
import { DURACOES_EXCECAO, fimDaLiberacao, erroPagamentoExcecao, resumoPagamentoExcecao, type MetodoPagamentoExcecao } from "@/lib/tipos-liberacao";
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
    // Se sair (nesta aba ou em outra), volta para a landing page na hora.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        navigate({ to: "/", replace: true });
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
    navigate({ to: "/", replace: true });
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
  
  // Read tab from URL query parameter
  const getInitialTab = () => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam) return tabParam === "library" || tabParam === "videos" ? "central" : tabParam === "copiarr2" ? "ferramentas" : tabParam; // Conteúdo/Vídeos no Feed; Copiar R2 removido da tela
    }
    return "central";
  };
  
  const [tab, setTab] = useState(getInitialTab);
  // Filtro inicial de Pessoas vindo da Central (?tab=users&pessoas=pendentes):
  // o alerta de pendentes abre Pessoas já na aba Pendentes.
  const [usersPessoaInicial, setUsersPessoaInicial] = useState<"todos" | "pendentes">(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("pessoas") === "pendentes"
      ? "pendentes"
      : "todos",
  );
  const isSuper = email === SUPER_ADMIN_EMAIL;

  // A seção ativa vive na URL (?tab=...). Sincroniza aqui: quem navega de
  // fora (folha "Mais" no mobile, sidebar no desktop, link salvo) precisa
  // trocar de seção mesmo com a página já montada — sem isto o painel fica
  // preso na primeira seção.
  const locationSearch = useRouterState({ select: (s) => s.location.searchStr });
  useEffect(() => {
    const params = new URLSearchParams(locationSearch);
    const t = params.get("tab");
    if (t === "videos") { navigate({ to: "/biblioteca" }); return; }
    if (t === "users") {
      setUsersPessoaInicial(params.get("pessoas") === "pendentes" ? "pendentes" : "todos");
    }
    if (t && t !== tab) setTab(t === "library" ? "central" : t === "copiarr2" ? "ferramentas" : t);
  }, [locationSearch, tab]);

  /** Troca de seção: atualiza a tela E o endereço (?tab=). Com
   *  pessoa="pendentes", Pessoas abre já filtrada em Pendentes. */
  const goTab = (id: string, pessoa?: "pendentes") => {
    setTab(id);
    if (id === "users") setUsersPessoaInicial(pessoa ?? "todos");
    navigate({ to: "/admin", search: pessoa ? { tab: id, pessoas: pessoa } : { tab: id } });
  };

  const menuItems = [
    { id: "sales", label: "Vendas", icon: ShoppingBag },
    { id: "users", label: "Usuários", icon: Users },
    { id: "questoes", label: "Questões", icon: ListChecks },
    { id: "ratings", label: "Avaliações", icon: Star },
    { id: "settings", label: "Configurações", icon: Settings },
  ];

  const superItems = [
    { id: "preteste", label: "Pré-teste", icon: ClipboardList },
    { id: "detran", label: "Índices de reprovação", icon: BarChart3 },
    { id: "mig", label: "Teste do psicotécnico", icon: Brain },
    { id: "maiserradas", label: "Mais erradas", icon: TrendingDown },
    { id: "oferta", label: "Oferta de 3 horas", icon: Sparkles },
    { id: "whatsappfila", label: "Mensagens do WhatsApp", icon: Sparkles },
    { id: "fluxos", label: "Fluxos", icon: Sparkles },
    { id: "afiliadas", label: "Indique e ganhe", icon: Sparkles },
    { id: "parcerias", label: "Parcerias", icon: Sparkles },
    { id: "espelho", label: "Simulado para live", icon: Video },
    { id: "ferramentas", label: "Ferramentas", icon: Sparkles },
    { id: "landing", label: "Tela de início", icon: Sparkles },
  ];

  // Central: uma entrada só, com as funções antigas agrupadas dentro.
  // Os ids antigos continuam valendo nos links (?tab=sales, ?tab=users...).
  // Poucas abas principais; o resto mora dentro do lugar certo
  // (subaba visível ao abrir a principal), nunca aba nova escondida.
  const centralGroups = [
    { id: "central", label: "Central", icon: BarChart3, tabs: ["central", "ratings"] },
    { id: "sales", label: "Vendas", icon: ShoppingBag, tabs: ["sales", "oferta", "afiliadas"] },
    { id: "users", label: "Usuários", icon: Users, tabs: ["users"] },
    { id: "questoes", label: "Questões", icon: ListChecks, tabs: ["questoes", "preteste", "maiserradas", "detran", "mig", "espelho"] },
    { id: "fluxos", label: "Fluxos", icon: Sparkles, tabs: ["fluxos", "whatsappfila"] },
    { id: "parcerias", label: "Parcerias", icon: Sparkles, tabs: ["parcerias"] },
    { id: "settings", label: "Configurações", icon: Settings, tabs: ["settings", "landing", "ferramentas"] },
  ].filter((g) => isSuper || !["fluxos", "parcerias"].includes(g.id));
  const subItems = [...menuItems, ...(isSuper ? superItems : [])].filter((m) =>
    centralGroups.find((g) => g.tabs.includes(tab))?.tabs.includes(m.id),
  );

  return (
    <div className="min-h-screen bg-background">
      {/* Back button */}
      <div className="flex items-center gap-2 px-3 pt-3 sm:px-4">
        <Link to="/app" title="Voltar" aria-label="Voltar" className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/12 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="text-sm font-bold tracking-tight">Super admin</h1>
      </div>

      {/* Seções do painel — no mobile NÃO existe a sidebar lateral (ela é
          desktop-only), então as seções viram chips roláveis aqui. No desktop
          a sidebar continua mandando; por isso `lg:hidden`. */}
      <nav
        aria-label="Seções do painel"
        className="lg:hidden sticky top-14 z-20 px-3 py-2 bg-background/85 backdrop-blur-xl border-b border-white/10"
      >
        <div className="flex gap-2 overflow-x-auto no-scrollbar">
          {centralGroups.map((m) => {
            const Icon = m.icon;
            const active = m.tabs.includes(tab);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => goTab(m.id)} title={m.label}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "shrink-0 flex items-center gap-1.5 h-8 px-3 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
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
                onClick={() => goTab(m.id)} title={m.label}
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
        <div className="p-2 sm:p-4 max-w-[1600px] mx-auto w-full">
          <div className="hidden lg:flex flex-wrap items-center gap-1.5 mb-3" aria-label="Central do super admin">
            {centralGroups.map((g) => {
              const Icon = g.icon;
              const active = g.tabs.includes(tab);
              return (
                <button key={g.id} type="button" onClick={() => goTab(g.id)} title={g.label} aria-current={active ? "page" : undefined}
                  className={cn("flex items-center gap-1.5 h-9 px-3 rounded-full text-xs font-semibold border",
                    active ? "bg-primary text-primary-foreground border-primary" : "bg-white/6 border-white/12 text-muted-foreground hover:text-foreground")}>
                  <Icon className="h-3.5 w-3.5" />{g.label}
                </button>
              );
            })}
            {subItems.length > 1 && subItems.map((m) => (
              <button key={m.id} type="button" onClick={() => goTab(m.id)} title={m.label} aria-current={tab === m.id ? "page" : undefined}
                className={cn("h-9 px-3 rounded-full text-xs font-semibold border",
                  tab === m.id ? "bg-primary/15 border-primary/40 text-primary" : "bg-transparent border-white/12 text-muted-foreground")}>
                {m.label}
              </button>
            ))}
          </div>
          {tab === "central" && <CentralPanel isSuper={isSuper} goTab={goTab} />}
          {tab === "espelho" && <SimuladoEspelho onExit={() => goTab("central")} />}
          {tab === "sales" && <SalesPanel />}
          {tab === "users" && <UsersPanel key={usersPessoaInicial} initialPessoaFilter={usersPessoaInicial} />}
          {tab === "ratings" && <RatingsPanel />}
          {tab === "settings" && <SettingsPanel />}
          {tab === "questoes" && <QuestionsPanel />}
          {tab === "ferramentas" && isSuper && <FerramentasPanel goTab={goTab} />}
          {tab === "landing" && isSuper && <AdminLandingEditor />}
          {tab === "detran" && <AdminDetranStats />}
          {tab === "mig" && <AdminMigPreview />}
          {tab === "preteste" && isSuper && <PreTestePanel />}
          {tab === "maiserradas" && isSuper && <AdminMaisErradas />}
          {tab === "oferta" && isSuper && <AdminOferta24h isSuper={isSuper} />}
          {tab === "whatsappfila" && isSuper && <AdminWhatsAppFila />}
          {tab === "fluxos" && isSuper && <AdminFluxosPotentes />}
          {tab === "afiliadas" && isSuper && <AdminAfiliadas />}
          {tab === "parcerias" && isSuper && <AdminParcerias />}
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

// WhatsApp real: só monta o link com número brasileiro válido.
// 10/11 dígitos = DDD + número (põe o 55); 12/13 começando com 55 já tem país.
// DDD 55 com 11 dígitos NÃO é código do país — também ganha o 55 na frente.
function phoneForWhatsApp(phone: string | null): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return "55" + digits;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) return digits;
  return "";
}

// Busca por telefone comparando só dígitos, do jeito que a Gleice digitar:
// só dígitos, com DDD, com 55 na frente, com parênteses/espaço/traço ou só
// o final do número. O telefone gravado pode estar formatado ou com 55 —
// normaliza os dois lados tirando o 55 do país (12/13 dígitos) e também
// aceita a versão sem o 9 do celular, para número antigo casar com o novo.
function variantesTelefone(digitos: string): string[] {
  const semPais =
    (digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55")
      ? digitos.slice(2)
      : digitos;
  const variantes = new Set([digitos, semPais]);
  if (semPais.length === 11 && semPais[2] === "9") {
    variantes.add(semPais.slice(0, 2) + semPais.slice(3));
  }
  return [...variantes].filter((v) => v.length >= 3);
}

function telefoneCasaBusca(phone: string | null, buscaDigitos: string): boolean {
  if (!phone || buscaDigitos.length < 3) return false;
  const gravado = variantesTelefone(phone.replace(/\D/g, ""));
  const buscado = variantesTelefone(buscaDigitos);
  return buscado.some((q) => gravado.some((g) => g.includes(q) || (g.length >= 8 && q.endsWith(g))));
}

function formatPhoneBR(phone: string | null): string {
  const wa = phoneForWhatsApp(phone);
  if (!wa) return phone ?? "—";
  const d = wa.slice(2);
  return d.length === 11
    ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
    : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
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
  const [copyFailed, setCopyFailed] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState<{ link: string; expiresAt: string } | null>(null);
  const mintLinkFn = useServerFn(mintPreTesteLink);

  function avisarCopia(copiou: boolean) {
    setCopied(copiou);
    setCopyFailed(!copiou);
    if (copiou) {
      toast.success("Link copiado — é só colar e mandar no individual");
    } else {
      toast.error("O navegador não deixou copiar sozinho. O link está na tela: toque em Copiar.");
    }
  }

  async function copyLink() {
    if (!generated) return;
    avisarCopia(await copiarTextoSeguro(generated.link));
  }

  // Um clique só: gera o link de 24h e já deixa copiado para ela
  // mandar no individual de quem ela escolher (não no grupo).
  async function copiarLink24h() {
    setGenerating(true);
    setCopied(false);
    setCopyFailed(false);
    try {
      let expiresAt = "";
      const { link, copiado } = await gerarECopiarLink(async () => {
        const res = await mintLinkFn();
        expiresAt = res.expiresAt;
        return `${window.location.origin}/pre-teste/${res.codigo}`;
      });
      setGenerated({ link, expiresAt });
      avisarCopia(copiado);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível gerar o link.");
    } finally {
      setGenerating(false);
    }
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
        <h2 className="font-display font-bold">Pré-teste — escolha qual usar</h2>
        <p className="text-sm text-muted-foreground">
          São {PRE_TESTE_TOTAL} questões sorteadas de {PRE_TESTE_IDS.length}, mínimo de{" "}
          {PRE_TESTE_PASS_SCORE} acertos para passar. Não é o simulado de divulgação:
          aqui é o pré-teste, e ele tem duas versões.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-1">
            <p className="font-display font-bold">🎥 Pré-teste Admin</p>
            <p className="text-sm text-muted-foreground">
              <strong>Use na live e na divulgação.</strong> Você abre logada como
              super admin e o gabarito com a explicação aparece na hora, a cada
              questão, para você comentar com o pessoal.
            </p>
          </div>
          <div className="rounded-2xl border border-pink-500/40 bg-pink-500/10 p-3 space-y-1">
            <p className="font-display font-bold">👩‍🎓 Pré-teste Usuária</p>
            <p className="text-sm text-muted-foreground">
              <strong>É o link que você manda para a aluna.</strong> Sem gabarito
              durante as questões: o resultado só chega no final, pelo WhatsApp
              dela. Não use esse na live.
            </p>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          Copie o link válido por <strong>24 horas</strong> e mande <strong>no individual</strong> de
          quem você escolher — quem receber faz o pré-teste mesmo sem ter pago, sem
          liberar o resto da plataforma. Depois do prazo o link expira — inclusive
          cópias que ela repassar. Gerar outro link não cancela os anteriores.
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
              <div className="flex flex-wrap gap-2">
                <Button onClick={copyLink}>
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? "Copiado!" : "Copiar link da Usuária"}
                </Button>
                <Button variant="outline" onClick={() => { definirVerComo("admin"); window.open(generated.link, "_blank"); }}>
                  <ExternalLink className="h-4 w-4" />
                  Abrir Pré-teste Admin (live)
                </Button>
                <Button variant="outline" onClick={() => { definirVerComo("usuaria"); window.open(generated.link, "_blank"); }}>
                  <ExternalLink className="h-4 w-4" />
                  Abrir como Usuária (testar)
                </Button>
                <Button variant="outline" onClick={copiarLink24h} disabled={generating}>
                  {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Gerar outro link
                </Button>
              </div>
            </div>
            {copied && (
              <p role="status" className="text-xs font-bold text-emerald-600 dark:text-emerald-300">
                ✅ Link copiado — é só colar e mandar no individual.
              </p>
            )}
            {copyFailed && (
              <p role="alert" className="text-xs font-bold text-amber-600 dark:text-amber-300">
                ⚠️ Não copiou sozinho. Toque em “Copiar link da Usuária” aqui em cima.
              </p>
            )}
            <p className="text-xs text-muted-foreground">Válido até {expiresLabel}.</p>
          </>
        ) : (
          <Button onClick={copiarLink24h} disabled={generating}>
            {generating ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Copy className="h-4 w-4 mr-2" />}
            Gerar link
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


function CentralPanel({ isSuper, goTab }: { isSuper: boolean; goTab: (id: string, pessoa?: "pendentes") => void }) {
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
  // Funil (7 dias) só para o alerta "pararam na etapa" — o funil completo
  // continua em Vendas; aqui entra só a maior parada, sem repetir gráfico.
  const funilFn = useServerFn(getFunilSite);
  const { data: funil } = useQuery({
    queryKey: ["admin", "funil-site", 7],
    queryFn: () => funilFn({ data: { dias: 7 } }),
    enabled: isSuper,
  });
  // Pendentes de recuperação + sorteio vencendo (só leitura, super admin).
  const recuperacaoFn = useServerFn(alertasCentralRecuperacao);
  const { data: recuperacao } = useQuery({
    queryKey: ["admin", "central-recuperacao"],
    queryFn: () => recuperacaoFn({ data: undefined }),
    enabled: isSuper,
  });

  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (error || !metrics) {
    return <div className="glass rounded-2xl p-4 text-sm text-destructive">Não consegui carregar a Central: {error instanceof Error ? error.message : "erro desconhecido"}</div>;
  }

  const maiorParada = funil?.tabelaPronta
    ? funil.etapas.reduce((m, e) => (e.pararamAqui > (m?.pararamAqui ?? -1) ? e : m), funil.etapas[0])
    : null;
  const viramLanding = funil?.etapas[0]?.sessoes ?? 0;
  const pagaramFunil = funil?.etapas.find((e) => e.event === "pagamento_confirmado")?.sessoes ?? 0;

  // Central enxuta: só alertas (com número) e atalhos. Gráficos de
  // vendas/pessoas ficam nas telas Vendas e Pessoas, sem repetir aqui.
  const alerts: Array<{
    label: string;
    value: number | string;
    tab: string;
    pessoa?: "pendentes";
  }> = [
    { label: "Pagos sem acesso", value: metrics.paidWithoutAccess, tab: "users" },
    { label: "Usuários pendentes", value: metrics.pendingUsers, tab: "users", pessoa: "pendentes" },
    ...(isSuper ? [
      {
        label: "Pendentes de recuperação (com telefone p/ chamar)",
        value: recuperacao ? recuperacao.pendentesRecuperacao : "sem registro",
        tab: "users",
        pessoa: "pendentes" as const,
      },
      {
        label: recuperacao?.sorteioProximoFim
          ? `Sorteio vencendo em 7 dias (próximo fim ${new Date(recuperacao.sorteioProximoFim).toLocaleDateString("pt-BR")})`
          : "Sorteio vencendo em 7 dias",
        value: recuperacao ? recuperacao.sorteioVencendo : "sem registro",
        tab: "users",
      },
      {
        label: maiorParada && maiorParada.pararamAqui > 0
          ? `Pararam na etapa (7 dias): ${maiorParada.label}`
          : "Pararam na etapa (7 dias)",
        value: !funil ? "sem registro" : !funil.tabelaPronta ? "sem registro" : (maiorParada?.pararamAqui ?? 0),
        tab: "sales",
      },
    ] : []),
    { label: "Mensagem pendente", value: metrics.messagePending, tab: "whatsappfila" },
    { label: "Mensagem falhou", value: metrics.messageFailed, tab: "whatsappfila" },
    { label: "Mensagem sem registro", value: metrics.messageNoRecord, tab: "sales" },
    { label: "Pagamentos pendentes", value: metrics.pendingTransactions, tab: "sales" },
    { label: "Pagamentos expirados/cancelados", value: metrics.expiredTransactions, tab: "sales" },
    { label: "Acessos expirados", value: metrics.expiredUsers, tab: "users" },
    { label: "Questões sem classificação", value: materiaisCentral.semClassificacao.length, tab: "questoes" },
  ];
  const shortcuts = [
    ["sales", "Vendas e pagamentos", "Quem pagou, método, pacote e mensagem"],
    ["users", "Usuários", "Leads e compradores numa tela só: busca, datas, senha, acesso e WhatsApp"],
    ["questoes", "Questões", "Banco, edição e importação"],
    ...(isSuper ? [
      ["preteste", "Pré-teste", "Links e convites"],
      ["maiserradas", "Mais erradas", "Questões que mais derrubam"],
      ["detran", "Índices de reprovação", "Quanto reprova em cada estado (DETRAN). Use para atualizar os números que a aluna vê."],
      ["mig", "Teste do psicotécnico", "Veja como a aluna enxerga o teste (MIG). Use antes da live para conferir."],
      ["espelho", "Simulado para live", "Tela grande para mostrar na live e divulgar. Use ao vivo."],
      ["oferta", "Oferta de 3 horas", "Liga/desliga a oferta, preços, cupom da live e follow-up. Use antes e depois da live."],
      ["whatsappfila", "Mensagens do WhatsApp", "Veja mensagens esperando ou que falharam e reenvie."],
      ["ferramentas", "Ferramentas e índice de vídeos", "Índice para vídeos das mais erradas e ferramentas agrupadas por uso."],
    ] as const : []),
    ["ratings", "Avaliações", "Notas, comentários e contribuições"],
    ["settings", "Configurações", "WhatsApp, grupo, suporte e mensagens"],
  ] as const;

  return (
    <div className="space-y-4">
      <header className="glass rounded-2xl p-4 sm:p-5">
        <p className="text-xs font-bold uppercase tracking-wider text-primary">Super admin</p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold">Central</h1>
        <p className="text-sm text-muted-foreground mt-1">Só o que precisa de atenção e os atalhos. Gráficos e números de vendas/usuários ficam nas telas Vendas e Usuários.</p>
      </header>

      <section className="glass rounded-2xl p-4">
        <h2 className="font-display font-bold mb-3">Precisa de atenção</h2>
        <div className="flex flex-wrap gap-2">
          {alerts.map(({ label, value, tab, pessoa }) => (
            <button key={label} type="button" onClick={() => goTab(tab, pessoa)}
              className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold",
                typeof value === "number" && value > 0 ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-border bg-muted/30 text-muted-foreground")}>
              {label}: {value}
            </button>
          ))}
        </div>
        {isSuper && funil?.tabelaPronta && viramLanding > 0 && (
          <p className="text-xs text-muted-foreground mt-3">
            Funil 7 dias: {viramLanding} viram a landing · {pagaramFunil} pagaram
            {" "}({((pagaramFunil / viramLanding) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% da landing)
            {maiorParada && maiorParada.pararamAqui > 0
              ? <> · maior parada: <strong>{maiorParada.label}</strong> ({maiorParada.pararamAqui} não seguiram) — clique no alerta para ver o funil em Vendas.</>
              : null}
          </p>
        )}
      </section>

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

function FerramentasPanel({ goTab }: { goTab: (id: string) => void }) {
  const grupos = [
    ["Para vender", [
      ["oferta", "Oferta de 3 horas", "Liga e desliga a oferta, muda preços e cupom da live, e controla o follow-up automático. Use antes de abrir a live e ao fechar."],
      ["whatsappfila", "Mensagens do WhatsApp", "Mostra mensagens esperando envio ou que falharam, para reenviar. Use quando alguém disser que não recebeu."],
    ]],
    ["Para live e divulgação", [
      ["espelho", "Simulado para live", "Tela grande do simulado para mostrar ao vivo. Use durante a live."],
      ["mig", "Teste do psicotécnico", "Prévia de como a aluna vê o teste (nome técnico: MIG). Use para conferir antes de mostrar."],
    ]],
    ["Para conferir dados", [
      ["detran", "Índices de reprovação", "Quanto reprova na teórica e na prática em cada estado (DETRAN). Use para atualizar os números exibidos."],
    ]],
  ] as const;
  return (
    <div className="space-y-4">
      <header className="glass rounded-2xl p-4 sm:p-5">
        <h1 className="font-display text-2xl sm:text-3xl font-bold">Ferramentas</h1>
        <p className="text-sm text-muted-foreground mt-1">Escolha pelo que você quer fazer. Cada cartão diz para que serve e quando usar.</p>
      </header>
      <IndiceVideosPanel />
      {grupos.map(([titulo, itens]) => (
        <section key={titulo} className="glass rounded-2xl p-4">
          <h2 className="font-display font-bold mb-3">{titulo}</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {itens.map(([tab, label, detail]) => (
              <button key={tab} type="button" onClick={() => goTab(tab)} className="text-left rounded-xl border border-border/60 bg-background/40 p-3 hover:border-primary/50">
                <span className="block font-semibold text-sm">{label}</span>
                <span className="block text-xs text-muted-foreground mt-0.5">{detail}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function FunilSitePanel() {
  const buscar = useServerFn(getFunilSite);
  const [dias, setDias] = useState(7);
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin", "funil-site", dias],
    queryFn: () => buscar({ data: { dias } }),
  });
  const max = Math.max(1, ...(data?.etapas.map((e) => e.sessoes) ?? [1]));
  const maiorParada = data?.etapas.reduce(
    (m, e) => (e.pararamAqui > (m?.pararamAqui ?? -1) ? e : m),
    data.etapas[0],
  );
  return (
    <section className="glass rounded-2xl p-4" aria-label="Funil do site">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h2 className="font-display font-bold">Onde a pessoa para — funil do site</h2>
        <div className="flex gap-1">
          {[[1, "Hoje"], [7, "7 dias"], [30, "30 dias"]].map(([d, label]) => (
            <button key={d} type="button" onClick={() => setDias(d as number)}
              className={cn("rounded-full border px-3 py-1 text-xs font-semibold",
                dias === d ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted/30 text-muted-foreground")}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-muted-foreground mb-3">
        Sessões anônimas por etapa, sem nome nem e-mail. “Pararam aqui” = chegaram nesta etapa e não seguiram.
      </p>
      {isLoading ? (
        <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : error ? (
        <p className="text-sm text-destructive">Não consegui carregar o funil: {error instanceof Error ? error.message : "erro desconhecido"}</p>
      ) : !data?.tabelaPronta ? (
        <p className="text-sm text-muted-foreground">Sem registro ainda: falta colar o SQL das métricas uma vez no Supabase. Depois disso o funil enche sozinho.</p>
      ) : data.etapas.every((e) => e.sessoes === 0) ? (
        <p className="text-sm text-muted-foreground">Sem registro neste período ainda.</p>
      ) : (
        <>
          <div className="space-y-2">
            {data.etapas.map((e) => (
              <div key={e.event} className="grid grid-cols-[minmax(130px,220px)_1fr_auto] items-center gap-2 text-xs">
                <span className="truncate font-medium" title={e.label}>{e.label}</span>
                <span className="h-4 rounded-full bg-muted/50 overflow-hidden">
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(e.sessoes ? 4 : 0, (e.sessoes / max) * 100)}%` }} />
                </span>
                <span className="font-bold tabular-nums">
                  {e.sessoes}
                  {e.conversaoAnterior !== null && (
                    <span className="ml-1 font-normal text-muted-foreground">
                      ({(e.conversaoAnterior * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% da anterior)
                    </span>
                  )}
                  {e.pararamAqui > 0 && (
                    <span className="ml-1 font-normal text-destructive">· pararam {e.pararamAqui}</span>
                  )}
                </span>
              </div>
            ))}
          </div>
          {maiorParada && maiorParada.pararamAqui > 0 && (
            <p className="text-xs mt-3">
              Maior parada: <strong>{maiorParada.label}</strong> — {maiorParada.pararamAqui} sessões não seguiram daí.
            </p>
          )}
          {data.origens.length > 0 && (
            <p className="text-xs text-muted-foreground mt-2">
              Origem de quem viu a landing: {data.origens.map((o) => `${o.origem} (${o.sessoes})`).join(" · ")}
            </p>
          )}
        </>
      )}
    </section>
  );
}

function IndiceVideosPanel() {
  const buscar = useServerFn(getIndiceVideos);
  const marcar = useServerFn(setVideoFeito);
  const salvarVideo = useServerFn(setVideoQuestao);
  const banco = useQuestionBank();
  // Padrão dela: Hoje. Troca para 7/30 dias ou personalizado (De/Até).
  const [janela, setJanela] = useState<JanelaErradas>(1);
  const [personalizado, setPersonalizado] = useState(false);
  const hojeISO = new Date().toISOString().slice(0, 10);
  const [dataDe, setDataDe] = useState(hojeISO);
  const [dataAte, setDataAte] = useState(hojeISO);
  const periodo = personalizado ? validarPeriodo({ inicio: dataDe, fim: dataAte }) : null;
  const [material, setMaterial] = useState<string | null>(null);
  const [feitos, setFeitos] = useState<Set<string>>(new Set());
  const [vinculos, setVinculos] = useState<Map<string, VinculoVideoQuestao>>(new Map());
  const [links, setLinks] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState<string | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin", "indice-videos", personalizado ? `personalizado:${dataDe}:${dataAte}` : janela],
    queryFn: () => buscar({ data: personalizado && periodo ? { periodo } : { janela } }),
    enabled: !personalizado || Boolean(periodo),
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

      <div className="flex flex-wrap items-end gap-2 mt-3" aria-label="Filtrar por período">
        <div className="flex gap-1.5 flex-wrap">
          {([1, 7, 30] as const).map((j) => (
            <button key={j} type="button" onClick={() => { setPersonalizado(false); setJanela(j); }}
              className={cn("h-8 px-3 rounded-full text-xs font-semibold border",
                !personalizado && janela === j ? "bg-primary/15 border-primary/40 text-primary" : "bg-white/6 border-white/12 text-muted-foreground")}>
              {j === 1 ? "Hoje" : `Últimos ${j} dias`}
            </button>
          ))}
          <button type="button" onClick={() => setPersonalizado(true)}
            className={cn("h-8 px-3 rounded-full text-xs font-semibold border",
              personalizado ? "bg-primary/15 border-primary/40 text-primary" : "bg-white/6 border-white/12 text-muted-foreground")}>
            Personalizado
          </button>
        </div>
        {personalizado && (
          <>
            <label className="text-xs font-semibold text-muted-foreground">
              De
              <Input type="date" value={dataDe} max={dataAte || undefined}
                onChange={(e) => setDataDe(e.target.value)} className="mt-1 w-40" />
            </label>
            <label className="text-xs font-semibold text-muted-foreground">
              Até
              <Input type="date" value={dataAte} min={dataDe || undefined}
                onChange={(e) => setDataAte(e.target.value)} className="mt-1 w-40" />
            </label>
            {!periodo && <p className="text-xs text-destructive pb-2">Escolha De e Até, com Até depois de De (máximo 1 ano).</p>}
          </>
        )}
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
  // Padrão dela: abre só em Hoje. Outros períodos continuam como opção.
  const hojeISO = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  })();
  const [dateFrom, setDateFrom] = useState(hojeISO);
  const [dateTo, setDateTo] = useState(hojeISO);
  const [showBestDays, setShowBestDays] = useState(false);
  // Preset ativo (para destacar o botão); null = período personalizado (De/Até)
  const [activePreset, setActivePreset] = useState<string | null>("hoje");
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

  // Personalizado inválido não mostra número errado: avisa e zera a lista.
  const periodoInvalido = (() => {
    if (dateFrom && Number.isNaN(new Date(dateFrom + "T00:00:00").getTime())) return "Data inicial inválida.";
    if (dateTo && Number.isNaN(new Date(dateTo + "T00:00:00").getTime())) return "Data final inválida.";
    if (dateFrom && dateTo && dateTo < dateFrom) return "A data final está antes da inicial. Ajuste o período.";
    if (dateFrom && dateTo && (new Date(dateTo).getTime() - new Date(dateFrom).getTime()) > 366 * 86400000)
      return "Período maior que 1 ano. Escolha um período menor.";
    return null;
  })();

  const filtered = periodoInvalido ? [] : (data?.sales ?? []).filter((s) => withinRange(s.created_at));
  const totalSales = filtered.length;
  const revenue = filtered.reduce((acc, s) => acc + (s.amount ?? 0), 0);
  const uniqueBuyers = new Set(filtered.map((s) => s.user_id)).size;
  // Método antigo sem prova fica em "Não registrado" — nunca vira Pix/cartão/manual.
  const metodoResumo = (metodo: MetodoPagamento) => {
    const rows = filtered.filter((s) => s.metodo_pagamento === metodo);
    return { qtd: rows.length, valor: rows.reduce((acc, s) => acc + (s.amount ?? 0), 0) };
  };
  const metodoCounts = {
    pix: metodoResumo("pix"),
    cartao: metodoResumo("cartao"),
    manual: metodoResumo("manual"),
    nao_registrado: metodoResumo("nao_registrado"),
  };
  const pctVendas = (qtd: number) =>
    totalSales > 0 ? `${((qtd / totalSales) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% das vendas` : "—";

  // Cadastros no período (mesmo filtro De/Até) e conversão por coorte: dos
  // cadastros do período, quantos têm Pix confirmado em qualquer data.
  const registrationsInPeriod = periodoInvalido ? [] : (data?.registrations ?? []).filter((r) => withinRange(r.created_at));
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
          <Button size="sm" variant={activePreset === null && !showBestDays ? "default" : "outline"}
            onClick={() => { setActivePreset(null); setShowBestDays(false); }}
            title="Escolha as datas De e Até ao lado">
            Personalizado
          </Button>
          {(["hoje", "7", "30", "15", "mes", "tudo", "bestDays"] as const).map((p) => {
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
          Vendas confirmadas no período escolhido. Usuários ficam na tela Usuários.
        </p>
      </div>

      {periodoInvalido && (
        <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">
          ⚠️ {periodoInvalido}
        </p>
      )}

      {/* Destaque: quantas vendas e como pagaram, no período escolhido.
          Mesmo visual atual da plataforma (glass, rounded-2xl, font-display);
          só o cartão ganha a cor do método — 128 de tal cor, 104 de tal cor. */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <div className="glass rounded-2xl p-4 col-span-2 lg:col-span-1 border-2 border-primary/40 bg-gradient-to-br from-primary/15 via-transparent to-transparent">
          <p className="text-xs text-muted-foreground uppercase tracking-wider font-bold">Total de vendas</p>
          <p className="text-4xl font-display font-bold mt-1 text-primary">{totalSales}</p>
          <p className="text-sm font-bold text-success mt-1">{currency.format(revenue)}</p>
          <p className="text-xs text-muted-foreground">{uniqueBuyers} compradoras únicas</p>
        </div>
        {([
          ["Pix", metodoCounts.pix, "text-emerald-600 dark:text-emerald-300", "border-emerald-500/40 bg-gradient-to-br from-emerald-500/15 via-transparent to-transparent"],
          ["Cartão", metodoCounts.cartao, "text-sky-600 dark:text-sky-300", "border-sky-500/40 bg-gradient-to-br from-sky-500/15 via-transparent to-transparent"],
          ["Manual / WhatsApp direto", metodoCounts.manual, "text-amber-600 dark:text-amber-300", "border-amber-500/40 bg-gradient-to-br from-amber-500/15 via-transparent to-transparent"],
          ["Não registrado", metodoCounts.nao_registrado, "text-muted-foreground", "border-border bg-gradient-to-br from-muted/40 via-transparent to-transparent"],
        ] as const).map(([label, resumo, cor, cartao]) => (
          <div key={label} className={`glass rounded-2xl p-4 border ${cartao}`}>
            <p className="text-xs text-muted-foreground uppercase tracking-wider font-bold">{label}</p>
            <p className={`text-4xl font-display font-bold mt-1 ${cor}`}>{resumo.qtd}</p>
            <p className="text-sm font-bold mt-1">{currency.format(resumo.valor)}</p>
            <p className="text-xs text-muted-foreground">{pctVendas(resumo.qtd)}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground -mt-1">
        <strong>Não registrado</strong> é venda antiga sem o método gravado — fica separado, não entra em Pix, cartão nem manual.
        No <strong>cartão</strong> só entra venda de cartão confirmada e registrada; número 0 aqui não prova sozinho se está funcionando ou não.
      </p>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <div className="glass rounded-2xl p-4">
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Dias com venda</p>
          <p className="text-3xl font-display font-bold mt-1 text-primary-glow">{chartData.filter((c) => c.vendas > 0).length}</p>
        </div>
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

      <FunilSitePanel />
      <div className="glass rounded-2xl p-4">
        <h2 className="font-display font-bold mb-1">Procurando uma pessoa?</h2>
        <p className="text-sm text-muted-foreground">Aqui em Vendas ficam só números, gráficos e o funil. A lista de usuários (leads e compradores, com datas, pacote, pagamento, senha, acesso e WhatsApp) fica na tela <strong>Usuários</strong>.</p>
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

const MOTIVOS_LIBERACAO = ["sorteio", "excecao", "campanha", "interno", "liberado", "manual"];

/**
 * Estado efetivo do acesso para a tabela mostrar a verdade numa
 * leitura só: Pacote, Motivo e Situação derivam daqui, sem divergir.
 * Liberado ativo = status ativo, motivo de liberação gravado ou
 * direitos (entitlements) presentes, com expiração futura ou sem
 * expiração. Data futura solta, sem motivo nem direitos, NÃO vira
 * liberado: continua Pendente, porque a liberação não foi gravada.
 * Expirado aparece como expirado, sem esconder.
 */
function estadoAcesso(user: ProfileRow, recursos: string[] | undefined, isPaid: boolean): "pago" | "liberado" | "pendente" | "expirado" {
  const expirado = !!user.expires_at && new Date(user.expires_at).getTime() < Date.now();
  const temLiberacao =
    user.status === "ativo" ||
    MOTIVOS_LIBERACAO.includes(user.access_reason ?? "") ||
    (recursos?.length ?? 0) > 0;
  if (expirado && (isPaid || temLiberacao)) return "expirado";
  if (isPaid) return "pago";
  if (temLiberacao) return "liberado";
  return "pendente";
}

function pacoteLabel(recursos: string[] | undefined, isPaid: boolean, user?: ProfileRow): string {
  // Liberado por sorteio/exceção: mostra o que foi liberado, não
  // "sem pacote". Kit do sorteio = simulado + material/Feed.
  if (user && !isPaid && estadoAcesso(user, recursos, isPaid) === "liberado") {
    const tem = (r: string) => recursos?.includes(r) ?? false;
    const material = tem("material") || tem("feed");
    if (tem("simulado") && material) return "Kit liberado · simulado + material";
    if (tem("simulado")) return "Simulador liberado";
    if (material) return "Material liberado";
    return "Acesso liberado";
  }
  const value = pacoteDosRecursos(recursos, isPaid);
  return PACOTE_OPCOES.find((o) => o.value === value)?.label ?? "— sem pacote —";
}

function motivoAcessoLabel(user: ProfileRow, isPaid: boolean, recursos?: string[]): string {
  const estado = estadoAcesso(user, recursos, isPaid);
  if (estado === "expirado") return "Expirado";
  if (estado === "pendente") return "Pendente";
  if (estado === "pago") return "Pago";
  if (user.access_reason === "campanha") return "Liberado · campanha";
  if (user.access_reason === "sorteio") return "Liberado · ganhador da live";
  if (user.access_reason === "excecao") return "Liberado · exceção";
  if (user.access_reason === "interno") return "Liberado · interno";
  return "Liberado grátis";
}

// Sorteio/presente da live: kit completo por 30 dias, não vitalício.
// Espelha fimSorteio() de admin-sorteio.server.ts (servidor manda).
function fimSorteioLabel(): string {
  const fim = new Date(Date.now() + 30 * 24 * 3600_000);
  return fim.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// Boas-vindas de ganhador(a) de sorteio/live: prévia editável na
// confirmação; só envia se ela marcar a aprovação do envio. Nada
// dispara sozinho. Grupo do ganhador é R$ 18,90 (não confundir com
// o adicional de R$ 12,90 da oferta normal).
function mensagemSorteio(nome: string, motivo: string): string {
  const primeiro = nome.trim().split(/\s+/)[0] || "aluna";
  return (
    `Oi, ${primeiro}! 🎉 Parabéns! Você ganhou o *kit completo da CNH Fora da Caixinha* por 30 dias, até ${fimSorteioLabel()} (${motivo.toLowerCase()}).\n\n` +
    `✅ Seu acesso já está liberado: simulados e material/Feed. Aproveita ao máximo para estudar todos os dias!\n` +
    `Qualquer dúvida, a gente está à disposição aqui. 💖\n\n` +
    `💬 O grupo de estudos não está incluso no prêmio. Se você quiser participar do grupo, que ajuda muito em todo o processo da primeira habilitação, o valor é *R$ 18,90* e pode fazer toda a diferença no seu estudo. Você quer que eu te mande o link para participar do grupo?\n\n` +
    `É só entrar na plataforma com seu e-mail/CPF e sua senha. Boa sorte na prova! 🚗💨`
  );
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
    const atual = PACOTE_OPCOES.find((o) => o.value === currentValue)?.label ?? "— sem pacote —";
    if (!window.confirm(
      `Confira antes de alterar o pacote\n\n` +
      `Pessoa: ${user.display_name ?? user.email}\n` +
      `Pacote atual: ${atual}\n` +
      `Novo pacote: ${label}\n\n` +
      `Use só depois de conferir o pagamento do item a mais. ` +
      `O acesso muda na hora e, se entrar item novo, a pessoa pode receber WhatsApp automático de parabéns.\n\n` +
      `Confirmar esta alteração?`,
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
      title="Pacote da pessoa — ao trocar, aparece um resumo para confirmar"
      className={`w-full text-xs font-bold px-2.5 py-2 rounded-lg border cursor-pointer bg-card text-foreground border-border/60 ${saving ? "opacity-50" : ""}`}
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
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-card rounded-2xl max-w-md w-full shadow-xl border max-h-full min-h-0 flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-display font-bold text-lg px-6 pt-5 pb-2 shrink-0">Editar usuário</h3>
        <div className="space-y-3 px-6 pb-4 overflow-y-auto flex-1 min-h-0">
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
              <Input value={formatCpf(cpf)} onChange={(e) => setCpf(cleanCpf(e.target.value))} inputMode="numeric" maxLength={14} placeholder="000.000.000-00" />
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
        <div className="flex gap-3 px-6 py-3 shrink-0 border-t border-border bg-card">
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
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex bg-background p-4 overflow-y-auto" onClick={onClose}>
      <div className="bg-card rounded-2xl md:rounded-3xl p-4 md:p-5 max-w-2xl w-full shadow-xl border max-h-fit md:max-h-full md:overflow-y-auto relative m-auto" onClick={(e) => e.stopPropagation()}>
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

export function UsersPanel({ initialPessoaFilter = "todos" }: { initialPessoaFilter?: "todos" | "pendentes" } = {}) {
  const qc = useQueryClient();
  // Busca de Pessoas sobrevive ao F5 por um tempinho (30 min, só nesta aba);
  // o X limpa quando ela quiser. sessionStorage: fechar a aba limpa sozinho.
  const [search, setSearchState] = useState(() => {
    try {
      const raw = sessionStorage.getItem("admin-pessoas-busca");
      if (!raw) return "";
      const saved = JSON.parse(raw) as { q?: string; at?: number };
      if (!saved.q || !saved.at || Date.now() - saved.at > 30 * 60 * 1000) return "";
      return saved.q;
    } catch { return ""; }
  });
  const setSearch = (q: string) => {
    setSearchState(q);
    try {
      if (q.trim()) sessionStorage.setItem("admin-pessoas-busca", JSON.stringify({ q, at: Date.now() }));
      else sessionStorage.removeItem("admin-pessoas-busca");
    } catch { /* sem storage, busca segue na tela */ }
  };
  const [filter, setFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [passwordFilter, setPasswordFilter] = useState<string>("all");
  const [blockFilter, setBlockFilter] = useState<string>("all");
  const [compraFilter, setCompraFilter] = useState<string>("all");
  const [pessoaFilter, setPessoaFilter] = useState<"todos" | "leads" | "compradores" | "pendentes" | "sem_senha" | "bloqueados">(initialPessoaFilter);
  const [metodoFilter, setMetodoFilter] = useState<string>("all");
  const [purchaseFrom, setPurchaseFrom] = useState("");
  const [purchaseTo, setPurchaseTo] = useState("");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [expiresFrom, setExpiresFrom] = useState("");
  const [expiresTo, setExpiresTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [sortField, setSortField] = useState<"name" | "email" | "plan" | "status" | "password" | "block" | "created" | "expires" | "purchase">("created");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [resetUser, setResetUser] = useState<ProfileRow | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetLoading, setResetLoading] = useState(false);
  const [waResetLoading, setWaResetLoading] = useState(false);
  const [acessoTarget, setAcessoTarget] = useState<ProfileRow | null>(null);
  const [testeTarget, setTesteTarget] = useState<ProfileRow | null>(null);
  const [testeLoading, setTesteLoading] = useState(false);
  const [sorteioTarget, setSorteioTarget] = useState<ProfileRow | null>(null);
  const [sorteioLoading, setSorteioLoading] = useState(false);
  const [sorteioMotivo, setSorteioMotivo] = useState("Vencedora do sorteio");
  const [sorteioMensagem, setSorteioMensagem] = useState("");
  const [sorteioEnviar, setSorteioEnviar] = useState(false);
  // Exceção/personalizada: MESMA tela; sorteio abre preenchido 30 dias.
  const [excTipo, setExcTipo] = useState<"sorteio_live" | "personalizada" | "outro">("sorteio_live");
  const [excDuracao, setExcDuracao] = useState("30 dias");
  const [excFimData, setExcFimData] = useState("");
  const [excRecursos, setExcRecursos] = useState({ simulado: true, materialFeed: true, preTeste: false, grupo: false });
  const [excValor, setExcValor] = useState("0,00");
  const [excMetodo, setExcMetodo] = useState<string>("");
  const [excConfirmou, setExcConfirmou] = useState(false);
  const [excEscolhaConflito, setExcEscolhaConflito] = useState<"manter" | "resetar" | null>(null);
  const [prorrogando, setProrrogando] = useState(false);
  const [prorrogData, setProrrogData] = useState("");
  const abrirExcecao = (alvo: ProfileRow, tipo: "sorteio_live" | "personalizada" | "outro", duracao = "30 dias", motivo = "Vencedora do sorteio") => {
    setExcTipo(tipo); setExcDuracao(duracao); setExcFimData("");
    // Exceção/sorteio: pré-teste DESLIGADO por padrão (só liga de
    // propósito para aquela pessoa), grupo sempre fora.
    setExcRecursos({ simulado: true, materialFeed: true, preTeste: false, grupo: false });
    setExcValor("0,00"); setExcMetodo(""); setExcConfirmou(false); setExcEscolhaConflito(null);
    setSorteioMotivo(motivo);
    setSorteioMensagem(mensagemSorteio(alvo.display_name ?? "", motivo));
    setSorteioEnviar(false); setSorteioTarget(alvo); setAcessoTarget(null);
  };
  const fimNovoExc = excDuracao === "outra" ? (excFimData ? new Date(excFimData) : null) : fimDaLiberacao(DURACOES_EXCECAO.find((d) => d.rotulo === excDuracao)?.duracao ?? { tipo: "dias", dias: 30 });
  const [releaseTarget, setReleaseTarget] = useState<ProfileRow | null>(null);
  const [releaseMode, setReleaseMode] = useState<"gratis" | "desbloquear">("gratis");
  const [releaseReason, setReleaseReason] = useState<string>("interno");
  const [releaseDate, setReleaseDate] = useState<string>("");
  const [releaseLoading, setReleaseLoading] = useState(false);
  const [pixTarget, setPixTarget] = useState<ProfileRow | null>(null);
  const [pixAmount, setPixAmount] = useState<string>("37.00");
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

  // Tela única Usuários e compradores: vendas completas (mesma fonte da
  // antiga lista de Compradores) juntadas à pessoa pelo user_id.
  const salesFn = useServerFn(getSalesReport);
  const { data: salesReport } = useQuery({
    queryKey: ["admin", "sales"],
    queryFn: async () => {
      const result = await salesFn({ data: undefined });
      return { sales: (result.sales ?? []) as SaleRow[] };
    },
  });
  const allSales = salesReport?.sales ?? [];
  const paidTx = allSales;
  const salesByUser = new Map<string, SaleRow[]>();
  for (const sale of allSales) {
    const arr = salesByUser.get(sale.user_id) ?? [];
    arr.push(sale);
    salesByUser.set(sale.user_id, arr);
  }
  const latestSale = (u: ProfileRow): SaleRow | null => {
    const arr = salesByUser.get(u.id);
    if (!arr?.length) return null;
    return [...arr].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  };
  const metodoCounts = {
    pix: allSales.filter((x) => x.metodo_pagamento === "pix").length,
    cartao: allSales.filter((x) => x.metodo_pagamento === "cartao").length,
    manual: allSales.filter((x) => x.metodo_pagamento === "manual").length,
    nao_registrado: allSales.filter((x) => x.metodo_pagamento === "nao_registrado").length,
  };
  const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const fmtDataHora = (iso: string) =>
    `${new Date(iso).toLocaleDateString("pt-BR")} ${new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;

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
  // Atalhos da tela Pessoas — definições dela, sem misturar lead com pendente:
  // Comprador = pagou (compra concluída ou acesso por pagamento).
  // Pendente = escolheu plano/pacote e não pagou (status pendente_pagamento, sem pagamento).
  // Lead = entrou/cadastrou e nem escolheu pacote (não é comprador, não é pendente
  //        e não tem acesso liberado grátis/campanha).
  const isComprador = (u: ProfileRow) =>
    isPaid(u) || salesByUser.get(u.id)?.some((x) => x.status === "CONCLUIDA") === true;
  const isLiberadoAtivo = (u: ProfileRow) =>
    estadoAcesso(u, pacotesUsuarios[u.id], isPaid(u)) === "liberado";
  const isPendente = (u: ProfileRow) =>
    !isComprador(u) && !isLiberadoAtivo(u) &&
    (u.status === "pendente_pagamento" ||
      salesByUser.get(u.id)?.some((x) => x.status !== "CONCLUIDA") === true);
  const isLead = (u: ProfileRow) => !isComprador(u) && !isPendente(u) && !isLiberadoAtivo(u) && u.status !== "ativo";
  const pessoaPredicates: Record<typeof pessoaFilter, (u: ProfileRow) => boolean> = {
    todos: () => true,
    leads: isLead,
    compradores: isComprador,
    pendentes: isPendente,
    sem_senha: (u) => u.needs_new_password === true,
    bloqueados: (u) => u.access_status === "blocked",
  };
  const pessoaCounts = {
    todos: users.length,
    leads: users.filter(pessoaPredicates.leads).length,
    compradores: users.filter(pessoaPredicates.compradores).length,
    pendentes: users.filter(pessoaPredicates.pendentes).length,
    sem_senha: users.filter(pessoaPredicates.sem_senha).length,
    bloqueados: users.filter(pessoaPredicates.bloqueados).length,
  };
  const userPlanMap = new Map(paidTx.map((t) => [t.user_id, t.plan_type]));

  const filtered = users.filter((u) => {
    if (!pessoaPredicates[pessoaFilter](u)) return false;
    if (filter !== "all" && u.employment_status !== filter) return false;
    if (statusFilter === "pago_real" && estadoAcesso(u, pacotesUsuarios[u.id], isPaid(u)) !== "pago") return false;
    if (statusFilter === "liberado" && !isLiberadoAtivo(u)) return false;
    if (statusFilter !== "all" && statusFilter !== "pago_real" && statusFilter !== "liberado" && u.status !== statusFilter) return false;
    if (passwordFilter === "sem_senha" && (u.needs_new_password !== true)) return false;
    if (passwordFilter === "com_senha" && u.needs_new_password === true) return false;
    if (blockFilter === "bloqueados" && u.access_status !== "blocked") return false;
    const sale = latestSale(u);
    if (compraFilter === "compradores" && !sale) return false;
    if (compraFilter === "sem_compra" && sale) return false;
    if (metodoFilter !== "all" && sale?.metodo_pagamento !== metodoFilter) return false;
    if (purchaseFrom || purchaseTo) {
      if (!sale) return false;
      const t = new Date(sale.created_at).getTime();
      if (purchaseFrom && t < new Date(purchaseFrom + "T00:00:00").getTime()) return false;
      if (purchaseTo && t > new Date(purchaseTo + "T23:59:59").getTime()) return false;
    }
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
    const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const q = norm(search);
    const email = norm(u.email ?? "");
    // E-mail pesquisado mostra só aquela pessoa: com @, compara só o e-mail
    // (exato ou trecho dele) — nunca nome/telefone/CPF, que traziam um monte
    // de gente pelos números dentro do e-mail (ex.: ...1234@gmail.com).
    if (q.includes("@")) return email === q || email.includes(q);
    // Telefone/CPF só quando a busca é de número (sem letras).
    const qDigits = search.replace(/\D/g, "");
    if (!/[a-z]/i.test(search) && qDigits.length >= 3) {
      return (u.cpf ?? "").replace(/\D/g, "").includes(qDigits) ||
        telefoneCasaBusca(u.phone, qDigits);
    }
    // Nome/e-mail por palavras: todas precisam estar na mesma pessoa.
    const hay = `${norm(u.display_name ?? "")} ${email}`;
    return q.split(/\s+/).every((parte) => hay.includes(parte));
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
        case "purchase": return latestSale(u)?.created_at ?? "";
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
      Motivo: motivoAcessoLabel(u, isPaid(u), pacotesUsuarios[u.id]),
      "Situação profissional":
        u.employment_status === "outro"
          ? `Outros: ${u.employment_other ?? ""}`
          : EMPLOYMENT_LABELS[u.employment_status ?? ""] ?? (u.employment_status ?? ""),
      "Como conheceu": comoConheceuLabel(u.como_conheceu),
      "Data de cadastro": new Date(u.created_at).toLocaleString("pt-BR"),
      "Data de compra": latestSale(u) ? new Date(latestSale(u)!.created_at).toLocaleString("pt-BR") : "",
      "Pacote comprado": latestSale(u) ? salesPlanLabel(latestSale(u)!.plan_type) : "",
      Pagamento: latestSale(u) ? METODO_PAGAMENTO_LABEL[latestSale(u)!.metodo_pagamento] : "",
      Valor: latestSale(u)?.amount ?? "",
      "Status da compra": latestSale(u) ? (latestSale(u)!.status === "CONCLUIDA" ? "Pago" : latestSale(u)!.status) : "",
      Acesso: latestSale(u) ? (latestSale(u)!.acesso_liberado === null ? "Sem registro" : latestSale(u)!.acesso_liberado ? "Liberado" : "Não liberado") : "",
      "Mensagem de compra": latestSale(u)?.mensagem_compra ?? "",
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
    field: "name" | "email" | "plan" | "status" | "password" | "block" | "created" | "expires" | "purchase";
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
    <div className="glass rounded-2xl p-3 sm:p-4 space-y-3 min-w-0 overflow-hidden">
      {/* Ordem do topo: 1 controles coloridos com quantidade,
          2 setinha dos filtros, 3 lupa de busca, 4 contatos.
          Sem escrita ocupando espaço; nome completo no hover. */}
      {/* Atalhos com a cor de cada categoria, no mesmo visual atual
          (pílula rounded-full); selecionado preenche com a cor dela. */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar usuários">
        {([
          ["todos", "Todos", "border-primary/40 bg-primary/10 text-primary", "border-primary bg-primary text-primary-foreground"],
          ["leads", "Leads", "border-pink-500/40 bg-pink-500/10 text-pink-600 dark:text-pink-300", "border-pink-500 bg-pink-500 text-white"],
          ["compradores", "Compradores", "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300", "border-emerald-500 bg-emerald-500 text-white"],
          ["pendentes", "Pendentes", "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300", "border-amber-500 bg-amber-500 text-white"],
          ["sem_senha", "Sem senha", "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-300", "border-red-500 bg-red-500 text-white"],
          ["bloqueados", "Bloqueados", "border-zinc-500/40 bg-zinc-500/10 text-zinc-600 dark:text-zinc-300", "border-zinc-500 bg-zinc-500 text-white"],
        ] as const).map(([id, label, cor, corAtiva]) => (
          <button key={id} type="button" role="tab" aria-selected={pessoaFilter === id}
            title={label} aria-label={label}
            onClick={() => { setPessoaFilter(id); setPage(1); }}
            className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold",
              pessoaFilter === id ? corAtiva : cor)}>
            {label} <span className="tabular-nums opacity-80">({pessoaCounts[id].toLocaleString("pt-BR")})</span>
          </button>
        ))}
      </div>
      <details className="rounded-xl border border-border/40 px-2 py-1.5">
        <summary aria-label="Filtros avançados" title="Filtros avançados: ocupação, motivo, senha, situação, compra, pagamento e datas" className="flex h-7 w-7 cursor-pointer list-none items-center justify-center rounded-full border border-violet-500/40 bg-violet-500/10 text-violet-600 dark:text-violet-300 [&::-webkit-details-marker]:hidden"><ChevronDown className="h-4 w-4" /></summary>
      <div className="flex flex-wrap items-end gap-3 pt-3">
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
        <div className="min-w-[140px]">
          <Label className="text-xs">Compra</Label>
          <select value={compraFilter} onChange={(e) => { setCompraFilter(e.target.value); setPage(1); }}
            className="flex h-9 w-full rounded-md border border-border/20 bg-card/60 backdrop-blur-md px-3 py-1 text-sm text-foreground shadow-sm">
            <option className="bg-card text-foreground" value="all">Todos</option>
            <option className="bg-card text-foreground" value="compradores">Só compradores</option>
            <option className="bg-card text-foreground" value="sem_compra">Sem compra</option>
          </select>
        </div>
        <div className="min-w-[140px]">
          <Label className="text-xs">Pagamento</Label>
          <select value={metodoFilter} onChange={(e) => { setMetodoFilter(e.target.value); setPage(1); }}
            className="flex h-9 w-full rounded-md border border-border/20 bg-card/60 backdrop-blur-md px-3 py-1 text-sm text-foreground shadow-sm">
            <option className="bg-card text-foreground" value="all">Todos</option>
            <option className="bg-card text-foreground" value="pix">Pix</option>
            <option className="bg-card text-foreground" value="cartao">Cartão</option>
            <option className="bg-card text-foreground" value="manual">Manual</option>
            <option className="bg-card text-foreground" value="nao_registrado">Não registrado</option>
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

      {/* Filtro por data recolhido atrás da setinha: abre só ao clicar,
          compacto. Bolinha com a quantidade avisa quando há data ativa,
          para o filtro não ficar escondido e esquecido. */}
      <details className="border-t border-border/20 pt-2 [&[open]>summary_.setinha-data]:rotate-180">
        <summary aria-label="Filtro por data" title="Filtro por data: cadastro, expiração e compra"
          className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-600 dark:text-sky-300 [&::-webkit-details-marker]:hidden">
          <CalendarClock className="h-3.5 w-3.5" />
          Datas
          {(createdFrom || createdTo || expiresFrom || expiresTo || purchaseFrom || purchaseTo) && (
            <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-500 px-1 text-[10px] font-bold tabular-nums text-white">
              {[createdFrom, createdTo, expiresFrom, expiresTo, purchaseFrom, purchaseTo].filter(Boolean).length}
            </span>
          )}
          <ChevronDown className="setinha-data h-3.5 w-3.5 transition-transform" />
        </summary>
        <div className="flex flex-wrap items-end gap-2 pt-2">
          <div>
            <Label className="text-xs">Cadastro de</Label>
            <Input type="date" value={createdFrom} onChange={(e) => { setCreatedFrom(e.target.value); setPage(1); }} className="h-9 w-36" />
          </div>
          <div>
            <Label className="text-xs">Cadastro até</Label>
            <Input type="date" value={createdTo} onChange={(e) => { setCreatedTo(e.target.value); setPage(1); }} className="h-9 w-36" />
          </div>
          <div>
            <Label className="text-xs">Expiração de</Label>
            <Input type="date" value={expiresFrom} onChange={(e) => { setExpiresFrom(e.target.value); setPage(1); }} className="h-9 w-36" />
          </div>
          <div>
            <Label className="text-xs">Expiração até</Label>
            <Input type="date" value={expiresTo} onChange={(e) => { setExpiresTo(e.target.value); setPage(1); }} className="h-9 w-36" />
          </div>
          <div>
            <Label className="text-xs">Compra de</Label>
            <Input type="date" value={purchaseFrom} onChange={(e) => { setPurchaseFrom(e.target.value); setPage(1); }} className="h-9 w-36" />
          </div>
          <div>
            <Label className="text-xs">Compra até</Label>
            <Input type="date" value={purchaseTo} onChange={(e) => { setPurchaseTo(e.target.value); setPage(1); }} className="h-9 w-36" />
          </div>
          {(createdFrom || createdTo || expiresFrom || expiresTo || purchaseFrom || purchaseTo) && (
            <Button variant="ghost" size="sm" onClick={() => { setCreatedFrom(""); setCreatedTo(""); setExpiresFrom(""); setExpiresTo(""); setPurchaseFrom(""); setPurchaseTo(""); setPage(1); }}>
              Limpar datas
            </Button>
          )}
        </div>
      </details>
      </details>

      <div className="relative w-full max-w-[340px]">
        <Search className="h-4 w-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input id="search" aria-label="Buscar usuário por nome, e-mail, telefone ou CPF" title="Buscar por nome, e-mail, telefone ou CPF" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Buscar por nome, e-mail, telefone ou CPF…" className="pl-8 pr-9 h-9 text-sm" />
        {search && (
          <button type="button" aria-label="Limpar busca" title="Limpar busca"
            onClick={() => { setSearch(""); setPage(1); }}
            className="absolute right-1 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full text-base font-bold text-muted-foreground hover:bg-muted hover:text-foreground">×</button>
        )}
      </div>
      {search.trim() && !isLoading && (
        <p className="text-sm font-semibold" role="status">
          {filtered.length === 0
            ? <>Ninguém encontrado para “{search.trim()}”. Confira o nome, e-mail ou telefone ou toque no × para limpar.</>
            : filtered.length === 1
              ? <>1 usuário encontrado para “{search.trim()}”.</>
              : <>{filtered.length} usuários encontrados para “{search.trim()}”.</>}
        </p>
      )}

      <div className="text-xs text-muted-foreground">
        {isLoading ? "Carregando…" : (
          <span>
            {filtered.length} de {users.length} usuários &middot;
            <span className="text-success font-semibold"> {users.filter(u => estadoAcesso(u, pacotesUsuarios[u.id], isPaid(u)) === "pago").length} pago</span>
            &middot;
            <span className="text-warning"> {users.filter(u => isLiberadoAtivo(u)).length} liberado grátis/campanha</span>
            &middot;
            <span className="text-warning"> {users.filter(u => u.status === "pendente_pagamento").length} pendente</span>
            &middot;
            <span className="text-destructive"> {users.filter(u => u.needs_new_password === true).length} sem senha</span>
            &middot;
            <span className="text-destructive font-semibold"> {users.filter(u => u.access_status === "blocked").length} bloqueados</span>
            <span className="block mt-1">Pagaram por: Pix {metodoCounts.pix} · Cartão {metodoCounts.cartao} · Manual {metodoCounts.manual}{metodoCounts.nao_registrado > 0 ? ` · Não registrado ${metodoCounts.nao_registrado}` : ""} · {allSales.length} compras</span>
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
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 p-4" onClick={() => setDeleteTarget(null)}>
          <div className="bg-card rounded-2xl p-6 max-w-sm w-full shadow-xl border max-h-full min-h-0 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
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

      {/* Celular: cartão por pessoa, tudo visível sem rolagem lateral */}
      <div className="md:hidden space-y-2">
        {paginatedUsers.map((u) => {
          const sale = latestSale(u);
          const wa = phoneForWhatsApp(u.phone);
          return (
            <div key={u.id} className="rounded-lg border border-border/40 p-3 text-xs space-y-1.5">
              <div className="flex items-start gap-2">
                <input type="checkbox" checked={selected.has(u.id)} onChange={() => toggleSelect(u.id)} className="mt-0.5" />
                <span className="font-semibold break-words flex-1">{u.display_name ?? "—"}</span>
                {sale && <MetodoPagamentoBadge metodo={sale.metodo_pagamento} />}
              </div>
              <p className="text-muted-foreground">Cadastro: {fmtDataHora(u.created_at)} · Compra: {sale ? fmtDataHora(sale.created_at) : "sem compra"}</p>
              <p className="break-all">{u.email ?? "—"}</p>
              <p>{formatPhoneBR(u.phone)}{u.cpf ? ` · CPF ${u.cpf}` : ""}</p>
              {sale && <p>{salesPlanLabel(sale.plan_type)} · {currency.format(sale.amount ?? 0)} · {sale.status === "CONCLUIDA" ? "Pago" : sale.status} · Acesso: {sale.acesso_liberado === null ? "Sem registro" : sale.acesso_liberado ? "Liberado" : "Não liberado"} · Mensagem: {{ enviada: "Enviada", pendente: "Pendente", falhou: "Falhou", sem_registro: "Sem registro" }[sale.mensagem_compra]}</p>}
              <div className="rounded-lg bg-muted/30 px-2.5 py-2 space-y-1">
                <p><strong>Pacote:</strong> {pacoteLabel(pacotesUsuarios[u.id], isPaid(u), u)}</p>
                <p><strong>Motivo:</strong> {motivoAcessoLabel(u, isPaid(u), pacotesUsuarios[u.id])}{u.free_trial_enabled === true ? " · Teste grátis ligado" : ""}</p>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-muted-foreground">Situação:</span>
                  <BlockStatusSelect user={u} onRefresh={() => qc.invalidateQueries({ queryKey: ["admin", "profiles"] })} />
                  <span className={u.needs_new_password ? "text-destructive font-semibold" : "text-success font-semibold"}>{u.needs_new_password ? "Sem senha" : "Senha OK"}</span>
                </div>
              </div>
              <p className="text-muted-foreground">{u.employment_status === "outro" ? `Outro: ${u.employment_other ?? ""}` : EMPLOYMENT_LABELS[u.employment_status ?? ""] ?? (u.employment_status ?? "—")} · {comoConheceuLabel(u.como_conheceu)} · Expira: {u.expires_at ? new Date(u.expires_at).toLocaleDateString("pt-BR") : "—"}</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {wa ? (
                  <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" aria-label={`Abrir conversa no WhatsApp com ${u.display_name ?? "usuário"}`} className="inline-flex min-h-9 items-center gap-1.5 text-xs font-bold text-white bg-[#25d366] px-3 py-1.5 rounded-full shadow-sm active:scale-[0.98]">
                    <MessageCircle className="h-4 w-4" /> Abrir WhatsApp
                  </a>
                ) : <span className="text-[11px] text-muted-foreground self-center">Sem telefone</span>}
                <Button size="sm" onClick={() => setAcessoTarget(u)}><BadgeDollarSign className="h-3.5 w-3.5 mr-1" /> Acesso e pagamento</Button>
                {u.status === "ativo" && u.access_status !== "blocked" && (
                  <Button variant="outline" size="sm" onClick={async () => {
                    if (!window.confirm(`Confira antes de desativar\n\nPessoa: ${u.display_name ?? u.email}\nEfeito: ela perde o acesso e volta para pendente.\n\nConfirmar a desativação?`)) return;
                    try { await deactivateUser({ data: { userId: u.id } }); toast.success("Usuário desativado"); qc.invalidateQueries({ queryKey: ["admin", "profiles"] }); }
                    catch (err) { toast.error(err instanceof Error ? err.message : "Erro ao desativar"); }
                  }}><XCircle className="h-3.5 w-3.5 mr-1" /> Desativar acesso</Button>
                )}
                <Button variant="outline" size="sm" onClick={() => setEditTarget(u)}><Pencil className="h-3.5 w-3.5 mr-1" /> Editar</Button>
                <Button variant="outline" size="sm" onClick={() => { setResetUser(u); setNewPassword(""); }}><KeyRound className="h-3.5 w-3.5 mr-1" /> Senha</Button>
                <Button variant="outline" size="sm" onClick={() => setDeleteTarget(u)}><UserX className="h-3.5 w-3.5 mr-1" /> Excluir</Button>
              </div>
            </div>
          );
        })}
        {!isLoading && filtered.length === 0 && <p className="text-center text-muted-foreground py-6 text-sm">Nenhum usuário encontrado.</p>}
      </div>

      {/* Computador: tabela com rolagem horizontal própria, sem espremer
          as colunas nem estourar a tela; datas no começo. */}
      <p className="hidden md:block text-[11px] text-muted-foreground -mb-2">↔ Arraste a tabela para o lado para ver todas as colunas. A coluna Ações fica fixa à direita.</p>
      <div className="hidden md:block max-w-full rounded-lg border border-border/40 overflow-x-auto overscroll-x-contain [scrollbar-width:thin]">
        <table className="w-full min-w-[1934px] table-fixed text-[13px] leading-snug">
          {/* Larguras mínimas por coluna: a pílula do telefone e os selos
              de Motivo/Situação/Senha cabem inteiros, sem invadir a coluna
              vizinha. Motivo tem 248px porque "Liberado · ganhador da
              live" é o selo mais comprido; Situação 140px para "Trial
              expirado" e Senha 92px para "Sem senha". Se não couber na
              tela, rola na horizontal. */}
          <colgroup>
            <col className="w-[36px]" /><col className="w-[92px]" /><col className="w-[92px]" />
            <col className="w-[130px]" /><col className="w-[190px]" /><col className="w-[150px]" />
            <col className="w-[96px]" /><col className="w-[76px]" /><col className="w-[168px]" />
            <col className="w-[248px]" /><col className="w-[140px]" /><col className="w-[92px]" />
            <col className="w-[128px]" /><col className="w-[128px]" /><col className="w-[168px]" />
          </colgroup>
          <thead className="bg-background/50 text-[10px] uppercase text-muted-foreground">
            <tr>
              <th className="px-1 py-2"><input type="checkbox" checked={allOnPageSelected} onChange={toggleSelectAllPage} title="Selecionar todos da página" /></th>
              <SortableTh field="created" label="Cadastro" />
              <SortableTh field="purchase" label="Compra" />
              <SortableTh field="name" label="Nome" />
              <SortableTh field="email" label="E-mail" />
              <th className="text-left px-1 py-2">Pacote comprado</th>
              <th className="text-left px-1 py-2">Pagamento</th>
              <th className="text-left px-1 py-2">Valor</th>
              <th className="text-left px-1 py-2">Telefone / WhatsApp</th>
              <SortableTh field="status" label="Motivo" />
              <SortableTh field="block" label="Situação" />
              <SortableTh field="password" label="Senha" />
              <th className="text-left px-1 py-2">CPF / Ocupação</th>
              <th className="text-left px-1 py-2">Como conheceu / Expira</th>
              <th className="sticky right-0 z-20 bg-background text-right px-2 py-2 shadow-[-8px_0_12px_-8px_rgba(0,0,0,0.45)]">Ações</th>
            </tr>
          </thead>
          <tbody>
            {paginatedUsers.map((u) => {
              const sale = latestSale(u);
              const wa = phoneForWhatsApp(u.phone);
              const nCompras = salesByUser.get(u.id)?.length ?? 0;
              return (
                <tr key={u.id} className="border-t border-border/30 align-top">
                  <td className="px-1 py-1.5"><input type="checkbox" checked={selected.has(u.id)} onChange={() => toggleSelect(u.id)} /></td>
                  <td className="px-1 py-1.5 break-words">{fmtDataHora(u.created_at)}</td>
                  <td className="px-1 py-1.5 break-words">{sale ? <>{fmtDataHora(sale.created_at)}{nCompras > 1 && <span className="text-muted-foreground"> ({nCompras} compras)</span>}</> : <span className="text-muted-foreground">sem compra</span>}</td>
                  <td className="px-1 py-1.5 break-words font-medium">{u.display_name ?? "—"}</td>
                  <td className="px-1 py-1.5 break-all">{u.email ?? "—"}</td>
                  <td className="px-1 py-1.5">
                    <span className="font-semibold">{pacoteLabel(pacotesUsuarios[u.id], isPaid(u), u)}</span>{u.free_trial_enabled === true && <span className="block text-primary font-semibold">Teste grátis ligado</span>}
                    {sale && <p className="text-muted-foreground mt-0.5">{sale.status === "CONCLUIDA" ? "Pago" : sale.status} · {sale.acesso_liberado === null ? "Acesso sem registro" : sale.acesso_liberado ? "Liberado" : "Não liberado"} · Msg: {{ enviada: "Enviada", pendente: "Pendente", falhou: "Falhou", sem_registro: "Sem registro" }[sale.mensagem_compra]}</p>}
                  </td>
                  <td className="px-1 py-1.5">{sale ? <MetodoPagamentoBadge metodo={sale.metodo_pagamento} /> : "—"}</td>
                  <td className="px-1 py-1.5 break-words">{sale ? currency.format(sale.amount ?? 0) : "—"}</td>
                  <td className="px-1 py-1.5 whitespace-nowrap">
                    {wa ? (
                      <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer"
                        aria-label={`Abrir conversa no WhatsApp com ${u.display_name ?? "usuário"}`}
                        title={`Abrir conversa no WhatsApp com ${u.display_name ?? "usuário"}`}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#25d366] px-2.5 py-1 text-[11px] font-bold text-white shadow-sm hover:brightness-95 active:scale-[0.98]">
                        <MessageCircle className="h-3.5 w-3.5 shrink-0" /> {formatPhoneBR(u.phone)}
                      </a>
                    ) : <span className="text-muted-foreground">{u.phone ? `${u.phone} (conferir)` : "sem telefone"}</span>}
                  </td>
                  <td className="px-1 py-1.5 whitespace-nowrap overflow-hidden"><span title={motivoAcessoLabel(u, isPaid(u), pacotesUsuarios[u.id])} className={`inline-flex max-w-full whitespace-nowrap rounded-full border px-2 py-0.5 font-bold ${estadoAcesso(u, pacotesUsuarios[u.id], isPaid(u)) === "pago" ? "text-success bg-success/10 border-success/30" : estadoAcesso(u, pacotesUsuarios[u.id], isPaid(u)) === "liberado" ? "text-warning bg-warning/10 border-warning/30" : "text-muted-foreground bg-muted/40 border-border/40"}`}>{motivoAcessoLabel(u, isPaid(u), pacotesUsuarios[u.id])}</span></td>
                  <td className="px-1 py-1.5 whitespace-nowrap"><BlockStatusSelect user={u} onRefresh={() => qc.invalidateQueries({ queryKey: ["admin", "profiles"] })} /></td>
                  <td className="px-1 py-1.5 whitespace-nowrap">
                    <span className={u.needs_new_password ? "text-destructive font-semibold" : "text-success font-semibold"}>{u.needs_new_password ? "Sem senha" : "OK"}</span>
                  </td>
                  <td className="px-1 py-1.5 break-words">{u.cpf ?? "—"}<br /><span className="text-muted-foreground">{u.employment_status === "outro" ? `Outro: ${u.employment_other ?? ""}` : EMPLOYMENT_LABELS[u.employment_status ?? ""] ?? (u.employment_status ?? "—")}</span></td>
                  <td className="px-1 py-1.5 break-words">{comoConheceuLabel(u.como_conheceu)}<br /><span className="text-muted-foreground">{u.expires_at ? new Date(u.expires_at).toLocaleDateString("pt-BR") : "—"}</span></td>
                  <td className="sticky right-0 z-10 bg-card px-2 py-1.5 shadow-[-8px_0_12px_-8px_rgba(0,0,0,0.45)]">
                    <div className="flex flex-col gap-1.5">
                      <button title="Abrir Acesso e pagamento desta pessoa" onClick={() => setAcessoTarget(u)} className="inline-flex w-full items-center justify-center gap-1.5 h-9 px-2 rounded-md bg-primary text-primary-foreground text-xs font-bold hover:opacity-90"><BadgeDollarSign className="h-4 w-4" /> Acesso</button>
                      <div className="flex gap-1">
                      {u.status === "ativo" && (
                        <button title="Desativar acesso" aria-label="Desativar acesso" onClick={async () => {
                          if (!window.confirm(`Confira antes de desativar\n\nPessoa: ${u.display_name ?? u.email}\nEfeito: ela perde o acesso e volta para pendente.\n\nConfirmar a desativação?`)) return;
                          try { await deactivateUser({ data: { userId: u.id } }); toast.success("Usuário desativado"); qc.invalidateQueries({ queryKey: ["admin", "profiles"] }); }
                          catch (err) { toast.error(err instanceof Error ? err.message : "Erro ao desativar"); }
                        }} className="inline-flex items-center justify-center h-9 flex-1 min-w-9 rounded-md border border-border/50 bg-background/60 text-success hover:bg-success/10"><CheckCircle2 className="h-4 w-4" /></button>
                      )}
                      {u.access_status === "blocked" && (
                        <button title="Desbloquear conta" aria-label="Desbloquear conta" onClick={() => { setReleaseMode("desbloquear"); setReleaseReason(u.access_reason ?? "interno"); setReleaseDate(u.expires_at ? new Date(u.expires_at).toISOString().slice(0, 10) : ""); setReleaseTarget(u); }} className="inline-flex items-center justify-center h-9 flex-1 min-w-9 rounded-md border border-border/50 bg-background/60 text-warning hover:bg-warning/10"><LockOpen className="h-4 w-4" /></button>
                      )}
                      <button title="Editar dados (nome, e-mail, CPF, telefone, ocupação, expiração)" aria-label="Editar dados (nome, e-mail, CPF, telefone, ocupação, expiração)" onClick={() => setEditTarget(u)} className="inline-flex items-center justify-center h-9 flex-1 min-w-9 rounded-md border border-border/50 bg-background/60 text-muted-foreground hover:bg-background/80"><Pencil className="h-4 w-4" /></button>
                      <button title="Redefinir senha" aria-label="Redefinir senha" onClick={() => { setResetUser(u); setNewPassword(""); }} className="inline-flex items-center justify-center h-9 flex-1 min-w-9 rounded-md border border-border/50 bg-background/60 text-muted-foreground hover:bg-background/80"><KeyRound className="h-4 w-4" /></button>
                      <button title="Excluir usuário" aria-label="Excluir usuário" onClick={() => setDeleteTarget(u)} className="inline-flex items-center justify-center h-9 flex-1 min-w-9 rounded-md border border-border/50 bg-background/60 text-muted-foreground hover:text-destructive hover:bg-background/80"><UserX className="h-4 w-4" /></button>
                      </div>
                    </div>
                  </td>
                </tr>
              );
            })}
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
        <DialogContent className="max-h-[calc(100%-2rem)] overflow-y-auto flex flex-col [&>*]:shrink-0">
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
            <DialogFooter className="sticky bottom-0 bg-card pt-3 pb-1 z-10">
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


      <Dialog open={!!acessoTarget} onOpenChange={(o) => { if (!o) setAcessoTarget(null); }}>
        <DialogContent className="max-h-[calc(100%-2rem)] overflow-y-auto flex flex-col [&>*]:shrink-0 sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Acesso e pagamento</DialogTitle>
            <DialogDescription>
              Escolha pelo que aconteceu de verdade. Nada é executado neste clique: cada opção abre um resumo para você confirmar.
            </DialogDescription>
          </DialogHeader>
          {acessoTarget && (
            <div className="space-y-3">
              <div className="rounded-xl border border-border/50 bg-muted/30 p-3 text-sm">
                <p className="font-bold">{acessoTarget.display_name ?? "Sem nome"}</p>
                <p className="break-all text-muted-foreground">{acessoTarget.email ?? "Sem e-mail"}</p>
                <p className="mt-1">
                  Hoje: <strong>{motivoAcessoLabel(acessoTarget, isPaid(acessoTarget), pacotesUsuarios[acessoTarget.id])}</strong>
                  {" · "}Pacote: <strong>{pacoteLabel(pacotesUsuarios[acessoTarget.id], isPaid(acessoTarget), acessoTarget)}</strong>
                  {acessoTarget.free_trial_enabled === true ? " · Teste grátis ligado" : ""}
                </p>
                {latestSale(acessoTarget) && (
                  <p className="text-muted-foreground">
                    Última compra registrada: {currency.format(latestSale(acessoTarget)!.amount ?? 0)} · {METODO_PAGAMENTO_LABEL[latestSale(acessoTarget)!.metodo_pagamento]}
                  </p>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <section className="rounded-xl border-2 border-primary/50 bg-primary/5 p-3 space-y-2 sm:col-span-2">
                  <h3 className="font-bold">🎁 Sorteio/presente — kit completo por 30 dias</h3>
                  <p className="text-xs text-muted-foreground">
                    Para a sorteada da live: <strong>kit de 30 dias</strong> (simulado e material/Feed; sem grupo e sem pré-teste automático — grupo é só de quem pagou ou link manual seu, e pré-teste só se você ligar o interruptor para ela ou mandar o link de 24h)
                    por <strong>30 dias, até {fimSorteioLabel()}</strong>. <strong>Não é vitalício</strong> e{" "}
                    <strong>não registra venda</strong>. Quando acabar, o acesso fecha sozinho e ela volta para a oferta.
                  </p>
                  <Button className="w-full" onClick={() => abrirExcecao(acessoTarget, "sorteio_live")}>Dar kit completo de sorteio (30 dias)</Button>
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="outline" onClick={() => abrirExcecao(acessoTarget, "personalizada", "3 dias", "Exceção personalizada")}>Exceção personalizada</Button>
                    <Button variant="outline" onClick={() => abrirExcecao(acessoTarget, "outro", "1 hora", "Teste de 1 hora")}>Teste de 1 hora</Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">Mesma tela: duração 1 hora a 1 ano/outra data, interruptores e valor menor pago registrado como exceção (não vira venda). Pré-teste nasce desligado: ligue só para quem você decidir. Grupo nunca entra por aqui.</p>
                </section>

                {(acessoTarget.access_reason === "sorteio" || acessoTarget.access_reason === "excecao") && (
                  <section className="rounded-xl border-2 border-emerald-500/40 bg-emerald-500/10 p-3 space-y-2 sm:col-span-2">
                    <h3 className="font-bold">⏳ Exceção ativa — prorrogar</h3>
                    <p className="text-xs text-muted-foreground">
                      Acesso atual até <strong>{acessoTarget.expires_at ? new Date(acessoTarget.expires_at).toLocaleDateString("pt-BR") : "—"}</strong>.
                      Prorrogar só muda a data de fim: simulado, material e o pré-teste ficam do jeito que você deixou para esta pessoa, grupo continua desligado e nada vira venda.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {[7, 15, 30].map((dias) => (
                        <Button key={dias} type="button" size="sm" variant="outline" disabled={prorrogando} onClick={async () => {
                          setProrrogando(true);
                          try {
                            const { prorrogarExcecao } = await import("@/lib/admin-sorteio.server");
                            const res = await prorrogarExcecao({ data: { userId: acessoTarget.id, dias } });
                            toast.success(`Exceção prorrogada até ${new Date(res.expiresAt).toLocaleDateString("pt-BR")}. Nada mais mudou para esta pessoa.`);
                            setAcessoTarget(null);
                            qc.invalidateQueries({ queryKey: ["admin", "profiles"] });
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Erro ao prorrogar a exceção");
                          } finally { setProrrogando(false); }
                        }}>Prorrogar +{dias} dias</Button>
                      ))}
                      <Input type="date" aria-label="Prorrogar até a data" className="w-auto" value={prorrogData} onChange={(e) => setProrrogData(e.target.value)} />
                      <Button type="button" size="sm" disabled={prorrogando || !prorrogData} onClick={async () => {
                        setProrrogando(true);
                        try {
                          const { prorrogarExcecao } = await import("@/lib/admin-sorteio.server");
                          const res = await prorrogarExcecao({ data: { userId: acessoTarget.id, fimIso: new Date(`${prorrogData}T23:59:59-03:00`).toISOString() } });
                          toast.success(`Exceção prorrogada até ${new Date(res.expiresAt).toLocaleDateString("pt-BR")}. Nada mais mudou para esta pessoa.`);
                          setAcessoTarget(null);
                          qc.invalidateQueries({ queryKey: ["admin", "profiles"] });
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : "Erro ao prorrogar a exceção");
                        } finally { setProrrogando(false); }
                      }}>Prorrogar até esta data</Button>
                    </div>
                  </section>
                )}

                <section className="rounded-xl border border-warning/40 bg-warning/5 p-3 space-y-2">
                  <h3 className="font-bold">Liberar grátis</h3>
                  <p className="text-xs text-muted-foreground">
                    Use para campanha ou liberação interna. <strong>Não registra venda nem pagamento.</strong>
                    Sorteada da live é o cartão rosa acima (kit completo, 30 dias).
                    Se a pessoa pagou, use “Registrar Pix/manual”.
                  </p>
                  <Button variant="outline" className="w-full" onClick={() => {
                    setReleaseMode("gratis");
                    setReleaseReason("interno");
                    setReleaseDate(acessoTarget.expires_at ? new Date(acessoTarget.expires_at).toISOString().slice(0, 10) : "");
                    setReleaseTarget(acessoTarget);
                    setAcessoTarget(null);
                  }}>Liberar sem pagamento</Button>
                </section>

                <section className="rounded-xl border border-success/40 bg-success/5 p-3 space-y-2">
                  <h3 className="font-bold">Registrar Pix/manual</h3>
                  <p className="text-xs text-muted-foreground">
                    Use somente quando você conferiu que a pessoa pagou fora do caminho automático.
                    Registra a compra como concluída e libera o acesso.
                  </p>
                  <Button variant="outline" className="w-full" onClick={() => {
                    setPixAmount("37.00");
                    setPixPlan("6_months");
                    setPixDate(acessoTarget.expires_at ? new Date(acessoTarget.expires_at).toISOString().slice(0, 10) : "");
                    setPixTarget(acessoTarget);
                    setAcessoTarget(null);
                  }}>Registrar pagamento conferido</Button>
                </section>

                <section className="rounded-xl border border-primary/40 bg-primary/5 p-3 space-y-2">
                  <h3 className="font-bold">Pacote da pessoa</h3>
                  <p className="text-xs text-muted-foreground">
                    Use para mudar o que ela pode acessar depois de conferir um pagamento a mais.
                    Ao escolher outro pacote, aparece o resumo “atual → novo” antes de salvar.
                  </p>
                  <PacoteSelect
                    user={acessoTarget}
                    recursos={pacotesUsuarios[acessoTarget.id]}
                    isPaid={isPaid(acessoTarget)}
                    onRefresh={() => {
                      qc.invalidateQueries({ queryKey: ["admin", "pacotes"] });
                      qc.invalidateQueries({ queryKey: ["admin", "profiles"] });
                    }}
                  />
                </section>

                <section className="rounded-xl border border-border/60 bg-muted/20 p-3 space-y-2">
                  <h3 className="font-bold">Teste grátis</h3>
                  <p className="text-xs text-muted-foreground">
                    Liga ou remove só a permissão de teste desta pessoa. <strong>Não vira compra</strong> e não substitui liberar o acesso pago.
                  </p>
                  <Button variant="outline" className="w-full" onClick={() => {
                    setTesteTarget(acessoTarget);
                    setAcessoTarget(null);
                  }}>
                    <Gift className="h-4 w-4 mr-1" />
                    {acessoTarget.free_trial_enabled === true ? "Remover teste grátis" : "Liberar teste grátis"}
                  </Button>
                </section>
              </div>
              <p className="text-xs text-muted-foreground">
                Ficou em dúvida? Feche sem confirmar. Cancelar qualquer resumo não altera a pessoa.
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!testeTarget} onOpenChange={(o) => { if (!o && !testeLoading) setTesteTarget(null); }}>
        <DialogContent className="max-h-[calc(100%-2rem)] overflow-y-auto flex flex-col [&>*]:shrink-0">
          <DialogHeader>
            <DialogTitle>{testeTarget?.free_trial_enabled === true ? "Remover teste grátis" : "Liberar teste grátis"}</DialogTitle>
            <DialogDescription>Confira o resumo antes de executar.</DialogDescription>
          </DialogHeader>
          {testeTarget && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border/50 bg-muted/30 p-3 text-sm space-y-1">
                <p><strong>Pessoa:</strong> {testeTarget.display_name ?? testeTarget.email}</p>
                <p><strong>Agora:</strong> {testeTarget.free_trial_enabled === true ? "teste grátis ligado para ela" : "sem teste grátis individual"}</p>
                <p><strong>Depois:</strong> {testeTarget.free_trial_enabled === true ? "volta a valer a configuração geral do teste" : "teste grátis ligado só para ela"}</p>
                <p className="text-muted-foreground">Isso não registra pagamento, não muda o pacote e não libera o acesso pago.</p>
              </div>
              <DialogFooter className="gap-2 sm:gap-2 sticky bottom-0 bg-card pt-3 pb-1 z-10">
                <Button variant="outline" disabled={testeLoading} onClick={() => setTesteTarget(null)}>Cancelar, não mexer</Button>
                <Button disabled={testeLoading} onClick={async () => {
                  setTesteLoading(true);
                  try {
                    const next = testeTarget.free_trial_enabled === true ? null : true;
                    const { error } = await supabase.from("profiles").update({ free_trial_enabled: next }).eq("id", testeTarget.id);
                    if (error) throw error;
                    toast.success(next === true ? "Teste grátis liberado para esta pessoa" : "Teste grátis individual removido");
                    setTesteTarget(null);
                    qc.invalidateQueries({ queryKey: ["admin", "profiles"] });
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Erro ao atualizar o teste grátis");
                  } finally {
                    setTesteLoading(false);
                  }
                }}>
                  {testeLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Confirmar {testeTarget.free_trial_enabled === true ? "remoção" : "teste grátis"}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!sorteioTarget} onOpenChange={(o) => { if (!o && !sorteioLoading) setSorteioTarget(null); }}>
        <DialogContent className="max-h-[calc(100%-2rem)] overflow-y-auto flex flex-col [&>*]:shrink-0 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{excTipo === "sorteio_live" ? "🎁 Sorteio — kit completo por 30 dias" : "Liberar exceção / personalizada"}</DialogTitle>
            <DialogDescription>Confira tudo antes de confirmar. Nada é enviado sem você aprovar abaixo.</DialogDescription>
          </DialogHeader>
          {sorteioTarget && (
            <div className="space-y-4">
              <div className="rounded-xl border-2 border-primary/50 bg-primary/5 p-3 text-sm space-y-1">
                <p><strong>Pessoa:</strong> {sorteioTarget.display_name ?? sorteioTarget.email}</p>
                <p><strong>Libera:</strong> {[excRecursos.simulado && "simulado", excRecursos.materialFeed && "material/Feed", excRecursos.preTeste && "pré-teste", excRecursos.grupo && "grupo"].filter(Boolean).join(" + ") || "nada ligado"} por <strong>{excDuracao === "outra" ? (excFimData ? `até ${new Date(excFimData).toLocaleString("pt-BR")}` : "outra data") : excDuracao}</strong>. Pré-teste só entra se você ligar o interruptor para esta pessoa; grupo não entra pelo aplicativo (só quem pagou o item, ou você manda o link manualmente depois de conversar).</p>
                <p><strong>Pagamento:</strong> {resumoPagamentoExcecao({ valorPagoCentavos: Math.round((parseFloat(excValor.replace(".", "").replace(",", ".")) || 0) * 100), metodo: (excMetodo || null) as MetodoPagamentoExcecao | null })}</p>
                <p><strong>Não é vitalício</strong> e <strong>não registra venda</strong>. Ao vencer, o acesso fecha sozinho.</p>
                {isPaid(sorteioTarget) && (
                  <p className="font-bold text-destructive">⚠️ Esta pessoa já pagou (vitalício). Escolha abaixo: manter o acesso atual como está ou cancelar. Resetar não apaga compra paga.</p>
                )}
              </div>

              <div className="space-y-3 rounded-xl border border-border/50 p-3">
                <div>
                  <Label>Duração</Label>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {[...DURACOES_EXCECAO.map((d) => d.rotulo), "outra"].map((r) => (
                      <Button key={r} type="button" size="sm" variant={excDuracao === r ? "default" : "outline"} onClick={() => setExcDuracao(r)}>{r === "outra" ? "Outra data" : r}</Button>
                    ))}
                  </div>
                  {excDuracao === "outra" && <Input type="datetime-local" className="mt-2" value={excFimData} onChange={(e) => setExcFimData(e.target.value)} />}
                </div>
                <div>
                  <Label>O que entra</Label>
                  <div className="mt-1 flex flex-wrap gap-3 text-sm">
                    {([["simulado", "Simulado"], ["materialFeed", "Material/Feed"], ["preTeste", "Pré-teste"], ["grupo", "Grupo (só quem pagou/manual seu)"]] as const).map(([k, rotulo]) => (
                      <label key={k} className={`flex items-center gap-1.5 ${k === "grupo" ? "opacity-60" : ""}`}>
                        <input type="checkbox" checked={k === "grupo" ? false : excRecursos[k]} disabled={k === "grupo"} onChange={(e) => { setExcRecursos({ ...excRecursos, [k]: e.target.checked }); setExcConfirmou(false); }} className="h-4 w-4" /> {rotulo}
                      </label>
                    ))}
                    <Button type="button" size="sm" variant="outline" onClick={() => { setExcRecursos({ simulado: true, materialFeed: true, preTeste: true, grupo: false }); setExcConfirmou(false); }}>TUDO</Button>
                  </div>
                </div>
                {excRecursos.preTeste && !(parseFloat(excValor.replace(".", "").replace(",", ".")) > 0) && (
                  <label className="flex items-start gap-2 text-sm font-semibold text-destructive">
                    <input type="checkbox" checked={excConfirmou} onChange={(e) => setExcConfirmou(e.target.checked)} className="mt-1 h-4 w-4" />
                    Confirmo liberar o pré-teste para esta pessoa mesmo sem pagamento (fica registrado quem liberou, o motivo e o fim)
                  </label>
                )}
                {excRecursos.preTeste && (
                  <p className="text-xs text-muted-foreground">Pré-teste ligado só para esta pessoa. Se quiser avisar na mensagem de boas-vindas abaixo, ajuste o texto do seu jeito.</p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div><Label htmlFor="exc-valor">Valor pago mais barato (R$)</Label>
                    <Input id="exc-valor" inputMode="decimal" value={excValor} onChange={(e) => setExcValor(e.target.value)} /></div>
                  <div><Label htmlFor="exc-metodo">Método</Label>
                    <select id="exc-metodo" value={excMetodo} onChange={(e) => setExcMetodo(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2 text-sm">
                      <option value="">Sem pagamento</option><option value="pix_fora_plataforma">Pix por fora</option>
                      <option value="cartao">Cartão</option><option value="dinheiro">Dinheiro</option><option value="outro">Outro</option>
                    </select></div>
                </div>
              </div>

              <div>
                <Label htmlFor="sorteio-motivo">Motivo (pode editar)</Label>
                <div className="flex flex-wrap gap-2 my-2">
                  {["Ganhador(a) da live", "Vencedora do sorteio", "Mais toques na live"].map((m) => (
                    <Button key={m} type="button" size="sm" variant={sorteioMotivo === m ? "default" : "outline"}
                      onClick={() => {
                        setSorteioMotivo(m);
                        setSorteioMensagem(mensagemSorteio(sorteioTarget.display_name ?? "", m));
                      }}>{m}</Button>
                  ))}
                </div>
                <Input id="sorteio-motivo" value={sorteioMotivo} maxLength={120}
                  placeholder="Ou escreva outro motivo"
                  onChange={(e) => setSorteioMotivo(e.target.value)} />
                <p className="text-xs text-muted-foreground mt-1">Outro motivo: escreva aqui e ajuste a mensagem abaixo do seu jeito.</p>
              </div>

              <div>
                <Label htmlFor="sorteio-mensagem">Mensagem de boas-vindas no WhatsApp (prévia editável)</Label>
                <textarea id="sorteio-mensagem" value={sorteioMensagem} rows={12}
                  onChange={(e) => setSorteioMensagem(e.target.value)}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
                <label className="mt-2 flex items-start gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={sorteioEnviar} onChange={(e) => setSorteioEnviar(e.target.checked)} className="mt-1 h-4 w-4" />
                  Aprovo enviar esta mensagem no WhatsApp desta pessoa ao confirmar
                </label>
                <p className="text-xs text-muted-foreground">
                  {sorteioEnviar
                    ? "Ao confirmar, o acesso libera e esta mensagem é enviada."
                    : "Desmarcado: o acesso libera e nenhuma mensagem é disparada."}
                </p>
              </div>

              {sorteioTarget && (isPaid(sorteioTarget) || (!!sorteioTarget.expires_at && !!fimNovoExc && new Date(sorteioTarget.expires_at) > fimNovoExc)) && (
                <div className="space-y-2 rounded-xl border-2 border-amber-500/60 bg-amber-500/10 p-3 text-sm">
                  <p className="font-bold">Já existe acesso/data anterior{sorteioTarget.expires_at ? ` até ${new Date(sorteioTarget.expires_at).toLocaleDateString("pt-BR")}` : ""}. O que você quer fazer?</p>
                  <label className="flex items-start gap-2">
                    <input type="radio" name="exc-conflito" checked={excEscolhaConflito === "manter"} onChange={() => setExcEscolhaConflito("manter")} className="mt-1 h-4 w-4" />
                    <span><strong>1) Manter o acesso atual como está</strong>{sorteioTarget.expires_at ? `, valendo até ${new Date(sorteioTarget.expires_at).toLocaleDateString("pt-BR")}` : ""}. Os direitos dos interruptores são concedidos e, se você aprovou a caixinha acima, a mensagem de boas-vindas que faltou é enviada ao confirmar.</span>
                  </label>
                  <label className={`flex items-start gap-2 ${isPaid(sorteioTarget) ? "opacity-50" : ""}`}>
                    <input type="radio" name="exc-conflito" disabled={isPaid(sorteioTarget)} checked={excEscolhaConflito === "resetar"} onChange={() => setExcEscolhaConflito("resetar")} className="mt-1 h-4 w-4" />
                    <span><strong>2) Resetar o acesso anterior e começar do zero agora</strong>: novo prazo a partir de hoje, direitos como você deixou nos interruptores, grupo desligado sem pagamento e mensagem enviada se aprovada.{isPaid(sorteioTarget) ? " Não vale para quem já pagou: compra paga nunca é apagada." : ""}</span>
                  </label>
                  <Button type="button" variant="outline" size="sm" disabled={sorteioLoading} onClick={() => setSorteioTarget(null)}>3) Cancelar, não mexer</Button>
                  {!excEscolhaConflito && <p className="text-xs font-semibold">Escolha 1 ou 2 para poder confirmar. Nada acontece sem você escolher.</p>}
                </div>
              )}

              <DialogFooter className="gap-2 sm:gap-2 sticky bottom-0 bg-card pt-3 pb-1 z-10">
                <Button variant="outline" disabled={sorteioLoading} onClick={() => setSorteioTarget(null)}>Cancelar, não mexer</Button>
                <Button disabled={sorteioLoading || ((isPaid(sorteioTarget) || (!!sorteioTarget.expires_at && !!fimNovoExc && new Date(sorteioTarget.expires_at) > fimNovoExc)) && !excEscolhaConflito) || !sorteioMotivo.trim() || (sorteioEnviar && !sorteioMensagem.trim()) || (excRecursos.preTeste && !(parseFloat(excValor.replace(".", "").replace(",", ".")) > 0) && !excConfirmou) || (excDuracao === "outra" && !excFimData)} onClick={async () => {
                  setSorteioLoading(true);
                  try {
                    const { concederSorteioKit30 } = await import("@/lib/admin-sorteio.server");
                    const valorCentavos = Math.round((parseFloat(excValor.replace(".", "").replace(",", ".")) || 0) * 100);
                    const erroValor = erroPagamentoExcecao({ valorPagoCentavos: valorCentavos, metodo: (excMetodo || null) as MetodoPagamentoExcecao | null });
                    if (erroValor) throw new Error(erroValor);
                    const dur = DURACOES_EXCECAO.find((d) => d.rotulo === excDuracao)?.duracao;
                    const fimExc = excDuracao === "outra" ? new Date(excFimData) : fimDaLiberacao(dur ?? { tipo: "dias", dias: 30 });
                    const res = await concederSorteioKit30({
                      data: {
                        userId: sorteioTarget.id,
                        motivo: sorteioMotivo.trim(),
                        mensagem: sorteioMensagem,
                        enviarMensagem: sorteioEnviar,
                        fimIso: fimExc?.toISOString(),
                        recursos: [excRecursos.simulado && "simulado", excRecursos.materialFeed && "feed", excRecursos.materialFeed && "material", excRecursos.preTeste && "pre-teste"].filter(Boolean) as string[],
                        valorPagoCentavos: valorCentavos,
                        metodoPagamento: excMetodo || null,
                        confirmouSemPagamento: excConfirmou,
                        motivoTipo: excTipo,
                        escolhaConflito: excEscolhaConflito ?? undefined,
                      },
                    });
                    const fim = new Date(res.expiresAt).toLocaleDateString("pt-BR");
                    if (res.whatsapp === "falhou" || res.whatsapp === "sem-telefone") {
                      // Falha de envio aparece como erro bem visível e
                      // demorado, nunca escondida num sucesso verde.
                      toast.error(`🎁 Acesso liberado até ${fim}, mas a mensagem NÃO foi enviada.`, {
                        description: res.whatsapp === "sem-telefone"
                          ? "Sem telefone no cadastro. Confira o número e envie as boas-vindas manualmente."
                          : `Causa: ${res.whatsappErro ?? "erro desconhecido"}. Confira a conexão do WhatsApp e envie manualmente.`,
                        duration: 20000,
                      });
                    } else {
                      toast.success(`🎁 Acesso liberado até ${fim}. Registrado como exceção, não como venda normal.`, {
                        description:
                          res.whatsapp === "enviado" ? "Mensagem de boas-vindas enviada no WhatsApp."
                          : "Nenhuma mensagem foi disparada (envio não aprovado).",
                      });
                    }
                    setSorteioTarget(null);
                    qc.invalidateQueries({ queryKey: ["admin", "profiles"] });
                    qc.invalidateQueries({ queryKey: ["admin", "pacotes"] });
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Erro ao conceder o sorteio");
                  } finally {
                    setSorteioLoading(false);
                  }
                }}>
                  {sorteioLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Confirmar liberação
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!releaseTarget} onOpenChange={(o) => { if (!o && !releaseLoading) { setReleaseTarget(null); } }}>
        <DialogContent className="max-h-[calc(100%-2rem)] overflow-y-auto flex flex-col [&>*]:shrink-0">
          <DialogHeader>
            <DialogTitle>{releaseMode === "gratis" ? "Liberar grátis" : "Desbloquear e liberar acesso"}</DialogTitle>
            <DialogDescription>
              {releaseMode === "gratis"
                ? <>Liberação sem pagamento para <strong>{releaseTarget?.display_name ?? releaseTarget?.email}</strong>. Não cria venda nem registra Pix/manual.</>
                : <>Desbloquear <strong>{releaseTarget?.display_name ?? releaseTarget?.email}</strong> mantendo o motivo informado abaixo.</>}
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
                toast.success(releaseMode === "gratis" ? "Acesso grátis liberado. Nenhum pagamento foi registrado." : "Conta desbloqueada e acesso liberado.");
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
                  {releaseMode === "desbloquear" && <SelectItem value="pago">Pagou (já era o motivo dela)</SelectItem>}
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
            <div className="rounded-xl border border-border/50 bg-muted/30 p-3 text-sm space-y-1">
              <p className="font-bold">Confira antes de confirmar</p>
              <p><strong>Pessoa:</strong> {releaseTarget?.display_name ?? releaseTarget?.email}</p>
              <p><strong>Ação:</strong> {releaseMode === "gratis" ? "liberar grátis, sem registrar pagamento" : "desbloquear e liberar o acesso"}</p>
              <p><strong>Motivo:</strong> {{ pago: "Pagou", interno: "Liberado internamente", campanha: "Campanha", sorteio: "Sorteio" }[releaseReason] ?? releaseReason}</p>
              <p><strong>Vale até:</strong> {releaseDate ? new Date(`${releaseDate}T12:00:00`).toLocaleDateString("pt-BR") : "data atual/plano"}</p>
            </div>
            <DialogFooter className="gap-2 sm:gap-2 sticky bottom-0 bg-card pt-3 pb-1 z-10">
              <Button type="button" variant="outline" disabled={releaseLoading} onClick={() => setReleaseTarget(null)}>Cancelar, não mexer</Button>
              <Button type="submit" disabled={releaseLoading}>
                {releaseLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Confirmar {releaseMode === "gratis" ? "liberação grátis" : "desbloqueio"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!pixTarget} onOpenChange={(o) => { if (!o && !pixLoading) { setPixTarget(null); } }}>
        <DialogContent className="max-h-[calc(100%-2rem)] overflow-y-auto flex flex-col [&>*]:shrink-0">
          <DialogHeader>
            <DialogTitle>Registrar Pix/manual</DialogTitle>
            <DialogDescription>
              Use só depois de conferir o pagamento de <strong>{pixTarget?.display_name ?? pixTarget?.email}</strong> fora do caminho automático.
              Isso registra a compra como concluída e libera o acesso. Se não houve pagamento, volte e use “Liberar grátis”.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!pixTarget) return;
              const parsed = parseFloat(pixAmount.replace(",", "."));
              if (!Number.isFinite(parsed) || parsed <= 0) {
                toast.error("Informe o valor conferido do pagamento antes de registrar.");
                return;
              }
              setPixLoading(true);
              try {
                const { registerPixPayment } = await import("@/lib/admin-operations.server");
                const baixa = await registerPixPayment({
                  data: {
                    userId: pixTarget.id,
                    amount: parsed,
                    planType: pixPlan,
                    expiresAt: pixDate ? `${pixDate}T23:59:59` : null,
                  },
                });
                // Baixa manual também é venda: gera repasse das parcerias.
                try {
                  const { adminRegistrarRepasseManual } = await import("@/lib/parcerias.functions");
                  await adminRegistrarRepasseManual({ data: {
                    transacaoId: (baixa as any).txid, valorCentavos: Math.round(parsed * 100),
                  } });
                } catch (repErr) {
                  console.error("Repasse parceria (baixa manual):", repErr);
                }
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
                  placeholder="37.00"
                />
              </div>
              <div>
                <Label htmlFor="pix-plan">Plano</Label>
                <Select value={pixPlan} onValueChange={setPixPlan}>
                  <SelectTrigger id="pix-plan" className="w-full">
                    <SelectValue placeholder="Plano" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="6_months">1 ano (R$ 37,00)</SelectItem>
                    <SelectItem value="1_month">1 mês legado (R$ 112,90)</SelectItem>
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
            <div className="rounded-xl border border-success/40 bg-success/5 p-3 text-sm space-y-1">
              <p className="font-bold">Confira antes de confirmar</p>
              <p><strong>Pessoa:</strong> {pixTarget?.display_name ?? pixTarget?.email}</p>
              <p><strong>Pagamento:</strong> {currency.format(parseFloat(pixAmount.replace(",", ".")) || 0)} · Pix/manual conferido por você</p>
              <p><strong>Plano:</strong> {pixPlan === "1_month" ? "1 mês legado" : "1 ano"}</p>
              <p><strong>Vale até:</strong> {pixDate ? new Date(`${pixDate}T12:00:00`).toLocaleDateString("pt-BR") : "calculado pelo plano"}</p>
              <p className="text-muted-foreground">Efeito: cria a compra concluída e libera o acesso desta pessoa.</p>
            </div>
            <DialogFooter className="gap-2 sm:gap-2 sticky bottom-0 bg-card pt-3 pb-1 z-10">
              <Button type="button" variant="outline" disabled={pixLoading} onClick={() => setPixTarget(null)}>Cancelar, não mexer</Button>
              <Button type="submit" disabled={pixLoading}>
                {pixLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Confirmar registro e liberar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={bulkModal !== null} onOpenChange={(o) => { if (!o) setBulkModal(null); }}>
        <DialogContent className="max-h-[calc(100%-2rem)] overflow-y-auto flex flex-col [&>*]:shrink-0">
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
              <DialogFooter className="sticky bottom-0 bg-card pt-3 pb-1 z-10">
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
              <DialogFooter className="sticky bottom-0 bg-card pt-3 pb-1 z-10">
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
              <DialogFooter className="sticky bottom-0 bg-card pt-3 pb-1 z-10">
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
              <DialogFooter className="sticky bottom-0 bg-card pt-3 pb-1 z-10">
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
              <DialogFooter className="sticky bottom-0 bg-card pt-3 pb-1 z-10">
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
              <DialogFooter className="sticky bottom-0 bg-card pt-3 pb-1 z-10">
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
