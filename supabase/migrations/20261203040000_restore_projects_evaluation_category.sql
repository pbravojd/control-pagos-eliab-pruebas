ALTER TABLE public.evaluations
  DROP CONSTRAINT IF EXISTS evaluations_category_check;
ALTER TABLE public.evaluations
  ADD CONSTRAINT evaluations_category_check
  CHECK (category IN ('Prácticas','Tareas','Participación','Exámenes','Exposición','Proyectos'));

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

        IF NEW.category NOT IN ('Prácticas','Tareas','Participación','Exámenes','Exposición','Proyectos') THEN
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
