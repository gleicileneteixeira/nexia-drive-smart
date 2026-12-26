import type { ComponentType } from "react";
import type { LucideIcon } from "lucide-react";
import {
  IconeCronograma,
  IconeFeed,
  IconeTeorico,
  IconeToxicologico,
  IconeTreino,
  IconeVolante,
} from "./MenuIcons";
import { FeedBolinha } from "./FeedBolinha";
import {
  Home,
  Brain,
  BookOpen,
  Car,
  Clapperboard,
  Target,
  Trophy,
  Zap,
  Signpost,
  TrendingUp,
  MessageCircle,
  Palette,
  LogOut,
  Sparkles,
  Gauge,
  ClipboardCheck,
  User,
  CreditCard,
} from "lucide-react";

/**
 * Modelo de navegação do CNH Fora da Caixinha.
 * Fonte única usada pela SIDEBAR (desktop), pela TAB BAR (mobile) e
 * pela PALETA DE COMANDOS (Ctrl+K) — assim as três nunca divergem.
 *
 * Só navegação: nenhuma regra de negócio mora aqui.
 */

export type NavAction =
  /** volta ao hub (/app) e limpa o módulo ativo */
  | { kind: "home" }
  /** troca o módulo interno da área do aluno (sem mudar a lógica dele) */
  | { kind: "module"; module: "teorico" | "psicotecnico" | "direcao" }
  /** navega para uma rota */
  | { kind: "link"; to: string; search?: Record<string, string> }
  /** abre em nova aba (suporte/WhatsApp) */
  | { kind: "external"; href: string }
  /** ação do app (trocar tema, sair) */
  | { kind: "theme" }
  | { kind: "subscription" }
  | { kind: "profile" }
  | { kind: "schedule" }
  | { kind: "signout" }
  | { kind: "carrinho" };

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon | ComponentType<{ className?: string }>;
  action: NavAction;
  /** módulo indisponível: visual desativado, sem clique */
  soon?: boolean;
  /** termos extras para a busca da paleta */
  keywords?: string[];
}

export interface NavSection {
  id: string;
  label: string;
  items: NavItem[];
}

/** Os 5 eixos oficiais da prova — links diretos para o simulado por categoria. */
export const EIXOS_LINKS: NavItem[] = [
  { id: "eixo-legislacao", label: "Legislação", icon: BookOpen, action: { kind: "link", to: "/simulado", search: { categoria: "legislacao" } }, keywords: ["lei", "ctb", "legislar"] },
  { id: "eixo-defensiva", label: "Direção Defensiva", icon: Gauge, action: { kind: "link", to: "/simulado", search: { categoria: "direcao-defensiva" } }, keywords: ["defensiva", "seguranca"] },
  { id: "eixo-socorros", label: "Primeiros Socorros", icon: Sparkles, action: { kind: "link", to: "/simulado", search: { categoria: "primeiros-socorros" } }, keywords: ["socorro", "vitima", "resgate"] },
  { id: "eixo-mecanica", label: "Mecânica Básica", icon: Car, action: { kind: "link", to: "/simulado", search: { categoria: "mecanica" } }, keywords: ["motor", "veiculo"] },
  { id: "eixo-meio-ambiente", label: "Meio Ambiente", icon: TrendingUp, action: { kind: "link", to: "/simulado", search: { categoria: "meio-ambiente" } }, keywords: ["poluicao", "natureza"] },
];

/** Módulo escolhido no Início (hub = nenhum módulo escolhido ainda). */
export type ModuloAtivo = "hub" | "teorico" | "psicotecnico" | "direcao";

/**
 * Item "Simulados" — muda conforme o módulo escolhido no Início:
 *  - teórico/hub → "Simulados" (prova de 30 em /simulado);
 *  - psicotécnico → "Treinar agora" levando aos joguinhos (/psicotecnico).
 * Mesmo id ("simulado") nas duas versões para a pílula ativa não mudar de lugar.
 */
