"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { emailHtmlFromText } from "@/lib/email-links";
import { DEFAULT_EMAIL_STYLE, normalizeEmailStyle, styleForTheme, type EmailStyle } from "@/lib/email-style";
import { PORTAL_THEMES } from "@/lib/portal-themes";
import { cn } from "@/lib/utils";

const LOGOS = [
  { label: "Gold wing", url: "/brand/wing-logo-gold.png", bg: "#0F0E0C" },
  { label: "White wing", url: "/brand/wing-logo-white.png", bg: "#0F0E0C" },
  { label: "Black wing", url: "/brand/wing-logo-black.png", bg: "#F4EFE7" }
];

const PRESETS: { name: string; style: Partial<EmailStyle> }[] = [
  { name: "Classic gold", style: { headerColor: "#0F0E0C", accentColor: "#A6763A", buttonTextColor: "#FFFFFF", pageColor: "#F4EFE7", logoUrl: "/brand/wing-logo-gold.png" } },
  { name: "Midnight", style: { headerColor: "#14213D", accentColor: "#2F5BD8", buttonTextColor: "#FFFFFF", pageColor: "#EEF2FA", logoUrl: "/brand/wing-logo-white.png" } },
  { name: "Plum", style: { headerColor: "#3B1A47", accentColor: "#7C3AAE", buttonTextColor: "#FFFFFF", pageColor: "#F5EFF8", logoUrl: "/brand/wing-logo-white.png" } },
  { name: "Clean light", style: { headerColor: "#FFFFFF", accentColor: "#111111", buttonTextColor: "#FFFFFF", pageColor: "#F3F3F3", logoUrl: "/brand/wing-logo-black.png" } }
];

const SAMPLE = `Hi Avery,

Thanks for reaching out about your Winter Ball on Saturday, February 6, 2027! Your client portal is ready.

See your package options:
https://www.cratesdjs.com/portal/events/sample/package

First time signing in? [Create your portal account](https://www.cratesdjs.com/portal/signup) using this email address.

Questions? Just reply to this email.

Digital Crate DJs`;

