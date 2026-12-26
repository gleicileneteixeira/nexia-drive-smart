import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Loader2, Lock } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { SUPER_ADMIN_EMAIL } from "@/lib/library";
import { useAcessoOferta, type Acesso } from "@/lib/entitlements";

/** Trava por item comprado: quem pagou só o simulador não entra no
 * material/feed/pré-teste; quem comprou o item (ou Kit/legado) entra. */
export function GateAcesso({ recurso, titulo, children }: {
  recurso: "feed" | "material" | "preTeste" | "simulado" | "psicotecnico" | "teorico"; titulo: string; children: ReactNode;
}) {
  const { user, profile } = useAuth();
  const acesso: Acesso = useAcessoOferta(user?.id, profile?.access_reason, user?.email === SUPER_ADMIN_EMAIL);
  if (acesso.carregando) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin mr-2" /> Carregando seu acesso...
      </div>
    );
  }
  if (!acesso[recurso]) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center space-y-4">
        <Lock className="h-10 w-10 mx-auto text-primary" />
        <h1 className="text-2xl font-display font-bold">{titulo}</h1>
        <p className="text-sm text-muted-foreground">
          {recurso === "psicotecnico" ? (
            <>Esta área faz parte do <b>Simulado do Psicotécnico</b>, que não foi incluído no seu pedido.</>
          ) : recurso === "teorico" || recurso === "simulado" ? (
            <>Esta área faz parte do <b>Simulado do Teórico</b>, que não foi incluído no seu pedido.</>
          ) : (
            <>Esta área faz parte do <b>material de apoio</b>.
            Como ele não foi incluído no seu pedido, ela fica bloqueada para você.</>
          )}
        </p>
        <Link to="/checkout" className="inline-block rounded-xl bg-primary px-5 py-3 font-extrabold text-primary-foreground">
          Ver os pacotes</Link>
      </div>
    );
  }
  return <>{children}</>;
}
