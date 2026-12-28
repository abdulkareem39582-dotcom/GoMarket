


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "private";


ALTER SCHEMA "private" OWNER TO "postgres";


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE OR REPLACE FUNCTION "private"."create_listing_expiry_reminders"() RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
declare
  inserted_count integer;
begin
  insert into public.user_notifications
    (user_id, type, title, body, listing_id, dedupe_key)
  select
    l.user_id,
    'listing_expiring',
    'Your listing expires soon',
    format('“%s” will expire within 3 days. Renew it now to keep it visible on GoMarket.', left(l.title, 120)),
    l.id,
    'listing-expiring:' || l.id::text || ':' || extract(epoch from l.expires_at)::bigint::text
  from public.listings l
  where l.status = 'active'
    and l.expires_at is not null
    and l.expires_at > now()
    and l.expires_at <= now() + interval '3 days'
  on conflict (dedupe_key) where dedupe_key is not null do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;


ALTER FUNCTION "private"."create_listing_expiry_reminders"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."enforce_listing_rate_limit"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public', 'private'
    AS $$
DECLARE
  recent_count integer;
  actor uuid := auth.uid();
BEGIN
  IF actor IS NULL THEN RETURN NEW; END IF;
  IF NEW.user_id IS DISTINCT FROM actor THEN
    RAISE EXCEPTION 'Listing owner must match the signed-in user' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text || ':listing', 0));
  SELECT count(*) INTO recent_count
  FROM private.rate_limit_events
  WHERE user_id = NEW.user_id AND action = 'listing'
    AND occurred_at > now() - interval '1 hour';
  IF recent_count >= 10 THEN
    RAISE EXCEPTION 'You have reached the listing limit for this hour. Please try again later.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO private.rate_limit_events (user_id, action) VALUES (NEW.user_id, 'listing');
  RETURN NEW;
END;
$$;


ALTER FUNCTION "private"."enforce_listing_rate_limit"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."enforce_message_rate_limit"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public', 'private'
    AS $$
DECLARE
  recent_count integer;
  actor uuid := auth.uid();
BEGIN
  IF actor IS NULL THEN RETURN NEW; END IF;
  IF NEW.sender_id IS DISTINCT FROM actor THEN
    RAISE EXCEPTION 'Message sender must match the signed-in user' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.sender_id::text || ':message', 0));
  SELECT count(*) INTO recent_count
  FROM private.rate_limit_events
  WHERE user_id = NEW.sender_id AND action = 'message'
    AND occurred_at > now() - interval '1 minute';
  IF recent_count >= 30 THEN
    RAISE EXCEPTION 'You are sending messages too quickly. Please wait a moment.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO private.rate_limit_events (user_id, action) VALUES (NEW.sender_id, 'message');
  RETURN NEW;
END;
$$;


ALTER FUNCTION "private"."enforce_message_rate_limit"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."scan_listing_risk"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_signal text;
  v_reason text;
  v_severity text;
  v_signals text[] := array[]::text[];
  v_title text;
  v_price numeric;
  v_median numeric;
  v_sample_count integer;
  v_photo text;
  v_text text;
begin
  if new.status not in ('active','pending') then
    return new;
  end if;

  v_title := lower(regexp_replace(coalesce(new.title,''), '[^[:alnum:]]+', ' ', 'g'));
  v_text := lower(coalesce(new.title,'') || ' ' || coalesce(new.description,''));

  -- Repeated normalized title from the same seller.
  if exists (
    select 1 from public.listings l
    where l.user_id = new.user_id
      and l.id <> new.id
      and l.status in ('active','pending')
      and l.category = new.category
      and (
        lower(regexp_replace(coalesce(l.title,''), '[^[:alnum:]]+', ' ', 'g')) = v_title

      )
  ) then
    v_signals := array_append(v_signals, 'duplicate_title');
    insert into public.listing_risk_flags(listing_id,seller_id,signal,severity,reason)
    values (new.id,new.user_id,'duplicate_title','medium','This seller has another active listing with the same normalized title in the same category.')
    on conflict (listing_id,signal) do update set
      reason=excluded.reason, severity=excluded.severity,
      status='open', detected_at=now(), reviewed_at=null, reviewed_by=null, review_note=null;
  end if;

  -- Exact image URL reuse across different active listings.
  if coalesce(array_length(new.photo_urls,1),0) > 0 and exists (
    select 1
    from unnest(new.photo_urls) p(url)
    join public.listings l on l.id <> new.id and l.status in ('active','pending')
    where p.url = any(coalesce(l.photo_urls, array[]::text[]))
  ) then
    v_signals := array_append(v_signals, 'reused_photo');
    insert into public.listing_risk_flags(listing_id,seller_id,signal,severity,reason)
    values (new.id,new.user_id,'reused_photo','high','At least one photo URL is already used by another active listing. Check for copied or misleading photos.')
    on conflict (listing_id,signal) do update set
      reason=excluded.reason, severity=excluded.severity,
      status='open', detected_at=now(), reviewed_at=null, reviewed_by=null, review_note=null;
  end if;

  -- Common advance-payment / credential scam language. Review only; never auto-block.
  if v_text ~ '(advance payment|pay(ment)? (a )?deposit|deposit before (viewing|delivery)|send (me )?(the )?(verification )?code|western union|moneygram|upfront fee|wire transfer|crypto payment|pay before you see|предоплат|переведите деньги до|код подтверждения|წინასწარ გადახდ|წინასწარ ჩარიცხ)' then
    v_signals := array_append(v_signals, 'payment_or_code_request');
    insert into public.listing_risk_flags(listing_id,seller_id,signal,severity,reason)
    values (new.id,new.user_id,'payment_or_code_request','high','The listing text contains wording associated with advance-payment, money-transfer, or verification-code scams. Check the full context.')
    on conflict (listing_id,signal) do update set
      reason=excluded.reason, severity=excluded.severity,
      status='open', detected_at=now(), reviewed_at=null, reviewed_by=null, review_note=null;
  end if;

  -- Price outlier against at least 10 active comparable listings in same category/city/currency.
  if new.category <> 'Jobs' and coalesce(new.price,0) > 0 then
    select count(*), percentile_cont(0.5) within group (order by l.price)
      into v_sample_count, v_median
    from public.listings l
    where l.id <> new.id
      and l.status = 'active'
      and l.category = new.category
      and lower(coalesce(l.city,'')) = lower(coalesce(new.city,''))
      and coalesce(l.currency,'GEL') = coalesce(new.currency,'GEL')
      and l.price > 0;
    if v_sample_count >= 10 and v_median > 0 and (new.price < v_median * 0.10 or new.price > v_median * 5) then
      v_signals := array_append(v_signals, 'price_outlier');
      insert into public.listing_risk_flags(listing_id,seller_id,signal,severity,reason)
      values (
        new.id,new.user_id,'price_outlier','medium',
        format('Price is a large outlier compared with %s active comparable listings in %s (%s median: %s). Verify the price and currency.', v_sample_count, new.city, coalesce(new.currency,'GEL'), round(v_median,2))
      )
      on conflict (listing_id,signal) do update set
        reason=excluded.reason, severity=excluded.severity,
        status='open', detected_at=now(), reviewed_at=null, reviewed_by=null, review_note=null;
    end if;
  end if;

  -- Close stale open flags when a seller edits the listing and the signal no longer applies.
  update public.listing_risk_flags
  set status='cleared', reviewed_at=now(), review_note='Automatically cleared after listing content changed; no longer detected.'
  where listing_id=new.id and status='open'
    and not (signal = any(v_signals));

  return new;
