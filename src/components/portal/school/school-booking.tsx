"use client";

import { useMemo, useRef, useState } from "react";
import { Check, ChevronDown, CircleCheck, Clock, Loader2 } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";
import type { StepState } from "@/lib/school/events";

export interface SchoolPackage {
  id: string;
  name: string;
  description: string;
  pricing_type: "fixed" | "starting_at" | "quote";
  price: number | null;
  hours: number | null;
  features: string[];
  included_addons: string[];
  entitlements: { live_requests: boolean };
}

export interface SchoolInfo {
  ready: boolean;
  packages: SchoolPackage[];
  requested: { id?: string; name?: string; price?: number | null; pricing_type?: string; requested_at?: string; captured_at?: string } | null;
  requestedPackageId: string | null;
  progress: { key: "choose" | "quote" | "confirm"; label: string; state: StepState }[];
  canSignPay: boolean;
  viaSchool: boolean;
  music: { cleanEdits: "clean_only" | "radio_edits" | "dj_judgement"; cleanNotes: string; cues: { time: string; label: string; note?: string }[] };
  rules: { cleanOnly: boolean; blockedArtists: string[]; blockedSongs: string[]; note: string } | null;
  liveRequests: { included: boolean; eligible: boolean; open: boolean; paused?: boolean; link: string | null; code?: string | null; previewLink?: string | null; canManage?: boolean };
}

