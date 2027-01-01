import { useState, useEffect, useCallback, useMemo, useRef, type CSSProperties } from "react";
import { Link, Outlet, useLocation, useNavigate, useRouterState } from "@tanstack/react-router";
import { RequireAuth } from "./RequireAuth";
import { RatingPrompt, triggerRatingPrompt } from "./RatingPrompt";
import {
  Flame,
  Star,
  Calendar,
  Upload,
  Video,
  BarChart3,
  Users,
  ShoppingBag,
  LogOut,
  RefreshCw,
  ListChecks,
  Settings,
  Brain,
  ClipboardList,
  TrendingDown,
  Moon,
  Sun,
  Home,
  UserRound,
  BookOpen,
  Car,
  Check,
  Eye,
  ChevronDown,
  Bell,
  Download,
} from "lucide-react";
import { CronogramaModal } from "./CronogramaModal";
import {
  useAtualizacaoApk,
  baixarApk,
  apkAtivo,
  ehAndroid,
  jaInstalado,
  PassosInstalacao,
} from "./InstalarAppPopup";
import { DailyCheckinBanner } from "./DailyCheckinBanner";
import { CarrinhoDicas, carrinhoDeDicasPermitido } from "./CarrinhoDicas";
import { useAuth } from "@/hooks/use-auth";
import { SUPER_ADMIN_EMAIL } from "@/lib/library";
import { definirVerComo, useVerComoUsuaria } from "@/lib/ver-como";
import { useAcessoOferta } from "@/lib/entitlements";
import { useTheme } from "@/hooks/use-theme";
import { themes } from "@/lib/themes";
import { supabase } from "@/integrations/supabase/client";
import { loadQuestionOverrides } from "@/data/questions";
import { loadReviewFromServer } from "@/lib/review";
import { isProfileExpired } from "@/lib/subscription";
import { BRAZILIAN_STATES, isBrazilianUf } from "@/lib/brazilian-states";
import { cleanCpf, formatCpf, isValidCpf } from "@/lib/cpf";
import { cleanPhone, formatPhone } from "@/lib/phone";
import { APP_VERSION } from "@/lib/app-version";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  GlassTopbar,
  GlassTabBar,
  CommandPalette,
  navSections,
  simuladosItem,
  tabBarItems,
  contaSection,
  filtrarSecoesPorAcesso,
  filtrarSecoesPorModulo,
  filtrarTabBarPorAcesso,
  ETAPA_POR_MODULO,
  moduloDaEtapa,
  type NavItem,
} from "@/components/glass";

type NavItemLegacy = {
  to: string;
  label: string;
  icon: any;
  module?: "teorico" | "psicotecnico" | "direcao";
  soon?: boolean;
  adminSection?: string;
};

const ADMIN_ITEMS: NavItemLegacy[] = [
  { to: "/admin", label: "Central", icon: BarChart3, adminSection: "central" },
];

const SUPER_ADMIN_ITEMS: NavItemLegacy[] = [];

const NOT_SET = "not_set";
const PROFILE_EMPLOYMENT_OPTIONS = [
  { value: "carteira_assinada", label: "CLT" },
  { value: "autonomo", label: "Autônomo(a)" },
  { value: "estudante", label: "Estudante" },
  { value: "trabalha_estuda", label: "Trabalha e Estuda" },
  { value: "desempregado", label: "Desempregado(a)" },
  { value: "outro", label: "Outros" },
  { value: "nao_trabalha", label: "Não trabalha (cadastro anterior)" },
] as const;

type ProfileDraft = {
  display_name: string;
  cpf: string;
  phone: string;
  employment_status: string;
  employment_other: string;
  uf: string;
};

function getEmploymentLabel(status: string | null, other: string | null) {
  if (!status || status === NOT_SET) return "Não informado";
  if (status === "outro" && other?.trim()) return `Outros: ${other.trim()}`;
  if (status === "clt") return "CLT";
  return PROFILE_EMPLOYMENT_OPTIONS.find((option) => option.value === status)?.label ?? status;
}

