"use client";

import { useCallback, useEffect, useState } from "react";
import type { LibraryRow } from "./csv";
import type { RadarData } from "./state";

export interface RadarWho {
  name: string | null;
  isStaff: boolean;
  djId: string | null;
  djs: { id: string; name: string }[] | null;
  ownDjId: string | null;
}

/** Load and change Drive Radar. Staff pass the DJ whose Radar is open. */
export function useRadar(djId: string | null = null) {
  const [data, setData] = useState<RadarData | null>(null);
  const [dj, setDj] = useState<RadarWho | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      const r = await fetch(`/api/dj/radar${djId ? `?djId=${encodeURIComponent(djId)}` : ""}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Couldn't load Drive Radar");
      setData(j.data as RadarData);
      setDj((j.dj as RadarWho) ?? null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [djId]);

  useEffect(() => {
    const t = setTimeout(reload, 0);
    return () => clearTimeout(t);
  }, [reload]);

  /** Send one change, then reload. Throws with the server's message. */
  const act = useCallback(
    async <T = Record<string, unknown>>(body: Record<string, unknown>, opts: { reload?: boolean } = {}): Promise<T> => {
      setBusy(true);
      try {
        const r = await fetch("/api/dj/radar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(djId ? { ...body, djId } : body) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "That didn't save");
        if (opts.reload !== false) await reload();
        return j as T;
      } finally {
        setBusy(false);
      }
    },
    [reload, djId]
  );

  return { data, dj, error, busy, reload, act };
}

/** Upload a library in chunks; the old import stays current until the last chunk lands. */
export async function uploadLibrary(
  act: <T>(b: Record<string, unknown>, o?: { reload?: boolean }) => Promise<T>,
  rows: LibraryRow[],
  meta: { kind: "csv" | "scan"; label: string; root?: string | null },
  onProgress?: (msg: string) => void
) {
  const { importId } = await act<{ importId: string }>({ op: "library.begin", kind: meta.kind }, { reload: false });
  try {
    for (let i = 0; i < rows.length; i += 2000) {
      onProgress?.(`Saving ${Math.min(i + 2000, rows.length).toLocaleString()} / ${rows.length.toLocaleString()} tracks…`);
      await act({ op: "library.append", kind: meta.kind, importId, rows: rows.slice(i, i + 2000) }, { reload: false });
    }
    return await act<{ import: { count: number; added: number; removed: number; unchanged: number } }>({ op: "library.finish", kind: meta.kind, importId, label: meta.label, root: meta.root ?? null });
  } catch (e) {
    await act({ op: "library.cancel", importId }, { reload: false }).catch(() => {});
    throw e;
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
