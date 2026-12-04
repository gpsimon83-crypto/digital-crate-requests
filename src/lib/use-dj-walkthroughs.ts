"use client";

import { useCallback, useEffect, useState } from "react";
import { WALKTHROUGHS_CHANGED } from "@/components/admin/guided-tour";

export interface MyWalkthrough {
  id: string;
  title: string;
  summary: string;
  sentAt: string;
  status: "new" | "started" | "done";
}

/** Walkthroughs the office sent to the signed-in DJ (lib/data/dj-walkthroughs). */
export function useDjWalkthroughs() {
  const [list, setList] = useState<MyWalkthrough[] | null>(null);
  const load = useCallback(() => {
    fetch("/api/dj/walkthroughs", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { walkthroughs: [] }))
      .then((d: { walkthroughs?: MyWalkthrough[] }) => setList(d.walkthroughs ?? []))
      .catch(() => setList([]));
  }, []);
  useEffect(() => {
    load();
    window.addEventListener(WALKTHROUGHS_CHANGED, load);
    return () => window.removeEventListener(WALKTHROUGHS_CHANGED, load);
  }, [load]);
  return { list, reload: load };
}