end;
$$;


ALTER FUNCTION "private"."scan_listing_risk"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_profile_phone_verification"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if (select auth.uid()) is not null then
    if tg_op = 'INSERT' and new.phone_verified is distinct from false then
      raise exception 'Phone verification can only be set by the authentication system';
    elsif tg_op = 'UPDATE' and new.phone_verified is distinct from old.phone_verified then
      raise exception 'Phone verification can only be set by the authentication system';
    end if;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."guard_profile_phone_verification"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_profile_trust_fields"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if current_user = 'authenticated'
     and (select auth.uid()) is not null
     and (
       new.email_verified is distinct from old.email_verified
       or new.phone_verified is distinct from old.phone_verified
       or new.identity_verified is distinct from old.identity_verified
     ) then
    raise exception 'Verification status can only be changed by GoMarket verification workflows';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."guard_profile_trust_fields"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  insert into public.profiles (id, display_name, email_verified)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)),
    (new.email_confirmed_at is not null)
  );
  return new;
end;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."protect_message_content_from_read_updates"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if new.body is distinct from old.body
     or new.sender_id is distinct from old.sender_id
     or new.conversation_id is distinct from old.conversation_id
     or new.image_url is distinct from old.image_url
     or new.audio_url is distinct from old.audio_url
     or new.created_at is distinct from old.created_at then
    raise exception 'Message content cannot be edited';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."protect_message_content_from_read_updates"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."refresh_listing_expiry_on_reactivation"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$ begin if new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active') and (new.expires_at is null or new.expires_at <= now()) then new.expires_at := now() + interval '30 days'; end if; return new; end; $$;


ALTER FUNCTION "public"."refresh_listing_expiry_on_reactivation"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rls_auto_enable"() RETURNS "event_trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


ALTER FUNCTION "public"."rls_auto_enable"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;


ALTER FUNCTION "public"."set_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sync_profile_phone_verification"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  update public.profiles
     set phone_verified = (new.phone_confirmed_at is not null),
         email_verified = (new.email_confirmed_at is not null)
   where id = new.id;
  return new;
end;
$$;


ALTER FUNCTION "public"."sync_profile_phone_verification"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sync_seller_identity_verification"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if new.status = 'approved' then
    update public.profiles set identity_verified = true where id = new.user_id;
  elsif new.status = 'rejected' then
    update public.profiles set identity_verified = false where id = new.user_id;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."sync_seller_identity_verification"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validate_seller_review"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."validate_seller_review"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "private"."rate_limit_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "action" "text" NOT NULL,
    "occurred_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "rate_limit_events_action_check" CHECK (("action" = ANY (ARRAY['message'::"text", 'listing'::"text"])))
);


ALTER TABLE "private"."rate_limit_events" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."admin_audit_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "admin_id" "uuid" NOT NULL,
    "report_id" "uuid",
    "target_user_id" "uuid",
    "action" "text" NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "admin_audit_logs_action_check" CHECK (("action" = ANY (ARRAY['report_resolved'::"text", 'report_dismissed'::"text", 'report_marked_reviewing'::"text", 'report_evidence_viewed'::"text", 'warning_recorded'::"text", 'block_reviewed'::"text", 'listing_report_resolved'::"text", 'listing_report_dismissed'::"text", 'listing_report_marked_reviewing'::"text", 'support_ticket_replied'::"text", 'support_ticket_resolved'::"text", 'support_ticket_reopened'::"text", 'listing_hidden'::"text", 'listing_restored'::"text", 'account_suspended'::"text", 'account_banned'::"text", 'account_restored'::"text"])))
);


ALTER TABLE "public"."admin_audit_logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."admin_users" (
    "user_id" "uuid" NOT NULL,
    "role" "text" DEFAULT 'admin'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "admin_users_role_check" CHECK (("role" = ANY (ARRAY['admin'::"text", 'moderator'::"text"])))
);


ALTER TABLE "public"."admin_users" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."conversations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "listing_id" "uuid" NOT NULL,
    "buyer_id" "uuid" NOT NULL,
    "seller_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "conversations_buyer_not_seller" CHECK (("buyer_id" <> "seller_id"))
);


ALTER TABLE "public"."conversations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."favorites" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "listing_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."favorites" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."listing_reports" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "listing_id" "uuid" NOT NULL,
    "reporter_id" "uuid" NOT NULL,
    "reason" "text" NOT NULL,
    "details" "text" DEFAULT ''::"text" NOT NULL,
    "status" "text" DEFAULT 'open'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "listing_reports_details_check" CHECK (("char_length"("details") <= 1000)),
    CONSTRAINT "listing_reports_reason_check" CHECK (("reason" = ANY (ARRAY['scam'::"text", 'counterfeit'::"text", 'prohibited_item'::"text", 'misleading'::"text", 'duplicate'::"text", 'wrong_category'::"text", 'other'::"text"]))),
    CONSTRAINT "listing_reports_status_check" CHECK (("status" = ANY (ARRAY['open'::"text", 'reviewing'::"text", 'resolved'::"text", 'dismissed'::"text"])))
);


ALTER TABLE "public"."listing_reports" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."listing_risk_flags" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "listing_id" "uuid" NOT NULL,
    "seller_id" "uuid" NOT NULL,
    "signal" "text" NOT NULL,
    "severity" "text" DEFAULT 'medium'::"text" NOT NULL,
    "reason" "text" NOT NULL,
    "status" "text" DEFAULT 'open'::"text" NOT NULL,
    "detected_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "reviewed_at" timestamp with time zone,
    "reviewed_by" "uuid",
    "review_note" "text",
    CONSTRAINT "listing_risk_flags_severity_check" CHECK (("severity" = ANY (ARRAY['low'::"text", 'medium'::"text", 'high'::"text"]))),
    CONSTRAINT "listing_risk_flags_status_check" CHECK (("status" = ANY (ARRAY['open'::"text", 'reviewed'::"text", 'dismissed'::"text", 'cleared'::"text"])))
);


