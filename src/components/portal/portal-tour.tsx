"use client";

import { useSyncExternalStore } from "react";
import { Compass, X } from "lucide-react";
import { startTourHere, tourRunning } from "@/components/admin/guided-tour";

const SEEN = "dcdj-portal-tour-seen";
const CHANGE = "dcdj-portal-tour-seen-change";

function seen(): boolean {
  try {
    return localStorage.getItem(SEEN) === "1";
  } catch {
    return true; // storage blocked: don't nag
  }
}
function markSeen() {
  try {
    localStorage.setItem(SEEN, "1");
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event(CHANGE));
}
const subscribe = (cb: () => void) => {
  window.addEventListener(CHANGE, cb);
  window.addEventListener("dcdj-tour-change", cb);
  return () => {
    window.removeEventListener(CHANGE, cb);
    window.removeEventListener("dcdj-tour-change", cb);
  };
};

const tourId = (school: boolean) => (school ? "client-portal-school" : "client-portal");

/** "Take the tour": starts the walkthrough of the client's event page. */
export function TakeTourButton({ school }: { school: boolean }) {
  return (
    <button
      type="button"
      onClick={() => {
        markSeen();
        startTourHere(tourId(school));
      }}
      className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-sm text-muted hover:border-gold hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
      data-tour="portal-tour-button"
    >
      <Compass size={14} aria-hidden /> Take the tour
    </button>
  );
}

/** First visit on this device: offer the walkthrough once. */
export function TourOffer({ school }: { school: boolean; /** No longer shown (the page header welcomes them by name); kept so callers needn't change. */ name?: string | null }) {
  const show = useSyncExternalStore(
    subscribe,
    () => !seen() && !tourRunning(),
    () => false
  );
  if (!show) return null;
  return (
    <div className="mb-4 flex flex-col gap-3 rounded-[14px] border border-gold/50 bg-gold/10 px-4 py-3 sm:flex-row sm:items-center" role="region" aria-label="Portal tour">
      <Compass size={20} className="hidden shrink-0 text-gold sm:block" aria-hidden />
      <p className="min-w-0 flex-1 text-sm">
        <span className="font-semibold">New here?</span> Take a one-minute tour: where everything is, and the three steps to reserve your date.
      </p>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          onClick={() => {
            markSeen();
            startTourHere(tourId(school));
          }}
          className="inline-flex min-h-10 items-center rounded-full bg-gold px-4 text-sm font-semibold text-[var(--on-gold)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
        >
          Take the tour
        </button>
        <button type="button" onClick={markSeen} className="inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-sm text-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
          <X size={14} aria-hidden /> Not now
        </button>
      </div>
    </div>
  );
}
