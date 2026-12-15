import type { SupabaseClient } from "@supabase/supabase-js";
import { loadAdminCatalog, toPublicCatalog, type PublicPackage } from "@/lib/data/catalog";
import { isSchoolEvent, venueKinds } from "@/lib/venue/school-server";
import { bookingProgress, liveRequestsEligible, normalizeEntitlements, normalizeSchoolMusic } from "./events";

/** The School Events packages from the Services catalog, as clients see them. */
export async function schoolPackages(db: SupabaseClient): Promise<(PublicPackage & { entitlements: { live_requests: boolean } })[]> {
  const cat = await loadAdminCatalog(db as never, { withPayout: false });
  const school = toPublicCatalog(cat).find((c) => c.slug === "school-events");
  if (!school) return [];
  // What each package unlocks (migration 0074); none before it runs.
  const ids = school.packages.map((p) => p.id);
  const { data, error } = await db.from("packages").select("id, entitlements").in("id", ids);
  const ent = new Map(error ? [] : ((data ?? []) as { id: string; entitlements: unknown }[]).map((r) => [r.id, normalizeEntitlements(r.entitlements)]));
  return school.packages.map((p) => ({ ...p, entitlements: { live_requests: ent.get(p.id)?.live_requests === true } }));
}

/**
 * Everything the school event page needs on top of the client portal's event:
 * the school's packages, what was asked for, progress from the real records,
 * live requests, music planning and the school's rules. Null for other events.
 */
export async function schoolBlock(
  db: SupabaseClient,
  event: Record<string, unknown> & { id: string; status: string | null; venue_id?: string | null; event_category?: string | null; event_code?: string | null },
  viewer: { canSignPay: boolean; viaSchool: boolean; staffPreview: boolean }
) {
  if (!(await isSchoolEvent(db, event))) return null;
  const [packages, extra] = await Promise.all([
    schoolPackages(db).catch(() => []),
    db.from("events").select("entitlements, school_music").eq("id", event.id).maybeSingle()
  ]);
  const ready = !extra.error;
  const row = (extra.data ?? {}) as { entitlements?: unknown; school_music?: unknown };
  const kind = event.venue_id ? (await venueKinds(db, [event.venue_id])).kinds.get(event.venue_id) : undefined;
  const eligible = liveRequestsEligible({ status: event.status, entitlements: row.entitlements });
  const settings = (event.guest_request_settings ?? {}) as { requestsPaused?: boolean };
  return {
    ready,
    packages,
    requested: (event.package_snapshot as Record<string, unknown> | null) ?? null,
    requestedPackageId: (event.package_id as string | null) ?? null,
    progress: bookingProgress(event as never),
    canSignPay: viewer.canSignPay || viewer.staffPreview,
    viaSchool: viewer.viaSchool,
    music: normalizeSchoolMusic(row.school_music),
    rules: kind?.venue_type === "school" ? kind.music_rules : null,
    liveRequests: {
      included: normalizeEntitlements(row.entitlements).live_requests === true,
      eligible,
      open: eligible && !settings.requestsPaused,
      paused: settings.requestsPaused === true,
      link: eligible && event.event_code ? `/dance?code=${encodeURIComponent(event.event_code)}` : null,
      // The code students type, and a look at their page before requests open (nothing is sent from it).
      code: event.event_code ?? null,
      previewLink: event.event_code ? `/dance?code=${encodeURIComponent(event.event_code)}&preview=1` : null,
      // The school's own login can switch requests on and off; a staff preview only looks.
      canManage: !viewer.staffPreview || viewer.viaSchool
    }
  };
}
