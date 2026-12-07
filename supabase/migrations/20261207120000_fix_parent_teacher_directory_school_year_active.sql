-- Corrige el filtro del año escolar en el directorio de docentes para padres.
-- La tabla school_years utiliza la columna "active", no "is_active".
create or replace function public.fn_parent_list_student_teachers(p_student_id uuid)
returns table (
  teacher_id uuid,
  teacher_name text,
  phone text,
  specialty text,
  avatar_url text,
  course_name text,
  grade_name text,
  section_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.current_app_role() <> 'padre_de_familia'
     or not exists (
       select 1
       from public.student_parents sp
       where sp.student_id = p_student_id
         and sp.parent_id = public.current_parent_id()
     ) then
    raise exception 'No tienes permiso para consultar los docentes de este alumno.';
  end if;

  return query
  select distinct
    t.id,
    t.full_name,
    t.phone,
    t.specialty,
    t.avatar_url,
    c.name,
    g.name,
    s.name
  from public.enrollments e
  join public.teacher_assignments ta
    on ta.school_year_id = e.school_year_id
   and ta.grade_id = e.grade_id
   and ta.section_id = e.section_id
   and ta.active = true
  join public.teachers t
    on t.id = ta.teacher_id
   and t.active = true
  join public.courses c on c.id = ta.course_id
  join public.grades g on g.id = e.grade_id
  join public.sections s on s.id = e.section_id
  join public.school_years sy
    on sy.id = e.school_year_id
   and sy.active = true
  where e.student_id = p_student_id
    and e.status = 'activo'
  order by t.full_name, c.name;
end;
$$;

revoke all on function public.fn_parent_list_student_teachers(uuid) from public, anon;
grant execute on function public.fn_parent_list_student_teachers(uuid) to authenticated;
