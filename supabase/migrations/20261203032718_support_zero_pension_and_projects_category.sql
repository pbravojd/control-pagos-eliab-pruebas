ALTER TABLE public.student_obligations
  DROP CONSTRAINT IF EXISTS student_obligations_amount_total_check;
ALTER TABLE public.student_obligations
  ADD CONSTRAINT student_obligations_amount_total_check CHECK (amount_total >= 0);

CREATE OR REPLACE FUNCTION public.fn_create_obligation(
    p_enrollment_id uuid,
    p_concept text,
    p_amount numeric,
    p_period_month integer DEFAULT NULL::integer,
    p_due_date date DEFAULT NULL::date
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_enrollment public.enrollments%ROWTYPE;
    v_id uuid;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Solo el administrador puede crear obligaciones';
    END IF;

    IF p_amount IS NULL OR p_amount < 0
       OR (p_amount = 0 AND p_concept <> 'pension') THEN
        RAISE EXCEPTION 'El importe debe ser mayor que cero, salvo pensiones con beca total';
    END IF;

    IF p_concept NOT IN ('matricula', 'cuota_pedagogica', 'pension') THEN
        RAISE EXCEPTION 'Concepto de pago no permitido';
    END IF;

    IF p_concept = 'pension'
       AND (p_period_month IS NULL OR p_period_month NOT BETWEEN 3 AND 12) THEN
        RAISE EXCEPTION 'La pensión debe corresponder a marzo-diciembre';
    END IF;

    IF p_concept <> 'pension' AND p_period_month IS NOT NULL THEN
        RAISE EXCEPTION 'Este concepto no admite mes de pensión';
    END IF;

    SELECT *
    INTO v_enrollment
    FROM public.enrollments
    WHERE id = p_enrollment_id
      AND status = 'activo'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe una matrícula activa';
    END IF;

    INSERT INTO public.student_obligations (
        enrollment_id, student_id, school_year_id, grade_id, section_id,
        concept, period_month, amount_total, amount_paid, status, due_date, created_by
    )
    VALUES (
        v_enrollment.id, v_enrollment.student_id, v_enrollment.school_year_id,
        v_enrollment.grade_id, v_enrollment.section_id, p_concept, p_period_month,
        p_amount, 0, CASE WHEN p_amount = 0 THEN 'pagado' ELSE 'pendiente' END,
        p_due_date, auth.uid()
    )
    RETURNING id INTO v_id;

    INSERT INTO public.audit_logs (
        entity_table, entity_id, action, new_values, performed_by
    )
    VALUES (
        'student_obligations', v_id, 'crear',
        jsonb_build_object(
            'concept', p_concept,
            'amount_total', p_amount,
            'period_month', p_period_month
        ),
        auth.uid()
    );

    RETURN v_id;
END;
$function$;

ALTER TABLE public.evaluations
  DROP CONSTRAINT IF EXISTS evaluations_category_check;
ALTER TABLE public.evaluations
  ADD CONSTRAINT evaluations_category_check
  CHECK (category IN ('Prácticas', 'Tareas', 'Exámenes', 'Exposición', 'Proyectos'));
