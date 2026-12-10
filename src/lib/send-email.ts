import nodemailer from "nodemailer";
import type { EmailAccountInternal } from "@/lib/data/email-accounts";
import { emailHtmlFromText, emailTextFromText } from "@/lib/email-links";
import { getEmailStyleFor } from "@/lib/email-style-server";

export async function sendEmailFromAccount(
  account: EmailAccountInternal,
  message: {
    to: string;
    subject: string;
    text: string;
    fromName?: string;
    attachments?: { filename: string; content: Buffer; contentType?: string }[];
    /** Hidden copy (the office copy for DCDJ clients). */
    bcc?: string | null;
    /** The project this email is about: it's sent in that project's page colors. */
    eventId?: string | null;
  }
) {
  const transporter = nodemailer.createTransport({
    host: account.smtpHost,
    port: account.smtpPort,
    secure: account.smtpPort === 465,
    auth: { user: account.emailAddress, pass: account.password }
  });

  const info = await transporter.sendMail({
    from: message.fromName ? `"${message.fromName}" <${account.emailAddress}>` : account.emailAddress,
    to: message.to,
    ...(message.bcc ? { bcc: message.bcc } : {}),
    subject: message.subject,
    // Links show as names ("Your portal"), not addresses; the text part keeps them usable.
    text: emailTextFromText(message.text),
    html: emailHtmlFromText(message.text, await getEmailStyleFor(message.eventId), process.env.NEXT_PUBLIC_APP_URL || "https://www.cratesdjs.com"),
    attachments: message.attachments
  });

  return info.messageId;
}

export async function verifyAccountConnection(account: EmailAccountInternal) {
  const transporter = nodemailer.createTransport({
    host: account.smtpHost,
    port: account.smtpPort,
    secure: account.smtpPort === 465,
    auth: { user: account.emailAddress, pass: account.password }
  });
  await transporter.verify();
}
