"use client";

import { Suspense, use as usePromise, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Tabs } from "@/components/ui/tabs";
import { ClientTabLink } from "@/components/project/client-tab-link";
import { SHARED_PROJECT_TABS, projectTabFor } from "@/lib/project-tabs";
import Link from "next/link";
import { PageHeader } from "@/components/dashboard/page-header";
import { GlassCard } from "@/components/ui/glass-card";
import { ArrowLeft, CalendarDays, ClipboardList, MapPin } from "lucide-react";
import { EmailThreadPanel } from "@/components/project/email-thread-panel";
import { ChangeOrdersPanel, type ChangeOrderData } from "@/components/project/change-orders-panel";
import { PlaybookPanel } from "@/components/project/playbook-panel";
import { EventAgreementSection } from "@/components/project/event-agreement-section";
import { FilesPanel } from "@/components/project/files-panel";
import { QuestionnaireSummary } from "@/components/project/questionnaire-summary";
import { PackageTemplatePicker } from "@/components/project/package-template-picker";
import { PackageSelectionPanel } from "@/components/project/package-selection-panel";
import { WeddingBasicsInsights } from "@/components/project/wedding-basics-insights";
import { PackageRecommendation } from "@/components/project/package-recommendation";
import type { MergeContext } from "@/lib/merge-fields";
import { bookingMergeContext } from "@/lib/dj/booking-merge";

interface ClientRow {
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  email: string | null;
}

interface EventDetail {
  event_category?: string | null;
  id: string;
  event_code: string;
  title: string;
  starts_at: string | null;
  ends_at: string | null;
  event_type: string | null;
  expected_guests: number | null;
  final_amount: number | null;
  quoted_amount: number | null;
  deposit_amount: number | null;
  djs: { display_name: string } | null;
  venues: { name: string } | null;
  clients: ClientRow | null;
}

interface Balance {
  totalDueCents: number;
  paidCents: number;
  balanceCents: number;
}

interface PaymentRow {
  id: string;
  kind: string;
  amount_cents: number;
  status: string;
  paid_at: string | null;
  created_at: string;
}

function clientName(c: ClientRow | null) {
  if (!c) return null;
  return c.company_name || [c.first_name, c.last_name].filter(Boolean).join(" ") || "Unnamed contact";
}

