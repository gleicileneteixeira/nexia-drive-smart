// Gate pós-pagamento: pagou e não completou, não continua.
// Quem não pagou nunca cai aqui (oferta/checkout livres).
// Também mostra o perfil travado depois (só e-mail editável).
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { formatCpf, cleanCpf, isValidCpf } from "@/lib/cpf";
import { UFS, perfilCompleto, type Perfil } from "@/lib/perfil";

export function CompletarPerfil({ perfil, email, onPronto }: {
  perfil: Perfil; email: string; onPronto: () => void;
}) {
  const [cpf, setCpf] = useState(perfil.cpf ?? "");
  const [fichado, setFichado] = useState<string>(
    perfil.fichado === null || perfil.fichado === undefined ? "" : perfil.fichado ? "sim" : "nao");
  const [profissao, setProfissao] = useState(perfil.employment_status ?? "");
  const [uf, setUf] = useState(perfil.uf ?? "");
  const [etapa, setEtapa] = useState(perfil.etapa_atual ?? "");
  const [novoEmail, setNovoEmail] = useState(email);
  const [msg, setMsg] = useState("");
  const completo = perfilCompleto(perfil) && Boolean(perfil.perfil_completo_em);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!isValidCpf(cpf)) return setMsg("CPF inválido. Verifique os números digitados.");
    if (!profissao.trim()) return setMsg("Selecione sua situação profissional.");
    if (!UFS.includes(uf)) return setMsg("Selecione seu estado.");
    if (!etapa) return setMsg("Selecione a etapa atual do processo da primeira habilitação.");
    const base: Record<string, unknown> = {
      cpf: cleanCpf(cpf), employment_status: profissao.trim(), uf,
    };
    if (fichado) base.fichado = fichado === "sim";
    let { error } = await supabase.from("profiles")
      .update({ ...base, etapa_atual: etapa, perfil_completo_em: new Date().toISOString() })
      .eq("id", perfil.id);
    // Colunas novas podem não existir ainda (migration pendente):
    // salva o essencial e não trava a aluna que já pagou.
    if (error && /etapa_atual|perfil_completo_em|fichado|column/i.test(error.message)) {
      ({ error } = await supabase.from("profiles").update(base).eq("id", perfil.id));
    }
    if (error) return setMsg(error.message.includes("profiles_cpf_unique")
      ? "Este CPF já está cadastrado em outra conta." : `Erro: ${error.message}`);
    onPronto();
  }

  async function trocarEmail() {
    const { error } = await supabase.auth.updateUser({ email: novoEmail.trim().toLowerCase() });
    setMsg(error ? `Erro: ${error.message}`
      : "Confira a caixa de entrada do novo e-mail para confirmar a troca.");
  }

  if (completo) return (
    <div className="rounded-xl border p-4 space-y-3 text-sm">
      <p className="font-semibold">Meu perfil</p>
      <p>WhatsApp: <b>{perfil.phone}</b> 🔒</p>
      <p>CPF: <b>{formatCpf(perfil.cpf ?? "")}</b> 🔒</p>
      <p>Fichada(o): <b>{perfil.fichado ? "Sim" : "Não"}</b> 🔒</p>
      <p>Profissão: <b>{perfil.employment_status}</b> 🔒</p>
      <p>Estado: <b>{perfil.uf}</b> 🔒</p>
      <label className="block">E-mail (pode corrigir)
        <input className="border rounded px-2 py-1 w-full" value={novoEmail}
          onChange={(e) => setNovoEmail(e.target.value)} /></label>
      <button className="rounded-lg border px-3 py-1" onClick={trocarEmail}>Trocar e-mail</button>
      <p className="text-xs opacity-70">Telefone só a administração altera — é ele que recebe grupo e avisos.</p>
      {msg && <p>{msg}</p>}
    </div>
  );

  return (
    <form onSubmit={salvar} className="rounded-xl border p-4 space-y-3 text-sm">
      <p className="font-semibold text-base">Complete seu cadastro para continuar</p>
      <p className="opacity-80">Pagamento confirmado! Falta só isso para continuar. Depois de salvar, esses dados ficam travados.</p>
      <label className="block">CPF *
        <input className="border rounded px-2 py-1 w-full" inputMode="numeric"
          value={formatCpf(cpf)} onChange={(e) => setCpf(cleanCpf(e.target.value))} /></label>
      <label className="block">Estado onde pretende fazer a prova *
        <select className="border rounded px-2 py-1 w-full" value={uf}
          onChange={(e) => setUf(e.target.value)}>
          <option value="">Selecione seu estado</option>
          {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
        </select></label>
      <fieldset className="space-y-2">
        <legend className="font-medium">Situação profissional</legend>
        <label className="block">Situação profissional *
          <select className="border rounded px-2 py-1 w-full" value={profissao}
            onChange={(e) => setProfissao(e.target.value)}>
            <option value="">Selecione…</option>
            <option value="carteira_assinada">Trabalho de carteira assinada</option>
            <option value="sem_carteira">Não trabalho de carteira assinada</option>
            <option value="autonomo">Autônomo(a)</option>
            <option value="estudante">Estudante</option>
            <option value="desempregado">Desempregado(a)</option>
            <option value="outro">Outro</option>
          </select></label>
        <label className="block">Etapa atual do processo da primeira habilitação *
          <select className="border rounded px-2 py-1 w-full" value={etapa}
            onChange={(e) => setEtapa(e.target.value)}>
            <option value="">Selecione…</option>
            <option value="modulos_cnh">Módulos da CNH</option>
            <option value="psicotecnico">Psicotécnico</option>
            <option value="prova_teorica">Prova teórica</option>
          </select></label>
        <div>
          <span className="block">Você é fichada(o)?</span>
          <label className="mr-4"><input type="radio" name="fichado" checked={fichado === "sim"}
            onChange={() => setFichado("sim")} /> Sim</label>
          <label><input type="radio" name="fichado" checked={fichado === "nao"}
            onChange={() => setFichado("nao")} /> Não</label>
        </div>
      </fieldset>
      <button className="rounded-lg bg-primary text-primary-foreground px-4 py-2 w-full">
        Salvar e continuar</button>
      {msg && <p>{msg}</p>}
    </form>
  );
}
