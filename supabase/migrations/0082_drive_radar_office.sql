-- DJ Drive Radar office controls (Admin → Drive Radar → App settings):
-- office-wide defaults, and chart snapshots the office imports once for every DJ.
alter table platform_settings add column if not exists radar_settings jsonb;

-- Office snapshots have no DJ.
alter table radar_chart_snapshots alter column dj_id drop not null;
create unique index if not exists radar_chart_snapshots_office_uniq
  on radar_chart_snapshots (source, chart, territory, chart_date) where dj_id is null;