export function simuladosItem(modulo: ModuloAtivo): NavItem {
  return modulo === "psicotecnico"
    ? {
        id: "simulado",
        label: "Treinar agora",
        icon: Target,
        action: { kind: "link", to: "/psicotecnico" },
        keywords: [
          "treino",
          "joguinhos",
          "psicotecnico",
          "atencao",
          "memoria",
          "raciocinio",
          "palografico",
        ],
      }
    : {
        id: "simulado",
        label: "Simulados",
        icon: Target,
        action: { kind: "link", to: "/simulado" },
        keywords: ["prova", "teste", "30 questoes", "completo", "prova real"],
      };
}

/** Seções laterais contextualizadas pelo módulo ativo (sidebar + paleta + sheets). */
export function navSections(modulo: ModuloAtivo): NavSection[] {
  // No teórico o item é a prova completa (nome explícito dentro da seção
  // "Simulados"); no psicotécnico é o atalho "Treinar agora" dos joguinhos.
  const simulos =
    modulo === "psicotecnico"
      ? simuladosItem(modulo)
      : { ...simuladosItem(modulo), label: "Simulado completo" };
  return NAV_SECTIONS.map((s) => {
    const items = s.id === "treinar"
      ? [simulos, ...s.items.filter((i) => i.id !== "simulado")]
      : s.items;
    // Dentro de uma categoria, o Feed das seções (Meu perfil/paleta)
    // também fica travado nela — sem cair no Feed de todas.
    return {
      ...s,
      items: items.map((i) =>
        i.id === "galerias" && modulo !== "hub"
          ? { ...i, action: { kind: "link" as const, to: "/biblioteca", search: { module_type: modulo } } }
          : i,
      ),
    };
  });
}

/**
 * Item "Início" da barra de baixo (pedido dela, 2026-12-21): PRIMEIRO
 * item em TODAS as categorias/opções — Psicotécnico, Teórico, Prática,
 * Toxicológico e Feed — e também na tela inicial, para voltar ao hub
 * se entrou na categoria errada, sem caçar a casinha do topo (a do
 * topo continua; a barra ganha o Início escrito).
 * action "home" = goHome do AppShell: volta ao /app e LIMPA a
 * categoria ativa (localStorage + evento), então a inicial abre no
 * hub, não na categoria errada. id "inicio" não é item de material:
 * itemVisivelNoMenu mantém visível para todo mundo dentro da
 * plataforma, inclusive quem comprou só o simulador.
 */
const INICIO_ITEM: NavItem = {
  id: "inicio",
  label: "Início",
  icon: Home,
  action: { kind: "home" },
  keywords: ["hub", "dashboard", "comeco", "voltar", "categorias"],
};

