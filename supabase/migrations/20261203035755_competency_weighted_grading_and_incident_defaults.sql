-- Competency-weighted grading and approved conduct incident defaults.
-- Additive migration: preserves existing grades, evaluations, payments and attendance.

CREATE TABLE IF NOT EXISTS public.course_competencies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (course_id, name),
  UNIQUE (id, course_id)
);

CREATE TABLE IF NOT EXISTS public.course_competency_weights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_year_id uuid NOT NULL,
  bimester_id uuid NOT NULL,
  course_id uuid NOT NULL,
  competency_id uuid NOT NULL,
  weight numeric(5,2) NOT NULL CHECK (weight > 0 AND weight <= 100),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_competency_weight_bimester
    FOREIGN KEY (bimester_id, school_year_id)
    REFERENCES public.bimesters(id, school_year_id) ON DELETE RESTRICT,
  CONSTRAINT fk_competency_weight_course
    FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT,
  CONSTRAINT fk_competency_weight_competency
    FOREIGN KEY (competency_id, course_id)
    REFERENCES public.course_competencies(id, course_id) ON DELETE RESTRICT,
  UNIQUE (school_year_id, bimester_id, course_id, competency_id)
);

ALTER TABLE public.evaluations
  ADD COLUMN IF NOT EXISTS competency_id uuid;

ALTER TABLE public.evaluations
  ADD CONSTRAINT fk_evaluation_competency
  FOREIGN KEY (competency_id, course_id)
  REFERENCES public.course_competencies(id, course_id) ON DELETE RESTRICT;

ALTER TABLE public.course_competencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_competency_weights ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS course_competencies_staff_read ON public.course_competencies;
CREATE POLICY course_competencies_staff_read ON public.course_competencies
FOR SELECT TO authenticated
USING (
  public.is_admin()
  OR EXISTS (
    SELECT 1 FROM public.teacher_assignments ta
    WHERE ta.course_id = course_competencies.course_id
      AND ta.active = true
      AND ta.teacher_id = public.current_teacher_id()
  )
  OR public.current_app_role() = 'padre_de_familia'
);

DROP POLICY IF EXISTS course_competencies_admin_write ON public.course_competencies;
CREATE POLICY course_competencies_admin_write ON public.course_competencies
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS competency_weights_staff_read ON public.course_competency_weights;
CREATE POLICY competency_weights_staff_read ON public.course_competency_weights
FOR SELECT TO authenticated
USING (
  public.is_admin()
  OR EXISTS (
    SELECT 1 FROM public.teacher_assignments ta
    WHERE ta.course_id = course_competency_weights.course_id
      AND ta.school_year_id = course_competency_weights.school_year_id
      AND ta.active = true
      AND ta.teacher_id = public.current_teacher_id()
  )
  OR public.current_app_role() = 'padre_de_familia'
);

DROP POLICY IF EXISTS competency_weights_admin_write ON public.course_competency_weights;
CREATE POLICY competency_weights_admin_write ON public.course_competency_weights
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- New evaluations must be associated with a competency belonging to the selected course.
CREATE OR REPLACE FUNCTION public.fn_validate_evaluation_competency()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.competency_id IS NULL THEN
    RAISE EXCEPTION 'Selecciona la competencia de esta evaluación.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.course_competencies cc
    WHERE cc.id = NEW.competency_id
      AND cc.course_id = NEW.course_id
      AND cc.active = true
  ) THEN
    RAISE EXCEPTION 'La competencia no pertenece al curso o está inactiva.';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_validate_evaluation_competency ON public.evaluations;
CREATE TRIGGER trg_validate_evaluation_competency
BEFORE INSERT OR UPDATE OF competency_id, course_id ON public.evaluations
FOR EACH ROW EXECUTE FUNCTION public.fn_validate_evaluation_competency();

