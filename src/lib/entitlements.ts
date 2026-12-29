// Regra de acesso da oferta: desmarcou no pedido = sem acesso.
// Material desmarcado -> sem Feed; grupo desmarcado -> sem pop-up
// do grupo. Comprou Kit (24h) ou o item -> libera.
// Legado (pagou antes da oferta, sem entitlements) mantém tudo;
// tabela ausente/erro nunca bloqueia quem já tinha acesso.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { compraAindaVale, perfilJaPagou } from "@/lib/subscription";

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

// Quem já pagou NUNCA vê a tela de valor/oferta. O perfil sozinho não
// basta: compra concluída com perfil ainda pendente/expirado (webhook
// parcial, ativação que falhou) também é pago — é o mesmo sinal que
// useAcessoOferta já usava e os portões (RequireAuth/app/cadastro/
// checkout) ignoravam, jogando quem pagou de volta para a oferta.
// Enquanto confere, carregando=true: portão espera, oferta não aparece.
export function useJaPagou(
  userId: string | undefined,
  profile: { status: string; expires_at: string | null; access_reason?: string | null } | null,
): { carregando: boolean; jaPagou: boolean } {
  const peloPerfil = perfilJaPagou(profile);
  const [compra, setCompra] = useState<{ userId: string; pagou: boolean } | null>(null);
  useEffect(() => {
    if (!userId || peloPerfil) return;
    let cancelado = false;
    Promise.all([
      supabase.from("pix_transactions").select("amount, plan_type, created_at")
        .eq("user_id", userId).eq("status", "CONCLUIDA")
        .order("created_at", { ascending: false }).limit(10),
      supabase.from("user_entitlements").select("origem").eq("user_id", userId),
    ]).then(([tx, ent]) => {
      if (cancelado) return;
      const pagouTx = (tx.data ?? []).some((t: any) => compraAindaVale(t));
      const pagouEnt = (ent.data ?? []).some((r: any) => {
        const o = String(r.origem ?? "");
        return o.startsWith("oferta:") || o === "pix" || o === "cartao";
      });
      setCompra({ userId, pagou: pagouTx || pagouEnt });
    }).catch(() => { if (!cancelado) setCompra({ userId, pagou: false }); });
    return () => { cancelado = true; };
  }, [userId, peloPerfil]);
  if (peloPerfil) return { carregando: false, jaPagou: true };
  if (!userId || !profile) return { carregando: true, jaPagou: false };
  if (!compra || compra.userId !== userId) return { carregando: true, jaPagou: false };
  return { carregando: false, jaPagou: compra.pagou };
}
