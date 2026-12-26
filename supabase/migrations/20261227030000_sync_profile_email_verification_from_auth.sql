-- Keep profile email trust state synchronized with Supabase Auth confirmation changes.
-- This is independent of phone verification; email confirmation/reversal must not
-- wait for a phone-number update to refresh the public profile flag.
begin;

create or replace function public.sync_profile_email_verification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.profiles
     set email_verified = (new.email_confirmed_at is not null)
   where id = new.id;
  return new;
end;
$function$;

alter function public.sync_profile_email_verification() owner to postgres;
revoke all on function public.sync_profile_email_verification()
  from public, anon, authenticated, service_role;

drop trigger if exists sync_profile_email_verification on auth.users;
create trigger sync_profile_email_verification
after update of email_confirmed_at on auth.users
for each row
when (old.email_confirmed_at is distinct from new.email_confirmed_at)
execute function public.sync_profile_email_verification();

commit;
