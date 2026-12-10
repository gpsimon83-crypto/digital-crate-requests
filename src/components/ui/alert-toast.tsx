"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Mail, X } from "lucide-react";

export interface AlertToastProps {
  title: string;
  subject?: string | null;
  project?: string | null;
  /** Already formatted, e.g. "Just now" or "4:12 PM". */
  timestamp: string;
  action?: { label: string; href: string } | null;
  onClose: () => void;
  /** Hide on its own after this long (ms). Leave out to stay until closed. Pauses while hovered or focused. */
  autoHideMs?: number;
  /** Marks a simulated alert, so screen readers say it's a preview. */
  preview?: boolean;
}

/**
 * A compact alert card in the top-right corner (full width on phones): matte
 * charcoal with a thin antique-gold border, a gold envelope, and vinyl grooves
 * along the right edge. Escape or the × closes it.
 */
export function AlertToast({ title, subject, project, timestamp, action, onClose, autoHideMs, preview }: AlertToastProps) {
  const hold = useRef(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (!autoHideMs) return;
    const t = setInterval(() => {
      if (!hold.current) onClose();
    }, autoHideMs);
    return () => clearInterval(t);
  }, [autoHideMs, onClose]);

  return (
    <div className="pointer-events-none fixed inset-x-3 top-3 z-[70] flex justify-end sm:inset-x-auto sm:right-5 sm:top-5">
      <section
        role="status"
        aria-live="polite"
        aria-label={preview ? `Preview: ${title}` : title}
        data-tour="alert-toast"
        onMouseEnter={() => (hold.current = true)}
        onMouseLeave={() => (hold.current = false)}
        onFocus={() => (hold.current = true)}
        onBlur={() => (hold.current = false)}
        className="alert-toast-in pointer-events-auto relative w-full overflow-hidden rounded-[14px] border border-[#A6763A]/70 bg-[#1C1B19] text-[#F5EFE3] shadow-[0_12px_32px_-12px_rgba(0,0,0,0.55)] sm:w-[360px]"
      >
        <Grooves />
        <div className="relative flex items-start gap-3 py-3.5 pl-3.5 pr-11">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#A6763A]/60" aria-hidden>
            <Mail size={15} strokeWidth={1.75} className="text-[#D9A54A]" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-baseline justify-between gap-2">
              <span className="truncate text-sm font-semibold leading-snug">{title}</span>
              <span className="shrink-0 text-[11px] text-[#A9A193]">{timestamp}</span>
            </p>
            {subject && (
              <p className="mt-1 truncate text-[13px] leading-snug text-[#E9E2D4]">
                <span className="text-[#A9A193]">Subject </span>
                {subject}
              </p>
            )}
            {project && (
              <p className="mt-0.5 truncate text-[13px] leading-snug text-[#E9E2D4]">
                <span className="text-[#A9A193]">Project </span>
                {project}
              </p>
            )}
            {action && (
              <Link
                href={action.href}
                onClick={onClose}
                className="mt-2.5 inline-flex min-h-[32px] items-center rounded-full bg-[#C99428] px-3 text-xs font-semibold text-[#1C1B19] transition-colors hover:bg-[#E5B647] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5B647] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1C1B19]"
              >
                {action.label}
              </Link>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close alert"
          className="absolute right-1.5 top-1.5 flex h-9 w-9 items-center justify-center rounded-full text-[#A9A193] transition-colors hover:text-[#F5EFE3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5B647]"
        >
          <X size={16} aria-hidden />
        </button>
      </section>
    </div>
  );
}

/** A record's edge peeking in from the right: faint concentric grooves. */
function Grooves() {
  return (
    <svg aria-hidden className="pointer-events-none absolute -right-[70px] top-1/2 h-[150px] w-[150px] -translate-y-1/2" viewBox="0 0 150 150">
      {Array.from({ length: 11 }, (_, i) => (
        <circle key={i} cx="75" cy="75" r={22 + i * 5} fill="none" stroke="#F5EFE3" strokeOpacity={i % 3 === 0 ? 0.07 : 0.04} strokeWidth="1" />
      ))}
      <circle cx="75" cy="75" r="15" fill="none" stroke="#A6763A" strokeOpacity="0.25" strokeWidth="1" />
    </svg>
  );
}
