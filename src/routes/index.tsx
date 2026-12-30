import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { isProfileExpired } from "@/lib/subscription";
import { trackSite } from "@/lib/track-site";
import { capturarRefAfiliada } from "@/lib/afiliadas-client";
import { LANDING_CAMPOS, landingPadrao, type LandingTextos } from "@/lib/landing-editavel";

export const Route = createFileRoute("/")({
  component: LandingPage,
  head: () => ({
    meta: [
      { title: "Kit Minha Primeira Habilitação — CNH Fora da Caixinha" },
      {
        name: "description",
        content:
          "Kit completo para passar de primeira na primeira habilitação: psicotécnico, prova teórica e ajuda do grupo de apoio para a prova prática. Acesso vitalício.",
      },
    ],
  }),
});

// Aplica os textos editados na super admin (app_settings) sobre a landing
// aprovada, só trocando texto (textContent) — layout aprovado não muda.
// Falha aqui nunca quebra a landing: fica o texto aprovado.
function aplicarTextos(doc: Document, t: LandingTextos) {
  const padrao = landingPadrao();
  const h1 = doc.querySelector("h1");
  if (h1 && t.landing_titulo !== padrao.landing_titulo) h1.textContent = t.landing_titulo;

  // Frase do topo: serve todos os estados (pílula logo acima do título).
  if (h1 && !doc.querySelector("[data-landing-estados]")) {
    const pill = doc.createElement("div");
    pill.setAttribute("data-landing-estados", "1");
    pill.textContent = t.landing_frase_estados;
    pill.style.cssText =
      "display:inline-block;background:#db2777;color:#fff;font-weight:700;font-size:13px;" +
      "padding:5px 14px;border-radius:999px;margin:0 auto 10px;";
    const wrap = doc.createElement("div");
    wrap.style.cssText = "text-align:center;";
    wrap.appendChild(pill);
    h1.parentElement?.insertBefore(wrap, h1);
  }

  if (t.landing_subtitulo !== padrao.landing_subtitulo) {
    doc.querySelectorAll("p").forEach((p) => {
      if (p.textContent?.includes("Pare de decorar")) p.textContent = t.landing_subtitulo;
    });
  }
  if (t.landing_botao !== padrao.landing_botao) {
    doc.querySelectorAll("a,button").forEach((el) => {
      if (el.textContent?.trim().toUpperCase().includes("GARANTA SEU KIT")) el.textContent = t.landing_botao;
    });
  }
  // Ano: troca ano solto no rodapé; se não houver, acrescenta discreto no fim.
  let achouAno = false;
  doc.querySelectorAll("footer, footer *").forEach((el) => {
    if (el.children.length === 0 && /(©|\(c\))?\s*20\d{2}/.test(el.textContent ?? "")) {
      el.textContent = (el.textContent ?? "").replace(/20\d{2}/g, t.landing_ano);
      achouAno = true;
    }
  });
  if (!achouAno && doc.body && !doc.querySelector("[data-landing-ano]")) {
    const rodape = doc.createElement("p");
    rodape.setAttribute("data-landing-ano", "1");
    rodape.textContent = `Kit Minha Primeira Habilitação — CNH Fora da Caixinha · ${t.landing_ano}`;
    rodape.style.cssText = "text-align:center;font-size:12px;opacity:.65;padding:18px 0 28px;";
    doc.body.appendChild(rodape);
  }
}

function LandingPage() {
  const { user, profile, loading } = useAuth();
  const navigate = useNavigate();
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => { capturarRefAfiliada(); trackSite("landing_view"); }, []);

  useEffect(() => {
    const isPwa =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("source") === "pwa";
    if (isPwa && !loading && user && profile) {
      if (profile.status === "ativo" && !isProfileExpired(profile)) {
        navigate({ to: "/app", replace: true });
      } else if (profile.status === "pendente_pagamento" || isProfileExpired(profile)) {
        navigate({ to: "/checkout", replace: true });
      }
    }
  }, [user, profile, loading, navigate]);

  async function aoCarregar() {
    const doc = frameRef.current?.contentDocument;
    if (!doc) return;
    try {
      doc.querySelectorAll('a[href^="/cadastro"]').forEach((a) =>
        a.addEventListener("click", () => trackSite("cta_click")));
    } catch { /* métrica nunca quebra a landing */ }
    try {
      const { data, error } = await supabase.from("app_settings").select("key, value")
        .in("key", LANDING_CAMPOS.map((c) => c.key));
      if (error) throw error;
      const textos = landingPadrao();
      for (const r of data ?? []) {
        if (r.value?.trim() && r.key in textos) (textos as Record<string, string>)[r.key] = r.value;
      }
      aplicarTextos(doc, textos);
    } catch {
      try { aplicarTextos(doc, landingPadrao()); } catch { /* fica a aprovada */ }
    }
  }

  return (
    <iframe
      ref={frameRef}
      src="/landing-kit.html?v=20261230-primeira-dobra-curta"
      title="Kit Minha Primeira Habilitação — CNH Fora da Caixinha"
      className="fixed inset-0 z-50 h-dvh w-full border-0 bg-[#fff7fb]"
      onLoad={aoCarregar}
    />
  );
}
