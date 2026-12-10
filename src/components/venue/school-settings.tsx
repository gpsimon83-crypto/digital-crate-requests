"use client";

import { ShieldCheck } from "lucide-react";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { textOn, VENUE_TYPES, type BrandColors, type MusicRules, type VenueType } from "@/lib/venue/kinds";

const inputCls = "w-full rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none";

export interface VenueKindDraft {
  venue_type: VenueType;
  brand_colors: BrandColors;
  music_rules: MusicRules;
}

/** Venue page → Type: which kind of venue this is, and so which portal it gets. */
export function VenueTypeCard({ ready, value, onChange }: { ready: boolean; value: VenueType; onChange: (t: VenueType) => void }) {
  return (
    <section data-tour="venue-type" className="rounded-card border border-border bg-card p-5 shadow-card">
      <h2 className="text-sm font-semibold">Type of venue</h2>
      {!ready ? (
        <p className="mt-2 text-xs text-status-pending">
          Venue types need a one-time database update: run <code>supabase/migrations/0073_venue_types_schools.sql</code> in Supabase.
        </p>
      ) : (
        <>
          <p className="mt-1 text-xs text-muted">Decides which portal its managers get: bars get the bar portal, schools get the School portal.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Type of venue">
            {VENUE_TYPES.map((t) => (
              <label key={t.id} className={`flex cursor-pointer items-start gap-2 rounded-[10px] border p-3 text-sm ${value === t.id ? "border-gold bg-gold/5" : "border-border"}`}>
                <input type="radio" name="venue-type" className="mt-1" checked={value === t.id} onChange={() => onChange(t.id)} />
                <span>
                  <span className="block font-medium">{t.label}</span>
                  <span className="block text-xs text-muted">{t.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** Venue page → School: the school's colors and its music rules for student requests. */
export function SchoolSettingsCard({ draft, logoUrl, venueName, onChange }: { draft: VenueKindDraft; logoUrl: string | null; venueName: string; onChange: (d: VenueKindDraft) => void }) {
  const { brand_colors: c, music_rules: r } = draft;
  const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
  return (
    <section data-tour="venue-school" className="grid gap-5 rounded-card border border-border bg-card p-5 shadow-card lg:grid-cols-2">
      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">School colors</h2>
        <p className="text-xs text-muted">The School portal is themed in these, with the logo from Branding above.</p>
        <div className="flex flex-wrap gap-4">
          {(["primary", "accent"] as const).map((k) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input type="color" value={c[k]} onChange={(e) => onChange({ ...draft, brand_colors: { ...c, [k]: e.target.value } })} className="h-9 w-12 cursor-pointer rounded border border-border bg-transparent" aria-label={k === "primary" ? "Main color" : "Second color"} />
              {k === "primary" ? "Main color" : "Second color"}
            </label>
          ))}
        </div>
        <div className="flex items-center gap-3 rounded-[12px] p-4" style={{ background: c.primary, color: textOn(c.primary) }} aria-label="Preview">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- the school's uploaded logo
            <img src={logoUrl} alt="" className="h-10 w-10 rounded-full bg-white object-contain p-1" />
          ) : (
            <span className="flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold" style={{ background: c.accent, color: textOn(c.accent) }}>
              {venueName.slice(0, 1)}
            </span>
          )}
          <div>
            <p className="text-sm font-semibold">{venueName}</p>
            <p className="text-xs opacity-80">School portal</p>
          </div>
          <span className="ml-auto rounded-full px-3 py-1 text-xs font-semibold" style={{ background: c.accent, color: textOn(c.accent) }}>
            Request a date
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold">
          <ShieldCheck size={15} aria-hidden /> Music rules
        </h2>
        <p className="text-xs text-muted">Apply to student song requests at this school&apos;s dances, and are shown to the DJ. The school&apos;s staff can change them in their portal too.</p>
        <label className="flex items-center gap-3 text-sm">
          <ToggleSwitch checked={r.cleanOnly} onChange={(v) => onChange({ ...draft, music_rules: { ...r, cleanOnly: v } })} label="Clean versions only" />
          Clean versions only (explicit songs can&apos;t be requested)
        </label>
        <label className="block text-xs">
          <span className="mb-1 block uppercase tracking-wide text-muted">Artists not allowed (one per line)</span>
          <textarea rows={3} className={inputCls} defaultValue={r.blockedArtists.join("\n")} onBlur={(e) => onChange({ ...draft, music_rules: { ...r, blockedArtists: lines(e.target.value) } })} />
        </label>
        <label className="block text-xs">
          <span className="mb-1 block uppercase tracking-wide text-muted">Songs not allowed (one per line, &ldquo;Title - Artist&rdquo;)</span>
          <textarea rows={3} className={inputCls} defaultValue={r.blockedSongs.join("\n")} onBlur={(e) => onChange({ ...draft, music_rules: { ...r, blockedSongs: lines(e.target.value) } })} />
        </label>
        <label className="block text-xs">
          <span className="mb-1 block uppercase tracking-wide text-muted">Other rules for the DJ</span>
          <textarea rows={2} className={inputCls} defaultValue={r.note} onBlur={(e) => onChange({ ...draft, music_rules: { ...r, note: e.target.value.trim() } })} />
        </label>
      </div>
    </section>
  );
}
