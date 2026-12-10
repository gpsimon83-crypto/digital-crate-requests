import { NextRequest, NextResponse } from "next/server";
import { requireEventAccess } from "@/lib/require-event-access";
import { listEventMessages, recordOutboundMessage } from "@/lib/data/email";
import { getEmailAccountWithSecretForDj } from "@/lib/data/email-accounts";
import { sendEmailFromAccount } from "@/lib/send-email";
import { isTestEvent } from "@/lib/test-projects";
import { buildEmailSignature } from "@/lib/email-signature";
import { createEventFile } from "@/lib/data/event-files";
import { createAdminClient } from "@/lib/supabase/admin";
import { errorMessage } from "@/lib/error-message";
import { isDjOwnClient, officeCopyAddress, officeCopyFor, officeInbox } from "@/lib/office-copy";
import { sendSystemEmail, systemEmailAddress, systemEmailReady } from "@/lib/send-system-email";
import { appOrigin } from "@/lib/comm/server";

const OFFICE_NAME = "Digital Crate DJs";

/**
 * Who an email from this thread is sent as:
 *  - "dj": the project's own DJ, from their connected mailbox (replies come back
 *    into this thread when their mailbox is checked).
 *  - "office": staff (and Work access), or a DJ on a project that isn't theirs,
 *    from the site's address as Digital Crate DJs. Replies go to the office
 *    inbox, and the email links to the client portal, where replies thread.
 *  - null with a reason when neither works.
 */
type Access = Extract<Awaited<ReturnType<typeof requireEventAccess>>, { authorized: true }>;
type Account = NonNullable<Awaited<ReturnType<typeof getEmailAccountWithSecretForDj>>>;
type SendAs = "dj" | "office";

/**
 * Who this person can send as here. An admin who is also this project's DJ
 * can pick either; the office is their default (admins act for the office).
 */
async function senderChoices(access: Access): Promise<{ account: Account | null; office: boolean; preferred: SendAs | null }> {
  const ownGig = !!access.dj && access.event.dj_id === access.dj.id;
  const account = ownGig ? await getEmailAccountWithSecretForDj(access.dj!.id) : null;
  const office = access.isAdmin && systemEmailReady();
  return { account, office, preferred: office ? "office" : account ? "dj" : null };
}

async function sender(access: Access, want?: SendAs | null): Promise<{ as: "dj"; account: Account } | { as: "office" } | { as: null; reason: string }> {
  const c = await senderChoices(access);
  const pick = want === "dj" && c.account ? "dj" : want === "office" && c.office ? "office" : c.preferred;
  if (pick === "dj" && c.account) return { as: "dj", account: c.account };
  if (pick === "office") return { as: "office" };
  const ownGig = !!access.dj && access.event.dj_id === access.dj.id;
  if (access.isAdmin) {
    return systemEmailReady() ? { as: "office" } : { as: null, reason: "The office email isn't set up yet (RESEND_API_KEY and SYSTEM_EMAIL_FROM in Vercel), so the office can't send from here." };
  }
  return { as: null, reason: ownGig ? "Connect your email account in My Profile before sending." : "Only this project's DJ or the office can email this client." };
}

const BUCKET = "event-files";

