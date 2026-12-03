-- Refresh stored course averages when the admin changes competency weights.
CREATE OR REPLACE FUNCTION public.fn_refresh_competency_weight_averages()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_school_year_id uuid;
  v_bimester_id uuid;
  v_course_id uuid;
  v_enrollment record;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_school_year_id := OLD.school_year_id;
    v_bimester_id := OLD.bimester_id;
    v_course_id := OLD.course_id;
  ELSE
    v_school_year_id := NEW.school_year_id;
    v_bimester_id := NEW.bimester_id;
    v_course_id := NEW.course_id;
  END IF;

  FOR v_enrollment IN
    SELECT en.id
    FROM public.enrollments en
    JOIN public.courses c ON c.id = v_course_id AND c.grade_id = en.grade_id
    WHERE en.school_year_id = v_school_year_id
      AND en.status = 'activo'
  LOOP
    PERFORM public.fn_recalculate_bimester_average(
      v_enrollment.id, v_course_id, v_bimester_id
    );
  END LOOP;

  RETURN COALESCE(NEW, OLD);
END;
$function$;

DROP TRIGGER IF EXISTS trg_refresh_competency_weight_averages ON public.course_competency_weights;
CREATE TRIGGER trg_refresh_competency_weight_averages
AFTER INSERT OR UPDATE OR DELETE ON public.course_competency_weights
FOR EACH ROW EXECUTE FUNCTION public.fn_refresh_competency_weight_averages();

-- These routines are trigger internals, not client-callable RPC endpoints.
REVOKE EXECUTE ON FUNCTION public.fn_validate_evaluation_competency() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_recalculate_bimester_average(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_refresh_competency_weight_averages() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_close_bimester(uuid,text) TO authenticated;
