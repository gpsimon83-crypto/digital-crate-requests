import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/* ---------- fakes ---------- */
const session = { user: null as null | { id: string; email: string; app_metadata: Record<string, unknown> } };
const sentSystem: Record<string, unknown>[] = [];
const sentSmtp: Record<string, unknown>[] = [];
const recorded: { dir: string; row: Record<string, unknown> }[] = [];
const notes: Record<string, unknown>[] = [];
const staffNotes: Record<string, unknown>[] = [];
const failures: Record<string, unknown>[] = [];
let systemReady = true;
let smtpFail = false;
const accounts: Record<string, { emailAddress: string; djId: string; password: string; imapHost: string; imapPort: number; smtpHost: string; smtpPort: number; lastCheckedAt: string | null }> = {};
const DJS = [
  { id: "dj-penny", display_name: "DJ Penny", auth_user_id: "u-penny", signature_phone: null, signature_email: null },
  { id: "dj-peace", display_name: "DJ Peace", auth_user_id: "u-admin", signature_phone: null, signature_email: null }
];
const EVENTS: Record<string, Record<string, unknown>> = {
  "ev-penny": { id: "ev-penny", dj_id: "dj-penny", client_id: "c1", title: "Lee Wedding", event_code: "LEE-0704", clients: { email: "lee@example.com", first_name: "Ann", last_name: "Lee", referral_source: "website" } },
  "ev-peace": { id: "ev-peace", dj_id: "dj-peace", client_id: "c1", title: "Nosd Prom", event_code: "NOS-0501", clients: { email: "advisor@example.edu", first_name: "K", last_name: "J", referral_source: "website" } },
  "ev-nodj": { id: "ev-nodj", dj_id: null, client_id: "c1", title: "Lee Party", event_code: "LEE-0801", clients: { email: "lee@example.com", first_name: "Ann", last_name: "Lee", referral_source: "website" } }
};

function q(table: string) {
  const f: [string, unknown][] = [];
  const rows = () => (table === "djs" ? DJS : table === "events" ? Object.values(EVENTS) : []) as Record<string, unknown>[];
  const api = {
    select: () => api,
    eq: (k: string, v: unknown) => (f.push([k, v]), api),
    limit: async () => ({ data: [], error: null }),
    maybeSingle: async () => {
      if (table === "platform_settings") return { data: { office_copy_email: "office@digitalcratedjs.com" }, error: null };
      return { data: rows().find((r) => f.every(([k, v]) => r[k] === v)) ?? null, error: null };
    },
    insert: async (row: Record<string, unknown>) => (table === "notifications" && notes.push(row), { error: null })
  };
  return api;
}
const authClient = () => ({
  auth: {
    getUser: async () => ({ data: { user: session.user } }),
    mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: "aal1", nextLevel: "aal1" }, error: null }) }
  }
});
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => authClient() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: (t: string) => q(t), storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: "x" } }) }) } }) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/data/email-accounts", () => ({
  getEmailAccountWithSecretForDj: async (id: string) => accounts[id] ?? null,
  markAccountChecked: async () => undefined,
  listAllEmailAccountsWithSecret: async () => Object.values(accounts)
}));
vi.mock("@/lib/send-email", () => ({
  sendEmailFromAccount: async (_a: unknown, m: Record<string, unknown>) => {
    if (smtpFail) throw new Error("Invalid login: 535 5.7.8 Authentication failed");
    return sentSmtp.push(m), "<smtp-1@x>";
  }
}));
vi.mock("@/lib/send-system-email", () => ({
  sendSystemEmail: async (m: Record<string, unknown>) => (systemReady ? (sentSystem.push(m), "re_123") : null),
  systemEmailReady: () => systemReady,
  systemEmailAddress: () => "hello@cratesdjs.com"
}));
vi.mock("@/lib/data/email", () => ({
  listEventMessages: async () => [],
  recordOutboundMessage: async (row: Record<string, unknown>) => (recorded.push({ dir: "out", row }), { id: "m1", ...row }),
  recordInboundMessage: async (row: Record<string, unknown>) => (recorded.push({ dir: "in", row }), { id: "m2", ...row })
}));
vi.mock("@/lib/data/event-files", () => ({ createEventFile: async () => undefined }));
vi.mock("@/lib/notify-submission", () => ({
  notifyStaff: async (n: Record<string, unknown>) => void staffNotes.push(n),
  flagDeliveryFailure: async (n: Record<string, unknown>) => void failures.push(n)
}));
vi.mock("@/lib/data/portal", () => ({
  getClientForAuthUser: async () => ({ id: "c1", email: "lee@example.com", first_name: "Ann", last_name: "Lee" }),
  getPortalClient: async () => ({ id: "c1", email: "lee@example.com", first_name: "Ann", last_name: "Lee" }),
  getPortalActor: async () => ({ client: { id: "c1", email: "lee@example.com", first_name: "Ann", last_name: "Lee" }, viaSchool: false, canSignPay: true }),
  getClientEvent: async (_c: string, id: string) => EVENTS[id] ?? null
}));
vi.mock("@/lib/require-portal-access", () => ({ requirePortalReadAccess: async (id: string) => ({ authorized: true, event: { ...EVENTS[id], djs: EVENTS[id].dj_id ? { display_name: "DJ Penny" } : null } }) }));

