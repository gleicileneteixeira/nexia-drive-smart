-- Acompanhamento do pré-teste: quem foi convidado (pop-up ao fazer 25+
-- no simulado ou link gerado no admin), quem aceitou, quem recusou e
-- quem concluiu (com a nota). Cada link vale uma vez só.
-- Rode no SQL Editor do Supabase (Dashboard -> SQL Editor -> New query -> Run).
-- Sem esta tabela o app continua funcionando; só não registra o acompanhamento.

create table if not exists public.pre_teste_convites (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid references auth.users(id) on delete set null,
  nome          text,
  whatsapp      text,
  origem        text not null default 'link-admin', -- 'popup-simulado' | 'link-admin'
  codigo        text unique,
  status        text not null default 'convidado', -- convidado | aceitou | recusou | concluiu
  nota_simulado integer,
  score         integer,
  total         integer,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  concluido_at  timestamptz
);

alter table public.pre_teste_convites enable row level security;
-- Sem políticas para anon/authenticated: só o servidor (service_role) acessa.
grant all on public.pre_teste_convites to service_role;

create index if not exists pre_teste_convites_user_idx
  on public.pre_teste_convites (user_id, created_at desc);
create index if not exists pre_teste_convites_created_idx
  on public.pre_teste_convites (created_at desc);
