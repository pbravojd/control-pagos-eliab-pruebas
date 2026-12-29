-- Calificaciones simples: se elimina la dependencia operativa de competencias.
-- Conserva las notas y evaluaciones existentes; no modifica pagos, asistencias ni conducta.

-- Las evaluaciones nuevas ya no requieren competencia.
DROP TRIGGER IF EXISTS trg_validate_evaluation_competency ON public.evaluations;

-- El promedio del curso es el promedio aritmético de todas las evaluaciones activas.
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

-- Cierre sin configuración de competencias: exige evaluaciones y notas completas.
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
      RAISE EXCEPTION 'No se puede cerrar: cada curso asignado debe tener al menos una evaluación registrada';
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

GRANT EXECUTE ON FUNCTION public.fn_close_bimester(uuid,text) TO authenticated;
