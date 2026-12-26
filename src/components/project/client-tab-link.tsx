import Link from "next/link";
import { projectTabLabel, type SharedProjectTab } from "@/lib/project-tabs";

/**
 * Staff: "See it as the client does" opens the same tab in the client's portal (staff preview).
 * DJs can't open the portal, so they get the same tab name as plain text.
 */
export function ClientTabLink({ eventId, tab, hasClient, asText = false }: { eventId: string; tab: SharedProjectTab; hasClient: boolean; asText?: boolean }) {
  if (!hasClient) return null;
  if (asText) {
    return (
      <p className="text-xs text-muted" data-tour="client-tab-link">
        The client sees this under <span className="font-medium text-foreground">{projectTabLabel(tab)}</span> in their portal.
      </p>
    );
  }
  return (
    <Link href={`/portal/events/${eventId}?tab=${tab}`} className="w-fit text-sm font-medium text-gold-dim underline" data-tour="client-tab-link">
      See it as the client does ({projectTabLabel(tab)})
    </Link>
  );
}
