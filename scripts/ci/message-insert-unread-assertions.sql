-- Verify the production message INSERT policy enforces recipient-unread state.
do $$
declare
  v_check text;
begin
  select with_check into v_check
  from pg_policies
  where schemaname = 'public'
    and tablename = 'messages'
    and policyname = 'Participants can send messages as themselves'
    and cmd = 'INSERT';

  if v_check is null
     or v_check not ilike '%sender_id =%'
     or v_check not ilike '%auth.uid%'
     or v_check not ilike '%read_at IS NULL%'
     or v_check not ilike '%public.conversations%'
     or v_check not ilike '%public.user_blocks%'
     or v_check not ilike '%buyer_id%'
     or v_check not ilike '%seller_id%' then
    raise exception 'Message INSERT policy must require sender identity, unread state, conversation membership, and no participant block';
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'messages'
      and policyname = 'Participants can update received message read status'
      and cmd = 'UPDATE'
      and with_check ilike '%read_at IS NOT NULL%'
  ) then
    raise exception 'Recipient read-status UPDATE policy is missing or no longer requires a read timestamp';
  end if;
end;
$$;