ALTER TABLE "public"."listing_risk_flags" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."listing_views" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "listing_id" "uuid" NOT NULL,
    "visitor_key" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."listing_views" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."listings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "title" "text" NOT NULL,
    "price" numeric(12,2) NOT NULL,
    "city" "text" NOT NULL,
    "category" "text" NOT NULL,
    "condition" "text" DEFAULT 'Used'::"text" NOT NULL,
    "description" "text" DEFAULT ''::"text" NOT NULL,
    "photo_urls" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "details" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "expires_at" timestamp with time zone DEFAULT ("now"() + '30 days'::interval),
    "currency" "text" DEFAULT 'GEL'::"text" NOT NULL,
    CONSTRAINT "listings_condition_check" CHECK (("condition" = ANY (ARRAY['New'::"text", 'Used'::"text"]))),
    CONSTRAINT "listings_currency_check" CHECK (("currency" = ANY (ARRAY['GEL'::"text", 'USD'::"text"]))),
    CONSTRAINT "listings_description_max_length" CHECK (("char_length"("description") <= 10000)),
    CONSTRAINT "listings_nonnegative_price" CHECK (("price" >= (0)::numeric)),
    CONSTRAINT "listings_photo_count_max" CHECK (("cardinality"("photo_urls") <= 10)),
    CONSTRAINT "listings_price_check" CHECK (("price" >= (0)::numeric)),
    CONSTRAINT "listings_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'sold'::"text", 'hidden'::"text"]))),
    CONSTRAINT "listings_title_check" CHECK ((("char_length"("title") >= 3) AND ("char_length"("title") <= 100))),
    CONSTRAINT "listings_title_max_length" CHECK (("char_length"("title") <= 140))
);


ALTER TABLE "public"."listings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."message_reactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "message_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "reaction" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "message_reactions_reaction_check" CHECK (("reaction" = ANY (ARRAY['👍'::"text", '❤️'::"text", '😂'::"text", '😮'::"text", '😢'::"text", '👏'::"text"])))
);


ALTER TABLE "public"."message_reactions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."messages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "conversation_id" "uuid" NOT NULL,
    "sender_id" "uuid" NOT NULL,
    "body" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "image_url" "text",
    "read_at" timestamp with time zone,
    "audio_url" "text",
    "reply_to_id" "uuid",
    CONSTRAINT "messages_body_check" CHECK ((("char_length"("body") >= 1) AND ("char_length"("body") <= 4000))),
    CONSTRAINT "messages_body_max_length" CHECK (("char_length"("body") <= 4000))
);


ALTER TABLE "public"."messages" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "display_name" "text",
    "avatar_url" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "bio" "text" DEFAULT ''::"text" NOT NULL,
    "location" "text" DEFAULT ''::"text" NOT NULL,
    "phone_verified" boolean DEFAULT false NOT NULL,
    "email_verified" boolean DEFAULT false NOT NULL,
    "identity_verified" boolean DEFAULT false NOT NULL,
    CONSTRAINT "profiles_bio_length_check" CHECK (("char_length"("bio") <= 500)),
    CONSTRAINT "profiles_location_length_check" CHECK (("char_length"("location") <= 80))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."seller_reviews" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "seller_id" "uuid" NOT NULL,
    "reviewer_id" "uuid" NOT NULL,
    "listing_id" "uuid" NOT NULL,
    "conversation_id" "uuid" NOT NULL,
    "rating" smallint NOT NULL,
    "comment" "text" DEFAULT ''::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "seller_reviews_comment_check" CHECK (("char_length"("comment") <= 1000)),
    CONSTRAINT "seller_reviews_rating_check" CHECK ((("rating" >= 1) AND ("rating" <= 5)))
);


ALTER TABLE "public"."seller_reviews" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."seller_verification_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "document_path" "text",
    "document_type" "text" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "submitted_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "reviewed_at" timestamp with time zone,
    "reviewed_by" "uuid",
    "admin_note" "text",
    CONSTRAINT "seller_verification_requests_document_type_check" CHECK (("document_type" = ANY (ARRAY['passport'::"text", 'national_id'::"text", 'residence_permit'::"text"]))),
    CONSTRAINT "seller_verification_requests_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'approved'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."seller_verification_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."support_tickets" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "email" "text" DEFAULT ''::"text" NOT NULL,
    "subject" "text" NOT NULL,
    "category" "text" DEFAULT 'General question'::"text" NOT NULL,
    "message" "text" NOT NULL,
    "status" "text" DEFAULT 'open'::"text" NOT NULL,
    "admin_reply" "text" DEFAULT ''::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "support_tickets_admin_reply_check" CHECK (("char_length"("admin_reply") <= 3000)),
    CONSTRAINT "support_tickets_category_check" CHECK (("category" = ANY (ARRAY['Account & login'::"text", 'Buying an item'::"text", 'Selling an item'::"text", 'Payments & safety'::"text", 'Technical problem'::"text", 'General question'::"text"]))),
    CONSTRAINT "support_tickets_message_check" CHECK ((("char_length"("message") >= 10) AND ("char_length"("message") <= 3000))),
    CONSTRAINT "support_tickets_status_check" CHECK (("status" = ANY (ARRAY['open'::"text", 'in_progress'::"text", 'resolved'::"text"]))),
    CONSTRAINT "support_tickets_subject_check" CHECK ((("char_length"("subject") >= 3) AND ("char_length"("subject") <= 120)))
);


ALTER TABLE "public"."support_tickets" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_blocks" (
    "blocker_id" "uuid" NOT NULL,
    "blocked_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "user_blocks_check" CHECK (("blocker_id" <> "blocked_id"))
);


ALTER TABLE "public"."user_blocks" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_contact_details" (
    "user_id" "uuid" NOT NULL,
    "phone" "text",
    "whatsapp" "text",
    "contact_email" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."user_contact_details" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_moderation" (
    "user_id" "uuid" NOT NULL,
    "status" "text" NOT NULL,
    "suspended_until" timestamp with time zone,
    "reason" "text" NOT NULL,
    "updated_by" "uuid" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "user_moderation_expiry_check" CHECK (((("status" = 'suspended'::"text") AND ("suspended_until" IS NOT NULL)) OR (("status" = 'permanently_banned'::"text") AND ("suspended_until" IS NULL)))),
    CONSTRAINT "user_moderation_status_check" CHECK (("status" = ANY (ARRAY['suspended'::"text", 'permanently_banned'::"text"])))
);


