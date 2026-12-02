create or replace function public.fn_register_attendance(
  p_enrollment_id uuid,
  p_bimester_id uuid,
  p_attendance_date date,
  p_status text,
  p_notes text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_attendance_id uuid;
  v_existing_bimester_id uuid;
begin
  if auth.uid() is null then raise exception 'Debe iniciar sesión'; end if;
  if public.current_app_role() is distinct from 'administrador'
     and public.current_app_role() is distinct from 'docente' then
    raise exception 'No tiene permisos para registrar asistencia';
  end if;
  if p_enrollment_id is null or p_bimester_id is null or p_attendance_date is null then
    raise exception 'Faltan datos obligatorios';
  end if;
  if p_status not in ('presente','tardanza','falta','falta_justificada') then
    raise exception 'Estado de asistencia no válido';
  end if;
  perform 1 from public.enrollments en where en.id=p_enrollment_id for update;
  if not found then raise exception 'La matrícula no existe'; end if;
  if not public.is_admin() and not exists (
    select 1 from public.enrollments en
    join public.teacher_assignments ta
      on ta.school_year_id=en.school_year_id
     and ta.grade_id=en.grade_id
     and ta.section_id=en.section_id
     and ta.teacher_id=public.current_teacher_id()
     and ta.active=true
    where en.id=p_enrollment_id and en.status='activo'
  ) then raise exception 'No tienes asignada esta sección.'; end if;
  select a.id,a.bimester_id into v_attendance_id,v_existing_bimester_id
  from public.attendances a
  where a.enrollment_id=p_enrollment_id and a.attendance_date=p_attendance_date
  for update;
  if found then
    if v_existing_bimester_id <> p_bimester_id then raise exception 'El registro existente pertenece a otro bimestre'; end if;
    update public.attendances set status=p_status,notes=p_notes where id=v_attendance_id;
  else
    insert into public.attendances(
      enrollment_id,student_id,school_year_id,grade_id,section_id,bimester_id,
      attendance_date,status,notes,recorded_by
    )
    select en.id,en.student_id,en.school_year_id,en.grade_id,en.section_id,p_bimester_id,
      p_attendance_date,p_status,p_notes,auth.uid()
    from public.enrollments en where en.id=p_enrollment_id
    returning id into v_attendance_id;
  end if;
  return v_attendance_id;
end;
$$;

revoke execute on function public.fn_recalculate_bimester_average(uuid,uuid,uuid) from authenticated;
