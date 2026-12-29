-- Recuperación segura de códigos familiares y edición administrativa de perfiles.
-- El código inicial de la familia de pruebas se renovó una sola vez por separado;
-- esta migración de esquema no renueva códigos existentes al desplegarse en otros entornos.

create or replace function public.fn_admin_create_parent_with_code(
  p_full_name text, p_dni text, p_phone text, p_email text, p_address text,
  p_student_ids uuid[], p_code text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
  v_count integer;
  v_key text;
begin
  if not public.is_admin() then raise exception 'No autorizado.'; end if;
  if length(trim(coalesce(p_full_name,''))) < 3
     or coalesce(p_code,'') !~ '^[0-9]{6}$'
     or coalesce(cardinality(p_student_ids),0) < 1 then
    raise exception 'Completa el nombre, selecciona al menos un alumno y genera un código válido de 6 dígitos.';
  end if;
  select count(*) into v_count
  from public.students s
  where s.id = any(p_student_ids) and s.active = true;
  if v_count <> cardinality(p_student_ids) then
    raise exception 'Uno o más alumnos no existen o están inactivos.';
  end if;
  if exists (
    select 1 from public.access_codes ac
    where ac.active = true and ac.code_hash = extensions.crypt(p_code, ac.code_hash)
  ) then raise exception 'Ese código ya está asignado. Genera otro.'; end if;
  select decrypted_secret into v_key
  from vault.decrypted_secrets
  where name = 'teacher_access_code_encryption_key';
  if v_key is null then raise exception 'No está disponible la clave de cifrado.'; end if;

  insert into public.parents(user_id,dni,full_name,phone,email,address,active)
  values(null,nullif(trim(coalesce(p_dni,'')),''),trim(p_full_name),
    nullif(trim(coalesce(p_phone,'')),''),nullif(trim(coalesce(p_email,'')),''),nullif(trim(coalesce(p_address,'')),''),true)
  returning id into v_id;

  insert into public.student_parents(student_id,parent_id,relationship,is_financial_responsible)
  select unnest(p_student_ids),v_id,'Apoderado',true;

  insert into public.access_codes(entity_type,entity_id,code_hash,code_suffix,created_by,code_ciphertext)
  values('padre_de_familia',v_id,extensions.crypt(p_code,extensions.gen_salt('bf',12)),
    right(p_code,2),(select auth.uid()),extensions.pgp_sym_encrypt(p_code,v_key));
  return v_id;
end;
$function$;

create or replace function public.fn_admin_get_parent_access_code(p_parent_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_key text;
  v_cipher bytea;
begin
  if not public.is_admin() then raise exception 'No autorizado.'; end if;
  select ac.code_ciphertext into v_cipher
  from public.access_codes ac
  join public.parents p on p.id=ac.entity_id
  where ac.entity_type='padre_de_familia'
    and ac.entity_id=p_parent_id and ac.active=true and p.active=true;
  if v_cipher is null then raise exception 'No hay un código recuperable para esta familia.'; end if;
  select decrypted_secret into v_key
  from vault.decrypted_secrets where name='teacher_access_code_encryption_key';
  if v_key is null then raise exception 'No está disponible la clave de cifrado.'; end if;
  return extensions.pgp_sym_decrypt(v_cipher,v_key);
end;
$function$;

create or replace function public.fn_admin_update_parent_profile(
  p_parent_id uuid, p_full_name text, p_dni text, p_phone text, p_email text, p_address text
) returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not public.is_admin() then raise exception 'No autorizado.'; end if;
  if length(trim(coalesce(p_full_name,''))) < 3 then raise exception 'Ingresa nombres y apellidos válidos.'; end if;
  update public.parents
  set full_name=trim(p_full_name),
      dni=nullif(trim(coalesce(p_dni,'')),''),
      phone=nullif(trim(coalesce(p_phone,'')),''),
      email=nullif(trim(coalesce(p_email,'')),''),
      address=nullif(trim(coalesce(p_address,'')),'')
  where id=p_parent_id;
  if not found then raise exception 'No se encontró el apoderado.'; end if;
end;
$function$;

create or replace function public.fn_admin_update_teacher_profile(
  p_teacher_id uuid, p_full_name text, p_dni text, p_phone text, p_specialty text
) returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not public.is_admin() then raise exception 'No autorizado.'; end if;
  if length(trim(coalesce(p_full_name,''))) < 3 then raise exception 'Ingresa nombres y apellidos válidos.'; end if;
  update public.teachers
  set full_name=trim(p_full_name),
      dni=nullif(trim(coalesce(p_dni,'')),''),
      phone=nullif(trim(coalesce(p_phone,'')),''),
      specialty=nullif(trim(coalesce(p_specialty,'')),'')
  where id=p_teacher_id;
  if not found then raise exception 'No se encontró al docente.'; end if;
end;
$function$;

revoke all on function public.fn_admin_create_parent_with_code(text,text,text,text,text,uuid[],text) from public, anon;
grant execute on function public.fn_admin_create_parent_with_code(text,text,text,text,text,uuid[],text) to authenticated;
revoke all on function public.fn_admin_get_parent_access_code(uuid) from public, anon;
grant execute on function public.fn_admin_get_parent_access_code(uuid) to authenticated;
revoke all on function public.fn_admin_update_parent_profile(uuid,text,text,text,text,text) from public, anon;
grant execute on function public.fn_admin_update_parent_profile(uuid,text,text,text,text,text) to authenticated;
revoke all on function public.fn_admin_update_teacher_profile(uuid,text,text,text,text) from public, anon;
grant execute on function public.fn_admin_update_teacher_profile(uuid,text,text,text,text) to authenticated;
