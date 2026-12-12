-- Plan Your Event (client portal): saved package choices and quotes, the
-- online booking settings, and the three school dance tiers.
-- Safe to run again.

-- 1) One saved plan per event: the client's answers, package, add-ons and
--    the quote they were shown (frozen with its prices and expiry), plus
--    where their online booking stands. Booking is only "confirmed" on the
--    event itself, after the agreement is signed and the deposit is
--    verified on the server (QuickBooks invoice recorded paid, or a
--    signature-verified Stripe payment).
create table if not exists event_plans (
  event_id uuid primary key references events(id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  package_id uuid references packages(id) on delete set null,
  addon_ids jsonb not null default '[]'::jsonb,
  quote jsonb,
  quote_expires_at timestamptz,
  state text not null default 'draft'
    check (state in ('draft', 'saved', 'awaiting_agreement', 'awaiting_deposit', 'payment_pending', 'confirmed', 'conflict')),
  reserve_key text,
  reserved_at timestamptz,
  deposit_requested_at timestamptz,
  pay_link_opened_at timestamptz,
  call_meeting_id uuid references event_meetings(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table event_plans enable row level security;

-- 2) Online booking settings (Company Settings → Online booking):
--    {"enabled": bool, "depositType": "percent"|"flat", "depositValue": number,
--     "quoteValidDays": number, "agreementTemplateId": uuid|null}
alter table platform_settings add column if not exists plan_settings jsonb not null default '{}'::jsonb;

-- 3) School dance tiers: Essentials $850, Experience $1,050, Premier $1,350
--    (3 hours each). Updates the School Essentials / School Plus / School
--    Signature packages added by migration 0074 (matched by seed_key, then
--    name) so there's still one set of school packages; adds any that are
--    missing. What each package includes is recorded in packages.entitlements
--    (live_requests = advance QR song requests through Crate Request,
--    lighting = upgraded lighting and uplighting, dj_towers, separate_sound).
--    Catalog add-ons for the same things are linked as included, so they're
--    never charged twice. Uplighting copy carries no fixture counts.
do $$
declare
  rev constant text := 'schools-plan-2026-12';
  spec jsonb;
  pid uuid;
  cid uuid;
  a record;
  pos int := 0;
  report text := '';
begin
  if to_regclass('public.catalog_revisions') is null then
    raise exception 'Run 0066_services_catalog_payouts.sql and 0074_school_events_portal.sql first';
  end if;
  if exists (select 1 from catalog_revisions where key = rev) then
    return;
  end if;

  insert into service_categories (slug, name, position) values ('school-events', 'School Events', 3) on conflict (slug) do nothing;
  select id into cid from service_categories where slug = 'school-events';

  for spec in select * from jsonb_array_elements($json$[
    {"key":"school-essentials","old":"school-essentials","name":"Essentials","price":850,
     "description":"A live DJ and MC for your dance with clean music, professional sound, a wireless mic and dance-floor lighting.",
     "features":["Up to 3 hours of live DJ mixing","DJ and MC","Clean music","Professional sound","Wireless microphone","Dance-floor lighting"],
     "ent":{"live_requests":false,"lighting":false,"dj_towers":false,"separate_sound":false}},
    {"key":"school-experience","old":"school-plus","name":"Experience","price":1050,
     "description":"Everything in Essentials, plus upgraded lighting, uplighting around the room and advance student song requests by QR code.",
     "features":["Everything in Essentials","Upgraded lighting","Uplighting around the room","Advance QR song requests from students, reviewed by your DJ"],
     "ent":{"live_requests":true,"lighting":true,"dj_towers":false,"separate_sound":false}},
    {"key":"school-premier","old":"school-signature","name":"Premier","price":1350,
     "description":"Everything in Experience, plus illuminated DJ towers and separate background sound for an entrance, lobby or photo area.",
     "features":["Everything in Experience","Illuminated DJ towers","Separate background sound for an entrance, lobby or photo area"],
     "ent":{"live_requests":true,"lighting":true,"dj_towers":true,"separate_sound":true}}
  ]$json$::jsonb) loop
    pid := null;
    select id into pid from packages where seed_key = spec->>'key';
    if pid is null then select id into pid from packages where seed_key = spec->>'old'; end if;
    if pid is null then select id into pid from packages where lower(name) = lower(spec->>'name') and exists (select 1 from package_category_links l where l.package_id = packages.id and l.category_id = cid) limit 1; end if;

    if pid is null then
      insert into packages (name, description, price, hours, features, position, is_active, seed_key, pricing_type, payout_type, payout_percent, entitlements)
      values (spec->>'name', spec->>'description', (spec->>'price')::numeric, 3, spec->'features', 10 + pos, true, spec->>'key', 'fixed', 'percent', 55, spec->'ent')
      returning id into pid;
      report := report || format('%s: added at $%s. ', spec->>'name', spec->>'price');
    else
      update packages set
          name = spec->>'name', description = spec->>'description', price = (spec->>'price')::numeric, hours = 3,
          features = spec->'features', pricing_type = 'fixed', is_active = true, seed_key = spec->>'key',
          entitlements = coalesce(entitlements, '{}'::jsonb) || (spec->'ent'), updated_at = now()
        where id = pid;
      report := report || format('%s: updated to $%s. ', spec->>'name', spec->>'price');
    end if;

    insert into package_category_links (package_id, category_id, position) values (pid, cid, pos)
      on conflict (package_id, category_id) do update set position = excluded.position;

    -- Catalog add-ons this package already includes: shown as Included, never charged again.
    for a in select id, name from package_addons where is_active loop
      if ((spec->'ent'->>'lighting')::boolean and a.name ~* '(uplight|lighting upgrade|upgraded lighting|intelligent light)')
         or ((spec->'ent'->>'dj_towers')::boolean and a.name ~* '(tower|facade|fa[cç]ade)')
         or ((spec->'ent'->>'separate_sound')::boolean and a.name ~* '(second sound|additional sound|separate sound|background (sound|music)|cocktail|lobby|ceremony sound)')
         or ((spec->'ent'->>'live_requests')::boolean and a.name ~* '(qr|song request)') then
        insert into package_included_addons (package_id, addon_id) values (pid, a.id) on conflict do nothing;
      end if;
    end loop;
    pos := pos + 1;
  end loop;

  raise notice 'School tiers: %', report;
  insert into catalog_revisions (key, notes) values (rev, 'School Essentials / Experience / Premier. ' || report);
end $$;
