-- DJ walkthroughs: the office chooses which walkthroughs DJs get (all DJs or
-- chosen ones), and sees who has finished them. The walkthroughs themselves
-- live in the code (src/lib/tours.ts, listed in src/lib/dj-walkthroughs.ts).
-- Only the server (service role) reads and writes these tables.
-- Additive only; safe to run again.

create table if not exists dj_walkthrough_sends (
  tour_id text primary key,
  audience text not null default 'all' check (audience in ('all', 'some')),
  dj_ids uuid[] not null default '{}',
  sent_at timestamptz not null default now(),
  sent_by uuid references auth.users(id) on delete set null,
  active boolean not null default true
);

create table if not exists dj_walkthrough_progress (
  dj_id uuid not null references djs(id) on delete cascade,
  tour_id text not null,
  status text not null check (status in ('started', 'done')),
  updated_at timestamptz not null default now(),
  primary key (dj_id, tour_id)
);

alter table dj_walkthrough_sends enable row level security;
alter table dj_walkthrough_progress enable row level security;

comment on table dj_walkthrough_sends is 'Walkthroughs the office sent to DJs (Admin → DJ Walkthroughs).';
comment on table dj_walkthrough_progress is 'Each DJ''s progress on a sent walkthrough: started or done.';
