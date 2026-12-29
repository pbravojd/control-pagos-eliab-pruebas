-- Separate write policies from SELECT policies and index new foreign-key paths.
DROP POLICY IF EXISTS course_competencies_admin_write ON public.course_competencies;
CREATE POLICY course_competencies_admin_insert ON public.course_competencies
FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY course_competencies_admin_update ON public.course_competencies
FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY course_competencies_admin_delete ON public.course_competencies
FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS competency_weights_admin_write ON public.course_competency_weights;
CREATE POLICY competency_weights_admin_insert ON public.course_competency_weights
FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY competency_weights_admin_update ON public.course_competency_weights
FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY competency_weights_admin_delete ON public.course_competency_weights
FOR DELETE TO authenticated USING (public.is_admin());

CREATE INDEX IF NOT EXISTS idx_course_competencies_course_id
  ON public.course_competencies(course_id);
CREATE INDEX IF NOT EXISTS idx_course_competency_weights_bimester
  ON public.course_competency_weights(bimester_id,school_year_id);
CREATE INDEX IF NOT EXISTS idx_course_competency_weights_course
  ON public.course_competency_weights(course_id);
CREATE INDEX IF NOT EXISTS idx_course_competency_weights_competency
  ON public.course_competency_weights(competency_id,course_id);
CREATE INDEX IF NOT EXISTS idx_evaluations_competency_id
  ON public.evaluations(competency_id);
