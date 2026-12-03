ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS pension_discount_type text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS pension_custom_amount numeric(10,2);

ALTER TABLE public.students
  DROP CONSTRAINT IF EXISTS students_pension_discount_type_check;
ALTER TABLE public.students
  ADD CONSTRAINT students_pension_discount_type_check
  CHECK (pension_discount_type IN ('none','half','full','special'));

ALTER TABLE public.students
  DROP CONSTRAINT IF EXISTS students_pension_custom_amount_check;
ALTER TABLE public.students
  ADD CONSTRAINT students_pension_custom_amount_check
  CHECK (
    (pension_discount_type = 'special' AND pension_custom_amount IS NOT NULL AND pension_custom_amount >= 0)
    OR (pension_discount_type <> 'special' AND pension_custom_amount IS NULL)
  );

CREATE OR REPLACE FUNCTION public.fn_generate_obligations_for_new_enrollment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_year integer;
  v_month integer;
  v_level_name text;
  v_discount_type text;
  v_custom_amount numeric(10,2);
  v_base_pension numeric(10,2);
  v_monthly_pension numeric(10,2);
  v_pedagogical_fee numeric(10,2);
BEGIN
  IF NEW.status <> 'activo' THEN RETURN NEW; END IF;

  SELECT sy.year INTO v_year
  FROM public.school_years sy
  WHERE sy.id = NEW.school_year_id AND sy.active = TRUE;
  IF v_year IS NULL THEN
    RAISE EXCEPTION 'No se encontró un año escolar activo para generar las obligaciones.';
  END IF;

  SELECT l.name, s.pension_discount_type, s.pension_custom_amount
    INTO v_level_name, v_discount_type, v_custom_amount
  FROM public.grades g
  JOIN public.levels l ON l.id = g.level_id
  JOIN public.students s ON s.id = NEW.student_id
  WHERE g.id = NEW.grade_id;

  IF v_level_name = 'Secundaria' THEN
    v_base_pension := 180;
    v_pedagogical_fee := 250;
  ELSE
    v_base_pension := 170;
    v_pedagogical_fee := 220;
  END IF;

  CASE coalesce(v_discount_type, 'none')
    WHEN 'half' THEN v_monthly_pension := v_base_pension * 0.5;
    WHEN 'full' THEN v_monthly_pension := 0;
    WHEN 'special' THEN v_monthly_pension := coalesce(v_custom_amount, v_base_pension);
    ELSE v_monthly_pension := v_base_pension;
  END CASE;

  IF NOT EXISTS (
    SELECT 1 FROM public.student_obligations so
    WHERE so.enrollment_id = NEW.id AND so.concept = 'matricula' AND so.period_month IS NULL
  ) THEN
    PERFORM public.fn_create_obligation(NEW.id, 'matricula', 150, NULL, make_date(v_year, 3, 1));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.student_obligations so
    WHERE so.enrollment_id = NEW.id AND so.concept = 'cuota_pedagogica' AND so.period_month IS NULL
  ) THEN
    PERFORM public.fn_create_obligation(NEW.id, 'cuota_pedagogica', v_pedagogical_fee, NULL, make_date(v_year, 3, 15));
  END IF;

  FOR v_month IN 3..12 LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.student_obligations so
      WHERE so.enrollment_id = NEW.id AND so.concept = 'pension' AND so.period_month = v_month
    ) THEN
      PERFORM public.fn_create_obligation(
        NEW.id, 'pension', v_monthly_pension, v_month, make_date(v_year, v_month, 28)
      );
    END IF;
  END LOOP;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_generate_obligations_for_new_enrollment() FROM PUBLIC, anon, authenticated;
