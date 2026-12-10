import { createAdminClient } from "@/lib/supabase/admin";
import {
  listActiveAutomationsForTrigger,
  listActiveDateBasedAutomations,
  hasAutomationRunForEvent,
  recordAutomationRun,
  type AutomationCondition,
  type AutomationAction,
  type AutomationRow
} from "@/lib/data/automations";
import { createTask } from "@/lib/data/tasks";
import { getLibraryItem } from "@/lib/data/library";
import { getEmailAccountWithSecretForDj } from "@/lib/data/email-accounts";
import { sendEmailFromAccount } from "@/lib/send-email";
import { officeCopyFor, officeInbox } from "@/lib/office-copy";
import { sendSystemEmail, systemEmailAddress, systemEmailReady } from "@/lib/send-system-email";
import { recordOutboundMessage } from "@/lib/data/email";
import { flagDeliveryFailure } from "@/lib/notify-submission";
import { fillMergeFields, packageLinkFor, type MergeContext } from "@/lib/merge-fields";
import { isSchoolEvent } from "@/lib/venue/school-server";
import { isStaffRole, accountRole } from "@/lib/roles";
import { TRIGGERS, parseDateTrigger } from "@/lib/automation-capabilities";
import type { EventCategory } from "@/lib/event-category";

export { TRIGGERS };

const OFFICE_NAME = "Digital Crate DJs";

const EVENT_SELECT =
  "id, event_code, client_id, title, event_type, event_category, service_type, status, event_status, starts_at, ends_at, created_at, contract_status, quoted_amount, final_amount, dj_id, venue_id, djs(display_name), venues(name), clients(first_name, last_name, company_name, email, referral_source)";

interface EventContext {
  id: string;
  event_code: string;
  client_id: string | null;
  title: string | null;
  event_type: string | null;
  event_category: EventCategory | null;
  service_type: string | null;
  status: string;
  event_status: string;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  contract_status: "none" | "draft" | "sent" | "signed" | "void";
  quoted_amount: number | null;
  final_amount: number | null;
  dj_id: string | null;
  djs: { display_name: string } | null;
  venues: { name: string } | null;
  clients: { first_name: string | null; last_name: string | null; company_name: string | null; email: string | null; referral_source?: string | null } | null;
  hasDepositPayment: boolean;
  balancePaid: boolean;
}

async function loadEventContext(eventId: string): Promise<EventContext | null> {
  const db = createAdminClient();
  const { data: event, error } = await db.from("events").select(EVENT_SELECT).eq("id", eventId).single();
  if (error || !event) return null;

  const { data: deposit } = await db.from("payments").select("id").eq("event_id", eventId).eq("kind", "deposit").eq("status", "succeeded").limit(1).maybeSingle();
  const { data: payments } = await db.from("payments").select("amount_cents").eq("event_id", eventId).eq("status", "succeeded");

  const raw = event as unknown as Omit<EventContext, "hasDepositPayment" | "balancePaid">;
  const totalDue = Math.round((raw.final_amount ?? raw.quoted_amount ?? 0) * 100);
  const totalPaid = (payments ?? []).reduce((sum, p) => sum + p.amount_cents, 0);
  const balancePaid = totalDue <= 0 || totalPaid >= totalDue;

  return { ...raw, hasDepositPayment: !!deposit, balancePaid };
}

function conditionField(event: EventContext, field: string, extra: Record<string, string>): string {
  switch (field) {
    case "event_type":
      return event.event_category ?? "";
    case "service_type":
      return event.service_type ?? "";
    case "status":
      return event.status;
    case "event_status":
      return event.event_status;
    case "contract_signed":
      return event.contract_status === "signed" ? "yes" : "no";
    case "deposit_paid":
      return event.hasDepositPayment ? "yes" : "no";
    case "balance_paid":
      return event.balancePaid ? "yes" : "no";
    case "payment_kind":
      return extra.payment_kind ?? "";
    default:
      return "";
  }
}

function conditionsMatch(event: EventContext, conditions: AutomationCondition[], extra: Record<string, string>): boolean {
  return conditions.every((c) => {
    const actual = conditionField(event, c.field, extra).toLowerCase();
    const expected = c.value.toLowerCase();
    return c.operator === "equals" ? actual === expected : actual !== expected;
  });
}

async function getReviewUrl(): Promise<string | undefined> {
  const db = createAdminClient();
  const { data } = await db.from("platform_settings").select("review_url").eq("id", true).maybeSingle();
  return data?.review_url ?? undefined;
}

