import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";
import { isProfileExpired } from "@/lib/subscription";
import { trackSite } from "@/lib/track-site";
import { capturarRefAfiliada } from "@/lib/afiliadas-client";

export const Route = createFileRoute("/")({
  component: LandingPage,
  head: () => ({
    meta: [
      { title: "Kit CNH Fora da Caixinha — Garanta sua aprovação de primeira nas provas" },
      {
        name: "description",
        content:
          "Kit completo para passar de primeira na primeira habilitação: psicotécnico, prova teórica e ajuda do grupo de apoio para a prova prática. Acesso vitalício.",
      },
    ],
  }),
});

function LandingPage() {
  const { user, profile, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => { capturarRefAfiliada(); trackSite("landing_view"); }, []);

  useEffect(() => {
    // A raiz é a primeira tela pública: a landing aprovada, sem valores.
    // Só o app instalado (source=pwa) entra direto na plataforma.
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

  return (
    <iframe
      src="/landing-kit.html?v=20261220-0256"
      title="Kit CNH Fora da Caixinha"
      className="fixed inset-0 z-50 h-dvh w-full border-0 bg-[#fff7fb]"
      onLoad={(e) => {
        try {
          e.currentTarget.contentDocument
            ?.querySelectorAll('a[href^="/cadastro"]')
            .forEach((a) => a.addEventListener("click", () => trackSite("cta_click")));
        } catch { /* métrica nunca quebra a landing */ }
      }}
    />
  );
}
