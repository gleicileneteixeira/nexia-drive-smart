import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Loader2, Eye, EyeOff, User, ArrowLeft } from "lucide-react";
import { formatCpf, cleanCpf, isValidCpf } from "@/lib/cpf";
import { formatPhone, cleanPhone } from "@/lib/phone";
import { triggerWebhook } from "@/services/webhookService";
import { BRAZILIAN_STATES, isBrazilianUf } from "@/lib/brazilian-states";
import { CelularesCadastro } from "@/components/CelularesCadastro";

export const Route = createFileRoute("/auth")({
  component: AuthPage,
  head: () => ({ meta: [{ title: "Fazer Login — CNH Fora da Caixinha" }] }),
});

type Employment = "carteira_assinada" | "autonomo" | "estudante" | "trabalha_estuda" | "desempregado" | "outro";

const employmentToDb: Record<string, string> = {
  carteira_assinada: "carteira_assinada",
  autonomo: "autonomo",
  estudante: "estudante",
  trabalha_estuda: "trabalha_estuda",
  desempregado: "desempregado",
  outro: "outro",
};

function AuthPage() {
  const navigate = useNavigate();
  const portal = "user";
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [name, setName] = useState("");
  const [cpf, setCpf] = useState("");
  const [phone, setPhone] = useState("");
  const [uf, setUf] = useState("");
  const [employment, setEmployment] = useState<Employment | "">("");
  const [employmentOther, setEmploymentOther] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [forgotOpen, setForgotOpen] = useState(false);
  // Um dado só: e-mail OU WhatsApp cadastrado (nunca os dois).
  const [forgotIdentificador, setForgotIdentificador] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  // Recuperação: confere e-mail+CPF+telefone, gera temporária e envia no WhatsApp
  const [forgotDone, setForgotDone] = useState<null | { channel: "whatsapp" | "email"; phoneTail: string }>(null);
  const [legacyUserModal, setLegacyUserModal] = useState(false);
  const [legacyEmail, setLegacyEmail] = useState("");
  const [legacyPassword, setLegacyPassword] = useState("");
  const [legacyConfirmPassword, setLegacyConfirmPassword] = useState("");
  const [legacyLoading, setLegacyLoading] = useState(false);
  const [showLegacyPw, setShowLegacyPw] = useState(false);
  const [showLegacyConfirmPw, setShowLegacyConfirmPw] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: "/cadastro", search: { mode: "login" } });
    });
  }, [navigate]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMsg("");
    try {
      if (mode === "signup") {
        if (!name.trim() || !cpf.trim() || !phone.trim() || !employment) {
          throw new Error("Preencha todos os campos obrigatórios.");
        }
        if (!isValidCpf(cpf)) {
          throw new Error("CPF inválido. Verifique os números digitados.");
        }
        if (uf && !isBrazilianUf(uf)) {
          throw new Error("Selecione um estado válido.");
        }
        if (employment === "outro" && !employmentOther.trim()) {
          throw new Error("Descreva sua situação profissional.");
        }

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
          console.error("Erro ao verificar email:", checkErr);
        }

        if (isLegacyEmail) {
          setLegacyEmail(legacyUserEmail);
          setLegacyPassword("");
          setLegacyConfirmPassword("");
          setLegacyUserModal(true);
          setLoading(false);
          return;
        }

        // Verificar se CPF já existe antes de tentar criar
        try {
          const { checkCpfExists } = await import("@/lib/admin-operations.server");
          const cpfCheck = await checkCpfExists({ data: { cpf } });
          if (cpfCheck.exists) {
            throw new Error("Este CPF já está cadastrado no sistema. Faça login.");
          }
        } catch (cpfErr) {
          if (cpfErr instanceof Error && cpfErr.message.includes("já está cadastrado")) {
            throw cpfErr;
          }
          console.error("Erro ao verificar CPF existente:", cpfErr);
        }

        // Creates the account without a confirmation email (admin API with
        // email_confirm: true), then signs in to get an immediate session.
        const { createUserWithoutConfirmation } = await import("@/lib/admin-operations.server");
        const createRes = await createUserWithoutConfirmation({
          data: {
            email,
            password,
            display_name: name.trim().toUpperCase(),
            cpf,
            phone: phone || null,
            employment_status: employmentToDb[employment] ?? employment,
            employment_other: employment === "outro" ? employmentOther : null,
            uf: uf || null,
          },
        });
        if (!createRes.success) {
          const errorText = String(createRes.error || "Erro desconhecido");
          if (createRes.alreadyRegistered) {
            throw new Error(errorText || "Este CPF ou e-mail já está cadastrado. Faça login.");
          }
          throw new Error(errorText);
        }
        const sessionRes = await supabase.auth.signInWithPassword({ email, password });
        if (sessionRes.error) {
          throw sessionRes.error;
        }
        toast.success("Conta criada! Bem-vinda(o).");
        navigate({ to: "/" });
      } else {
        // Resolve email dynamically from CPF if login input matches CPF
        // (sem isso o Supabase só aceita e-mail e o login por CPF nunca funciona)
        // E-mail vai direto (limpo); só resolve CPF quando o campo é CPF
        // (sem @ e com 11 dígitos) — e-mail com muitos números não pode
        // cair na busca por CPF e trocar a conta da pessoa.
        let loginEmail = email.trim().toLowerCase();
        const cpfDigits = email.replace(/\D/g, "");
        if (!email.includes("@") && cpfDigits.length === 11) {
          try {
            const { checkLegacyAccessSecure } = await import("@/lib/admin-operations.server");
            const status = await checkLegacyAccessSecure({ data: { input: email } });
            if (status.found && status.userEmail) {
              loginEmail = status.userEmail.trim().toLowerCase();
            }
          } catch (err) {
            console.error("Erro ao resolver e-mail do CPF:", err);
          }
        }

        const { checkLoginBlockSecure } = await import("@/lib/admin-operations.server");
        const blockCheck = await checkLoginBlockSecure({ data: { input: loginEmail } });
        if (blockCheck.blocked) {
          throw new Error("Usuário bloqueado por excesso de tentativas de login incorretas. Redefina sua senha ou entre em contato com o suporte.");
        }

        const { error } = await supabase.auth.signInWithPassword({ email: loginEmail, password });
        if (error) {
          const isInvalidCredentials =
            error.status === 400 ||
            error.message?.toLowerCase().includes("credentials") ||
            error.message?.toLowerCase().includes("grant") ||
            error.code === "invalid_credentials" ||
            error.code === "invalid_grant";

          if (isInvalidCredentials) {
            // Só vai para o cadastro se a conta NÃO existir depois de tentar.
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
            const { recordFailedLoginAttempt } = await import("@/lib/admin-operations.server");
            const res = await recordFailedLoginAttempt({ data: { input: loginEmail } });
            throw new Error(res.blocked
              ? "Usuário bloqueado por excesso de tentativas de login incorretas. Redefina sua senha ou entre em contato com o suporte."
              : `E-mail/CPF ou senha incorretos. Você tem mais ${Math.max(0, 3 - res.attempts)} tentativa${3 - res.attempts > 1 ? "s" : ""}.`);
          }
          throw error;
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
        // Pós-login: vai p/ /cadastro, que encaminha sozinho p/ /app (perfil
        // ok) ou /checkout (expirado). Sem isso a tela ficava estática.
        navigate({ to: "/cadastro", search: { mode: "login" }, replace: true });
      }
    } catch (err) {
      const msg = String(err instanceof Error ? (err.message || "") : err);
      const finalMsg = msg.length > 0 ? msg : "Erro ao processar sua solicitação. Tente novamente.";
      setErrorMsg(finalMsg);
      toast.error(finalMsg);
    } finally {
      setLoading(false);
    }
  }

  async function handleLegacyDefinePassword(e: React.FormEvent) {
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

      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: legacyEmail,
        password: legacyPassword,
      });

      if (signInErr) throw signInErr;

      // Fallback: ensure profile flags are cleared client-side
      await supabase
        .from("profiles")
        .update({ needs_new_password: false, is_first_access: false })
        .eq("id", (await supabase.auth.getUser()).data.user?.id ?? "");

      toast.success("Senha cadastrada com sucesso! Bem-vindo(a)!");
      setLegacyUserModal(false);
      navigate({ to: "/app" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar senha.");
    } finally {
      setLegacyLoading(false);
    }
  }

  // Recuperação: informa e-mail OU WhatsApp (um só); o sistema gera uma
  // senha temporária e manda no WhatsApp do cadastro (ou e-mail, se o
  // WhatsApp falhar). A pessoa entra com ela e troca no 1º acesso.
  async function onForgot(e: React.FormEvent) {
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
      const { requestPasswordResetWhatsApp } = await import("@/lib/admin-operations.server");
      const res = await requestPasswordResetWhatsApp({
        data: { identificador: id },
      });
      setForgotDone({ channel: res.channel, phoneTail: res.phoneTail });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao verificar dados.");
    } finally {
      setForgotLoading(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#fff7fb] px-4 py-5 sm:py-10">
      <div className="mx-auto w-full max-w-md">
      <Link to="/" className="text-sm font-semibold text-pink-700 flex items-center gap-1.5 mb-3 hover:text-pink-800 w-fit">
        <ArrowLeft className="h-4 w-4" /> Voltar ao início
      </Link>

      <div className="rounded-3xl border border-pink-100 bg-white p-5 shadow-[0_18px_45px_-20px_rgba(219,39,119,.45)] sm:p-7">
        {/* Uma imagem só por tela: cadastro = kit; login (acessar conta) = celulares */}
        {mode === "signup" ? (
          <img src="/kit-login.svg" alt="Kit CNH Fora da Caixinha — caixa, livro e tablet com simulado"
            className="mb-4 aspect-[3/2] w-full rounded-2xl object-cover" />
        ) : (
          <div className="mb-2">
            <CelularesCadastro />
          </div>
        )}
        <h1 className="text-center text-2xl font-display font-bold mb-1">
          {mode === "login" ? "Fazer Login" : "Criar conta"}
        </h1>
        <p className="text-center text-sm text-muted-foreground mb-5">
          {mode === "login"
            ? "Usuário: CPF ou e-mail cadastrado · Senha: a que você criou"
            : "Cadastro rápido — comece agora"}
        </p>
        <form onSubmit={onSubmit} className="space-y-4">
          {mode === "signup" && (
            <>
              <div>
                <Label htmlFor="name">Nome completo *</Label>
                <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="cpf">CPF *</Label>
                <Input id="cpf" required inputMode="numeric" placeholder="000.000.000-00" maxLength={14}
                  value={formatCpf(cpf)} onChange={(e) => setCpf(cleanCpf(e.target.value))} />
              </div>
              <div>
                <Label htmlFor="phone">WhatsApp *</Label>
                <Input id="phone" required inputMode="tel" placeholder="(00) 00000-0000"
                  value={formatPhone(phone)} onChange={(e) => setPhone(cleanPhone(e.target.value))} />
                <p className="text-xs text-amber-400 mt-1">
                  ⚠️ 📲 Cadastre seu WhatsApp com DDD — ele será usado para notificações e para recuperar sua senha. Verifique se o número está correto, pois as notificações serão recebidas através dele.
                </p>
              </div>
              <div>
                <Label htmlFor="uf">Estado onde pretende fazer a prova (opcional)</Label>
                <Select value={uf} onValueChange={setUf}>
                  <SelectTrigger id="uf" className="h-9 w-full text-base md:text-sm">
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
                <Label htmlFor="employment">Situação profissional *</Label>
                <Select value={employment} onValueChange={(v) => setEmployment(v as Employment)}>
                  <SelectTrigger id="employment" className="h-9 w-full text-base md:text-sm">
                    <SelectValue placeholder="Selecione…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="carteira_assinada">CLT</SelectItem>
                    <SelectItem value="autonomo">Autônomo(a)</SelectItem>
                    <SelectItem value="estudante">Estudante</SelectItem>
                    <SelectItem value="trabalha_estuda">Trabalha e Estuda</SelectItem>
                    <SelectItem value="desempregado">Desempregado(a)</SelectItem>
                    <SelectItem value="outro">Outros</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {employment === "outro" && (
                <div>
                  <Label htmlFor="empOther">Descreva *</Label>
                  <Input id="empOther" required value={employmentOther}
                    onChange={(e) => setEmploymentOther(e.target.value)} />
                </div>
              )}

            </>
          )}
          <div>
            <Label htmlFor="email">{mode === "signup" ? "E-mail *" : "CPF ou E-mail *"}</Label>
            <Input id="email" type={mode === "signup" ? "email" : "text"} required autoComplete="email"
              placeholder={mode === "signup" ? "seuemail@exemplo.com" : "CPF ou seu e-mail"}
              value={email} onChange={(e) => setEmail(e.target.value)} className="h-12 text-base" />
          </div>
          <div>
            <Label htmlFor="password">Senha *</Label>
            <div className="relative">
              <Input id="password" type={showPw ? "text" : "password"} required minLength={6}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password} onChange={(e) => setPassword(e.target.value)} className="h-12 pr-12 text-base" placeholder="Sua senha" />
              <button type="button" onClick={() => setShowPw((s) => !s)}
                className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
                aria-label={showPw ? "Ocultar senha" : "Mostrar senha"}>
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {mode === "login" && (
              <button type="button" onClick={() => { setForgotEmail(email); setForgotDone(null); setForgotOpen(true); }}
                className="mt-2 block ml-auto text-sm font-semibold text-pink-700 hover:underline">
                Resgatar minha senha
              </button>
            )}
          </div>
          {typeof errorMsg === "string" && errorMsg.trim() !== "" ? (
            <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 text-destructive text-sm px-3 py-2">
              {errorMsg}
            </div>
          ) : null}
          <Button type="submit" disabled={loading}
            className="h-12 w-full rounded-xl bg-pink-600 text-base font-bold text-white hover:bg-pink-700">
            {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {loading ? (mode === "login" ? "Entrando…" : "Criando…") : (mode === "login" ? "Entrar" : "Criar conta")}
          </Button>
        </form>
        <button type="button" onClick={() => setMode(mode === "login" ? "signup" : "login")}
          className="mt-4 text-sm text-muted-foreground hover:text-foreground w-full text-center">
          {mode === "login" ? <>Ainda não tem conta? <span className="font-bold text-pink-700">Cadastrar-se</span></> : "Já tem conta? Entrar"}
        </button>
      </div>
      </div>

      <Dialog open={forgotOpen} onOpenChange={setForgotOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Recuperar senha</DialogTitle>
            <DialogDescription>
              {forgotDone
                ? "Senha temporária gerada!"
                : "Informe seu e-mail OU seu WhatsApp cadastrado — só um dos dois. Vamos mandar uma senha temporária no seu WhatsApp."}
            </DialogDescription>
          </DialogHeader>
          {forgotDone ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
                {forgotDone.channel === "whatsapp" ? (
                  <>
                    📲 <strong>Foi enviada uma nova senha para o telefone cadastrado final {forgotDone.phoneTail || "••••"}!</strong> Entre com ela e crie uma nova senha em seguida.
                  </>
                ) : (
                  <>
                    📧 <strong>Confira seu e-mail!</strong> Não foi possível mandar no WhatsApp, então enviamos sua senha temporária para o e-mail do cadastro. Entre com ela e crie uma nova senha em seguida.
                  </>
                )}
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  className="w-full"
                  onClick={() => {
                    setForgotOpen(false);
                    setForgotDone(null);
                  }}
                >
                  Entendi, ir para o login
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={onForgot} className="space-y-4">
              <div>
                <Label htmlFor="forgotIdentificador">E-mail ou WhatsApp cadastrado</Label>
                <Input id="forgotIdentificador" type="text" autoComplete="username" required
                  placeholder="seuemail@exemplo.com ou (00) 90000-0000"
                  value={forgotIdentificador}
                  onChange={(e) => {
                    const v = e.target.value;
                    setForgotIdentificador(/[a-z@]/i.test(v) ? v : formatPhone(cleanPhone(v)));
                  }} />
              </div>
              <DialogFooter>
                <Button type="submit" disabled={forgotLoading} className="w-full">
                  {forgotLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Enviar senha no meu WhatsApp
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

          <form onSubmit={handleLegacyDefinePassword} className="space-y-4 text-left">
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
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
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
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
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
