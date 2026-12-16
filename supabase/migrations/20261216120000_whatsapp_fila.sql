-- Fila de reenvio WhatsApp (boas-vindas + grupo Mão na Roda).
-- API caiu -> status pendente; agendador testa se a API voltou online e
-- reenvia. Unique user+tipo = nunca duplica. Idempotente: pode colar de novo.
create table if not exists public.whatsapp_fila (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  tipo text not null check (tipo in ('boas_vindas', 'grupo')),
  status text not null default 'pendente'
    check (status in ('pendente', 'processando', 'enviado', 'falhou')),
  tentativas int not null default 0,
  ultimo_erro text,
  proxima_tentativa timestamptz,
  enviado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (user_id, tipo)
);

create index if not exists whatsapp_fila_pendentes_idx
  on public.whatsapp_fila (status, criado_em);

alter table public.whatsapp_fila enable row level security;
-- Sem policies: só o servidor (service_role) acessa.
