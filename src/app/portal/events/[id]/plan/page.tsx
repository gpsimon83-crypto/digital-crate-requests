"use client";

import { Suspense, use as usePromise, useEffect, useState } from "react";
import { PortalTopHeader } from "@/components/portal/portal-top-header";
import { PlanDashboard } from "@/components/portal/plan/plan-dashboard";

/** Plan Your Event: choose a package, see the quote, reserve the date or book a planning call. Same top bar as the event page. */
export default function PlanYourEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = usePromise(params);
  const [firstName, setFirstName] = useState<string | null>(null);
  const [staff, setStaff] = useState(false);
  useEffect(() => {
    fetch("/api/portal/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        setFirstName(d?.client?.first_name ?? null);
        setStaff(!!d?.staff);
      })
      .catch(() => undefined);
  }, []);
  return (
    <div className="min-h-dvh bg-background">
      <PortalTopHeader eventId={id} firstName={firstName} exitHref={staff ? `/admin/events/${id}` : null} />
      <Suspense fallback={<p className="px-[4%] pt-6 text-sm text-muted">Loading…</p>}>
        <PlanDashboard eventId={id} />
      </Suspense>
    </div>
  );
}
