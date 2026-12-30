-- Monthly DJ Schedule (booking agent) + Agents page.
--
-- Availability stays in the members area (WordPress Availability Hub) and is
-- read through its partner-key feed; confirmations go back through the Hub.
-- These tables only hold what the CRM adds: which Hub account is which DJ,
-- the office's placement notes, the current draft per month, and a log of
-- agent runs. Everything is staff-only: RLS on, no policies (server only).

-- Which members-area (WordPress) account is which CRM DJ. Confirmed by staff, never guessed from names.
create table if not exists dj_hub_links (
  dj_id uuid primary key references djs(id) on delete cascade,
  wp_user_id bigint not null unique check (wp_user_id > 0),
  linked_by uuid references auth.users(id) on delete set null,
  linked_at timestamptz not null default now()
);

-- Office placement notes per DJ. Blank means "not assessed yet": nothing is filled in for you.
create table if not exists dj_placement (
  dj_id uuid primary key references djs(id) on delete cascade,
  strengths text[] not null default '{}',
  readiness text check (readiness is null or readiness in ('solo_regular', 'busier_room', 'paired')),
  note text check (note is null or char_length(note) <= 500),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- What a venue location asks for: a confirmed requirement or a preference, optionally only on some weekdays.
-- (One-off requests for a single night stay in venue_night_plans.dj_request_id.)
create table if not exists venue_dj_demand (
  id uuid primary key default uuid_generate_v4(),
  venue_id uuid not null references venues(id) on delete cascade,
  location_id text not null default '',
  dj_id uuid not null references djs(id) on delete cascade,
  kind text not null check (kind in ('required', 'preferred')),
  weekdays smallint[] check (weekdays is null or weekdays <@ array[0,1,2,3,4,5,6]::smallint[]),
  note text check (note is null or char_length(note) <= 300),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_venue_dj_demand_venue on venue_dj_demand (venue_id, location_id);

-- What kind of night a venue location runs (matched against DJ strengths), optionally per weekday.
create table if not exists venue_shift_tags (
  id uuid primary key default uuid_generate_v4(),
  venue_id uuid not null references venues(id) on delete cascade,
  location_id text not null default '',
  weekday smallint check (weekday is null or weekday between 0 and 6),
  tag text not null check (char_length(tag) between 2 and 40),
  unique (venue_id, location_id, weekday, tag)
);

-- The current draft for a month: one row per shift. Regenerating replaces only rows that are not locked or approved.
create table if not exists schedule_items (
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  shift_key text not null check (char_length(shift_key) <= 120),
  source text not null check (source in ('hub', 'residency')),
  night_id text,
  residency_gig_id uuid references residency_gigs(id) on delete cascade,
  venue_id uuid references venues(id) on delete set null,
  location_id text not null default '',
  shift_date date not null,
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null check (status in ('proposed', 'open', 'already', 'approved')),
  dj_id uuid references djs(id) on delete set null,
  backup_dj_id uuid references djs(id) on delete set null,
  locked boolean not null default false,
  availability text,
  reasons jsonb not null default '[]'::jsonb,
  blockers jsonb not null default '[]'::jsonb,
  info jsonb not null default '{}'::jsonb,
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (month, shift_key)
);

create table if not exists schedule_drafts (
  month text primary key check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  generated_at timestamptz not null default now(),
  generated_by text,
  counts jsonb not null default '{}'::jsonb,
  needs jsonb not null default '{}'::jsonb
);

-- Every run of every agent (the booking agent, calendar syncs, the members-area link…), for the Agents page.
create table if not exists agent_runs (
  id uuid primary key default uuid_generate_v4(),
  agent text not null check (char_length(agent) <= 60),
  status text not null check (status in ('ok', 'warning', 'error')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  summary text check (summary is null or char_length(summary) <= 500),
  error text check (error is null or char_length(error) <= 1000),
  meta jsonb not null default '{}'::jsonb
);
create index if not exists idx_agent_runs_agent_time on agent_runs (agent, started_at desc);

alter table dj_hub_links enable row level security;
alter table dj_placement enable row level security;
alter table venue_dj_demand enable row level security;
alter table venue_shift_tags enable row level security;
alter table schedule_items enable row level security;
alter table schedule_drafts enable row level security;
alter table agent_runs enable row level security;

-- Who may use the Monthly DJ Schedule and the Agents page besides the owner role (named logins only).
create table if not exists schedule_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  note text,
  added_at timestamptz not null default now()
);
alter table schedule_access enable row level security;
