import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Loader2, Eye, EyeOff, User, LogIn, ArrowLeft, Sparkles } from "lucide-react";
import { formatCpf, cleanCpf, isValidCpf } from "@/lib/cpf";
import { formatPhone, cleanPhone } from "@/lib/phone";
import { useAuth } from "@/hooks/use-auth";
import { isProfileExpired } from "@/lib/subscription";
import { triggerWebhook } from "@/services/webhookService";
import { BRAZILIAN_STATES, isBrazilianUf } from "@/lib/brazilian-states";

export const Route = createFileRoute("/cadastro")({
  component: CadastroPage,
  head: () => ({ meta: [{ title: "Criar Conta — Nexia DETRAN" }] }),
});

type Employment =
  | "carteira_assinada"
  | "autonomo"
  | "estudante"
  | "trabalha_estuda"
  | "desempregado"
  | "outro";

const EMPLOYMENT_LABELS: Record<Employment, string> = {
  carteira_assinada: "CLT (Carteira Assinada)",
  autonomo: "Autônomo(a)",
  estudante: "Estudante",
  trabalha_estuda: "Trabalha e Estuda",
  desempregado: "Desempregado(a)",
  outro: "Outros",
};

const employmentToDb: Record<Employment, string> = {
  carteira_assinada: "carteira_assinada",
  autonomo: "autonomo",
  estudante: "estudante",
  trabalha_estuda: "trabalha_estuda",
  desempregado: "desempregado",
  outro: "outro",
};

// Campo com "?" explicando por que pedimos (oferta 1 aprovada).
function Ajuda({ texto }: { texto: string }) {
  const [aberta, setAberta] = useState(false);
  return (
    <span className="inline-flex flex-col">
      <button type="button" aria-label="Por que pedimos isso?" onClick={() => setAberta(!aberta)}
        className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] font-black text-primary-foreground cursor-pointer">?</button>
      {aberta && <span className="mt-1 block rounded-lg bg-primary/10 border border-primary/20 px-2 py-1 text-xs font-normal text-muted-foreground">{texto}</span>}
    </span>
  );
}

function maskEmail(email: string): string {
  if (!email) return "";
  const parts = email.split("@");
  if (parts.length !== 2) return email;
  const [local, domain] = parts;
  if (local.length <= 3) {
    return local[0] + "***@" + domain;
  }
  return local.slice(0, 2) + "*".repeat(local.length - 3) + local[local.length - 1] + "@" + domain;
}

