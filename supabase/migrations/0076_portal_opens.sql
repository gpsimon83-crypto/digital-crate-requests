-- When the client (or a school's staff) opens an event's portal page: the
-- first time, the latest time, and how many visits (a visit = an open after
-- 30 minutes away). Staff previews aren't counted. Each visit is also in the
-- project's activity log. Safe to run again.
alter table events add column if not exists portal_first_opened_at timestamptz;
alter table events add column if not exists portal_last_opened_at timestamptz;
alter table events add column if not exists portal_open_count integer not null default 0;
alter table events add column if not exists portal_last_opened_by text;

-- Email template: invite an inquiring client to their portal and their
-- package options. Pick it in a project's Activity → compose (Use a
-- template…); the links fill in for that project. Edit it in Library.
insert into library_items (title, category, subject, body)
select
  'Portal Invite: Your Package Options',
  'email_template',
  'Your Digital Crate DJs portal and package options',
  E'Hi {{client_first_name}},\n\nThank you for reaching out about {{event_type}} on {{event_date}}! We''ve set up your own client portal, where everything for your event lives in one place.\n\n[See your package options]({{package_link}})\nPick the one that fits and request it. We''ll confirm availability for your date and send your quote.\n\n[Open your portal]({{portal_link}})\nFollow your booking step by step, sign your contract, pay securely, plan your music and timeline, and message us, all in one place.\n\nFirst time signing in? [Create your portal account]({{portal_signup_link}}) using this email address.\n\nYour date is locked in once your contract is signed and your deposit is paid. Popular dates book up early, so we recommend not waiting too long.\n\nWhen you sign in, tap "Take the tour" for a one-minute walkthrough.\n\nQuestions? Just reply to this email.\n\n{{company_name}}'
where not exists (select 1 from library_items where title = 'Portal Invite: Your Package Options' and category = 'email_template');

-- Optional: send it automatically to every new lead. Seeded OFF; turn it on
-- in Admin → Automations after reading the copy.
insert into automations (name, trigger, conditions, actions, is_active)
select
  'Portal invite for new inquiries',
  'lead_created',
  '[]'::jsonb,
  jsonb_build_array(jsonb_build_object('type', 'send_email', 'templateId', li.id)),
  false
from library_items li
where li.title = 'Portal Invite: Your Package Options' and li.category = 'email_template'
  and not exists (select 1 from automations where name = 'Portal invite for new inquiries');
