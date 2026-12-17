"use client";

import { useEffect, useState } from "react";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { StatusChip, type StatusTone } from "@/components/ui/status-chip";
import { FileText, Download } from "lucide-react";
import { STANDARD_AGREEMENT_TITLE } from "@/lib/contracts/standard-agreement";

export interface ContractRow {
  id: string;
  event_id: string;
  template_id: string | null;
  status: "draft" | "sent" | "signed" | "void";
  title: string;
  body: string | null;
  file_url: string | null;
  file_name: string | null;
  sent_at: string | null;
  signed_at: string | null;
  signed_by_name: string | null;
  signed_ip: string | null;
  signed_user_agent: string | null;
  voided_at: string | null;
  void_reason: string | null;
  esign_document_id: string | null;
  esign_status: string | null;
  created_at: string;
  updated_at: string;
}

interface TemplateOption {
  id: string;
  title: string;
}

const STATUS_LABEL: Record<ContractRow["status"], string> = { draft: "Draft", sent: "Sent", signed: "Signed", void: "Void" };
const STATUS_TONE: Record<ContractRow["status"], StatusTone> = {
  draft: "muted",
  sent: "pending",
  signed: "approved",
  void: "declined"
};

export function ContractsPanel({ eventId, contracts, onChange }: { eventId: string; contracts: ContractRow[]; onChange: () => void }) {
  const [templates, setTemplates] = useState<TemplateOption[] | null>(null);
  const [templateId, setTemplateId] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editingBody, setEditingBody] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/admin/library?category=contract_template")
      .then((r) => r.json())
      .then((data) => setTemplates((data.items ?? []).map((i: { id: string; title: string }) => ({ id: i.id, title: i.title }))))
      .catch(() => setTemplates([]));
  }, []);

  const current = contracts.find((c) => c.status !== "void") ?? null;
  const history = contracts.filter((c) => c.id !== current?.id);
  // A draft filled from a template, checked against the project's invoice.
  const [stale, setStale] = useState<{ id: string; text: string | null } | null>(null);
  const staleFor = current?.status === "draft" && current.template_id ? current.id : null;
  useEffect(() => {
    if (!staleFor) return;
    let live = true;
    fetch(`/api/admin/contracts/${staleFor}`)
      .then((r) => r.json())
      .then((d) => live && setStale({ id: staleFor, text: d.outOfDate ?? null }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [staleFor, contracts]);
  const outOfDate = stale && stale.id === staleFor ? stale.text : null;

  async function createStandard() {
    setCreating(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/events/${eventId}/contracts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ standard: true }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't create the agreement");
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setCreating(false);
    }
  }

  async function regenerate() {
    if (!current?.template_id) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/events/${eventId}/contracts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ templateId: current.template_id }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't regenerate the agreement");
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setCreating(false);
    }
  }

  async function handleCreateDraft() {
    if (!templateId) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/events/${eventId}/contracts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create draft");
      setTemplateId("");
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setCreating(false);
    }
  }

  async function patchContract(id: string, body: Record<string, unknown>) {
    setError(null);
    try {
      const res = await fetch(`/api/admin/contracts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.requiresForce && confirm(`${data.error} Send it anyway?`)) {
          return patchContract(id, { ...body, force: true });
        }
        throw new Error(data.error || "Failed to save");
      }
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  async function handleSaveEdit() {
    if (!current) return;
    setSaving(true);
    await patchContract(current.id, { action: "edit", body: editingBody });
    setSaving(false);
    setIsEditing(false);
  }

  async function handleVoid(id: string) {
    const reason = window.prompt("Reason for voiding this contract? (optional)") ?? undefined;
    await patchContract(id, { action: "void", reason });
  }

  return (
    <GlassCard className="flex flex-col gap-4" data-tour="contract-panel">
      <div className="flex items-center gap-2">
        <FileText size={16} className="text-gold" />
        <p className="text-sm font-medium">Agreement</p>
      </div>
      {error && <p className="text-xs text-status-declined">{error}</p>}
      {outOfDate && (
        <div className="flex flex-col gap-2 rounded-[10px] border border-status-pending/50 bg-status-pending/10 p-3 text-xs" role="alert" data-tour="contract-out-of-date">
          <p>{outOfDate}</p>
          <Button variant="primary" size="sm" className="w-fit" onClick={() => void regenerate()} disabled={creating}>
            {creating ? "Regenerating…" : "Regenerate from template"}
          </Button>
          <p className="text-muted">This replaces the draft. Hand edits to it aren&apos;t kept.</p>
        </div>
      )}

      {!current && (
        <div className="flex flex-col gap-3" data-tour="contract-start">
          <p className="text-xs text-muted">No agreement for this project yet. Make a draft, check it, then send it: the client reads and signs it in their portal.</p>
          {templates === null ? (
            <p className="text-xs text-muted">Loading templates…</p>
          ) : templates.length === 0 ? null : (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <select
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
                className="flex-1 rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none"
              >
                <option value="">Select a template…</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
              <Button variant="primary" size="sm" onClick={handleCreateDraft} disabled={!templateId || creating}>
                {creating ? "Creating…" : "Create Draft"}
              </Button>
            </div>
          )}
          {templates !== null && !templates.some((t) => t.title === STANDARD_AGREEMENT_TITLE) && (
            <div className="flex flex-col gap-1.5 rounded-[10px] border border-border p-3">
              <p className="text-xs font-semibold">{templates.length ? "Or start with the standard agreement" : "Start with the standard agreement"}</p>
              <p className="text-xs text-muted">Event details, package and add-ons, price lines, deposit and balance due, overtime, cancellation, venue and setup, music, safety, liability and signatures, filled in from this project. It&apos;s saved to Library so you can edit the wording.</p>
              <Button variant={templates.length ? "secondary" : "primary"} size="sm" className="w-fit" onClick={() => void createStandard()} disabled={creating} data-tour="contract-standard">
                {creating ? "Creating…" : "Draft the standard agreement"}
              </Button>
            </div>
          )}
          <p className="text-[11px] text-muted">Have a signed PDF instead? Upload it in the project&apos;s Files.</p>
        </div>
      )}

      {current && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <p className="text-sm font-medium">{current.title}</p>
              <StatusChip tone={STATUS_TONE[current.status]} variant="dot">{STATUS_LABEL[current.status]}</StatusChip>
            </div>
            {current.file_url && (
              <a href={current.file_url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-gold hover:underline">
                <Download size={12} /> Open file
              </a>
            )}
          </div>

          {current.status === "draft" && current.body != null && (
            <>
              {isEditing ? (
                <div className="flex flex-col gap-2">
                  <textarea
                    value={editingBody}
                    onChange={(e) => setEditingBody(e.target.value)}
                    className="min-h-[200px] w-full rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <Button variant="primary" size="sm" onClick={handleSaveEdit} disabled={saving}>
                      {saving ? "Saving…" : "Save"}
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setIsEditing(false)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-[10px] border border-black/10 bg-panel/60 p-3 text-xs text-muted">
                  {current.body}
                </div>
              )}
              {!isEditing && (
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setEditingBody(current.body ?? "");
                      setIsEditing(true);
                    }}
                  >
                    Edit text
                  </Button>
                  <Button variant="primary" size="sm" onClick={() => patchContract(current.id, { action: "send" })} data-tour="contract-send">
                    Send to client
                  </Button>
                </div>
              )}
              {!isEditing && <p className="text-[11px] text-muted">Sending locks the invoice with this agreement: the package, price and deposit can&apos;t change unless you void it and send a new one.</p>}
            </>
          )}

          {current.status === "sent" && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted">
                Sent {current.sent_at ? new Date(current.sent_at).toLocaleString() : "—"} — awaiting signature
                {current.esign_document_id ? ` (via SignWell${current.esign_status && current.esign_status !== "sent" ? `, ${current.esign_status}` : ""})` : ""}.
              </p>
              <Button variant="destructive" size="sm" onClick={() => handleVoid(current.id)}>
                Void
              </Button>
            </div>
          )}

          {current.status === "signed" && (
            <p className="text-xs text-muted">
              Signed {current.esign_document_id ? "via SignWell" : `by ${current.signed_by_name}`} on{" "}
              {current.signed_at ? new Date(current.signed_at).toLocaleString() : "—"}
              {current.signed_ip && !current.esign_document_id ? ` from ${current.signed_ip}` : ""}
            </p>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-border pt-3">
          <p className="mb-1 text-[10px] uppercase tracking-[1.5px] text-muted">History</p>
          {history.map((c) => (
            <div key={c.id} className="flex items-center justify-between text-xs text-muted">
              <span>
                {c.title} — {STATUS_LABEL[c.status]}
                {c.void_reason ? ` (${c.void_reason})` : ""}
              </span>
              <span>{new Date(c.created_at).toLocaleDateString()}</span>
            </div>
          ))}
        </div>
      )}
    </GlassCard>
  );
}