ALTER TABLE "public"."user_moderation" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_notifications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "type" "text" NOT NULL,
    "title" "text" NOT NULL,
    "body" "text" NOT NULL,
    "listing_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "read_at" timestamp with time zone,
    "dedupe_key" "text"
);


ALTER TABLE "public"."user_notifications" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_reports" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "reporter_id" "uuid" NOT NULL,
    "reported_user_id" "uuid" NOT NULL,
    "conversation_id" "uuid",
    "reason" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "status" "text" DEFAULT 'open'::"text" NOT NULL,
    CONSTRAINT "user_reports_check" CHECK (("reporter_id" <> "reported_user_id")),
    CONSTRAINT "user_reports_reason_check" CHECK ((("char_length"("reason") >= 3) AND ("char_length"("reason") <= 1000))),
    CONSTRAINT "user_reports_status_check" CHECK (("status" = ANY (ARRAY['open'::"text", 'reviewing'::"text", 'resolved'::"text", 'dismissed'::"text"])))
);


ALTER TABLE "public"."user_reports" OWNER TO "postgres";


ALTER TABLE ONLY "private"."rate_limit_events"
    ADD CONSTRAINT "rate_limit_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."admin_audit_logs"
    ADD CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."admin_users"
    ADD CONSTRAINT "admin_users_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."conversations"
    ADD CONSTRAINT "conversations_one_per_buyer_listing" UNIQUE ("listing_id", "buyer_id");



ALTER TABLE ONLY "public"."conversations"
    ADD CONSTRAINT "conversations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."favorites"
    ADD CONSTRAINT "favorites_one_per_user_listing" UNIQUE ("user_id", "listing_id");



ALTER TABLE ONLY "public"."favorites"
    ADD CONSTRAINT "favorites_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."listing_reports"
    ADD CONSTRAINT "listing_reports_one_open_per_reporter" UNIQUE ("listing_id", "reporter_id", "status");



ALTER TABLE ONLY "public"."listing_reports"
    ADD CONSTRAINT "listing_reports_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."listing_risk_flags"
    ADD CONSTRAINT "listing_risk_flags_listing_id_signal_key" UNIQUE ("listing_id", "signal");



ALTER TABLE ONLY "public"."listing_risk_flags"
    ADD CONSTRAINT "listing_risk_flags_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."listing_views"
    ADD CONSTRAINT "listing_views_one_per_visitor" UNIQUE ("listing_id", "visitor_key");



ALTER TABLE ONLY "public"."listing_views"
    ADD CONSTRAINT "listing_views_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."listings"
    ADD CONSTRAINT "listings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."message_reactions"
    ADD CONSTRAINT "message_reactions_message_id_user_id_reaction_key" UNIQUE ("message_id", "user_id", "reaction");



ALTER TABLE ONLY "public"."message_reactions"
    ADD CONSTRAINT "message_reactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."seller_reviews"
    ADD CONSTRAINT "seller_reviews_one_per_conversation" UNIQUE ("conversation_id");



ALTER TABLE ONLY "public"."seller_reviews"
    ADD CONSTRAINT "seller_reviews_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."seller_verification_requests"
    ADD CONSTRAINT "seller_verification_document_path_unique" UNIQUE ("document_path");



ALTER TABLE ONLY "public"."seller_verification_requests"
    ADD CONSTRAINT "seller_verification_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."support_tickets"
    ADD CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_blocks"
    ADD CONSTRAINT "user_blocks_pkey" PRIMARY KEY ("blocker_id", "blocked_id");



ALTER TABLE ONLY "public"."user_contact_details"
    ADD CONSTRAINT "user_contact_details_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."user_moderation"
    ADD CONSTRAINT "user_moderation_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."user_notifications"
    ADD CONSTRAINT "user_notifications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_reports"
    ADD CONSTRAINT "user_reports_pkey" PRIMARY KEY ("id");



CREATE INDEX "rate_limit_events_user_action_time_idx" ON "private"."rate_limit_events" USING "btree" ("user_id", "action", "occurred_at" DESC);



CREATE INDEX "admin_audit_logs_admin_id_idx" ON "public"."admin_audit_logs" USING "btree" ("admin_id");



CREATE INDEX "admin_audit_logs_report_id_idx" ON "public"."admin_audit_logs" USING "btree" ("report_id");



CREATE INDEX "admin_audit_logs_target_user_id_idx" ON "public"."admin_audit_logs" USING "btree" ("target_user_id");



CREATE INDEX "conversations_buyer_id_idx" ON "public"."conversations" USING "btree" ("buyer_id");



CREATE INDEX "conversations_seller_id_idx" ON "public"."conversations" USING "btree" ("seller_id");



CREATE INDEX "favorites_listing_id_idx" ON "public"."favorites" USING "btree" ("listing_id");



CREATE INDEX "favorites_user_created_idx" ON "public"."favorites" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "listing_reports_created_idx" ON "public"."listing_reports" USING "btree" ("created_at" DESC);



CREATE INDEX "listing_reports_listing_idx" ON "public"."listing_reports" USING "btree" ("listing_id");



CREATE INDEX "listing_reports_reporter_idx" ON "public"."listing_reports" USING "btree" ("reporter_id");



CREATE INDEX "listing_risk_flags_seller_idx" ON "public"."listing_risk_flags" USING "btree" ("seller_id", "detected_at" DESC);



CREATE INDEX "listing_risk_flags_status_detected_idx" ON "public"."listing_risk_flags" USING "btree" ("status", "detected_at" DESC);



CREATE INDEX "listing_views_listing_id_idx" ON "public"."listing_views" USING "btree" ("listing_id");



CREATE INDEX "listings_category_city_idx" ON "public"."listings" USING "btree" ("category", "city");



CREATE INDEX "listings_created_at_idx" ON "public"."listings" USING "btree" ("created_at" DESC);



CREATE INDEX "listings_user_created_idx" ON "public"."listings" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "listings_user_id_idx" ON "public"."listings" USING "btree" ("user_id");



CREATE INDEX "messages_conversation_created_idx" ON "public"."messages" USING "btree" ("conversation_id", "created_at");



CREATE INDEX "messages_sender_created_idx" ON "public"."messages" USING "btree" ("sender_id", "created_at" DESC);



CREATE INDEX "messages_sender_id_idx" ON "public"."messages" USING "btree" ("sender_id");



