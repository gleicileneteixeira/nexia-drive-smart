import { useEffect, useMemo, useState } from "react";
import {
  COMISSAO_PCT, ROTULO_STATUS_COMISSAO, VALOR_BASE_CENTAVOS, comissaoCentavos,
  fmtBRL, gerarCodigo, linkAfiliada, nomeCurto, resumoPainelAfiliada,
  type VendaPainelAfiliada,
} from "@/lib/afiliadas";
import { meuPainelAfiliada, cadastrarAfiliada, salvarChavePixAfiliada } from "@/lib/afiliadas.functions";

// Painel PRÓPRIO da afiliada (não é o Super Admin).
// Ela se cadastra, cadastra a chave Pix de QUALQUER conta/banco,
// pega o link dela e acompanha vendas, a receber e já pago —
// mesmo antes de o Pix automático ser ligado.
export type CadastroAfiliada = {
  nome: string; email: string; telefone: string; cpf?: string;
  chavePix: string; chavePixTipo: "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";
  bancoNome?: string;
};
export type AfiliadaPainel = CadastroAfiliada & {
  codigo: string; ativa: boolean; aprovada: boolean;
};

type Props = {
  afiliada?: AfiliadaPainel | null;
  vendas?: VendaPainelAfiliada[];
  pixAutomaticoLigado?: boolean;
  onCadastrar?: (dados: CadastroAfiliada) => Promise<void> | void;
  onSalvarChavePix?: (chavePix: string, tipo: CadastroAfiliada["chavePixTipo"], bancoNome?: string) => Promise<void> | void;
};

const inputCls = "h-11 w-full rounded-xl border px-3 bg-transparent text-sm";
const cardCls = "rounded-2xl border bg-card p-4 shadow-sm";

