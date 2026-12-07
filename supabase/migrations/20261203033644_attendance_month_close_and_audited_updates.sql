CREATE TABLE IF NOT EXISTS public.attendance_month_closures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_year_id uuid NOT NULL REFERENCES public.school_years(id) ON DELETE RESTRICT,
  month smallint NOT NULL CHECK (month BETWEEN 1 AND 12),
  is_closed boolean NOT NULL DEFAULT false,
  closed_at timestamptz,
  closed_by uuid,
  reopened_at timestamptz,
  reopened_by uuid,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_month_closures_year_month_unique UNIQUE (school_year_id, month)
);

ALTER TABLE public.attendance_month_closures ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS attendance_month_closures_select_staff ON public.attendance_month_closures;
CREATE POLICY attendance_month_closures_select_staff
ON public.attendance_month_closures
FOR SELECT TO authenticated
USING (public.current_app_role() IN ('administrador','docente'));

CREATE OR REPLACE FUNCTION public.fn_set_attendance_month_status(
  p_school_year_id uuid,
  p_month integer,
  p_action text,
  p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_id uuid;
  v_old jsonb;
  v_new jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede cerrar o reabrir el mes';
  END IF;
  IF p_school_year_id IS NULL OR p_month NOT BETWEEN 1 AND 12 THEN
    RAISE EXCEPTION 'Año escolar o mes no válido';
  END IF;
  IF p_action NOT IN ('close','reopen') THEN
    RAISE EXCEPTION 'Acción no válida';
  END IF;
  IF p_reason IS NULL OR length(trim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Debe indicar el motivo';
  END IF;

  IF p_action = 'close' THEN
    INSERT INTO public.attendance_month_closures(
      school_year_id,month,is_closed,closed_at,closed_by,reason,updated_at
    )
    VALUES(p_school_year_id,p_month,true,now(),auth.uid(),trim(p_reason),now())
    ON CONFLICT(school_year_id,month) DO UPDATE
      SET is_closed=true,closed_at=now(),closed_by=auth.uid(),
          reason=trim(p_reason),updated_at=now()
    RETURNING id INTO v_id;
    v_new := jsonb_build_object('school_year_id',p_school_year_id,'month',p_month,'is_closed',true,'reason',trim(p_reason));
    INSERT INTO public.audit_logs(entity_table,entity_id,action,new_values,reason,performed_by)
    VALUES('attendance_month_closures',v_id,'cerrar_mes_asistencia',v_new,trim(p_reason),auth.uid());
  ELSE
    SELECT id,to_jsonb(c) INTO v_id,v_old
    FROM public.attendance_month_closures c
    WHERE school_year_id=p_school_year_id AND month=p_month AND is_closed=true
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'El mes no está cerrado'; END IF;
    UPDATE public.attendance_month_closures
    SET is_closed=false,reopened_at=now(),reopened_by=auth.uid(),
        reason=trim(p_reason),updated_at=now()
    WHERE id=v_id;
    v_new := jsonb_build_object('school_year_id',p_school_year_id,'month',p_month,'is_closed',false,'reason',trim(p_reason));
    INSERT INTO public.audit_logs(entity_table,entity_id,action,old_values,new_values,reason,performed_by)
    VALUES('attendance_month_closures',v_id,'reabrir_mes_asistencia',v_old,v_new,trim(p_reason),auth.uid());
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_register_attendance(
  p_enrollment_id uuid,
  p_bimester_id uuid,
  p_attendance_date date,
  p_status text,
  p_notes text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_attendance_id uuid;
  v_existing_bimester_id uuid;
  v_old_status text;
  v_old_notes text;
  v_enrollment public.enrollments%rowtype;
  v_bimester public.bimesters%rowtype;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Debe iniciar sesión'; END IF;
  IF public.current_app_role() IS DISTINCT FROM 'administrador'
     AND public.current_app_role() IS DISTINCT FROM 'docente' THEN
    RAISE EXCEPTION 'No tiene permisos para registrar asistencia';
  END IF;
  IF p_enrollment_id IS NULL OR p_bimester_id IS NULL OR p_attendance_date IS NULL THEN
    RAISE EXCEPTION 'Faltan datos obligatorios';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('presente','tardanza','falta','falta_justificada') THEN
    RAISE EXCEPTION 'Estado de asistencia no válido';
  END IF;

  SELECT * INTO v_enrollment
  FROM public.enrollments en
  WHERE en.id=p_enrollment_id
  FOR UPDATE;
  IF NOT FOUND OR v_enrollment.status <> 'activo' THEN
    RAISE EXCEPTION 'La matrícula no existe o no está activa';
  END IF;

  SELECT * INTO v_bimester
  FROM public.bimesters b
  WHERE b.id=p_bimester_id AND b.school_year_id=v_enrollment.school_year_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El bimestre no corresponde al año escolar de la matrícula'; END IF;
  IF v_bimester.is_closed THEN
    RAISE EXCEPTION 'No se puede registrar ni modificar asistencia en un bimestre cerrado';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.attendance_month_closures mc
    WHERE mc.school_year_id=v_enrollment.school_year_id
      AND mc.month=extract(month from p_attendance_date)::integer
      AND mc.is_closed=true
  ) THEN
    RAISE EXCEPTION 'El mes está cerrado por administración. No se puede registrar ni modificar asistencia.';
  END IF;
  IF p_attendance_date < v_bimester.start_date OR p_attendance_date > v_bimester.end_date THEN
    RAISE EXCEPTION 'La fecha no pertenece al bimestre seleccionado';
  END IF;
  IF NOT public.is_admin() AND NOT EXISTS (
    SELECT 1 FROM public.teacher_assignments ta
    WHERE ta.school_year_id=v_enrollment.school_year_id
      AND ta.grade_id=v_enrollment.grade_id
      AND ta.section_id=v_enrollment.section_id
      AND ta.teacher_id=public.current_teacher_id()
      AND ta.active=true
  ) THEN
    RAISE EXCEPTION 'No tienes asignada esta sección.';
  END IF;

  SELECT a.id,a.bimester_id,a.status,a.notes
  INTO v_attendance_id,v_existing_bimester_id,v_old_status,v_old_notes
  FROM public.attendances a
  WHERE a.enrollment_id=p_enrollment_id AND a.attendance_date=p_attendance_date
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing_bimester_id <> p_bimester_id THEN
      RAISE EXCEPTION 'El registro existente pertenece a otro bimestre';
    END IF;
    IF v_old_status IS DISTINCT FROM p_status OR v_old_notes IS DISTINCT FROM p_notes THEN
      UPDATE public.attendances SET status=p_status,notes=p_notes WHERE id=v_attendance_id;
      INSERT INTO public.audit_logs(entity_table,entity_id,action,old_values,new_values,performed_by)
      VALUES(
        'attendances',v_attendance_id,'modificar_asistencia',
        jsonb_build_object('status',v_old_status,'notes',v_old_notes),
        jsonb_build_object('status',p_status,'notes',p_notes),auth.uid()
      );
    END IF;
  ELSE
    INSERT INTO public.attendances(
      enrollment_id,student_id,school_year_id,grade_id,section_id,bimester_id,
      attendance_date,status,notes,recorded_by
    )
    VALUES(
      v_enrollment.id,v_enrollment.student_id,v_enrollment.school_year_id,
      v_enrollment.grade_id,v_enrollment.section_id,p_bimester_id,
      p_attendance_date,p_status,p_notes,auth.uid()
    )
    RETURNING id INTO v_attendance_id;
    INSERT INTO public.audit_logs(entity_table,entity_id,action,new_values,performed_by)
    VALUES(
      'attendances',v_attendance_id,'registrar_asistencia',
      jsonb_build_object('enrollment_id',p_enrollment_id,'attendance_date',p_attendance_date,'status',p_status,'notes',p_notes),
      auth.uid()
    );
  END IF;
  RETURN v_attendance_id;
END;
$function$;
