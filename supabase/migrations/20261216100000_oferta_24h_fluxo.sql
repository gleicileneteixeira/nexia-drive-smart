-- Oferta 24h: entitlements por compra (idempotente, rodar 1x no Supabase)
create table if not exists public.user_entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  recurso text not null, -- simulado|feed|material|pre-teste|grupo
  origem text not null,  -- kit|simulado|material|grupo|legado
  txid text,
  created_at timestamptz not null default now(),
  unique (user_id, recurso)
);
alter table public.user_entitlements enable row level security;
-- leitura: dono ou service_role; escrita só service_role (sem policy de insert)
drop policy if exists "entitlements dono le" on public.user_entitlements;
create policy "entitlements dono le" on public.user_entitlements
  for select using (auth.uid() = user_id);
-- quem já pagou (access_reason='pago') mantém tudo: backfill legado
insert into public.user_entitlements (user_id, recurso, origem)
select p.id, r.recurso, 'legado'
from public.profiles p
cross join (values ('simulado'),('feed'),('material'),('pre-teste'),('grupo')) as r(recurso)
where p.access_reason = 'pago'
on conflict (user_id, recurso) do nothing;
-- config da oferta (DESLIGADA; preços fechados dela 2026-12-16:
-- kit 29,90 / simulado 29,90 / material+pré-teste 14,90 / grupo 9,90)
insert into public.app_settings (key, value)
values ('oferta_24h', '{"ativa":true,"ofertas":{"oferta1":true,"oferta2":true,"oferta3":true},"janelaHoras":24,"precoKit":29.9,"precoSimulado":29.9,"precoAncora":89.9,"adicionais":{"material":{"ativo":true,"preco":14.9},"grupo":{"ativo":true,"preco":9.9}}}')
on conflict (key) do nothing;
-- Cupom da live + follow-up da oferta 24h (idempotente)
-- cupom em app_settings chave 'cupom_live' (JSON), nasce fechado:
insert into public.app_settings (key, value)
values ('cupom_live', '{"codigo":"","tipo":"percentual","valor":10,"ativo":false,"maxUsos":null,"usos":0}')
on conflict (key) do nothing;
-- uso de cupom registrado por cobrança (nunca contar 2x o mesmo txid)
create table if not exists public.cupom_usos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null, user_id uuid, txid text not null unique,
  desconto numeric not null, created_at timestamptz not null default now()
);
alter table public.cupom_usos enable row level security; -- só service_role
-- log do follow-up da oferta (unique user+marco = nunca duplicar)
create table if not exists public.followup_oferta_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null, marco text not null, -- 15min|faltam-12h|faltam-3h|faltam-1h
  status text not null default 'sent', erro text,
  created_at timestamptz not null default now(),
  unique (user_id, marco)
);
alter table public.followup_oferta_log enable row level security; -- só service_role
-- preços novos na config (só se ainda desligada/nunca editada por ela):
update public.app_settings
set value = replace(value, '"preco":19.9', '"preco":14.9')
where key = 'oferta_24h' and value like '%"ativa":false%';
-- Cadastro rápido + completar perfil obrigatório (2026-12-16)
-- Idempotente. Não apaga nada. Legado com dados já preenchidos:
-- perfil_completo_em fica null e a tela pede só o que falta (fichado).

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS fichado BOOLEAN;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS etapa_atual TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS perfil_completo_em TIMESTAMPTZ;

-- Trava no banco: depois de completo, aluna não altera telefone/CPF/
-- fichado/profissão/estado. Admin (has_role) e service_role podem.
CREATE OR REPLACE FUNCTION public.travar_perfil_completo()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.perfil_completo_em IS NOT NULL
     AND auth.role() <> 'service_role'
     AND NOT public.has_role(auth.uid(), 'admin')
     AND (NEW.phone IS DISTINCT FROM OLD.phone
       OR NEW.cpf IS DISTINCT FROM OLD.cpf
       OR NEW.fichado IS DISTINCT FROM OLD.fichado
       OR NEW.employment_status IS DISTINCT FROM OLD.employment_status
       OR NEW.employment_other IS DISTINCT FROM OLD.employment_other
       OR NEW.uf IS DISTINCT FROM OLD.uf
       OR NEW.etapa_atual IS DISTINCT FROM OLD.etapa_atual
       OR NEW.perfil_completo_em IS DISTINCT FROM OLD.perfil_completo_em) THEN
    RAISE EXCEPTION 'Perfil já completado: telefone, CPF, fichado, profissão e estado não podem ser alterados. Fale com a administração.';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_travar_perfil_completo ON public.profiles;
CREATE TRIGGER trg_travar_perfil_completo
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.travar_perfil_completo();
