"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Compass, X } from "lucide-react";
import { reportWalkthrough, startTour, tourRunning } from "@/components/admin/guided-tour";
import { useDjWalkthroughs } from "@/lib/use-dj-walkthroughs";

const LATER = "dcdj-walkthrough-later";

function laterSet(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(LATER) || "[]") as string[]);
  } catch {
    return new Set();
  }
}

/**
 * A walkthrough the office sent (Admin → DJ Walkthroughs) that this DJ hasn't
 * finished: a small card offering to start it. "Later" hides it until they
 * next open the portal; it comes back until they finish it.
 */
export function WalkthroughPrompt() {
  const { list } = useDjWalkthroughs();
  const router = useRouter();
  const pathname = usePathname();
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [running, setRunning] = useState(true);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only state, read after mount
    setHidden(laterSet());
    setRunning(tourRunning());
    const t = setInterval(() => setRunning(tourRunning()), 1500);
    return () => clearInterval(t);
  }, [pathname]);

  const next = (list ?? []).find((w) => w.status !== "done" && !hidden.has(w.id));
  if (!next || running || pathname.startsWith("/dj-dashboard/walkthroughs")) return null;

  function later() {
    const s = laterSet();
    s.add(next!.id);
    try {
      sessionStorage.setItem(LATER, JSON.stringify([...s]));
    } catch {
      // storage blocked: hidden until the page reloads
    }
    setHidden(s);
  }
  function start() {
    reportWalkthrough(next!.id, "started");
    startTour(next!.id, (href) => router.push(href));
  }

  return (
    <div role="status" data-tour="walkthrough-prompt" className="fixed inset-x-3 bottom-20 z-[60] mx-auto max-w-sm rounded-[14px] border border-gold/40 bg-card p-4 shadow-[0_12px_40px_rgba(0,0,0,0.25)] md:bottom-6 md:left-auto md:right-6 md:mx-0">
      <div className="flex items-start gap-3">
        <Compass size={20} className="mt-0.5 shrink-0 text-gold" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[1.5px] text-gold-dim">{next.status === "started" ? "Pick up your walkthrough" : "New walkthrough from the office"}</p>
          <p className="mt-1 text-sm font-semibold">{next.title}</p>
          {next.summary && <p className="mt-1 line-clamp-2 text-xs text-muted">{next.summary}</p>}
        </div>
        <button onClick={later} aria-label="Later" className="-m-1 p-1 text-muted hover:text-foreground">
          <X size={16} />
        </button>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <button onClick={later} className="rounded-[10px] px-3 py-1.5 text-xs text-muted hover:text-foreground">
          Later
        </button>
        <button onClick={start} className="rounded-[10px] bg-gold px-3 py-1.5 text-xs font-medium text-[#1A140A] hover:brightness-105">
          {next.status === "started" ? "Continue" : "Start"}
        </button>
      </div>
    </div>
  );
}
