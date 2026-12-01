-- Additive conduct catalog and catalog-backed incident registration.
-- Existing conduct scores and incident rows are preserved.

CREATE TABLE IF NOT EXISTS public.conduct_incident_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  category text NOT NULL CHECK (category IN ('Leve','Moderada','Grave','Muy Grave')),
  title text NOT NULL CHECK (length(trim(title)) > 0),
  description text,
  points_deducted numeric(5,2) NOT NULL CHECK (points_deducted > 0 AND points_deducted <= 20),
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  updated_by uuid REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conduct_incident_types_code_format CHECK (code ~ '^[A-Z0-9_]+$')
);

ALTER TABLE public.conduct_incidents
  ADD COLUMN IF NOT EXISTS incident_type_id uuid,
  ADD COLUMN IF NOT EXISTS incident_type_code text,
  ADD COLUMN IF NOT EXISTS incident_category text,
  ADD COLUMN IF NOT EXISTS incident_type_title text,
  ADD COLUMN IF NOT EXISTS incident_type_description text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_conduct_incident_type'
      AND conrelid = 'public.conduct_incidents'::regclass
  ) THEN
    ALTER TABLE public.conduct_incidents
      ADD CONSTRAINT fk_conduct_incident_type
      FOREIGN KEY (incident_type_id)
      REFERENCES public.conduct_incident_types(id)
      ON DELETE RESTRICT;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_conduct_incident_types_active_category
  ON public.conduct_incident_types(active, category);
CREATE INDEX IF NOT EXISTS idx_conduct_incidents_type_id
  ON public.conduct_incidents(incident_type_id);

ALTER TABLE public.conduct_incident_types ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS conduct_incident_types_select_policy
  ON public.conduct_incident_types;
CREATE POLICY conduct_incident_types_select_policy
  ON public.conduct_incident_types
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR (
      public.current_app_role() = 'docente'
      AND active = true
    )
  );

REVOKE INSERT, UPDATE, DELETE, TRUNCATE
  ON TABLE public.conduct_incident_types
  FROM anon, authenticated;
