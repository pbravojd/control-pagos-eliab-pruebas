-- Every active competency in an assigned course must be weighted before a bimester can close.
CREATE OR REPLACE FUNCTION public.fn_close_bimester(p_bimester_id uuid,p_reason text)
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

  SELECT b.school_year_id,b.is_closed INTO v_school_year_id,v_is_closed
  FROM public.bimesters b WHERE b.id=p_bimester_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe el bimestre indicado'; END IF;
  IF v_is_closed THEN RAISE EXCEPTION 'El bimestre ya está cerrado'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.teacher_assignments ta
    WHERE ta.school_year_id=v_school_year_id AND ta.active=true
      AND (
        COALESCE((
          SELECT SUM(w.weight) FROM public.course_competency_weights w
          WHERE w.school_year_id=v_school_year_id AND w.bimester_id=p_bimester_id AND w.course_id=ta.course_id
        ),0) <> 100
        OR NOT EXISTS (
          SELECT 1 FROM public.course_competencies cc
          WHERE cc.course_id=ta.course_id AND cc.active=true
        )
        OR EXISTS (
          SELECT 1 FROM public.course_competencies cc
          WHERE cc.course_id=ta.course_id AND cc.active=true
            AND NOT EXISTS (
              SELECT 1 FROM public.course_competency_weights w
              WHERE w.school_year_id=v_school_year_id AND w.bimester_id=p_bimester_id
                AND w.course_id=ta.course_id AND w.competency_id=cc.id
            )
        )
      )
  ) THEN
    RAISE EXCEPTION 'No se puede cerrar: todas las competencias activas de cada curso deben tener ponderación y sumar exactamente 100%%.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.teacher_assignments ta
    JOIN public.course_competency_weights w
      ON w.school_year_id=ta.school_year_id AND w.bimester_id=p_bimester_id AND w.course_id=ta.course_id
    WHERE ta.school_year_id=v_school_year_id AND ta.active=true
      AND NOT EXISTS (
        SELECT 1 FROM public.evaluations ev
        WHERE ev.teacher_assignment_id=ta.id AND ev.bimester_id=p_bimester_id
          AND ev.competency_id=w.competency_id AND ev.active=true
      )
  ) THEN
    RAISE EXCEPTION 'No se puede cerrar: cada competencia ponderada debe tener al menos una evaluación.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.teacher_assignments ta
    JOIN public.enrollments en
      ON en.school_year_id=ta.school_year_id AND en.grade_id=ta.grade_id
      AND en.section_id=ta.section_id AND en.status='activo'
    JOIN public.evaluations ev
      ON ev.teacher_assignment_id=ta.id AND ev.bimester_id=p_bimester_id AND ev.active=true
    LEFT JOIN public.student_grades sg
      ON sg.evaluation_id=ev.id AND sg.enrollment_id=en.id
    WHERE ta.school_year_id=v_school_year_id AND ta.active=true
      AND (ev.competency_id IS NULL OR sg.id IS NULL)
  ) THEN
    RAISE EXCEPTION 'No se puede cerrar: existen evaluaciones sin competencia o alumnos con calificaciones pendientes.';
  END IF;

  UPDATE public.bimesters SET is_closed=true,closed_at=now(),closed_by=v_user_id WHERE id=p_bimester_id;
  INSERT INTO public.bimester_status_logs(bimester_id,action,reason,performed_by)
  VALUES(p_bimester_id,'cerrado',trim(p_reason),v_user_id);
END;
$function$;
GRANT EXECUTE ON FUNCTION public.fn_close_bimester(uuid,text) TO authenticated;
