import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Loader2, Eye, EyeOff, User, LogIn, ArrowLeft, Sparkles } from "lucide-react";
import { formatPhone, cleanPhone } from "@/lib/phone";
import { useAuth } from "@/hooks/use-auth";
import { isProfileExpired } from "@/lib/subscription";
import { triggerWebhook } from "@/services/webhookService";
import { CelularesCadastro } from "@/components/CelularesCadastro";
import { COMO_CONHECEU } from "@/lib/perfil";
import { trackSite } from "@/lib/track-site";

export const Route = createFileRoute("/cadastro")({
  component: CadastroPage,
  // mode vem da URL já na primeira renderização (servidor e cliente):
  // "Acessar conta" (?mode=login) abre direto no login, sem piscar o cadastro.
  validateSearch: (search: Record<string, unknown>): { mode?: "login" | "signup" } => ({
    mode: search.mode === "login" ? "login" : search.mode === "signup" ? "signup" : undefined,
  }),
  head: () => ({ meta: [{ title: "Minha Primeira Habilitação — CNH Fora da Caixinha" }] }),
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

function CadastroPage() {
  const navigate = useNavigate();
  const { user, profile, loading: authLoading } = useAuth();
  
  const search = Route.useSearch();
  const [mode, setMode] = useState<"signup" | "login">(search.mode === "login" ? "login" : "signup");
  const [campoFocado, setCampoFocado] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [comoConheceu, setComoConheceu] = useState("");
  
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<"dados" | "codigo">("dados");
  // Um dado só: e-mail OU WhatsApp cadastrado (nunca os dois).
  const [forgotIdentificador, setForgotIdentificador] = useState("");
  const [forgotCode, setForgotCode] = useState("");
  const [forgotNewPassword, setForgotNewPassword] = useState("");
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState("");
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

  useEffect(() => { if (mode === "signup") trackSite("cadastro_view"); }, [mode]);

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
        trackSite("cadastro_submit", false);
        if (typeof window !== "undefined") localStorage.removeItem("nexia:gift_opened");
        if (!name.trim() || !phone.trim() || !email.trim() || !password.trim()) {
          throw new Error("Preencha nome, WhatsApp, e-mail e senha.");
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
              cpf: "",
              phone: phone || null,
              employment_status: "",
              employment_other: null,
              uf: null,
              etapa_atual: null,
              como_conheceu: comoConheceu || null,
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
                trackSite("cadastro_done"); toast.success("Cadastro realizado com sucesso!");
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
                  cpf: "",
                  phone: phone || null,
                  employment_status: "",
                  employment_other: null,
                  uf: null,
                  etapa_atual: null,
                  como_conheceu: comoConheceu || null,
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
                    trackSite("cadastro_done"); toast.success("Cadastro realizado com sucesso!");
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
          trackSite("cadastro_done"); toast.success("Cadastro realizado com sucesso!");
          triggerWebhook("USER_CREATED", {
            id: signUpData.user.id,
            email,
            name: name.trim().toUpperCase(),
            phone,
            cpf: "",
          });
          navigate({ to: "/checkout" });
          setLoading(false);
          return;
        }

          trackSite("cadastro_done"); toast.success("Cadastro realizado com sucesso!");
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
            // Só vai para o cadastro se a conta NÃO existir depois de tentar.
            // Conta existente com senha errada fica no login (e conta tentativa).
            let contaExiste: boolean | null = null;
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
              }
              if (status.found) contaExiste = true;
            } catch (checkErr) {
              console.error("Erro ao verificar conta existente:", checkErr);
            }
            if (contaExiste === null) {
              try {
                const { checkIfEmailExists } = await import("@/lib/admin-operations.server");
                const { exists } = await checkIfEmailExists({ data: { email: loginEmail } });
                contaExiste = exists;
              } catch (checkErr) {
                console.error("Erro ao verificar email existente:", checkErr);
              }
            }
            if (contaExiste === false) {
              const msg = "Não encontramos nenhum cadastro com este e-mail/CPF. Preencha seus dados abaixo para criar sua conta!";
              toast.info(msg, { duration: 6000 });
              setErrorMsg(msg);
              if (!email.includes("@")) setEmail("");
              setPassword("");
              setMode("signup");
              setLoading(false);
              return;
            }
            try {
              const { recordFailedLoginAttempt } = await import("@/lib/admin-operations.server");
              const res = await recordFailedLoginAttempt({ data: { input: loginEmail } });
              const msg = res.blocked
                ? "Usuário bloqueado por excesso de tentativas de login incorretas. Redefina sua senha ou entre em contato com o suporte."
                : `E-mail/CPF ou senha incorretos. Você tem mais ${Math.max(0, 3 - res.attempts)} tentativa${3 - res.attempts > 1 ? "s" : ""}.`;
              setErrorMsg(msg);
              toast.error(msg);
              setLoading(false);
              return;
            } catch (blockErr) {
              console.error("Erro ao gravar tentativa de login:", blockErr);
              const msg = "E-mail/CPF ou senha incorretos.";
              setErrorMsg(msg);
              toast.error(msg);
              setLoading(false);
              return;
            }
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

  async function onForgotRequestCode(e: React.FormEvent) {
    e.preventDefault();
    const id = forgotIdentificador.trim();
    const digitos = id.replace(/\D/g, "");
    const ehEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(id);
    const ehTelefone = !id.includes("@") && digitos.length >= 10 && digitos.length <= 13;
    if (!ehEmail && !ehTelefone) {
      toast.error("Informe seu e-mail OU seu WhatsApp com DDD — só um dos dois.");
      return;
    }
    setForgotLoading(true);
    try {
      const { requestPasswordRescueCode } = await import("@/lib/admin-operations.server");
      const res = await requestPasswordRescueCode({ data: { identificador: id } });
      toast.success(res.message, { duration: 7000 });
      setForgotStep("codigo");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar o código.");
    } finally {
      setForgotLoading(false);
    }
  }

  async function onForgotConfirmCode(e: React.FormEvent) {
    e.preventDefault();
    if (forgotNewPassword !== forgotConfirmPassword) {
      toast.error("As senhas não coincidem.");
      return;
    }
    if (forgotNewPassword.length < 6) {
      toast.error("A senha nova deve ter pelo menos 6 caracteres.");
      return;
    }
    setForgotLoading(true);
    try {
      const { confirmPasswordRescueCode } = await import("@/lib/admin-operations.server");
      await confirmPasswordRescueCode({
        data: { identificador: forgotIdentificador.trim(), code: forgotCode, newPassword: forgotNewPassword },
      });
      toast.success("Senha trocada! Entre com seu CPF ou e-mail cadastrado + a senha que você acabou de criar.", { duration: 7000 });
      setForgotOpen(false);
      resetForgotState();
      setMode("login");
      if (forgotIdentificador.includes("@")) setEmail(forgotIdentificador.trim());
      setPassword("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao trocar a senha.");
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
    setForgotStep("dados");
    setForgotIdentificador("");
    setForgotCode("");
    setForgotNewPassword("");
    setForgotConfirmPassword("");
  }

  return (
    <div className="relative mx-auto max-w-md px-3 py-2 md:py-3">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_0%,rgba(255,46,136,0.35),transparent_70%),radial-gradient(50%_40%_at_90%_100%,rgba(255,46,136,0.18),transparent_70%)]" />
      <Link to="/" className="text-xs text-muted-foreground flex items-center gap-1 mb-1.5 hover:text-foreground">
        <ArrowLeft className="h-3 w-3" /> Voltar para o início
      </Link>

      <div className="rounded-3xl px-4 py-3 md:px-5 md:py-4 shadow-[0_20px_60px_rgba(255,46,136,0.25)] border border-pink-400/30 bg-black/60 backdrop-blur-xl bg-gradient-to-b from-pink-500/15 via-white/5 to-transparent">
          {/* Uma imagem só por tela: cadastro = kit; login (acessar conta) = celulares */}
          {mode === "signup" ? (
            <img src="/kit-login.svg" alt="Kit CNH Fora da Caixinha — caixa, livro e tablet com simulado"
              className="mb-2 w-full rounded-2xl object-cover" />
          ) : (
            <div className="-mb-1">
              <CelularesCadastro pausado={campoFocado} />
            </div>
          )}

          {mode === "signup" && (
            <p className="text-right -mt-1 mb-0">
              <button type="button" onClick={() => setMode("login")} className="text-sm font-extrabold text-primary hover:underline cursor-pointer">
                Ir para minha conta →
              </button>
            </p>
          )}
          <h1 className="flex items-center justify-center gap-2 text-[26px] leading-8 md:text-3xl font-display font-bold text-center mb-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 border border-primary/20 text-primary-glow">
              {mode === "signup" ? <User className="h-5 w-5" /> : <LogIn className="h-5 w-5" />}
            </span>
            {mode === "signup" ? "Criar Conta" : "Fazer Login"}
          </h1>
        <p className="text-[13px] leading-4 text-muted-foreground text-center mb-2">
          {mode === "signup" ? "Cadastre-se para acessar o simulador" : "Usuário: CPF ou e-mail cadastrado · Senha: a que você criou"}
        </p>

        {typeof errorMsg === 'string' && errorMsg.trim() !== '' ? (
          <div className="mb-4 text-xs text-destructive bg-destructive/10 rounded-xl px-4 py-3 border border-destructive/20 font-medium">
            {errorMsg}
          </div>
        ) : null}

        <form onSubmit={onSubmit} className="space-y-1.5 [&_label]:text-[13px] [&_label]:leading-4 [&_input]:h-9 [&_select]:h-9 [&_select]:py-1" onFocus={() => setCampoFocado(true)} onBlur={() => setCampoFocado(false)}>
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
                <p className="text-[11px] leading-snug text-amber-400 mt-1">
                  ⚠️ 📲 WhatsApp com DDD: é por ele que chegam avisos e a recuperação de senha. Confira o número.
                </p>
              </div>
            </>
          )}

          {mode === "signup" && (
            <div>
              <Label htmlFor="como-conheceu">Como você conheceu a gente?<Ajuda texto="Ajuda a gente a saber onde você nos encontrou." /></Label>
              <select id="como-conheceu" value={comoConheceu} onChange={(e) => setComoConheceu(e.target.value)}
                className="w-full rounded-md border border-border/30 bg-background/40 px-3 py-2 text-sm">
                <option value="">Selecione (opcional)</option>
                {COMO_CONHECEU.map((o) => <option key={o.valor} value={o.valor}>{o.label}</option>)}
              </select>
            </div>
          )}

          <div>
            <Label htmlFor="email">
              {mode === "signup" ? <>E-mail *<Ajuda texto="Seu login é o CPF ou este e-mail, mais a senha que você criar." /></> : "CPF ou E-mail *"}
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
              <button type="button" onClick={() => { resetForgotState(); setForgotEmail(email.includes("@") ? email : ""); setForgotOpen(true); }}
                className="mt-2 text-xs font-bold text-primary hover:underline cursor-pointer">
                Resgatar minha senha
              </button>
            )}
          </div>

          <Button type="submit" disabled={loading} className="w-full h-11 rounded-xl font-bold cursor-pointer mt-1.5">
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin mx-auto" />
            ) : mode === "signup" ? (
              "Cadastrar e Ir para o Simulador"
            ) : (
              "Acessar Minha Conta"
            )}
          </Button>
        </form>

        <div className="mt-2 text-center text-[13px] border-t border-border/20 pt-2">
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
            <DialogTitle>Resgatar minha senha</DialogTitle>
            <DialogDescription>
              {forgotStep === "dados"
                ? "Informe seu e-mail OU seu WhatsApp cadastrado — só um dos dois. Enviamos um código para o WhatsApp do cadastro (ou para o e-mail, se não houver WhatsApp)."
                : "Digite o código que chegou e crie sua senha nova. O código vale por 10 minutos."}
            </DialogDescription>
          </DialogHeader>

          {forgotStep === "dados" ? (
            <form onSubmit={onForgotRequestCode} className="space-y-4">
              <div>
                <Label htmlFor="forgotIdentificador">E-mail ou WhatsApp cadastrado</Label>
                <Input id="forgotIdentificador" type="text" autoComplete="username" required
                  placeholder="seuemail@exemplo.com ou (00) 90000-0000"
                  value={forgotIdentificador}
                  onChange={(e) => {
                    const v = e.target.value;
                    // Só números = telefone: formata com DDD. Com letra/@ = e-mail.
                    setForgotIdentificador(/[a-z@]/i.test(v) ? v : formatPhone(cleanPhone(v)));
                  }} />
              </div>
              <p className="text-xs text-muted-foreground">
                Preencha só um dos dois. Saber o e-mail ou o WhatsApp não libera a conta:
                é preciso digitar o código enviado.
              </p>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => setForgotOpen(false)}>Cancelar</Button>
                <Button type="submit" disabled={forgotLoading}>
                  {forgotLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Enviar código
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <form onSubmit={onForgotConfirmCode} className="space-y-4">
              <div>
                <Label htmlFor="forgotCode">Código recebido</Label>
                <Input id="forgotCode" type="text" inputMode="numeric" autoComplete="one-time-code" required
                  placeholder="000000" maxLength={6} className="text-center text-lg tracking-[0.4em]"
                  value={forgotCode} onChange={(e) => setForgotCode(e.target.value.replace(/\D/g, "").slice(0, 6))} />
              </div>
              <div>
                <Label htmlFor="forgotNewPassword">Senha nova</Label>
                <Input id="forgotNewPassword" type="password" required placeholder="Mínimo 6 caracteres"
                  value={forgotNewPassword} onChange={(e) => setForgotNewPassword(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="forgotConfirmPassword">Repita a senha nova</Label>
                <Input id="forgotConfirmPassword" type="password" required placeholder="Repita a senha nova"
                  value={forgotConfirmPassword} onChange={(e) => setForgotConfirmPassword(e.target.value)} />
              </div>
              <p className="text-xs text-muted-foreground">
                Depois, seu login é: usuário = CPF ou e-mail cadastrado, senha = a que você criou aqui.
              </p>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" disabled={forgotLoading}
                  onClick={() => { setForgotStep("dados"); setForgotCode(""); }}>
                  Pedir outro código
                </Button>
                <Button type="submit" disabled={forgotLoading}>
                  {forgotLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Trocar minha senha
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
