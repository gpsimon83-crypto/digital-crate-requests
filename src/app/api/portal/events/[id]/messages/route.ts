import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getPortalActor, getClientEvent } from "@/lib/data/portal";
import { isTestEvent } from "@/lib/test-projects";
import { requirePortalReadAccess } from "@/lib/require-portal-access";
import { listEventMessages, recordInboundMessage } from "@/lib/data/email";
import { getEmailAccountWithSecretForDj } from "@/lib/data/email-accounts";
import { sendSystemEmail } from "@/lib/send-system-email";
import { createAdminClient } from "@/lib/supabase/admin";
import { officeInbox } from "@/lib/office-copy";
import { flagDeliveryFailure, notifyStaff } from "@/lib/notify-submission";
import { appOrigin } from "@/lib/comm/server";
import { LEGAL } from "@/lib/legal";
import { errorMessage } from "@/lib/error-message";

/**
 * Client-facing view of the same email_messages thread staff/DJs already
 * see on admin/events/[id] and dj-dashboard/projects/[id]. A client's
 * message is emailed (via Resend, reply-to the client, tagged with the
 * event code) to the assigned DJ's connected mailbox, or to the office
 * when there's no DJ yet or the DJ hasn't connected a mailbox. The DJ (or
 * the office) also gets a bell notification. A message is only saved once
 * the email has actually gone out.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requirePortalReadAccess(id);
  if (!access.authorized) return NextResponse.json({ error: access.error }, { status: access.status });

  try {
    const event = access.event;
    const messages = await listEventMessages(id);
    const djEmailConnected = event.dj_id ? !!(await getEmailAccountWithSecretForDj(event.dj_id)) : false;
    const djName = event.djs?.display_name ?? null;
    // Who a new message goes to (it always goes somewhere): the DJ, or the office.
    const recipient = djEmailConnected && djName ? djName : "the Digital Crate DJs team";
    return NextResponse.json({ messages, djEmailConnected, djName, canMessage: true, recipient });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { id } = await params;
  const body = await req.json();
  const text = (body.body as string | undefined)?.trim();
  if (!text) return NextResponse.json({ error: "Message can't be empty." }, { status: 400 });

  try {
    const actor = await getPortalActor(user.id, id);
    const client = actor?.client ?? null;
    if (!client) return NextResponse.json({ error: "No client record linked to this account" }, { status: 403 });
    const event = await getClientEvent(client.id, id);
    if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
    if (!client.email) return NextResponse.json({ error: "No email address on your account." }, { status: 400 });

    const db = createAdminClient();
    // The DJ's mailbox when they've connected one; otherwise the office reads it and passes it on.
    const account = event.dj_id ? await getEmailAccountWithSecretForDj(event.dj_id) : null;
    const to = account?.emailAddress ?? (await officeInbox(db));
    const clientName = actor?.actingAs?.label ?? ([client.first_name, client.last_name].filter(Boolean).join(" ") || client.company_name || "Client");
    const testProject = await isTestEvent(db, id);
    const subject = `Message from ${client.first_name ?? "your client"} [${event.event_code}]`;
    const footer = account
      ? `Sent from ${clientName}'s client portal (${event.title}). Reply to this email to answer them: it goes to ${client.email} and shows in their portal.`
      : `Sent from ${clientName}'s client portal (${event.title})${event.dj_id ? ". Their DJ hasn't connected a mailbox yet" : ". No DJ is assigned yet"}. Answer them from the project so it shows in their portal: ${appOrigin()}/admin/events/${id}?tab=Activity`;

    let sentId: string | null = null;
    if (testProject) {
      // Test project: saved to the conversation only, never emailed.
      sentId = `test-not-sent-${crypto.randomUUID()}`;
    } else {
      try {
        sentId = await sendSystemEmail({ to, replyTo: client.email, subject, text: `${text}\n\n—\n${footer}` });
      } catch (err) {
        console.error("client portal message send failed for event", id, err);
      }
    }
    if (!sentId) {
      await flagDeliveryFailure({ eventId: id, title: `A client message didn't send: ${event.title}`, body: `${clientName} wrote: ${text.slice(0, 300)}` });
      return NextResponse.json({ error: `Your message didn't send. Please try again in a moment, or email us at ${LEGAL.email}.` }, { status: 503 });
    }

    const message = await recordInboundMessage({
      eventId: id,
      clientId: client.id,
      fromEmail: client.email,
      fromName: clientName,
      toEmail: to,
      subject,
      body: text,
      resendMessageId: sentId
    });

    // In-app too, so it's seen even if the email is missed. Never blocks the reply.
    try {
      const title = `${clientName} sent a message`;
      const body = `${event.title}: ${text.slice(0, 140)}`;
      const { data: dj } = event.dj_id ? await db.from("djs").select("auth_user_id").eq("id", event.dj_id).maybeSingle() : { data: null };
      if (account && dj?.auth_user_id) {
        await db.from("notifications").insert({ user_id: dj.auth_user_id, type: "client_message", title, body, entity_type: "event", entity_id: id, event_id: id });
      } else {
        await notifyStaff({ type: "client_message", title, body, eventId: id });
      }
    } catch (err) {
      console.error("client message notification failed", err);
    }

    return NextResponse.json({ message });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
