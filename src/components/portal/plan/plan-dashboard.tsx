"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, CalendarCheck, CalendarDays, Check, CheckCircle2, Clock, ExternalLink, Loader2, MapPin, MessageSquare, Phone, QrCode, Sparkles, Users } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { HoldToSign } from "@/components/portal/hold-to-sign";
import { SideDrawer } from "@/components/ui/side-drawer";
import { cn } from "@/lib/utils";
import { addonPriceOn, buildQuote, CAPABILITY_LABEL, isPriceable, money, NEED_QUESTIONS, recommend, type Answers, type Capability, type Need, type PlanPackage, type Quote } from "@/lib/plan/quote";
import type { PlanView } from "@/lib/plan/view";

type View = PlanView & { theme?: string; themeDark?: boolean; ready?: boolean; permissions: { staffPreview: boolean; canSignPay: boolean; canEdit: boolean } };

const fmtDate = (iso: string | null, tz: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "Date to be confirmed");
const fmtTime = (iso: string | null, tz: string) => (iso ? new Date(iso).toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }) : "");
const key = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9-]/g, "");

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((j as { error?: string }).error ?? "Something went wrong."), { body: j });
  return j as T;
}

const COMPARE_ROWS: Capability[] = ["live_requests", "lighting", "dj_towers", "separate_sound"];

