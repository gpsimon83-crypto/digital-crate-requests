"use client";

import { useCallback, useEffect, useState } from "react";
import { ContractsPanel, type ContractRow } from "./contracts-panel";
import { ProjectInvoiceCard } from "@/components/invoices/project-invoice-card";

/**
 * The agreement and invoice for one project, loading its own data: used on
 * the DJ's project page and in a staff preview of the client's portal, where
 * the project page's own loader isn't there. onChanged: tell the page to
 * refresh what the client sees.
 */
export function EventAgreementSection({ eventId, onChanged, printHref }: { eventId: string; onChanged?: () => void; printHref?: string }) {
  const [contracts, setContracts] = useState<ContractRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    fetch(`/api/events/${eventId}/contracts`)
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => (ok ? (setContracts(j.contracts ?? []), setError(null)) : setError(j.error || "Couldn't load the agreement.")))
      .catch(() => setError("Couldn't load the agreement."));
  }, [eventId]);
  useEffect(load, [load]);
  if (error) return <p className="text-sm text-status-declined">{error}</p>;
  if (!contracts) return <p className="text-sm text-muted">Loading the agreement…</p>;
  return (
    <div className="flex flex-col gap-4">
      <ContractsPanel
        eventId={eventId}
        contracts={contracts}
        onChange={() => {
          load();
          onChanged?.();
        }}
      />
      <ProjectInvoiceCard eventId={eventId} reloadKey={contracts} printHref={printHref} />
    </div>
  );
}