/** Navegação inferior contextualizada pelo módulo em estudo. */
export function tabBarItems(modulo: ModuloAtivo): NavItem[] {
  if (modulo === "hub") {
    // Página inicial (mapa dela, 2026-12-20): Psicotécnico · Teórico ·
    // Prática · Toxicológico · Feed. O Feed daqui é o ÚNICO com todas as
    // categorias (sem module_type); Placas NÃO fica na inicial.
    // Início na frente (2026-12-21): 6 itens; o GlassTabBar entra no
    // modo compacto (nome inteiro sem cortar, ver GlassTabBar.tsx).
    // É esta barra que aparece também no Toxicológico e no Feed de
    // todas as categorias (rotas /biblioteca com módulo hub), então
    // essas duas opções também ganham o Início para voltar.
    return [
      INICIO_ITEM,
      {
        id: "psicotecnico",
        label: "Psicotécnico",
        icon: IconeTreino,
        action: { kind: "module", module: "psicotecnico" },
      },
      {
        id: "teorico",
        label: "Teórico",
        icon: IconeTeorico,
        action: { kind: "module", module: "teorico" },
      },
      {
        id: "pratico",
        label: "Prática",
        icon: IconeVolante,
        action: { kind: "module", module: "direcao" },
      },
      {
        id: "toxicologico",
        label: "Toxicológico",
        icon: IconeToxicologico,
        action: {
          kind: "link",
          to: "/biblioteca",
          search: { module_type: "toxicologico" },
        },
      },
      {
        id: "aulas",
        label: "Sala de Aula",
        icon: FeedBolinha,
        // Único Feed com todas as categorias: pede explicitamente, para
        // não herdar a categoria ativa salva no aparelho.
        action: { kind: "link", to: "/biblioteca", search: { module_type: "todas" } },
      },
    ];
  }

  if (modulo === "psicotecnico") {
    // Sala de Aula sempre antes do treino/simulado (2026-12-23).
    return [
      INICIO_ITEM,
      {
        id: "aulas",
        label: "Sala de Aula",
        icon: IconeFeed,
        action: {
          kind: "link",
          to: "/biblioteca",
          search: { module_type: "psicotecnico" },
        },
      },
      {
        ...simuladosItem(modulo),
        id: "psicotecnico",
        label: "Treino",
        icon: IconeTreino,
      },
    ];
  }

  if (modulo === "teorico") {
    // Teórico (ordem dela, 2026-12-23): Cronograma · Sala de Aula ·
    // Simulador — primeiro monta o cronograma, depois estuda na Sala
    // de Aula e por último faz simulado. Placas NÃO é item da barra
    // (decisão dela, 2026-12-21): mora dentro do Simulador.
    return [
      INICIO_ITEM,
      {
        id: "cronograma",
        label: "Cronograma",
        icon: IconeCronograma,
        action: { kind: "schedule" },
      },
      {
        id: "aulas",
        label: "Sala de Aula",
        icon: IconeFeed,
        action: {
          kind: "link",
          to: "/biblioteca",
          search: { module_type: "teorico" },
        },
      },
      {
        id: "simulado",
        label: "Simulador",
        icon: IconeVolante,
        action: { kind: "link", to: "/simulado" },
      },
    ];
  }

  if (modulo === "direcao") {
    return [
      INICIO_ITEM,
      {
        id: "aulas",
        label: "Sala de Aula",
        icon: IconeFeed,
        action: {
          kind: "link",
          to: "/biblioteca",
          search: { module_type: "direcao" },
        },
      },
    ];
  }

  return [
    INICIO_ITEM,
    {
      id: "teorico",
      label: "Teórico",
      icon: BookOpen,
      action: { kind: "module", module: "teorico" },
    },
    {
      id: "psicotecnico",
      label: "Psicotécnico",
      icon: Brain,
      action: { kind: "module", module: "psicotecnico" },
    },
    {
      id: "aulas",
      label: "Sala de Aula",
      icon: IconeFeed,
      action: { kind: "link", to: "/biblioteca" },
    },
    {
      id: "simulado",
      label: "Simulado",
      icon: ClipboardCheck,
      action: { kind: "link", to: "/simulado" },
    },
  ];
}