GRANT SELECT ON TABLE public.conduct_incident_types TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_save_conduct_incident_type(
  p_id uuid,
  p_code text,
  p_category text,
  p_title text,
  p_description text,
  p_points_deducted numeric,
  p_active boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing public.conduct_incident_types%ROWTYPE;
  v_id uuid;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede gestionar el catálogo de incidencias.';
  END IF;
  IF p_code IS NULL OR trim(p_code) !~ '^[A-Z0-9_]+$' THEN
    RAISE EXCEPTION 'El código debe contener solo mayúsculas, números y guion bajo.';
  END IF;
  IF p_category NOT IN ('Leve','Moderada','Grave','Muy Grave') THEN
    RAISE EXCEPTION 'La categoría de incidencia no es válida.';
  END IF;
  IF p_title IS NULL OR length(trim(p_title)) = 0 THEN
    RAISE EXCEPTION 'El título de la incidencia es obligatorio.';
  END IF;
  IF p_points_deducted IS NULL OR p_points_deducted <= 0 OR p_points_deducted > 20 THEN
    RAISE EXCEPTION 'El descuento debe ser mayor que 0 y no superar 20 puntos.';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.conduct_incident_types (
      code, category, title, description, points_deducted,
      active, created_by, updated_by
    )
    VALUES (
      trim(p_code), p_category, trim(p_title), nullif(trim(p_description), ''),
      p_points_deducted, coalesce(p_active, true), v_user_id, v_user_id
    )
    RETURNING id INTO v_id;

    INSERT INTO public.audit_logs (
      entity_table, entity_id, action, old_values, new_values, reason, performed_by
    )
    VALUES (
      'conduct_incident_types', v_id, 'INSERT', NULL,
      jsonb_build_object(
        'code', trim(p_code), 'category', p_category, 'title', trim(p_title),
        'description', nullif(trim(p_description), ''),
        'points_deducted', p_points_deducted, 'active', coalesce(p_active, true)
      ),
      'Creación de tipo de incidencia de conducta', v_user_id
    );
  ELSE
    SELECT * INTO v_existing
    FROM public.conduct_incident_types
    WHERE id = p_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'El tipo de incidencia no existe.';
    END IF;
    IF trim(p_code) <> v_existing.code THEN
      RAISE EXCEPTION 'El código de un tipo de incidencia no se puede modificar.';
    END IF;

    UPDATE public.conduct_incident_types
    SET category = p_category,
        title = trim(p_title),
        description = nullif(trim(p_description), ''),
        points_deducted = p_points_deducted,
        active = coalesce(p_active, false),
        updated_by = v_user_id,
        updated_at = now()
    WHERE id = p_id
    RETURNING id INTO v_id;

    INSERT INTO public.audit_logs (
      entity_table, entity_id, action, old_values, new_values, reason, performed_by
    )
    VALUES (
      'conduct_incident_types', v_id, 'UPDATE',
      jsonb_build_object(
        'category', v_existing.category, 'title', v_existing.title,
        'description', v_existing.description,
        'points_deducted', v_existing.points_deducted, 'active', v_existing.active
      ),
      jsonb_build_object(
        'category', p_category, 'title', trim(p_title),
        'description', nullif(trim(p_description), ''),
        'points_deducted', p_points_deducted, 'active', coalesce(p_active, false)
      ),
      'Actualización de tipo de incidencia de conducta', v_user_id
    );
  END IF;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_register_conduct_incident_from_type(
  p_enrollment_id uuid,
  p_bimester_id uuid,
  p_incident_date date,
  p_incident_type_id uuid,
  p_description text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_enrollment public.enrollments%ROWTYPE;
  v_bimester public.bimesters%ROWTYPE;
  v_type public.conduct_incident_types%ROWTYPE;
  v_available numeric(5,2);
  v_incident_id uuid;
BEGIN
  IF v_user_id IS NULL OR NOT (
    public.is_admin() OR public.current_app_role() = 'docente'
  ) THEN
    RAISE EXCEPTION 'No tienes permiso para registrar incidencias.';
  END IF;
  IF p_enrollment_id IS NULL OR p_bimester_id IS NULL
     OR p_incident_date IS NULL OR p_incident_type_id IS NULL THEN
    RAISE EXCEPTION 'Faltan datos obligatorios para registrar la incidencia.';
  END IF;
  IF p_description IS NULL OR length(trim(p_description)) = 0 THEN
    RAISE EXCEPTION 'Debes ingresar la descripción de la incidencia.';
  END IF;

  SELECT * INTO v_enrollment
  FROM public.enrollments
  WHERE id = p_enrollment_id
  FOR UPDATE;
  IF NOT FOUND OR v_enrollment.status <> 'activo' THEN
    RAISE EXCEPTION 'La matrícula no existe o no está activa.';
  END IF;

  SELECT * INTO v_bimester
  FROM public.bimesters
  WHERE id = p_bimester_id
    AND school_year_id = v_enrollment.school_year_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El bimestre no corresponde al año escolar de la matrícula.';
  END IF;
  IF v_bimester.is_closed THEN
    RAISE EXCEPTION 'No se pueden registrar incidencias en un bimestre cerrado.';
  END IF;
  IF p_incident_date < v_bimester.start_date
     OR p_incident_date > v_bimester.end_date THEN
    RAISE EXCEPTION 'La fecha no pertenece al bimestre seleccionado.';
  END IF;

  IF NOT public.is_admin() AND NOT EXISTS (
    SELECT 1
    FROM public.teacher_assignments ta
    WHERE ta.teacher_id = public.current_teacher_id()
      AND ta.school_year_id = v_enrollment.school_year_id
      AND ta.grade_id = v_enrollment.grade_id
      AND ta.section_id = v_enrollment.section_id
      AND ta.active = true
  ) THEN
    RAISE EXCEPTION 'No tienes asignada esta sección.';
  END IF;

  SELECT * INTO v_type
  FROM public.conduct_incident_types
  WHERE id = p_incident_type_id
    AND active = true
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El tipo de incidencia no existe o está inactivo.';
  END IF;

  INSERT INTO public.conduct_scores (
    enrollment_id, student_id, school_year_id,
    grade_id, section_id, bimester_id
  )
  VALUES (
    v_enrollment.id, v_enrollment.student_id, v_enrollment.school_year_id,
    v_enrollment.grade_id, v_enrollment.section_id, p_bimester_id
  )
  ON CONFLICT (enrollment_id, bimester_id) DO NOTHING;

  PERFORM 1
  FROM public.conduct_scores
  WHERE enrollment_id = p_enrollment_id
    AND bimester_id = p_bimester_id
  FOR UPDATE;

  SELECT GREATEST(0, 20 - COALESCE(SUM(ci.points_deducted), 0))
  INTO v_available
  FROM public.conduct_incidents ci
  WHERE ci.enrollment_id = p_enrollment_id
    AND ci.bimester_id = p_bimester_id
    AND ci.status = 'activa';

  IF v_type.points_deducted > v_available THEN
    RAISE EXCEPTION 'El descuento supera los puntos disponibles (%).', v_available;
  END IF;

  INSERT INTO public.conduct_incidents (
    enrollment_id, student_id, school_year_id,
    grade_id, section_id, bimester_id,
    incident_date, description, points_deducted, created_by,
    incident_type_id, incident_type_code, incident_category,
    incident_type_title, incident_type_description
  )
  VALUES (
    v_enrollment.id, v_enrollment.student_id, v_enrollment.school_year_id,
    v_enrollment.grade_id, v_enrollment.section_id, p_bimester_id,
    p_incident_date, trim(p_description), v_type.points_deducted, v_user_id,
    v_type.id, v_type.code, v_type.category,
    v_type.title, v_type.description
  )
  RETURNING id INTO v_incident_id;

  UPDATE public.conduct_scores cs
  SET current_points = GREATEST(
    0,
    20 - COALESCE((
      SELECT SUM(ci.points_deducted)
      FROM public.conduct_incidents ci
      WHERE ci.enrollment_id = p_enrollment_id
        AND ci.bimester_id = p_bimester_id
        AND ci.status = 'activa'
    ), 0)
  ),
  updated_at = now()
  WHERE cs.enrollment_id = p_enrollment_id
    AND cs.bimester_id = p_bimester_id;

  INSERT INTO public.audit_logs (
    entity_table, entity_id, action, old_values, new_values, reason, performed_by
  )
  VALUES (
    'conduct_incidents', v_incident_id, 'INSERT', NULL,
    jsonb_build_object(
      'enrollment_id', p_enrollment_id, 'bimester_id', p_bimester_id,
      'incident_date', p_incident_date, 'incident_type_id', v_type.id,
      'incident_type_code', v_type.code, 'incident_category', v_type.category,
      'incident_type_title', v_type.title, 'points_deducted', v_type.points_deducted,
      'description', trim(p_description)
    ),
    'Registro de incidencia desde el catálogo institucional', v_user_id
  );
  RETURN v_incident_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.fn_register_conduct_incident(uuid, uuid, date, text, numeric)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_save_conduct_incident_type(uuid, text, text, text, text, numeric, boolean)
  FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.fn_register_conduct_incident_from_type(uuid, uuid, date, uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_save_conduct_incident_type(uuid, text, text, text, text, numeric, boolean)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_register_conduct_incident_from_type(uuid, uuid, date, uuid, text)
  TO authenticated;
