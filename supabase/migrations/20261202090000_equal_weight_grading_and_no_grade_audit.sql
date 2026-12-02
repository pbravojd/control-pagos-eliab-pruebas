
-- Calificaciones: categorías institucionales, promedio simple y bloqueo por bimestre.
-- Cambios aditivos; no elimina notas ni modifica pagos, asistencias o conducta.

ALTER TABLE public.evaluations
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'Prácticas';

ALTER TABLE public.evaluations
  ALTER COLUMN weight SET DEFAULT 1;

UPDATE public.evaluations SET weight = 1 WHERE weight IS DISTINCT FROM 1;

ALTER TABLE public.evaluations
  DROP CONSTRAINT IF EXISTS evaluations_category_check;
ALTER TABLE public.evaluations
  ADD CONSTRAINT evaluations_category_check
  CHECK (category IN ('Prácticas','Tareas','Participación','Exámenes','Exposiciones'));

-- Las notas no conservan historial de correcciones. recorded_by conserva el usuario
-- que creó originalmente la fila y no se reemplaza al corregirla.
DROP TRIGGER IF EXISTS trg_audit_student_grades ON public.student_grades;

CREATE OR REPLACE FUNCTION public.fn_guard_academic_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_teacher_id uuid;
    v_assignment_id uuid;
    v_bimester_id uuid;
    v_is_closed boolean;
    v_assignment_active boolean;
    v_evaluation_active boolean;
BEGIN
    IF NOT public.is_admin()
       AND public.current_app_role() IS DISTINCT FROM 'docente' THEN
        RAISE EXCEPTION 'No tiene permisos para modificar información académica';
    END IF;

    IF TG_TABLE_NAME = 'evaluations' THEN
        IF TG_OP = 'UPDATE' AND (
            NEW.teacher_assignment_id IS DISTINCT FROM OLD.teacher_assignment_id
            OR NEW.school_year_id IS DISTINCT FROM OLD.school_year_id
            OR NEW.grade_id IS DISTINCT FROM OLD.grade_id
            OR NEW.section_id IS DISTINCT FROM OLD.section_id
            OR NEW.course_id IS DISTINCT FROM OLD.course_id
            OR NEW.bimester_id IS DISTINCT FROM OLD.bimester_id
        ) THEN
            RAISE EXCEPTION 'No se puede cambiar el contexto académico de una evaluación';
        END IF;

        IF NEW.category NOT IN ('Prácticas','Tareas','Participación','Exámenes','Exposiciones') THEN
            RAISE EXCEPTION 'La categoría de calificación no es válida';
        END IF;

        NEW.weight := 1;
        v_assignment_id := NEW.teacher_assignment_id;
        v_bimester_id := NEW.bimester_id;
        NEW.created_by := CASE WHEN TG_OP = 'INSERT' THEN auth.uid() ELSE OLD.created_by END;
    ELSE
        IF TG_OP = 'UPDATE' AND (
            NEW.evaluation_id IS DISTINCT FROM OLD.evaluation_id
            OR NEW.enrollment_id IS DISTINCT FROM OLD.enrollment_id
            OR NEW.school_year_id IS DISTINCT FROM OLD.school_year_id
            OR NEW.grade_id IS DISTINCT FROM OLD.grade_id
            OR NEW.section_id IS DISTINCT FROM OLD.section_id
            OR NEW.course_id IS DISTINCT FROM OLD.course_id
        ) THEN
            RAISE EXCEPTION 'No se puede cambiar la relación académica de una calificación';
        END IF;

        IF NEW.score < 0 OR NEW.score > 20 THEN
            RAISE EXCEPTION 'La calificación debe estar entre 0 y 20';
        END IF;

        SELECT e.teacher_assignment_id, e.bimester_id, e.active
        INTO v_assignment_id, v_bimester_id, v_evaluation_active
        FROM public.evaluations e
        WHERE e.id = NEW.evaluation_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'La evaluación indicada no existe';
        END IF;
        IF v_evaluation_active IS DISTINCT FROM true THEN
            RAISE EXCEPTION 'No se pueden registrar ni modificar notas de una evaluación inactiva';
        END IF;

        IF TG_OP = 'INSERT' THEN
            NEW.recorded_by := auth.uid();
        ELSE
            NEW.recorded_by := OLD.recorded_by;
        END IF;
        NEW.updated_at := now();
        IF NEW.recorded_by IS NULL THEN
            RAISE EXCEPTION 'No se pudo identificar al usuario que registra la nota';
        END IF;
    END IF;

    SELECT b.is_closed INTO v_is_closed
    FROM public.bimesters b
    WHERE b.id = v_bimester_id
    FOR UPDATE;

    IF v_is_closed IS NULL THEN
        RAISE EXCEPTION 'No se encontró el bimestre';
    END IF;
    IF v_is_closed THEN
        RAISE EXCEPTION 'El bimestre está cerrado. El administrador debe reabrirlo para editar';
    END IF;

    SELECT ta.teacher_id, ta.active
    INTO v_teacher_id, v_assignment_active
    FROM public.teacher_assignments ta
    WHERE ta.id = v_assignment_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe la asignación docente indicada';
    END IF;

    IF NOT public.is_admin() THEN
        IF v_assignment_active IS DISTINCT FROM true THEN
            RAISE EXCEPTION 'La asignación docente está inactiva';
        END IF;
        IF v_teacher_id IS DISTINCT FROM public.current_teacher_id() THEN
            RAISE EXCEPTION 'El docente no tiene asignado este curso y sección';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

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
    v_evaluation_count integer;
    v_graded_count integer;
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

    SELECT COUNT(ev.id), COUNT(sg.score), ROUND(AVG(sg.score), 2)
    INTO v_evaluation_count, v_graded_count, v_average
    FROM public.evaluations ev
    LEFT JOIN public.student_grades sg
      ON sg.evaluation_id = ev.id
     AND sg.enrollment_id = p_enrollment_id
    WHERE ev.school_year_id = v_school_year_id
      AND ev.grade_id = v_grade_id
      AND ev.section_id = v_section_id
      AND ev.course_id = p_course_id
      AND ev.bimester_id = p_bimester_id
      AND ev.active = true;

    IF v_evaluation_count > 0 AND v_graded_count = v_evaluation_count THEN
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
      p_course_id, p_bimester_id, v_average, v_evaluation_count, v_status,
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
      WHERE ta.school_year_id = v_school_year_id
        AND ta.active = true
        AND NOT EXISTS (
          SELECT 1 FROM public.evaluations ev
          WHERE ev.teacher_assignment_id = ta.id
            AND ev.bimester_id = p_bimester_id
            AND ev.active = true
        )
    ) THEN
      RAISE EXCEPTION 'No se puede cerrar: cada curso asignado debe tener al menos una calificación registrada';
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
        AND sg.id IS NULL
    ) THEN
      RAISE EXCEPTION 'No se puede cerrar: existen alumnos activos con calificaciones pendientes';
    END IF;

    UPDATE public.bimesters
    SET is_closed = true, closed_at = now(), closed_by = v_user_id
    WHERE id = p_bimester_id;

    INSERT INTO public.bimester_status_logs (bimester_id, action, reason, performed_by)
    VALUES (p_bimester_id, 'cerrado', trim(p_reason), v_user_id);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.fn_guard_academic_changes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_guard_academic_changes() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_recalculate_bimester_average(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_recalculate_bimester_average(uuid,uuid,uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_close_bimester(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_close_bimester(uuid,text) TO authenticated;
