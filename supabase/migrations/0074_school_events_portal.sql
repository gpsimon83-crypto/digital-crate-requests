-- High School Events Portal.
--
--  1. School staff who may sign contracts, pay and approve: venue_managers.can_sign_pay
--     (off for everyone until an admin ticks it on the school's venue page).
--  2. What a package unlocks, kept on the package and copied onto the event when
--     it's requested, so it survives package renames: packages.entitlements and
--     events.entitlements, e.g. {"live_requests": true}.
--  3. School music planning that isn't already on the event (must-play,
--     do-not-play, the timeline, load-in and day-of contacts already are):
--     events.school_music = {"cleanEdits": ..., "cleanNotes": ..., "cues": [...]}.
--  4. The school package catalog, School Essentials / Plus / Signature, in the
--     existing Services catalog (School Events category). Existing school
--     packages are matched and updated in place, never duplicated. A matching
--     package keeps the price and hours already configured; the differences
--     from the proposed values are printed below (NOTICE) and kept in
--     catalog_revisions.notes. Quotes and bookings already issued keep their
--     own frozen terms (events.package_snapshot).
-- Only adds things and runs the catalog step once; safe to run again.

alter table venue_managers add column if not exists can_sign_pay boolean not null default false;
alter table packages add column if not exists entitlements jsonb not null default '{}'::jsonb;
alter table events add column if not exists entitlements jsonb not null default '{}'::jsonb;
alter table events add column if not exists school_music jsonb not null default '{}'::jsonb;

do $$
declare
  rev constant text := 'schools-2026-12';
  spec jsonb;
  pid uuid;
  cid uuid;
  uplight uuid;
  cur record;
  pos int := 0;
  hrs numeric;
  report text := '';
begin
  if to_regclass('public.catalog_revisions') is null then
    raise exception 'Run 0066_services_catalog_payouts.sql first';
  end if;
  if exists (select 1 from catalog_revisions where key = rev) then
    return;
  end if;

  insert into service_categories (slug, name, position) values ('school-events', 'School Events', 3) on conflict (slug) do nothing;
  select id into cid from service_categories where slug = 'school-events';
  select id into uplight from package_addons where name ~* 'uplight' order by is_active desc, created_at limit 1;

  for spec in select * from jsonb_array_elements($json$[
    {"key":"school-essentials","old":"school-dance-dj","name":"School Essentials","price":850,"hours":3,"live":false,
     "description":"Live DJ mixing for your school dance, with music and timeline planning before the night, clean edits, announcements and music cues, professional sound and dance-floor lighting.",
     "features":["Pre-event music and timeline planning","Clean edits","Must-play and do-not-play lists","Announcements and scheduled music cues","Professional sound","Wireless microphone","Standard dance-floor lighting"]},
    {"key":"school-plus","old":"prom-homecoming-dj","name":"School Plus","price":1050,"hours":3,"live":true,
     "description":"Everything in School Essentials, plus live QR song requests from students, moderated by your DJ.",
     "features":["Everything in School Essentials","Live QR song requests, moderated by your DJ"]},
    {"key":"school-signature","old":"large-school-event-dj","name":"School Signature","price":1300,"hours":3,"live":true,"uplight":true,
     "description":"Everything in School Plus, plus uplighting tailored to the venue.",
     "features":["Everything in School Plus","Uplighting tailored to the venue"]}
  ]$json$::jsonb) loop
    pid := null;
    select id into pid from packages where seed_key = spec->>'key';
    if pid is null then select id into pid from packages where seed_key = spec->>'old'; end if;
    if pid is null then select id into pid from packages where lower(name) = lower(spec->>'name') order by is_active desc, created_at limit 1; end if;

    if pid is null then
      hrs := (spec->>'hours')::numeric;
      insert into packages (name, description, price, hours, features, position, is_active, seed_key, pricing_type, payout_type, payout_percent, entitlements)
      values (spec->>'name', spec->>'description', (spec->>'price')::numeric, hrs,
              jsonb_build_array(format('Up to %s hours of live DJ mixing', trim(to_char(hrs, 'FM999.9'), '.'))) || (spec->'features'),
              10 + pos, true, spec->>'key', 'starting_at', 'percent', 55,
              jsonb_build_object('live_requests', (spec->>'live')::boolean))
      returning id into pid;
      report := report || format('%s: added at $%s, %s hours. ', spec->>'name', spec->>'price', spec->>'hours');
    else
      select name, price, hours into cur from packages where id = pid;
      -- Keep a price and hours someone already set; use the proposed ones only where none is set.
      hrs := coalesce(nullif(cur.hours, 0), (spec->>'hours')::numeric);
      update packages set
          name = spec->>'name',
          description = spec->>'description',
          price = case when coalesce(cur.price, 0) > 0 then cur.price else (spec->>'price')::numeric end,
          hours = hrs,
          features = jsonb_build_array(format('Up to %s hours of live DJ mixing', trim(to_char(hrs, 'FM999.9'), '.'))) || (spec->'features'),
          pricing_type = 'starting_at',
          is_active = true,
          seed_key = spec->>'key',
          entitlements = jsonb_build_object('live_requests', (spec->>'live')::boolean),
          updated_at = now()
        where id = pid;
      report := report || format('%s (was "%s"): kept $%s and %s hours', spec->>'name', cur.name, coalesce(nullif(cur.price, 0), (spec->>'price')::numeric), hrs);
      if coalesce(cur.price, 0) > 0 and cur.price <> (spec->>'price')::numeric then
        report := report || format(' (proposed $%s)', spec->>'price');
      end if;
      if coalesce(cur.hours, 0) > 0 and cur.hours <> (spec->>'hours')::numeric then
        report := report || format(' (proposed %s hours)', spec->>'hours');
      end if;
      report := report || '. ';
    end if;

    insert into package_category_links (package_id, category_id, position) values (pid, cid, pos)
      on conflict (package_id, category_id) do update set position = excluded.position;
    if (spec->>'uplight')::boolean is true and uplight is not null then
      insert into package_included_addons (package_id, addon_id) values (pid, uplight) on conflict do nothing;
    end if;
    pos := pos + 1;
  end loop;

  -- The school offering is live mixing, music, sound and lighting: no
  -- photography or flyer add-ons in the School Events category.
  delete from addon_category_links l using package_addons a
   where l.addon_id = a.id and l.category_id = cid and a.name ~* '(photo|flyer)';

  raise notice 'School packages: %', report;
  insert into catalog_revisions (key, notes) values (rev, 'School Essentials / Plus / Signature. ' || report);
end $$;