/** Plan Your Event: package guidance, comparison and add-ons, with the quote and both actions alongside. */
export function PlanDashboard({ eventId }: { eventId: string }) {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [pkgId, setPkgId] = useState<string | null>(null);
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [reserveOpen, setReserveOpen] = useState(false);
  const [callOpen, setCallOpen] = useState(false);
  const [edited, setEdited] = useState(false);

  const apply = useCallback((v: View, resetChoices: boolean) => {
    setView((cur) => ({ ...v, permissions: (v as View).permissions ?? cur?.permissions ?? { staffPreview: false, canSignPay: false, canEdit: true }, ready: (v as View).ready ?? cur?.ready }));
    if (resetChoices) {
      setAnswers(v.plan.answers ?? {});
      setPkgId(v.plan.packageId);
      setAddonIds(v.plan.addonIds ?? []);
    }
  }, []);

  const load = useCallback(
    (resetChoices = true) =>
      call<View>(`/api/portal/events/${eventId}/plan`)
        .then((v) => apply(v, resetChoices))
        .catch((e: Error) => setError(e.message)),
    [eventId, apply]
  );
  useEffect(() => {
    void load(true);
  }, [load]);
  // "Schedule a planning call" links elsewhere in the portal open the call booking here.
  const searchParams = useSearchParams();
  const callFromLink = searchParams.get("call") === "1";
  const opened = useRef(false);
  useEffect(() => {
    if (!callFromLink || !view || opened.current) return;
    opened.current = true;
    // Opened from a "Schedule a planning call" link: show the booking straight away.
    const t = setTimeout(() => setCallOpen(true), 0);
    return () => clearTimeout(t);
  }, [callFromLink, view]);

  // Same color theme as the event page, on the whole page (top bar included).
  const theme = view?.theme;
  const themeDark = !!view?.themeDark;
  useEffect(() => {
    if (!theme) return;
    const body = document.body;
    body.dataset.portalTheme = theme;
    if (themeDark) body.dataset.portalThemeDark = "";
    else delete body.dataset.portalThemeDark;
    return () => {
      delete body.dataset.portalTheme;
      delete body.dataset.portalThemeDark;
    };
  }, [theme, themeDark]);

  const locked = !!view?.plan.reservedAt || view?.state === "confirmed";
  const canEdit = !!view?.permissions.canEdit && !locked;

  // Saves the client's choices a moment after they stop changing them.
  useEffect(() => {
    if (!edited || !canEdit) return;
    const t = setTimeout(() => {
      call<View>(`/api/portal/events/${eventId}/plan`, { method: "PUT", body: JSON.stringify({ answers, packageId: pkgId, addonIds }) })
        .then((v) => {
          apply(v, false);
          setSaving("saved");
          setSaveError(null);
          setEdited(false);
        })
        .catch((e: Error) => {
          setSaving("error");
          setSaveError(e.message);
        });
    }, 700);
    return () => clearTimeout(t);
  }, [answers, pkgId, addonIds, eventId, canEdit, apply, edited]);

  const change = (fn: () => void) => {
    if (!canEdit) return;
    setEdited(true);
    setSaving("saving");
    fn();
  };

  const rec = useMemo(() => (view ? recommend(view.catalog.packages, answers) : null), [view, answers]);
  const pkg = view?.catalog.packages.find((p) => p.id === pkgId) ?? null;
  const liveQuote: Quote | null = useMemo(() => {
    if (!view || !pkg) return null;
    // The saved quote holds its prices until it expires; while changing choices, the same calculation the server runs.
    if (!edited && view.plan.packageId === pkg.id && view.savedQuote && !view.quoteExpired) return view.savedQuote;
    return buildQuote({ pkg, addons: view.catalog.addons, addonIds, policy: view.settings.policy, eventDepositDollars: view.settings.eventDepositDollars });
  }, [view, pkg, addonIds, edited]);

  if (error) return <p className="m-6 rounded-[12px] border border-status-declined/40 bg-status-declined/10 p-4 text-sm" role="alert">{error}</p>;
  if (!view) return <p className="m-6 text-sm text-muted">Loading your plan…</p>;
  const ev = view.event;
  const school = ev.school;
  const questions = NEED_QUESTIONS.filter((q) => school || view.catalog.packages.some((p) => p.entitlements[q.key]));
  const compareRows = COMPARE_ROWS.filter((r) => view.catalog.packages.some((p) => p.entitlements[r]));
  const hoursNote = ev.hours && pkg?.hours && ev.hours > pkg.hours ? `Your booking is ${ev.hours} hours; ${pkg.name} includes ${pkg.hours}. DCDJs will confirm the extra time with your agreement, or add it below if it's listed.` : null;

  return (
    <div className="px-[4%] pb-32 pt-6 lg:pb-16" data-tour="plan-page" data-portal-theme={view.theme} data-portal-theme-dark={view.themeDark ? "" : undefined}>
      <Link href={`/portal/events/${eventId}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-gold">
        <ArrowLeft size={14} aria-hidden /> Your event
      </Link>
      <header className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[3px] text-gold">Choose your package</p>
          <h1 className="mt-2 font-display text-4xl leading-[1.08] sm:text-[44px]">{ev.title}</h1>
        </div>
        {ev.isTest && <span className="rounded-full border border-dashed border-gold px-3 py-1 text-xs font-semibold text-gold">Test project · test data and test payments only</span>}
      </header>
      {view.ready === false && <p className="mt-4 rounded-[12px] border border-status-pending/40 bg-status-pending/10 p-3 text-sm">Saving choices needs one more setup step at Digital Crate DJs (migration 0084). You can still look around.</p>}
      {view.permissions.staffPreview && !view.permissions.canEdit && <p className="mt-4 rounded-[12px] border border-black/10 p-3 text-sm text-muted">Staff preview: this is what the client sees. Choices can only be changed from their login.</p>}

      {view.state === "confirmed" && <BookedBanner view={view} />}
      {view.state === "conflict" && (
        <p className="mt-4 rounded-[12px] border border-status-declined/40 bg-status-declined/10 p-4 text-sm" role="alert">
          Your agreement and deposit came in, but another booking took this time first. Digital Crate DJs has been alerted and will contact you right away to sort it out.
        </p>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <main className="flex min-w-0 flex-col gap-6">
          <GlassCard className="flex flex-col gap-3" data-tour="plan-details">
            <h2 className="font-display text-xl">Event details</h2>
            <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
              <Detail icon={CalendarDays} label="Date" value={fmtDate(ev.startsAt, ev.timezone)} />
              <Detail icon={Clock} label="Time" value={ev.startsAt ? `${fmtTime(ev.startsAt, ev.timezone)}${ev.endsAt ? ` – ${fmtTime(ev.endsAt, ev.timezone)}` : ""}${ev.hours ? ` · ${ev.hours} hrs` : ""}` : "To be confirmed"} />
              <Detail icon={MapPin} label="Venue" value={ev.venue ?? "To be confirmed"} />
              <Detail icon={Users} label="Guests" value={ev.guests != null ? String(ev.guests) : "To be confirmed"} />
            </dl>
            <p className="text-xs text-muted">From your booking. Something not right? <Link className="text-gold underline-offset-2 hover:underline" href={`/portal/events/${eventId}?tab=files`}>Message us</Link> and we&apos;ll update it.</p>
          </GlassCard>

          {questions.length > 0 && !locked && (
            <GlassCard className="flex flex-col gap-4" data-tour="plan-guidance">
              <div>
                <h2 className="font-display text-xl">What would you like?</h2>
                <p className="text-sm text-muted">Answer these and we&apos;ll point you to the package that fits for the lowest price.</p>
              </div>
              <ul className="flex flex-col divide-y divide-black/10">
                {questions.map((q) => (
                  <li key={q.key} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{q.question}</p>
                      <p className="text-xs text-muted">{q.hint}</p>
                    </div>
                    <YesNo value={answers[q.key] ?? null} disabled={!canEdit} onChange={(v) => change(() => setAnswers((a) => ({ ...a, [q.key]: v })))} label={q.short} />
                  </li>
                ))}
              </ul>
              {rec?.packageId && (
                <div className="flex flex-wrap items-center gap-3 rounded-[12px] border border-gold/40 bg-gold/5 p-3" data-tour="plan-recommendation" data-testid="plan-recommendation">
                  <Sparkles size={18} className="shrink-0 text-gold" aria-hidden />
                  <p className="min-w-0 flex-1 text-sm">{rec.sentence}</p>
                  {pkgId !== rec.packageId && (
                    <Button size="sm" variant="primary" disabled={!canEdit} onClick={() => change(() => setPkgId(rec.packageId))}>
                      Choose {view.catalog.packages.find((p) => p.id === rec.packageId)?.name}
                    </Button>
                  )}
                </div>
              )}
            </GlassCard>
          )}

          <section className="flex flex-col gap-3" aria-labelledby="pkgs" data-tour="plan-packages">
            <div className="flex items-end justify-between">
              <h2 id="pkgs" className="font-display text-xl">Compare packages</h2>
              <p className="text-xs text-muted">{view.catalog.name}</p>
            </div>
            {!view.catalog.packages.length && <p className="text-sm text-muted">Packages for this event type aren&apos;t online yet. Schedule a planning call and we&apos;ll put your quote together.</p>}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {view.catalog.packages.map((p) => (
                <PackageCard key={p.id} p={p} selected={p.id === pkgId} recommended={p.id === rec?.packageId} disabled={!canEdit} onChoose={() => change(() => setPkgId(p.id))} />
              ))}
            </div>
            {compareRows.length > 0 && view.catalog.packages.length > 1 && (
              <div className="overflow-x-auto rounded-[14px] border border-black/10">
                <table className="w-full min-w-[520px] text-sm" data-testid="plan-compare">
                  <thead>
                    <tr className="border-b border-black/10 text-left">
                      <th className="px-4 py-2 font-medium text-muted">Included</th>
                      {view.catalog.packages.map((p) => (
                        <th key={p.id} className={cn("px-4 py-2 font-semibold", p.id === pkgId && "text-gold")}>{p.name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {compareRows.map((r) => (
                      <tr key={r} className="border-b border-black/5 last:border-0">
                        <td className="px-4 py-2">{CAPABILITY_LABEL[r].replace(/^a /, "").replace(/^./, (c) => c.toUpperCase())}</td>
                        {view.catalog.packages.map((p) => (
                          <td key={p.id} className="px-4 py-2">{p.entitlements[r] ? <Check size={16} className="text-status-approved" aria-label="Included" /> : <span className="text-muted" aria-label="Not included">—</span>}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {view.catalog.addons.length > 0 && (
            <GlassCard className="flex flex-col gap-3" data-tour="plan-addons">
              <div>
                <h2 className="font-display text-xl">Add-ons</h2>
                <p className="text-sm text-muted">{pkg ? `Prices shown with ${pkg.name}. Anything it already includes is marked Included and never charged twice.` : "Choose a package to see add-on prices with it. Anything a package already includes is never charged twice."}</p>
              </div>
              <ul className="flex flex-col divide-y divide-black/10">
                {view.catalog.addons.map((a) => {
                  const included = !!pkg?.included_addon_ids.includes(a.id);
                  const on = included || addonIds.includes(a.id);
                  return (
                    <li key={a.id} className="flex items-start gap-3 py-3" data-testid={`addon-${a.name}`}>
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4 accent-[var(--gold)]"
                        checked={on}
                        disabled={included || !canEdit}
                        onChange={() => change(() => setAddonIds((cur) => (cur.includes(a.id) ? cur.filter((x) => x !== a.id) : [...cur, a.id])))}
                        aria-label={a.name}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{a.name}</p>
                        {a.description && <p className="text-xs text-muted">{a.description}</p>}
                      </div>
                      {included ? <span className="rounded-full bg-status-approved/15 px-2 py-0.5 text-xs font-semibold text-status-approved">Included in {pkg?.name}</span> : <span className="text-right text-sm font-semibold">{money(Math.round(addonPriceOn(pkg, a) * 100))}{pkg && <span className="block text-[11px] font-normal text-muted">with {pkg.name}</span>}</span>}
                    </li>
                  );
                })}
              </ul>
            </GlassCard>
          )}
          {hoursNote && <p className="rounded-[12px] border border-black/10 p-3 text-sm text-muted">{hoursNote}</p>}
        </main>

        <aside className="lg:sticky lg:top-6" aria-label="Your quote">
          <QuoteSummary view={view} quote={liveQuote} pkg={pkg} saving={saving} saveError={saveError} onReserve={() => setReserveOpen(true)} onCall={() => setCallOpen(true)} />
        </aside>
      </div>

      {/* Phones: both actions stay in reach. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-black/10 bg-[var(--panel)]/95 px-4 py-3 backdrop-blur lg:hidden" data-testid="plan-mobile-bar">
        <div className="mx-auto flex max-w-xl items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] uppercase tracking-wide text-muted">{view.state === "confirmed" ? "Booked" : "Total"}</p>
            <p className="font-display text-lg leading-none">{liveQuote ? money(liveQuote.totalCents) : "—"}</p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setCallOpen(true)}>
            <Phone size={14} aria-hidden /> Call
          </Button>
          <Button size="sm" variant="primary" onClick={() => setReserveOpen(true)} disabled={!view.savedQuote || view.state === "confirmed"}>
            Reserve
          </Button>
        </div>
      </div>

      {reserveOpen && <ReserveDrawer view={view} eventId={eventId} onClose={() => setReserveOpen(false)} onView={(v) => apply(v as View, true)} reload={() => load(false)} onCall={() => { setReserveOpen(false); setCallOpen(true); }} />}
      {callOpen && <CallDrawer view={view} eventId={eventId} onClose={() => setCallOpen(false)} onView={(v) => apply(v as View, false)} />}
    </div>
  );
}

function Detail({ icon: Icon, label, value }: { icon: typeof CalendarDays; label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted">
        <Icon size={13} aria-hidden /> {label}
      </dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}

function YesNo({ value, onChange, disabled, label }: { value: boolean | null; onChange: (v: boolean) => void; disabled: boolean; label: string }) {
  return (
    <div className="inline-flex overflow-hidden rounded-[10px] border border-black/15" role="radiogroup" aria-label={label}>
      {([true, false] as const).map((v) => (
        <button key={String(v)} type="button" role="radio" aria-checked={value === v} disabled={disabled} onClick={() => onChange(v)} className={cn("min-w-[64px] px-4 py-2 text-sm font-semibold transition", value === v ? "bg-gold text-[var(--on-gold)]" : "hover:bg-black/5", disabled && "opacity-60")}>
          {v ? "Yes" : "No"}
        </button>
      ))}
    </div>
  );
}

function PackageCard({ p, selected, recommended, disabled, onChoose }: { p: PlanPackage; selected: boolean; recommended: boolean; disabled: boolean; onChoose: () => void }) {
  return (
    <div className={cn("relative flex flex-col gap-3 rounded-[16px] border bg-[var(--panel)] p-5 transition", selected ? "border-gold shadow-[0_0_0_1px_var(--gold)]" : "border-black/10")} data-testid={`package-${p.name}`}>
      {recommended && <span className="absolute -top-2.5 left-4 rounded-full bg-gold px-2.5 py-0.5 text-[11px] font-semibold text-[var(--on-gold)]">Recommended</span>}
      <div>
        <h3 className="font-display text-2xl">{p.name}</h3>
        <p className="mt-1 text-2xl font-semibold">{isPriceable(p) ? `${p.pricing_type === "starting_at" ? "From " : ""}${money(Math.round(p.price! * 100))}` : "Priced by quote"}</p>
        {p.hours != null && <p className="text-xs text-muted">{p.hours} hours</p>}
      </div>
      {p.description && <p className="text-sm text-muted">{p.description}</p>}
      <ul className="flex flex-1 flex-col gap-1.5 text-sm">
        {p.features.map((f) => (
          <li key={f} className="flex gap-2">
            <Check size={15} className="mt-0.5 shrink-0 text-status-approved" aria-hidden /> {f}
          </li>
        ))}
      </ul>
      <Button variant={selected ? "primary" : "secondary"} disabled={disabled} onClick={onChoose} aria-pressed={selected}>
        {selected ? <><Check size={15} aria-hidden /> Selected</> : `Choose ${p.name}`}
      </Button>
    </div>
  );
}

function QuoteSummary({ view, quote, pkg, saving, saveError, onReserve, onCall }: { view: View; quote: Quote | null; pkg: PlanPackage | null; saving: string; saveError: string | null; onReserve: () => void; onCall: () => void }) {
  const tz = view.event.timezone;
  const booked = view.state === "confirmed";
  const inProgress = !!view.plan.reservedAt && !booked;
  const expires = view.plan.quoteExpiresAt ? new Date(view.plan.quoteExpiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : null;
  return (
    <GlassCard className="flex flex-col gap-4" data-tour="plan-quote">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl">Your quote</h2>
        <span className="text-xs text-muted" role="status" data-testid="plan-save-status">
          {saving === "saving" ? "Saving…" : saving === "error" ? "Not saved" : view.savedQuote ? (view.quoteExpired ? "Quote expired" : `Saved · prices held until ${expires}`) : "Not saved yet"}
        </span>
      </div>
      {saveError && <p className="text-xs text-status-declined" role="alert">{saveError}</p>}
      {!quote || !pkg ? (
        <p className="text-sm text-muted">Choose a package to see your total.</p>
      ) : (
        <>
          <ul className="flex flex-col gap-2 text-sm" data-testid="plan-quote-lines">
            {quote.lines.map((l) => (
              <li key={`${l.kind}-${l.id}`} className="flex justify-between gap-3">
                <span className={cn(l.kind === "package" && "font-semibold", l.kind === "included" && "text-muted")}>{l.kind === "included" ? `${l.name}` : l.name}</span>
                <span className={cn(l.kind === "included" && "text-status-approved")}>{l.kind === "included" ? "Included" : money(l.cents)}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-1.5 border-t border-black/10 pt-3 text-sm">
            <div className="flex justify-between font-semibold">
              <span>Total</span>
              <span data-testid="plan-total">{money(quote.totalCents)}</span>
            </div>
            <div className="flex justify-between">
              <span>{booked ? "Deposit paid" : "Deposit due today"}</span>
              <span data-testid="plan-deposit">{quote.depositCents ? money(quote.depositCents) : "Set with your agreement"}</span>
            </div>
            <div className="flex justify-between text-muted">
              <span>Remaining balance</span>
              <span>{quote.depositCents ? money(quote.balanceCents) : "—"}</span>
            </div>
            {!booked && <p className="text-xs text-muted">Deposit: {view.settings.depositLabel}.</p>}
            {view.quoteExpired && view.currentQuote && view.savedQuote && view.currentQuote.totalCents !== view.savedQuote.totalCents && <p className="text-xs text-status-pending">Your saved quote expired. Today&apos;s total is {money(view.currentQuote.totalCents)}.</p>}
          </div>
        </>
      )}
      {booked ? (
        <p className="flex items-center gap-2 rounded-[12px] bg-status-approved/10 p-3 text-sm font-medium text-status-approved">
          <CalendarCheck size={16} aria-hidden /> Your date is booked.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <Button variant="cta" className="w-full justify-center" onClick={onReserve} disabled={!view.savedQuote || saving === "saving"} data-tour="plan-reserve" data-testid="plan-reserve">
            {inProgress ? "Continue booking" : "Reserve My Date"}
          </Button>
          <Button variant="secondary" className="w-full justify-center" onClick={onCall} disabled={saving === "saving"} data-tour="plan-call" data-testid="plan-call">
            <Phone size={15} aria-hidden /> Schedule a Planning Call
          </Button>
          <p className="text-xs text-muted">A planning call is a chance to talk it through. It doesn&apos;t hold your date; your agreement and deposit do.</p>
          {!view.permissions.canSignPay && !view.permissions.staffPreview && <p className="text-xs text-muted">Reserving needs a school staff member allowed to sign and pay. You can save this quote and book a call.</p>}
        </div>
      )}
      {view.call && (
        <p className="flex items-start gap-2 rounded-[12px] border border-black/10 p-3 text-sm" data-testid="plan-call-booked">
          <Phone size={15} className="mt-0.5 shrink-0 text-gold" aria-hidden />
          <span>
            Planning call booked for <b>{new Date(view.call.startsAt).toLocaleString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</b>. We&apos;ll have this quote in front of us. Your date isn&apos;t reserved yet.
          </span>
        </p>
      )}
    </GlassCard>
  );
}

function BookedBanner({ view }: { view: View }) {
  const b = view.booking;
  const next = view.tasks.find((t) => t.available && !t.done);
  return (
    <section className="mt-5 flex flex-col gap-4 rounded-[18px] border border-status-approved/40 bg-status-approved/5 p-5" data-tour="plan-booked" data-testid="plan-booked">
      <div className="flex flex-wrap items-start gap-3">
        <CheckCircle2 size={26} className="shrink-0 text-status-approved" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-2xl">You&apos;re booked!</h2>
          <p className="text-sm">
            {view.savedQuote?.packageName} on {fmtDate(view.event.startsAt, view.event.timezone)}. Your agreement is signed and your deposit is in.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 text-sm">
          <dt className="text-muted">Paid</dt>
          <dd className="font-semibold" data-testid="plan-paid">{money(b.paidCents)}</dd>
          <dt className="text-muted">Remaining balance</dt>
          <dd className="font-semibold" data-testid="plan-balance">{money(b.balanceCents)}</dd>
        </dl>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-[2px] text-muted">Next: plan the {view.event.school ? "dance" : "day"}</p>
        <ol className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3" data-testid="plan-tasks">
          {view.tasks.map((t, i) => (
            <li key={t.key}>
              <Link href={t.available ? t.href : "#"} aria-disabled={!t.available} className={cn("flex h-full items-start gap-3 rounded-[12px] border bg-[var(--panel)] p-3 transition", t.available ? "border-black/10 hover:border-gold" : "pointer-events-none border-dashed border-black/10 opacity-60", next?.key === t.key && "border-gold")}>
                <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold", t.done ? "bg-status-approved text-white" : "bg-gold/15 text-gold")}>{t.done ? <Check size={13} aria-hidden /> : i + 1}</span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-medium">
                    {t.key === "student_requests" && <QrCode size={14} aria-hidden />} {t.label}
                  </span>
                  <span className="block text-xs text-muted">{t.available ? t.detail : "Opens two weeks before your event"}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ---------------- Reserve My Date ---------------- */

function ReserveDrawer({ view, eventId, onClose, onView, reload, onCall }: { view: View; eventId: string; onClose: () => void; onView: (v: PlanView) => void; reload: () => Promise<unknown>; onCall: () => void }) {
  const [avail, setAvail] = useState<{ available: boolean; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [changed, setChanged] = useState<Quote | null>(null);
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const reserveKey = useRef(key());
  const st = view.state;
  const q = changed ?? (view.quoteExpired ? view.currentQuote : view.savedQuote) ?? view.currentQuote;
  const reserved = !!view.plan.reservedAt;

  useEffect(() => {
    if (reserved) return;
    call<{ availability: { available: boolean; reason: string } }>(`/api/portal/events/${eventId}/plan/reserve`, { method: "POST", body: JSON.stringify({ step: "check" }) })
      .then((r) => setAvail(r.availability))
      .catch((e: Error) => setErr(e.message));
  }, [eventId, reserved]);

  // Ask for the deposit invoice once the agreement is signed and none is linked.
  const asked = useRef(false);
  useEffect(() => {
    if (st === "awaiting_deposit" && !view.booking.retainerInvoice?.payUrl && !view.plan.depositRequestedAt && !asked.current) {
      asked.current = true;
      void call<{ view: PlanView }>(`/api/portal/events/${eventId}/plan/reserve`, { method: "POST", body: JSON.stringify({ step: "request_invoice" }) }).then((r) => onView(r.view)).catch(() => undefined);
    }
  }, [st, view, eventId, onView]);

  // While we wait on a signature or a payment, check back quietly.
  useEffect(() => {
    if (!["awaiting_agreement", "awaiting_deposit", "payment_pending"].includes(st)) return;
    const t = setInterval(() => void reload(), 15000);
    return () => clearInterval(t);
  }, [st, reload]);

  async function start() {
    if (!q) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await call<{ view: PlanView }>(`/api/portal/events/${eventId}/plan/reserve`, { method: "POST", body: JSON.stringify({ step: "start", reserveKey: reserveKey.current, acceptTotalCents: q.totalCents }) });
      setChanged(null);
      onView(r.view);
    } catch (e) {
      const body = (e as { body?: { quoteChanged?: boolean; quote?: Quote } }).body;
      if (body?.quote) setChanged(body.quote);
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function sign(): Promise<boolean> {
    setBusy(true);
    setErr(null);
    try {
      await call(`/api/portal/events/${eventId}/sign`, { method: "POST", body: JSON.stringify({ fullName: name }) });
      await reload();
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function openPay(url: string) {
    window.open(url, "_blank", "noopener,noreferrer");
    const r = await call<{ view: PlanView }>(`/api/portal/events/${eventId}/plan/reserve`, { method: "POST", body: JSON.stringify({ step: "opened_pay_link" }) }).catch(() => null);
    if (r) onView(r.view);
  }

  const steps = [
    { k: "review", label: "Review" },
    { k: "agreement", label: "Agreement" },
    { k: "deposit", label: "Deposit" },
    { k: "done", label: "Booked" }
  ];
  const at = st === "confirmed" ? 3 : st === "awaiting_deposit" || st === "payment_pending" ? 2 : reserved ? 1 : 0;
  const inv = view.booking.retainerInvoice;
  const contract = view.booking.contract;
  const canAct = view.permissions.canSignPay && !(view.permissions.staffPreview && !view.permissions.canEdit);

  return (
    <SideDrawer open onClose={onClose} title="Reserve my date" subtitle={`${view.event.title} · ${fmtDate(view.event.startsAt, view.event.timezone)}`}>
      <div className="flex flex-col gap-5" data-testid="reserve-drawer">
        <ol className="flex gap-1" aria-label="Steps">
          {steps.map((s, i) => (
            <li key={s.k} className={cn("flex-1 rounded-full py-1 text-center text-[11px] font-semibold", i < at ? "bg-status-approved/15 text-status-approved" : i === at ? "bg-gold text-[var(--on-gold)]" : "bg-black/5 text-muted")} aria-current={i === at ? "step" : undefined}>
              {s.label}
            </li>
          ))}
        </ol>
        {err && <p className="rounded-[10px] border border-status-declined/40 bg-status-declined/10 p-3 text-sm" role="alert" data-testid="reserve-error">{err}</p>}

        {at === 0 && (
          <>
            <div className="rounded-[12px] border border-black/10 p-3 text-sm" data-testid="reserve-availability">
              {!avail ? (
                <span className="flex items-center gap-2 text-muted"><Loader2 size={15} className="animate-spin" aria-hidden /> Checking your date…</span>
              ) : avail.available ? (
                <span className="flex items-center gap-2 text-status-approved"><CheckCircle2 size={15} aria-hidden /> {avail.reason}</span>
              ) : (
                <span className="flex flex-col gap-2">
                  <span className="text-status-declined">{avail.reason}</span>
                  <Button size="sm" variant="secondary" onClick={onCall}><Phone size={14} aria-hidden /> Schedule a planning call</Button>
                </span>
              )}
            </div>
            {q && (
              <div className="flex flex-col gap-2 text-sm" data-testid="reserve-review">
                {q.lines.map((l) => (
                  <div key={`${l.kind}-${l.id}`} className="flex justify-between gap-3">
                    <span className={cn(l.kind === "package" && "font-semibold", l.kind === "included" && "text-muted")}>{l.name}</span>
                    <span>{l.kind === "included" ? "Included" : money(l.cents)}</span>
                  </div>
                ))}
                <div className="mt-1 flex justify-between border-t border-black/10 pt-2 font-semibold"><span>Total</span><span>{money(q.totalCents)}</span></div>
                <div className="flex justify-between"><span>Deposit due today</span><span data-testid="reserve-deposit">{q.depositCents ? money(q.depositCents) : "Set with your agreement"}</span></div>
                <div className="flex justify-between text-muted"><span>Remaining balance</span><span>{q.depositCents ? money(q.balanceCents) : "—"}</span></div>
                <p className="text-xs text-muted">Next you&apos;ll sign the agreement, then pay the deposit on a QuickBooks invoice. Your date is booked once both are done.</p>
              </div>
            )}
            {changed && <p className="text-sm text-status-pending">Your total changed to {money(changed.totalCents)}. Reserve again to accept it.</p>}
            <Button variant="cta" className="w-full justify-center" disabled={!avail?.available || busy || !canAct} onClick={() => void start()} data-testid="reserve-start">
              {busy ? "Working…" : changed ? `Accept ${money(changed.totalCents)} and continue` : "Continue to the agreement"}
            </Button>
            {!canAct && <p className="text-xs text-muted">Only school staff allowed to sign and pay can reserve. Ask your business office, or book a planning call.</p>}
          </>
        )}

        {at === 1 && (
          <div className="flex flex-col gap-3" data-testid="reserve-agreement">
            {contract?.status === "sent" && contract.body ? (
              <>
                <p className="text-sm">Read and sign your agreement for {view.savedQuote?.packageName} ({view.savedQuote ? money(view.savedQuote.totalCents) : ""}).</p>
                <div className="max-h-[40vh] overflow-y-auto whitespace-pre-wrap rounded-[12px] border border-black/10 p-3 text-sm" data-testid="agreement-body">{contract.body}</div>
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 accent-[var(--gold)]" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I agree to these terms.</label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-xs text-muted">Type your full legal name to sign</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} className="h-10 rounded-[10px] border border-black/15 bg-transparent px-3 focus:border-gold focus:outline-none" aria-label="Full legal name" autoComplete="name" />
                </label>
                <div data-testid="agreement-sign"><HoldToSign className="w-full" label="Hold to sign" disabled={!agree || name.trim().length < 2 || !canAct} onConfirm={sign} /></div>
              </>
            ) : contract?.esign ? (
              <PendingNote text="Your agreement was sent by email (SignWell). Sign it there; this page updates when it's signed." />
            ) : (
              <PendingNote text="Digital Crate DJs is preparing your agreement. You'll get an email as soon as it's ready to sign, and it'll appear here." />
            )}
          </div>
        )}

        {at === 2 && (
          <div className="flex flex-col gap-3" data-testid="reserve-deposit-step">
            <p className="text-sm">Agreement signed{contract?.signedAt ? ` ${new Date(contract.signedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}. Last step: your {money(view.booking.depositDueCents)} deposit.</p>
            {inv?.payUrl && inv.paidCents < inv.totalCents ? (
              <>
                <Button variant="cta" className="w-full justify-center" disabled={!canAct} onClick={() => void openPay(inv.payUrl!)} data-testid="pay-quickbooks">
                  <ExternalLink size={15} aria-hidden /> {st === "payment_pending" ? "Open the payment page again" : `Pay ${money(inv.totalCents - inv.paidCents)} deposit in QuickBooks`}
                </Button>
                <p className="text-xs text-muted">QuickBooks invoice {inv.number}. Pay by card or bank transfer on QuickBooks&apos; secure page.</p>
                {st === "payment_pending" && <PendingNote text="Payment processing. We confirm your booking as soon as QuickBooks shows the deposit paid; that can take up to one business day. If your payment didn't go through, open the payment page again. Paying twice isn't possible: QuickBooks shows the invoice as paid." />}
              </>
            ) : (
              <PendingNote text={`Digital Crate DJs is preparing your QuickBooks deposit invoice for ${money(view.booking.depositDueCents)}. You'll get an email with a secure link, and a Pay button will appear here.`} />
            )}
          </div>
        )}

        {at === 3 && (
          <div className="flex flex-col gap-3 text-sm" data-testid="reserve-done">
            <p className="flex items-center gap-2 text-lg font-semibold text-status-approved"><CheckCircle2 size={20} aria-hidden /> You&apos;re booked!</p>
            <p>Paid {money(view.booking.paidCents)}. Remaining balance {money(view.booking.balanceCents)}.</p>
            <Button variant="primary" onClick={onClose}>See your planning steps</Button>
          </div>
        )}
      </div>
    </SideDrawer>
  );
}

