CREATE OR REPLACE FUNCTION public.parent_can_view_enrollment(p_enrollment_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.current_app_role() = 'padre_de_familia'
     AND EXISTS (
       SELECT 1
       FROM public.enrollments en
       JOIN public.student_parents sp ON sp.student_id = en.student_id
       WHERE en.id = p_enrollment_id
         AND sp.parent_id = public.current_parent_id()
     );
$function$;

CREATE OR REPLACE FUNCTION public.parent_can_view_evaluation(p_evaluation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.current_app_role() = 'padre_de_familia'
     AND EXISTS (
       SELECT 1
       FROM public.evaluations ev
       JOIN public.bimesters b ON b.id = ev.bimester_id AND b.is_closed = true
       JOIN public.enrollments en
         ON en.school_year_id = ev.school_year_id
        AND en.grade_id = ev.grade_id
        AND en.section_id = ev.section_id
        AND en.status = 'activo'
       JOIN public.student_parents sp ON sp.student_id = en.student_id
       WHERE ev.id = p_evaluation_id
         AND sp.parent_id = public.current_parent_id()
     );
$function$;

CREATE OR REPLACE FUNCTION public.parent_can_view_student_grade(
  p_enrollment_id uuid, p_evaluation_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.current_app_role() = 'padre_de_familia'
     AND EXISTS (
       SELECT 1
       FROM public.student_grades sg
       JOIN public.evaluations ev ON ev.id = sg.evaluation_id
       JOIN public.bimesters b ON b.id = ev.bimester_id AND b.is_closed = true
       JOIN public.enrollments en ON en.id = sg.enrollment_id
       JOIN public.student_parents sp ON sp.student_id = en.student_id
       WHERE sg.enrollment_id = p_enrollment_id
         AND sg.evaluation_id = p_evaluation_id
         AND sp.parent_id = public.current_parent_id()
     );
$function$;

CREATE OR REPLACE FUNCTION public.parent_can_view_bimester_average(
  p_enrollment_id uuid, p_bimester_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.current_app_role() = 'padre_de_familia'
     AND EXISTS (
       SELECT 1
       FROM public.bimester_averages ba
       JOIN public.bimesters b ON b.id = ba.bimester_id AND b.is_closed = true
       JOIN public.enrollments en ON en.id = ba.enrollment_id
       JOIN public.student_parents sp ON sp.student_id = en.student_id
       WHERE ba.enrollment_id = p_enrollment_id
         AND ba.bimester_id = p_bimester_id
         AND sp.parent_id = public.current_parent_id()
     );
$function$;

CREATE OR REPLACE FUNCTION public.parent_can_view_annual_average(
  p_enrollment_id uuid, p_school_year_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.current_app_role() = 'padre_de_familia'
     AND EXISTS (
       SELECT 1 FROM public.enrollments en
       JOIN public.student_parents sp ON sp.student_id = en.student_id
       WHERE en.id = p_enrollment_id
         AND sp.parent_id = public.current_parent_id()
     )
     AND (
       SELECT count(*) = 4 AND count(*) FILTER (WHERE b.is_closed = true) = 4
       FROM public.bimesters b
       WHERE b.school_year_id = p_school_year_id
     );
$function$;

CREATE OR REPLACE FUNCTION public.parent_can_view_conduct(
  p_student_id uuid, p_school_year_id uuid, p_grade_id uuid, p_section_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.current_app_role() = 'padre_de_familia'
     AND EXISTS (
       SELECT 1
       FROM public.student_parents sp
       WHERE sp.student_id = p_student_id
         AND sp.parent_id = public.current_parent_id()
     );
$function$;

DROP POLICY IF EXISTS enrollments_select_authorized ON public.enrollments;
CREATE POLICY enrollments_select_authorized ON public.enrollments
FOR SELECT TO authenticated
USING (
  public.is_admin()
  OR public.can_view_conduct_record(student_id,school_year_id,grade_id,section_id)
  OR public.parent_can_view_enrollment(id)
);

DROP POLICY IF EXISTS evaluations_select_policy ON public.evaluations;
CREATE POLICY evaluations_select_policy ON public.evaluations
FOR SELECT TO authenticated
USING (
  public.can_view_evaluation(school_year_id,grade_id,section_id,course_id,teacher_assignment_id)
  OR public.parent_can_view_evaluation(id)
);

DROP POLICY IF EXISTS student_grades_select_policy ON public.student_grades;
CREATE POLICY student_grades_select_policy ON public.student_grades
FOR SELECT TO authenticated
USING (
  public.can_view_academic_record(enrollment_id,school_year_id,grade_id,section_id,course_id)
  OR public.parent_can_view_student_grade(enrollment_id,evaluation_id)
);

DROP POLICY IF EXISTS bimester_averages_select_policy ON public.bimester_averages;
CREATE POLICY bimester_averages_select_policy ON public.bimester_averages
FOR SELECT TO authenticated
USING (
  public.can_view_academic_record(enrollment_id,school_year_id,grade_id,section_id,course_id)
  OR public.parent_can_view_bimester_average(enrollment_id,bimester_id)
);

DROP POLICY IF EXISTS annual_averages_select_policy ON public.annual_averages;
CREATE POLICY annual_averages_select_policy ON public.annual_averages
FOR SELECT TO authenticated
USING (
  public.can_view_academic_record(enrollment_id,school_year_id,grade_id,section_id,course_id)
  OR public.parent_can_view_annual_average(enrollment_id,school_year_id)
);

DROP POLICY IF EXISTS conduct_incidents_select_policy ON public.conduct_incidents;
CREATE POLICY conduct_incidents_select_policy ON public.conduct_incidents
FOR SELECT TO authenticated
USING (
  public.can_view_conduct_record(student_id,school_year_id,grade_id,section_id)
  OR public.parent_can_view_conduct(student_id,school_year_id,grade_id,section_id)
);

DROP POLICY IF EXISTS conduct_scores_select_policy ON public.conduct_scores;
CREATE POLICY conduct_scores_select_policy ON public.conduct_scores
FOR SELECT TO authenticated
USING (
  public.can_view_conduct_record(student_id,school_year_id,grade_id,section_id)
  OR public.parent_can_view_conduct(student_id,school_year_id,grade_id,section_id)
);
