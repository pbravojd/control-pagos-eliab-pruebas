CREATE OR REPLACE FUNCTION public.fn_generate_obligations_for_new_enrollment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_year integer;
  v_month integer;
BEGIN
  IF NEW.status <> 'activo' THEN
    RETURN NEW;
  END IF;

  SELECT sy.year
    INTO v_year
    FROM public.school_years AS sy
   WHERE sy.id = NEW.school_year_id
     AND sy.active = TRUE;

  IF v_year IS NULL THEN
    RAISE EXCEPTION 'No se encontró un año escolar activo para generar las obligaciones.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.student_obligations AS so
     WHERE so.enrollment_id = NEW.id
       AND so.concept = 'matricula'
       AND so.period_month IS NULL
  ) THEN
    PERFORM public.fn_create_obligation(
      NEW.id, 'matricula', 150, NULL, make_date(v_year, 3, 1)
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.student_obligations AS so
     WHERE so.enrollment_id = NEW.id
       AND so.concept = 'cuota_pedagogica'
       AND so.period_month IS NULL
  ) THEN
    PERFORM public.fn_create_obligation(
      NEW.id, 'cuota_pedagogica', 220, NULL, make_date(v_year, 3, 15)
    );
  END IF;

  FOR v_month IN 3..12 LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.student_obligations AS so
       WHERE so.enrollment_id = NEW.id
         AND so.concept = 'pension'
         AND so.period_month = v_month
    ) THEN
      PERFORM public.fn_create_obligation(
        NEW.id,
        'pension',
        170,
        v_month,
        make_date(v_year, v_month, 28)
      );
    END IF;
  END LOOP;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_generate_obligations_for_new_enrollment
  ON public.enrollments;

CREATE TRIGGER trg_generate_obligations_for_new_enrollment
AFTER INSERT ON public.enrollments
FOR EACH ROW
EXECUTE FUNCTION public.fn_generate_obligations_for_new_enrollment();

REVOKE ALL ON FUNCTION public.fn_generate_obligations_for_new_enrollment() FROM PUBLIC, anon, authenticated;
