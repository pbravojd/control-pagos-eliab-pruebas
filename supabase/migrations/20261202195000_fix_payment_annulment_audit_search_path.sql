create or replace function public.set_payment_annulment_audit()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.status = 'anulado' and old.status is distinct from 'anulado' then
    new.annulled_by := (select auth.uid());
    if new.annulled_at is null then
      new.annulled_at := pg_catalog.now();
    end if;
  end if;

  return new;
end;
$function$;
