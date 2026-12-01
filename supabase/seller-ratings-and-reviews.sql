create table if not exists public.seller_reviews (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 1000),
  created_at timestamptz not null default now(),
  constraint seller_reviews_one_per_conversation unique (conversation_id)
);

create index if not exists seller_reviews_seller_created_idx
  on public.seller_reviews (seller_id, created_at desc);

alter table public.seller_reviews enable row level security;

drop policy if exists "Seller reviews are publicly readable" on public.seller_reviews;
create policy "Seller reviews are publicly readable"
  on public.seller_reviews for select to anon, authenticated using (true);

drop policy if exists "Eligible buyers can review sellers" on public.seller_reviews;
create policy "Eligible buyers can review sellers"
  on public.seller_reviews for insert to authenticated
  with check (
    reviewer_id = (select auth.uid())
    and exists (
      select 1
      from public.conversations c
      join public.listings l on l.id = c.listing_id
      where c.id = conversation_id
        and c.buyer_id = (select auth.uid())
        and c.seller_id = seller_id
        and l.user_id = seller_id
        and l.status = 'sold'
        and l.id = listing_id
    )
  );

create or replace function public.validate_seller_review()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.reviewer_id is distinct from (select auth.uid()) then
    raise exception 'You can only submit a review as yourself';
  end if;
  if not exists (
    select 1
    from public.conversations c
    join public.listings l on l.id = c.listing_id
    where c.id = new.conversation_id
      and c.buyer_id = new.reviewer_id
      and c.seller_id = new.seller_id
      and l.user_id = new.seller_id
      and l.id = new.listing_id
      and l.status = 'sold'
  ) then
    raise exception 'Only a buyer who chatted about a sold listing can review this seller';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_seller_review on public.seller_reviews;
create trigger validate_seller_review
before insert on public.seller_reviews
for each row execute function public.validate_seller_review();

revoke all on public.seller_reviews from anon, authenticated;
grant select on public.seller_reviews to anon, authenticated;
grant insert on public.seller_reviews to authenticated;
revoke execute on function public.validate_seller_review() from public, anon, authenticated;