export function AppShell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, profile, isAdmin: isAdminReal, isMock, signOut, refreshProfile } = useAuth();
  // Super admin (a dona): NÃO é filtrada pela categoria como a aluna.
  // O padrão dela é "Ver tudo"; categoria no ícone vira pré-visualização
  // de como a aluna vê, sem salvar etapa no perfil dela.
  const isSuperReal = user?.email === SUPER_ADMIN_EMAIL;
  const verComoUsuaria = useVerComoUsuaria(isSuperReal);
  // Ver como Usuária: some todo controle admin da tela (servidor intacto).
  const isSuper = isSuperReal && !verComoUsuaria;
  const isAdmin = isAdminReal && !verComoUsuaria;
  const { theme, toggleTheme, cor, setCor } = useTheme();

  const isPublicPage =
    pathname === "/" ||
    pathname === "/cadastro" ||
    pathname === "/auth" ||
    pathname === "/reset-password" ||
    pathname === "/simulado-demo";
  const isActive = (profile?.status === "ativo" && !isProfileExpired(profile)) || isAdmin;
  // Link do pré-teste: guarda o retorno antes de qualquer desvio
  // (cadastro/checkout), para pagou cair no pré-teste na plataforma.
  useEffect(() => {
    if (pathname.startsWith("/pre-teste/")) {
      try { sessionStorage.setItem("nexia:retorno_pre_teste", pathname.split("/pre-teste/")[1] ?? ""); } catch { /* segue */ }
    }
  }, [pathname]);

  const [activeModule, setActiveModule] = useState<"hub" | "teorico" | "psicotecnico" | "direcao">(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("nexia:active_module") as "teorico" | "psicotecnico" | "direcao") || "hub";
    }
    return "hub";
  });

  const [cronogramaOpen, setCronogramaOpen] = useState(false);
  // Link padrão do WhatsApp: o botão não depende da busca em app_settings —
  // se a busca falhar ou não trouxer o link, o botão continua aparecendo.
  const [supportLink, setSupportLink] = useState<string | null>("https://wa.link/6sc2qc");
  const [showSupportButton, setShowSupportButton] = useState(true);
  const [subscriptionDialogOpen, setSubscriptionDialogOpen] = useState(false);
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const [profileEditing, setProfileEditing] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileDraft, setProfileDraft] = useState<ProfileDraft>({
    display_name: "",
    cpf: "",
    phone: "",
    employment_status: NOT_SET,
    employment_other: "",
    uf: NOT_SET,
  });

  // Paleta de comandos (Ctrl+K)
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Versão do app: SOMENTE manual (menu do perfil → "Atualizar a versão").
  // Nada automático: nenhuma faixa, nenhuma verificação sozinha.
  const fetchServerVersion = useCallback(async (): Promise<string | null> => {
    try {
      const { getServerAppVersion } = await import("@/lib/admin-operations.server");
      const { version } = await getServerAppVersion();
      return version ?? null;
    } catch {
      return null;
    }
  }, []);

  // "Atualizar a versão" no menu do perfil: força a verificação agora.
  // Se houver versão nova, recarrega; se não, confirma que está em dia.
  const handleManualUpdate = useCallback(async () => {
    const version = await fetchServerVersion();
    if (version && version !== APP_VERSION) {
      window.location.reload();
    } else if (version) {
      toast.success("Você já está na versão mais recente ✅");
    } else {
      toast.error("Não foi possível verificar agora. Tente de novo.");
    }
  }, [fetchServerVersion]);

  const [activeAdminSection, setActiveAdminSection] = useState<string | null>(null);

  // Sininho de atualização do APK (pedido dela, 2026-12-29): só acende
  // dentro do APK quando sair casca nova (ícone/nome/cor). Atualização
  // de tela/simulado chega sozinha pelo site e NÃO acende o sininho.
  const atualizacaoApk = useAtualizacaoApk();
  const [mostrarPassosApp, setMostrarPassosApp] = useState(false);

  useEffect(() => {
    // Overrides exigem sessão (RLS): deslogado na tela de login a busca
    // só gerava 401 no console. Logou, carrega e aplica sobre o banco.
    if (user?.id) loadQuestionOverrides().catch(() => {});
  }, [user?.id]);

  // Repetição espaçada: baixa o histórico de revisão do usuário (silencioso
  // se a tabela question_review não existir — aí segue só o local).
  useEffect(() => {
    loadReviewFromServer(user?.id).catch(() => {});
  }, [user?.id]);

  useEffect(() => {
    supabase
      .from("app_settings")
      .select("key, value")
      .then(({ data }) => {
        if (data) {
          const map = Object.fromEntries(data.map((r) => [r.key, r.value]));
          setSupportLink(map.whatsapp_support_link ?? "https://wa.link/6sc2qc");
          setShowSupportButton(map.show_whatsapp_button !== "false");
        }
      });
  }, []);

  // Categoria salva no perfil (etapa_atual): na primeira carga, sem
  // escolha neste aparelho, entra direto na categoria da pessoa.
  const etapaAdotada = useRef(false);
  useEffect(() => {
    if (etapaAdotada.current || !profile) return;
    etapaAdotada.current = true;
    // Super admin entra em "Ver tudo" (hub): a etapa salva no perfil
    // dela não pode filtrar o menu de quem pesquisa/consulta tudo.
    if (isSuper) return;
    if (localStorage.getItem("nexia:active_module")) return;
    const mod = moduloDaEtapa(
      (profile as { etapa_atual?: string | null }).etapa_atual,
    );
    if (mod) {
      setActiveModule(mod);
      localStorage.setItem("nexia:active_module", mod);
      window.dispatchEvent(new Event("nexia:active_module:change"));
    }
  }, [profile, isSuper]);

  // Super admin: ao entrar/recarregar, o padrão é "Ver tudo" (hub),
  // mesmo se este aparelho tinha uma categoria salva de antes.
  const superPadraoAplicado = useRef(false);
  useEffect(() => {
    if (!isSuper || superPadraoAplicado.current) return;
    superPadraoAplicado.current = true;
    localStorage.removeItem("nexia:active_module");
    setActiveModule("hub");
    // Avisa o dashboard: sem o evento ele ficava na categoria antiga
    // (ou no hub vazio) e a aba Psicotécnico parecia não abrir nada.
    window.dispatchEvent(new Event("nexia:active_module:change"));
  }, [isSuper]);

  useEffect(() => {
    const handler = () => {
      const stored = localStorage.getItem("nexia:active_module") as "teorico" | "psicotecnico" | "direcao" | null;
      if (stored && stored !== activeModule) {
        setActiveModule(stored);
      } else if (!stored && activeModule !== "hub") {
        setActiveModule("hub");
      }
    };
    window.addEventListener("nexia:active_module:change", handler);
    return () => window.removeEventListener("nexia:active_module:change", handler);
  }, [activeModule]);

  // Abre o modal do cronograma a partir de CTAs em outros componentes
  // (ex.: alerta de risco de prazo no banner diário).
  useEffect(() => {
    const handler = () => setCronogramaOpen(true);
    window.addEventListener("nexia:abrir-cronograma", handler);
    return () => window.removeEventListener("nexia:abrir-cronograma", handler);
  }, []);

  // Notificações WhatsApp automáticas (abandono de cadastro + cobrança).
  // Disparo único / 1x ao dia; elegibilidade final validada no servidor.
  useEffect(() => {
    if (!user || !profile || isAdmin || isPublicPage) return;
    (async () => {
      try {
        const { triggerWaNotification } = await import("@/lib/admin-operations.server");
        // 1. Cadastrou e não pagou (só contas recentes — 1x, nunca repete)
        const abKey = `wa_abandoned_${user.id}`;
        if (profile.status === "pendente_pagamento" && !localStorage.getItem(abKey)) {
          const r = await triggerWaNotification({ data: { template: "abandoned" } });
          if (r?.sent) localStorage.setItem(abKey, "1");
        }
        // 2. Cobrança/acesso (pendente antigo ou expirado) — 1x ao dia
        const day = new Date().toISOString().slice(0, 10);
        const billKey = `wa_billing_${user.id}_${day}`;
        if (
          (profile.status === "pendente_pagamento" || isProfileExpired(profile)) &&
          !localStorage.getItem(billKey)
        ) {
          const r = await triggerWaNotification({ data: { template: "billing" } });
          if (r?.sent) localStorage.setItem(billKey, "1");
        }
      } catch {
        /* silencioso: nunca bloqueia o app */
      }
    })();
  }, [user, profile, isAdmin, isPublicPage]);

  // Só registra o módulo escolhido (estado + storage + evento). Sem navegar:
  // quem decide o destino é quem chamou (dashboard ou material de estudo).
  const definirModulo = (mod: "teorico" | "psicotecnico" | "direcao") => {
    setActiveModule(mod);
    localStorage.setItem("nexia:active_module", mod);
    window.dispatchEvent(new Event("nexia:active_module:change"));
    setActiveAdminSection(null);
  };

  const handleToggleModule = (mod: "teorico" | "psicotecnico" | "direcao") => {
    definirModulo(mod);
    if (typeof window !== "undefined" && window.location.pathname !== "/app") {
      navigate({ to: "/app" });
    }
  };

  // Categoria dentro do ícone do usuário (ordem dela, 2026-12-19):
  // alterna Teórico ↔ Psicotécnico ↔ Prático, a plataforma filtra o
  // que a pessoa vê e a escolha salva em profiles.etapa_atual.
  // "Ver tudo" da super admin: volta ao hub sem filtro de categoria,
  // com Feed, todas as áreas e a seção Admin juntas no menu.
  const verTudoSuper = () => {
    setActiveModule("hub");
    localStorage.removeItem("nexia:active_module");
    window.dispatchEvent(new Event("nexia:active_module:change"));
    setActiveAdminSection(null);
    if (typeof window !== "undefined" && window.location.pathname !== "/app") {
      navigate({ to: "/app" });
    }
    toast.success("Ver tudo: menu completo, sem filtro de categoria.");
  };

  const trocarCategoria = async (mod: "teorico" | "psicotecnico" | "direcao") => {
    handleToggleModule(mod);
    if (isSuper) {
      // Pré-visualização nesta sessão: a categoria FICA no aparelho
      // enquanto ela navega (senão o dashboard remontava no hub vazio
      // e nada abria na aba). Recarregar volta para "Ver tudo" pelo
      // efeito superPadraoAplicado acima, que limpa e avisa. 
      // Pré-visualização: vê filtrado igual à aluna, mas NÃO salva
      // etapa_atual no perfil da dona nem vira o padrão dela.
      const rotuloSuper =
        mod === "teorico" ? "Teórico" : mod === "psicotecnico" ? "Psicotécnico" : "Prático";
      toast.success(
        `Vendo como aluna do ${rotuloSuper}. Para voltar, ícone do usuário → Ver tudo.`,
      );
      return;
    }
    const rotulo =
      mod === "teorico" ? "Teórico" : mod === "psicotecnico" ? "Psicotécnico" : "Prático";
    try {
      if (isMock) {
        if (profile) {
          localStorage.setItem(
            "nexia:mock_profile",
            JSON.stringify({ ...profile, etapa_atual: ETAPA_POR_MODULO[mod] }),
          );
        }
      } else if (user) {
        const { error } = await supabase
          .from("profiles")
          .update({ etapa_atual: ETAPA_POR_MODULO[mod] })
          .eq("id", user.id);
        if (error) throw error;
      }
      await refreshProfile();
      toast.success(`Agora você está no ${rotulo}.`);
    } catch (error) {
      console.error("Erro ao salvar categoria:", error);
      toast.error(
        `Você entrou no ${rotulo} neste aparelho, mas não consegui salvar no perfil.`,
      );
    }
  };

  // "Estudar" do menu: cai DIRETO no material de estudo da categoria escolhida
  // (galeria da biblioteca filtrada pelo módulo) — sem passar pelo dashboard.
  const irParaMaterial = (mod: "teorico" | "psicotecnico" | "direcao") => {
    definirModulo(mod);
    navigate({ to: "/biblioteca", search: { module_type: mod } });
  };

  // ---------------------------------------------------------------------------
  // NAVEGAÇÃO — fonte única de ação (bolinhas embaixo, Meu perfil e paleta passam
  // por aqui). Só navegação/estado de UI; nenhuma regra de negócio.
  // ---------------------------------------------------------------------------
  // Barra de baixo FIXA sempre (2026-12-21, decisão dela): sem timer,
  // sem pontinhos, SEM setinha e sem opção de recolher, em nenhuma tela.
  // Ela fica por cima e o conteúdo rola passando atrás dela; o espaço
  // no fim do <main> (pb) garante que o último item não fique escondido.

  const goHome = useCallback(() => {
    setActiveAdminSection(null);
    setActiveModule("hub");
    localStorage.removeItem("nexia:active_module");
    window.dispatchEvent(new Event("nexia:active_module:change"));
    if (pathname !== "/app") navigate({ to: "/app" });
  }, [navigate, pathname]);

  const openProfile = useCallback(() => {
    setProfileDraft({
      display_name: profile?.display_name ?? "",
      cpf: profile?.cpf ?? "",
      phone: profile?.phone ?? "",
      employment_status: profile?.employment_status ?? NOT_SET,
      employment_other: profile?.employment_other ?? "",
      uf: profile?.uf ?? NOT_SET,
    });
    setProfileEditing(false);
    setProfileDialogOpen(true);
  }, [profile]);

  const runAction = useCallback(
    (item: NavItem) => {
      if (item.soon) return;
      const a = item.action;
      switch (a.kind) {
        case "home":
          goHome();
          break;
        case "module":
          handleToggleModule(a.module);
          break;
        case "link": {
          setActiveAdminSection(a.search?.tab ?? null);
          // limpa o módulo ativo ao ir para outra rota do teórico? NÃO —
          // mantemos o módulo como está (mesmo comportamento anterior).
          navigate({ to: a.to, search: a.search as Record<string, string> });
          break;
        }
        case "external":
          if (a.href && a.href !== "#") window.open(a.href, "_blank", "noopener,noreferrer");
          break;
        case "theme":
          toggleTheme();
          break;
        case "subscription":
          setSubscriptionDialogOpen(true);
          break;
        case "profile":
          openProfile();
          break;
        case "schedule":
          setCronogramaOpen(true);
          break;
        case "carrinho":
          window.dispatchEvent(new Event("nexia:carrinho-dicas:abrir"));
          break;
        case "signout":
          void signOut();
          break;
      }
    },
    [goHome, navigate, toggleTheme, signOut, openProfile, handleToggleModule],
  );

  const handleSaveProfile = async () => {
    const cpf = cleanCpf(profileDraft.cpf);
    const phone = cleanPhone(profileDraft.phone);
    const employmentStatus =
      profileDraft.employment_status === NOT_SET
        ? null
        : profileDraft.employment_status === "clt"
          ? "carteira_assinada"
          : profileDraft.employment_status;
    const uf = profileDraft.uf === NOT_SET ? null : profileDraft.uf;

    if (!profileDraft.display_name.trim()) {
      toast.error("Preencha seu nome completo.");
      return;
    }
    if (!isValidCpf(cpf)) {
      toast.error("CPF inválido. Verifique os números digitados.");
      return;
    }
    if (phone.length !== 10 && phone.length !== 11) {
      toast.error("Informe um telefone com DDD.");
      return;
    }
    if (!employmentStatus) {
      toast.error("Selecione sua situação profissional.");
      return;
    }
    if (
      profileDraft.employment_status === "outro" &&
      !profileDraft.employment_other.trim()
    ) {
      toast.error("Descreva sua situação profissional.");
      return;
    }
    if (uf && !isBrazilianUf(uf)) {
      toast.error("Selecione um estado válido.");
      return;
    }

    const updates = {
      display_name: profileDraft.display_name.trim().toUpperCase(),
      cpf,
      phone,
      employment_status: employmentStatus,
      employment_other:
        profileDraft.employment_status === "outro"
          ? profileDraft.employment_other.trim()
          : null,
      uf,
    };

    setProfileSaving(true);
    try {
      if (isMock) {
        if (!profile) {
          toast.error("Não foi possível carregar seu perfil.");
          return;
        }
        localStorage.setItem(
          "nexia:mock_profile",
          JSON.stringify({ ...profile, ...updates }),
        );
      } else {
        if (!user) {
          toast.error("Faça login novamente para atualizar seu perfil.");
          return;
        }
        const { error } = await supabase
          .from("profiles")
          .update(updates)
          .eq("id", user.id);
        if (error) {
          console.error("Erro ao atualizar perfil:", error);
          toast.error(
            error.code === "23505"
              ? "Este CPF já está cadastrado em outra conta."
              : "Não foi possível salvar seu perfil. Tente novamente.",
          );
          return;
        }
      }

      await refreshProfile();
      setProfileEditing(false);
      toast.success("Perfil atualizado.");
    } catch (error) {
      console.error("Erro ao atualizar perfil:", error);
      toast.error("Não foi possível salvar seu perfil. Tente novamente.");
    } finally {
      setProfileSaving(false);
    }
  };

  const cancelProfileEditing = () => {
    setProfileDraft({
      display_name: profile?.display_name ?? "",
      cpf: profile?.cpf ?? "",
      phone: profile?.phone ?? "",
      employment_status: profile?.employment_status ?? NOT_SET,
      employment_other: profile?.employment_other ?? "",
      uf: profile?.uf ?? NOT_SET,
    });
    setProfileEditing(false);
  };

  // Itens de admin viram NavItem (mesmos destinos de sempre).
  // Os itens de super admin só aparecem para a super admin — os demais
  // admins veem só os itens comuns.
  // Botões visíveis só do que pagou; super admin vê todos.
  const acesso = useAcessoOferta(user?.id, profile?.access_reason, isSuper);
  const adminNavItems: NavItem[] = useMemo(
    () =>
      [...ADMIN_ITEMS, ...(isSuper ? SUPER_ADMIN_ITEMS : [])]
        .filter((i) => i.adminSection)
        .map((i) => ({
          id: `admin-${i.adminSection}`,
          label: i.label,
          icon: i.icon,
          action: { kind: "link" as const, to: "/admin", search: { tab: i.adminSection! } },
          keywords: ["admin", "painel"],
        })),
    [isSuper],
  );

  // Query string atual, vinda do roteador (reage a navigate/replace sem reload).
  const searchStr = useRouterState({ select: (s) => s.location.searchStr });

  // Placas mora dentro do Simulador (?placas=catalogo|quatro|uma|misto|
  // simulado|adaptativo): só muda o título da topbar, sem item próprio.
  const placasNoSimulador =
    pathname === "/simulado" && new URLSearchParams(searchStr).has("placas");
  const navContext =
    pathname === "/simulado" ||
    pathname === "/psicotecnico" ||
    pathname === "/conquistas" ||
    pathname === "/turbo" ||
    pathname === "/mais-caem"
      ? "simulado"
      : pathname === "/biblioteca" ||
          pathname.startsWith("/biblioteca/") ||
          pathname === "/livro" ||
          pathname === "/infracoes"
        ? "materiais"
        : undefined;

  // Seções completas: ESTUDAR + TREINAR + (Admin) + CONTA.
  // Estudar/Treinar seguem o módulo escolhido no Início (navSections).
  const sections = useMemo(() => {
    const base = filtrarSecoesPorModulo(
      navSections(activeModule).filter((section) => {
        if (navContext === "simulado") return section.id !== "estudar";
        if (navContext === "materiais") return section.id !== "treinar";
        return true;
      }),
      activeModule,
    );
    if (isAdmin) {
      base.push({ id: "admin", label: "Admin", items: adminNavItems });
    }
    base.push(contaSection(supportLink));
    return filtrarSecoesPorAcesso(base, acesso);
  }, [isAdmin, supportLink, adminNavItems, activeModule, navContext, acesso]);

  // Item ativo (pílula de vidro destacada)
  const activeId = useMemo(() => {
    if (pathname === "/app") {
      if (activeModule === "psicotecnico") return "psicotecnico";
      if (activeModule === "teorico") return "teorico";
      if (activeModule === "direcao") return "pratico";
      return "inicio";
    }
    if (pathname === "/admin" && activeAdminSection) return `admin-${activeAdminSection}`;
    // Joguinhos: destaca "Treinar agora"/"Simulados" só se o item contextual
    // apontar para cá (módulo psicotécnico); caso contrário, nada aceso.
    if (pathname === "/psicotecnico") return activeModule === "psicotecnico" ? "simulado" : null;
    if (pathname === "/simulado") {
      const cat = new URLSearchParams(searchStr).get("categoria");
      if (cat) {
        const eixo = sections
          .flatMap((s) => s.items)
          .find((i) => i.action.kind === "link" && i.action.search?.categoria === cat);
        if (eixo) return eixo.id;
      }
      return "simulado";
    }
    const flat = sections.flatMap((s) => s.items);
    const hit = flat.find((i) => i.action.kind === "link" && i.action.to === pathname);
    return hit?.id ?? null;
  }, [pathname, activeModule, activeAdminSection, searchStr, sections]);

  // Cabeçalho clicável das seções (Meu perfil): AULAS E MATERIAIS
  // leva às galerias do módulo escolhido; SIMULADOS leva ao simulado do
  // teórico ou aos joguinhos do psicotécnico. Demais seções seguem texto.
  const handleSectionClick = (sectionId: string) => {
    if (sectionId === "estudar") {
      if (!acesso.feed) return;
      if (activeModule !== "hub") irParaMaterial(activeModule);
      else navigate({ to: "/biblioteca" });
      return;
    }
    if (sectionId === "treinar" && (acesso.simulado || acesso.material)) {
      runAction(simuladosItem(activeModule));
    }
  };

  // Item aceso na barra de baixo. Com o Início em todas as categorias
  // (2026-12-21), ele só acende no hub de verdade (/app sem categoria,
  // via activeId === "inicio"): dentro de uma categoria quem acende é
  // o item da categoria, nunca o Início — senão parece que já voltou.
  const tabBarActiveId = (() => {
    if (cronogramaOpen && activeModule === "teorico") return "cronograma";
    if (pathname === "/psicotecnico") return "psicotecnico";
    if (navContext === "simulado") {
      return activeModule === "psicotecnico" ? "psicotecnico" : "simulado";
    }
    if (navContext === "materiais") return "aulas";
    if (pathname === "/app" && activeModule === "teorico") return "simulado";
    // Prática no /app: a barra dela é Início · Feed e nenhum dos dois é
    // onde ela está — nada aceso (antes retornava "inicio", que não
    // existia na barra; agora existe e acenderia errado).
    if (pathname === "/app" && activeModule === "direcao") return null;
    return activeId;
  })();

  // Título/contexto da topbar (mesma semântica de antes)
  // Na Área do aluno a categoria já aparece na pílula de troca do topo
  // (ex.: "Psicotécnico ⌄"); repetir no título duplicava o nome.
  const pageTitle =
    pathname === "/app"
      ? "Área do aluno"
      : pathname === "/biblioteca"
        ? "Sala de Aula"
        : pathname === "/infracoes"
          ? "Infrações do CTB"
          : pathname === "/simulado"
            ? placasNoSimulador
              ? "Placas"
              : "Simulados"
            : pathname === "/conquistas"
              ? "Conquistas"
              : pathname === "/admin"
                ? "Admin"
                : pathname === "/turbo"
                    ? "Zere Suas Erradas"
                    : pathname === "/mais-caem"
                      ? "Questões que mais caem"
                      : pathname === "/livro"
                        ? "Resumos narrados"
                        : pathname === "/psicotecnico"
                          ? "Psicotécnico"
                          : "CNH Fora da Caixinha";

  const pageEyebrow =
    pathname === "/app"
      ? ""
      : pathname === "/biblioteca" || pathname === "/livro"
        ? "Sala de Aula"
        : pathname === "/infracoes"
          ? "Sala de Aula"
          : pathname === "/simulado" ||
                pathname === "/psicotecnico" ||
                pathname === "/conquistas" ||
                pathname === "/turbo" ||
                pathname === "/mais-caem"
              ? "Simulados"
              : "CNH Fora da Caixinha";

  const isHub = activeModule === "hub";
  const showChrome = !isPublicPage && !!user;
  // Celular durante a questão do simulado (mockups dela, 2026-12-24):
  // topo global e menu de baixo somem; a tela é só da prova. No
  // computador/live nada muda.
  const [simuladoQuestao, setSimuladoQuestao] = useState(false);
  useEffect(() => {
    const ouvir = (e: Event) => setSimuladoQuestao(Boolean((e as CustomEvent).detail));
    window.addEventListener("nexia:simulado-questao", ouvir);
    return () => window.removeEventListener("nexia:simulado-questao", ouvir);
  }, []);
  const esconderChromeCelular = simuladoQuestao && pathname === "/simulado";

  return (
    <div className="min-h-screen font-sans text-foreground flex flex-col">
      {/* Sem sidebar e sem bolinha lateral: casinha no topo,
          bolinhas/menu rápido embaixo (igual ao celular) e
          tudo do antigo sidebar dentro do Meu perfil. */}
      <div
        className="flex-1 flex flex-col min-w-0"
      >
        {/* TOPBAR de vidro, fina e sticky */}
        {showChrome && (
          <div className={esconderChromeCelular ? "max-lg:hidden" : undefined}>
          <GlassTopbar
            title={pageTitle}
            eyebrow={pageEyebrow}
            logoHref={isActive ? "/app" : "/"}
            onLogoClick={() => {
              if (isActive) {
                localStorage.removeItem("nexia:active_module");
                window.dispatchEvent(new Event("nexia:active_module:change"));
              }
            }}
            onOpenPalette={() => setPaletteOpen(true)}
            message={
              isHub ? (
                <>
                  <span>Treine no seu ritmo e</span>
                  <span className="px-2 py-0.5 rounded-full bg-primary/10 border border-primary/30 text-primary font-bold">
                    chegue pronto
                  </span>
                  <span>para a prova</span>
                </>
              ) : (
                <span className="flex items-center gap-1.5">
                  <Flame className="h-4 w-4 text-amber-500" />
                  Estudo em dia
                </span>
              )
            }
            afterLogo={
              <>
                {/* Categoria escrita + setinha, colada na logo (esquerda) */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className="glass-pill flex h-10 items-center gap-1.5 px-3 text-sm font-bold text-primary transition-colors hover:text-foreground" aria-label="Trocar de categoria" title="Trocar de categoria">
                    <span className="max-w-[110px] truncate">{activeModule === "hub" ? "Início" : activeModule === "teorico" ? "Teórico" : activeModule === "psicotecnico" ? "Psicotécnico" : "Prática"}</span>
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="glass-strong w-56 border border-white/15 p-1.5">
                  <p className="px-2 pt-1.5 pb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Trocar de categoria</p>
                  {!acesso.carregando && acesso.psicotecnico && (<DropdownMenuItem onClick={() => void trocarCategoria("psicotecnico")} className="flex items-center gap-2 cursor-pointer rounded-xl"><Brain className="h-4 w-4" /><span className="flex-1">Psicotécnico</span>{activeModule === "psicotecnico" && <Check className="h-4 w-4 text-primary" />}</DropdownMenuItem>)}
                  {!acesso.carregando && acesso.teorico && (<DropdownMenuItem onClick={() => void trocarCategoria("teorico")} className="flex items-center gap-2 cursor-pointer rounded-xl"><BookOpen className="h-4 w-4" /><span className="flex-1">Teórico</span>{activeModule === "teorico" && <Check className="h-4 w-4 text-primary" />}</DropdownMenuItem>)}
                  {!acesso.carregando && acesso.material && (<DropdownMenuItem onClick={() => void trocarCategoria("direcao")} className="flex items-center gap-2 cursor-pointer rounded-xl"><Car className="h-4 w-4" /><span className="flex-1">Prática</span>{activeModule === "direcao" && <Check className="h-4 w-4 text-primary" />}</DropdownMenuItem>)}
                  <DropdownMenuItem onClick={() => navigate({ to: "/biblioteca", search: { module_type: "toxicologico" } })} className="flex items-center gap-2 cursor-pointer rounded-xl"><Flame className="h-4 w-4" /><span className="flex-1">Toxicológico</span></DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {!acesso.carregando && acesso.feed && (<DropdownMenuItem onClick={() => navigate({ to: "/biblioteca", search: { module_type: "todas" } })} className="flex items-center gap-2 cursor-pointer rounded-xl"><Video className="h-4 w-4" /><span className="flex-1">Sala de Aula — todas as categorias</span></DropdownMenuItem>)}
                  <DropdownMenuItem onClick={goHome} className="flex items-center gap-2 cursor-pointer rounded-xl"><Home className="h-4 w-4" /><span className="flex-1">Início</span>{activeModule === "hub" && <Check className="h-4 w-4 text-primary" />}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              </>
            }
            right={
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goHome}
                  className="glass-pill flex h-10 w-10 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
                  aria-label="Início"
                  title="Início"
                >
                  <Home className="h-4 w-4" />
                </button>
                {/* Sem lua aqui: claro/escuro fica dentro do Meu perfil */}
                {user && atualizacaoApk && (
                  <button
                    type="button"
                    onClick={() => baixarApk(atualizacaoApk.apk)}
                    className="glass-pill relative flex h-10 w-10 items-center justify-center text-pink-500 transition-colors hover:text-foreground"
                    aria-label={`Atualização do aplicativo disponível${atualizacaoApk.versao ? `, versão ${atualizacaoApk.versao}` : ""}. Toque para atualizar`}
                    title="Atualização disponível — toque para atualizar"
                  >
                    <Bell className="h-5 w-5" />
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-black leading-none text-white">
                      1
                    </span>
                  </button>
                )}
                {user && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        className="glass-pill flex items-center gap-2 h-10 px-3 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                        aria-label="Menu da conta"
                      >
                        <span className="w-6 h-6 rounded-lg gradient-primary text-primary-foreground text-[11px] font-black flex items-center justify-center">
                          {(profile?.display_name || user.email || "?").charAt(0).toUpperCase()}
                        </span>
                        <span className="max-w-[110px] truncate hidden sm:inline">
                          {profile?.display_name || user.email}
                        </span>
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="glass-strong max-h-[85vh] w-60 overflow-y-auto border border-white/15 p-1.5">
                      {supportLink && (
                        <DropdownMenuItem asChild className="flex items-center gap-2 cursor-pointer rounded-xl">
                          <a href={supportLink} target="_blank" rel="noopener noreferrer">
                            {/* Mesmo símbolo do WhatsApp flutuante da tela inicial, parado aqui no Meu perfil (sem flutuar, sem anel rosa) */}
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white border border-white/20 shadow-[0_4px_12px_rgba(37,211,102,0.45)]" aria-hidden="true">
                              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor" role="img" aria-label="WhatsApp">
                                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                              </svg>
                            </span>
                            <span>Suporte no WhatsApp</span>
                          </a>
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem
                        onClick={openProfile}
                        className="flex items-center gap-2 cursor-pointer rounded-xl"
                      >
                        <UserRound className="h-4 w-4" />
                        <span>Meu perfil</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => navigate({ to: "/afiliada" })}
                        className="flex items-center gap-2 cursor-pointer rounded-xl"
                      >
                        <ShoppingBag className="h-4 w-4" />
                        <span>Indique e ganhe — 15%</span>
                      </DropdownMenuItem>
                      <div>
                        <DropdownMenuSeparator />
                        {sections
                          .filter((section) => section.id !== "admin")
                          .map((section) => (
                          (() => {
                            const itens = section.items.filter(
                              (item) => !["perfil", "suporte", "tema", "sair"].includes(item.id),
                            );
                            if (itens.length === 0) return null;
                            return (
                          <div key={section.id}>
                            <p className="px-2 pt-1.5 pb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{section.label}</p>
                            {itens.map((item) => (
                              <DropdownMenuItem key={item.id} onClick={() => runAction(item)} className="flex items-center gap-2 cursor-pointer rounded-xl">
                                <item.icon className="h-4 w-4" />
                                <span>{item.label}</span>
                              </DropdownMenuItem>
                            ))}
                          </div>
                            );
                          })()
                        ))}
                      </div>
                      {isAdmin && (
                        <>
                          <DropdownMenuSeparator />
                          <p className="px-2 pt-1.5 pb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Admin</p>
                          {[...ADMIN_ITEMS, ...(isSuper ? SUPER_ADMIN_ITEMS : [])].map((item) => (
                            <DropdownMenuItem key={item.adminSection} onClick={() => navigate({ to: "/admin", search: { tab: item.adminSection } })} className="flex items-center gap-2 cursor-pointer rounded-xl">
                              <item.icon className="h-4 w-4" />
                              <span>{item.label}</span>
                            </DropdownMenuItem>
                          ))}
                        </>
                      )}
                      <DropdownMenuSeparator />
                      <p className="px-2 pt-1.5 pb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                        {isSuper ? "Ver como" : "Estou estudando"}
                      </p>
                      {isSuper && (
                        <DropdownMenuItem
                          onClick={verTudoSuper}
                          className="flex items-center gap-2 cursor-pointer rounded-xl"
                        >
                          <Eye className="h-4 w-4" />
                          <span className="flex-1">Ver tudo (super admin)</span>
                          {activeModule === "hub" && (
                            <Check className="h-4 w-4 text-primary" />
                          )}
                        </DropdownMenuItem>
                      )}
                      {isSuperReal && (
                        <>
                          <DropdownMenuItem onClick={() => definirVerComo("admin")} className="flex items-center gap-2 cursor-pointer rounded-xl">
                            <Eye className="h-4 w-4" /><span className="flex-1">Ver como Admin</span>
                            {!verComoUsuaria && <Check className="h-4 w-4 text-primary" />}
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => definirVerComo("usuaria")} className="flex items-center gap-2 cursor-pointer rounded-xl">
                            <Eye className="h-4 w-4" /><span className="flex-1">Ver como Usuária</span>
                            {verComoUsuaria && <Check className="h-4 w-4 text-primary" />}
                          </DropdownMenuItem>
                        </>
                      )}
                      {(
                        [
                          { mod: "teorico", rotulo: "Teórico", Icone: BookOpen },
                          { mod: "psicotecnico", rotulo: "Psicotécnico", Icone: Brain },
                          { mod: "direcao", rotulo: "Prático", Icone: Car },
                        ] as const
                      ).filter(({ mod }) => acesso.carregando || (mod === "teorico" ? acesso.teorico : mod === "psicotecnico" ? acesso.psicotecnico : acesso.material)).map(({ mod, rotulo, Icone }) => (
                        <DropdownMenuItem
                          key={mod}
                          onClick={() => void trocarCategoria(mod)}
                          className="flex items-center gap-2 cursor-pointer rounded-xl"
                        >
                          <Icone className="h-4 w-4" />
                          <span className="flex-1">{rotulo}</span>
                          {activeModule === mod && (
                            <Check className="h-4 w-4 text-primary" />
                          )}
                        </DropdownMenuItem>
                      ))}
                      {isActive && (
                        <>
                          {activeModule === "teorico" && !acesso.carregando && acesso.material && (
                            <DropdownMenuItem
                              onClick={() => setCronogramaOpen(true)}
                              className="flex items-center gap-2 cursor-pointer rounded-xl"
                            >
                              <Calendar className="h-4 w-4" />
                              <span>Meu Cronograma</span>
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => triggerRatingPrompt("manual")}
                            className="flex items-center gap-2 cursor-pointer rounded-xl"
                          >
                            <Star className="h-4 w-4" />
                            Avaliar o app
                          </DropdownMenuItem>
                        </>
                      )}
                      <DropdownMenuItem
                        onClick={handleManualUpdate}
                        className="flex items-center gap-2 cursor-pointer rounded-xl"
                      >
                        <RefreshCw className="h-4 w-4" />
                        <span>Atualizar a versão</span>
                      </DropdownMenuItem>
                      {atualizacaoApk ? (
                        <DropdownMenuItem
                          onClick={() => baixarApk(atualizacaoApk.apk)}
                          className="flex items-center gap-2 cursor-pointer rounded-xl bg-pink-500/15 font-bold text-pink-600 focus:bg-pink-500/20 focus:text-pink-600 dark:text-pink-400 dark:focus:text-pink-400"
                        >
                          <span className="relative shrink-0">
                            <Bell className="h-4 w-4" />
                            <span className="absolute -right-1.5 -top-1.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-red-500 px-0.5 text-[9px] font-black leading-none text-white">
                              1
                            </span>
                          </span>
                          <span className="flex-1 leading-tight">
                            Atualização disponível
                            {atualizacaoApk.versao && (
                              <span className="block text-[11px] font-semibold opacity-80">
                                versão v{atualizacaoApk.versao} — toque para baixar
                              </span>
                            )}
                          </span>
                          <Download className="h-4 w-4 shrink-0" />
                        </DropdownMenuItem>
                      ) : jaInstalado() ? (
                        <DropdownMenuItem
                          disabled
                          className="flex items-center gap-2 rounded-xl opacity-70"
                        >
                          <Check className="h-4 w-4 text-emerald-500" />
                          <span>Aplicativo atualizado</span>
                        </DropdownMenuItem>
                      ) : (
                        <>
                          <DropdownMenuItem
                            onSelect={(e) => {
                              if (apkAtivo() && ehAndroid()) {
                                baixarApk();
                              } else {
                                e.preventDefault();
                                setMostrarPassosApp((v) => !v);
                              }
                            }}
                            className="flex items-center gap-2 cursor-pointer rounded-xl"
                          >
                            <Download className="h-4 w-4" />
                            <span>Baixar aplicativo</span>
                          </DropdownMenuItem>
                          {mostrarPassosApp && (
                            <div className="mb-1 rounded-2xl bg-[#17102e] p-1">
                              <PassosInstalacao />
                            </div>
                          )}
                        </>
                      )}
                      <DropdownMenuSeparator />
                      <p className="px-2 pt-1.5 pb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Configurações · Cor da plataforma</p>
                      <DropdownMenuItem onClick={() => setCor("rosa")} className="flex items-center gap-2 cursor-pointer rounded-xl">
                        <span className="h-4 w-4 rounded-full bg-pink-500 border border-white/40" /><span className="flex-1">Rosa</span>{cor === "rosa" && <Check className="h-4 w-4 text-primary" />}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setCor("azul")} className="flex items-center gap-2 cursor-pointer rounded-xl">
                        <span className="h-4 w-4 rounded-full bg-blue-500 border border-white/40" /><span className="flex-1">Azul</span>{cor === "azul" && <Check className="h-4 w-4 text-primary" />}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={toggleTheme}
                        className="flex items-center gap-2 cursor-pointer rounded-xl"
                      >
                        {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                        {theme === "dark" ? "Ativar modo claro" : "Ativar modo escuro"}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => void signOut()}
                        className="flex items-center gap-2 cursor-pointer text-destructive focus:text-destructive rounded-xl"
                      >
                        <LogOut className="h-4 w-4" />
                        Sair
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            }
          />
          </div>
        )}

        {/* Expiration warning */}
        {!isAdmin && profile && !profile.is_migrated && profile.expires_at && (() => {
          const diffTime = new Date(profile.expires_at).getTime() - new Date().getTime();
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          if (diffDays > 0 && diffDays <= 5) {
            return (
              <div className="bg-amber-500/15 border-b border-amber-500/30 text-amber-400 text-xs py-2 px-4 text-center font-medium flex items-center justify-center gap-1.5">
                <span>Atenção: Seu período de acesso expira em <strong>{diffDays} {diffDays === 1 ? "dia" : "dias"}</strong>!</span>
                <Link to="/checkout" className="underline font-bold text-foreground hover:text-primary ml-2">Renove agora</Link>
              </div>
            );
          }
          return null;
        })()}

        <RatingPrompt />
        {pathname === "/app" && activeModule === "teorico" && !acesso.carregando && acesso.material && <DailyCheckinBanner />}
        {activeModule === "teorico" && !acesso.carregando && acesso.material && (
          <CronogramaModal open={cronogramaOpen} onOpenChange={setCronogramaOpen} />
        )}


        {/* Carrinho de Dicas — mascote rosa dirigindo, canto inferior
            esquerdo. Só tela inicial, Feed e Meu perfil aberto; fora do
            simulado, da live e do pagamento/checkout. */}
        {!isPublicPage && !acesso.carregando && acesso.material &&
          carrinhoDeDicasPermitido(pathname, profileDialogOpen) && <CarrinhoDicas />}
        {/* Pré-teste: sem pop-up. Cartão na tela inicial, abaixo do ranking. */}

        {/* Main Content — o simulado gerencia o próprio espaço (altura fixa). */}
        <main
          className={`flex-1 min-w-0 ${esconderChromeCelular ? "pb-0 lg:pb-[calc(5.5rem+env(safe-area-inset-bottom))]" : "pb-[calc(5.5rem+env(safe-area-inset-bottom))]"}`}
        >
          {isPublicPage ? (
            <Outlet />
          ) : (
            <RequireAuth>
              <Outlet />
            </RequireAuth>
          )}
        </main>
      </div>

      <Dialog open={subscriptionDialogOpen} onOpenChange={setSubscriptionDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Minha assinatura</DialogTitle>
            <DialogDescription>
              Consulte o status e a validade do seu acesso à CNH Fora da Caixinha.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-muted-foreground">Status</span>
              <span className={`text-sm font-semibold ${
                profile?.status === "ativo" && !isProfileExpired(profile)
                  ? "text-success"
                  : "text-warning"
              }`}>
                {!profile
                  ? "Indisponível"
                  : profile.status === "ativo" && !isProfileExpired(profile)
                    ? "Ativa"
                    : profile.status === "ativo"
                      ? "Expirada"
                      : "Pendente"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-muted-foreground">Validade</span>
              <span className="text-right text-sm font-medium">
                {profile?.expires_at &&
                new Date(profile.expires_at).getTime() - Date.now() > 20 * 365 * 24 * 60 * 60 * 1000
                  ? "Vitalício ♾️"
                  : profile?.expires_at
                    ? new Date(profile.expires_at).toLocaleDateString("pt-BR")
                    : profile?.status === "ativo"
                      ? "Vitalício ♾️"
                    : "Não definida"}
              </span>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={profileDialogOpen}
        onOpenChange={(open) => {
          setProfileDialogOpen(open);
          if (!open) setProfileEditing(false);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Meu perfil</DialogTitle>
            <DialogDescription>
              Confira seus dados de cadastro. O e-mail é somente para consulta.
            </DialogDescription>
          </DialogHeader>
          {profile ? (
            profileEditing ? (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="profile-name">Nome completo</Label>
                  <Input
                    id="profile-name"
                    value={profileDraft.display_name}
                    onChange={(event) =>
                      setProfileDraft({
                        ...profileDraft,
                        display_name: event.target.value,
                      })
                    }
                    autoComplete="name"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-email">E-mail</Label>
                  <Input
                    id="profile-email"
                    value={profile.email ?? user?.email ?? ""}
                    readOnly
                    aria-readonly="true"
                  />
                  <p className="text-xs text-muted-foreground">
                    O e-mail não pode ser alterado por aqui.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-cpf">CPF</Label>
                  <Input
                    id="profile-cpf"
                    value={formatCpf(profileDraft.cpf)}
                    onChange={(event) =>
                      setProfileDraft({
                        ...profileDraft,
                        cpf: cleanCpf(event.target.value),
                      })
                    }
                    inputMode="numeric"
                    maxLength={14}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-phone">Telefone / WhatsApp</Label>
                  <Input
                    id="profile-phone"
                    value={formatPhone(profileDraft.phone)}
                    onChange={(event) =>
                      setProfileDraft({
                        ...profileDraft,
                        phone: cleanPhone(event.target.value),
                      })
                    }
                    inputMode="tel"
                    autoComplete="tel"
                    maxLength={15}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-employment">Situação profissional</Label>
                  <Select
                    value={profileDraft.employment_status}
                    onValueChange={(value) =>
                      setProfileDraft({
                        ...profileDraft,
                        employment_status: value,
                      })
                    }
                  >
                    <SelectTrigger id="profile-employment" className="w-full">
                      <SelectValue placeholder="Selecione..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NOT_SET}>Não informado</SelectItem>
                      {profileDraft.employment_status === "clt" && (
                        <SelectItem value="clt">CLT (cadastro anterior)</SelectItem>
                      )}
                      {PROFILE_EMPLOYMENT_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {profileDraft.employment_status === "outro" && (
                  <div className="space-y-2">
                    <Label htmlFor="profile-employment-other">Descreva sua situação</Label>
                    <Input
                      id="profile-employment-other"
                      value={profileDraft.employment_other}
                      onChange={(event) =>
                        setProfileDraft({
                          ...profileDraft,
                          employment_other: event.target.value,
                        })
                      }
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="profile-uf">Estado onde pretende fazer a prova</Label>
                  <Select
                    value={profileDraft.uf}
                    onValueChange={(value) =>
                      setProfileDraft({ ...profileDraft, uf: value })
                    }
                  >
                    <SelectTrigger id="profile-uf" className="w-full">
                      <SelectValue placeholder="Selecione seu estado" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NOT_SET}>Não informar agora</SelectItem>
                      {BRAZILIAN_STATES.map((state) => (
                        <SelectItem key={state.uf} value={state.uf}>
                          {state.uf} — {state.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  ["Nome completo", profile.display_name || "Não informado"],
                  ["E-mail", profile.email ?? user?.email ?? "Não informado"],
                  ["CPF", profile.cpf ? formatCpf(profile.cpf) : "Não informado"],
                  ["Telefone / WhatsApp", profile.phone ? formatPhone(profile.phone) : "Não informado"],
                  [
                    "Situação profissional",
                    getEmploymentLabel(profile.employment_status, profile.employment_other),
                  ],
                  [
                    "Estado da prova",
                    profile.uf
                      ? `${profile.uf} — ${BRAZILIAN_STATES.find((state) => state.uf === profile.uf)?.name ?? ""}`.trim()
                      : "Não informado",
                  ],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-border/30 bg-background/30 p-3">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="mt-1 break-words text-sm font-medium">{value}</p>
                  </div>
                ))}
              </div>
            )
          ) : (
            <p className="text-sm text-muted-foreground">
              Não foi possível carregar seus dados de perfil.
            </p>
          )}
          <DialogFooter>
            {profileEditing ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={cancelProfileEditing}
                  disabled={profileSaving}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  onClick={handleSaveProfile}
                  disabled={profileSaving}
                >
                  {profileSaving ? "Salvando..." : "Salvar alterações"}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                onClick={() => setProfileEditing(true)}
                disabled={!profile}
              >
                Editar dados
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {showChrome && (<>
      {verComoUsuaria && (
        <button type="button" onClick={() => definirVerComo("admin")} className="fixed bottom-24 right-3 z-[999] rounded-full bg-primary px-4 py-2 text-xs font-extrabold text-primary-foreground shadow-2xl">👁 Vendo como Usuária · Voltar para Admin</button>
      )}
        <div className={esconderChromeCelular ? "max-lg:hidden" : undefined}>
        <GlassTabBar
          compactaSimulado={pathname === "/simulado"}
          items={filtrarTabBarPorAcesso(tabBarItems(activeModule), acesso)}
          activeId={tabBarActiveId}
          onTab={runAction}
        />
        </div>
      </>)}

      {/* PALETA DE COMANDOS (Ctrl+K) */}
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        sections={sections}
        onNavigate={(item) => runAction(item)}
      />
    </div>
  );
}
