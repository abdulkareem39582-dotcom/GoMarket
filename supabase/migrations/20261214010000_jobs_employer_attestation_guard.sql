-- Require a server-enforced employer attestation for every Jobs listing write.
-- This validates the submitted declaration and company name; it does not independently
-- verify the legal identity or authority of the person posting the vacancy.

begin;

create or replace function public.require_jobs_employer_attestation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.category = 'Jobs' then
    if pg_catalog.jsonb_typeof(new.details) is distinct from 'object'
      or pg_catalog.length(pg_catalog.btrim(coalesce(new.details->>'companyName', ''))) = 0
      or pg_catalog.length(pg_catalog.btrim(coalesce(new.details->>'companyName', ''))) > 120
      or new.details->>'employerConfirmed' is distinct from 'yes'
    then
      raise exception 'Jobs listings require a company name and employer authorization confirmation'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function public.require_jobs_employer_attestation() from public, anon, authenticated;

drop trigger if exists listings_require_jobs_employer_attestation on public.listings;

create trigger listings_require_jobs_employer_attestation
before insert or update of category, details
on public.listings
for each row
execute function public.require_jobs_employer_attestation();

commit;
