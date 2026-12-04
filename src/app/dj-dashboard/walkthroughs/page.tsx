"use client";

import { useRouter } from "next/navigation";
import { Compass } from "lucide-react";
import { PageHeader } from "@/components/dashboard/page-header";
import { GlassCard } from "@/components/ui/glass-card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusChip } from "@/components/ui/status-chip";
import { reportWalkthrough, startTour } from "@/components/admin/guided-tour";
import { useDjWalkthroughs } from "@/lib/use-dj-walkthroughs";

/** Walkthroughs the office sent this DJ: start, continue or replay any of them. */
export default function DjWalkthroughsPage() {
  const router = useRouter();
  const { list } = useDjWalkthroughs();
  const go = (id: string, status: string) => {
    if (status !== "done") reportWalkthrough(id, "started");
    startTour(id, (href) => router.push(href));
  };
  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Overview" }, { label: "Walkthroughs" }]} title="Walkthroughs" subtitle="Step-by-step guides the office sent you. Start, continue or replay any of them." />
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 px-6 py-6" data-tour="dj-walkthrough-list">
        {list === null && <p className="text-sm text-muted">Loading…</p>}
        {list && list.length === 0 && <EmptyState icon={Compass} title="No walkthroughs yet" body="When the office sends you one, it shows up here and as a notification." />}
        {list?.map((w) => (
          <GlassCard key={w.id} className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold">{w.title}</p>
                <StatusChip tone={w.status === "done" ? "approved" : w.status === "started" ? "pending" : "muted"}>{w.status === "done" ? "Done" : w.status === "started" ? "Started" : "New"}</StatusChip>
              </div>
              {w.summary && <p className="mt-1 text-xs text-muted">{w.summary}</p>}
              <p className="mt-1 text-[11px] text-muted">Sent {new Date(w.sentAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</p>
            </div>
            <button onClick={() => go(w.id, w.status)} className="rounded-[10px] bg-gold px-4 py-2 text-xs font-semibold text-[#1A140A] hover:brightness-105">
              {w.status === "done" ? "Replay" : w.status === "started" ? "Continue" : "Start"}
            </button>
          </GlassCard>
        ))}
      </div>
    </>
  );
}
