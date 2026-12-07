alter table public.access_codes add column if not exists code_ciphertext bytea;

create or replace function public.fn_admin_create_teacher_with_code(
  p_full_name text, p_specialty text, p_phone text, p_code text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_key text;
begin
  if not public.is_admin() then raise exception 'No autorizado.'; end if;
  if length(trim(coalesce(p_full_name,''))) < 3 or p_code !~ '^[0-9]{8}$' then
    raise exception 'Completa el nombre y genera un código válido.';
  end if;
  if exists (select 1 from public.access_codes ac where ac.active=true and ac.code_hash=extensions.crypt(p_code,ac.code_hash)) then
    raise exception 'Ese código ya está asignado. Genera otro.';
  end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name='teacher_access_code_encryption_key';
  if v_key is null then raise exception 'No está configurada la clave de cifrado.'; end if;
  insert into public.teachers(user_id,full_name,specialty,phone,active)
  values(null,trim(p_full_name),nullif(trim(coalesce(p_specialty,'')),''),nullif(trim(coalesce(p_phone,'')),''),true)
  returning id into v_id;
  insert into public.access_codes(entity_type,entity_id,code_hash,code_suffix,created_by,code_ciphertext)
  values('docente',v_id,extensions.crypt(p_code,extensions.gen_salt('bf',12)),right(p_code,2),(select auth.uid()),
         extensions.pgp_sym_encrypt(p_code,v_key));
  return v_id;
end;
$$;

create or replace function public.fn_admin_get_teacher_access_code(p_teacher_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare v_key text; v_cipher bytea; v_code text;
begin
  if not public.is_admin() then raise exception 'No autorizado.'; end if;
  select ac.code_ciphertext into v_cipher
  from public.access_codes ac
  join public.teachers t on t.id=ac.entity_id
  where ac.entity_type='docente' and ac.entity_id=p_teacher_id and ac.active=true and t.active=true;
  if v_cipher is null then raise exception 'No hay un código recuperable para este docente.'; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name='teacher_access_code_encryption_key';
  if v_key is null then raise exception 'No está disponible la clave de cifrado.'; end if;
  v_code := extensions.pgp_sym_decrypt(v_cipher,v_key);
  return v_code;
end;
$$;

revoke all on function public.fn_admin_get_teacher_access_code(uuid) from public, anon;
grant execute on function public.fn_admin_get_teacher_access_code(uuid) to authenticated;
