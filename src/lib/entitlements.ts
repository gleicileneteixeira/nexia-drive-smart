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
    // Acesso só do comprado (regra dela, 2026-12-26): pré-teste só
    // de quem comprou pré-teste/kit ou exceção ligada por ela;
    // material/simulado sozinhos NÃO liberam pré-teste escondido.
    // Legado pago sem entitlements mantém tudo, como antes.
    Promise.all([
      supabase.from("user_entitlements").select("recurso, origem").eq("user_id", userId),
      supabase.from("pix_transactions").select("id").eq("user_id", userId).eq("status", "CONCLUIDA").limit(1),
    ]).then(([{ data, error }, tx]) => {
        if (cancelado) return;
        const pago = accessReason === "pago" || Boolean(tx.data && tx.data.length > 0);
        if (error || !data || data.length === 0) {
          // Pago legado mantém tudo; não-pago sem registro: estudo sim,
          // grupo/pré-teste não (só quem pagou ou exceção registrada).
          setAcesso({ carregando: false, simulado: true, feed: true, material: true, preTeste: pago, grupo: accessReason === "pago", psicotecnico: true, teorico: true });
          return;
        }
        const recursos = new Set(data.map((r: any) => r.recurso));
        const origemDe = (recurso: string) => data.filter((r: any) => r.recurso === recurso).map((r: any) => String(r.origem ?? ""));
        // Material de apoio libera só Sala de Aula/Feed. Não libera
        // pré-teste nem o outro simulado escondido.
        const material = recursos.has("material") || recursos.has("feed");
        // Exceção/sorteio com simulado ligado é o kit de estudo dela:
        // mantém teórico + psicotécnico, sem grupo automático.
        const simuladoExcecao = origemDe("simulado").some((o) => o.startsWith("excecao:"));
        const teorico = recursos.has("teorico") || recursos.has("simulado");
        setAcesso({
          carregando: false,
          simulado: teorico,
          feed: material,
          material,
          // Pré-teste só comprado (kit/pré-teste/grupo+pré-teste) ou
          // exceção ligada por ela. Registro antigo vindo do item
          // material não conta: material não inclui pré-teste.
          preTeste: origemDe("pre-teste").some((o) => !o.includes("material")),
          // Grupo só de quem comprou o item grupo ou o kit: exceção/
          // sorteio nunca libera, mesmo com registro antigo. Compra
          // concluída conta mesmo se o perfil ainda não virou "pago".
          grupo: pago && origemDe("grupo").some((o) => !o.startsWith("excecao:")),
          // Só psicotécnico não libera teórico e vice-versa. Kit
          // grava os dois recursos explicitamente.
          psicotecnico: recursos.has("psicotecnico") || simuladoExcecao,
          teorico,
        });
      });
    return () => { cancelado = true; };
  }, [userId, accessReason, isSuper]);
  return acesso;
}
