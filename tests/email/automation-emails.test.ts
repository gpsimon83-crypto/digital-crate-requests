import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: { via: string; args: Record<string, unknown> }[] = [];
const recorded: Record<string, unknown>[] = [];
const flagged: Record<string, unknown>[] = [];
const runs: Record<string, unknown>[] = [];
let djAccount: null | { emailAddress: string } = null;
let officeReady = true;

const EVENT = {
  id: "ev1", event_code: "LEE-0704", client_id: "c1", title: "Lee Wedding", event_type: "Wedding", event_category: "wedding",
  service_type: null, status: "inquiry", event_status: "tentative", starts_at: "2027-07-04T22:00:00Z", ends_at: null,
  created_at: "2026-12-01T00:00:00Z", contract_status: "none", quoted_amount: null, final_amount: null,
  dj_id: null as string | null, djs: null as null | { display_name: string }, venues: null,
  clients: { first_name: "Jordan", last_name: "Lee", company_name: null, email: "jordan@example.com", referral_source: null }
};

function q(table: string) {
  const self: Record<string, unknown> = {};
  const ret = () => self;
  Object.assign(self, { select: ret, eq: ret, limit: ret, order: ret });
  self.single = async () => ({ data: table === "events" ? EVENT : null, error: null });
  self.maybeSingle = async () => ({ data: null, error: null });
  self.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(res);
  return self;
}
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: q }) }));
vi.mock("@/lib/data/automations", () => ({
  listActiveAutomationsForTrigger: async () => [{ id: "a1", trigger: "lead_created", conditions: [], actions: [{ type: "send_email", templateId: "t1" }] }],
  listActiveDateBasedAutomations: async () => [],
  hasAutomationRunForEvent: async () => false,
  recordAutomationRun: async (r: Record<string, unknown>) => void runs.push(r)
}));
vi.mock("@/lib/data/library", () => ({ getLibraryItem: async () => ({ title: "Welcome", subject: "Thanks {{client_first_name}}", body: "Hi there" }) }));
vi.mock("@/lib/data/email-accounts", () => ({ getEmailAccountWithSecretForDj: async () => djAccount }));
vi.mock("@/lib/send-email", () => ({ sendEmailFromAccount: async (_a: unknown, args: Record<string, unknown>) => (sent.push({ via: "dj", args }), "<dj-msg@x>") }));
vi.mock("@/lib/send-system-email", () => ({
  sendSystemEmail: async (args: Record<string, unknown>) => (sent.push({ via: "office", args }), "resend_1"),
  systemEmailReady: () => officeReady,
  systemEmailAddress: () => "bookings@cratesdjs.com"
}));
vi.mock("@/lib/office-copy", () => ({ officeCopyFor: async () => null, officeInbox: async () => "office@digitalcratedjs.com" }));
vi.mock("@/lib/data/email", () => ({ recordOutboundMessage: async (m: Record<string, unknown>) => (recorded.push(m), { id: "m1" }) }));
vi.mock("@/lib/notify-submission", () => ({ flagDeliveryFailure: async (f: Record<string, unknown>) => void flagged.push(f) }));
vi.mock("@/lib/data/tasks", () => ({ createTask: async () => {} }));

beforeEach(() => {
  sent.length = recorded.length = flagged.length = runs.length = 0;
  djAccount = null;
  officeReady = true;
  EVENT.dj_id = null;
  EVENT.djs = null;
});

describe("automatic emails to clients", async () => {
  const { runAutomations } = await import("@/lib/automations-engine");

  it("a new lead with no DJ yet gets it from the office, tagged and saved in the project's thread", async () => {
    await runAutomations("lead_created", "ev1", "https://www.cratesdjs.com");
    expect(sent).toHaveLength(1);
    expect(sent[0].via).toBe("office");
    expect(sent[0].args).toMatchObject({ to: "jordan@example.com", subject: "Thanks Jordan [LEE-0704]", replyTo: "office@digitalcratedjs.com" });
    expect(String(sent[0].args.text)).toContain("/portal/events/ev1");
    expect(recorded[0]).toMatchObject({ eventId: "ev1", toEmail: "jordan@example.com", subject: "Thanks Jordan [LEE-0704]", sentByUserId: null });
    expect(runs[0]).toMatchObject({ status: "ran" });
  });

  it("goes from the DJ's own mailbox when they have one connected", async () => {
    EVENT.dj_id = "dj1";
    EVENT.djs = { display_name: "DJ Penny" };
    djAccount = { emailAddress: "penny@example.com" };
    await runAutomations("lead_created", "ev1", "https://www.cratesdjs.com");
    expect(sent[0].via).toBe("dj");
    expect(recorded[0]).toMatchObject({ fromEmail: "penny@example.com", fromName: "DJ Penny" });
  });

  it("when nothing can send it, staff get a bell alert and the run shows an error", async () => {
    officeReady = false;
    await runAutomations("lead_created", "ev1", "https://www.cratesdjs.com");
    expect(sent).toHaveLength(0);
    expect(flagged[0].title).toMatch(/Welcome/);
    expect(runs[0]).toMatchObject({ status: "error" });
  });
});

describe("the client email timeline", async () => {
  const { clientEmailTimeline } = await import("@/lib/email-timeline");
  const a = (id: string, trigger: string, extra: object = {}) => ({ id, name: id, trigger, is_active: true, conditions: [], actions: [{ type: "send_email", templateId: id }], ...extra });
  it("puts emails in booking order and flags the ones to check", () => {
    const items = clientEmailTimeline(
      [a("after", "days_after_event:1"), a("week", "days_before_event:7"), a("month", "days_before_event:30"), a("signed", "contract_signed"), a("welcome", "lead_created"), a("off", "event_confirmed", { is_active: false }), a("gone", "payment_received")],
      (id) => (id === "gone" ? undefined : `T-${id}`)
    );
    expect(items.map((i) => i.title)).toEqual(["Confirm your email", "We got your booking request", "T-welcome", "T-signed", "Email template (missing)", "T-month", "T-week", "T-after"]);
    expect(items[2].warning).toMatch(/two emails at once/);
    expect(items[4].warning).toMatch(/no longer exists/);
  });
});
