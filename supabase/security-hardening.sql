-- GoMarket security hardening
-- Restrict direct API execution of trigger/event-trigger functions.
-- Existing triggers continue to invoke their functions when their events fire.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.protect_message_content_from_read_updates() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