CREATE INDEX "seller_reviews_listing_id_idx" ON "public"."seller_reviews" USING "btree" ("listing_id");



CREATE INDEX "seller_reviews_reviewer_id_idx" ON "public"."seller_reviews" USING "btree" ("reviewer_id");



CREATE INDEX "seller_reviews_seller_created_idx" ON "public"."seller_reviews" USING "btree" ("seller_id", "created_at" DESC);



CREATE UNIQUE INDEX "seller_verification_one_pending_per_user" ON "public"."seller_verification_requests" USING "btree" ("user_id") WHERE ("status" = 'pending'::"text");



CREATE INDEX "seller_verification_status_submitted_idx" ON "public"."seller_verification_requests" USING "btree" ("status", "submitted_at" DESC);



CREATE INDEX "seller_verification_user_submitted_idx" ON "public"."seller_verification_requests" USING "btree" ("user_id", "submitted_at" DESC);



CREATE INDEX "support_tickets_status_created_idx" ON "public"."support_tickets" USING "btree" ("status", "created_at" DESC);



CREATE INDEX "support_tickets_user_created_idx" ON "public"."support_tickets" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "user_blocks_blocked_id_idx" ON "public"."user_blocks" USING "btree" ("blocked_id");



CREATE UNIQUE INDEX "user_notifications_dedupe_key_uidx" ON "public"."user_notifications" USING "btree" ("dedupe_key") WHERE ("dedupe_key" IS NOT NULL);



CREATE INDEX "user_notifications_user_created_idx" ON "public"."user_notifications" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "user_reports_conversation_id_idx" ON "public"."user_reports" USING "btree" ("conversation_id");



CREATE INDEX "user_reports_reported_user_id_idx" ON "public"."user_reports" USING "btree" ("reported_user_id");



CREATE INDEX "user_reports_reporter_id_idx" ON "public"."user_reports" USING "btree" ("reporter_id");



CREATE OR REPLACE TRIGGER "enforce_listing_rate_limit" BEFORE INSERT ON "public"."listings" FOR EACH ROW EXECUTE FUNCTION "private"."enforce_listing_rate_limit"();



CREATE OR REPLACE TRIGGER "enforce_message_rate_limit" BEFORE INSERT ON "public"."messages" FOR EACH ROW EXECUTE FUNCTION "private"."enforce_message_rate_limit"();



CREATE OR REPLACE TRIGGER "guard_profile_phone_verification" BEFORE INSERT OR UPDATE OF "phone_verified" ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."guard_profile_phone_verification"();



CREATE OR REPLACE TRIGGER "guard_profile_trust_fields" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."guard_profile_trust_fields"();



CREATE OR REPLACE TRIGGER "listings_refresh_expiry" BEFORE INSERT OR UPDATE OF "status" ON "public"."listings" FOR EACH ROW EXECUTE FUNCTION "public"."refresh_listing_expiry_on_reactivation"();



CREATE OR REPLACE TRIGGER "listings_set_updated_at" BEFORE UPDATE ON "public"."listings" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "protect_message_content_from_read_updates" BEFORE UPDATE ON "public"."messages" FOR EACH ROW EXECUTE FUNCTION "public"."protect_message_content_from_read_updates"();



CREATE OR REPLACE TRIGGER "scan_listing_risk_after_write" AFTER INSERT OR UPDATE OF "title", "description", "price", "currency", "category", "city", "photo_urls", "status" ON "public"."listings" FOR EACH ROW EXECUTE FUNCTION "private"."scan_listing_risk"();



CREATE OR REPLACE TRIGGER "sync_seller_identity_verification" AFTER UPDATE OF "status" ON "public"."seller_verification_requests" FOR EACH ROW WHEN (("old"."status" IS DISTINCT FROM "new"."status")) EXECUTE FUNCTION "public"."sync_seller_identity_verification"();



CREATE OR REPLACE TRIGGER "validate_seller_review" BEFORE INSERT ON "public"."seller_reviews" FOR EACH ROW EXECUTE FUNCTION "public"."validate_seller_review"();