export function PainelAfiliada({ afiliada = null, vendas = [], pixAutomaticoLigado = false, onCadastrar, onSalvarChavePix }: Props) {
  const [form, setForm] = useState<CadastroAfiliada>({
    nome: "", email: "", telefone: "", cpf: "", chavePix: "", chavePixTipo: "telefone", bancoNome: "",
  });
  const [chave, setChave] = useState(afiliada?.chavePix ?? "");
  const [tipo, setTipo] = useState<CadastroAfiliada["chavePixTipo"]>(afiliada?.chavePixTipo ?? "telefone");
  const [banco, setBanco] = useState(afiliada?.bancoNome ?? "");
  const [aviso, setAviso] = useState("");
  const [criada, setCriada] = useState<AfiliadaPainel | null>(null);
  const [carregada, setCarregada] = useState<AfiliadaPainel | null>(null);
  const [vendasServidor, setVendasServidor] = useState<VendaPainelAfiliada[]>([]);
  const [carregando, setCarregando] = useState(!afiliada);
  const afiliadaAtual = afiliada ?? criada ?? carregada;
  const vendasAtual = vendas.length ? vendas : vendasServidor;
  useEffect(() => {
    if (afiliada) return;
    meuPainelAfiliada().then((r) => {
      if (r.afiliada) {
        setCarregada(r.afiliada as AfiliadaPainel);
        setChave(r.afiliada.chavePix); setTipo(r.afiliada.chavePixTipo); setBanco(r.afiliada.bancoNome ?? "");
      }
      setVendasServidor(r.vendas as VendaPainelAfiliada[]);
    }).catch((e) => setAviso(e instanceof Error ? e.message : "Não foi possível carregar seu painel."))
      .finally(() => setCarregando(false));
  }, [afiliada]);
  const origem = typeof window !== "undefined" ? window.location.origin : "";
  const resumo = useMemo(() => resumoPainelAfiliada(vendasAtual), [vendasAtual]);
  const link = afiliadaAtual ? linkAfiliada(origem, afiliadaAtual.codigo) : "";

  if (carregando && !afiliadaAtual) {
    return <section className="mx-auto max-w-2xl p-4"><p className="text-sm text-muted-foreground">Carregando seu Indique e ganhe…</p>{aviso && <p className="text-sm font-semibold">{aviso}</p>}</section>;
  }
  if (!afiliadaAtual) {
    return (
      <section className="mx-auto max-w-2xl space-y-4 p-4">
        <header>
          <h1 className="font-display text-2xl font-bold">Indique e ganhe 💸</h1>
          <p className="text-sm text-muted-foreground">
            Indique o CNH Fora da Caixinha pelo seu link e ganhe <strong>{COMISSAO_PCT}% de cada venda</strong>:
            no kit de {fmtBRL(VALOR_BASE_CENTAVOS)} são <strong>{fmtBRL(comissaoCentavos(VALOR_BASE_CENTAVOS))}</strong> direto no seu Pix.
          </p>
        </header>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className={cardCls}><p className="text-2xl">🔗</p><strong>1. Pegue seu link</strong><p className="text-sm text-muted-foreground">Cadastre sua chave Pix e gere seu link na hora.</p></div>
          <div className={cardCls}><p className="text-2xl">💸</p><strong>2. Ganhe 15%</strong><p className="text-sm text-muted-foreground">Venda de {fmtBRL(VALOR_BASE_CENTAVOS)} = {fmtBRL(comissaoCentavos(VALOR_BASE_CENTAVOS))} para você.</p></div>
          <div className={cardCls}><p className="text-2xl">🏦</p><strong>3. Receba no Pix</strong><p className="text-sm text-muted-foreground">Qualquer conta, qualquer banco. Acompanhe a receber e já pago aqui.</p></div>
        </div>
        <form className={`${cardCls} space-y-3`} onSubmit={async (e) => {
          e.preventDefault();
          if (!form.nome.trim() || !form.email.trim() || !form.telefone.trim() || !form.chavePix.trim()) {
            setAviso("Preencha nome, e-mail, WhatsApp e sua chave Pix."); return;
          }
          try {
            if (onCadastrar) {
              await onCadastrar(form);
              setCriada({ ...form, codigo: gerarCodigo(form.nome, Math.random().toString(36).slice(2, 8)), ativa: true, aprovada: true });
            } else {
              const r = await cadastrarAfiliada({ data: form });
              setCriada(r.afiliada as AfiliadaPainel);
            }
          } catch (e) {
            setAviso(e instanceof Error ? e.message : "Não foi possível gerar seu link. Tente de novo.");
            return;
          }
          setChave(form.chavePix); setTipo(form.chavePixTipo); setBanco(form.bancoNome ?? "");
        }}>
          <h2 className="font-bold">Seu cadastro — Indique e ganhe</h2>
          <input className={inputCls} placeholder="Seu nome completo" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
          <input className={inputCls} placeholder="Seu e-mail" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input className={inputCls} placeholder="Seu WhatsApp com DDD" value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} />
          <input className={inputCls} placeholder="CPF (opcional)" value={form.cpf} onChange={(e) => setForm({ ...form, cpf: e.target.value })} />
          <div className="grid gap-2 sm:grid-cols-[160px_1fr]">
            <select className={inputCls} value={form.chavePixTipo} onChange={(e) => setForm({ ...form, chavePixTipo: e.target.value as CadastroAfiliada["chavePixTipo"] })}>
              <option value="telefone">Pix telefone</option><option value="cpf">Pix CPF</option>
              <option value="email">Pix e-mail</option><option value="cnpj">Pix CNPJ</option>
              <option value="aleatoria">Pix aleatória</option>
            </select>
            <input className={inputCls} placeholder="Sua chave Pix (qualquer conta/banco)" value={form.chavePix} onChange={(e) => setForm({ ...form, chavePix: e.target.value })} />
          </div>
          <input className={inputCls} placeholder="Banco da sua conta (opcional)" value={form.bancoNome} onChange={(e) => setForm({ ...form, bancoNome: e.target.value })} />
          <p className="text-xs text-muted-foreground">Pode ser conta de qualquer banco. Não precisa abrir conta na Efí para receber sua comissão por Pix.</p>
          {aviso && <p className="text-sm font-semibold">{aviso}</p>}
          <button className="h-11 w-full rounded-full bg-primary font-semibold text-primary-foreground">Quero me afiliar e gerar meu link</button>
        </form>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-3xl space-y-4 p-4">
      <header>
        <h1 className="font-display text-2xl font-bold">Indique e ganhe 💸</h1>
        <p className="text-sm text-muted-foreground">
          Oi, {nomeCurto(afiliadaAtual.nome)}! Comissão de <strong>{COMISSAO_PCT}% sobre o valor realmente pago</strong>.
          {!afiliadaAtual.aprovada && " Seu link já foi gerado e seu cadastro está "}
          {afiliadaAtual.aprovada && !afiliadaAtual.ativa && " Seu link está pausado no momento."}
        </p>
      </header>

      <div className={`${cardCls} space-y-2`}>
        <h2 className="font-bold">Seu link para indicar</h2>
        <code className="block break-all rounded-xl bg-muted p-3 text-sm">{link}</code>
        <div className="flex flex-wrap gap-2">
          <button className="h-10 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground"
            onClick={() => navigator.clipboard?.writeText(link)}>Copiar meu link</button>
          <a className="flex h-10 items-center rounded-full border px-4 text-sm font-semibold" target="_blank" rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent(`Estuda para a primeira habilitação de um jeito simples, divertido e fora da caixinha: ${link}`)}`}>
            Mandar no WhatsApp
          </a>
        </div>
        <p className="text-xs text-muted-foreground">Quem entrar pelo seu link fica marcado por 30 dias. Mesmo se ela falar no suporte, a venda continua sendo sua.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <div className={cardCls}><p className="text-xs text-muted-foreground">Vendas pelo meu link</p><p className="text-2xl font-bold">{resumo.vendasConfirmadas}</p></div>
        <div className={cardCls}><p className="text-xs text-muted-foreground">Tenho a receber</p><p className="text-2xl font-bold text-primary">{fmtBRL(resumo.aReceberCentavos)}</p></div>
        <div className={cardCls}><p className="text-xs text-muted-foreground">Aguardando confirmação</p><p className="text-2xl font-bold">{fmtBRL(resumo.aguardandoConfirmacaoCentavos)}</p></div>
        <div className={cardCls}><p className="text-xs text-muted-foreground">Já caiu no meu Pix</p><p className="text-2xl font-bold">{fmtBRL(resumo.jaPagoCentavos)}</p></div>
      </div>
      <p className="text-sm text-muted-foreground">
        {pixAutomaticoLigado
          ? "Pagamento automático ligado: vendeu e confirmou, a comissão cai no seu Pix."
          : "Você já acompanha tudo aqui. O Pix automático ainda será ligado pela Gleicy; seu valor a receber fica guardado e visível."}
      </p>

      <div className={`${cardCls} space-y-3`}>
        <h2 className="font-bold">Minha chave Pix</h2>
        <p className="text-sm text-muted-foreground">Qualquer conta, qualquer banco. É para esta chave que sua comissão vai.</p>
        <div className="grid gap-2 sm:grid-cols-[160px_1fr_1fr_auto]">
          <select className={inputCls} value={tipo} onChange={(e) => setTipo(e.target.value as CadastroAfiliada["chavePixTipo"])}>
            <option value="telefone">Telefone</option><option value="cpf">CPF</option>
            <option value="email">E-mail</option><option value="cnpj">CNPJ</option>
            <option value="aleatoria">Aleatória</option>
          </select>
          <input className={inputCls} value={chave} onChange={(e) => setChave(e.target.value)} placeholder="Chave Pix" />
          <input className={inputCls} value={banco} onChange={(e) => setBanco(e.target.value)} placeholder="Banco (opcional)" />
          <button className="h-11 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground"
            onClick={async () => {
              try {
                if (onSalvarChavePix) await onSalvarChavePix(chave.trim(), tipo, banco.trim() || undefined);
                else await salvarChavePixAfiliada({ data: { chavePix: chave.trim(), chavePixTipo: tipo, bancoNome: banco.trim() } });
                setAviso("Chave Pix salva.");
              } catch (e) { setAviso(e instanceof Error ? e.message : "Não foi possível salvar a chave Pix."); }
            }}>
            Salvar
          </button>
        </div>
        {aviso && <p className="text-sm font-semibold">{aviso}</p>}
      </div>

      <div className={cardCls}>
        <h2 className="mb-2 font-bold">Minhas vendas</h2>
        {vendasAtual.length === 0
          ? <p className="text-sm text-muted-foreground">Nenhuma venda pelo seu link ainda. Compartilhe seu link e acompanhe aqui.</p>
          : vendasAtual.map((v) => (
            <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-3 text-sm">
              <span><strong>{nomeCurto(v.compradoraNome)}</strong> · {new Date(v.data).toLocaleDateString("pt-BR")} · pagou {fmtBRL(v.valorPagoCentavos)}</span>
              <span className="font-bold">+{fmtBRL(v.comissaoCentavos)}</span>
              <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">{ROTULO_STATUS_COMISSAO[v.status]}</span>
            </div>
          ))}
      </div>
    </section>
  );
}
