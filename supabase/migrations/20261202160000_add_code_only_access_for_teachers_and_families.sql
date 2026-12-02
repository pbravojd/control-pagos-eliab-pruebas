create table if not exists public.access_codes (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('docente','padre_de_familia')),
  entity_id uuid not null,
  code_hash text not null,
  code_suffix text not null check (code_suffix ~ '^[0-9]{2}$'),
  active boolean not null default true,
  created_by uuid references public.user_profiles(id),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  unique (entity_type, entity_id)
);
create index if not exists idx_access_codes_active_type on public.access_codes(entity_type, active);
alter table public.access_codes enable row level security;
revoke all on public.access_codes from anon, authenticated;

create table if not exists public.access_code_login_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  attempts integer not null default 0 check (attempts >= 0),
  window_started_at timestamptz not null default now(),
  locked_until timestamptz
);
alter table public.access_code_login_attempts enable row level security;
revoke all on public.access_code_login_attempts from anon, authenticated;

create or replace function public.fn_admin_set_access_code(
  p_entity_type text, p_entity_id uuid, p_code text
) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_exists boolean;
begin
  if not public.is_admin() then raise exception 'No autorizado.'; end if;
  if p_entity_type not in ('docente','padre_de_familia') or p_code !~ '^[0-9]{8}$' then
    raise exception 'Datos de código inválidos.';
  end if;
  if p_entity_type = 'docente' then
    select exists(select 1 from public.teachers where id=p_entity_id and active=true) into v_exists;
  else
    select exists(select 1 from public.parents where id=p_entity_id and active=true) into v_exists;
  end if;
  if not v_exists then raise exception 'El usuario no existe o está inactivo.'; end if;
  if exists (select 1 from public.access_codes ac
    where ac.active=true and ac.code_hash = extensions.crypt(p_code, ac.code_hash)
      and not (ac.entity_type=p_entity_type and ac.entity_id=p_entity_id)) then
    raise exception 'Ese código ya está asignado. Genera otro.';
  end if;
  insert into public.access_codes(entity_type,entity_id,code_hash,code_suffix,active,created_by,created_at,last_used_at)
  values(p_entity_type,p_entity_id,extensions.crypt(p_code,extensions.gen_salt('bf',12)),right(p_code,2),true,(select auth.uid()),now(),null)
  on conflict(entity_type,entity_id) do update
    set code_hash=excluded.code_hash, code_suffix=excluded.code_suffix, active=true,
        created_by=excluded.created_by, created_at=now(), last_used_at=null;
  return right(p_code,2);
end;
$$;

