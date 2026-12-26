import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { X, Users, Gift, PartyPopper, Image as ImageIcon } from "lucide-react";
/** Símbolo oficial do WhatsApp — o mesmo do botão flutuante (AppShell). */
function WhatsAppIcon({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className={className} fill="currentColor" role="img" aria-label="WhatsApp">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  );
}


type GroupKey = "whatsapp" | "tiktok";

type GroupConfig = {
  linkKey: string;
  showKey: string;
  title: string;
  description: string;
  badge: string;
};

const GROUP_KEYS: GroupKey[] = ["whatsapp", "tiktok"];

// Cooldown do popup do TikTok (não tem regra de recusas; só some por 3 dias após dispensar)
const DISMISS_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;

// Regra do convite do grupo de WhatsApp:
// - "Já sou membro" (joined)     -> nunca mais exibe
// - "Lembrar mais tarde" (later) -> exibe de novo no próximo acesso (1x por sessão)
// - "Não quero participar"       -> relembra após 3 dias, no máximo 3 vezes, depois nunca mais
const DECLINE_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000; // 3 dias
const MAX_DECLINES = 3;

// Guarda de sessão: o popup aparece no máximo 1x por sessão (aba). No próximo
// acesso (nova sessão) ele pode aparecer de novo, conforme a regra acima.
const SESSION_SHOWN_KEY = "nexia:whatsapp_popup_shown_session";

function shownThisSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(SESSION_SHOWN_KEY) === "1";
  } catch {
    return false;
  }
}

function markShownThisSession() {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(SESSION_SHOWN_KEY, "1");
  } catch {
    // ignora
  }
}

function getDismissedAt(key: GroupKey): number | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(`nexia:group_dismissed_at:${key}`);
  const n = raw ? Number(raw) : 0;
  return n > 0 ? n : null;
}

function setDismissedAt(key: GroupKey) {
  if (typeof window === "undefined") return;
  localStorage.setItem(`nexia:group_dismissed_at:${key}`, String(Date.now()));
}

const GROUP_CONFIG: Record<GroupKey, GroupConfig> = {
  whatsapp: {
    linkKey: "whatsapp_group_link",
    showKey: "show_group_popup",
    title: "Você foi convidado! Você está convidado a participar do nosso grupo exclusivo de primeiros condutores!",
    description:
      "Um grupo para você trocar experiências, tirar dúvidas e conversar com outras pessoas que estão passando pelo mesmo que você: a primeira habilitação. Não é um grupo grande — os alunos vão entrando e saindo conforme passam na prova — mas todo mundo que comprou o simulador pode participar. Vem com a gente!",
    badge: "Grupo exclusivo de primeiros condutores",
  },
  tiktok: {
    linkKey: "tiktok_group_link",
    showKey: "show_tiktok_popup",
    title: "Participe do nosso Grupo de Conversa!",
    description:
      "Converse com outros alunos, troque experiências e fique por dentro das novidades e dicas da CNH Fora da Caixinha.",
    badge: "Grupo de Conversa",
  },
};

type WhatsappInviteStatus = "pending" | "joined" | "dismissed" | "later";

// Status persistido no banco (whatsapp_invite_status + whatsapp_invite_declines):
//  - 'pending'   -> ainda não respondeu; exibe 1x por sessão (próximo acesso mostra de novo)
//  - 'joined'    -> entrou ou já era membro; nunca mais exibe
//  - 'later'     -> adiou; exibe de novo no próximo acesso (1x por sessão)
//  - 'dismissed' -> recusou; relembra após 3 dias (whatsapp_invite_later_at),
//                   no máximo 3 recusas (whatsapp_invite_declines); depois nunca mais
function getWhatsappShouldShow(
  status: string | null,
  laterAt: string | null,
  declines: number | null,
  legacyGroupStatus: string | null,
): boolean {
  if (legacyGroupStatus === "joined") return false;
  if (status === "joined") return false;

  if (status === "dismissed") {
    if ((declines ?? 0) >= MAX_DECLINES) return false;
    const at = laterAt ? new Date(laterAt).getTime() : 0;
    return Date.now() - at >= DECLINE_COOLDOWN_MS;
  }

  return true;
}

