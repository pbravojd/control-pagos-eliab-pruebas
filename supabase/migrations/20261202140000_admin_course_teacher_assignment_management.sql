-- Admin-only course and teacher assignment management.
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS courses_admin_insert ON public.courses;
CREATE POLICY courses_admin_insert ON public.courses
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS courses_admin_update ON public.courses;
CREATE POLICY courses_admin_update ON public.courses
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS teachers_admin_insert ON public.teachers;
CREATE POLICY teachers_admin_insert ON public.teachers
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS teachers_admin_update ON public.teachers;
CREATE POLICY teachers_admin_update ON public.teachers
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS teacher_assignments_admin_insert ON public.teacher_assignments;
CREATE POLICY teacher_assignments_admin_insert ON public.teacher_assignments
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS teacher_assignments_admin_update ON public.teacher_assignments;
CREATE POLICY teacher_assignments_admin_update ON public.teacher_assignments
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT, INSERT, UPDATE ON public.courses TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.teachers TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.teacher_assignments TO authenticated;
GRANT SELECT ON public.user_profiles, public.grades, public.sections, public.school_years TO authenticated;

ALTER TABLE public.teacher_assignments DROP CONSTRAINT IF EXISTS uq_teacher_assignment_course;
CREATE UNIQUE INDEX IF NOT EXISTS uq_teacher_assignment_course_active
  ON public.teacher_assignments (school_year_id, section_id, course_id)
  WHERE active = true;

CREATE OR REPLACE FUNCTION public.fn_reassign_teacher_assignment(
  p_old_assignment_id uuid, p_new_teacher_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  v_old public.teacher_assignments%ROWTYPE;
  v_new_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede cambiar asignaciones docentes';
  END IF;
  SELECT * INTO v_old FROM public.teacher_assignments
  WHERE id = p_old_assignment_id AND active = true FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La asignación ya no está activa o no existe'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.teachers WHERE id = p_new_teacher_id AND active = true) THEN
    RAISE EXCEPTION 'El docente seleccionado no está activo';
  END IF;
  IF v_old.teacher_id = p_new_teacher_id THEN
    RAISE EXCEPTION 'Ese docente ya está asignado a este curso';
  END IF;
  UPDATE public.teacher_assignments SET active = false WHERE id = p_old_assignment_id;
  INSERT INTO public.teacher_assignments
    (teacher_id, school_year_id, grade_id, section_id, course_id, active)
  VALUES
    (p_new_teacher_id, v_old.school_year_id, v_old.grade_id, v_old.section_id, v_old.course_id, true)
  RETURNING id INTO v_new_id;
  RETURN v_new_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_reassign_teacher_assignment(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_reassign_teacher_assignment(uuid,uuid) TO authenticated;
