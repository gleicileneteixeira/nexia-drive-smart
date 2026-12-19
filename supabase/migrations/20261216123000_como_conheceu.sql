-- Como conheceu a gente (cadastro 2026-12-16): indicacao|live|tiktok|instagram|google|outro
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS como_conheceu TEXT;
