import { ImapFlow } from "imapflow";
import { simpleParser, type ParsedMail } from "mailparser";
import type { EmailAccountInternal } from "@/lib/data/email-accounts";
import { markAccountChecked } from "@/lib/data/email-accounts";
import { recordInboundMessage, recordOutboundMessage } from "@/lib/data/email";
import { createEventFile } from "@/lib/data/event-files";
import { createAdminClient } from "@/lib/supabase/admin";

const FILES_BUCKET = "event-files";
/** "Re: Lee Wedding [LEE-0704]" → LEE-0704 (the tag every app email carries). */
const TAG = /\[([A-Z0-9][A-Z0-9-]*)\]\s*$/;

type Db = ReturnType<typeof createAdminClient>;

export function eventCodeFromSubject(subject: string | null | undefined): string | null {
  return (subject ?? "").trim().match(TAG)?.[1] ?? null;
}

/** Was this email (by its Message-ID) already filed in a thread? */
async function alreadyFiled(db: Db, messageId: string | undefined): Promise<boolean> {
  if (!messageId) return false;
  const { data } = await db.from("email_messages").select("id").eq("resend_message_id", messageId).limit(1);
  return !!data?.length;
}

async function saveAttachments(db: Db, eventId: string, emailMessageId: string, parsed: ParsedMail) {
  for (const attachment of parsed.attachments ?? []) {
    if (!attachment.content || attachment.content.length === 0) continue;
    const ext = (attachment.filename ?? "").split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
    const path = `${eventId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await db.storage.from(FILES_BUCKET).upload(path, attachment.content, { contentType: attachment.contentType || "application/octet-stream" });
    if (error) continue;
    const { data: pub } = db.storage.from(FILES_BUCKET).getPublicUrl(path);
    await createEventFile(eventId, { category: "email_attachment", fileUrl: pub.publicUrl, fileName: attachment.filename || "attachment", source: "email", emailMessageId });
  }
}

/**
 * Reads one DJ's mailbox and files booking emails into their project threads:
 *  - Inbox: unread mail whose subject ends with an event tag for one of this
 *    DJ's events (a client's reply). Only those are marked read; every other
 *    email in the inbox is left exactly as it was.
 *  - Sent: the DJ's own emails to the client about that event, written in
 *    their normal email app (a reply to a portal message, say), from the last
 *    two weeks. Emails the app sent itself are recognised and not doubled.
 * Returns how many emails were filed.
 */
export async function checkMailbox(account: EmailAccountInternal): Promise<number> {
  const db = createAdminClient();
  const client = new ImapFlow({
    host: account.imapHost,
    port: account.imapPort,
    secure: account.imapPort === 993,
    auth: { user: account.emailAddress, pass: account.password },
    logger: false
  });
  const eventFor = async (code: string) => {
    const { data } = await db.from("events").select("id, client_id, dj_id, clients(email)").eq("event_code", code).eq("dj_id", account.djId).maybeSingle();
    return data as { id: string; client_id: string | null; clients: { email: string | null } | { email: string | null }[] | null } | null;
  };
  let found = 0;
  await client.connect();
  try {
    // Inbox: replies from clients.
    const lock = await client.getMailboxLock("INBOX");
    try {
      const uids = (await client.search({ seen: false }, { uid: true })) || [];
      for (const uid of uids) {
        const head = await client.fetchOne(String(uid), { envelope: true }, { uid: true });
        const code = eventCodeFromSubject(head ? head.envelope?.subject : null);
        if (!code) continue; // not a booking email: leave it unread
        const event = await eventFor(code);
        if (!event) continue;
        const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
        if (!msg || !msg.source) continue;
        const parsed = await simpleParser(msg.source);
        if (!(await alreadyFiled(db, parsed.messageId))) {
          const from = parsed.from?.value?.[0];
          const saved = await recordInboundMessage({
            eventId: event.id,
            clientId: event.client_id,
            fromEmail: from?.address ?? "unknown",
            fromName: from?.name || undefined,
            toEmail: account.emailAddress,
            subject: parsed.subject ?? "",
            body: parsed.text ?? "(no plain-text body)",
            resendMessageId: parsed.messageId
          });
          await saveAttachments(db, event.id, saved.id, parsed);
          found += 1;
        }
        await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true }); // only booking emails
      }
    } finally {
      lock.release();
    }

    // Sent: the DJ's own replies written outside the app.
    const sent = (await client.list()).find((b) => b.specialUse === "\\Sent");
    if (sent) {
      const lock2 = await client.getMailboxLock(sent.path);
      try {
        const since = new Date(Date.now() - 14 * 86_400_000);
        const uids = (await client.search({ since }, { uid: true })) || [];
        for (const uid of uids) {
          const head = await client.fetchOne(String(uid), { envelope: true }, { uid: true });
          const code = eventCodeFromSubject(head ? head.envelope?.subject : null);
          if (!code) continue;
          const event = await eventFor(code);
          if (!event) continue;
          const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
          if (!msg || !msg.source) continue;
          const parsed = await simpleParser(msg.source);
          if (await alreadyFiled(db, parsed.messageId)) continue;
          const clientEmail = (Array.isArray(event.clients) ? event.clients[0] : event.clients)?.email?.toLowerCase() ?? "";
          const to = (Array.isArray(parsed.to) ? parsed.to : parsed.to ? [parsed.to] : []).flatMap((a) => a.value.map((v) => v.address?.toLowerCase() ?? ""));
          if (!clientEmail || !to.includes(clientEmail)) continue; // only emails to this client
          const saved = await recordOutboundMessage({
            eventId: event.id,
            clientId: event.client_id,
            fromEmail: account.emailAddress,
            fromName: parsed.from?.value?.[0]?.name || undefined,
            toEmail: clientEmail,
            subject: parsed.subject ?? "",
            body: parsed.text ?? "(no plain-text body)",
            resendMessageId: parsed.messageId,
            sentByUserId: null
          });
          await saveAttachments(db, event.id, saved.id, parsed);
          found += 1;
        }
      } finally {
        lock2.release();
      }
    }
  } finally {
    await client.logout().catch(() => {});
  }
  await markAccountChecked(account.djId);
  return found;
}
