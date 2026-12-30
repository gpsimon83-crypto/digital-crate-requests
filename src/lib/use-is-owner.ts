"use client";

import { useEffect, useState } from "react";

let cached: Promise<boolean> | null = null;

/**
 * True when the signed-in login may use the owner-only tools (the owner role,
 * or named in schedule_access), not other admins or managers.
 * Used only to hide owner-only menu items; the server checks again.
 */
export function useIsOwner(): boolean {
  const [v, setV] = useState(false);
  useEffect(() => {
    cached ??= fetch("/api/me")
      .then((r) => (r.ok ? r.json() : {}))
      .then((d: { scheduleAccess?: boolean }) => d.scheduleAccess === true)
      .catch(() => false);
    let live = true;
    cached.then((x) => live && setV(x));
    return () => {
      live = false;
    };
  }, []);
  return v;
}

/** Drops owner-only items (and groups left empty) for everyone but the owner. */
export function withoutOwnerOnly<G extends { items: { ownerOnly?: boolean }[] }>(groups: G[], isOwner: boolean): G[] {
  if (isOwner) return groups;
  return groups.map((g) => ({ ...g, items: g.items.filter((i) => !i.ownerOnly) })).filter((g) => g.items.length > 0);
}
