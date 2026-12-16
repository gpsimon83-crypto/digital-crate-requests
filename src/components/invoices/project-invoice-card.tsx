"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Lock, Printer, Receipt } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { InvoiceDocument, invoiceStateLine, type InvoiceData } from "./invoice-document";
import { BalanceRulePicker } from "./balance-rule-picker";
import type { BalanceRule } from "@/lib/invoices/build";

type Data = InvoiceData & { money?: boolean; canEditRule?: boolean; error?: string };

/**
 * The project's invoice for the office and the DJ on the gig: the bill the
 * client sees, whether it's still a draft or locked by the agreement, and
 * when the balance is due (the office and the DJ can change that).
 */
export function ProjectInvoiceCard({ eventId, reloadKey, printHref }: { eventId: string; reloadKey?: unknown; printHref?: string }) {
  const [d, setD] = useState<Data | null>(null);
  const [rule, setRule] = useState<BalanceRule | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    fetch(`/api/admin/events/${eventId}/invoice`)
      .then((r) => r.json())
      .then((j: Data) => {
        setD(j);
        setRule(j.ruleIsDefault ? null : j.rule);
        setDirty(false);
      })
      .catch(() => setD(null));
  }, [eventId]);
  useEffect(load, [load, reloadKey]);

  if (!d || d.money === false) return null;

  async function saveRule() {
    setBusy(true);
    setMsg(null);
    const r = await fetch(`/api/admin/events/${eventId}/invoice`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ balanceRule: rule }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: j.error ?? "Couldn't save." });
    setD(j);
    setDirty(false);
    setMsg({ ok: true, text: "Saved. The client sees the new due date." });
  }

  return (
    <GlassCard id="project-invoice" className="flex scroll-mt-6 flex-col gap-4" data-tour="project-invoice">
      <div className="flex flex-wrap items-center gap-2">
        <Receipt size={16} className="text-gold" aria-hidden />
        <p className="text-sm font-medium">Invoice</p>
        {d.invoice && printHref && (
          <Link href={printHref} target="_blank" className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-gold-dim hover:underline">
            <Printer size={13} aria-hidden /> Print or save PDF
          </Link>
        )}
      </div>
      {!d.ready ? (
        <p className="text-sm text-muted">Run migration 0086 in Supabase to turn on invoices.</p>
      ) : !d.invoice ? (
        <p className="text-sm text-muted">No invoice yet. It appears as soon as the project has a price: a package the client chose, or the quoted amount.</p>
      ) : (
        <>
          <p className="flex items-start gap-1.5 text-xs text-muted">
            {d.invoice.status === "issued" && <Lock size={12} className="mt-0.5 shrink-0" aria-hidden />}
            {invoiceStateLine(d)}
          </p>
          <InvoiceDocument d={d} compact />
          <div className="flex flex-col gap-2 border-t border-border pt-3" data-tour="invoice-balance-rule">
            <p className="text-xs font-semibold">When the balance is due</p>
            {d.canEditRule ? (
              <>
                <BalanceRulePicker
                  idPrefix={`inv-${eventId}`}
                  value={rule}
                  defaultRule={d.ruleIsDefault ? d.rule : undefined}
                  onChange={(r) => {
                    setRule(r);
                    setDirty(true);
                  }}
                />
                <p className="text-xs text-muted">
                  Agree it with the client, then save. {d.invoice.balance_rule_set_by && !d.ruleIsDefault ? `Last set by ${d.invoice.balance_rule_set_by}.` : "Uses the company default until changed."}
                </p>
                {dirty && (
                  <Button variant="primary" size="sm" className="w-fit" onClick={() => void saveRule()} disabled={busy}>
                    {busy ? "Saving…" : "Save due date"}
                  </Button>
                )}
              </>
            ) : (
              <p className="text-sm">{d.ruleText}</p>
            )}
            {msg && (
              <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-xs text-status-approved" : "text-xs text-status-declined"}>
                {msg.text}
              </p>
            )}
          </div>
        </>
      )}
    </GlassCard>
  );
}
