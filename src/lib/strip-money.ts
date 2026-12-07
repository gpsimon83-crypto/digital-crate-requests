/**
 * Removes money from API data for logins that mustn't see it (DJs with Work
 * access, lib/work-access): any key that names an amount, price, fee,
 * payout, balance, deposit, cost, margin, total, tax, tip, payment or budget, at any
 * depth. Used on the server, so the numbers never reach the browser.
 */
const MONEY_KEY = /(^|_)(amount|amounts|price|prices|pricing|cents|payout|payouts|fee|fees|balance|deposit|deposits|cost|costs|margin|margins|total|totals|subtotal|tax|tip|tips|paid|payment|payments|rate|rates|invoice|invoices|quote|quoted|money|budget)(_|$)/i;

export function isMoneyKey(key: string): boolean {
  return MONEY_KEY.test(key.replace(/([a-z])([A-Z])/g, "$1_$2"));
}

export function stripMoney<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => stripMoney(v)) as unknown as T;
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (isMoneyKey(k)) continue;
      out[k] = stripMoney(v);
    }
    return out as T;
  }
  return value;
}
