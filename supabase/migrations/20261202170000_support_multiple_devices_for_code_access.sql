create table if not exists public.teacher_access_sessions (
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, teacher_id)
);
create table if not exists public.parent_access_sessions (
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  parent_id uuid not null references public.parents(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, parent_id)
);
alter table public.teacher_access_sessions enable row level security;
alter table public.parent_access_sessions enable row level security;
revoke all on public.teacher_access_sessions from anon, authenticated;
revoke all on public.parent_access_sessions from anon, authenticated;

create or replace function public.current_teacher_id()
returns uuid language sql stable security definer set search_path = ''
as $$
  select t.id from public.teacher_access_sessions s
  join public.teachers t on t.id=s.teacher_id
  join public.user_profiles up on up.id=s.user_id
  where s.user_id=(select auth.uid()) and up.active=true and t.active=true
  union all
  select t.id from public.teachers t
  join public.user_profiles up on up.id=t.user_id
  where t.user_id=(select auth.uid()) and up.active=true and t.active=true
  limit 1;
$$;

create or replace function public.current_parent_id()
returns uuid language sql stable security definer set search_path = ''
as $$
  select p.id from public.parent_access_sessions s
  join public.parents p on p.id=s.parent_id
  join public.user_profiles up on up.id=s.user_id
  where s.user_id=(select auth.uid()) and up.active=true and p.active=true
  union all
  select p.id from public.parents p
  join public.user_profiles up on up.id=p.user_id
  where p.user_id=(select auth.uid()) and up.active=true and p.active=true
  limit 1;
$$;

create or replace function public.fn_claim_access_code(p_code text, p_expected_role text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code public.access_codes%rowtype;
  v_name text;
  v_attempts public.access_code_login_attempts%rowtype;
  v_email text;
begin
  if v_uid is null then return jsonb_build_object('ok',false,'message','No se pudo iniciar la sesión. Intenta nuevamente.'); end if;
  if p_expected_role not in ('docente','padre_de_familia') or coalesce(p_code,'') !~ '^[0-9]{8}$' then
    return jsonb_build_object('ok',false,'message','Código incorrecto o tipo de acceso no válido.');
  end if;
  if exists(select 1 from public.user_profiles up where up.id=v_uid and up.active=true) then
    return jsonb_build_object('ok',false,'message','Esta sesión ya tiene un usuario vinculado. Cierra sesión e inténtalo nuevamente.');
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
    update public.access_code_login_attempts set attempts=attempts+1,
      locked_until=case when attempts+1 >= 5 then now()+interval '15 minutes' else null end
    where user_id=v_uid;
    return jsonb_build_object('ok',false,'message','Código incorrecto. Verifica los dígitos e inténtalo nuevamente.');
  end if;
  if p_expected_role='docente' then
    select t.full_name into v_name from public.teachers t where t.id=v_code.entity_id and t.active=true;
  else
    select p.full_name into v_name from public.parents p where p.id=v_code.entity_id and p.active=true;
  end if;
  if v_name is null then return jsonb_build_object('ok',false,'message','Este acceso está deshabilitado. Contacta al administrador.'); end if;
  v_email := 'codigo-' || v_uid::text || '@login.eliab.invalid';
  insert into public.user_profiles(id,email,full_name,role,active)
  values(v_uid,v_email,v_name,p_expected_role,true)
  on conflict(id) do update set email=excluded.email,full_name=excluded.full_name,role=excluded.role,active=true,updated_at=now();
  if p_expected_role='docente' then
    insert into public.teacher_access_sessions(user_id,teacher_id) values(v_uid,v_code.entity_id) on conflict do nothing;
  else
    insert into public.parent_access_sessions(user_id,parent_id) values(v_uid,v_code.entity_id) on conflict do nothing;
  end if;
  update public.access_codes set last_used_at=now() where id=v_code.id;
  delete from public.access_code_login_attempts where user_id=v_uid;
  return jsonb_build_object('ok',true,'role',p_expected_role,'full_name',v_name);
end;
$$;

drop policy if exists parents_select_scoped on public.parents;
create policy parents_select_scoped on public.parents for select to authenticated
using (public.is_admin() or id=public.current_parent_id() or user_id=(select auth.uid()));
