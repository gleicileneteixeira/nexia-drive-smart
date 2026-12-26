import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Check, ExternalLink, Loader2, Lock, Pencil, Users, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { obterLinkGrupoInicio } from "@/lib/admin-operations.server";

/**
 * Grupo de estudos na tela inicial, compacto.
 * - Quem pagou o grupo: botão "Entrar no grupo" (link de
 *   app_settings.whatsapp_group_link, mesma fonte do popup e do Admin).
 * - Quem pagou outra coisa, sem o grupo: card continua como hoje,
 *   com a oferta do kit.
 * - Super admin: entrar + editar o link ali mesmo, sem ir ao Admin.
 * - Quem não pagou (exceção, sorteio/prêmio de live, manual, campanha,
 *   sem compra concluída): card NÃO aparece, igual ao pré-teste — sem
 *   cadeado, sem texto, sem botão. O servidor nem manda o link.
 */
export function GrupoInicioCard() {
  const navigate = useNavigate();
  const verificar = useServerFn(obterLinkGrupoInicio);
  const [ehSuperAdmin, setEhSuperAdmin] = useState(false);
  const [pago, setPago] = useState<boolean | null>(null);
  const [mostrarCard, setMostrarCard] = useState<boolean | null>(null);
  const [link, setLink] = useState("");
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [salvo, setSalvo] = useState(false);

  useEffect(() => {
    let vivo = true;
    // Link só vem do servidor para quem pagou o grupo (ou super
    // admin). Sorteio/manual não recebe o link nem escondido na tela.
    verificar()
      .then((r) => {
        if (!vivo) return;
        setEhSuperAdmin(!!r.ehSuperAdmin);
        setPago(!!r.pago);
        setMostrarCard(!!r.mostrarCard);
        setLink(r.link ?? "");
      })
      .catch((e) => {
        if (!vivo) return;
        // Sem conferir, card não aparece: nada de cadeado nem piscar
        // para quem não pagou por causa de uma falha de rede.
        setPago(false);
        setMostrarCard(false);
        setErro(e instanceof Error ? e.message : "Não consegui conferir o grupo.");
      });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function salvarLink() {
    const novo = rascunho.trim();
    if (novo && !/^https:\/\//i.test(novo)) {
      setErro("O link precisa começar com https:// — confira e salve de novo.");
      return;
    }
    setSalvando(true); setErro(""); setSalvo(false);
    const { error } = await supabase
      .from("app_settings")
      .upsert({ key: "whatsapp_group_link", value: novo }, { onConflict: "key" });
    setSalvando(false);
    if (error) {
      setErro(`Não salvou o link do grupo: ${error.message}`);
      return;
    }
    setLink(novo);
    setEditando(false);
    setSalvo(true);
  }

  const liberado = ehSuperAdmin || pago === true;

  // Enquanto confere e para quem não pagou, o card simplesmente não
  // existe na tela inicial — sem cadeado, sem texto, sem piscar.
  if (mostrarCard !== true) return null;

  return (
    <section className="glass w-full min-w-0 max-w-full space-y-2.5 overflow-hidden rounded-3xl p-3.5 shadow-card sm:p-4">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-success/15 text-success">
          <Users className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 font-display text-base font-bold">
            Grupo de estudos
            {!liberado && (
              <Lock aria-label="Bloqueado" className="h-3.5 w-3.5 shrink-0 text-primary/70" />
            )}
          </h2>
          <p className="break-words text-xs leading-snug text-muted-foreground">
            {liberado
              ? "Dúvidas, dicas e companhia até a aprovação. 💖"
              : "O grupo faz parte do kit completo."}
          </p>
        </div>
      </div>

      {/* Botões embaixo do título, ocupando a largura do card: na
          mesma linha eles espremiam o texto e cortavam no celular,
          principalmente para a super admin (Entrar + Editar link). */}
      {liberado ? (
        <div className="flex min-w-0 flex-wrap gap-1.5">
          {link ? (
            <a href={link} target="_blank" rel="noreferrer"
              className="inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl gradient-primary px-3 py-2.5 text-center text-xs font-semibold text-primary-foreground shadow-glow active:scale-95">
              Entrar no grupo <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            </a>
          ) : (
            !ehSuperAdmin && <span className="text-xs font-semibold text-muted-foreground">Link em breve</span>
          )}
          {ehSuperAdmin && !editando && (
            <button type="button" aria-label="Editar link do grupo" title="Editar link do grupo"
              onClick={() => { setRascunho(link); setEditando(true); setSalvo(false); }}
              className="inline-flex min-w-0 flex-1 items-center justify-center gap-1 rounded-xl border px-3 py-2.5 text-center text-xs font-semibold active:scale-95">
              <Pencil className="h-3.5 w-3.5 shrink-0" /> Editar link
            </button>
          )}
        </div>
      ) : (
        // Pagou sem o grupo: oferta continua como hoje.
        <button type="button" onClick={() => navigate({ to: "/checkout" })}
          className="w-full rounded-xl border px-3.5 py-2.5 text-xs font-semibold active:scale-95">
          Quero o kit
        </button>
      )}

      {ehSuperAdmin && editando && (
        <div className="space-y-2">
          <label className="block text-xs font-semibold" htmlFor="link-grupo-inicio">
            Link do grupo de WhatsApp
          </label>
          <div className="flex min-w-0 gap-1.5">
            <input id="link-grupo-inicio" value={rascunho} onChange={(e) => setRascunho(e.target.value)}
              placeholder="https://chat.whatsapp.com/…" inputMode="url"
              className="min-w-0 flex-1 rounded-xl border bg-transparent px-3 py-2.5 text-sm" />
            <button type="button" onClick={salvarLink} disabled={salvando}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl gradient-primary px-3.5 py-2.5 text-xs font-semibold text-primary-foreground disabled:opacity-60">
              {salvando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Salvar
            </button>
            <button type="button" aria-label="Cancelar edição" onClick={() => setEditando(false)}
              className="shrink-0 rounded-xl border px-2.5 py-2.5">
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Salvando aqui, muda também no popup do grupo e no Admin — é a mesma fonte.
          </p>
        </div>
      )}
      {salvo && <p className="text-xs font-bold text-success">✅ Link do grupo salvo.</p>}
      {erro && <p role="alert" className="text-xs font-bold text-red-600 dark:text-red-300">⚠️ {erro}</p>}
    </section>
  );
}
