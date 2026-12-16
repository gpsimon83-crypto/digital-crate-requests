"use client";

import { useEffect, useState } from "react";
import { CalendarCheck } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { BalanceRulePicker } from "@/components/invoices/balance-rule-picker";
import { DEFAULT_BALANCE_RULE, type BalanceRule } from "@/lib/invoices/build";

type S = { enabled: boolean; policy: { type: "percent" | "flat"; value: number } | null; quoteValidDays: number; agreementTemplateId: string | null; balanceDueRule?: BalanceRule; ready: boolean };

const field = "h-9 rounded-[10px] border border-border bg-panel px-3 text-sm focus:border-gold focus:outline-none";

/** Company Settings → Online booking: what Plan Your Event uses when a client reserves their date. */
export function OnlineBookingSettings() {
  const [s, setS] = useState<S | null>(null);
  const [templates, setTemplates] = useState<{ id: string; title: string }[]>([]);
  const [form, setForm] = useState({ enabled: true, depositType: "percent", depositValue: "", quoteValidDays: "14", agreementTemplateId: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [rule, setRule] = useState<BalanceRule>(DEFAULT_BALANCE_RULE);
  useEffect(() => {
    fetch("/api/admin/settings/plan")
      .then((r) => r.json())
      .then((j: { settings: S; templates: { id: string; title: string }[] }) => {
        setS(j.settings);
        setTemplates(j.templates ?? []);
        setRule(j.settings.balanceDueRule ?? DEFAULT_BALANCE_RULE);
        setForm({ enabled: j.settings.enabled, depositType: j.settings.policy?.type ?? "percent", depositValue: j.settings.policy ? String(j.settings.policy.value) : "", quoteValidDays: String(j.settings.quoteValidDays), agreementTemplateId: j.settings.agreementTemplateId ?? "" });
      })
      .catch(() => setMsg({ ok: false, text: "Couldn't load online booking settings." }));
  }, []);
  async function save() {
    setMsg(null);
    const r = await fetch("/api/admin/settings/plan", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...form, depositValue: Number(form.depositValue), quoteValidDays: Number(form.quoteValidDays), balanceDueRule: rule }) });
    const j = await r.json();
    if (!r.ok) return setMsg({ ok: false, text: j.error ?? "Couldn't save." });
    setS(j.settings);
    setMsg({ ok: true, text: "Saved." });
  }
  const missing = s && (!s.policy || !s.agreementTemplateId);
  return (
    <GlassCard className="flex flex-col gap-3" data-tour="online-booking-settings">
      <div className="flex items-start gap-3">
        <CalendarCheck size={18} className="mt-0.5 shrink-0 text-gold" />
        <div className="flex-1">
          <p className="text-sm font-semibold">Online booking</p>
          <p className="text-xs text-muted">What clients get when they reserve their date online (Choose your package in the portal): the deposit due today, how long a saved quote holds its prices, and the agreement they sign. A booking is confirmed only after the agreement is signed and the deposit is recorded.</p>
        </div>
        <ToggleSwitch checked={form.enabled} onChange={(v) => setForm({ ...form, enabled: v })} label="Allow online booking" />
      </div>
      {missing && <p className="rounded-[10px] border border-status-pending/40 bg-status-pending/10 px-3 py-2 text-xs">{!s.policy ? "No deposit policy yet: clients see the deposit as confirmed by DCDJs. " : ""}{!s.agreementTemplateId ? "No agreement template yet: you'll send the agreement by hand when someone reserves." : ""}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted">Deposit</span>
          <span className="flex gap-2">
            <select className={field} value={form.depositType} onChange={(e) => setForm({ ...form, depositType: e.target.value })} aria-label="Deposit type">
              <option value="percent">Percent of total</option>
              <option value="flat">Flat amount ($)</option>
            </select>
            <input className={`${field} w-24`} inputMode="decimal" value={form.depositValue} onChange={(e) => setForm({ ...form, depositValue: e.target.value })} aria-label="Deposit amount" placeholder={form.depositType === "percent" ? "30" : "300"} />
          </span>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted">Saved quotes hold prices for (days)</span>
          <input className={`${field} w-24`} inputMode="numeric" value={form.quoteValidDays} onChange={(e) => setForm({ ...form, quoteValidDays: e.target.value })} aria-label="Quote valid days" />
        </label>
        <label className="flex min-w-[14rem] flex-1 flex-col gap-1 text-xs">
          <span className="text-muted">Agreement template (Library)</span>
          <select className={field} value={form.agreementTemplateId} onChange={(e) => setForm({ ...form, agreementTemplateId: e.target.value })} aria-label="Agreement template">
            <option value="">None: I&apos;ll send it by hand</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-col gap-1 text-xs" data-tour="settings-balance-due">
        <span className="text-muted">Balance due (every invoice, unless the office or the DJ sets a different date on the project)</span>
        {s && <BalanceRulePicker idPrefix="settings-balance" value={rule} onChange={(r) => r && setRule(r)} />}
      </div>
      <Button variant="primary" className="w-fit" onClick={() => void save()}>
        Save
      </Button>
      <p className="text-xs text-muted">Every project with a price gets an invoice (package, add-ons, total, deposit, balance due). Sending the agreement locks it, and the client pays the deposit and balance by card from their portal. A booking with a signed agreement confirms itself when the deposit is paid.</p>
      {msg && <p role={msg.ok ? "status" : "alert"} className="text-sm">{msg.text}</p>}
    </GlassCard>
  );
}
