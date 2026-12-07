"use client";

import Link from "next/link";
import { Mail, Phone, UserRound } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";

export interface ReceivedInquiry {
  kind: "inquiry" | "consultation";
  source: "website" | "wordpress" | "scheduler";
  created_at: string;
  verified_at: string | null;
  name: string;
  email: string;
  phone: string | null;
  event_date: string | null;
  event_type: string | null;
  venue_name: string | null;
  expected_guests: number | null;
  budget_range?: string | null;
  message: string | null;
  slot_start: string | null;
  preferred_dj: { display_name: string } | null;
  package?: { name: string } | null;
}

interface ClientInfo {
  id: string;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  referral_source?: string | null;
}

const SOURCE: Record<ReceivedInquiry["source"], string> = {
  website: "cratesdjs.com booking form",
  wordpress: "digitalcratedjs.com booking form",
  scheduler: "Consultation scheduler"
};

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(7.5rem,auto)_minmax(0,1fr)] gap-3 py-1.5 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/**
 * The client's contact details, and everything they sent in the form that
 * created this project, exactly as received.
 */
export function ClientReceivedCard({
  client,
  received,
  budgetRange,
  createdAt,
  noMoney,
  onEditContact
}: {
  client: ClientInfo | null;
  received: ReceivedInquiry | null;
  budgetRange: string | null;
  createdAt: string;
  noMoney: boolean;
  onEditContact?: () => void;
}) {
  const name = client ? [client.first_name, client.last_name].filter(Boolean).join(" ") || client.company_name || "Unnamed client" : null;
  const differs = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.trim().toLowerCase() !== b.trim().toLowerCase();
  const budget = received?.budget_range ?? budgetRange;

  return (
    <GlassCard className="flex flex-col gap-4" data-tour="client-received">
      <div className="flex items-center justify-between gap-2">
        <p className="font-display text-xl">Client</p>
        {client && onEditContact && (
          <button type="button" onClick={onEditContact} className="text-xs text-gold hover:underline">
            Edit contact
          </button>
        )}
      </div>

      {!client ? (
        <p className="text-sm text-muted">No client is linked to this project yet. Use Link a client on the Activity tab.</p>
      ) : (
        <dl className="divide-y divide-border border-t border-border" data-tour="client-contact">
          <Line label="Name">
            <Link href={`/admin/clients/${client.id}`} className="inline-flex items-center gap-1.5 hover:text-gold">
              <UserRound size={13} aria-hidden /> {name}
            </Link>
            {client.company_name && name !== client.company_name ? <span className="text-muted"> · {client.company_name}</span> : null}
          </Line>
          <Line label="Email">
            {client.email ? (
              <a href={`mailto:${client.email}`} className="inline-flex items-center gap-1.5 hover:text-gold">
                <Mail size={13} aria-hidden /> {client.email}
              </a>
            ) : (
              <span className="text-muted">Not on file</span>
            )}
          </Line>
          <Line label="Phone">
            {client.phone ? (
              <a href={`tel:${client.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1.5 hover:text-gold">
                <Phone size={13} aria-hidden /> {client.phone}
              </a>
            ) : (
              <span className="text-muted">Not on file</span>
            )}
          </Line>
          <Line label="How they found us">{client.referral_source || <span className="text-muted">Not recorded</span>}</Line>
        </dl>
      )}

      <div className="flex flex-col gap-1" data-tour="client-received-form">
        <p className="text-xs font-semibold uppercase tracking-[1.5px] text-muted">What they sent</p>
        {received ? (
          <dl className="divide-y divide-border border-t border-border">
            <Line label="Sent">
              {when(received.created_at)} · {SOURCE[received.source] ?? received.source}
              {received.verified_at ? <span className="text-muted"> · email confirmed</span> : <span className="text-muted"> · approved without email confirmation</span>}
            </Line>
            <Line label="Name">{received.name}</Line>
            <Line label="Email">
              {received.email}
              {differs(received.email, client?.email) && <span className="text-status-pending"> (contact now has {client!.email})</span>}
            </Line>
            <Line label="Phone">
              {received.phone || <span className="text-muted">Left blank</span>}
              {differs(received.phone, client?.phone) && <span className="text-status-pending"> (contact now has {client!.phone})</span>}
            </Line>
            {received.kind === "consultation" ? (
              <Line label="Call requested">{received.slot_start ? when(received.slot_start) : "—"}</Line>
            ) : (
              <>
                <Line label="Event date">{received.event_date ? day(received.event_date) : "—"}</Line>
                <Line label="Event type">{received.event_type || "—"}</Line>
                <Line label="Venue">{received.venue_name || <span className="text-muted">Left blank</span>}</Line>
                <Line label="Guests">{received.expected_guests ?? <span className="text-muted">Left blank</span>}</Line>
                {!noMoney && <Line label="Budget">{received.budget_range || <span className="text-muted">Left blank</span>}</Line>}
                <Line label="DJ asked for">{received.preferred_dj?.display_name || <span className="text-muted">No preference</span>}</Line>
                {received.package?.name && <Line label="Package">{received.package.name}</Line>}
              </>
            )}
            <Line label="Message">{received.message ? <span className="whitespace-pre-wrap">{received.message}</span> : <span className="text-muted">Left blank</span>}</Line>
          </dl>
        ) : (
          <div className="border-t border-border pt-2 text-sm text-muted">
            <p>This project wasn&apos;t created from a website form, so there&apos;s no original submission to show. Created {when(createdAt)}.</p>
            {!noMoney && budget && <p className="mt-1">Budget: <span className="text-foreground">{budget}</span></p>}
          </div>
        )}
      </div>
    </GlassCard>
  );
}
