"use client";

import { useEffect, useState } from "react";
import { Logo } from "@/components/site/logo";
import { InvoiceDocument, type InvoiceData } from "./invoice-document";

/** A printable invoice page (Print / Save as PDF). source: the API that returns the invoice. */
export function PrintableInvoice({ source }: { source: string }) {
  const [d, setD] = useState<InvoiceData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetch(source)
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => (ok ? setD(j) : setError(j.error || "Couldn't load the invoice.")))
      .catch(() => setError("Couldn't load the invoice."));
  }, [source]);
  if (error) return <div className="p-10 text-sm text-status-declined">{error}</div>;
  if (!d) return <div className="p-10 text-sm text-muted">Loading…</div>;
  return (
    <div className="mx-auto min-h-dvh max-w-2xl bg-white px-8 py-12 text-foreground print:px-0 print:py-0" data-tour="printable-invoice">
      <div className="mb-8 flex items-center justify-between print:hidden">
        <button onClick={() => window.print()} className="rounded-[10px] border border-black/12 px-4 py-2 text-sm font-medium hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
          Print / Save as PDF
        </button>
      </div>
      <div className="mb-8 flex items-center gap-3">
        <Logo variant="icon" brand="crates-djs" size={36} />
        <div>
          <p className="text-sm font-semibold">Digital Crate DJs</p>
          <p className="text-xs text-muted">digitalcratedjs.com</p>
        </div>
      </div>
      {d.invoice ? <InvoiceDocument d={d} /> : <p className="text-sm text-muted">There&apos;s no invoice yet. It appears once the event has a package or price.</p>}
      {d.invoice && <p className="mt-8 text-xs text-muted">Pay online from your client portal. Questions about this invoice? Reply to any email from Digital Crate DJs.</p>}
    </div>
  );
}