function CadastroPage() {
  const navigate = useNavigate();
  const { user, profile, loading: authLoading } = useAuth();
  
  const [mode, setMode] = useState<"signup" | "login">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  
  const [name, setName] = useState("");
  const [cpf, setCpf] = useState("");
  const [phone, setPhone] = useState("");
  const [uf, setUf] = useState("");
  const [employment, setEmployment] = useState<Employment | "">("");
  const [employmentOther, setEmploymentOther] = useState("");
  const [etapa, setEtapa] = useState("");
  const [oferta1Ativa, setOferta1Ativa] = useState(true);
  useEffect(() => {
    supabase.from("app_settings").select("value").eq("key", "oferta_24h").maybeSingle()
      .then(({ data }) => {
        try {
          const cfg = data?.value ? JSON.parse(data.value) : null;
          if (cfg && (cfg.ativa === false || cfg.ofertas?.oferta1 === false)) setOferta1Ativa(false);
        } catch { /* mantém padrão */ }
      });
  }, []);
  
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<"choose" | "phone_input" | "phone_confirm" | "cpf_input" | "cpf_confirm" | "email_input">("choose");
  const [forgotPhone, setForgotPhone] = useState("");
  const [forgotPhoneLoading, setForgotPhoneLoading] = useState(false);
  const [forgotPhoneResult, setForgotPhoneResult] = useState<{ last4: string; email: string } | null>(null);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotCpf, setForgotCpf] = useState("");
  const [forgotCpfLoading, setForgotCpfLoading] = useState(false);
  const [forgotCpfResult, setForgotCpfResult] = useState<{ email: string; last4Phone: string } | null>(null);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [legacyUserModal, setLegacyUserModal] = useState(false);
  const [legacyEmail, setLegacyEmail] = useState("");
  const [legacyPassword, setLegacyPassword] = useState("");
  const [legacyConfirmPassword, setLegacyConfirmPassword] = useState("");
  const [legacyLoading, setLegacyLoading] = useState(false);
  const [showLegacyPw, setShowLegacyPw] = useState(false);
  const [showLegacyConfirmPw, setShowLegacyConfirmPw] = useState(false);

  const extractErrorMessage = (err: any): string => {
    if (!err) return '';
    if (typeof err === 'string') return err;
    if (err.message && typeof err.message === 'string') return err.message;
    if (err.error_description && typeof err.error_description === 'string') return err.error_description;
    if (err.msg && typeof err.msg === 'string') return err.msg;
    try {
      return JSON.stringify(err);
    } catch {
      return 'Ocorreu um erro desconhecido.';
    }
  };

  // Redirect if user is already logged in
  useEffect(() => {
    if (!authLoading && user && profile) {
      if (isProfileExpired(profile)) {
        navigate({ to: "/checkout", replace: true });
      } else {
        navigate({ to: "/app", replace: true });
      }
    }
  }, [user, profile, authLoading, navigate]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMsg("");
    
    try {
      if (mode === "signup") {
        if (typeof window !== "undefined") localStorage.removeItem("nexia:gift_opened");
        if (!name.trim() || !cpf.trim() || !phone.trim() || !email.trim() || !password.trim()) {
          throw new Error("Preencha todos os campos obrigatórios.");
        }
        if (!isValidCpf(cpf)) {
          throw new Error("CPF inválido. Verifique os números digitados.");
        }
        if (!employment) {
          throw new Error("Selecione sua situação profissional.");
        }
        if (oferta1Ativa && !etapa) {
          throw new Error("Selecione a etapa atual do processo da primeira habilitação.");
        }
        if (uf && !isBrazilianUf(uf)) {
          throw new Error("Selecione um estado válido.");
        }
        if (employment === "outro" && !employmentOther.trim()) {
          throw new Error("Descreva sua situação profissional.");
        }

        // Pre-check: CPF already exists?
        try {
          const { checkCpfExists } = await import("@/lib/admin-operations.server");
          const { exists } = await checkCpfExists({ data: { cpf } });
          if (exists) {
            throw new Error("Este CPF já está cadastrado. Utilize outro CPF ou faça login com a conta existente.");
          }
        } catch (cpfErr) {
          if (cpfErr instanceof Error && cpfErr.message.includes("CPF já está cadastrado")) throw cpfErr;
          console.error("Erro ao verificar CPF:", cpfErr);
        }
        
        // Pre-check: Email already exists in profiles (legacy client check)?
        let isLegacyEmail = false;
        let legacyUserEmail = email;
        try {
          const { checkLegacyAccessSecure } = await import("@/lib/admin-operations.server");
          const status = await checkLegacyAccessSecure({ data: { input: email } });
          if (status.found && status.isMigratedUser && status.needsFirstAccess) {
            isLegacyEmail = true;
            legacyUserEmail = status.userEmail || email;
          }
        } catch (checkErr) {
          console.error("Erro ao verificar email existente:", checkErr);
        }

        if (isLegacyEmail) {
          setLegacyEmail(legacyUserEmail);
          setLegacyPassword("");
          setLegacyConfirmPassword("");
          setLegacyUserModal(true);
          setLoading(false);
          return;
        }
        
        // Register in Supabase auth with mock fallback.
        // Usa o admin API com email_confirm: true para NÃO enviar e-mail de
        // confirmação ao cliente — a conta é criada e usada imediatamente.
        let signUpData = null;
        let authError: any = null;

        try {
          const { createUserWithoutConfirmation } = await import("@/lib/admin-operations.server");
          const createRes = await createUserWithoutConfirmation({
            data: {
              email,
              password,
              display_name: name.trim().toUpperCase(),
              cpf,
              phone: phone || null,
              employment_status: employmentToDb[employment as Employment] ?? employment,
              employment_other: employment === "outro" ? employmentOther.trim() : null,
              uf: uf || null,
              etapa_atual: etapa || null,
            },
          });

          if (createRes.success && createRes.userId) {
            // Sign in to establish the session
            const sessionRes = await supabase.auth.signInWithPassword({ email, password });
            if (sessionRes.error) {
              authError = sessionRes.error;
            } else {
              signUpData = { user: sessionRes.data.user, session: sessionRes.data.session };
            }
          } else if (createRes.alreadyRegistered) {
            authError = { message: "Este e-mail já possui cadastro em nosso sistema de alunos!" };
          } else {
            authError = { message: createRes.error || "Erro ao criar conta." };
          }
        } catch (err) {
          authError = { message: extractErrorMessage(err) };
        }
        
        if (authError) {
          let rawMsg = authError?.message || authError?.error_description || "";

          // Erro de rede ("Failed to fetch"): a requisição pode ter chegado e a conta
          // pode ter sido criada mesmo sem a resposta voltar. Tenta fazer login para
          // verificar — se funcionar, o cadastro foi concluído e seguimos normalmente.
          const isNetworkError =
            authError?.status == null &&
            (/failed to fetch/i.test(rawMsg) ||
              /network error/i.test(rawMsg) ||
              /networkerror/i.test(rawMsg) ||
              /fetch failed/i.test(rawMsg) ||
              authError?.name === "TypeError");

          if (isNetworkError) {
            try {
              const recovery = await supabase.auth.signInWithPassword({ email, password });
              if (!recovery.error && recovery.data?.user) {
                await supabase
                  .from("profiles")
                  .update({ needs_new_password: false, is_first_access: false })
                  .eq("id", recovery.data.user.id);
                toast.success("Cadastro realizado com sucesso!");
                navigate({ to: "/checkout" });
                setLoading(false);
                return;
              }
            } catch (recoverErr) {
              console.error("Erro ao confirmar cadastro após falha de rede:", recoverErr);
            }
            // Não conseguiu confirmar: tenta de novo o cadastro uma vez
            try {
              const { createUserWithoutConfirmation } = await import("@/lib/admin-operations.server");
              const retryCreate = await createUserWithoutConfirmation({
                data: {
                  email,
                  password,
                  display_name: name.trim().toUpperCase(),
                  cpf,
                  phone: phone || null,
                  employment_status: employmentToDb[employment as Employment] ?? employment,
                  employment_other: employment === "outro" ? employmentOther.trim() : null,
                  uf: uf || null,
                  etapa_atual: etapa || null,
                },
              });
              if (retryCreate.success && retryCreate.userId) {
                const sessionRes = await supabase.auth.signInWithPassword({ email, password });
                if (!sessionRes.error && sessionRes.data.session) {
                  signUpData = { user: sessionRes.data.user, session: sessionRes.data.session };
                  authError = null;
                } else {
                  authError = sessionRes.error;
                  rawMsg = authError?.message || "";
                }
              } else if (retryCreate.alreadyRegistered) {
                authError = { message: "already registered" };
                rawMsg = "already registered";
              } else {
                authError = { message: retryCreate.error || "Erro ao criar conta." };
                rawMsg = authError?.message || "";
              }
              // Se o retry diz que o e-mail já está cadastrado, a conta foi criada no
              // primeiro envio — tenta o login uma última vez para confirmar.
              if (/already registered|already been registered/i.test(rawMsg)) {
                try {
                  const finalRecovery = await supabase.auth.signInWithPassword({ email, password });
                  if (!finalRecovery.error && finalRecovery.data?.user) {
                    await supabase
                      .from("profiles")
                      .update({ needs_new_password: false, is_first_access: false })
                      .eq("id", finalRecovery.data.user.id);
                    toast.success("Cadastro realizado com sucesso!");
                    navigate({ to: "/checkout" });
                    setLoading(false);
                    return;
                  }
                } catch (finalErr) {
                  console.error("Erro no login final após retry:", finalErr);
                }
              }
            } catch (retryErr) {
              authError = { message: extractErrorMessage(retryErr) };
              console.error("Retry de cadastro falhou:", retryErr);
            }

            if (!authError) {
              // cai no fluxo normal de sucesso abaixo
            } else {
              const netMsg = "Não foi possível confirmar seu cadastro por falha de conexão. Sua conta pode já ter sido criada — tente fazer login ou recarregue a página e tente novamente.";
              setErrorMsg(netMsg);
              toast.error(netMsg);
              setLoading(false);
              return;
            }
          } else {
            let msg: string;
            let isLegacyUser = false;
            if (rawMsg.includes("CPF") || rawMsg.includes("profiles_cpf_unique")) {
              msg = "Este CPF já está cadastrado. Utilize outro CPF ou faça login com a conta existente.";
            } else if (rawMsg.includes("already registered") || rawMsg.includes("already been registered")) {
              isLegacyUser = true;
              try {
                await supabase.auth.resetPasswordForEmail(email, {
                  redirectTo: `${window.location.origin}/reset-password`
                });
              } catch (resetErr) {
                console.error("Erro ao enviar reset de senha:", resetErr);
              }
              msg = "Seu e-mail já possui cadastro em nosso sistema de alunos! Enviamos uma notificação para o seu e-mail com instruções para você criar/redefinir sua nova senha. Verifique sua caixa de entrada e de spam.";
            } else if (rawMsg.includes("Database error") || rawMsg.includes("500")) {
              msg = "Erro ao criar conta. Verifique se seus dados não estão duplicados ou tente novamente.";
            } else {
              msg = rawMsg || "Erro ao criar conta. Tente novamente.";
            }
            setErrorMsg(msg);
            if (isLegacyUser) {
              toast.info(msg, { duration: 8000 });
            } else {
              toast.error(msg);
            }
            setLoading(false);
            return;
          }
        }

        if (signUpData?.user && signUpData?.session) {
          const createdAt = new Date(signUpData.user.created_at).getTime();
          const now = Date.now();
          if (now - createdAt > 10000) {
            await supabase.auth.signOut();
            setErrorMsg("Este e-mail já está cadastrado. Faça login ou use outro e-mail.");
            toast.error("Este e-mail já está cadastrado.");
            setMode("login");
            setPassword("");
            setLoading(false);
            return;
          }
          await supabase
            .from("profiles")
            .update({ needs_new_password: false, is_first_access: false })
            .eq("id", signUpData.user.id);
          toast.success("Cadastro realizado com sucesso!");
          triggerWebhook("USER_CREATED", {
            id: signUpData.user.id,
            email,
            name: name.trim().toUpperCase(),
            phone,
            cpf,
          });
          navigate({ to: "/checkout" });
          setLoading(false);
          return;
        }

          toast.success("Cadastro realizado com sucesso!");
          if (typeof window !== "undefined") {
            localStorage.removeItem("nexia:gift_opened");
          }
          navigate({ to: "/checkout" });
      } else {
        // Pre-check for legacy/migrated users who need a new password
        let isLegacyNeedsPassword = false;
        let legacyUserEmail = email;
        try {
          const { checkLegacyAccessSecure } = await import("@/lib/admin-operations.server");
          const status = await checkLegacyAccessSecure({ data: { input: email } });
              if (status.found && status.isMigratedUser && (status.needsNewPassword ?? status.needsFirstAccess)) {
            isLegacyNeedsPassword = true;
            legacyUserEmail = status.userEmail || email;
          }
        } catch (checkErr) {
          console.error("Erro ao verificar status de migração:", checkErr);
        }

        if (isLegacyNeedsPassword) {
          setLegacyEmail(legacyUserEmail);
          setLegacyPassword("");
          setLegacyConfirmPassword("");
          setLegacyUserModal(true);
          setLoading(false);
          return;
        }

        // Resolve email dynamically from CPF if login input matches CPF
        let loginEmail = email;
        try {
          const { checkLegacyAccessSecure } = await import("@/lib/admin-operations.server");
          const status = await checkLegacyAccessSecure({ data: { input: email } });
          if (status.found && status.userEmail) {
            loginEmail = status.userEmail;
          }
        } catch (err) {
          console.error("Erro ao resolver e-mail do CPF:", err);
        }

        // Sign in with resolved e-mail
        const { checkLoginBlockSecure } = await import("@/lib/admin-operations.server");
        const blockCheck = await checkLoginBlockSecure({ data: { input: loginEmail } });
        if (blockCheck.blocked) {
          const msg = "Usuário bloqueado por excesso de tentativas de login incorretas. Redefina sua senha ou entre em contato com o suporte.";
          setErrorMsg(msg);
          toast.error(msg);
          setLoading(false);
          return;
        }

        let signInError: any = null;
        try {
          const { error } = await supabase.auth.signInWithPassword({ email: loginEmail, password });
          signInError = error;
        } catch (err) {
          signInError = err;
        }

        if (signInError) {
          const isInvalidCredentials =
            signInError.status === 400 ||
            signInError.message?.toLowerCase().includes("credentials") ||
            signInError.message?.toLowerCase().includes("grant") ||
            signInError.code === "invalid_credentials" ||
            signInError.code === "invalid_grant";

          if (isInvalidCredentials) {
            try {
              const { recordFailedLoginAttempt } = await import("@/lib/admin-operations.server");
              const res = await recordFailedLoginAttempt({ data: { input: loginEmail } });
              if (res.blocked) {
                const msg = "Usuário bloqueado por excesso de tentativas de login incorretas. Redefina sua senha ou entre em contato com o suporte.";
                setErrorMsg(msg);
                toast.error(msg);
                setLoading(false);
                return;
              } else {
                const remaining = 3 - res.attempts;
                const msg = `E-mail/CPF ou senha incorretos. Você tem mais ${remaining} tentativa${remaining > 1 ? "s" : ""}.`;
                setErrorMsg(msg);
                toast.error(msg);
                setLoading(false);
                return;
              }
            } catch (blockErr) {
              console.error("Erro ao gravar tentativa de login:", blockErr);
            }

            try {
              const { checkLegacyAccessSecure } = await import("@/lib/admin-operations.server");
              const status = await checkLegacyAccessSecure({ data: { input: email } });

              if (status.found && status.isMigratedUser && (status.needsNewPassword ?? status.needsFirstAccess)) {
                setLegacyEmail(status.userEmail);
                setLegacyPassword("");
                setLegacyConfirmPassword("");
                setLegacyUserModal(true);
                setLoading(false);
                return;
              } else {
                const { checkIfEmailExists } = await import("@/lib/admin-operations.server");
                const { exists } = await checkIfEmailExists({ data: { email: loginEmail } });
                if (exists) {
                  const msg = "E-mail/CPF ou senha incorretos.";
                  setErrorMsg(msg);
                  toast.error(msg);
                  setLoading(false);
                  return;
                }
              }
            } catch (checkErr) {
              console.error("Erro ao verificar email existente:", checkErr);
            }

            const msg = "Não encontramos nenhum cadastro com este e-mail. Preencha seus dados abaixo para criar sua conta!";
            toast.info(msg, { duration: 6000 });
            setMode("signup");
            setLoading(false);
            return;
          }

          const msg = "Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.";
          setErrorMsg(msg);
          toast.error(msg);
          setLoading(false);
          return;
        }
        
        // Reset attempts on successful login
        try {
          const { data: userData } = await supabase.auth.getUser();
          if (userData?.user?.id) {
            const { resetFailedLoginAttempts } = await import("@/lib/admin-operations.server");
            await resetFailedLoginAttempts({ data: { userId: userData.user.id } });
          }
        } catch (resetErr) {
          console.error("Erro ao resetar tentativas de login:", resetErr);
        }

        toast.success("Bem-vinda(o) de volta!");
        // Navigation will be handled by useEffect above
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Ocorreu um erro no processamento.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function onForgot(e: React.FormEvent) {
    e.preventDefault();
    setForgotLoading(true);
    try {
      const { requestPasswordResetSecure } = await import("@/lib/admin-operations.server");
      await requestPasswordResetSecure({ data: { input: forgotEmail } });
      toast.success("Senha temporária gerada e enviada para o seu e-mail!");
      setForgotOpen(false);
      resetForgotState();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao redefinir senha.");
    } finally {
      setForgotLoading(false);
    }
  }

  async function onForgotPhoneLookup(e: React.FormEvent) {
    e.preventDefault();
    setForgotPhoneLoading(true);
    try {
      const { lookupPhoneForReset } = await import("@/lib/admin-operations.server");
      const result = await lookupPhoneForReset({ data: { phone: forgotPhone } });
      if (!result.found) {
        toast.error("Telefone não encontrado. Tente recuperar via e-mail.");
        setForgotStep("choose");
        setForgotPhone("");
        return;
      }
      setForgotPhoneResult({ last4: result.last4, email: result.email });
      setForgotStep("phone_confirm");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao buscar telefone.");
    } finally {
      setForgotPhoneLoading(false);
    }
  }

  async function onForgotPhoneSend() {
    if (!forgotPhoneResult) return;
    setForgotLoading(true);
    try {
      const { requestPasswordResetSecure } = await import("@/lib/admin-operations.server");
      await requestPasswordResetSecure({ data: { input: forgotPhoneResult.email } });
      toast.success("Senha temporária gerada e enviada para o e-mail cadastrado!");
      setForgotOpen(false);
      resetForgotState();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar e-mail.");
    } finally {
      setForgotLoading(false);
    }
  }

  async function onForgotCpfLookup(e: React.FormEvent) {
    e.preventDefault();
    setForgotCpfLoading(true);
    try {
      const { lookupCpfForReset } = await import("@/lib/admin-operations.server");
      const result = await lookupCpfForReset({ data: { cpf: forgotCpf } });
      if (!result.found) {
        toast.error("CPF não encontrado. Tente recuperar por outro método.");
        setForgotStep("choose");
        setForgotCpf("");
        return;
      }
      setForgotCpfResult({ email: result.email, last4Phone: result.last4Phone });
      setForgotStep("cpf_confirm");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao buscar CPF.");
    } finally {
      setForgotCpfLoading(false);
    }
  }

  async function onForgotCpfSend() {
    if (!forgotCpfResult) return;
    setForgotLoading(true);
    try {
      const { requestPasswordResetSecure } = await import("@/lib/admin-operations.server");
      await requestPasswordResetSecure({ data: { input: forgotCpfResult.email } });
      toast.success("Senha temporária gerada e enviada para o e-mail cadastrado!");
      setForgotOpen(false);
      resetForgotState();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar e-mail.");
    } finally {
      setForgotLoading(false);
    }
  }

  async function handleDefinePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!legacyPassword || !legacyConfirmPassword) {
      toast.error("Por favor, preencha todos os campos obrigatórios.");
      return;
    }
    if (legacyPassword !== legacyConfirmPassword) {
      toast.error("As senhas não coincidem.");
      return;
    }
    if (legacyPassword.length < 6) {
      toast.error("A senha deve ter pelo menos 6 caracteres.");
      return;
    }

    setLegacyLoading(true);
    try {
      const { registerLegacyUser } = await import("@/lib/admin-operations.server");
      const res = await registerLegacyUser({ data: { email: legacyEmail, password: legacyPassword } });
      
      if (!res.success) {
        throw new Error(res.error || "Erro ao definir senha.");
      }

      // Log in immediately
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: legacyEmail,
        password: legacyPassword
      });

      if (signInErr) throw signInErr;

      // Fallback: ensure profile flags are cleared client-side
      await supabase
        .from("profiles")
        .update({ needs_new_password: false, is_first_access: false })
        .eq("id", (await supabase.auth.getUser()).data.user?.id ?? "");

      toast.success("Senha cadastrada com sucesso! Bem-vindo(a)!");
      setLegacyUserModal(false);
      // Redirect handled by useEffect — checks isProfileExpired
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar senha.");
    } finally {
      setLegacyLoading(false);
    }
  }

  function resetForgotState() {
    setForgotStep("choose");
    setForgotPhone("");
    setForgotPhoneResult(null);
    setForgotEmail("");
    setForgotCpf("");
    setForgotCpfResult(null);
  }

  return (
    <div className="mx-auto max-w-md px-4 py-10 md:py-16">
      <Link to="/" className="text-xs text-muted-foreground flex items-center gap-1 mb-6 hover:text-foreground">
        <ArrowLeft className="h-3 w-3" /> Voltar para o início
      </Link>

      <div className="glass rounded-3xl p-7 md:p-8 shadow-card border border-border/40">
          <div className="flex justify-center mb-6">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary-glow">
              {mode === "signup" ? <User className="h-6 w-6" /> : <LogIn className="h-6 w-6" />}
            </div>
          </div>

          {mode === "signup" && (
            <p className="text-right mb-2">
              <button type="button" onClick={() => setMode("login")} className="text-sm font-extrabold text-primary hover:underline cursor-pointer">
                Ir para minha conta →
              </button>
            </p>
          )}
          <h1 className="text-2xl md:text-3xl font-display font-bold text-center mb-1">
            {mode === "signup" ? "Criar Conta" : "Fazer Login"}
          </h1>
        <p className="text-sm text-muted-foreground text-center mb-6">
          {mode === "signup" ? "Cadastre-se para acessar o simulador" : "Insira seus dados para continuar"}
        </p>

        {typeof errorMsg === 'string' && errorMsg.trim() !== '' ? (
          <div className="mb-4 text-xs text-destructive bg-destructive/10 rounded-xl px-4 py-3 border border-destructive/20 font-medium">
            {errorMsg}
          </div>
        ) : null}

        <form onSubmit={onSubmit} className="space-y-4">
          {mode === "signup" && (
            <>
              <div>
                <Label htmlFor="name">Seu nome *<Ajuda texto="É como vamos te chamar dentro da plataforma." /></Label>
                <Input 
                  id="name" 
                  required 
                  placeholder="Seu nome"
                  value={name} 
                  onChange={(e) => setName(e.target.value)} 
                  className="bg-background/40 border-border/30"
                />
              </div>
              <div>
                <Label htmlFor="cpf">CPF *<Ajuda texto="O CPF identifica o seu cadastro e evita conta duplicada." /></Label>
                <Input 
                  id="cpf" 
                  required 
                  inputMode="numeric" 
                  placeholder="000.000.000-00" 
                  maxLength={14}
                  value={formatCpf(cpf)} 
                  onChange={(e) => setCpf(cleanCpf(e.target.value))} 
                  className="bg-background/40 border-border/30"
                />
              </div>
              <div>
                <Label htmlFor="phone">WhatsApp *<Ajuda texto="Usamos para enviar notificações, avisos e o convite do grupo." /></Label>
                <Input 
                  id="phone" 
                  required 
                  inputMode="tel" 
                  placeholder="(00) 90000-0000"
                  maxLength={15}
                  value={formatPhone(phone)} 
                  onChange={(e) => setPhone(cleanPhone(e.target.value))} 
                  className="bg-background/40 border-border/30"
                />
                <p className="text-xs text-amber-400 mt-1">
                  ⚠️ 📲 Cadastre seu WhatsApp com DDD — ele será usado para notificações e para recuperar sua senha. Verifique se o número está correto, pois as notificações serão recebidas através dele.
                </p>
              </div>
              <div>
                <Label htmlFor="uf">Estado onde pretende fazer a prova<Ajuda texto="As questões e regras mudam um pouco por estado; assim treinamos do seu jeito." /></Label>
                <Select value={uf} onValueChange={setUf}>
                  <SelectTrigger id="uf" className="h-11 w-full bg-background/40 border-border/30">
                    <SelectValue placeholder="Selecione seu estado" />
                  </SelectTrigger>
                  <SelectContent>
                    {BRAZILIAN_STATES.map((state) => (
                      <SelectItem key={state.uf} value={state.uf}>
                        {state.uf} — {state.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="employment">Situação profissional *<Ajuda texto="Ajuda a gente a preparar condições e campanhas para você depois." /></Label>
                <Select value={employment} onValueChange={(v) => setEmployment(v as Employment)}>
                  <SelectTrigger id="employment" className="h-11 w-full bg-background/40 border-border/30">
                    <SelectValue placeholder="Selecione…" />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(EMPLOYMENT_LABELS) as Employment[]).map((key) => (
                      <SelectItem key={key} value={key}>
                        {EMPLOYMENT_LABELS[key]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {oferta1Ativa && (
              <div>
                <Label htmlFor="etapa">Etapa atual do processo da primeira habilitação *<Ajuda texto="Assim mostramos o treino certo para o momento em que você está." /></Label>
                <Select value={etapa} onValueChange={setEtapa}>
                  <SelectTrigger id="etapa" className="h-11 w-full bg-background/40 border-border/30">
                    <SelectValue placeholder="Selecione…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="modulos_cnh">Módulos da CNH</SelectItem>
                    <SelectItem value="psicotecnico">Psicotécnico</SelectItem>
                    <SelectItem value="prova_teorica">Prova teórica</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              )}
              {employment === "outro" && (
                <div>
                  <Label htmlFor="employmentOther">Descreva sua situação *</Label>
                  <Input
                    id="employmentOther"
                    value={employmentOther}
                    onChange={(e) => setEmploymentOther(e.target.value)}
                    placeholder="Descreva sua situação"
                    className="bg-background/40 border-border/30"
                  />
                </div>
              )}
            </>
          )}

          <div>
            <Label htmlFor="email">
              {mode === "signup" ? <>E-mail *<Ajuda texto="É o seu acesso à plataforma e serve para recuperar a senha." /></> : "CPF ou E-mail *"}
            </Label>
            <Input 
              id="email" 
              type={mode === "signup" ? "email" : "text"} 
              required 
              placeholder={mode === "signup" ? "seuemail@exemplo.com" : "000.000.000-00 ou seuemail@exemplo.com"}
              value={email} 
              onChange={(e) => setEmail(e.target.value)} 
              className="bg-background/40 border-border/30"
            />
          </div>

          <div>
            <Label htmlFor="password">Senha *{mode === "signup" && <Ajuda texto="É com ela que você entra no sistema." />}</Label>
            <div className="relative">
              <Input 
                id="password" 
                type={showPw ? "text" : "password"} 
                required 
                placeholder={mode === "signup" ? "Crie uma senha" : "Digite sua senha"}
                value={password} 
                onChange={(e) => setPassword(e.target.value)} 
                className="bg-background/40 border-border/30"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowPw(!showPw)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {mode === "login" && (
              <button type="button" onClick={() => { setForgotEmail(email); setForgotStep("choose"); setForgotPhone(""); setForgotPhoneResult(null); setForgotOpen(true); }}
                className="mt-2 text-xs text-primary hover:underline cursor-pointer">
                Esqueceu sua senha?
              </button>
            )}
          </div>

          <Button type="submit" disabled={loading} className="w-full h-12 rounded-xl font-bold cursor-pointer mt-2">
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin mx-auto" />
            ) : mode === "signup" ? (
              "Cadastrar e Ir para o Simulador"
            ) : (
              "Acessar Minha Conta"
            )}
          </Button>
        </form>

        <div className="mt-6 text-center text-sm border-t border-border/20 pt-5">
          {mode === "signup" ? (
            <p className="text-muted-foreground">
              Já tem uma conta?{" "}
              <button onClick={() => setMode("login")} className="text-primary hover:underline font-extrabold cursor-pointer">
                Acessar minha conta
              </button>
            </p>
          ) : (
            <p className="text-muted-foreground">
              Não tem uma conta ainda?{" "}
              <button onClick={() => setMode("signup")} className="text-primary hover:underline font-semibold cursor-pointer">
                Cadastrar-se
              </button>
            </p>
          )}
        </div>

        {typeof window !== "undefined" && 
          (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" || import.meta.env.DEV) && (
          <div className="mt-6 border-t border-border/20 pt-4 text-center">
            <p className="text-xs text-warning mb-2 font-semibold">⚠️ Modo de Desenvolvimento Ativo</p>
            <Button
              type="button"
              variant="outline"
              className="w-full text-xs text-warning border-warning/30 hover:bg-warning/10 cursor-pointer"
              onClick={() => {
                localStorage.setItem("nexia:use_mock_mode", "true");
                const mockId = "00000000-0000-0000-0000-" + Math.floor(Math.random() * 100000000000).toString().padStart(12, "0");
                const mockUser = { id: mockId, email: "tester@nexiadrive.com.br" };
                const mockProfile = {
                  id: mockId,
                  display_name: "Testador Nexia",
                  email: "tester@nexiadrive.com.br",
                  phone: "(11) 99999-9999",
                  cpf: "000.000.000-00",
                  status: "ativo",
                  uf: null,
                };
                localStorage.setItem("nexia:mock_user", JSON.stringify(mockUser));
                localStorage.setItem("nexia:mock_profile", JSON.stringify(mockProfile));
                localStorage.setItem("nexia:mock_is_admin", "false");
                toast.success("Modo Simulação offline ativado!");
                window.location.href = "/app";
              }}
            >
              Entrar em Modo Simulação (Bypass Login)
            </Button>
          </div>
        )}
      </div>

      <Dialog open={forgotOpen} onOpenChange={(open) => { setForgotOpen(open); if (!open) resetForgotState(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Recuperar senha</DialogTitle>
            <DialogDescription>
              {forgotStep === "choose" && "Escolha como deseja recuperar sua senha."}
              {forgotStep === "phone_input" && "Informe o telefone que você cadastrou."}
              {forgotStep === "phone_confirm" && "Confirme seus dados abaixo."}
              {forgotStep === "cpf_input" && "Informe o CPF que você cadastrou."}
              {forgotStep === "cpf_confirm" && "Confirme seus dados abaixo."}
              {forgotStep === "email_input" && "Informe seu e-mail. Enviaremos um link seguro para redefinir sua senha."}
            </DialogDescription>
          </DialogHeader>

          {forgotStep === "choose" && (
            <div className="space-y-3 pt-2">
              <button type="button" onClick={() => setForgotStep("phone_input")}
                className="w-full flex items-center gap-3 p-4 rounded-xl border border-border/40 bg-background/40 hover:bg-accent/50 transition-colors text-left cursor-pointer">
                <span className="text-2xl">📱</span>
                <div>
                  <p className="font-semibold text-sm">Recuperar via Telefone</p>
                  <p className="text-xs text-muted-foreground">Informe o telefone cadastrado</p>
                </div>
              </button>
              <button type="button" onClick={() => setForgotStep("cpf_input")}
                className="w-full flex items-center gap-3 p-4 rounded-xl border border-border/40 bg-background/40 hover:bg-accent/50 transition-colors text-left cursor-pointer">
                <span className="text-2xl">🪪</span>
                <div>
                  <p className="font-semibold text-sm">Recuperar via CPF</p>
                  <p className="text-xs text-muted-foreground">Informe o CPF cadastrado</p>
                </div>
              </button>
              <button type="button" onClick={() => setForgotStep("email_input")}
                className="w-full flex items-center gap-3 p-4 rounded-xl border border-border/40 bg-background/40 hover:bg-accent/50 transition-colors text-left cursor-pointer">
                <span className="text-2xl">📧</span>
                <div>
                  <p className="font-semibold text-sm">Recuperar via E-mail</p>
                  <p className="text-xs text-muted-foreground">Receba o link no seu e-mail</p>
                </div>
              </button>
            </div>
          )}

          {forgotStep === "phone_input" && (
            <form onSubmit={onForgotPhoneLookup} className="space-y-4">
              <div>
                <Label htmlFor="forgotPhone">Telefone</Label>
                <Input id="forgotPhone" type="tel" required placeholder="(00) 00000-0000"
                  value={forgotPhone} onChange={(e) => setForgotPhone(e.target.value)} />
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => setForgotStep("choose")}>Voltar</Button>
                <Button type="submit" disabled={forgotPhoneLoading}>
                  {forgotPhoneLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Buscar
                </Button>
              </DialogFooter>
            </form>
          )}

          {forgotStep === "phone_confirm" && forgotPhoneResult && (
            <div className="space-y-4">
              <div className="rounded-xl bg-background/40 border border-border/30 p-4 space-y-2">
                <p className="text-sm text-muted-foreground">Últimos 4 dígitos do telefone:</p>
                <p className="text-lg font-bold tracking-widest">****{forgotPhoneResult.last4}</p>
                <p className="text-sm text-muted-foreground mt-2">Link será enviado para o e-mail:</p>
                <p className="text-sm font-semibold">{maskEmail(forgotPhoneResult.email)}</p>
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => { setForgotStep("phone_input"); setForgotPhoneResult(null); }}>Outro telefone</Button>
                <Button type="button" disabled={forgotLoading} onClick={onForgotPhoneSend}>
                  {forgotLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Enviar link
                </Button>
              </DialogFooter>
            </div>
          )}

          {forgotStep === "cpf_input" && (
            <form onSubmit={onForgotCpfLookup} className="space-y-4">
              <div>
                <Label htmlFor="forgotCpf">CPF</Label>
                <Input id="forgotCpf" type="text" required placeholder="000.000.000-00" maxLength={14}
                  value={formatCpf(forgotCpf)} onChange={(e) => setForgotCpf(e.target.value)} />
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => setForgotStep("choose")}>Voltar</Button>
                <Button type="submit" disabled={forgotCpfLoading}>
                  {forgotCpfLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Buscar
                </Button>
              </DialogFooter>
            </form>
          )}

          {forgotStep === "cpf_confirm" && forgotCpfResult && (
            <div className="space-y-4">
              <div className="rounded-xl bg-background/40 border border-border/30 p-4 space-y-2">
                <p className="text-sm text-muted-foreground">Telefone de contato associado:</p>
                <p className="text-md font-semibold">****{forgotCpfResult.last4Phone}</p>
                <p className="text-sm text-muted-foreground mt-2">Link será enviado para o e-mail:</p>
                <p className="text-sm font-semibold">{maskEmail(forgotCpfResult.email)}</p>
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => { setForgotStep("cpf_input"); setForgotCpfResult(null); }}>Outro CPF</Button>
                <Button type="button" disabled={forgotLoading} onClick={onForgotCpfSend}>
                  {forgotLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Enviar link
                </Button>
              </DialogFooter>
            </div>
          )}

          {forgotStep === "email_input" && (
            <form onSubmit={onForgot} className="space-y-4">
              <div>
                <Label htmlFor="forgotEmail">E-mail</Label>
                <Input id="forgotEmail" type="email" required
                  value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} />
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => setForgotStep("choose")}>Voltar</Button>
                <Button type="submit" disabled={forgotLoading}>
                  {forgotLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Enviar link
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={legacyUserModal} onOpenChange={setLegacyUserModal}>
        <DialogContent className="max-w-md rounded-3xl p-6 bg-[#0E111E] border border-zinc-800 text-center space-y-4">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold font-display flex items-center justify-center gap-2">
              Atualização de Sistema ⚡
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground pt-1 leading-relaxed">
              Olá! Identificamos que você é nosso aluno. O sistema passou por uma atualização. Por favor, crie uma senha de acesso para esta nova versão da plataforma.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleDefinePassword} className="space-y-4 text-left">
            <div>
              <Label htmlFor="legacyPassword">Nova Senha *</Label>
              <div className="relative mt-1">
                <Input
                  id="legacyPassword"
                  type={showLegacyPw ? "text" : "password"}
                  required
                  placeholder="Mínimo 6 caracteres"
                  value={legacyPassword}
                  onChange={(e) => setLegacyPassword(e.target.value)}
                  className="bg-background/40 border-border/30 pr-10"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowLegacyPw(!showLegacyPw)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer animate-fade-in"
                >
                  {showLegacyPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <Label htmlFor="legacyConfirmPassword">Confirme a Nova Senha *</Label>
              <div className="relative mt-1">
                <Input
                  id="legacyConfirmPassword"
                  type={showLegacyConfirmPw ? "text" : "password"}
                  required
                  placeholder="Repita a nova senha"
                  value={legacyConfirmPassword}
                  onChange={(e) => setLegacyConfirmPassword(e.target.value)}
                  className="bg-background/40 border-border/30 pr-10"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowLegacyConfirmPw(!showLegacyConfirmPw)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer animate-fade-in"
                >
                  {showLegacyConfirmPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button type="submit" disabled={legacyLoading} className="w-full h-11 rounded-xl font-bold cursor-pointer mt-4">
              {legacyLoading ? (
                <Loader2 className="h-5 w-5 animate-spin mx-auto" />
              ) : (
                "Salvar e Acessar Plataforma"
              )}
            </Button>
          </form>

          <DialogFooter className="sm:justify-center">
            <Button variant="ghost" onClick={() => setLegacyUserModal(false)} className="text-xs cursor-pointer">
              Cancelar e voltar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
