-- Tighten pre-login reads for reference tables and keep trigger guards non-callable via RPC.
-- Anonymous Supabase sessions use the authenticated database role; require a claimed app profile
-- before exposing even reference-table rows through the API.

begin;

drop policy if exists grades_select_authenticated on public.grades;
create policy grades_select_authenticated
on public.grades
for select
to authenticated
using (public.current_app_role() is not null);

drop policy if exists levels_select_authenticated on public.levels;
create policy levels_select_authenticated
on public.levels
for select
to authenticated
using (public.current_app_role() is not null);

drop policy if exists school_years_select_authenticated on public.school_years;
create policy school_years_select_authenticated
on public.school_years
for select
to authenticated
using (public.current_app_role() is not null);

drop policy if exists sections_select_authenticated on public.sections;
create policy sections_select_authenticated
on public.sections
for select
to authenticated
using (public.current_app_role() is not null);

-- Trigger functions are invoked by PostgreSQL triggers, not by PostgREST RPC.
-- Revoke direct EXECUTE from API roles without affecting already-created triggers.
revoke execute on function public.fn_guard_academic_changes()
from public, anon, authenticated;

commit;
