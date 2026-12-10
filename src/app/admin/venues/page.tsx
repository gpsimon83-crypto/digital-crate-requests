"use client";

import { useEffect, useState } from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { CalendarDjsCard } from "@/components/venue/calendar-djs-card";
import { useWorkAccess } from "@/lib/use-work-access";
import { VENUE_TYPES, venueTypeLabel, type VenueType } from "@/lib/venue/kinds";
import { cn } from "@/lib/utils";

interface VenueRow {
  id: string;
  name: string;
  location: string | null;
  city?: string | null;
  state?: string | null;
  is_active?: boolean;
  portal_enabled?: boolean;
  managers?: number;
  venue_type?: VenueType | null;
}

export default function AdminVenuesPage() {
  const [venues, setVenues] = useState<VenueRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [adding, setAdding] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const workOnly = useWorkAccess() === true; // Work access: no removing venues
  const [migrated, setMigrated] = useState(true);
  const [typesReady, setTypesReady] = useState(true);
  const [newType, setNewType] = useState<VenueType>("event_venue");
  const [typeFilter, setTypeFilter] = useState<VenueType | "all">("all");

  async function load() {
    try {
      const res = await fetch("/api/admin/venues/directory");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load venues");
      setVenues(data.venues ?? []);
      setMigrated(data.migrated !== false);
      setTypesReady(data.typesReady !== false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, []);

  async function handleAdd() {
    if (!name.trim()) return;
    setAdding(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/venues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), location: location.trim() || undefined, venueType: newType }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add venue");
      setName("");
      setLocation("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setAdding(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      const res = await fetch(`/api/admin/venues/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove venue");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setPendingDeleteId(null);
    }
  }

  return (
    <>
      <PageHeader title="Venues" subtitle="Venue partners, their portal access, managers and branding." />
      <div className="flex flex-col gap-4 p-6">
        {!migrated && (
          <p className="rounded-[10px] border border-status-pending/40 bg-status-pending/10 p-3 text-xs">
            The Venue Partner Portal database update (migration 0044) hasn&apos;t been run yet. Run it in Supabase to manage portals and managers.
          </p>
        )}
        <div className="flex flex-col gap-3 border border-border p-4 sm:flex-row sm:items-end" data-tour="venues-add">
          <label className="block flex-1">
            <span className="mb-1.5 block text-xs uppercase tracking-wide text-muted">Venue Name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Venue name"
              className="w-full rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none"
            />
          </label>
          <label className="block flex-1">
            <span className="mb-1.5 block text-xs uppercase tracking-wide text-muted">Location</span>
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="City, State"
              className="w-full rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs uppercase tracking-wide text-muted">Type</span>
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value as VenueType)}
              className="w-full rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none"
              data-tour="venues-type"
            >
              {VENUE_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <Button variant="primary" onClick={handleAdd} disabled={adding} className="shrink-0">
            {adding ? "Adding…" : "Add Venue"}
          </Button>
        </div>

        {error && <p className="text-xs text-status-declined">{error}</p>}
        {!typesReady && (
          <p className="rounded-[10px] border border-status-pending/40 bg-status-pending/10 p-3 text-xs">
            Venue types and the School portal need a one-time database update: run <code>supabase/migrations/0073_venue_types_schools.sql</code> in Supabase.
          </p>
        )}
        {typesReady && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Show venue type" data-tour="venues-type-filter">
            {([{ id: "all", label: "All" }, ...VENUE_TYPES] as { id: VenueType | "all"; label: string }[]).map((t) => {
              const n = t.id === "all" ? (venues ?? []).length : (venues ?? []).filter((v) => v.venue_type === t.id).length;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTypeFilter(t.id)}
                  aria-pressed={typeFilter === t.id}
                  className={cn("rounded-full border px-3 py-1 text-xs", typeFilter === t.id ? "border-gold bg-gold/10 font-semibold" : "border-border text-muted hover:text-foreground")}
                >
                  {t.label} · {n}
                </button>
              );
            })}
          </div>
        )}

        <div data-tour="venues-table">
        <DataTable
          columns={columns(setPendingDeleteId, workOnly)}
          rows={(venues ?? []).filter((v) => typeFilter === "all" || v.venue_type === typeFilter)}
          rowKey={(v) => v.id}
          loading={venues === null}
          searchFn={(v, q) => v.name.toLowerCase().includes(q) || (v.location ?? "").toLowerCase().includes(q)}
          searchPlaceholder="Search venues…"
          emptyIcon={MapPin}
          emptyTitle="No venues yet"
          emptyBody="Add your first venue partner."
        />
        </div>

        <CalendarDjsCard />
      </div>

      <ConfirmModal
        open={!!pendingDeleteId}
        title="Remove this venue?"
        body="This cannot be undone."
        confirmLabel="Remove"
        onConfirm={() => pendingDeleteId && handleDelete(pendingDeleteId)}
        onCancel={() => setPendingDeleteId(null)}
      />
    </>
  );
}

function columns(onDelete: (id: string) => void, workOnly = false): DataTableColumn<VenueRow>[] {
  return [
    { key: "name", header: "Name", sortValue: (v) => v.name, render: (v) => <span className="font-medium">{v.name}</span> },
    { key: "type", header: "Type", sortValue: (v) => v.venue_type ?? "", render: (v) => <span className="text-muted">{v.venue_type ? venueTypeLabel(v.venue_type) : "—"}</span> },
    {
      key: "location",
      header: "Location",
      sortValue: (v) => v.location ?? "",
      render: (v) => <span className="text-muted">{v.location || [v.city, v.state].filter(Boolean).join(", ") || "—"}</span>
    },
    {
      key: "portal",
      header: "Portal",
      sortValue: (v) => (v.portal_enabled ? 1 : 0),
      render: (v) =>
        v.is_active === false ? (
          <span className="text-xs text-muted">Inactive</span>
        ) : v.portal_enabled ? (
          <span className="rounded-full bg-status-approved/15 px-2 py-0.5 text-xs text-status-approved">On</span>
        ) : (
          <span className="text-xs text-muted">Off</span>
        )
    },
    { key: "managers", header: "Managers", align: "right", sortValue: (v) => v.managers ?? 0, render: (v) => <span>{v.managers ?? 0}</span> },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (v) => (
        <span className="flex items-center justify-end gap-4">
          <Link href={`/admin/venues/${v.id}`} data-tour="venue-manage" className="text-xs font-medium text-gold-dim hover:underline">
            Manage
          </Link>
          {!workOnly && (
            <button onClick={() => onDelete(v.id)} className="text-xs text-status-declined hover:underline">
              Remove
            </button>
          )}
        </span>
      )
    }
  ];
}
