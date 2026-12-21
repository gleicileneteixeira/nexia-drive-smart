-- Parcerias: celular do parceiro, consulta Efí, aviso de repasse e
-- permissão do servidor. Não liga Pix automático.
alter table public.parcerias
  add column if not exists celular text;

alter table public.parceria_vendas
  add column if not exists efi_status text,
  add column if not exists efi_consultado_em timestamptz,
  add column if not exists mensagem_status text,
  add column if not exists mensagem_erro text,
  add column if not exists mensagem_enviada_em timestamptz;

-- Causa provável de "salvar parceria não vai": tabela criada por SQL
-- sem GRANT para o servidor. RLS sozinha não libera service_role.
grant select, insert, update, delete on public.parcerias to service_role;
grant select, insert, update, delete on public.parceria_vendas to service_role;
revoke all on public.parcerias from anon, authenticated;
revoke all on public.parceria_vendas from anon, authenticated;

create index if not exists parceria_vendas_created_idx
  on public.parceria_vendas (created_at desc);

select 'parcerias.celular' as item,
  case when exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'parcerias' and column_name = 'celular'
  ) then 'existe' else 'FALTA' end as estado
union all
select 'parceria_vendas.mensagem_status',
  case when exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'parceria_vendas' and column_name = 'mensagem_status'
  ) then 'existe' else 'FALTA' end;