/**
 * Seções AULAS E MATERIAIS (conteúdo) e SIMULADOS (treino/prova).
 *
 * A separação é intencional: conteúdo de aula mora na primeira, prova e
 * treino na segunda. Nada de eixo de matéria dentro de "aulas" — os eixos
 * são atalhos de SIMULADO e por isso vivem na seção de simulados.
 *
 * CONTA é montada no AppShell porque depende do link de suporte do banco.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    id: "estudar",
    label: "Sala de Aula",
    items: [
      { id: "inicio", label: "Início", icon: Home, action: { kind: "home" }, keywords: ["hub", "dashboard", "comeco"] },
      { id: "teorico", label: "Sala de Aula", icon: BookOpen, action: { kind: "module", module: "teorico" }, keywords: ["teoria", "aulas", "conteudo", "resumo"] },
      { id: "psicotecnico", label: "Psicotécnico", icon: Brain, action: { kind: "module", module: "psicotecnico" }, keywords: ["ateno", "memoria", "raciocinio", "palografico", "teste"] },
      { id: "galerias", label: "Sala de Aula", icon: Clapperboard, action: { kind: "link", to: "/biblioteca" }, keywords: ["livros", "pdf", "materiais", "videos", "galeria", "apostila", "biblioteca", "feed"] },
      { id: "carrinho-dicas", label: "Carrinho de dicas", icon: Car, action: { kind: "carrinho" }, keywords: ["dicas", "carrinho", "macetes"] },
      // Infrações do CTB NÃO mora mais no Meu perfil (decisão dela,
      // 2026-12-21: três lugares com a mesma função confundiam). O guia
      // fica num lugar só, onde a aluna já estuda o assunto:
      // Teórico → Feed → Infrações e penalidades (cartão no topo da
      // grade daquele material, em biblioteca.tsx). A rota /infracoes
      // continua existindo; só o atalho duplicado saiu daqui. Questões
      // de infrações seguem no Simulador, que é treino, não o guia.
      { id: "pratico", label: "Direção Prática", icon: Car, action: { kind: "module", module: "direcao" }, keywords: ["pratica", "baliza", "manobras"] },
    ],
  },
  {
    id: "treinar",
    label: "Simulados",
    items: [
      { id: "simulado", label: "Simulado completo", icon: Target, action: { kind: "link", to: "/simulado" }, keywords: ["prova", "teste", "30 questoes", "completo", "prova real"] },
      { id: "turbo", label: "Zere Suas Erradas", icon: Zap, action: { kind: "link", to: "/turbo" }, keywords: ["cards", "rapido", "revisar"] },
      { id: "conquistas", label: "Conquistas", icon: Trophy, action: { kind: "link", to: "/conquistas" }, keywords: ["medalhas", "ranking", "gamificacao"] },
    ],
  },
];

/** Itens de CONTA — o AppShell monta o href do suporte em tempo de execução. */
export function contaSection(supportHref: string | null): NavSection {
  return {
    id: "conta",
    label: "Conta",
    items: [
      { id: "perfil", label: "Meu perfil", icon: User, action: { kind: "profile" }, keywords: ["cadastro", "dados pessoais", "uf"] },
      { id: "assinatura", label: "Minha assinatura", icon: CreditCard, action: { kind: "subscription" }, keywords: ["plano", "acesso", "validade", "pagamento"] },
      { id: "suporte", label: "Suporte", icon: MessageCircle, action: { kind: "external", href: supportHref ?? "#" }, keywords: ["whatsapp", "ajuda", "falar"] },
      { id: "tema", label: "Alternar tema", icon: Palette, action: { kind: "theme" }, keywords: ["cor", "tema", "escuro", "claro"] },
      { id: "sair", label: "Sair", icon: LogOut, action: { kind: "signout" }, keywords: ["logout", "encerrar"] },
    ],
  };
}

/** Achata as seções em uma lista (para a paleta de comandos). */
export function flattenSections(sections: NavSection[]): NavItem[] {
  return sections.flatMap((s) => s.items);
}

/** Acesso por item comprado (espelha useAcessoOferta, sem importar React aqui). */
export interface AcessoNav {
  carregando: boolean;
  simulado: boolean;
  feed: boolean;
  material: boolean;
  preTeste: boolean;
  grupo: boolean;
  psicotecnico: boolean;
  teorico: boolean;
}

// Botões visíveis só do que a pessoa pagou (regra dela, 2026-12-18):
// - só simulado = Início e Simulador (geral/categorias e o hub de
//   Placas dentro dele); os outros botões ficam ocultos;
// - psicotécnico só de quem comprou psicotécnico/kit; teórico só
//   de quem comprou teórico/kit; material/feed libera aulas, Feed, carrinho
//   de dicas, infrações, direção prática, turbo e conquistas;
// - pré-teste e grupo não têm botão no menu (pop-up, já com trava);
// - super admin e legado chegam com tudo true e veem todos os botões;
// - Conta e Admin nunca somem. Carregando: material ainda oculto,
//   para não piscar botão que a pessoa não comprou.
const ITENS_MATERIAL = new Set([
  "teorico", // Aulas da teoria (na sidebar)
  "galerias", // Feed
  "carrinho-dicas",
  "pratico",
  "turbo",
  "conquistas",
  "aulas",
  "cronograma",
  "toxicologico",
]);

