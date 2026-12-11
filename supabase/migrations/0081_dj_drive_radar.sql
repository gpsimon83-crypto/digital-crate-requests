-- DJ Drive Radar: each DJ's private download planner.
-- Only metadata is stored (artist, title, version, BPM, file path). No audio,
-- and nothing on the DJ's drive is changed. All access goes through the app's
-- DJ-checked API routes (service role); row level security blocks direct access.

create table if not exists radar_library_tracks (
  id uuid primary key default gen_random_uuid(),
  dj_id uuid not null references djs(id) on delete cascade,
  -- A new import or scan writes under its own id and only replaces the
  -- current one when it finishes, so an interrupted scan keeps the last one.
  import_id text not null,
  source text not null check (source in ('csv', 'scan')),
  artist text not null,
  title text not null,
  version_raw text,
  bpm numeric,
  file_path text,
  imported_at timestamptz not null default now()
);
create index if not exists radar_library_tracks_dj_import_idx on radar_library_tracks (dj_id, import_id);

create table if not exists radar_chart_snapshots (
  id uuid primary key default gen_random_uuid(),
  dj_id uuid not null references djs(id) on delete cascade,
  source text not null,
  chart text not null default 'Top 40',
  territory text not null default 'US',
  chart_date date not null,
  entries jsonb not null default '[]'::jsonb,
  origin text not null default 'manual' check (origin in ('manual', 'live', 'fixture')),
  imported_at timestamptz not null default now(),
  unique (dj_id, source, chart, territory, chart_date)
);
create index if not exists radar_chart_snapshots_dj_idx on radar_chart_snapshots (dj_id, chart_date desc);

-- Corrections, queue, watchlist, pool checks, scoring weights and import history.
create table if not exists radar_state (
  dj_id uuid primary key references djs(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table radar_library_tracks enable row level security;
alter table radar_chart_snapshots enable row level security;
alter table radar_state enable row level security;