function PendingNote({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-2 rounded-[12px] border border-status-pending/40 bg-status-pending/10 p-3 text-sm" role="status" data-testid="pending-note">
      <Loader2 size={15} className="mt-0.5 shrink-0 animate-spin text-status-pending" aria-hidden /> {text}
    </p>
  );
}

/* ---------------- Schedule a Planning Call ---------------- */

function CallDrawer({ view, eventId, onClose, onView }: { view: View; eventId: string; onClose: () => void; onView: (v: PlanView) => void }) {
  const [tomorrow] = useState(() => new Date(Date.now() + 86400_000).toISOString().slice(0, 10));
  const [date, setDate] = useState(tomorrow);
  // Times by day, so a slow answer for an earlier day never replaces the day now picked.
  const [loaded, setLoaded] = useState<Record<string, { time: string; available: boolean }[]>>({});
  const slots = loaded[date] ?? null;
  const [time, setTime] = useState<string | null>(null);
  const [questions, setQuestions] = useState(view.plan.answers.questions ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/scheduler/availability?date=${date}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { slots?: { time: string; available: boolean }[] }) => setLoaded((m) => ({ ...m, [date]: j.slots ?? [] })))
      .catch(() => setLoaded((m) => ({ ...m, [date]: [] })));
  }, [date]);
  async function book() {
    if (!time) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await call<{ view: PlanView }>(`/api/portal/events/${eventId}/plan/call`, { method: "POST", body: JSON.stringify({ date, time, questions }) });
      onView(r.view);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const label = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  };
  return (
    <SideDrawer open onClose={onClose} title="Schedule a planning call" subtitle="Talk through your quote with Digital Crate DJs">
      <div className="flex flex-col gap-4" data-testid="call-drawer">
        <p className="rounded-[12px] border border-black/10 p-3 text-sm text-muted">{view.state === "confirmed" ? "Walk through your plan with us: music, timeline and the details of the day." : <>A planning call doesn&apos;t hold your date; your agreement and deposit do. {view.savedQuote ? <>We&apos;ll have your saved quote ({view.savedQuote.packageName}, {money(view.savedQuote.totalCents)}) and your questions in front of us, and you can come back to this same quote after the call.</> : "Choose a package first if you can, so we can talk through your price."}</>}</p>
        {view.call ? (
          <div className="flex flex-col gap-3 text-sm" data-testid="call-done">
            <p className="flex items-center gap-2 font-semibold text-status-approved"><CheckCircle2 size={18} aria-hidden /> Call booked</p>
            <p>{new Date(view.call.startsAt).toLocaleString("en-US", { timeZone: view.event.timezone, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })} (Central). We&apos;ll call you at the number on file, or send a video link.</p>
            <Button variant="primary" onClick={onClose}>Back to my quote</Button>
          </div>
        ) : (
          <>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-xs text-muted">Day</span>
              <input type="date" min={tomorrow} value={date} onChange={(e) => { setDate(e.target.value); setTime(null); }} className="h-10 w-fit rounded-[10px] border border-black/15 bg-transparent px-3 focus:border-gold focus:outline-none" aria-label="Call day" />
            </label>
            <div>
              <p className="mb-2 text-xs text-muted">Times (Central)</p>
              {!slots ? (
                <p className="text-sm text-muted">Loading times…</p>
              ) : !slots.some((s) => s.available) ? (
                <p className="text-sm text-muted">No open times that day. Try another day.</p>
              ) : (
                <div className="grid grid-cols-3 gap-2" data-testid="call-slots">
                  {slots.filter((s) => s.available).map((s) => (
                    <button key={s.time} type="button" onClick={() => setTime(s.time)} aria-pressed={time === s.time} className={cn("rounded-[10px] border px-2 py-2 text-sm font-medium", time === s.time ? "border-gold bg-gold text-[var(--on-gold)]" : "border-black/15 hover:border-gold")}>
                      {label(s.time)}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <label className="flex flex-col gap-1 text-sm">
              <span className="flex items-center gap-1.5 text-xs text-muted"><MessageSquare size={13} aria-hidden /> Questions for us (optional)</span>
              <textarea value={questions} onChange={(e) => setQuestions(e.target.value)} rows={4} className="rounded-[10px] border border-black/15 bg-transparent p-3 focus:border-gold focus:outline-none" aria-label="Questions" placeholder="Anything you'd like to talk through: the timeline, lighting, the gym's layout…" />
            </label>
            {err && <p className="text-sm text-status-declined" role="alert">{err}</p>}
            <Button variant="cta" className="w-full justify-center" disabled={!time || busy} onClick={() => void book()} data-testid="call-book">{busy ? "Booking…" : time ? `Book ${label(time)} on ${new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}` : "Pick a time"}</Button>
          </>
        )}
      </div>
    </SideDrawer>
  );
}

export type { Need };
