import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";

import { AppShell } from "@/components/AppShell";
import { AuthProvider } from "@/hooks/use-auth";
import { Toaster } from "@/components/ui/sonner";
import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Página não encontrada</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          A página que você procura não existe ou foi movida.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Voltar ao início
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  // Aba aberta durante um deploy tenta carregar o arquivo antigo da
  // página (chunk que não existe mais) e cai aqui. Nesse caso recarrega
  // uma única vez sozinho para pegar a versão nova; se repetir, mostra
  // a tela com a causa em vez de ficar recarregando em loop.
  const mensagem = error instanceof Error ? error.message : String(error ?? "");
  const ehChunkAntigo = /dynamically imported module|Importing a module script failed|Failed to fetch|ChunkLoadError|error loading dynamically/i.test(mensagem);
  if (ehChunkAntigo && typeof window !== "undefined") {
    try {
      const chave = "cnh:recarregou-chunk-antigo";
      if (!window.sessionStorage.getItem(chave)) {
        window.sessionStorage.setItem(chave, "1");
        window.location.reload();
      }
    } catch { /* sem sessionStorage: segue para a tela de erro */ }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Esta página não carregou
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Algo deu errado por aqui. Tente de novo ou volte ao início.
        </p>
        {mensagem && (
          <p className="mt-3 break-words rounded-xl bg-muted/60 px-3 py-2 text-xs font-semibold text-muted-foreground">
            Causa: {mensagem}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Tentar de novo
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Voltar ao início
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes" },
      { name: "theme-color", content: "#17102e" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "CNH Fora da Caixinha" },
      { title: "CNH Fora da Caixinha — As questões que realmente caem" },
      { name: "author", content: "CNH Fora da Caixinha" },
      { property: "og:title", content: "CNH Fora da Caixinha — As questões que realmente caem" },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://nexia-drive-simulado.vercel.app/" },
      { property: "og:image:type", content: "image/jpeg" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "CNH Fora da Caixinha — As questões que realmente caem" },
      { name: "description", content: "Simulado com mais de 2.000 questões oficiais, as mais cobradas na prova teórica do Detran. Kit CNH Fora da Caixinha — Primeira Habilitação." },
      { property: "og:description", content: "Simulado com mais de 2.000 questões oficiais, as mais cobradas na prova teórica do Detran. Kit CNH Fora da Caixinha — Primeira Habilitação." },
      { name: "twitter:description", content: "Simulado com mais de 2.000 questões oficiais, as mais cobradas na prova teórica do Detran. Kit CNH Fora da Caixinha — Primeira Habilitação." },
      { property: "og:image", content: "https://nexia-drive-simulado.vercel.app/api/og-image" },
      { name: "twitter:image", content: "https://nexia-drive-simulado.vercel.app/api/og-image" },
    ],
    links: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "https://pub-1731db1b52e84fc39536d65b347a9b0d.r2.dev/images/logo/favicon-32.png" },
      { rel: "icon", type: "image/png", sizes: "192x192", href: "https://pub-1731db1b52e84fc39536d65b347a9b0d.r2.dev/images/logo/icon-192.png" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "https://pub-1731db1b52e84fc39536d65b347a9b0d.r2.dev/images/logo/apple-touch-icon.png" },
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "preconnect",
        href: "https://fonts.gstatic.com",
        crossOrigin: "anonymous",
      },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head suppressHydrationWarning>
        <HeadContent />
      </head>
      <body suppressHydrationWarning>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AppShell />
        {/* Baixar app: só no primeiro acesso pago, antes do grupo
            (InstalarAppPrimeiroAcesso no checkout e no /app). */}
        {/* Sem este componente nenhum toast.success/toast.error aparecia na tela:
            o app inteiro ficava "mudo" quando algo dava certo ou errado. */}
        <Toaster position="top-center" richColors closeButton duration={6000} />
      </AuthProvider>
    </QueryClientProvider>
  );
}