function money(cents: number) {
  return `$${(cents / 100).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

// Same tab names and order as the client's portal and the office project page, so a DJ, the office and the client mean the same place. DJs also get Tasks.
const DJ_TABS = [...SHARED_PROJECT_TABS.map((t) => ({ key: t.key as string, label: t.label as string })), { key: "tasks", label: "Tasks" }];

export default function DjProjectPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted">Loading...</p>}>
      <DjProjectInner params={params} />
    </Suspense>
  );
}

function DjProjectInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = usePromise(params);
  const searchParams = useSearchParams();
  const raw = projectTabFor(searchParams.get("tab"), typeof window !== "undefined" ? window.location.hash : "");
  const tab = raw && DJ_TABS.some((t) => t.key === raw) ? raw : "overview";
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [balance, setBalance] = useState<Balance | null>(null);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [changeOrders, setChangeOrders] = useState<ChangeOrderData[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/admin/events/${id}`)
      .then((r) => r.json().then((data) => ({ ok: r.ok, data })))
      .then(({ ok, data }) => {
        if (!ok) throw new Error(data.error || "Failed to load project");
        setEvent(data.event);
        setBalance(data.balance);
        setPayments(data.payments ?? []);
        setChangeOrders(data.changeOrders ?? []);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Something went wrong."));
  }, [id]);

  if (error) {
    return (
      <>
        <PageHeader title="Project" action={<BackLink />} />
        <p className="p-6 text-sm text-status-declined">{error}</p>
      </>
    );
  }

  if (!event) {
    return (
      <>
        <PageHeader title="Project" action={<BackLink />} />
        <p className="p-6 text-sm text-muted">Loading...</p>
      </>
    );
  }

  const name = clientName(event.clients);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const balanceCents = balance?.balanceCents ?? 0;

  const mergeContext: MergeContext = bookingMergeContext(event, balanceCents, origin);


  return (
    <>
      <PageHeader title={event.title} subtitle={name ?? "No client linked"} action={<BackLink />} />
      <div className="flex flex-col gap-6 p-6">
        <GlassCard className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted">
          <span className="flex items-center gap-1.5">
            <CalendarDays size={14} />
            {event.starts_at ? new Date(event.starts_at).toLocaleString() : "Date TBD"}
          </span>
          <span className="flex items-center gap-1.5">
            <MapPin size={14} /> {event.venues?.name ?? "No venue"}
          </span>
          {balanceCents > 0 && <span>Balance due: {money(balanceCents)}</span>}
          {event.event_category === "wedding" && (
            <Link href={`/dj-dashboard/projects/${id}/brief`} className="ml-auto text-xs font-medium text-gold-dim hover:underline" data-tour="dj-brief-link">
              Day-before brief →
            </Link>
          )}
        </GlassCard>

        <div data-tour="dj-project-tabs">
          <Tabs items={DJ_TABS} active={tab} hrefFor={(key) => `/dj-dashboard/projects/${id}?tab=${key}`} emphasis />
        </div>

        {tab === "overview" && (
          <div className="flex flex-col gap-6">
            <ChangeOrdersPanel
              changeOrders={changeOrders}
              role="dj"
              onAcknowledge={async (changeOrderId) => {
                const res = await fetch(`/api/events/${id}/change-orders/${changeOrderId}/acknowledge`, { method: "POST" });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || "Failed to acknowledge");
                setChangeOrders((prev) => prev.map((c) => (c.id === changeOrderId ? data.changeOrder : c)));
              }}
            />
            {/* The client's chosen package and price: the same card the client sees on their event page. */}
            <PackageSelectionPanel eventId={id} />
            <PackageRecommendation eventId={id} />
            <PackageTemplatePicker eventId={id} />
          </div>
        )}

        {tab === "music" && (
          <div className="flex flex-col gap-6">
            {(event.event_category === "wedding" || !event.event_category) && (
              <GlassCard className="flex flex-col gap-3" data-tour="dj-wedding-basics">
                <div className="flex items-center gap-2">
                  <ClipboardList size={16} className="text-gold" />
                  <div>
                    <p className="text-sm font-semibold">Wedding Basics</p>
                    <p className="text-xs text-muted">The couple&apos;s answers, how to reach them, and the packages that fit.</p>
                  </div>
                </div>
                <WeddingBasicsInsights eventId={id} />
              </GlassCard>
            )}
            <ClientTabLink eventId={id} tab="music" hasClient={!!event.clients} asText />
          </div>
        )}

        {tab === "billing" && (
          <div className="flex flex-col gap-6">
            {/* The agreement (draft, send, track signing) and the client's invoice, incl. when the balance is due. */}
            <section id="dj-project-agreement" className="scroll-mt-6 flex flex-col gap-2" data-tour="dj-project-agreement">
              <h2 className="font-display text-xl">Agreement &amp; invoice</h2>
              <EventAgreementSection eventId={id} printHref={`/dj-dashboard/projects/${id}/invoice`} />
            </section>
            {balance && (
              <GlassCard className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">Payments</p>
                  <div className="flex gap-4 text-xs text-muted">
                    <span>Total: {money(balance.totalDueCents)}</span>
                    <span>Paid: {money(balance.paidCents)}</span>
                    <span className={balance.balanceCents > 0 ? "font-semibold text-status-declined" : "font-semibold text-status-approved"}>
                      Balance: {money(balance.balanceCents)}
                    </span>
                  </div>
                </div>
                {payments.length === 0 ? (
                  <p className="text-xs text-muted">No payments recorded yet.</p>
                ) : (
                  <div className="flex flex-col divide-y divide-border">
                    {payments.map((p) => (
                      <div key={p.id} className="flex items-center justify-between py-2 text-sm first:pt-0">
                        <span className="capitalize">{p.kind}</span>
                        <span className="text-xs text-muted">{p.status}</span>
                        <span className="text-xs text-muted">{p.paid_at ? new Date(p.paid_at).toLocaleDateString() : new Date(p.created_at).toLocaleDateString()}</span>
                        <span className="font-medium">{money(p.amount_cents)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </GlassCard>
            )}
            <ClientTabLink eventId={id} tab="billing" hasClient={!!event.clients} asText />
          </div>
        )}

        {tab === "forms" && (
          <div className="flex flex-col gap-6">
            <QuestionnaireSummary eventId={id} />
            <ClientTabLink eventId={id} tab="forms" hasClient={!!event.clients} asText />
          </div>
        )}

        {tab === "files" && (
          <div className="flex flex-col gap-6">
            <EmailThreadPanel
              eventId={id}
              hasClient={!!event.clients}
              clientDisplayName={name}
              clientEmail={event.clients?.email ?? null}
              mergeContext={mergeContext}
            />
            <FilesPanel eventId={id} />
            <ClientTabLink eventId={id} tab="files" hasClient={!!event.clients} asText />
          </div>
        )}

        {tab === "tasks" && <PlaybookPanel eventId={id} />}
      </div>
    </>
  );
}

function BackLink() {
  return (
    <Link
      href="/dj-dashboard/bookings"
      className="flex items-center gap-1.5 rounded-[10px] border border-black/12 px-3.5 py-2 text-xs font-medium text-muted transition-colors hover:border-black/25 hover:text-foreground"
    >
      <ArrowLeft size={14} /> Back to Bookings
    </Link>
  );
}