-- Recalculate a course average as the weighted sum of its competency averages.
CREATE OR REPLACE FUNCTION public.fn_recalculate_bimester_average(
  p_enrollment_id uuid,
  p_course_id uuid,
  p_bimester_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_student_id uuid;
  v_school_year_id uuid;
  v_grade_id uuid;
  v_section_id uuid;
  v_weight_total numeric(7,2);
  v_competency_count integer;
  v_complete_count integer;
  v_average numeric(5,2);
  v_status text;
BEGIN
  SELECT en.student_id, en.school_year_id, en.grade_id, en.section_id
  INTO v_student_id, v_school_year_id, v_grade_id, v_section_id
  FROM public.enrollments en
  WHERE en.id = p_enrollment_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No existe la matrícula indicada';
  END IF;

  SELECT COALESCE(SUM(w.weight), 0), COUNT(*)
  INTO v_weight_total, v_competency_count
  FROM public.course_competency_weights w
  WHERE w.school_year_id = v_school_year_id
    AND w.bimester_id = p_bimester_id
    AND w.course_id = p_course_id;

  WITH per_competency AS (
    SELECT w.competency_id, w.weight,
      COUNT(ev.id) AS evaluation_count,
      COUNT(sg.score) AS graded_count,
      AVG(sg.score) AS competency_average
    FROM public.course_competency_weights w
    LEFT JOIN public.evaluations ev
      ON ev.competency_id = w.competency_id
     AND ev.course_id = w.course_id
     AND ev.school_year_id = w.school_year_id
     AND ev.bimester_id = w.bimester_id
     AND ev.active = true
    LEFT JOIN public.student_grades sg
      ON sg.evaluation_id = ev.id
     AND sg.enrollment_id = p_enrollment_id
    WHERE w.school_year_id = v_school_year_id
      AND w.bimester_id = p_bimester_id
      AND w.course_id = p_course_id
    GROUP BY w.competency_id, w.weight
  )
  SELECT COUNT(*) FILTER (
    WHERE evaluation_count > 0 AND graded_count = evaluation_count
  ),
  CASE WHEN COUNT(*) > 0
         AND BOOL_AND(evaluation_count > 0 AND graded_count = evaluation_count)
       THEN ROUND(SUM(competency_average * weight) / 100, 2)
       ELSE NULL
  END
  INTO v_complete_count, v_average
  FROM per_competency;

  IF v_competency_count > 0
     AND v_weight_total = 100
     AND v_complete_count = v_competency_count THEN
    v_status := 'calculado';
  ELSE
    v_status := 'pendiente';
    v_average := NULL;
  END IF;

  INSERT INTO public.bimester_averages (
    enrollment_id, student_id, school_year_id, grade_id, section_id,
    course_id, bimester_id, average, total_weight, status, calculated_at
  )
  VALUES (
    p_enrollment_id, v_student_id, v_school_year_id, v_grade_id, v_section_id,
    p_course_id, p_bimester_id, v_average, v_weight_total, v_status,
    CASE WHEN v_status = 'calculado' THEN now() ELSE NULL END
  )
  ON CONFLICT (enrollment_id, course_id, bimester_id)
  DO UPDATE SET
    average = EXCLUDED.average,
    total_weight = EXCLUDED.total_weight,
    status = EXCLUDED.status,
    calculated_at = EXCLUDED.calculated_at;

  PERFORM public.fn_recalculate_annual_average(
    p_enrollment_id, p_course_id, v_school_year_id
  );
END;
$function$;

-- Bimester closure requires 100% competency weights and complete evaluations for every active student.
CREATE OR REPLACE FUNCTION public.fn_close_bimester(
  p_bimester_id uuid,
  p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_school_year_id uuid;
  v_is_closed boolean;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'No autorizado: solo el administrador puede cerrar bimestres';
  END IF;
  IF p_reason IS NULL OR length(trim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Debe indicar el motivo del cierre';
  END IF;

  SELECT b.school_year_id, b.is_closed
  INTO v_school_year_id, v_is_closed
  FROM public.bimesters b
  WHERE b.id = p_bimester_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'No existe el bimestre indicado'; END IF;
  IF v_is_closed THEN RAISE EXCEPTION 'El bimestre ya está cerrado'; END IF;

  IF EXISTS (
    SELECT 1
    FROM public.teacher_assignments ta
    WHERE ta.school_year_id = v_school_year_id AND ta.active = true
      AND (
        COALESCE((
          SELECT SUM(w.weight)
          FROM public.course_competency_weights w
          WHERE w.school_year_id = v_school_year_id
            AND w.bimester_id = p_bimester_id
            AND w.course_id = ta.course_id
        ), 0) <> 100
        OR NOT EXISTS (
          SELECT 1 FROM public.course_competency_weights w
          WHERE w.school_year_id = v_school_year_id
            AND w.bimester_id = p_bimester_id
            AND w.course_id = ta.course_id
        )
      )
  ) THEN
    RAISE EXCEPTION 'No se puede cerrar: configura las competencias y sus ponderaciones hasta sumar exactamente 100%% en cada curso.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.teacher_assignments ta
    JOIN public.course_competency_weights w
      ON w.school_year_id = ta.school_year_id
     AND w.bimester_id = p_bimester_id
     AND w.course_id = ta.course_id
    WHERE ta.school_year_id = v_school_year_id AND ta.active = true
      AND NOT EXISTS (
        SELECT 1 FROM public.evaluations ev
        WHERE ev.teacher_assignment_id = ta.id
          AND ev.bimester_id = p_bimester_id
          AND ev.competency_id = w.competency_id
          AND ev.active = true
      )
  ) THEN
    RAISE EXCEPTION 'No se puede cerrar: cada competencia ponderada debe tener al menos una evaluación.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.teacher_assignments ta
    JOIN public.enrollments en
      ON en.school_year_id = ta.school_year_id
     AND en.grade_id = ta.grade_id
     AND en.section_id = ta.section_id
     AND en.status = 'activo'
    JOIN public.evaluations ev
      ON ev.teacher_assignment_id = ta.id
     AND ev.bimester_id = p_bimester_id
     AND ev.active = true
    LEFT JOIN public.student_grades sg
      ON sg.evaluation_id = ev.id
     AND sg.enrollment_id = en.id
    WHERE ta.school_year_id = v_school_year_id
      AND ta.active = true
      AND (ev.competency_id IS NULL OR sg.id IS NULL)
  ) THEN
    RAISE EXCEPTION 'No se puede cerrar: existen evaluaciones sin competencia o alumnos con calificaciones pendientes.';
  END IF;

  UPDATE public.bimesters
  SET is_closed = true, closed_at = now(), closed_by = v_user_id
  WHERE id = p_bimester_id;

  INSERT INTO public.bimester_status_logs (bimester_id, action, reason, performed_by)
  VALUES (p_bimester_id, 'cerrado', trim(p_reason), v_user_id);
END;
$function$;

-- Seed one editable starter item per approved category, without overwriting existing catalog data.
INSERT INTO public.conduct_incident_types (code, category, title, description, points_deducted, active)
VALUES
  ('LEVE_BASE', 'Leve', 'Incidencia leve', 'Tipo inicial del catálogo; el administrador puede editarlo.', 1, true),
  ('MODERADA_BASE', 'Moderada', 'Incidencia moderada', 'Tipo inicial del catálogo; el administrador puede editarlo.', 2, true),
  ('GRAVE_BASE', 'Grave', 'Incidencia grave', 'Tipo inicial del catálogo; el administrador puede editarlo.', 4, true),
  ('MUY_GRAVE_BASE', 'Muy Grave', 'Incidencia muy grave', 'Tipo inicial del catálogo; el administrador puede editarlo.', 6, true)
ON CONFLICT (code) DO NOTHING;

REVOKE EXECUTE ON FUNCTION public.fn_validate_evaluation_competency() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_validate_evaluation_competency() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_recalculate_bimester_average(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_recalculate_bimester_average(uuid,uuid,uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_close_bimester(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_close_bimester(uuid,text) TO authenticated;