const as = (id: string | null, role?: string) => (session.user = id ? { id, email: `${id}@example.com`, app_metadata: role ? { role } : {} } : null);
const PENNY_BOX = { emailAddress: "penny@digitalcratedjs.com", djId: "dj-penny", password: "x", imapHost: "imap", imapPort: 993, smtpHost: "smtp", smtpPort: 465, lastCheckedAt: null };

beforeEach(() => {
  for (const a of [sentSystem, sentSmtp, recorded, notes, staffNotes, failures]) a.length = 0;
  for (const k of Object.keys(accounts)) delete accounts[k];
  systemReady = true;
  as(null);
});

describe("client portal: Conversations", async () => {
  const { GET, POST } = await import("@/app/api/portal/events/[id]/messages/route");
  const send = (id: string, body: string) => POST(new NextRequest(`https://cratesdjs.com/api/portal/events/${id}/messages`, { method: "POST", body: JSON.stringify({ body }) }), { params: Promise.resolve({ id }) });

  it("with no DJ yet, the message goes to the office (it used to be refused)", async () => {
    as("u-client", "client");
    const r = await send("ev-nodj", "Can we add uplights?");
    expect(r.status).toBe(200);
    expect(sentSystem[0]).toMatchObject({ to: "office@digitalcratedjs.com", replyTo: "lee@example.com", subject: "Message from Ann [LEE-0801]" });
    expect(String(sentSystem[0].text)).toMatch(/No DJ is assigned yet[\s\S]*\/admin\/events\/ev-nodj/);
    expect(recorded[0]).toMatchObject({ dir: "in", row: { toEmail: "office@digitalcratedjs.com", resendMessageId: "re_123" } });
    expect(staffNotes[0]).toMatchObject({ type: "client_message", eventId: "ev-nodj" });
  });
  it("when the DJ hasn't connected a mailbox, it also goes to the office", async () => {
    as("u-client", "client");
    expect((await send("ev-penny", "Hi")).status).toBe(200);
    expect(sentSystem[0].to).toBe("office@digitalcratedjs.com");
    expect(String(sentSystem[0].text)).toMatch(/hasn't connected a mailbox/);
  });
  it("with the DJ's mailbox connected, it goes to the DJ and they get a notification", async () => {
    accounts["dj-penny"] = PENNY_BOX;
    as("u-client", "client");
    expect((await send("ev-penny", "Hi Penny")).status).toBe(200);
    expect(sentSystem[0]).toMatchObject({ to: "penny@digitalcratedjs.com", replyTo: "lee@example.com" });
    expect(notes[0]).toMatchObject({ user_id: "u-penny", type: "client_message", event_id: "ev-penny" });
    expect(staffNotes).toHaveLength(0);
  });
  it("never shows a message as sent when the email didn't go out", async () => {
    systemReady = false;
    as("u-client", "client");
    const r = await send("ev-nodj", "Hello?");
    expect(r.status).toBe(503);
    expect((await r.json()).error).toMatch(/didn't send/);
    expect(recorded).toHaveLength(0);
    expect(failures).toHaveLength(1);
  });
  it("the box always offers to send, and says who to", async () => {
    as("u-client", "client");
    const j = await (await GET(new NextRequest("https://cratesdjs.com/x"), { params: Promise.resolve({ id: "ev-penny" }) })).json();
    expect(j).toMatchObject({ canMessage: true, recipient: "the Digital Crate DJs team" });
    accounts["dj-penny"] = PENNY_BOX;
    const j2 = await (await GET(new NextRequest("https://cratesdjs.com/x"), { params: Promise.resolve({ id: "ev-penny" }) })).json();
    expect(j2.recipient).toBe("DJ Penny");
  });
});

describe("project email panel", async () => {
  const { GET, POST } = await import("@/app/api/events/[id]/messages/route");
  const P = (id: string) => ({ params: Promise.resolve({ id }) });
  const send = (id: string) => POST(new NextRequest(`https://cratesdjs.com/api/events/${id}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: "Your timeline is ready." }) }), P(id));

  it("the office can now email the client (it used to be refused)", async () => {
    as("u-boss", "admin");
    const j = await (await GET(new NextRequest("https://cratesdjs.com/x"), P("ev-penny"))).json();
    expect(j).toMatchObject({ sendAs: "office", sendAsLabel: "Digital Crate DJs (the office)", cantSend: null });
    expect(j.signature).toMatch(/portal\/events\/ev-penny/);
    const r = await send("ev-penny");
    expect(r.status).toBe(200);
    expect(sentSystem[0]).toMatchObject({ to: "lee@example.com", fromName: "Digital Crate DJs", replyTo: "office@digitalcratedjs.com", subject: "Lee Wedding [LEE-0704]" });
    expect(recorded[0]).toMatchObject({ dir: "out", row: { fromEmail: "hello@cratesdjs.com", fromName: "Digital Crate DJs", resendMessageId: "re_123" } });
    expect(sentSmtp).toHaveLength(0);
  });
  it("an admin who is also a DJ uses the office on other DJs' projects", async () => {
    accounts["dj-peace"] = { ...PENNY_BOX, djId: "dj-peace", emailAddress: "peace@digitalcratedjs.com" };
    as("u-admin", "admin");
    await send("ev-penny");
    expect(sentSystem).toHaveLength(1);
    expect(sentSmtp).toHaveLength(0);
  });
  it("the project's DJ sends from their own mailbox", async () => {
    accounts["dj-penny"] = PENNY_BOX;
    as("u-penny", "dj");
    expect((await (await GET(new NextRequest("https://cratesdjs.com/x"), P("ev-penny"))).json()).sendAs).toBe("dj");
    expect((await send("ev-penny")).status).toBe(200);
    expect(sentSmtp[0]).toMatchObject({ to: "lee@example.com", bcc: "office@digitalcratedjs.com" });
    expect(sentSystem).toHaveLength(0);
  });
  it("an admin who is also the project's DJ can pick the office or their mailbox (office first)", async () => {
    accounts["dj-peace"] = { ...PENNY_BOX, djId: "dj-peace", emailAddress: "peace@digitalcratedjs.com" };
    as("u-admin", "admin");
    const j = await (await GET(new NextRequest("https://cratesdjs.com/x"), P("ev-peace"))).json();
    expect(j.sendAs).toBe("office");
    expect(j.sendOptions.map((o: { as: string }) => o.as)).toEqual(["office", "dj"]);
    const sendAs = (as: string) => POST(new NextRequest("https://cratesdjs.com/api/events/ev-peace/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: "Hi", sendAs: as }) }), P("ev-peace"));
    expect((await sendAs("office")).status).toBe(200);
    expect(sentSystem).toHaveLength(1);
    expect((await sendAs("dj")).status).toBe(200);
    expect(sentSmtp[0]).toMatchObject({ to: "advisor@example.edu" });
  });
  it("when the mailbox login fails, an admin is offered the office instead", async () => {
    accounts["dj-peace"] = { ...PENNY_BOX, djId: "dj-peace", emailAddress: "peace@digitalcratedjs.com" };
    as("u-admin", "admin");
    smtpFail = true;
    const r = await POST(new NextRequest("https://cratesdjs.com/api/events/ev-peace/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: "Hi", sendAs: "dj" }) }), P("ev-peace"));
    smtpFail = false;
    expect(r.status).toBe(502);
    const j = await r.json();
    expect(j.officeFallback).toBe(true);
    expect(j.error).toMatch(/My Profile/);
    expect(recorded).toHaveLength(0);
  });
  it("a DJ who isn't an admin only ever sends from their mailbox", async () => {
    accounts["dj-penny"] = PENNY_BOX;
    as("u-penny", "dj");
    const j = await (await GET(new NextRequest("https://cratesdjs.com/x"), P("ev-penny"))).json();
    expect(j.sendOptions.map((o: { as: string }) => o.as)).toEqual(["dj"]);
    await POST(new NextRequest("https://cratesdjs.com/api/events/ev-penny/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: "Hi", sendAs: "office" }) }), P("ev-penny"));
    expect(sentSystem).toHaveLength(0);
    expect(sentSmtp).toHaveLength(1);
  });
  it("says why it can't send instead of failing at the last step", async () => {
    as("u-penny", "dj");
    const j = await (await GET(new NextRequest("https://cratesdjs.com/x"), P("ev-penny"))).json();
    expect(j.cantSend).toMatch(/Connect your email account/);
    expect((await send("ev-penny")).status).toBe(400);
    systemReady = false;
    as("u-boss", "admin");
    expect((await (await GET(new NextRequest("https://cratesdjs.com/x"), P("ev-penny"))).json()).cantSend).toMatch(/RESEND_API_KEY/);
  });
});

/* ---------- the mailbox check ---------- */
type Mail = { uid: number; subject: string; seen: boolean; source: string };
const box = { INBOX: [] as Mail[], Sent: [] as Mail[] };
vi.mock("imapflow", () => ({
  ImapFlow: class {
    current: "INBOX" | "Sent" = "INBOX";
    async connect() {}
    async logout() {}
    async list() {
      return [{ path: "INBOX" }, { path: "Sent", specialUse: "\\Sent" }];
    }
    async getMailboxLock(p: "INBOX" | "Sent") {
      this.current = p;
      return { release() {} };
    }
    async search(c: { seen?: boolean }) {
      return box[this.current].filter((m) => (c.seen === false ? !m.seen : true)).map((m) => m.uid);
    }
    async fetchOne(uid: string) {
      const m = box[this.current].find((x) => String(x.uid) === uid)!;
      return { envelope: { subject: m.subject }, source: Buffer.from(m.source) };
    }
    async messageFlagsAdd(uid: string) {
      box[this.current].find((x) => String(x.uid) === uid)!.seen = true;
    }
  }
}));
const mail = (uid: number, subject: string, from: string, to: string, id: string) => ({
  uid,
  subject,
  seen: false,
  source: `Message-ID: <${id}>\r\nFrom: ${from}\r\nTo: ${to}\r\nSubject: ${subject}\r\nContent-Type: text/plain\r\n\r\nHello\r\n`
});

describe("checking a DJ's mailbox", async () => {
  const { checkMailbox, eventCodeFromSubject } = await import("@/lib/email-inbox");
  it("reads the event tag from a subject", () => {
    expect(eventCodeFromSubject("Re: Lee Wedding [LEE-0704]")).toBe("LEE-0704");
    expect(eventCodeFromSubject("Lunch?")).toBeNull();
  });
  it("files the client's reply and leaves the DJ's other unread mail unread", async () => {
    box.INBOX = [mail(1, "Re: Lee Wedding [LEE-0704]", "Ann Lee <lee@example.com>", "penny@digitalcratedjs.com", "a1@x"), mail(2, "Your bank statement", "bank@example.com", "penny@digitalcratedjs.com", "b1@x")];
    box.Sent = [mail(7, "Re: Message from Ann [LEE-0704]", "DJ Penny <penny@digitalcratedjs.com>", "lee@example.com", "s1@x"), mail(8, "Dinner Friday", "penny@digitalcratedjs.com", "friend@example.com", "s2@x")];
    const found = await checkMailbox(PENNY_BOX);
    expect(found).toBe(2);
    expect(box.INBOX.map((m) => m.seen)).toEqual([true, false]); // the bank email stays unread
    expect(recorded.map((r) => [r.dir, r.row.subject])).toEqual([
      ["in", "Re: Lee Wedding [LEE-0704]"],
      ["out", "Re: Message from Ann [LEE-0704]"]
    ]);
    expect(recorded[1].row).toMatchObject({ toEmail: "lee@example.com", sentByUserId: null, resendMessageId: "<s1@x>" });
  });
});