ALTER TABLE ONLY "public"."admin_audit_logs"
    ADD CONSTRAINT "admin_audit_logs_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."admin_audit_logs"
    ADD CONSTRAINT "admin_audit_logs_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "public"."user_reports"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."admin_audit_logs"
    ADD CONSTRAINT "admin_audit_logs_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."admin_users"
    ADD CONSTRAINT "admin_users_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."conversations"
    ADD CONSTRAINT "conversations_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."conversations"
    ADD CONSTRAINT "conversations_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."conversations"
    ADD CONSTRAINT "conversations_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."favorites"
    ADD CONSTRAINT "favorites_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."favorites"
    ADD CONSTRAINT "favorites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."listing_reports"
    ADD CONSTRAINT "listing_reports_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."listing_reports"
    ADD CONSTRAINT "listing_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."listing_risk_flags"
    ADD CONSTRAINT "listing_risk_flags_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."listing_views"
    ADD CONSTRAINT "listing_views_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."listings"
    ADD CONSTRAINT "listings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."message_reactions"
    ADD CONSTRAINT "message_reactions_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."message_reactions"
    ADD CONSTRAINT "message_reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_reply_to_id_fkey" FOREIGN KEY ("reply_to_id") REFERENCES "public"."messages"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."seller_reviews"
    ADD CONSTRAINT "seller_reviews_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."seller_reviews"
    ADD CONSTRAINT "seller_reviews_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."seller_reviews"
    ADD CONSTRAINT "seller_reviews_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."seller_reviews"
    ADD CONSTRAINT "seller_reviews_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."seller_verification_requests"
    ADD CONSTRAINT "seller_verification_requests_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."seller_verification_requests"
    ADD CONSTRAINT "seller_verification_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."support_tickets"
    ADD CONSTRAINT "support_tickets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_blocks"
    ADD CONSTRAINT "user_blocks_blocked_id_fkey" FOREIGN KEY ("blocked_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_blocks"
    ADD CONSTRAINT "user_blocks_blocker_id_fkey" FOREIGN KEY ("blocker_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_contact_details"
    ADD CONSTRAINT "user_contact_details_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_moderation"
    ADD CONSTRAINT "user_moderation_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."user_moderation"
    ADD CONSTRAINT "user_moderation_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_notifications"
    ADD CONSTRAINT "user_notifications_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."user_notifications"
    ADD CONSTRAINT "user_notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_reports"
    ADD CONSTRAINT "user_reports_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."user_reports"
    ADD CONSTRAINT "user_reports_reported_user_id_fkey" FOREIGN KEY ("reported_user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_reports"
    ADD CONSTRAINT "user_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE "private"."rate_limit_events" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "Active listings are public" ON "public"."listings" FOR SELECT TO "authenticated", "anon" USING ((("status" = 'active'::"text") AND (("expires_at" IS NULL) OR ("expires_at" > "now"()))));



CREATE POLICY "Admins and reporters can view relevant reports" ON "public"."user_reports" FOR SELECT TO "authenticated" USING ((("reporter_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Admins can create moderation audit logs" ON "public"."admin_audit_logs" FOR INSERT TO "authenticated" WITH CHECK ((("admin_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Admins can investigate reported conversations" ON "public"."conversations" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins can moderate listings" ON "public"."listings" FOR UPDATE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins can review listing risk flags" ON "public"."listing_risk_flags" FOR UPDATE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))) WITH CHECK (((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid")))) AND ("status" = ANY (ARRAY['reviewed'::"text", 'dismissed'::"text"])) AND ("reviewed_by" = ( SELECT "auth"."uid"() AS "uid")) AND ("reviewed_at" IS NOT NULL)));



CREATE POLICY "Admins can review reported chat evidence" ON "public"."messages" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins can review seller verification requests" ON "public"."seller_verification_requests" FOR UPDATE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))) WITH CHECK (((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid")))) AND ("status" = ANY (ARRAY['approved'::"text", 'rejected'::"text"])) AND ("reviewed_by" = ( SELECT "auth"."uid"() AS "uid")) AND ("reviewed_at" IS NOT NULL)));



CREATE POLICY "Admins can update listing reports" ON "public"."listing_reports" FOR UPDATE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins can update user reports" ON "public"."user_reports" FOR UPDATE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins can view all listings" ON "public"."listings" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins can view listing risk flags" ON "public"."listing_risk_flags" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins can view moderation audit logs" ON "public"."admin_audit_logs" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins can view seller verification requests" ON "public"."seller_verification_requests" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins can view their own admin grant" ON "public"."admin_users" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admins can view user moderation status" ON "public"."user_moderation" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins create notifications" ON "public"."user_notifications" FOR INSERT TO "authenticated" WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins respond to support tickets" ON "public"."support_tickets" FOR UPDATE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Authenticated users can create listings" ON "public"."listings" FOR INSERT TO "authenticated" WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE OR REPLACE FUNCTION "public"."user_has_listing_conversation"("p_listing_id" uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversations AS conversation
    WHERE conversation.listing_id = p_listing_id
      AND conversation.buyer_id = (SELECT auth.uid())
  );
$function$;


CREATE OR REPLACE FUNCTION "private"."can_submit_chat_report"(
  "p_conversation_id" uuid,
  "p_reporter_id" uuid,
  "p_reported_user_id" uuid,
  "p_message_id" uuid
)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT
    p_reporter_id = (SELECT auth.uid())
    AND p_reporter_id IS DISTINCT FROM p_reported_user_id
    AND EXISTS (
      SELECT 1
      FROM public.conversations AS conversation
      WHERE conversation.id = p_conversation_id
        AND (
          (conversation.buyer_id = p_reporter_id AND conversation.seller_id = p_reported_user_id)
          OR
          (conversation.seller_id = p_reporter_id AND conversation.buyer_id = p_reported_user_id)
        )
    )
    AND (
      p_message_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.messages AS message
        WHERE message.id = p_message_id
          AND message.conversation_id = p_conversation_id
          AND message.sender_id = p_reported_user_id
          AND message.sender_id <> (SELECT auth.uid())
      )
    );
$function$;


ALTER FUNCTION "private"."can_submit_chat_report"(uuid, uuid, uuid, uuid) OWNER TO "postgres";


CREATE POLICY "Buyers can start conversations" ON "public"."conversations" FOR INSERT TO "authenticated" WITH CHECK ((("buyer_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("buyer_id" <> "seller_id") AND (EXISTS ( SELECT 1
   FROM "public"."listings" "l"
  WHERE (("l"."id" = "conversations"."listing_id") AND ("l"."user_id" = "conversations"."seller_id") AND ("l"."status" = 'active'::"text"))))));



CREATE POLICY "Buyers can view listings in their conversations" ON "public"."listings" FOR SELECT TO "authenticated" USING ("public"."user_has_listing_conversation"("id"));



CREATE POLICY "Chat participants can view message reactions" ON "public"."message_reactions" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM ("public"."messages" "m"
     JOIN "public"."conversations" "c" ON (("c"."id" = "m"."conversation_id")))
  WHERE (("m"."id" = "message_reactions"."message_id") AND ((( SELECT "auth"."uid"() AS "uid") = "c"."buyer_id") OR (( SELECT "auth"."uid"() AS "uid") = "c"."seller_id")) AND (NOT (EXISTS ( SELECT 1
           FROM "public"."user_blocks" "b"
          WHERE ((("b"."blocker_id" = "c"."buyer_id") AND ("b"."blocked_id" = "c"."seller_id")) OR (("b"."blocker_id" = "c"."seller_id") AND ("b"."blocked_id" = "c"."buyer_id"))))))))));



