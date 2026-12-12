-- Add-on prices per package, and what the wedding packages include.
-- Safe to run again.

-- 1) An add-on can cost a different amount depending on the package it's
--    added to (e.g. Ceremony costs more on a smaller package, so a smaller
--    package plus add-ons doesn't undercut a bigger one). No row = the
--    add-on's normal price. Set in Services → edit a package.
create table if not exists package_addon_prices (
  package_id uuid not null references packages(id) on delete cascade,
  addon_id uuid not null references package_addons(id) on delete cascade,
  price numeric(10, 2) not null check (price >= 0),
  updated_at timestamptz not null default now(),
  primary key (package_id, addon_id)
);
alter table package_addon_prices enable row level security;

-- 2) Elite DJ Package includes every wedding add-on (Ceremony, Wireless
--    Headset Microphones, Cocktail Hour, Room Uplighting); Premium DJ
--    Package includes Cocktail Hour. Included add-ons show as Included and
--    are never charged on top of that package.
do $$
declare
  elite uuid;
  premium uuid;
  a record;
begin
  select id into elite from packages where name ~* '^\s*elite dj package\s*$' order by is_active desc, created_at limit 1;
  select id into premium from packages where name ~* '^\s*premium dj package\s*$' order by is_active desc, created_at limit 1;
  for a in select id, name from package_addons where is_active and name ~* '^\s*(ceremony|wireless headset microphones?|cocktail hour|room up-?lighting)\s*$' loop
    if elite is not null then
      insert into package_included_addons (package_id, addon_id) values (elite, a.id) on conflict do nothing;
    end if;
    if premium is not null and a.name ~* 'cocktail hour' then
      insert into package_included_addons (package_id, addon_id) values (premium, a.id) on conflict do nothing;
    end if;
  end loop;
  raise notice 'Elite: %, Premium: %', coalesce(elite::text, 'not found'), coalesce(premium::text, 'not found');
end $$;
