"use client";

import { use as usePromise } from "react";
import { PlanDashboard } from "@/components/portal/plan/plan-dashboard";

/** Plan Your Event: choose a package, see the quote, reserve the date or book a planning call. */
export default function PlanYourEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = usePromise(params);
  return <PlanDashboard eventId={id} />;
}
