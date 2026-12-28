-- Recreate the trusted Supabase Auth trigger contract omitted from pg_dump's public-only baseline.
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();
