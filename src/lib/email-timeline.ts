import { parseDateTrigger } from "@/lib/automation-capabilities";

/**
 * The order a client receives emails in, across a booking: the two built-in
 * emails from the website form, then every active automation that sends an
 * email, placed by when its trigger happens in a normal booking.
 */
export interface TimelineAutomation {
  id: string;
  name: string;
  trigger: string;
  is_active: boolean;
  conditions: { field: string; operator: string; value: string }[];
  actions: { type: string; templateId?: string }[];
}

export interface TimelineItem {
  key: string;
  when: string;
  title: string;
  detail?: string;
  builtIn: boolean;
  automationId?: string;
  warning?: string;
}

const STAGE: Record<string, { rank: number; when: string }> = {
  lead_created: { rank: 20, when: "Right after they confirm their email" },
  event_confirmed: { rank: 40, when: "When you confirm the booking" },
  contract_signed: { rank: 50, when: "When they sign the contract" },
  payment_received: { rank: 60, when: "When a payment comes in" },
  questionnaire_completed: { rank: 70, when: "When they finish the questionnaire" },
  event_declined: { rank: 1000, when: "If the booking is declined" }
};

function placement(trigger: string): { rank: number; when: string } {
  const fixed = STAGE[trigger];
  if (fixed) return fixed;
  const d = parseDateTrigger(trigger);
  if (!d) return { rank: 999, when: trigger };
  const days = `${d.days} day${d.days === 1 ? "" : "s"}`;
  // Days before: further out comes first. Days after the event come last.
  if (d.type === "days_before_event") return { rank: 100 + (500 - Math.min(d.days, 499)), when: d.days === 0 ? "On the day of the event" : `${days} before the event` };
  if (d.type === "days_after_event") return { rank: 700 + d.days, when: `${days} after the event` };
  return { rank: 45 + d.days / 1000, when: `${days} after the booking was created (confirmed bookings only)` };
}

export function clientEmailTimeline(automations: TimelineAutomation[], templateTitle: (id: string) => string | undefined): TimelineItem[] {
  const items: (TimelineItem & { rank: number })[] = [
    { key: "verify", rank: 0, when: "When they send the website form", title: "Confirm your email", detail: "Built in. Nothing else is sent until they click the link.", builtIn: true },
    { key: "received", rank: 10, when: "Right after they confirm their email", title: "We got your booking request", detail: "Built in. Says the date isn't reserved yet and invites them to set up their portal.", builtIn: true }
  ];
  const perTrigger = new Map<string, number>();
  for (const a of automations) {
    if (!a.is_active) continue;
    for (const [i, act] of a.actions.entries()) {
      if (act.type !== "send_email") continue;
      perTrigger.set(a.trigger, (perTrigger.get(a.trigger) ?? 0) + 1);
      const p = placement(a.trigger);
      const cond = a.conditions.length ? `Only when ${a.conditions.map((c) => `${c.field.replace(/_/g, " ")} ${c.operator === "equals" ? "is" : "isn't"} ${c.value}`).join(" and ")}.` : undefined;
      items.push({
        key: `${a.id}-${i}`,
        rank: p.rank + 0.001 * i,
        when: p.when,
        title: templateTitle(act.templateId ?? "") ?? "Email template (missing)",
        detail: [`Automation "${a.name}".`, cond].filter(Boolean).join(" "),
        builtIn: false,
        automationId: a.id,
        warning: templateTitle(act.templateId ?? "") ? undefined : "The template for this email no longer exists, so it won't send."
      });
    }
  }
  for (const it of items) {
    if (it.builtIn || !it.automationId) continue;
    const a = automations.find((x) => x.id === it.automationId)!;
    if (a.trigger === "lead_created" && !it.warning) it.warning = "Goes out right after the built-in \"We got your booking request\" email, so the client gets two emails at once. Make sure they don't say the same thing.";
    else if ((perTrigger.get(a.trigger) ?? 0) > 1 && !it.warning && !a.conditions.length) it.warning = "Another email goes out at the same moment. Check they don't repeat each other.";
  }
  return items.sort((x, y) => x.rank - y.rank).map((it) => {
    const { rank, ...rest } = it;
    void rank;
    return rest;
  });
}
