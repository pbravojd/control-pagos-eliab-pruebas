-- Preserve enrollment history when a student changes grade or section.
-- Previous enrollment and its attendance, grades, conduct, and obligations remain linked.

GRANT UPDATE ON TABLE public.enrollments TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'enrollments'
      AND policyname = 'enrollments_update_admin_only'
  ) THEN
    CREATE POLICY enrollments_update_admin_only
      ON public.enrollments
      FOR UPDATE
      TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());
  END IF;
END;
$$;

ALTER TABLE public.enrollments
  DROP CONSTRAINT IF EXISTS uq_enrollment_student_year;

CREATE UNIQUE INDEX IF NOT EXISTS uq_enrollment_student_year_active
  ON public.enrollments (student_id, school_year_id)
  WHERE status = 'activo';

CREATE OR REPLACE FUNCTION public.change_student_enrollment(
  p_student_id uuid,
  p_school_year_id uuid,
  p_grade_id uuid,
  p_section_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_current public.enrollments%ROWTYPE;
  v_new_enrollment_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede cambiar la matrícula.'
      USING ERRCODE = '42501';
  END IF;

  IF p_student_id IS NULL OR p_school_year_id IS NULL OR p_grade_id IS NULL THEN
    RAISE EXCEPTION 'Faltan datos obligatorios para cambiar la matrícula.'
      USING ERRCODE = '22004';
  END IF;

  IF p_section_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.sections s
    WHERE s.id = p_section_id
      AND s.grade_id = p_grade_id
      AND s.active = true
  ) THEN
    RAISE EXCEPTION 'La sección seleccionada no está activa o no pertenece al grado.'
      USING ERRCODE = '23503';
  END IF;

  SELECT e.*
    INTO v_current
  FROM public.enrollments e
  WHERE e.student_id = p_student_id
    AND e.school_year_id = p_school_year_id
    AND e.status = 'activo'
  FOR UPDATE;

  IF FOUND THEN
    IF v_current.grade_id = p_grade_id
       AND v_current.section_id IS NOT DISTINCT FROM p_section_id THEN
      RETURN v_current.id;
    END IF;

    UPDATE public.enrollments
    SET status = 'trasladado'
    WHERE id = v_current.id;
  END IF;

  INSERT INTO public.enrollments (
    student_id, school_year_id, grade_id, section_id, enrollment_date, status
  ) VALUES (
    p_student_id, p_school_year_id, p_grade_id, p_section_id, CURRENT_DATE, 'activo'
  )
  RETURNING id INTO v_new_enrollment_id;

  RETURN v_new_enrollment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.change_student_enrollment(uuid, uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.change_student_enrollment(uuid, uuid, uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.change_student_enrollment(uuid, uuid, uuid, uuid) TO authenticated;