CREATE POLICY "Eligible buyers can review sellers" ON "public"."seller_reviews" FOR INSERT TO "authenticated" WITH CHECK ((("reviewer_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM ("public"."conversations" "c"
     JOIN "public"."listings" "l" ON (("l"."id" = "c"."listing_id")))
  WHERE (("c"."id" = "seller_reviews"."conversation_id") AND ("c"."buyer_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("c"."seller_id" = "seller_reviews"."seller_id") AND ("l"."user_id" = "seller_reviews"."seller_id") AND ("l"."id" = "seller_reviews"."listing_id") AND ("l"."status" = 'sold'::"text"))))));



CREATE POLICY "Owners and chat participants can view contact details" ON "public"."user_contact_details" FOR SELECT TO "authenticated" USING ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
   FROM "public"."conversations" "c"
  WHERE ((("c"."buyer_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("c"."seller_id" = ( SELECT "auth"."uid"() AS "uid"))) AND (("c"."buyer_id" = "user_contact_details"."user_id") OR ("c"."seller_id" = "user_contact_details"."user_id")))))));



CREATE POLICY "Owners can delete listings" ON "public"."listings" FOR DELETE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Owners can update listings" ON "public"."listings" FOR UPDATE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Owners can view own listings" ON "public"."listings" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Participants can react as themselves" ON "public"."message_reactions" FOR INSERT TO "authenticated" WITH CHECK ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM ("public"."messages" "m"
     JOIN "public"."conversations" "c" ON (("c"."id" = "m"."conversation_id")))
  WHERE (("m"."id" = "message_reactions"."message_id") AND ((( SELECT "auth"."uid"() AS "uid") = "c"."buyer_id") OR (( SELECT "auth"."uid"() AS "uid") = "c"."seller_id")) AND (NOT (EXISTS ( SELECT 1
           FROM "public"."user_blocks" "b"
          WHERE ((("b"."blocker_id" = "c"."buyer_id") AND ("b"."blocked_id" = "c"."seller_id")) OR (("b"."blocker_id" = "c"."seller_id") AND ("b"."blocked_id" = "c"."buyer_id")))))))))));



CREATE POLICY "Participants can send messages as themselves" ON "public"."messages" FOR INSERT TO "authenticated" WITH CHECK ((("sender_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."conversations" "c"
  WHERE (("c"."id" = "messages"."conversation_id") AND ((( SELECT "auth"."uid"() AS "uid") = "c"."buyer_id") OR (( SELECT "auth"."uid"() AS "uid") = "c"."seller_id")) AND (NOT (EXISTS ( SELECT 1
           FROM "public"."user_blocks" "b"
          WHERE ((("b"."blocker_id" = "c"."buyer_id") AND ("b"."blocked_id" = "c"."seller_id")) OR (("b"."blocker_id" = "c"."seller_id") AND ("b"."blocked_id" = "c"."buyer_id")))))))))));



CREATE POLICY "Participants can update received message read status" ON "public"."messages" FOR UPDATE TO "authenticated" USING ((("sender_id" <> ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."conversations" "c"
  WHERE (("c"."id" = "messages"."conversation_id") AND ((( SELECT "auth"."uid"() AS "uid") = "c"."buyer_id") OR (( SELECT "auth"."uid"() AS "uid") = "c"."seller_id")) AND (NOT (EXISTS ( SELECT 1
           FROM "public"."user_blocks" "b"
          WHERE ((("b"."blocker_id" = "c"."buyer_id") AND ("b"."blocked_id" = "c"."seller_id")) OR (("b"."blocker_id" = "c"."seller_id") AND ("b"."blocked_id" = "c"."buyer_id"))))))))))) WITH CHECK ((("sender_id" <> ( SELECT "auth"."uid"() AS "uid")) AND ("read_at" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM "public"."conversations" "c"
  WHERE (("c"."id" = "messages"."conversation_id") AND ((( SELECT "auth"."uid"() AS "uid") = "c"."buyer_id") OR (( SELECT "auth"."uid"() AS "uid") = "c"."seller_id")))))));



CREATE POLICY "Participants can view conversations" ON "public"."conversations" FOR SELECT TO "authenticated" USING (((( SELECT "auth"."uid"() AS "uid") = "buyer_id") OR (( SELECT "auth"."uid"() AS "uid") = "seller_id")));



CREATE POLICY "Participants can view messages" ON "public"."messages" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."conversations" "c"
  WHERE (("c"."id" = "messages"."conversation_id") AND ((( SELECT "auth"."uid"() AS "uid") = "c"."buyer_id") OR (( SELECT "auth"."uid"() AS "uid") = "c"."seller_id")) AND (NOT (EXISTS ( SELECT 1
           FROM "public"."user_blocks" "b"
          WHERE ((("b"."blocker_id" = "c"."buyer_id") AND ("b"."blocked_id" = "c"."seller_id")) OR (("b"."blocker_id" = "c"."seller_id") AND ("b"."blocked_id" = "c"."buyer_id"))))))))));



CREATE POLICY "Profiles are viewable by everyone" ON "public"."profiles" FOR SELECT USING (true);



