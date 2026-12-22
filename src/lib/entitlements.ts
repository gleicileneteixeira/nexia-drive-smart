// Regra de acesso da oferta: desmarcou no pedido = sem acesso.
// Material desmarcado -> sem Feed; grupo desmarcado -> sem pop-up
// do grupo. Comprou Kit (24h) ou o item -> libera.
// Legado (pagou antes da oferta, sem entitlements) mantém tudo;
// tabela ausente/erro nunca bloqueia quem já tinha acesso.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type Acesso = { carregando: boolean; simulado: boolean; feed: boolean; material: boolean; preTeste: boolean; grupo: boolean; psicotecnico: boolean; teorico: boolean };

export function useAcessoOferta(userId: string | undefined, accessReason: string | null | undefined, isSuper = false): Acesso {
  const [acesso, setAcesso] = useState<Acesso>({ carregando: true, simulado: true, feed: true, material: true, preTeste: true, grupo: true, psicotecnico: true, teorico: true });
  useEffect(() => {
    if (!userId) { setAcesso({ carregando: false, simulado: false, feed: false, material: false, preTeste: false, grupo: false, psicotecnico: false, teorico: false }); return; }
    if (isSuper) {
      setAcesso({ carregando: false, simulado: true, feed: true, material: true, preTeste: true, grupo: true, psicotecnico: true, teorico: true });
      return;
    }
    let cancelado = false;
    supabase.from("user_entitlements").select("recurso, origem").eq("user_id", userId)
      .then(({ data, error }) => {
        if (cancelado) return;
        if (error || !data || data.length === 0) {
          // Pago legado mantém tudo; não-pago sem registro: estudo sim,
          // grupo/pré-teste não (só quem pagou ou exceção registrada).
          const pago = accessReason === "pago";
          setAcesso({ carregando: false, simulado: true, feed: true, material: true, preTeste: pago, grupo: pago, psicotecnico: true, teorico: true });
          return;
        }
        const recursos = new Set(data.map((r: any) => r.recurso));
        // Acesso por item comprado: só simulador = só simulador;
        // material libera feed + pré-teste + placas/psicotécnico.
        const material = recursos.has("material") || recursos.has("feed");
        setAcesso({
          carregando: false,
          simulado: recursos.has("simulado"),
          feed: material,
          material,
          preTeste: accessReason === "pago" ? (recursos.has("pre-teste") || material)
            : data.some((r: any) => r.recurso === "pre-teste" && String(r.origem ?? "").startsWith("excecao:")),
          grupo: accessReason === "pago" ? recursos.has("grupo")
            : data.some((r: any) => r.recurso === "grupo" && String(r.origem ?? "").startsWith("excecao:")),
          // Combos: só psicotécnico não libera teórico e vice-versa;
          // material/kit (legado) mantém os dois, como hoje.
          psicotecnico: recursos.has("psicotecnico") || material,
          teorico: recursos.has("teorico") || recursos.has("simulado") || material,
        });
      });
    return () => { cancelado = true; };
  }, [userId, accessReason, isSuper]);
  return acesso;
}
