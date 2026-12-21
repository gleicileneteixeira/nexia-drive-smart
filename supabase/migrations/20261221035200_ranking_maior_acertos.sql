-- Ranking: melhor pontuação/mais acertos por dia, todos sem corte.
alter table public.historico_ranking
  add column if not exists maior_acertos_dia int not null default 0,
  add column if not exists total_questoes_melhor_dia int not null default 30,
  add column if not exists simulados_dia int not null default 0;

grant select, insert, update on public.historico_ranking to service_role;
revoke all on public.historico_ranking from anon, authenticated;

select 'historico_ranking.maior_acertos_dia' as item,
  case when exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='historico_ranking'
      and column_name='maior_acertos_dia'
  ) then 'existe' else 'FALTA' end as estado;
