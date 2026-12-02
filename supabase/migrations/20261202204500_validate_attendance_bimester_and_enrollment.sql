create or replace function public.fn_register_attendance(
  p_enrollment_id uuid,
  p_bimester_id uuid,
  p_attendance_date date,
  p_status text,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_attendance_id uuid;
  v_existing_bimester_id uuid;
  v_enrollment public.enrollments%rowtype;
  v_bimester public.bimesters%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Debe iniciar sesión';
  end if;

  if public.current_app_role() is distinct from 'administrador'
     and public.current_app_role() is distinct from 'docente' then
    raise exception 'No tiene permisos para registrar asistencia';
  end if;

  if p_enrollment_id is null or p_bimester_id is null or p_attendance_date is null then
    raise exception 'Faltan datos obligatorios';
  end if;

  if p_status is null or p_status not in ('presente','tardanza','falta','falta_justificada') then
    raise exception 'Estado de asistencia no válido';
  end if;

  select *
  into v_enrollment
  from public.enrollments en
  where en.id = p_enrollment_id
  for update;

  if not found or v_enrollment.status <> 'activo' then
    raise exception 'La matrícula no existe o no está activa';
  end if;

  select *
  into v_bimester
  from public.bimesters b
  where b.id = p_bimester_id
    and b.school_year_id = v_enrollment.school_year_id
  for update;

  if not found then
    raise exception 'El bimestre no corresponde al año escolar de la matrícula';
  end if;

  if v_bimester.is_closed then
    raise exception 'No se puede registrar ni modificar asistencia en un bimestre cerrado';
  end if;

  if p_attendance_date < v_bimester.start_date
     or p_attendance_date > v_bimester.end_date then
    raise exception 'La fecha no pertenece al bimestre seleccionado';
  end if;

  if not public.is_admin() and not exists (
    select 1
    from public.teacher_assignments ta
    where ta.school_year_id = v_enrollment.school_year_id
      and ta.grade_id = v_enrollment.grade_id
      and ta.section_id = v_enrollment.section_id
      and ta.teacher_id = public.current_teacher_id()
      and ta.active = true
  ) then
    raise exception 'No tienes asignada esta sección.';
  end if;

  select a.id, a.bimester_id
  into v_attendance_id, v_existing_bimester_id
  from public.attendances a
  where a.enrollment_id = p_enrollment_id
    and a.attendance_date = p_attendance_date
  for update;

  if found then
    if v_existing_bimester_id <> p_bimester_id then
      raise exception 'El registro existente pertenece a otro bimestre';
    end if;

    update public.attendances
    set status = p_status, notes = p_notes
    where id = v_attendance_id;
  else
    insert into public.attendances(
      enrollment_id, student_id, school_year_id, grade_id, section_id, bimester_id,
      attendance_date, status, notes, recorded_by
    )
    values (
      v_enrollment.id, v_enrollment.student_id, v_enrollment.school_year_id,
      v_enrollment.grade_id, v_enrollment.section_id, p_bimester_id,
      p_attendance_date, p_status, p_notes, auth.uid()
    )
    returning id into v_attendance_id;
  end if;

  return v_attendance_id;
end;
$function$;
