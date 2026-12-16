"use client";

import { useRef, type RefObject } from "react";
import { MERGE_TOKENS } from "@/lib/merge-fields";

const GROUPS: { label: string; tokens: string[] }[] = [
  { label: "Client & event", tokens: ["client_full_name", "client_first_name", "event_title", "event_type", "event_date", "event_time", "event_end_time", "venue_name", "guest_count", "dj_name", "company_name", "event_code"] },
  { label: "Package & price (from the invoice)", tokens: ["invoice_number", "package_name", "package_hours", "package_includes", "addons_list", "line_items", "total_amount", "deposit_due", "balance_amount", "balance_due_date", "balance_due_terms"] },
  { label: "Links", tokens: ["portal_link"] }
];

const label = (token: string) => MERGE_TOKENS.find((t) => t.token === token)?.label.replace(" (agreements)", "") ?? token;

/** Puts {{token}} where the cursor is in the agreement text. */
export function insertAtCursor(ref: RefObject<HTMLTextAreaElement | null>, value: string, setValue: (v: string) => void, token: string) {
  const el = ref.current;
  const text = `{{${token}}}`;
  if (!el) return setValue(value + text);
  const start = el.selectionStart ?? value.length;
  const end = el.selectionEnd ?? value.length;
  setValue(value.slice(0, start) + text + value.slice(end));
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(start + text.length, start + text.length);
  });
}

/**
 * Agreement templates: the fields that fill in when an agreement is made for
 * a project. The package and price fields come from the project's invoice,
 * so the agreement and the bill always say the same thing, and both are
 * locked when the agreement is sent.
 */
export function AgreementFieldPicker({ onInsert }: { onInsert: (token: string) => void }) {
  return (
    <div className="flex flex-col gap-2 rounded-[10px] border border-border bg-panel/50 p-3" data-tour="agreement-field-picker">
      <p className="text-xs font-semibold">Insert a field</p>
      <p className="text-[11px] text-muted">Click to put it where your cursor is. Package and price fields come from the project&apos;s invoice and lock in when the agreement is sent.</p>
      {GROUPS.map((g) => (
        <div key={g.label} className="flex flex-col gap-1">
          <p className="text-[11px] uppercase tracking-wide text-muted">{g.label}</p>
          <div className="flex flex-wrap gap-1.5">
            {g.tokens.map((t) => (
              <button key={t} type="button" title={`{{${t}}}`} onClick={() => onInsert(t)} className="rounded-full border border-border bg-card px-2.5 py-1 text-[11px] hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                {label(t)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function useTextareaRef() {
  return useRef<HTMLTextAreaElement | null>(null);
}