function buildMergeContext(event: EventContext, origin: string, reviewUrl?: string, school = false): MergeContext {
  const client = event.clients;
  const clientName = client ? client.company_name || [client.first_name, client.last_name].filter(Boolean).join(" ") : undefined;
  return {
    reviewLink: reviewUrl,
    clientFirstName: client?.first_name ?? clientName,
    clientFullName: clientName,
    eventType: event.event_type ?? undefined,
    eventDate: event.starts_at ? new Date(event.starts_at).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }) : undefined,
    eventTime: event.starts_at ? new Date(event.starts_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : undefined,
    eventEndTime: event.ends_at ? new Date(event.ends_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : undefined,
    venueName: event.venues?.name ?? undefined,
    djName: event.djs?.display_name ?? undefined,
    portalLink: `${origin}/portal/events/${event.id}`,
    packageLink: packageLinkFor(origin, event.id, school),
    signupLink: `${origin}/portal/signup`,
    eventCode: event.event_code
  };
}

async function runAction(action: AutomationAction, event: EventContext, origin: string): Promise<string> {
  switch (action.type) {
    case "create_task": {
      const dueDate = action.dueInDays != null ? new Date(Date.now() + action.dueInDays * 86400000).toISOString().slice(0, 10) : null;
      await createTask(event.id, { title: action.title, dueDate });
      return `Created task "${action.title}"`;
    }
    case "notify_staff": {
      const db = createAdminClient();
      const { data } = await db.auth.admin.listUsers();
      const staffIds = (data?.users ?? []).filter((u) => isStaffRole(accountRole(u))).map((u) => u.id);
      if (staffIds.length === 0) return "No staff users to notify";
      await db.from("notifications").insert(
        staffIds.map((userId) => ({
          user_id: userId,
          type: "automation",
          title: action.title,
          body: action.body ?? null,
          entity_type: "event",
          entity_id: event.id,
          event_id: event.id
        }))
      );
      return `Notified ${staffIds.length} staff member${staffIds.length === 1 ? "" : "s"}`;
    }
    case "send_email": {
      const clientEmail = event.clients?.email;
      if (!clientEmail) return "Skipped — no client email on file";
      const template = await getLibraryItem(action.templateId);
      if (!template || !template.body) return "Skipped — email template not found";

      const reviewUrl = await getReviewUrl();
      const school = event.event_category === "school_dance" || (await isSchoolEvent(createAdminClient(), event as { venue_id?: string | null; event_category?: string | null }).catch(() => false));
      const ctx = buildMergeContext(event, origin, reviewUrl, school);
      // The project tag lets the client's reply be filed back into this project's thread.
      const tag = `[${event.event_code}]`;
      const filled = fillMergeFields(template.subject || event.title || "Update from Digital Crate DJs", ctx).trim();
      const subject = filled.includes(tag) ? filled : `${filled} ${tag}`;
      const body = fillMergeFields(template.body, ctx);

      try {
        // Sent by the project's DJ when they have a connected mailbox,
        // otherwise by the office (new leads usually have no DJ yet).
        const account = event.dj_id ? await getEmailAccountWithSecretForDj(event.dj_id) : null;
        if (account) {
          const bcc = await officeCopyFor(createAdminClient(), event.clients, event.djs?.display_name); // DCDJ clients copy the office
          const messageId = await sendEmailFromAccount(account, { eventId: event.id, to: clientEmail, subject, text: body, fromName: event.djs?.display_name, bcc });
          await recordOutboundMessage({ eventId: event.id, clientId: event.client_id, fromEmail: account.emailAddress, fromName: event.djs?.display_name, toEmail: clientEmail, subject, body, resendMessageId: messageId, sentByUserId: null });
          return `Sent "${template.title}" to ${clientEmail} from ${event.djs?.display_name ?? "the DJ"}`;
        }
        if (!systemEmailReady()) throw new Error("no DJ mailbox to send from, and the office email isn't set up");
        const inbox = await officeInbox(createAdminClient());
        const fullBody = `${body}\n\n${OFFICE_NAME}\n${inbox}\n\nYou can also reply in your client portal: ${origin}/portal/events/${event.id}`;
        const sentId = await sendSystemEmail({ eventId: event.id, to: clientEmail, subject, text: fullBody, fromName: OFFICE_NAME, replyTo: inbox });
        if (!sentId) throw new Error("the office email isn't set up");
        await recordOutboundMessage({ eventId: event.id, clientId: event.client_id, fromEmail: systemEmailAddress() ?? inbox, fromName: OFFICE_NAME, toEmail: clientEmail, subject, body: fullBody, resendMessageId: sentId, sentByUserId: null });
        return `Sent "${template.title}" to ${clientEmail} from the office`;
      } catch (err) {
        const reason = err instanceof Error ? err.message : "unknown error";
        // Never silent: the bell tells staff to send it by hand.
        await flagDeliveryFailure({ eventId: event.id, title: `Automatic email "${template.title}" didn't send`, body: `To: ${clientEmail} — ${reason}. Send it from the project's Messages instead.` });
        throw new Error(`"${template.title}" didn't send: ${reason}`);
      }
    }
    case "unlock_music_plan": {
      if (event.event_category !== "wedding") return "Skipped — not a wedding";
      const db = createAdminClient();
      await db.from("events").update({ wedding_music_plan_sent_at: new Date().toISOString() }).eq("id", event.id);
      return "Unlocked Wedding Music Plan in client portal";
    }
    default:
      return "Unknown action type";
  }
}