async function uploadAttachment(eventId: string, file: File) {
  const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const path = `${eventId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const db = createAdminClient();
  const { error: uploadError } = await db.storage.from(BUCKET).upload(path, buffer, { contentType: file.type || "application/octet-stream" });
  if (uploadError) throw uploadError;

  const { data: pub } = db.storage.from(BUCKET).getPublicUrl(path);
  return { buffer, publicUrl: pub.publicUrl, filename: file.name, contentType: file.type || undefined };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireEventAccess(id, { allowWork: true });
  if (!access.authorized) return NextResponse.json({ error: access.error }, { status: access.status });

  try {
    const messages = await listEventMessages(id);
    const from = await sender(access);
    const db = createAdminClient();
    const inbox = await officeInbox(db);
    const signature = from.as === "dj" ? buildEmailSignature(access.dj!) : from.as === "office" ? officeSignature(id, inbox) : null;
    // Everything this person can send as here (an admin who is also the DJ gets both).
    const choices = await senderChoices(access);
    const sendOptions = [
      ...(choices.office ? [{ as: "office" as const, label: `${OFFICE_NAME} (the office)`, signature: officeSignature(id, inbox) }] : []),
      ...(choices.account ? [{ as: "dj" as const, label: `${access.dj!.display_name} <${choices.account.emailAddress}>`, signature: buildEmailSignature(access.dj!) }] : [])
    ];
    // Tell the composer whether the office gets a copy (DCDJ client) or not (the DJ's own lead).
    const clientRow = Array.isArray(access.event.clients) ? access.event.clients[0] : access.event.clients;
    const officeCopy = from.as === "dj" ? !isDjOwnClient(clientRow, access.dj!.display_name) && !!(await officeCopyAddress(db)) : false;
    return NextResponse.json({
      messages,
      signature,
      officeCopy,
      sendAs: from.as,
      sendOptions,
      sendAsLabel: from.as === "dj" ? `${access.dj!.display_name} <${from.account.emailAddress}>` : from.as === "office" ? `${OFFICE_NAME} (the office)` : null,
      cantSend: from.as === null ? from.reason : null
    });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireEventAccess(id, { allowWork: true });
  if (!access.authorized) return NextResponse.json({ error: access.error }, { status: access.status });

  const contentType = req.headers.get("content-type") ?? "";
  let body: string | undefined;
  let subjectInput: string | undefined;
  let attachmentFiles: File[] = [];
  let sendAsInput: SendAs | null = null;

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    body = String(form.get("body") ?? "");
    subjectInput = form.get("subject") ? String(form.get("subject")) : undefined;
    sendAsInput = form.get("sendAs") === "dj" ? "dj" : form.get("sendAs") === "office" ? "office" : null;
    attachmentFiles = form.getAll("attachments").filter((f): f is File => f instanceof File && f.size > 0);
  } else {
    const json = (await req.json()) as { body?: string; subject?: string; sendAs?: string };
    sendAsInput = json.sendAs === "dj" ? "dj" : json.sendAs === "office" ? "office" : null;
    body = json.body;
    subjectInput = json.subject;
  }

  if (!body?.trim()) return NextResponse.json({ error: "Message can't be empty." }, { status: 400 });

  const clientRow = Array.isArray(access.event.clients) ? access.event.clients[0] : access.event.clients;
  const clientEmail = clientRow?.email;
  if (!clientEmail) return NextResponse.json({ error: "This project has no client email on file." }, { status: 400 });

  // Test project: the reply is saved to the conversation (the client sees it in their portal) and never emailed.
  if (await isTestEvent(createAdminClient(), id)) {
    if (attachmentFiles.length) return NextResponse.json({ error: "Attachments aren't saved on test projects." }, { status: 400 });
    const fromName = access.isAdmin ? OFFICE_NAME : (access.dj?.display_name ?? OFFICE_NAME);
    const message = await recordOutboundMessage({
      eventId: id,
      clientId: access.event.client_id,
      fromEmail: "test-not-sent@cratesdjs.invalid",
      fromName,
      toEmail: clientEmail,
      subject: subjectInput?.trim() || access.event.title,
      body,
      resendMessageId: `test-not-sent-${crypto.randomUUID()}`,
      sentByUserId: access.user.id
    });
    return NextResponse.json({ message, testNotSent: true });
  }

  const from = await sender(access, sendAsInput);
  if (from.as === null) return NextResponse.json({ error: from.reason }, { status: 400 });

  const tag = `[${access.event.event_code}]`;
  const baseSubject = subjectInput?.trim() || access.event.title;
  const subject = baseSubject.includes(tag) ? baseSubject : `${baseSubject} ${tag}`;

  try {
    const uploaded = await Promise.all(attachmentFiles.map((f) => uploadAttachment(id, f)));

    if (from.as === "office") {
      const inbox = await officeInbox(createAdminClient());
      const fullBody = `${body}\n\n${officeSignature(id, inbox)}`;
      const sentId = await sendSystemEmail({
        eventId: id,
        to: clientEmail,
        subject,
        text: fullBody,
        fromName: OFFICE_NAME,
        replyTo: inbox,
        attachments: uploaded.map((u) => ({ filename: u.filename, content: u.buffer, contentType: u.contentType }))
      });
      if (!sentId) return NextResponse.json({ error: "The email didn't go out: the office email isn't set up." }, { status: 503 });
      const message = await recordOutboundMessage({
        eventId: id,
        clientId: access.event.client_id,
        fromEmail: systemEmailAddress() ?? inbox,
        fromName: OFFICE_NAME,
        toEmail: clientEmail,
        subject,
        body: fullBody,
        resendMessageId: sentId,
        sentByUserId: access.user.id
      });
      await fileAttachments(id, message.id, uploaded, access.user.id);
      return NextResponse.json({ message });
    }

    const account = from.account;
    const fullBody = `${body}\n\n${buildEmailSignature(access.dj!)}`;

    // DCDJ clients: the office gets a hidden copy. A DJ's own leads: no copy.
    const bcc = await officeCopyFor(createAdminClient(), clientRow, access.dj!.display_name);
    const messageId = await sendEmailFromAccount(account, {
      eventId: id,
      to: clientEmail,
      bcc,
      subject,
      text: fullBody,
      fromName: access.dj!.display_name,
      attachments: uploaded.map((u) => ({ filename: u.filename, content: u.buffer, contentType: u.contentType }))
    });

    const message = await recordOutboundMessage({
      eventId: id,
      clientId: access.event.client_id,
      fromEmail: account.emailAddress,
      fromName: access.dj!.display_name,
      toEmail: clientEmail,
      subject,
      body: fullBody,
      resendMessageId: messageId,
      sentByUserId: access.user.id
    });

    await fileAttachments(id, message.id, uploaded, access.user.id);
    return NextResponse.json({ message });
  } catch (err) {
    // The mailbox refused (e.g. a changed password): an admin can send it from the office instead.
    const officeFallback = from.as === "dj" && access.isAdmin && systemEmailReady();
    const hint = from.as === "dj" && /535|auth|login|credential/i.test(errorMessage(err)) ? " Your mailbox password may have changed: update it in My Profile." : "";
    return NextResponse.json({ error: `Failed to send — ${errorMessage(err)}.${hint}`, officeFallback }, { status: 502 });
  }
}

/** The office's sign-off, with the client portal link (replies there land in this thread). */
function officeSignature(eventId: string, inbox: string) {
  return `${OFFICE_NAME}\n${inbox}\n\nYou can also reply in your client portal: ${appOrigin()}/portal/events/${eventId}`;
}

async function fileAttachments(eventId: string, messageId: string, uploaded: { publicUrl: string; filename: string }[], userId: string) {
  await Promise.all(
    uploaded.map((u) => createEventFile(eventId, { category: "email_attachment", fileUrl: u.publicUrl, fileName: u.filename, source: "email", emailMessageId: messageId, uploadedBy: userId }))
  );
}