/** Communications → Settings → Email look: logo, colors and link buttons for every CRM email, with a live preview. */
export function EmailLookPanel() {
  const [style, setStyle] = useState<EmailStyle>(DEFAULT_EMAIL_STYLE);
  const [state, setState] = useState<"loading" | "idle" | "saving" | "saved" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  /** Which project page theme the preview shows ("" = an email not tied to a project). */
  const [previewTheme, setPreviewTheme] = useState("");

  useEffect(() => {
    fetch("/api/email-style")
      .then((r) => r.json())
      .then((j) => {
        if (j.style) setStyle(normalizeEmailStyle(j.style));
        setState("idle");
      })
      .catch(() => setState("idle"));
  }, []);

  const shown = useMemo(() => (style.matchProjectTheme && previewTheme ? styleForTheme(style, previewTheme) : style), [style, previewTheme]);
  const html = useMemo(() => emailHtmlFromText(SAMPLE, shown, typeof window !== "undefined" ? window.location.origin : undefined), [shown]);
  const set = (p: Partial<EmailStyle>) => {
    setStyle((s) => normalizeEmailStyle({ ...s, ...p }));
    setState("idle");
  };

  async function save() {
    setState("saving");
    setError(null);
    const r = await fetch("/api/email-style", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(style) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setState("error");
      setError(j.error || "Couldn't save.");
      return;
    }
    setStyle(normalizeEmailStyle(j.style));
    setState("saved");
  }

  async function upload(file: File) {
    setUploading(true);
    setError(null);
    const form = new FormData();
    form.set("file", file);
    const r = await fetch("/api/admin/communications/upload", { method: "POST", body: form });
    const j = await r.json().catch(() => ({}));
    setUploading(false);
    if (!r.ok) return setError(j.error || "Couldn't upload the logo.");
    set({ logoUrl: j.url, showLogo: true });
  }

  const color = (key: "headerColor" | "accentColor" | "buttonTextColor" | "pageColor", label: string) => (
    <label className="flex items-center justify-between gap-3 text-sm">
      {label}
      <span className="flex items-center gap-2">
        <input type="color" value={style[key]} onChange={(e) => set({ [key]: e.target.value } as Partial<EmailStyle>)} className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent" aria-label={label} />
        <input value={style[key]} onChange={(e) => set({ [key]: e.target.value } as Partial<EmailStyle>)} className="w-24 rounded-[8px] border border-border bg-panel px-2 py-1 font-mono text-xs" aria-label={`${label} hex`} />
      </span>
    </label>
  );

  return (
    <section className="rounded-[var(--radius-card)] border border-border bg-card p-5" data-tour="comm-email-look" aria-labelledby="email-look-h">
      <h2 id="email-look-h" className="text-base font-semibold">Email look</h2>
      <p className="mt-1 text-sm text-muted">How every email from a project, automation or the system looks: your logo, colors, and links as buttons. Designed emails in Templates keep their own look.</p>

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Start from</p>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button key={p.name} type="button" onClick={() => set(p.style)} className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                  <span className="h-3.5 w-3.5 rounded-full border border-black/10" style={{ background: p.style.headerColor }} aria-hidden />
                  <span className="-ml-2.5 h-3.5 w-3.5 rounded-full border border-black/10" style={{ background: p.style.accentColor }} aria-hidden />
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={style.showLogo} onChange={(e) => set({ showLogo: e.target.checked })} className="accent-[var(--gold)]" />
              Show the logo at the top
            </label>
            {style.showLogo && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Logo">
                {LOGOS.map((l) => (
                  <button
                    key={l.url}
                    type="button"
                    onClick={() => set({ logoUrl: l.url })}
                    aria-pressed={style.logoUrl === l.url}
                    className={cn("flex h-14 w-20 items-center justify-center rounded-[10px] border p-2", style.logoUrl === l.url ? "border-gold ring-1 ring-gold" : "border-border")}
                    style={{ background: l.bg }}
                    title={l.label}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={l.url} alt={l.label} className="max-h-full max-w-full object-contain" />
                  </button>
                ))}
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="flex h-14 w-20 flex-col items-center justify-center gap-0.5 rounded-[10px] border border-dashed border-border text-[11px] text-muted hover:border-gold">
                  <Upload size={14} aria-hidden /> {uploading ? "Uploading…" : "Upload"}
                </button>
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
                {!LOGOS.some((l) => l.url === style.logoUrl) && (
                  <span className="flex h-14 w-20 items-center justify-center rounded-[10px] border border-gold p-2 ring-1 ring-gold" style={{ background: style.headerColor }} title="Your uploaded logo">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={style.logoUrl} alt="Your logo" className="max-h-full max-w-full object-contain" />
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 rounded-[10px] border border-border bg-panel/60 p-3" data-tour="comm-email-theme">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={style.matchProjectTheme} onChange={(e) => set({ matchProjectTheme: e.target.checked })} className="mt-0.5 accent-[var(--gold)]" />
              <span>
                Match each project&apos;s page colors
                <span className="block text-xs text-muted">Emails about a project use the colors of its client page (a school dance in indigo, a wedding in ink and brass). The colors below cover everything else.</span>
              </span>
            </label>
            {style.matchProjectTheme && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Preview as">
                <span className="mr-1 self-center text-xs text-muted">Preview as</span>
                {[{ id: "", name: "No project", swatch: [style.headerColor, style.accentColor] }, ...PORTAL_THEMES].map((t) => (
                  <button
                    key={t.id || "none"}
                    type="button"
                    aria-pressed={previewTheme === t.id}
                    onClick={() => setPreviewTheme(t.id)}
                    className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs", previewTheme === t.id ? "border-gold ring-1 ring-gold" : "border-border")}
                  >
                    <span className="h-3 w-3 rounded-full border border-black/10" style={{ background: t.swatch[0] }} aria-hidden />
                    {t.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            {color("headerColor", "Logo band")}
            {color("accentColor", "Links and buttons")}
            {color("buttonTextColor", "Button text")}
            {color("pageColor", "Background")}
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={style.linkButtons} onChange={(e) => set({ linkButtons: e.target.checked })} className="accent-[var(--gold)]" />
            Show a link on its own line as a button
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Footer line
            <input value={style.footer} onChange={(e) => set({ footer: e.target.value })} maxLength={200} className="rounded-[10px] border border-border bg-panel px-3 py-2 text-sm" />
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" onClick={() => void save()} disabled={state === "saving" || state === "loading"}>
              {state === "saving" ? "Saving…" : "Save email look"}
            </Button>
            <button type="button" onClick={() => set(DEFAULT_EMAIL_STYLE)} className="text-xs text-muted underline">
              Reset
            </button>
            <span role="status" className={cn("text-sm", state === "error" ? "text-status-declined" : "text-muted")}>
              {state === "saved" ? "Saved. Every email uses it from now on." : state === "error" ? error : error}
            </span>
          </div>
        </div>

        <div className="flex min-h-[520px] flex-col overflow-hidden rounded-[12px] border border-border">
          <p className="border-b border-border bg-panel px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Preview</p>
          <iframe title="Email look preview" srcDoc={html} sandbox="" className="min-h-0 w-full flex-1 bg-white" />
        </div>
      </div>
    </section>
  );
}
