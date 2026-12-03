"use client";

import { useEffect, useState } from "react";

let cached: Promise<boolean> | null = null;

/**
 * True when the signed-in login is a DJ with Work access (lib/work-access):
 * the admin Work tabs, no money, no deleting. null while it's being checked.
 * The server enforces all of this; the pages only hide what wouldn't work.
 */
export function useWorkAccess(): boolean | null {
  const [v, setV] = useState<boolean | null>(null);
  useEffect(() => {
    cached ??= fetch("/api/me")
      .then((r) => (r.ok ? r.json() : {}))
      .then((d: { workAccess?: boolean }) => !!d.workAccess)
      .catch(() => false);
    let live = true;
    cached.then((x) => live && setV(x));
    return () => {
      live = false;
    };
  }, []);
  return v;
}
