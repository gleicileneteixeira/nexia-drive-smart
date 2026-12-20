-- Parcerias (super admin): parceiro com nome + Pix + % ou valor fixo,
-- valendo para TODAS as vendas ou só para as do link dele.
-- Exemplo: Yasmim, R$ 5,00 fixos de todas as vendas; taxa de envio Pix
-- (1,19%, mín. R$ 0,50) descontada do repasse -> recebe R$ 4,50.
-- Pix automático nasce DESLIGADO (aprovação dela na tela + variável
-- PARCERIAS_PIX_AUTOMATICO=1 no servidor). Nada aqui liga pagamento.
create table if not exists public.parcerias (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  chave_pix text, -- qualquer conta/banco; vazio = repasse fica a pagar
  chave_pix_tipo text, -- cpf|cnpj|email|telefone|aleatoria
  tipo_valor text not null check (tipo_valor in ('percentual','fixo')),
  percentual numeric check (percentual is null or (percentual > 0 and percentual <= 100)),
  valor_fixo_centavos int check (valor_fixo_centavos is null or valor_fixo_centavos > 0),
  escopo text not null check (escopo in ('todas','link')),
  codigo_link text, -- obrigatório quando escopo='link' (?ref=codigo)
  ativa boolean not null default true,
  created_at timestamptz not null default now(),
  check ((tipo_valor = 'percentual' and percentual is not null)
      or (tipo_valor = 'fixo' and valor_fixo_centavos is not null)),
  check (escopo = 'todas' or codigo_link is not null)
);
create table if not exists public.parceria_vendas (
  id uuid primary key default gen_random_uuid(),
  parceria_id uuid not null references public.parcerias(id),
  transacao_id text not null,
  valor_pago_centavos int not null check (valor_pago_centavos > 0),
  repasse_bruto_centavos int not null default 0,
  taxa_centavos int not null default 0,
  repasse_centavos int not null default 0, -- líquido que o parceiro recebe
  status text not null default 'aguardando_confirmacao',
  -- aguardando_confirmacao|a_pagar|paga|cancelada|sem_chave_pix
  origem text, -- pix|cartao|manual|live|video|site|whatsapp
  ref_codigo text,
  envio_id text,
  erro_envio text,
  pago_em timestamptz,
  created_at timestamptz not null default now(),
  unique (parceria_id, transacao_id) -- trava duplicidade por parceiro
);
alter table public.parceria_vendas add column if not exists repasse_bruto_centavos int not null default 0;
alter table public.parceria_vendas add column if not exists taxa_centavos int not null default 0;
alter table public.parceria_vendas add column if not exists envio_id text;
alter table public.parceria_vendas add column if not exists erro_envio text;
create index if not exists parceria_vendas_parceria_idx
  on public.parceria_vendas (parceria_id, created_at desc);
alter table public.parcerias enable row level security;
alter table public.parceria_vendas enable row level security;
-- Sem policies: só servidor (service role) lê/escreve.

-- Primeira parceira dela: Yasmim, R$ 5,00 fixos de TODAS as vendas.
-- Chave Pix ela cadastra na tela (Super Admin -> Parcerias -> Editar).
insert into public.parcerias (nome, tipo_valor, valor_fixo_centavos, escopo, ativa)
select 'Yasmim', 'fixo', 500, 'todas', true
where not exists (select 1 from public.parcerias where lower(nome) = 'yasmim');

-- Conferência (mostra "existe" nas duas):
select 'parcerias' as tabela,
  case when to_regclass('public.parcerias') is not null then 'existe' else 'FALTA' end as estado
union all select 'parceria_vendas',
  case when to_regclass('public.parceria_vendas') is not null then 'existe' else 'FALTA' end;
