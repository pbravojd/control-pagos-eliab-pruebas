-- Teacher access codes are permanent after creation.
-- Keep the shared setter for family codes, but forbid teacher code replacement.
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
    raise exception 'El código de acceso del docente es fijo y no se puede regenerar.';
  end if;
  select exists(select 1 from public.parents where id=p_entity_id and active=true) into v_exists;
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
