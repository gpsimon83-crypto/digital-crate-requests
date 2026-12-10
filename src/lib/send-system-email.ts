import { Resend } from "resend";
import { emailHtmlFromText, emailTextFromText } from "@/lib/email-links";
import { getEmailStyleFor } from "@/lib/email-style-server";

/**
 * System-level transactional email — not tied to a specific DJ's
 * connected mailbox (see send-email.ts for that path, used by
 * automations once a DJ is assigned). This is for things that need to
 * go out before any DJ is involved, like the client's account-signup
 * invite right when an inquiry comes in. Sent through Resend from a
 * domain-verified address so it doesn't inherit the deliverability
 * problems of GoDaddy's default PHP mail() on the WordPress side.
 *
 * Soft no-op (returns null) if Resend isn't configured, so a missing
 * env var never breaks inquiry creation — same pattern as
 * sendInquiryAlertSms in send-sms.ts.
 */
export async function sendSystemEmail(message: {
  to: string | string[];
  subject: string;
  text: string;
  replyTo?: string | string[];
  /** Shown as the sender's name; the address stays SYSTEM_EMAIL_FROM's. */
  fromName?: string;
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
  /** The project this email is about: it's sent in that project's page colors. */
  eventId?: string | null;
}) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.SYSTEM_EMAIL_FROM;

  if (!apiKey || !from) {
    console.error("sendSystemEmail skipped — RESEND_API_KEY or SYSTEM_EMAIL_FROM is not set:", message.subject);
    return null;
  }

  const resend = new Resend(apiKey);
  const address = from.match(/<([^>]+)>/)?.[1] ?? from.trim();
  const { data, error } = await resend.emails.send({
    from: message.fromName ? `${message.fromName.replace(/["<>]/g, "")} <${address}>` : from,
    ...(message.attachments?.length ? { attachments: message.attachments.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })) } : {}),
    to: message.to,
    subject: message.subject,
    // Links show as names ("Your portal"), not addresses; the text part keeps them usable.
    text: emailTextFromText(message.text),
    html: emailHtmlFromText(message.text, await getEmailStyleFor(message.eventId), process.env.NEXT_PUBLIC_APP_URL || "https://www.cratesdjs.com"),
    replyTo: message.replyTo
  });

  if (error) throw new Error(error.message);
  return data?.id ?? null;
}

/** True when sendSystemEmail can actually send (Resend key and sender set). */
export function systemEmailReady(): boolean {
  return !!process.env.RESEND_API_KEY && !!process.env.SYSTEM_EMAIL_FROM;
}

/** The SYSTEM_EMAIL_FROM address on its own (for the thread record). */
export function systemEmailAddress(): string | null {
  const from = process.env.SYSTEM_EMAIL_FROM;
  if (!from) return null;
  return from.match(/<([^>]+)>/)?.[1] ?? from.trim();
}