export const priceText = (p: { pricing_type?: string; price?: number | null }) =>
  p.pricing_type === "quote" || p.price == null ? "Price on request" : `${p.pricing_type === "starting_at" ? "From " : ""}$${Number(p.price).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

/** Choose package → Review quote → Confirm booking, from the event's real records. */
export function SchoolProgress({ steps, className }: { steps: SchoolInfo["progress"]; className?: string }) {
  return (
    <ol className={cn("flex flex-wrap items-center gap-x-2 gap-y-2 text-sm", className)} aria-label="Booking progress" data-tour="school-progress">
      {steps.map((s, i) => (
        <li key={s.key} className="flex items-center gap-2">
          <span
            className={cn(
              "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold",
              s.state === "done" ? "border-gold bg-gold text-[#1a140b]" : s.state === "current" ? "border-gold text-gold-dim" : "border-border text-muted"
            )}
            aria-hidden
          >
            {s.state === "done" ? <Check size={13} /> : i + 1}
          </span>
          <span className={cn(s.state === "todo" ? "text-muted" : "font-medium")}>
            {s.label}
            <span className="sr-only">{s.state === "done" ? " (done)" : s.state === "current" ? " (current step)" : ""}</span>
          </span>
          {i < steps.length - 1 && <span aria-hidden className="mx-1 text-muted">→</span>}
        </li>
      ))}
    </ol>
  );
}

/**
 * Booking & Billing → package picker. Cards are a radio group (mouse, touch,
 * arrow keys, space). Nothing is selected for a new request; an existing
 * request reopens selected. One "Request this package" action, guarded so a
 * double-click or retry is one request.
 */
export function SchoolPackagePicker({ eventId, info, booked, onRequested }: { eventId: string; info: SchoolInfo; booked: boolean; onRequested: () => void }) {
  const [selected, setSelected] = useState<string | null>(info.requestedPackageId);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [received, setReceived] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  // One key per chosen package: the same submission is never saved twice.
  const keys = useRef<Record<string, string>>({});
  const keyFor = (id: string) => (keys.current[id] ??= typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const pkgs = info.packages;
  const chosen = pkgs.find((p) => p.id === selected) ?? null;
  const alreadyRequested = !!selected && selected === info.requestedPackageId;
  const allFeatures = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const p of pkgs)
      for (const f of [...p.features, ...p.included_addons])
        if (!/^everything in /i.test(f) && !seen.has(f)) {
          seen.add(f);
          out.push(f);
        }
    return out;
  }, [pkgs]);
  // "Everything in X" counts X's features too.
  const has = (p: SchoolPackage, f: string): boolean => {
    if (p.features.includes(f) || p.included_addons.includes(f)) return true;
    const base = p.features.map((x) => x.match(/^everything in (.+)$/i)?.[1]).find(Boolean);
    const prev = base ? pkgs.find((q) => q.name.toLowerCase() === base.toLowerCase()) : null;
    return prev ? has(prev, f) : false;
  };

  function move(dir: 1 | -1) {
    if (!pkgs.length) return;
    const i = pkgs.findIndex((p) => p.id === selected);
    const next = pkgs[(i + dir + pkgs.length) % pkgs.length];
    setSelected(next.id);
    document.getElementById(`pkg-${next.id}`)?.focus();
  }

  async function request() {
    if (!chosen || sending) return;
    setSending(true);
    setError(null);
    try {
      const r = await fetch(`/api/portal/events/${eventId}/school-package`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ packageId: chosen.id, requestKey: keyFor(chosen.id) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "The request didn't go through. Try again.");
      setReceived(true);
      onRequested();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The request didn't go through. Try again.");
    } finally {
      setSending(false);
    }
  }

  if (!pkgs.length) {
    return (
      <GlassCard>
        <p className="text-sm font-semibold">Packages</p>
        <p className="mt-1 text-sm text-muted">School packages aren&apos;t set up yet. Digital Crate DJs will send your quote directly.</p>
      </GlassCard>
    );
  }

  return (
    <div className="flex flex-col gap-4 pb-24 lg:pb-0" data-tour="school-packages">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-[28px] font-light leading-tight">Choose your package</h2>
          <p className="mt-1 text-sm text-muted">Live mixing, music planning, sound and lighting for your dance. Prices are starting prices; your quote confirms the final price.</p>
        </div>
        <SchoolProgress steps={info.progress} />
      </div>

      <div role="radiogroup" aria-label="School packages" className="grid gap-4 md:grid-cols-3">
        {pkgs.map((p) => {
          const on = selected === p.id;
          return (
            <div
              key={p.id}
              id={`pkg-${p.id}`}
              role="radio"
              aria-checked={on}
              aria-disabled={booked}
              tabIndex={on || (!selected && p === pkgs[0]) ? 0 : -1}
              onClick={() => !booked && setSelected(p.id)}
              onKeyDown={(e) => {
                if (booked) return;
                const act = e.key === " " || e.key === "Enter" ? () => setSelected(p.id) : e.key === "ArrowRight" || e.key === "ArrowDown" ? () => move(1) : e.key === "ArrowLeft" || e.key === "ArrowUp" ? () => move(-1) : null;
                if (act) {
                  e.preventDefault();
                  act();
                }
              }}
              className={cn(
                "relative flex cursor-pointer flex-col gap-3 rounded-[16px] border bg-[var(--card)] p-5 text-left shadow-card transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
                on ? "border-gold ring-1 ring-gold" : "border-border hover:border-gold/50",
                booked && !on && "opacity-60"
              )}
            >
              <span className={cn("absolute right-4 top-4 flex h-6 w-6 items-center justify-center rounded-full border", on ? "border-gold bg-gold text-[#1a140b]" : "border-border")} aria-hidden>
                {on && <Check size={14} />}
              </span>
              <div className="pr-8">
                <p className="text-lg font-semibold">{p.name}</p>
                <p className="mt-0.5 font-display text-2xl text-gold-dim">{priceText(p)}</p>
                {p.hours ? <p className="text-xs text-muted">Up to {p.hours} hours</p> : null}
              </div>
              <p className="text-sm text-muted">{p.description}</p>
              <ul className="flex flex-col gap-1.5 text-sm">
                {[...p.features, ...p.included_addons.filter((a) => !p.features.some((f) => f.toLowerCase().includes(a.toLowerCase())))].map((f) => (
                  <li key={f} className="flex gap-2">
                    <CircleCheck size={15} className="mt-0.5 shrink-0 text-gold-dim" aria-hidden /> {f}
                  </li>
                ))}
              </ul>
              {p.id === info.requestedPackageId && <span className="mt-auto w-fit rounded-full bg-gold/15 px-2.5 py-0.5 text-[11px] font-semibold text-gold-dim">Requested</span>}
            </div>
          );
        })}
      </div>

      <div className="rounded-[14px] border border-border">
        <button type="button" onClick={() => setCompareOpen((v) => !v)} aria-expanded={compareOpen} aria-controls="compare-table" className="flex w-full items-center justify-between gap-2 px-4 py-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
          Compare all features <ChevronDown size={16} className={cn("transition-transform", compareOpen && "rotate-180")} aria-hidden />
        </button>
        {compareOpen && (
          <div id="compare-table" className="overflow-x-auto border-t border-border">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="text-left">
                  <th className="px-4 py-2 font-medium text-muted">Feature</th>
                  {pkgs.map((p) => (
                    <th key={p.id} className="px-3 py-2 text-center font-semibold">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {allFeatures.map((f) => (
                  <tr key={f} className="border-t border-border">
                    <td className="px-4 py-2">{f}</td>
                    {pkgs.map((p) => (
                      <td key={p.id} className="px-3 py-2 text-center">
                        {has(p, f) ? <Check size={16} className="mx-auto text-gold-dim" aria-label="Included" /> : <span className="text-muted" aria-label="Not included">—</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* The selection and its one action: inline on wide screens, pinned to the bottom on phones. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-[var(--card)]/95 p-3 pb-[max(12px,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.08)] backdrop-blur lg:static lg:rounded-[14px] lg:border lg:p-4 lg:shadow-card" data-tour="school-package-summary">
        {received || (alreadyRequested && !error) ? (
          <div className="flex items-start gap-3" role="status">
            <Clock size={18} className="mt-0.5 shrink-0 text-gold-dim" aria-hidden />
            <div>
              <p className="text-sm font-semibold">{booked ? `Booked: ${chosen?.name ?? info.requested?.name ?? "your package"}` : `Request received: ${chosen?.name ?? info.requested?.name}`}</p>
              {!booked && <p className="text-xs text-muted">Digital Crate DJs will confirm availability for your date and send your quote. You&apos;ll see it here and get an email.</p>}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0" aria-live="polite">
              {chosen ? (
                <>
                  <p className="text-xs uppercase tracking-wide text-muted">Selected</p>
                  <p className="truncate text-sm font-semibold">
                    {chosen.name} · <span className="text-gold-dim">{priceText(chosen)}</span>
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted">{booked ? "This dance is booked." : "Select a package to continue."}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void request()}
              disabled={!chosen || sending || booked}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-gold px-6 text-sm font-semibold text-[#1a140b] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
            >
              {sending && <Loader2 size={15} className="animate-spin" aria-hidden />} Request this package
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-status-declined">
            {error}
          </p>
        )}
        {(received || alreadyRequested) && !booked && (
          <button type="button" className="mt-2 text-xs text-gold-dim underline" onClick={() => {
              setReceived(false);
              setSelected(null);
            }}>
            Choose a different package
          </button>
        )}
      </div>
    </div>
  );
}
