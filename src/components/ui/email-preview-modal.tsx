"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Mail, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { emailHtmlFromText } from "@/lib/email-links";
import { DEFAULT_EMAIL_STYLE, normalizeEmailStyle, type EmailStyle } from "@/lib/email-style";

interface EmailPreviewModalProps {
  open: boolean;
  to: string | null;
  subject: string;
  body: string;
  signature: string | null;
  sending: boolean;
  /** Why the last send failed, shown in the dialog so it isn't hidden behind it. */
  error?: string | null;
  /** Who it's sent as, e.g. "DJ Penny <penny@…>" or "Digital Crate DJs (the office)". */
  fromLabel?: string | null;
  onSend: () => void;
  onCancel: () => void;
  /** The project the email is about: previewed in that project's page colors. */
  eventId?: string | null;
  /** A way out of a failed send (e.g. "Send from the office instead"). */
  errorAction?: { label: string; onClick: () => void } | null;
}

/**
 * Shows the email exactly as it lands in the client's inbox (the office's
 * email look, named links, buttons, signature) before it's sent. Fits the
 * screen: the email scrolls inside, Back and Send stay pinned at the bottom.
 * A full-height sheet on phones, a centered window on wider screens.
 */
export function EmailPreviewModal({ open, to, subject, body, signature, sending, error, fromLabel, onSend, onCancel, eventId, errorAction }: EmailPreviewModalProps) {
  const [style, setStyle] = useState<EmailStyle>(DEFAULT_EMAIL_STYLE);

  useEffect(() => {
    if (!open) return;
    let live = true;
    fetch(`/api/email-style${eventId ? `?eventId=${encodeURIComponent(eventId)}` : ""}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && j?.style && setStyle(normalizeEmailStyle(j.style)))
      .catch(() => {});
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      live = false;
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onCancel, eventId]);

  const html = useMemo(() => {
    const full = signature ? `${body}\n\n${signature}` : body;
    const origin = typeof window !== "undefined" ? window.location.origin : undefined;
    return emailHtmlFromText(full, style, origin);
  }, [body, signature, style]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="email-preview-title">
      <div className="absolute inset-0 bg-black/50" onClick={onCancel} />
      <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-card shadow-[0_12px_40px_rgba(0,0,0,0.25)] sm:h-[min(880px,calc(100dvh-3rem))] sm:max-w-2xl sm:rounded-2xl sm:border sm:border-border">
        <header className="flex shrink-0 items-start gap-3 border-b border-border px-5 pb-4 pt-[max(16px,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold/15 text-gold" aria-hidden>
            <Mail size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="email-preview-title" className="text-base font-semibold">
              Preview email
            </h2>
            <p className="text-sm text-muted">Exactly what {to ?? "your client"} will receive.</p>
          </div>
          <button type="button" onClick={onCancel} aria-label="Close preview" className="rounded-full p-1.5 text-muted hover:bg-panel hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
            <X size={18} />
          </button>
        </header>

        <dl className="grid shrink-0 grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-b border-border px-5 py-3 text-sm sm:px-6">
          {fromLabel && (
            <>
              <dt className="font-semibold">From</dt>
              <dd className="min-w-0 truncate text-muted">{fromLabel}</dd>
            </>
          )}
          {to && (
            <>
              <dt className="font-semibold">To</dt>
              <dd className="min-w-0 truncate text-muted">{to}</dd>
            </>
          )}
          <dt className="font-semibold">Subject</dt>
          <dd className="min-w-0 text-muted">{subject || "(no subject)"}</dd>
        </dl>

        {/* The email itself, rendered as the inbox shows it (no scripts run). */}
        <iframe title="Email preview" srcDoc={html} sandbox="" className="min-h-0 w-full flex-1 bg-white" />

        <footer className="shrink-0 border-t border-border bg-card px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-6 sm:pb-4">
          {error && (
            <div role="alert" className="mb-3 rounded-[10px] border border-status-declined/40 bg-status-declined/10 px-3 py-2 text-sm text-status-declined">
              <p>{error}</p>
              {errorAction && (
                <button type="button" onClick={errorAction.onClick} disabled={sending} className="mt-2 rounded-full border border-current px-3 py-1 text-xs font-semibold hover:bg-status-declined/10 disabled:opacity-50" data-tour="email-office-fallback">
                  {errorAction.label}
                </button>
              )}
            </div>
          )}
          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" onClick={onCancel} className="min-h-11 flex-1 sm:flex-none">
              Back to edit
            </Button>
            <Button variant="primary" onClick={onSend} disabled={sending} className="min-h-11 flex-1 sm:flex-none">
              {sending ? "Sending…" : "Send email"}
            </Button>
          </div>
        </footer>
      </div>
    </div>,
    document.body
  );
}
