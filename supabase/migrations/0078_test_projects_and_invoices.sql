-- 1) Test projects on the live CRM.
--    A test project (events.is_test) and its fictional school, contacts and
--    DJ (is_test on venues, clients, djs) never: send email or texts, run
--    automations, sync to Google Calendar, block a real DJ's availability,
--    or count in reports. Real bookings still block test projects, so an
--    "unavailable date" can be tested for real.
-- 2) Quotes keep their terms: each contract remembers the price and
--    package it was issued with, so a revised quote never rewrites an
--    earlier one.
-- 3) QuickBooks invoices linked by hand (number, due date, amounts, pay
--    link). QuickBooks stays where invoices are created, edited and paid.
-- 4) Purchase orders on school projects.
-- Safe to run again.

alter table events add column if not exists is_test boolean not null default false;
alter table clients add column if not exists is_test boolean not null default false;
alter table venues add column if not exists is_test boolean not null default false;
alter table djs add column if not exists is_test boolean not null default false;
create index if not exists idx_events_is_test on events(is_test) where is_test;

-- 2) Issued terms per contract
alter table contracts add column if not exists issued_amount numeric(10, 2);
alter table contracts add column if not exists issued_deposit numeric(10, 2);
alter table contracts add column if not exists issued_package jsonb;
alter table contracts add column if not exists issued_event jsonb;
alter table contracts add column if not exists replaced_by uuid references contracts(id) on delete set null;

-- 3) QuickBooks invoice links
create table if not exists event_invoices (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  provider text not null default 'quickbooks' check (provider in ('quickbooks')),
  invoice_number text not null,
  purpose text not null default 'invoice' check (purpose in ('retainer', 'balance', 'invoice')),
  due_date date,
  total_cents integer not null default 0 check (total_cents >= 0),
  paid_cents integer not null default 0 check (paid_cents >= 0),
  pay_url text,
  note text,
  linked_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, provider, invoice_number)
);
create index if not exists idx_event_invoices_event on event_invoices(event_id, created_at);
alter table event_invoices enable row level security;

-- 4) Purchase orders
alter table events add column if not exists po_number text;
alter table events add column if not exists po_received_at timestamptz;

-- Confirming: a test project never conflicts with (or blocks) a real one's DJ.
create or replace function confirm_event_guarded(p_event_id uuid, p_allow_overlap boolean default false)
returns table(result text, conflict_event_id uuid)
language plpgsql
as $$
declare
  v_dj uuid;
  e record;
  c uuid;
begin
  select dj_id into v_dj from events where id = p_event_id;
  if not found then
    return query select 'not_found'::text, null::uuid; return;
  end if;
  if v_dj is not null then
    perform pg_advisory_xact_lock(hashtext('dj-confirm:' || v_dj::text));
  end if;
  select * into e from events where id = p_event_id for update;
  if e.status in ('confirmed', 'live') then
    return query select 'already'::text, null::uuid; return;
  end if;
  if e.dj_id is not null and e.starts_at is not null and not p_allow_overlap then
    select o.id into c from events o
    where o.dj_id = e.dj_id and o.id <> e.id and o.status in ('confirmed', 'live') and o.starts_at is not null
      -- real bookings block everyone; test bookings only block other test bookings
      and (not coalesce(o.is_test, false) or coalesce(e.is_test, false))
      and o.starts_at < coalesce(e.ends_at, e.starts_at + interval '5 hours')
      and coalesce(o.ends_at, o.starts_at + interval '5 hours') > e.starts_at
    limit 1;
    if c is not null then
      return query select 'conflict'::text, c; return;
    end if;
  end if;
  update events set status = 'confirmed', event_status = 'confirmed' where id = p_event_id;
  return query select 'confirmed'::text, null::uuid;
end;
$$;

-- The school's billing contact for a project (added by the advisor or the office).
alter table events add column if not exists billing_contact jsonb;

-- The room or space at the venue (e.g. "Main Gym"); blank until known.
alter table events add column if not exists room text;
