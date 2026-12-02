create or replace function public.can_view_academic_record(
  p_enrollment_id uuid,
  p_school_year_id uuid,
  p_grade_id uuid,
  p_section_id uuid,
  p_course_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    exists (
      select 1
      from public.enrollments en
      where en.id = p_enrollment_id
        and en.school_year_id = p_school_year_id
        and en.grade_id = p_grade_id
        and en.section_id = p_section_id
    )
    and (
      public.is_admin()
      or exists (
        select 1
        from public.teacher_assignments ta
        where ta.teacher_id = public.current_teacher_id()
          and ta.school_year_id = p_school_year_id
          and ta.grade_id = p_grade_id
          and ta.section_id = p_section_id
          and ta.course_id = p_course_id
          and ta.active = true
      )
    );
$function$;

create or replace function public.can_view_evaluation(
  p_school_year_id uuid,
  p_grade_id uuid,
  p_section_id uuid,
  p_course_id uuid,
  p_teacher_assignment_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    public.is_admin()
    or exists (
      select 1
      from public.teacher_assignments ta
      where ta.id = p_teacher_assignment_id
        and ta.teacher_id = public.current_teacher_id()
        and ta.school_year_id = p_school_year_id
        and ta.grade_id = p_grade_id
        and ta.section_id = p_section_id
        and ta.course_id = p_course_id
        and ta.active = true
    );
$function$;

create or replace function public.can_view_conduct_record(
  p_student_id uuid,
  p_school_year_id uuid,
  p_grade_id uuid,
  p_section_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    public.is_admin()
    or (
      exists (
        select 1
        from public.enrollments en
        where en.student_id = p_student_id
          and en.school_year_id = p_school_year_id
          and en.grade_id = p_grade_id
          and en.section_id = p_section_id
          and en.status = 'activo'
      )
      and exists (
        select 1
        from public.teacher_assignments ta
        where ta.teacher_id = public.current_teacher_id()
          and ta.school_year_id = p_school_year_id
          and ta.grade_id = p_grade_id
          and ta.section_id = p_section_id
          and ta.active = true
      )
    );
$function$;

drop policy if exists courses_select_scoped on public.courses;
create policy courses_select_scoped
on public.courses
for select
to authenticated
using (
  public.is_admin()
  or exists (
    select 1
    from public.teacher_assignments ta
    where ta.course_id = courses.id
      and public.can_view_evaluation(
        ta.school_year_id, ta.grade_id, ta.section_id, ta.course_id, ta.id
      )
  )
);
