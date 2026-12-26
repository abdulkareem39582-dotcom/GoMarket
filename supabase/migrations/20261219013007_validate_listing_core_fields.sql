-- Enforce the current listing form's core field limits at the database boundary.
-- Existing production data was audited before preparing these stricter checks.
begin;

alter table public.listings
  add constraint listings_title_length_check
  check (char_length(btrim(title)) between 3 and 80) not valid;
alter table public.listings validate constraint listings_title_length_check;

alter table public.listings
  add constraint listings_description_length_check
  check (char_length(description) <= 500) not valid;
alter table public.listings validate constraint listings_description_length_check;

alter table public.listings
  add constraint listings_city_allowed_check
  check (city = any (array['Batumi','Tbilisi','Kutaisi','Rustavi','Zugdidi','Gori','Poti','Telavi','Other']::text[])) not valid;
alter table public.listings validate constraint listings_city_allowed_check;

alter table public.listings
  add constraint listings_category_allowed_check
  check (category = any (array['Vehicles','Real Estate','Electronics','Home & Garden','Fashion','Sports','Jobs','Services']::text[])) not valid;
alter table public.listings validate constraint listings_category_allowed_check;

commit;
