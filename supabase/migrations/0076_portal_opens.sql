-- When the client (or a school's staff) opens an event's portal page: the
-- first time, the latest time, and how many visits (a visit = an open after
-- 30 minutes away). Staff previews aren't counted. Each visit is also in the
-- project's activity log. Safe to run again.
alter table events add column if not exists portal_first_opened_at timestamptz;
alter table events add column if not exists portal_last_opened_at timestamptz;
alter table events add column if not exists portal_open_count integer not null default 0;
alter table events add column if not exists portal_last_opened_by text;
