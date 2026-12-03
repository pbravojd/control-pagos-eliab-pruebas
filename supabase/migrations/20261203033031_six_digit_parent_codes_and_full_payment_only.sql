CREATE OR REPLACE FUNCTION public.fn_admin_create_parent_with_code(
  p_full_name text, p_dni text, p_phone text, p_email text,
  p_address text, p_student_ids uuid[], p_code text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_id uuid;
  v_count integer;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'No autorizado.'; END IF;
  IF length(trim(coalesce(p_full_name,''))) < 3
     OR coalesce(p_code,'') !~ '^[0-9]{6}$'
     OR coalesce(cardinality(p_student_ids),0) < 1 THEN
    RAISE EXCEPTION 'Completa el nombre, selecciona al menos un alumno y genera un código válido de 6 dígitos.';
  END IF;
  SELECT count(*) INTO v_count
  FROM public.students s
  WHERE s.id = ANY(p_student_ids) AND s.active = true;
  IF v_count <> cardinality(p_student_ids) THEN
    RAISE EXCEPTION 'Uno o más alumnos no existen o están inactivos.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.access_codes ac
    WHERE ac.active = true
      AND ac.code_hash = extensions.crypt(p_code, ac.code_hash)
  ) THEN
    RAISE EXCEPTION 'Ese código ya está asignado. Genera otro.';
  END IF;
  INSERT INTO public.parents(user_id,dni,full_name,phone,email,address,active)
  VALUES(null,nullif(trim(coalesce(p_dni,'')),''),trim(p_full_name),
    nullif(trim(coalesce(p_phone,'')),''),nullif(trim(coalesce(p_email,'')),''),nullif(trim(coalesce(p_address,'')),''),true)
  RETURNING id INTO v_id;
  INSERT INTO public.student_parents(student_id,parent_id,relationship,is_financial_responsible)
  SELECT unnest(p_student_ids),v_id,'Apoderado',true;
  INSERT INTO public.access_codes(entity_type,entity_id,code_hash,code_suffix,created_by)
  VALUES('padre_de_familia',v_id,extensions.crypt(p_code,extensions.gen_salt('bf',12)),right(p_code,2),(select auth.uid()));
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_admin_set_access_code(
  p_entity_type text, p_entity_id uuid, p_code text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_exists boolean;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'No autorizado.'; END IF;
  IF p_entity_type <> 'padre_de_familia' OR coalesce(p_code,'') !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'El código familiar debe tener 6 dígitos.';
  END IF;
  SELECT EXISTS(
    SELECT 1 FROM public.parents WHERE id=p_entity_id AND active=true
  ) INTO v_exists;
  IF NOT v_exists THEN RAISE EXCEPTION 'El usuario no existe o está inactivo.'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.access_codes ac
    WHERE ac.active=true
      AND ac.code_hash=extensions.crypt(p_code,ac.code_hash)
      AND NOT (ac.entity_type=p_entity_type AND ac.entity_id=p_entity_id)
  ) THEN
    RAISE EXCEPTION 'Ese código ya está asignado. Genera otro.';
  END IF;
  INSERT INTO public.access_codes(entity_type,entity_id,code_hash,code_suffix,active,created_by,created_at,last_used_at)
  VALUES(p_entity_type,p_entity_id,extensions.crypt(p_code,extensions.gen_salt('bf',12)),right(p_code,2),true,(select auth.uid()),now(),null)
  ON CONFLICT(entity_type,entity_id) DO UPDATE
    SET code_hash=excluded.code_hash,code_suffix=excluded.code_suffix,active=true,
        created_by=excluded.created_by,created_at=now(),last_used_at=null;
  RETURN right(p_code,2);
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_claim_access_code(p_code text, p_expected_role text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid uuid := (select auth.uid());
  v_code public.access_codes%rowtype;
  v_name text;
  v_attempts public.access_code_login_attempts%rowtype;
  v_email text;
BEGIN
  IF v_uid IS NULL OR coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false) IS NOT TRUE THEN
    RETURN jsonb_build_object('ok',false,'message','El acceso por código requiere una sesión temporal válida.');
  END IF;
  IF p_expected_role NOT IN ('docente','padre_de_familia') THEN
    RETURN jsonb_build_object('ok',false,'message','Código incorrecto o tipo de acceso no válido.');
  END IF;
  IF (p_expected_role='docente' AND coalesce(p_code,'') !~ '^[0-9]{8}$')
     OR (p_expected_role='padre_de_familia' AND coalesce(p_code,'') !~ '^[0-9]{6}$') THEN
    RETURN jsonb_build_object('ok',false,'message','Código incorrecto. Verifica la cantidad de dígitos.');
  END IF;
  IF EXISTS(select 1 from public.user_profiles up where up.id=v_uid and up.active=true) THEN
    RETURN jsonb_build_object('ok',false,'message','Esta sesión ya tiene un usuario vinculado. Cierra sesión e inténtalo nuevamente.');
  END IF;
  INSERT INTO public.access_code_login_attempts(user_id,attempts,window_started_at,locked_until)
  VALUES(v_uid,0,now(),null) ON CONFLICT(user_id) DO NOTHING;
  SELECT * INTO v_attempts FROM public.access_code_login_attempts WHERE user_id=v_uid FOR UPDATE;
  IF v_attempts.locked_until IS NOT NULL AND v_attempts.locked_until > now() THEN
    RETURN jsonb_build_object('ok',false,'message','Demasiados intentos. Espera 15 minutos e inténtalo nuevamente.');
  END IF;
  IF v_attempts.window_started_at < now() - interval '15 minutes' THEN
    UPDATE public.access_code_login_attempts SET attempts=0,window_started_at=now(),locked_until=null WHERE user_id=v_uid;
  END IF;
  SELECT * INTO v_code FROM public.access_codes ac
  WHERE ac.active=true AND ac.entity_type=p_expected_role
    AND ac.code_hash=extensions.crypt(p_code,ac.code_hash)
  LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    UPDATE public.access_code_login_attempts SET attempts=attempts+1,
      locked_until=CASE WHEN attempts+1 >= 5 THEN now()+interval '15 minutes' ELSE null END
    WHERE user_id=v_uid;
    RETURN jsonb_build_object('ok',false,'message','Código incorrecto. Verifica los dígitos e inténtalo nuevamente.');
  END IF;
  IF p_expected_role='docente' THEN
    SELECT t.full_name INTO v_name FROM public.teachers t WHERE t.id=v_code.entity_id AND t.active=true;
  ELSE
    SELECT p.full_name INTO v_name FROM public.parents p WHERE p.id=v_code.entity_id AND p.active=true;
  END IF;
  IF v_name IS NULL THEN
    RETURN jsonb_build_object('ok',false,'message','Este acceso está deshabilitado. Contacta al administrador.');
  END IF;
  v_email := 'codigo-' || v_uid::text || '@login.eliab.invalid';
  INSERT INTO public.user_profiles(id,email,full_name,role,active)
  VALUES(v_uid,v_email,v_name,p_expected_role,true)
  ON CONFLICT(id) DO UPDATE
    SET email=excluded.email,full_name=excluded.full_name,role=excluded.role,active=true,updated_at=now();
  IF p_expected_role='docente' THEN
    INSERT INTO public.teacher_access_sessions(user_id,teacher_id)
    VALUES(v_uid,v_code.entity_id) ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO public.parent_access_sessions(user_id,parent_id)
    VALUES(v_uid,v_code.entity_id) ON CONFLICT DO NOTHING;
  END IF;
  UPDATE public.access_codes SET last_used_at=now() WHERE id=v_code.id;
  DELETE FROM public.access_code_login_attempts WHERE user_id=v_uid;
  RETURN jsonb_build_object('ok',true,'role',p_expected_role,'full_name',v_name);
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_register_payment(
  p_obligation_id uuid,
  p_amount numeric,
  p_payment_method text,
  p_payment_date date DEFAULT CURRENT_DATE,
  p_reference_number text DEFAULT NULL::text,
  p_notes text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_obligation public.student_obligations%ROWTYPE;
  v_payment_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede registrar pagos';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'El importe debe ser mayor que cero';
  END IF;
  IF p_payment_method IS NULL OR length(trim(p_payment_method)) = 0 THEN
    RAISE EXCEPTION 'Debe indicar el medio de pago';
  END IF;
  SELECT * INTO v_obligation
  FROM public.student_obligations
  WHERE id=p_obligation_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Obligación no encontrada'; END IF;
  IF v_obligation.status='exonerado' THEN RAISE EXCEPTION 'La obligación está exonerada'; END IF;
  IF v_obligation.balance_due <= 0 THEN RAISE EXCEPTION 'La obligación ya no tiene saldo pendiente'; END IF;
  IF abs(p_amount-v_obligation.balance_due) > 0.0001 THEN
    RAISE EXCEPTION 'No se permiten pagos parciales. Debe cancelar el saldo completo: %', v_obligation.balance_due;
  END IF;
  INSERT INTO public.payments (
    obligation_id,amount,payment_date,payment_method,reference_number,notes,created_by
  )
  VALUES (
    p_obligation_id,p_amount,coalesce(p_payment_date,current_date),trim(p_payment_method),
    p_reference_number,p_notes,auth.uid()
  )
  RETURNING id INTO v_payment_id;
  INSERT INTO public.audit_logs(entity_table,entity_id,action,new_values,performed_by)
  VALUES (
    'payments',v_payment_id,'registrar_pago',
    jsonb_build_object('obligation_id',p_obligation_id,'amount',p_amount,'payment_method',p_payment_method),
    auth.uid()
  );
  RETURN v_payment_id;
END;
$function$;