export function itemVisivelNoMenu(id: string, acesso: AcessoNav): boolean {
  // "inicio" nunca some: quem está dentro sempre pode voltar ao hub,
  // mesmo comprando só o simulador ou enquanto o acesso carrega.
  if (id === "inicio") return true;
  if (id === "psicotecnico") return !acesso.carregando && acesso.psicotecnico;
  if (ITENS_MATERIAL.has(id)) return !acesso.carregando && acesso.material;
  // Simulador/eixos só para quem comprou o simulador (carregando
  // mantém visível: é o item base de todo pacote pago). Placas não tem
  // item próprio: fica dentro do Simulador, com a mesma trava dele.
  if (id === "simulado" || id.startsWith("eixo-")) {
    return acesso.carregando || acesso.simulado;
  }
  return true;
}

export function filtrarSecoesPorAcesso(
  sections: NavSection[],
  acesso: AcessoNav,
): NavSection[] {
  return sections
    .map((s) => ({ ...s, items: s.items.filter((i) => itemVisivelNoMenu(i.id, acesso)) }))
    .filter((s) => s.items.length > 0);
}

export function filtrarTabBarPorAcesso(
  items: NavItem[],
  acesso: AcessoNav,
): NavItem[] {
  // Na barra inferior, "teorico" é a porta do simulado por categoria
  // (não as aulas): fica para quem pagou só o simulado.
  return items.filter((i) =>
    i.id === "teorico" ? !acesso.carregando && acesso.teorico : itemVisivelNoMenu(i.id, acesso),
  );
}

/**
 * Categoria de estudo (ordem dela, 2026-12-19): dentro do ícone do
 * usuário a pessoa alterna Teórico ↔ Psicotécnico ↔ Prático e a
 * plataforma FILTRA o que ela vê pela categoria escolhida.
 * A escolha também salva em profiles.etapa_atual (mesmos valores do
 * completar cadastro) para voltar na mesma categoria em outro aparelho.
 */
export const ETAPA_POR_MODULO: Record<Exclude<ModuloAtivo, "hub">, string> = {
  teorico: "prova_teorica",
  psicotecnico: "psicotecnico",
  direcao: "pratica",
};

export function moduloDaEtapa(
  etapa?: string | null,
): Exclude<ModuloAtivo, "hub"> | null {
  if (etapa === "psicotecnico") return "psicotecnico";
  if (etapa === "pratica" || etapa === "pratico" || etapa === "direcao")
    return "direcao";
  if (etapa === "prova_teorica" || etapa === "modulos_cnh" || etapa === "teorico")
    return "teorico";
  return null;
}

// Itens de cada categoria nas seções Estudar/Treinar. Início e Feed
// ficam em todas; Conta e Admin nunca são filtrados por categoria.
// Quem comprou só o simulado continua limitado pelo filtro de acesso,
// que roda depois deste (os dois filtros se somam, nenhum libera o outro).
const ITENS_POR_MODULO: Record<Exclude<ModuloAtivo, "hub">, Set<string>> = {
  teorico: new Set([
    "inicio",
    "teorico",
    "galerias",
    "carrinho-dicas",
    "simulado",
    "turbo",
    "conquistas",
  ]),
  psicotecnico: new Set(["inicio", "psicotecnico", "galerias", "simulado"]),
  direcao: new Set(["inicio", "pratico", "galerias"]),
};

export function filtrarSecoesPorModulo(
  sections: NavSection[],
  modulo: ModuloAtivo,
): NavSection[] {
  if (modulo === "hub") return sections;
  const permitidos = ITENS_POR_MODULO[modulo];
  return sections
    .map((s) =>
      s.id === "estudar" || s.id === "treinar"
        ? { ...s, items: s.items.filter((i) => permitidos.has(i.id)) }
        : s,
    )
    .filter((s) => s.items.length > 0);
}
