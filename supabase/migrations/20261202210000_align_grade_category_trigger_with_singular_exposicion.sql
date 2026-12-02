create or replace function public.fn_guard_academic_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_teacher_id uuid;
    v_assignment_id uuid;
    v_bimester_id uuid;
    v_is_closed boolean;
    v_assignment_active boolean;
    v_evaluation_active boolean;
begin
    if not public.is_admin()
       and public.current_app_role() is distinct from 'docente' then
        raise exception 'No tiene permisos para modificar información académica';
    end if;

    if tg_table_name = 'evaluations' then
        if tg_op = 'UPDATE' and (
            new.teacher_assignment_id is distinct from old.teacher_assignment_id
            or new.school_year_id is distinct from old.school_year_id
            or new.grade_id is distinct from old.grade_id
            or new.section_id is distinct from old.section_id
            or new.course_id is distinct from old.course_id
            or new.bimester_id is distinct from old.bimester_id
        ) then
            raise exception 'No se puede cambiar el contexto académico de una evaluación';
        end if;

        if new.category not in ('Prácticas','Tareas','Participación','Exámenes','Exposición') then
            raise exception 'La categoría de calificación no es válida';
        end if;

        new.weight := 1;
        v_assignment_id := new.teacher_assignment_id;
        v_bimester_id := new.bimester_id;
        new.created_by := case when tg_op = 'INSERT' then auth.uid() else old.created_by end;
    else
        if tg_op = 'UPDATE' and (
            new.evaluation_id is distinct from old.evaluation_id
            or new.enrollment_id is distinct from old.enrollment_id
            or new.school_year_id is distinct from old.school_year_id
            or new.grade_id is distinct from old.grade_id
            or new.section_id is distinct from old.section_id
            or new.course_id is distinct from old.course_id
        ) then
            raise exception 'No se puede cambiar la relación académica de una calificación';
        end if;

        if new.score < 0 or new.score > 20 then
            raise exception 'La calificación debe estar entre 0 y 20';
        end if;

        select e.teacher_assignment_id, e.bimester_id, e.active
        into v_assignment_id, v_bimester_id, v_evaluation_active
        from public.evaluations e
        where e.id = new.evaluation_id;

        if not found then
            raise exception 'La evaluación indicada no existe';
        end if;
        if v_evaluation_active is distinct from true then
            raise exception 'No se pueden registrar ni modificar notas de una evaluación inactiva';
        end if;

        if tg_op = 'INSERT' then
            new.recorded_by := auth.uid();
        else
            new.recorded_by := old.recorded_by;
        end if;
        new.updated_at := now();
        if new.recorded_by is null then
            raise exception 'No se pudo identificar al usuario que registra la nota';
        end if;
    end if;

    select b.is_closed into v_is_closed
    from public.bimesters b
    where b.id = v_bimester_id
    for update;

    if v_is_closed is null then
        raise exception 'No se encontró el bimestre';
    end if;
    if v_is_closed then
        raise exception 'El bimestre está cerrado. El administrador debe reabrirlo para editar';
    end if;

    select ta.teacher_id, ta.active
    into v_teacher_id, v_assignment_active
    from public.teacher_assignments ta
    where ta.id = v_assignment_id;

    if not found then
        raise exception 'No existe la asignación docente indicada';
    end if;

    if not public.is_admin() then
        if v_assignment_active is distinct from true then
            raise exception 'La asignación docente está inactiva';
        end if;
        if v_teacher_id is distinct from public.current_teacher_id() then
            raise exception 'El docente no tiene asignado este curso y sección';
        end if;
    end if;

    return new;
end;
$function$;