/**
 * Fires every active automation registered for `trigger`. Best-effort and
 * non-blocking for the caller — one automation erroring never stops
 * another, and this never throws back into the action that triggered it
 * (mirrors the soft-no-op pattern used for SMS/activity logging elsewhere
 * in this codebase).
 *
 * `extra` carries per-firing context that isn't a column on `events` —
 * today just the payment's own `kind`, since "was this payment the
 * deposit" only exists at the moment the payment_received trigger fires.
 */
export async function runAutomations(
  trigger: (typeof TRIGGERS)[number]["value"],
  eventId: string,
  origin: string,
  extra: Record<string, string> = {}
): Promise<void> {
  try {
    // Test projects never run automations (no emails, texts or tasks from them).
    const { isTestEvent } = await import("@/lib/test-projects");
    if (await isTestEvent(createAdminClient(), eventId)) return;
    const automations = await listActiveAutomationsForTrigger(trigger);
    if (automations.length === 0) return;

    const ctx = await loadEventContext(eventId);
    if (!ctx) return;

    for (const automation of automations as AutomationRow[]) {
      await runOne(automation, ctx, origin, extra);
    }
  } catch {
    // best-effort — automations never block the flow that triggered them
  }
}

function daysBetween(from: Date, to: Date): number {
  const ms = to.getTime() - from.getTime();
  return Math.round(ms / 86400000);
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * Checked once daily (see /api/cron/daily-automations) rather than fired
 * instantly — these automations aren't tied to something happening, just
 * to the calendar. Every confirmed event is compared against every active
 * date-based automation's day count; a match fires exactly once per event
 * (hasAutomationRunForEvent guards against the cron re-running the same
 * day and double-sending).
 */
export async function runDateBasedAutomations(origin: string): Promise<{ checked: number; ran: number }> {
  const automations = await listActiveDateBasedAutomations();
  if (automations.length === 0) return { checked: 0, ran: 0 };

  const db = createAdminClient();
  const { realOnly } = await import("@/lib/test-projects");
  const { data: events } = await (await realOnly(db, db.from("events").select("id, starts_at, created_at").eq("event_status", "confirmed")));
  if (!events || events.length === 0) return { checked: 0, ran: 0 };

  const today = startOfDay(new Date());
  let ran = 0;

  for (const automation of automations as AutomationRow[]) {
    const parsed = parseDateTrigger(automation.trigger);
    if (!parsed) continue;

    for (const event of events) {
      const anchor = parsed.type === "days_after_created" ? event.created_at : event.starts_at;
      if (!anchor) continue;

      const anchorDay = startOfDay(new Date(anchor));
      const diff = parsed.type === "days_before_event" ? daysBetween(today, anchorDay) : daysBetween(anchorDay, today);
      if (diff !== parsed.days) continue;

      if (await hasAutomationRunForEvent(automation.id, event.id)) continue;

      const ctx = await loadEventContext(event.id);
      if (!ctx) continue;

      await runOne(automation, ctx, origin, {});
      ran += 1;
    }
  }

  return { checked: events.length * automations.length, ran };
}

async function runOne(automation: AutomationRow, event: EventContext, origin: string, extra: Record<string, string>): Promise<void> {
  if (!conditionsMatch(event, automation.conditions, extra)) {
    await recordAutomationRun({ automationId: automation.id, eventId: event.id, status: "skipped", detail: "Conditions did not match" });
    return;
  }

  const results: { type: string; result: string }[] = [];
  try {
    for (const action of automation.actions) {
      const result = await runAction(action, event, origin);
      results.push({ type: action.type, result });
    }
    await recordAutomationRun({ automationId: automation.id, eventId: event.id, status: "ran", actionsRun: results });
  } catch (err) {
    await recordAutomationRun({
      automationId: automation.id,
      eventId: event.id,
      status: "error",
      detail: err instanceof Error ? err.message : "Unknown error",
      actionsRun: results
    });
  }
}
