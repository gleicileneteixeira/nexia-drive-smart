-- Indique e ganhe: nome/user da compradora na venda da afiliada
-- (painel mostra só o primeiro nome; user trava auto-compra).
alter table public.afiliada_vendas add column if not exists compradora_nome text;
alter table public.afiliada_vendas add column if not exists compradora_user_id uuid;
create index if not exists afiliada_vendas_transacao_idx
  on public.afiliada_vendas (transacao_id);
