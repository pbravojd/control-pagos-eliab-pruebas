REVOKE EXECUTE ON FUNCTION public.fn_set_attendance_month_status(uuid,integer,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_set_attendance_month_status(uuid,integer,text,text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.parent_can_view_enrollment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parent_can_view_enrollment(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.parent_can_view_evaluation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parent_can_view_evaluation(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.parent_can_view_student_grade(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parent_can_view_student_grade(uuid,uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.parent_can_view_bimester_average(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parent_can_view_bimester_average(uuid,uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.parent_can_view_annual_average(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parent_can_view_annual_average(uuid,uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.parent_can_view_conduct(uuid,uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parent_can_view_conduct(uuid,uuid,uuid,uuid) TO authenticated;
