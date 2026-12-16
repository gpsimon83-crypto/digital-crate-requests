-- 0086: the app's own invoice for each project (the official bill; paid by card through Stripe).
--
-- One invoice per project, numbered DC-<year>-<0001>. It is built from the
-- client's package and add-ons (or the price the office set) and stays a
-- draft that follows those while nothing is sent. Sending the agreement
-- issues it: the lines, total and deposit are frozen with that agreement.
-- Voiding an unsigned agreement returns it to draft for a new one. After the
-- agreement is signed, a price change made through a change order is added
-- as its own line. What's been paid is always read from payments.
--
-- balance_rule: when the remaining balance is due, e.g.
--   {"anchor":"before_event","amount":14,"unit":"days"}
--   {"anchor":"after_signing","amount":1,"unit":"months"}
-- null means the company default (platform_settings.plan_settings.balanceDueRule).

create table if not exists client_invoices (
  event_id uuid primary key references events(id) on delete cascade,
  number text not null unique,
  revision integer not null default 1,
  status text not null default 'draft' check (status in ('draft', 'issued')),
  lines jsonb not null default '[]'::jsonb,
  total_cents integer not null default 0 check (total_cents >= 0),
  deposit_cents integer not null default 0 check (deposit_cents >= 0),
  package_name text,
  package_hours numeric,
  includes jsonb not null default '[]'::jsonb,
  source text,
  balance_rule jsonb,
  balance_rule_set_by text,
  contract_id uuid references contracts(id) on delete set null,
  issued_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table client_invoices enable row level security;
-- Read and written by the server only (service role); no client policies.

-- What an agreement was generated from, so a draft that no longer matches
-- the invoice can be flagged before it's sent.
alter table contracts add column if not exists invoice_snapshot jsonb;
