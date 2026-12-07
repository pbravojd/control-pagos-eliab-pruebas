-- Perfil editable del docente y directorio de docentes por alumno para padres.
alter table public.teachers add column if not exists avatar_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('teacher-avatars', 'teacher-avatars', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
set public = true, file_size_limit = 3145728, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

create policy "teacher avatars upload self"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'teacher-avatars'
  and ((storage.foldername(name))[1] = (select public.current_teacher_id())::text or (select public.is_admin()))
);
create policy "teacher avatars delete self"
on storage.objects for delete to authenticated
using (
  bucket_id = 'teacher-avatars'
  and ((storage.foldername(name))[1] = (select public.current_teacher_id())::text or (select public.is_admin()))
);

create or replace function public.fn_teacher_get_own_profile()
returns table (id uuid, full_name text, dni text, phone text, specialty text, avatar_url text, email text)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.full_name, t.dni, t.phone, t.specialty, t.avatar_url, up.email
  from public.teachers t
  join public.user_profiles up on up.id = (select auth.uid())
  where t.id = public.current_teacher_id()
    and up.role = 'docente'
    and up.active = true
    and t.active = true
  limit 1;
$$;

create or replace function public.fn_teacher_update_own_profile(
  p_full_name text, p_phone text, p_specialty text, p_avatar_url text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_teacher_id uuid := public.current_teacher_id();
begin
  if v_teacher_id is null then raise exception 'No se encontró un perfil docente activo.'; end if;
  if length(trim(coalesce(p_full_name, ''))) < 3 then raise exception 'Ingresa nombres y apellidos válidos.'; end if;
  if p_avatar_url is not null and p_avatar_url !~ '^https?://' then raise exception 'La dirección de la foto no es válida.'; end if;
  update public.teachers
  set full_name=trim(p_full_name),
      phone=nullif(trim(coalesce(p_phone,'')),''),
      specialty=nullif(trim(coalesce(p_specialty,'')),''),
      avatar_url=nullif(trim(coalesce(p_avatar_url,'')),'')
  where id=v_teacher_id;
end;
$$;

create or replace function public.fn_parent_list_student_teachers(p_student_id uuid)
returns table (
  teacher_id uuid, teacher_name text, phone text, specialty text,
  avatar_url text, course_name text, grade_name text, section_name text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.current_app_role() <> 'padre_de_familia'
     or not exists (
       select 1 from public.student_parents sp
       where sp.student_id=p_student_id and sp.parent_id=public.current_parent_id()
     ) then
    raise exception 'No tienes permiso para consultar los docentes de este alumno.';
  end if;
  return query
  select distinct t.id, t.full_name, t.phone, t.specialty, t.avatar_url, c.name, g.name, s.name
  from public.enrollments e
  join public.teacher_assignments ta on ta.school_year_id=e.school_year_id
    and ta.grade_id=e.grade_id and ta.section_id=e.section_id and ta.active=true
  join public.teachers t on t.id=ta.teacher_id and t.active=true
  join public.courses c on c.id=ta.course_id
  join public.grades g on g.id=e.grade_id
  join public.sections s on s.id=e.section_id
  join public.school_years sy on sy.id=e.school_year_id and sy.is_active=true
  where e.student_id=p_student_id and e.status='activo'
  order by t.full_name, c.name;
end;
$$;

revoke all on function public.fn_teacher_get_own_profile() from public, anon;
revoke all on function public.fn_teacher_update_own_profile(text,text,text,text) from public, anon;
revoke all on function public.fn_parent_list_student_teachers(uuid) from public, anon;
grant execute on function public.fn_teacher_get_own_profile() to authenticated;
grant execute on function public.fn_teacher_update_own_profile(text,text,text,text) to authenticated;
grant execute on function public.fn_parent_list_student_teachers(uuid) to authenticated;
