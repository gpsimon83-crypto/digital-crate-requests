-- Venue types, and the School portal.
--
-- venue_type separates the kinds of venue Digital Crate DJs plays:
--   bar           bars, nightclubs, lounges: the bar portal (recurring nights,
--                 lineup, drink specials, holiday nights)
--   school        high schools, middle schools, colleges: the School portal
--   event_venue   wedding and event venues (banquet halls, hotels, barns)
--   other         corporate, churches, community centers, private homes
--
-- Existing venues are sorted once, best guess, and can be changed on each
-- venue's page: anything with the bar portal or regular nights is a bar,
-- names that read like a school are schools, the rest are event venues.
--
-- Schools also get their colors (the logo is the existing logo_url) and
-- their music rules, which apply to student song requests.
-- Only adds things; safe to run again.

alter table venues add column if not exists venue_type text not null default 'event_venue';
do $$ begin
  alter table venues add constraint venues_venue_type_check check (venue_type in ('bar', 'school', 'event_venue', 'other'));
exception when duplicate_object then null; end $$;

alter table venues add column if not exists brand_colors jsonb not null default '{}'::jsonb;
alter table venues add column if not exists music_rules jsonb not null default '{}'::jsonb;
alter table venues add column if not exists venue_type_set boolean not null default false;

update venues set venue_type = case
    when name ~* '(high school|middle school|elementary|academy|college|university|\mschool\M|\mhs\M|\mprep\M)' then 'school'
    when portal_enabled or jsonb_array_length(coalesce(recurring_nights, '[]'::jsonb)) > 0 or coalesce(array_length(calendar_names, 1), 0) > 0 then 'bar'
    else 'event_venue'
  end
where venue_type_set = false;
update venues set venue_type_set = true where venue_type_set = false;
