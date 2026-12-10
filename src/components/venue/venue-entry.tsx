"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { VenueDashboard } from "@/components/venue/venue-dashboard";
import { SchoolPortal, type SchoolData } from "@/components/venue/school-portal";

/**
 * /venue: schools get the School portal, every other venue the bar portal.
 * The School API answers { school: false } for anything that isn't a school.
 */
export function VenueEntry() {
  const router = useRouter();
  const params = useSearchParams();
  const venue = params.get("venue") ?? "";
  const [state, setState] = useState<{ kind: "loading" } | { kind: "bar" } | { kind: "school"; data: SchoolData } | { kind: "error"; message: string }>({ kind: "loading" });

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/venue/school${venue ? `?venue=${encodeURIComponent(venue)}` : ""}`, { cache: "no-store" });
      if (r.status === 401) return router.replace("/venue/login");
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return setState({ kind: "bar" }); // the bar portal shows the access message itself
      setState(j.school ? { kind: "school", data: j as SchoolData } : { kind: "bar" });
    } catch {
      setState({ kind: "bar" });
    }
  }, [venue, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on open and when the venue changes
    void load();
  }, [load]);

  if (state.kind === "loading") return <div className="min-h-dvh bg-[#f6f5f2]" aria-busy="true" />;
  if (state.kind === "school") return <SchoolPortal data={state.data} onReload={() => void load()} />;
  return <VenueDashboard />;
}
