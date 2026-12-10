-- The look of every email the CRM sends from a project, automation or the
-- system (Communications → Settings → Email look): logo, colors and whether
-- a link on its own line shows as a button. Empty = the built-in look.
alter table platform_settings add column if not exists email_style jsonb;
