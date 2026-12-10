-- School packages: the office's set prices and contents (replaces the
-- "keep existing price" step in 0074). Run after 0074. Safe to run again.
--
--   School Essentials  from $850   Live DJ mixing, music coordination, sound, and dance-floor lighting
--   School Plus        from $1,050 Everything in Essentials, plus live QR song requests
--   School Signature   from $1,300 Everything in Plus, plus uplighting tailored to the venue
--   All three: up to 3 hours of DJ performance.
--
-- Quotes and bookings already issued keep their own frozen terms (events.package_snapshot).

do $$
declare
  spec jsonb;
  n int;
  report text := '';
begin
  if not exists (select 1 from information_schema.columns where table_name = 'packages' and column_name = 'entitlements') then
    raise exception 'Run 0074_school_events_portal.sql first';
  end if;

  for spec in select * from jsonb_array_elements($json$[
    {"key":"school-essentials","name":"School Essentials","price":850,"live":false,
     "description":"Live DJ mixing, music coordination, sound, and dance-floor lighting for your school dance.",
     "features":["Up to 3 hours of DJ performance","Live DJ mixing","Music coordination","Sound","Dance-floor lighting"]},
    {"key":"school-plus","name":"School Plus","price":1050,"live":true,
     "description":"Everything in School Essentials, plus live QR song requests.",
     "features":["Up to 3 hours of DJ performance","Everything in School Essentials","Live QR song requests"]},
    {"key":"school-signature","name":"School Signature","price":1300,"live":true,
     "description":"Everything in School Plus, plus uplighting tailored to the venue.",
     "features":["Up to 3 hours of DJ performance","Everything in School Plus","Uplighting tailored to the venue"]}
  ]$json$::jsonb) loop
    update packages set
        name = spec->>'name',
        description = spec->>'description',
        price = (spec->>'price')::numeric,
        hours = 3,
        features = spec->'features',
        pricing_type = 'starting_at',
        is_active = true,
        entitlements = jsonb_build_object('live_requests', (spec->>'live')::boolean),
        updated_at = now()
      where seed_key = spec->>'key';
    get diagnostics n = row_count;
    report := report || format('%s: %s. ', spec->>'name', case when n > 0 then format('$%s, 3 hours', spec->>'price') else 'NOT FOUND (run 0074 first)' end);
  end loop;

  raise notice 'School packages: %', report;
  if to_regclass('public.catalog_revisions') is not null then
    insert into catalog_revisions (key, notes) values ('schools-2026-12-prices', report) on conflict (key) do update set notes = excluded.notes;
  end if;
end $$;
