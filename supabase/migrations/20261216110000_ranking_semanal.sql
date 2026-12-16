-- Ranking semanal de verdade: pontos por dia + soma da semana (seg-dom, Brasilia)
CREATE OR REPLACE FUNCTION public.registrar_pontos_ranking(p_pontos INTEGER, p_aprovado BOOLEAN DEFAULT false, p_gabaritado BOOLEAN DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_dia DATE := (now() AT TIME ZONE 'America/Sao_Paulo')::date; v_id UUID;
BEGIN
  IF auth.uid() IS NULL OR p_pontos IS NULL OR p_pontos < 0 OR p_pontos > 1000 THEN RETURN; END IF;
  SELECT id INTO v_id FROM public.historico_ranking WHERE user_id = auth.uid() AND data = v_dia ORDER BY created_at LIMIT 1 FOR UPDATE;
  IF v_id IS NULL THEN
    INSERT INTO public.historico_ranking (user_id, data, pontuacao_dia, simulados_aprovados_hoje, simulados_gabaritados_hoje)
    VALUES (auth.uid(), v_dia, p_pontos, CASE WHEN p_aprovado THEN 1 ELSE 0 END, CASE WHEN p_gabaritado THEN 1 ELSE 0 END);
  ELSE
    UPDATE public.historico_ranking SET pontuacao_dia = COALESCE(pontuacao_dia,0) + p_pontos,
      simulados_aprovados_hoje = COALESCE(simulados_aprovados_hoje,0) + CASE WHEN p_aprovado THEN 1 ELSE 0 END,
      simulados_gabaritados_hoje = COALESCE(simulados_gabaritados_hoje,0) + CASE WHEN p_gabaritado THEN 1 ELSE 0 END
    WHERE id = v_id;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.registrar_pontos_ranking(INTEGER, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_pontos_ranking(INTEGER, BOOLEAN, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_ranking_semanal()
RETURNS TABLE (user_id UUID, display_name TEXT, total_points BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT h.user_id, COALESCE(NULLIF(BTRIM(p.display_name),''),'Aluno'),
    SUM(COALESCE(h.pontuacao_dia,0))::BIGINT
  FROM public.historico_ranking h
  INNER JOIN public.profiles p ON p.id = h.user_id
  WHERE auth.uid() IS NOT NULL AND p.status = 'ativo'
    AND h.data >= date_trunc('week', (now() AT TIME ZONE 'America/Sao_Paulo'))::date
    AND h.data < date_trunc('week', (now() AT TIME ZONE 'America/Sao_Paulo'))::date + 7
  GROUP BY h.user_id, p.display_name
  HAVING SUM(COALESCE(h.pontuacao_dia,0)) > 0
  ORDER BY SUM(COALESCE(h.pontuacao_dia,0)) DESC, h.user_id
  LIMIT 10;
$$;
REVOKE ALL ON FUNCTION public.get_ranking_semanal() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_ranking_semanal() TO authenticated;