CREATE POLICY "Reporters and admins can view listing reports" ON "public"."listing_reports" FOR SELECT TO "authenticated" USING ((("reporter_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Seller reviews are publicly readable" ON "public"."seller_reviews" FOR SELECT TO "authenticated", "anon" USING (true);



CREATE POLICY "Sellers can view counts for their own listings" ON "public"."listing_views" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."listings" "l"
  WHERE (("l"."id" = "listing_views"."listing_id") AND ("l"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Users and admins can view relevant blocks" ON "public"."user_blocks" FOR SELECT TO "authenticated" USING ((("blocker_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("blocked_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Users and admins view support tickets" ON "public"."support_tickets" FOR SELECT TO "authenticated" USING ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
   FROM "public"."admin_users" "a"
  WHERE ("a"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Users can create their own blocks" ON "public"."user_blocks" FOR INSERT TO "authenticated" WITH CHECK (("blocker_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can create their own contact details" ON "public"."user_contact_details" FOR INSERT TO "authenticated" WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can delete their own blocks" ON "public"."user_blocks" FOR DELETE TO "authenticated" USING (("blocker_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can delete their own chat messages" ON "public"."messages" FOR DELETE TO "authenticated" USING ((("sender_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."conversations" "c"
  WHERE (("c"."id" = "messages"."conversation_id") AND ((( SELECT "auth"."uid"() AS "uid") = "c"."buyer_id") OR (( SELECT "auth"."uid"() AS "uid") = "c"."seller_id")))))));



CREATE POLICY "Users can delete their own contact details" ON "public"."user_contact_details" FOR DELETE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can insert their own profile" ON "public"."profiles" FOR INSERT TO "authenticated" WITH CHECK (("id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can remove their own favorites" ON "public"."favorites" FOR DELETE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "Users can remove their own reactions" ON "public"."message_reactions" FOR DELETE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can save their own favorites" ON "public"."favorites" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "Users can submit listing reports" ON "public"."listing_reports" FOR INSERT TO "authenticated" WITH CHECK ((("reporter_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."listings" "l"
  WHERE (("l"."id" = "listing_reports"."listing_id") AND ("l"."status" = 'active'::"text") AND ("l"."user_id" <> ( SELECT "auth"."uid"() AS "uid")))))));



CREATE POLICY "Users can submit own verification requests" ON "public"."seller_verification_requests" FOR INSERT TO "authenticated" WITH CHECK ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("status" = 'pending'::"text") AND ("reviewed_at" IS NULL) AND ("reviewed_by" IS NULL) AND ("admin_note" IS NULL) AND ("document_path" ~~ ((( SELECT "auth"."uid"() AS "uid"))::"text" || '/%'::"text"))));



CREATE POLICY "Users can submit reports about chat participants" ON "public"."user_reports" FOR INSERT TO "authenticated" WITH CHECK ("private"."can_submit_chat_report"("conversation_id", "reporter_id", "reported_user_id", "message_id"));



CREATE POLICY "Users can update their own blocks" ON "public"."user_blocks" FOR UPDATE TO "authenticated" USING (("blocker_id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("blocker_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can update their own contact details" ON "public"."user_contact_details" FOR UPDATE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can update their own profile" ON "public"."profiles" FOR UPDATE TO "authenticated" USING (("id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can view own verification requests" ON "public"."seller_verification_requests" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can view their own favorites" ON "public"."favorites" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "Users create their own support tickets" ON "public"."support_tickets" FOR INSERT TO "authenticated" WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users read own notifications" ON "public"."user_notifications" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "Users update own notifications" ON "public"."user_notifications" FOR UPDATE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "Visitors can record active listing views" ON "public"."listing_views" FOR INSERT TO "authenticated", "anon" WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."listings" "l"
  WHERE (("l"."id" = "listing_views"."listing_id") AND ("l"."status" = 'active'::"text") AND ((( SELECT "auth"."uid"() AS "uid") IS NULL) OR ("l"."user_id" <> ( SELECT "auth"."uid"() AS "uid")))))));



ALTER TABLE "public"."admin_audit_logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."admin_users" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."conversations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."favorites" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."listing_reports" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."listing_risk_flags" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."listing_views" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."listings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."message_reactions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."messages" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."seller_reviews" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."seller_verification_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."support_tickets" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_blocks" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_contact_details" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_moderation" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_notifications" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_reports" ENABLE ROW LEVEL SECURITY;


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



REVOKE ALL ON FUNCTION "private"."create_listing_expiry_reminders"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."enforce_listing_rate_limit"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."enforce_message_rate_limit"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."scan_listing_risk"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."guard_profile_phone_verification"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_profile_phone_verification"() TO "service_role";



GRANT ALL ON FUNCTION "public"."guard_profile_trust_fields"() TO "anon";
GRANT ALL ON FUNCTION "public"."guard_profile_trust_fields"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_profile_trust_fields"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."user_has_listing_conversation"(uuid) FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."user_has_listing_conversation"(uuid) TO "authenticated";

GRANT USAGE ON SCHEMA "private" TO "authenticated";
REVOKE ALL ON FUNCTION "private"."can_submit_chat_report"(uuid, uuid, uuid, uuid) FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "private"."can_submit_chat_report"(uuid, uuid, uuid, uuid) TO "authenticated";






REVOKE ALL ON FUNCTION "public"."protect_message_content_from_read_updates"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."protect_message_content_from_read_updates"() TO "service_role";



GRANT ALL ON FUNCTION "public"."refresh_listing_expiry_on_reactivation"() TO "anon";
GRANT ALL ON FUNCTION "public"."refresh_listing_expiry_on_reactivation"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."refresh_listing_expiry_on_reactivation"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."rls_auto_enable"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rls_auto_enable"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_updated_at"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."sync_profile_phone_verification"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sync_profile_phone_verification"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."sync_seller_identity_verification"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sync_seller_identity_verification"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."validate_seller_review"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."validate_seller_review"() TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."admin_audit_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."admin_audit_logs" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."admin_users" TO "authenticated";
GRANT ALL ON TABLE "public"."admin_users" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."conversations" TO "authenticated";
GRANT ALL ON TABLE "public"."conversations" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."favorites" TO "authenticated";
GRANT ALL ON TABLE "public"."favorites" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."listing_reports" TO "authenticated";
GRANT ALL ON TABLE "public"."listing_reports" TO "service_role";



GRANT ALL ON TABLE "public"."listing_risk_flags" TO "service_role";
GRANT SELECT,UPDATE ON TABLE "public"."listing_risk_flags" TO "authenticated";



GRANT SELECT,INSERT,MAINTAIN ON TABLE "public"."listing_views" TO "anon";
GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."listing_views" TO "authenticated";
GRANT ALL ON TABLE "public"."listing_views" TO "service_role";



GRANT SELECT,MAINTAIN ON TABLE "public"."listings" TO "anon";
GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."listings" TO "authenticated";
GRANT ALL ON TABLE "public"."listings" TO "service_role";



GRANT ALL ON TABLE "public"."message_reactions" TO "service_role";
GRANT SELECT,INSERT,DELETE ON TABLE "public"."message_reactions" TO "authenticated";



GRANT SELECT,INSERT,DELETE,MAINTAIN ON TABLE "public"."messages" TO "authenticated";
GRANT ALL ON TABLE "public"."messages" TO "service_role";



GRANT UPDATE("read_at") ON TABLE "public"."messages" TO "authenticated";



GRANT SELECT,MAINTAIN ON TABLE "public"."profiles" TO "anon";
GRANT SELECT,INSERT,DELETE,MAINTAIN ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



GRANT UPDATE("display_name") ON TABLE "public"."profiles" TO "authenticated";



GRANT UPDATE("avatar_url") ON TABLE "public"."profiles" TO "authenticated";



GRANT UPDATE("bio") ON TABLE "public"."profiles" TO "authenticated";



GRANT UPDATE("location") ON TABLE "public"."profiles" TO "authenticated";



GRANT ALL ON TABLE "public"."seller_reviews" TO "service_role";
GRANT SELECT ON TABLE "public"."seller_reviews" TO "anon";
GRANT SELECT,INSERT ON TABLE "public"."seller_reviews" TO "authenticated";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."seller_verification_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."seller_verification_requests" TO "service_role";



GRANT ALL ON TABLE "public"."support_tickets" TO "service_role";
GRANT SELECT ON TABLE "public"."support_tickets" TO "authenticated";



GRANT INSERT("user_id") ON TABLE "public"."support_tickets" TO "authenticated";



GRANT INSERT("email") ON TABLE "public"."support_tickets" TO "authenticated";



GRANT INSERT("subject") ON TABLE "public"."support_tickets" TO "authenticated";



GRANT INSERT("category") ON TABLE "public"."support_tickets" TO "authenticated";



GRANT INSERT("message") ON TABLE "public"."support_tickets" TO "authenticated";



GRANT UPDATE("status") ON TABLE "public"."support_tickets" TO "authenticated";



GRANT UPDATE("admin_reply") ON TABLE "public"."support_tickets" TO "authenticated";



GRANT UPDATE("updated_at") ON TABLE "public"."support_tickets" TO "authenticated";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."user_blocks" TO "authenticated";
GRANT ALL ON TABLE "public"."user_blocks" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."user_contact_details" TO "authenticated";
GRANT ALL ON TABLE "public"."user_contact_details" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."user_moderation" TO "authenticated";
GRANT ALL ON TABLE "public"."user_moderation" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."user_notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."user_notifications" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."user_reports" TO "authenticated";
GRANT ALL ON TABLE "public"."user_reports" TO "service_role";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";