create or replace function public.fn_admin_create_teacher_with_code(
  p_full_name text, p_specialty text, p_phone text, p_code text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not public.is_admin() then raise exception 'No autorizado.'; end if;
  if length(trim(coalesce(p_full_name,''))) < 3 or p_code !~ '^[0-9]{8}$' then
    raise exception 'Completa el nombre y genera un código válido.';
  end if;
  if exists (select 1 from public.access_codes ac where ac.active=true and ac.code_hash=extensions.crypt(p_code,ac.code_hash)) then
    raise exception 'Ese código ya está asignado. Genera otro.';
  end if;
  insert into public.teachers(user_id,full_name,specialty,phone,active)
  values(null,trim(p_full_name),nullif(trim(coalesce(p_specialty,'')),''),nullif(trim(coalesce(p_phone,'')),''),true)
  returning id into v_id;
  insert into public.access_codes(entity_type,entity_id,code_hash,code_suffix,created_by)
  values('docente',v_id,extensions.crypt(p_code,extensions.gen_salt('bf',12)),right(p_code,2),(select auth.uid()));
  return v_id;
end;
$$;

create or replace function public.fn_admin_create_parent_with_code(
  p_full_name text, p_dni text, p_phone text, p_email text, p_address text,
  p_student_ids uuid[], p_code text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_count integer;
begin
  if not public.is_admin() then raise exception 'No autorizado.'; end if;
  if length(trim(coalesce(p_full_name,''))) < 3 or p_code !~ '^[0-9]{8}$'
     or coalesce(cardinality(p_student_ids),0) < 1 then
    raise exception 'Completa el nombre, selecciona al menos un alumno y genera un código válido.';
  end if;
  select count(*) into v_count from public.students s where s.id = any(p_student_ids) and s.active=true;
  if v_count <> cardinality(p_student_ids) then raise exception 'Uno o más alumnos no existen o están inactivos.'; end if;
  if exists (select 1 from public.access_codes ac where ac.active=true and ac.code_hash=extensions.crypt(p_code,ac.code_hash)) then
    raise exception 'Ese código ya está asignado. Genera otro.';
  end if;
  insert into public.parents(user_id,dni,full_name,phone,email,address,active)
  values(null,nullif(trim(coalesce(p_dni,'')),''),trim(p_full_name),nullif(trim(coalesce(p_phone,'')),''),nullif(trim(coalesce(p_email,'')),''),nullif(trim(coalesce(p_address,'')),''),true)
  returning id into v_id;
  insert into public.student_parents(student_id,parent_id,relationship,is_financial_responsible)
  select unnest(p_student_ids),v_id,'Apoderado',true;
  insert into public.access_codes(entity_type,entity_id,code_hash,code_suffix,created_by)
  values('padre_de_familia',v_id,extensions.crypt(p_code,extensions.gen_salt('bf',12)),right(p_code,2),(select auth.uid()));
  return v_id;
end;
$$;

create or replace function public.fn_claim_access_code(p_code text, p_expected_role text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code public.access_codes%rowtype;
  v_name text;
  v_attempts public.access_code_login_attempts%rowtype;
  v_email text;
begin
  if v_uid is null then return jsonb_build_object('ok',false,'message','No se pudo iniciar la sesión. Intenta nuevamente.'); end if;
  if p_expected_role not in ('docente','padre_de_familia') or p_code !~ '^[0-9]{8}$' then
    return jsonb_build_object('ok',false,'message','Código incorrecto o tipo de acceso no válido.');
  end if;
  insert into public.access_code_login_attempts(user_id,attempts,window_started_at,locked_until)
  values(v_uid,0,now(),null) on conflict(user_id) do nothing;
  select * into v_attempts from public.access_code_login_attempts where user_id=v_uid for update;
  if v_attempts.locked_until is not null and v_attempts.locked_until > now() then
    return jsonb_build_object('ok',false,'message','Demasiados intentos. Espera 15 minutos e inténtalo nuevamente.');
  end if;
  if v_attempts.window_started_at < now() - interval '15 minutes' then
    update public.access_code_login_attempts set attempts=0,window_started_at=now(),locked_until=null where user_id=v_uid;
  end if;
  select * into v_code from public.access_codes ac
  where ac.active=true and ac.entity_type=p_expected_role and ac.code_hash=extensions.crypt(p_code,ac.code_hash)
  limit 1 for update;
  if not found then
    update public.access_code_login_attempts
      set attempts=attempts+1, locked_until=case when attempts+1 >= 5 then now()+interval '15 minutes' else null end
    where user_id=v_uid;
    return jsonb_build_object('ok',false,'message','Código incorrecto. Verifica los dígitos e inténtalo nuevamente.');
  end if;
  if p_expected_role='docente' then
    select t.full_name into v_name from public.teachers t where t.id=v_code.entity_id and t.active=true;
    if v_name is null then return jsonb_build_object('ok',false,'message','Este acceso está deshabilitado. Contacta al administrador.'); end if;
    update public.teachers set user_id=v_uid where id=v_code.entity_id;
  else
    select p.full_name into v_name from public.parents p where p.id=v_code.entity_id and p.active=true;
    if v_name is null then return jsonb_build_object('ok',false,'message','Este acceso está deshabilitado. Contacta al administrador.'); end if;
    update public.parents set user_id=v_uid where id=v_code.entity_id;
  end if;
  v_email := 'codigo-' || v_uid::text || '@login.eliab.invalid';
  insert into public.user_profiles(id,email,full_name,role,active)
  values(v_uid,v_email,v_name,p_expected_role,true)
  on conflict(id) do update set email=excluded.email,full_name=excluded.full_name,role=excluded.role,active=true,updated_at=now();
  update public.access_codes set last_used_at=now() where id=v_code.id;
  delete from public.access_code_login_attempts where user_id=v_uid;
  return jsonb_build_object('ok',true,'role',p_expected_role,'full_name',v_name);
end;
$$;

revoke all on function public.fn_admin_set_access_code(text,uuid,text) from public, anon;
revoke all on function public.fn_admin_create_teacher_with_code(text,text,text,text) from public, anon;
revoke all on function public.fn_admin_create_parent_with_code(text,text,text,text,text,uuid[],text) from public, anon;
revoke all on function public.fn_claim_access_code(text,text) from public, anon;
grant execute on function public.fn_admin_set_access_code(text,uuid,text) to authenticated;
grant execute on function public.fn_admin_create_teacher_with_code(text,text,text,text) to authenticated;
grant execute on function public.fn_admin_create_parent_with_code(text,text,text,text,text,uuid[],text) to authenticated;
grant execute on function public.fn_claim_access_code(text,text) to authenticated;
