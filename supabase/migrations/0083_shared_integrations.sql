-- Shared (app-wide) integrations, managed in Admin → Settings → Integrations:
-- Apple Music Charts, Chartmetric / Soundcharts, Crate Request.
-- One jsonb per provider. API keys inside are AES-256-GCM encrypted by the app
-- (EMAIL_CREDENTIALS_KEY) and never returned to the browser.
-- DJ-personal pools stay in each DJ's radar_state (Drive Radar → My Connections).
alter table platform_settings add column if not exists integrations jsonb not null default '{}'::jsonb;
