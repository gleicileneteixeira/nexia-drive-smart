-- Gestão potente: log/dedupe, movimento manual do Kanban e eventos
-- de campanha. Só service role (RLS ligada sem policy pública).
-- Config (interruptores/fluxos/colunas/aprovações) fica em
-- app_settings, chave 'gestao_potente_fluxos' — nasce desligada
-- no código (parseConfigGestao), nada aqui liga disparo.

create table if not exists public.gestao_fluxo_log (
  id uuid primary key default gen_random_uuid(),
  -- dedupe pessoa+fluxo+marco (ex.: 'uuid:recuperacao-pendente:dia3')
  chave text unique,
  pessoa_id uuid,
  fluxo_id text,
  marco text,
  tipo text not null, -- recebido|followup|recuperacao|respondido|comprado|parou|clique|qualificado|oferta|sorteio|teste|movimento
  status text not null default 'registrado', -- enviado|falhou|registrado|bloqueado
  detalhe text,
  created_at timestamptz not null default now()
);
create index if not exists gestao_fluxo_log_tipo_idx on public.gestao_fluxo_log (tipo, created_at desc);
create index if not exists gestao_fluxo_log_pessoa_idx on public.gestao_fluxo_log (pessoa_id, fluxo_id);

create table if not exists public.gestao_kanban_manual (
  pessoa_id uuid primary key,
  coluna text not null check (coluna in ('leads','pendentes','pagos','sorteio')),
  entrou_em timestamptz not null default now(),
  movido_por text
);

alter table public.gestao_fluxo_log enable row level security;
alter table public.gestao_kanban_manual enable row level security;
-- Sem policies: anon/authenticated não leem nem escrevem; o servidor
-- (service role) é o único caminho, igual à fila do WhatsApp.

-- Rodízio de números remetentes: quem mandou (teto por número/dia).
alter table public.gestao_fluxo_log add column if not exists remetente_id text;
create index if not exists gestao_fluxo_log_remetente_idx
  on public.gestao_fluxo_log (remetente_id, created_at desc);
