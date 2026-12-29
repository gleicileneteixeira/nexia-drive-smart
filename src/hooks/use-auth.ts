import React, { useEffect, useState, useRef, createContext, useContext, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";

export interface Profile {
  id: string;
  display_name: string | null;
  email: string | null;
  phone: string | null;
  cpf: string | null;
  uf: string | null;
  employment_status: string | null;
  employment_other: string | null;
  created_at: string;
  status: string; // 'pendente_pagamento' | 'ativo'
  /** 'pago' | 'liberado' | … — grupo de WhatsApp é só para 'pago'. */
  access_reason: string | null;
  expires_at: string | null;
  is_migrated: boolean | null;
  is_first_access: boolean | null;
  needs_new_password: boolean | null;
  access_status: string | null;
  group_status: string | null;
  whatsapp_invite_status: string;
  whatsapp_invite_later_at: string | null;
  whatsapp_invite_declines: number | null;
  free_trial_enabled: boolean | null;
}

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  isAdmin: boolean;
  isMock: boolean;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const auth = useAuthInternal();
  return React.createElement(AuthContext.Provider, { value: auth }, children);
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

// Quem já pagou (access_reason = 'pago') tem acesso vitalício e entra
// direto na plataforma: mesmo se o banco ficou com status pendente ou
// validade vencida (ativação parcial), a tela nunca mostra o painel da
// oferta nem trava o acesso de quem pagou.
function normalizarPago(p: Profile | null): Profile | null {
  if (!p || p.access_reason !== "pago") return p;
  const vencido = !p.expires_at || new Date(p.expires_at).getTime() <= Date.now();
  if (p.status === "ativo" && !vencido) return p;
  return {
    ...p,
    status: "ativo",
    expires_at: vencido
      ? new Date(Date.now() + 36500 * 24 * 60 * 60 * 1000).toISOString()
      : p.expires_at,
  };
}

function useAuthInternal() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isMock, setIsMock] = useState(false);
  // Espelho mutável do usuário atual (para o listener abaixo decidir sem
  // depender de closure obsoleta).
  const userRef = useRef<User | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const fetchProfileAndRole = async (userId: string) => {
    // 1. Check if mock mode is active
    if (typeof window !== "undefined" && localStorage.getItem("nexia:use_mock_mode") === "true") {
      const mockProfile = localStorage.getItem("nexia:mock_profile");
      if (mockProfile) {
        setProfile(JSON.parse(mockProfile));
      }
      setIsAdmin(localStorage.getItem("nexia:mock_is_admin") === "true");
      setIsMock(true);
      return;
    }

    try {
      // Regular Supabase fetch
      const { data: profileData, error: profileErr } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .single();
        
      if (profileErr) {
        // Retry once for race condition on trigger creation
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const { data: retryData, error: retryError } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", userId)
          .single();
        if (!retryError) {
          setProfile(normalizarPago(retryData as Profile));
        }
      } else {
        setProfile(normalizarPago(profileData as Profile));
      }

      // Fetch admin role
      const { data: roles, error: rolesErr } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .eq("role", "admin");
        
      setIsAdmin(!rolesErr && (roles?.length ?? 0) > 0);
    } catch (err) {
      console.error("Error fetching profile & role:", err);
    }
  };

  useEffect(() => {
    // Check local storage mock mode on initial load
    if (typeof window !== "undefined" && localStorage.getItem("nexia:use_mock_mode") === "true") {
      const mockUser = localStorage.getItem("nexia:mock_user");
      const mockProfile = localStorage.getItem("nexia:mock_profile");
      if (mockUser && mockProfile) {
        setUser(JSON.parse(mockUser));
        setProfile(JSON.parse(mockProfile));
        setIsAdmin(localStorage.getItem("nexia:mock_is_admin") === "true");
        setIsMock(true);
        setLoading(false);
        return;
      }
    }

    supabase.auth.getUser().then(({ data, error }) => {
      if (error) {
        // Se o token salvo for inválido no servidor (ex.: migração de Supabase), limpa o storage local
        if (error.status === 403 || error.message?.toLowerCase().includes("jwt")) {
          supabase.auth.signOut();
        }
        setUser(null);
        setProfile(null);
        setIsAdmin(false);
        setLoading(false);
        return;
      }
      const currentUser = data?.user ?? null;
      setUser(currentUser);
      if (currentUser) {
        fetchProfileAndRole(currentUser.id).finally(() => setLoading(false));
      } else {
        setProfile(null);
        setIsAdmin(false);
        setLoading(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      // 🛑 Não reativa o loading nem zera o usuário em eventos de foco/refresh de
      // token (ex.: TOKEN_REFRESHED, USER_UPDATED). Apenas eventos reais de sessão
      // devem alterar o estado — evitando tela azul de carregamento e redirecionamento
      // involuntário ao alternar de aba/minimizar a janela.
      if (_event !== "INITIAL_SESSION" && _event !== "SIGNED_IN" && _event !== "SIGNED_OUT") {
        return;
      }
      const currentUser = session?.user ?? null;
      const prev = userRef.current;
      userRef.current = currentUser;
      // Mesma sessão de antes (ex.: voltou de outra aba e o Supabase reemitiu
      // SIGNED_IN): atualiza o perfil em SILÊNCIO, sem loading — o RequireAuth
      // mostra spinner com loading=true e DESMONTA as telas, o que apagava
      // formulários em preenchimento (ex.: capa no admin).
      if (currentUser && prev && currentUser.id === prev.id) {
        fetchProfileAndRole(currentUser.id);
        return;
      }
      setUser(currentUser);
      if (currentUser) {
        setLoading(true);
        fetchProfileAndRole(currentUser.id).finally(() => setLoading(false));
      } else {
        if (localStorage.getItem("nexia:use_mock_mode") === "true") {
          return;
        }
        setProfile(null);
        setIsAdmin(false);
        setLoading(false);
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  async function signOut() {
    if (typeof window !== "undefined") {
      localStorage.removeItem("nexia:use_mock_mode");
      localStorage.removeItem("nexia:mock_user");
      localStorage.removeItem("nexia:mock_profile");
      localStorage.removeItem("nexia:mock_is_admin");
    }
    setIsMock(false);
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    setIsAdmin(false);
    // Sair do aplicativo volta para a landing page ("/"), nunca para o
    // cadastro/login. replace: o botão voltar não reabre a tela protegida.
    if (typeof window !== "undefined" && window.location.pathname !== "/") {
      window.location.replace("/");
    }
  }

  async function refreshProfile() {
    if (typeof window !== "undefined" && localStorage.getItem("nexia:use_mock_mode") === "true") {
      const mockProfile = localStorage.getItem("nexia:mock_profile");
      if (mockProfile) {
        setProfile(JSON.parse(mockProfile));
      }
      setIsAdmin(localStorage.getItem("nexia:mock_is_admin") === "true");
      setIsMock(true);
      return;
    }
    if (user) {
      await fetchProfileAndRole(user.id);
    }
  }

  return { user, profile, isAdmin, isMock, loading, signOut, refreshProfile };
}
