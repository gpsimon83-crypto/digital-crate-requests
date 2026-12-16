"use client";

import { useState } from "react";
import { BALANCE_RULE_PRESETS, describeBalanceRule, type BalanceRule, type DueUnit } from "@/lib/invoices/build";

const key = (r: BalanceRule) => `${r.anchor}:${r.amount}:${r.unit}`;
const field = "rounded-[10px] border border-border bg-card px-2.5 py-2 text-sm focus:border-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold";

/**
 * When the balance is due: quick choices (1 month before, 2 weeks before,
 * 1 week after signing…) or a custom number of days, weeks or months before
 * the event or after signing. With defaultRule, "Company default" clears a
 * project's own choice.
 */
export function BalanceRulePicker({ value, onChange, defaultRule, disabled, idPrefix = "balance-rule" }: { value: BalanceRule | null; onChange: (r: BalanceRule | null) => void; defaultRule?: BalanceRule; disabled?: boolean; idPrefix?: string }) {
  const preset = value ? BALANCE_RULE_PRESETS.find((p) => key(p.rule) === key(value)) : null;
  const [custom, setCustom] = useState(!!value && !preset);
  const current = value ? (custom || !preset ? "custom" : key(value)) : defaultRule ? "default" : "";
  const [amount, setAmount] = useState(String(value?.amount ?? 3));
  const [unit, setUnit] = useState<DueUnit>(value?.unit ?? "weeks");
  const [anchor, setAnchor] = useState<BalanceRule["anchor"]>(value?.anchor ?? "before_event");

  function applyCustom(next: { amount?: string; unit?: DueUnit; anchor?: BalanceRule["anchor"] }) {
    const a = next.amount ?? amount;
    const u = next.unit ?? unit;
    const an = next.anchor ?? anchor;
    setAmount(a);
    setUnit(u);
    setAnchor(an);
    const n = Number(a);
    if (Number.isInteger(n) && n >= 0) onChange({ anchor: an, amount: n, unit: u });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor={`${idPrefix}-select`} className="sr-only">
        When the balance is due
      </label>
      <select
        id={`${idPrefix}-select`}
        className={field}
        value={current}
        disabled={disabled}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "default") {
            setCustom(false);
            return onChange(null);
          }
          if (v === "custom") {
            setCustom(true);
            return applyCustom({});
          }
          setCustom(false);
          const p = BALANCE_RULE_PRESETS.find((x) => key(x.rule) === v);
          if (p) onChange(p.rule);
        }}
      >
        {defaultRule && <option value="default">Company default ({describeBalanceRule(defaultRule)})</option>}
        {BALANCE_RULE_PRESETS.map((p) => (
          <option key={key(p.rule)} value={key(p.rule)}>
            {p.label}
          </option>
        ))}
        <option value="custom">Custom…</option>
      </select>
      {current === "custom" && (
        <span className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor={`${idPrefix}-amount`}>
            How many
          </label>
          <input id={`${idPrefix}-amount`} className={`${field} w-20`} inputMode="numeric" value={amount} disabled={disabled} onChange={(e) => applyCustom({ amount: e.target.value.replace(/\D/g, "").slice(0, 3) })} />
          <label className="sr-only" htmlFor={`${idPrefix}-unit`}>
            Days, weeks or months
          </label>
          <select id={`${idPrefix}-unit`} className={field} value={unit} disabled={disabled} onChange={(e) => applyCustom({ unit: e.target.value as DueUnit })}>
            <option value="days">days</option>
            <option value="weeks">weeks</option>
            <option value="months">months</option>
          </select>
          <label className="sr-only" htmlFor={`${idPrefix}-anchor`}>
            Before the event or after signing
          </label>
          <select id={`${idPrefix}-anchor`} className={field} value={anchor} disabled={disabled} onChange={(e) => applyCustom({ anchor: e.target.value as BalanceRule["anchor"] })}>
            <option value="before_event">before the event</option>
            <option value="after_signing">after the agreement is signed</option>
          </select>
        </span>
      )}
    </div>
  );
}