export function GroupPopups({
  userId,
  whatsappInviteStatus,
  laterAt,
  declines,
  groupStatus,
  canInviteWhatsappGroup = false,
  onDone,
  onVisibleChange,
}: {
  userId: string;
  whatsappInviteStatus: string | null;
  laterAt: string | null;
  declines: number | null;
  groupStatus: string | null;
  /** Convite do grupo de WhatsApp é só para quem pagou (access_reason = "pago"). */
  canInviteWhatsappGroup?: boolean;
  onDone?: () => void;
  onVisibleChange?: (visible: boolean) => void;
}) {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [dismissed, setDismissed] = useState<Partial<Record<GroupKey, boolean>>>(() => {
    const now = Date.now();
    const at = getDismissedAt("tiktok");
    const out: Partial<Record<GroupKey, boolean>> = {};
    if (at && now - at < DISMISS_COOLDOWN_MS) out.tiktok = true;
    return out;
  });
  const [tiktokJoined, setTiktokJoined] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("nexia:tiktok_group_joined") === "true";
    }
    return false;
  });

  useEffect(() => {
    // Grupo é só de quem pagou: quem não pode ser convidado nem lê o
    // link do grupo (sorteio/manual não recebe o link escondido).
    const keys = canInviteWhatsappGroup
      ? ["whatsapp_group_link", "show_group_popup", "tiktok_group_link", "show_tiktok_popup"]
      : ["tiktok_group_link", "show_tiktok_popup"];
    supabase.from("app_settings").select("key, value").in("key", keys).then(({ data }) => {
      if (data) {
        setSettings(Object.fromEntries(data.map((r) => [r.key, r.value])));
      }
    });
  }, [canInviteWhatsappGroup]);

  const pendingGroup = GROUP_KEYS.find((key) => {
    if (dismissed[key]) return false;
    const cfg = GROUP_CONFIG[key];
    if (settings[cfg.showKey] === "false" || settings[cfg.showKey] === undefined) return false;
    if (!settings[cfg.linkKey]) return false;
    if (key === "whatsapp") {
      // Grupo de WhatsApp é benefício de quem pagou: "liberado" e qualquer
      // outro status não recebe o convite.
      if (!canInviteWhatsappGroup) return false;
      // No máximo 1 exibição por sessão: no próximo acesso (nova sessão) pode aparecer de novo
      if (shownThisSession()) return false;
      return getWhatsappShouldShow(whatsappInviteStatus, laterAt, declines, groupStatus);
    }
    if (tiktokJoined) return false;
    return true;
  });

  useEffect(() => {
    if (pendingGroup === "whatsapp") markShownThisSession();
    onVisibleChange?.(!!pendingGroup);
  }, [pendingGroup, onVisibleChange]);

  if (!pendingGroup) return null;

  const activeGroup: GroupKey = pendingGroup;
  const cfg = GROUP_CONFIG[activeGroup];
  const link = settings[cfg.linkKey];

  async function setWhatsappInviteStatus(
    status: WhatsappInviteStatus,
    extra?: { whatsapp_invite_later_at?: string; whatsapp_invite_declines?: number },
  ) {
    const patch: {
      whatsapp_invite_status: WhatsappInviteStatus;
      whatsapp_invite_later_at?: string;
      whatsapp_invite_declines?: number;
    } = { whatsapp_invite_status: status, ...extra };
    await (supabase.from("profiles") as any).update(patch).eq("id", userId);
  }

  function handleJoinClick() {
    if (activeGroup === "whatsapp") {
      setWhatsappInviteStatus("joined");
      setDismissed((d) => ({ ...d, whatsapp: true }));
    } else {
      localStorage.setItem("nexia:tiktok_group_joined", "true");
      setTiktokJoined(true);
    }
    onDone?.();
  }

  async function markJoined() {
    if (activeGroup === "whatsapp") {
      // "Já sou membro": nunca mais convida
      await setWhatsappInviteStatus("joined");
      setDismissed((d) => ({ ...d, whatsapp: true }));
    } else {
      localStorage.setItem("nexia:tiktok_group_joined", "true");
      setTiktokJoined(true);
    }
    onDone?.();
  }

  async function remindLater() {
    if (activeGroup === "whatsapp") {
      // "Lembrar mais tarde": mostra de novo no próximo acesso
      await setWhatsappInviteStatus("later", { whatsapp_invite_later_at: new Date().toISOString() });
      setDismissed((d) => ({ ...d, whatsapp: true }));
    } else {
      setDismissedAt(activeGroup);
      setDismissed((d) => ({ ...d, [activeGroup]: true }));
    }
    onDone?.();
  }

  async function refuseTemporarily() {
    if (activeGroup === "whatsapp") {
      // "Não quero participar": relembra após 3 dias, no máximo 3 vezes
      const next = (declines ?? 0) + 1;
      await setWhatsappInviteStatus("dismissed", {
        whatsapp_invite_later_at: new Date().toISOString(),
        whatsapp_invite_declines: next,
      });
      setDismissed((d) => ({ ...d, whatsapp: true }));
    } else {
      setDismissedAt(activeGroup);
      setDismissed((d) => ({ ...d, [activeGroup]: true }));
    }
    onDone?.();
  }

  const coverImage = settings[activeGroup === "whatsapp" ? "whatsapp_group_cover" : "tiktok_group_cover"];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-card rounded-2xl p-6 max-w-md w-full shadow-xl border relative animate-in fade-in zoom-in duration-200">
        <button
          onClick={remindLater}
          className="absolute top-3 right-3 text-muted-foreground hover:text-foreground"
        >
          <X className="h-5 w-5" />
        </button>
        <div className="space-y-4">
          {coverImage ? (
            <div className="w-full h-32 rounded-xl overflow-hidden mx-auto">
              <img src={coverImage} alt="Capa do grupo" className="w-full h-full object-cover" />
            </div>
          ) : (
            <div className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto shadow-lg ${activeGroup === "whatsapp" ? "bg-[#25D366]" : "bg-gradient-to-br from-success to-emerald-600"}`}>
              {activeGroup === "whatsapp" ? (
                <WhatsAppIcon className="h-7 w-7 text-white" />
              ) : (
                <Users className="h-7 w-7 text-white" />
              )}
            </div>
          )}
          <div className="text-center">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 border border-primary/30 text-[10px] font-bold text-primary mb-2">
              {cfg.badge}
            </span>
            <h2 className="font-display font-bold text-lg">{cfg.title}</h2>
            <p className="text-sm text-muted-foreground mt-1">{cfg.description}</p>
          </div>
          <div className="space-y-2 pt-2">
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleJoinClick}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 text-base font-bold text-primary-foreground shadow hover:bg-primary/90 transition"
            >
              {activeGroup === "whatsapp" ? (
                <>
                  <WhatsAppIcon className="h-4 w-4" /> Entrar no Grupo
                </>
              ) : (
                <>
                  <PartyPopper className="h-4 w-4" /> Quero participar
                </>
              )}
            </a>
            <Button variant="outline" className="w-full" onClick={markJoined}>
              Já sou membro
            </Button>
            {activeGroup === "whatsapp" ? (
              <>
                <button
                  onClick={remindLater}
                  className="w-full text-xs text-muted-foreground hover:text-foreground py-2"
                >
                  Lembrar mais tarde
                </button>
                <button
                  onClick={refuseTemporarily}
                  className="w-full text-xs text-destructive/80 hover:text-destructive py-2"
                >
                  Não quero participar
                </button>
              </>
            ) : (
              <button
                onClick={remindLater}
                className="w-full text-xs text-muted-foreground hover:text-foreground py-2"
              >
                Agora não
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
