-- Afiliadas: link próprio, atribuição 30d, comissão 15% do valor pago.
-- Pagamento automático nasce DESLIGADO (config em app_settings,
-- chave 'afiliadas', pagamentoAutomaticoAprovado=false no código).
create table if not exists public.afiliadas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  codigo text unique not null,
  email text, cpf text, telefone text,
  chave_pix text not null, -- qualquer conta; Efí split é opção futura
  ativa boolean not null default true,
  aprovada boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.afiliada_vendas (
  id uuid primary key default gen_random_uuid(),
  afiliada_id uuid not null references public.afiliadas(id),
  transacao_id text unique not null, -- trava duplicidade
  compradora_email text, compradora_cpf text, compradora_telefone text,
  valor_pago_centavos int not null check (valor_pago_centavos > 0),
  comissao_centavos int not null default 0, -- 15% do valor realmente pago
  status text not null default 'aguardando_confirmacao',
  -- aguardando_confirmacao|a_pagar|paga|bloqueada_auto_compra|cancelada_reembolso|duplicada|bloqueada_inativa
  atribuido_em timestamptz, pago_em timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists afiliada_vendas_afiliada_idx on public.afiliada_vendas (afiliada_id, created_at desc);
alter table public.afiliadas enable row level security;
alter table public.afiliada_vendas enable row level security;
-- Sem policies: só servidor (service role) lê/escreve.

-- Painel próprio da afiliada: cadastro ligado à conta dela na plataforma.
alter table public.afiliadas add column if not exists user_id uuid;
alter table public.afiliadas add column if not exists chave_pix_tipo text;
-- cpf|cnpj|email|telefone|aleatoria — qualquer conta/banco
alter table public.afiliadas add column if not exists banco_nome text;
create unique index if not exists afiliadas_user_id_unico
  on public.afiliadas (user_id) where user_id is not null;
-- Leitura/escrita só pelo servidor, filtrando pelo user_id da sessão:
-- afiliada só vê o próprio link, vendas, a receber e pago.
