// Regra de acesso da oferta: desmarcou no pedido = sem acesso.
// Material desmarcado -> sem Feed; grupo desmarcado -> sem pop-up
// do grupo. Comprou Kit (24h) ou o item -> libera.
// Legado (pagou antes da oferta, sem entitlements) mantém tudo;
// tabela ausente/erro nunca bloqueia quem já tinha acesso.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type Acesso = { carregando: boolean; feed: boolean; grupo: boolean };

export function useAcessoOferta(userId: string | undefined, accessReason: string | null | undefined, isSuper = false): Acesso {
  const [acesso, setAcesso] = useState<Acesso>({ carregando: true, feed: true, grupo: true });
  useEffect(() => {
    if (!userId) { setAcesso({ carregando: false, feed: false, grupo: false }); return; }
    if (isSuper || accessReason !== "pago") {
      // Admin vê tudo; liberado/trial segue como hoje (sem pop-up grupo).
      setAcesso({ carregando: false, feed: true, grupo: isSuper });
      return;
    }
    let cancelado = false;
    supabase.from("user_entitlements").select("recurso").eq("user_id", userId)
      .then(({ data, error }) => {
        if (cancelado) return;
        if (error || !data || data.length === 0) {
          // Legado ou migration pendente: mantém acesso total.
          setAcesso({ carregando: false, feed: true, grupo: true });
          return;
        }
        const recursos = new Set(data.map((r: any) => r.recurso));
        setAcesso({
          carregando: false,
          feed: recursos.has("feed") || recursos.has("material"),
          grupo: recursos.has("grupo"),
        });
      });
    return () => { cancelado = true; };
  }, [userId, accessReason, isSuper]);
  return acesso;
}
