-- Which email templates DJs may use when they email a client from a
-- project. Admins see every template; DJs only the ones turned on here.
--   Communications templates: off for DJs until you turn them on.
--   Library templates: stay on for DJs (they could already use them).
-- Safe to run again.
alter table comm_email_designs add column if not exists dj_can_use boolean not null default false;
alter table library_items add column if not exists dj_can_use boolean not null default true;
