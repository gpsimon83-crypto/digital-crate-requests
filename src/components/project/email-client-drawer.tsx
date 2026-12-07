"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Mail, Paperclip, X } from "lucide-react";
import { SideDrawer } from "@/components/ui/side-drawer";
import { Button } from "@/components/ui/button";

export interface EmailProject {
  id: string;
  title: string;
  starts_at: string | null;
}

interface SenderInfo {
  sendAsLabel: string | null;
  cantSend: string | null;
  signature: string | null;
}

const inputClass = "w-full rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-base sm:text-sm focus:border-gold focus:outline-none";
const labelClass = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted";

/** Default project: the next upcoming one, else the most recent. */
export function defaultProject(projects: EmailProject[]): string {
  const now = Date.now();
  const upcoming = projects.filter((p) => p.starts_at && new Date(p.starts_at).getTime() >= now).sort((a, b) => a.starts_at!.localeCompare(b.starts_at!));
  if (upcoming[0]) return upcoming[0].id;
  const recent = [...projects].sort((a, b) => (b.starts_at ?? "").localeCompare(a.starts_at ?? ""));
  return recent[0]?.id ?? "";
}

/**
 * Write a new email to a client. It is sent through the chosen project, the
 * same way as the project's Activity tab: from the project's DJ when they have
 * a mailbox connected, otherwise from the office. It is saved in that
 * project's email history and the client's reply comes back there.
 */
export function EmailClientDrawer({
  open,
  onClose,
  clientName,
  clientEmail,
  projects,
  initialProjectId,
  onSent
}: {
  open: boolean;
  onClose: () => void;
  clientName: string;
  clientEmail: string | null;
  projects: EmailProject[];
  initialProjectId?: string;
  onSent?: () => void;
}) {
  const [projectId, setProjectId] = useState(initialProjectId || defaultProject(projects));
  const [sender, setSender] = useState<SenderInfo | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open || !projectId) return;
    let live = true;
    fetch(`/api/events/${projectId}/messages`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => live && setSender({ sendAsLabel: j.sendAsLabel ?? null, cantSend: j.cantSend ?? (j.error || null), signature: j.signature ?? null }))
      .catch(() => live && setSender({ sendAsLabel: null, cantSend: "Couldn't check who this sends from. Try again.", signature: null }));
    return () => {
      live = false;
    };
  }, [open, projectId]);

  async function send() {
    if (!projectId || !body.trim()) return;
    setSending(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("body", body);
      if (subject.trim()) form.set("subject", subject.trim());
      for (const f of files) form.append("attachments", f);
      const res = await fetch(`/api/events/${projectId}/messages`, { method: "POST", body: form });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "The email didn't go out.");
      setSent(true);
      onSent?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The email didn't go out.");
    } finally {
      setSending(false);
    }
  }

  function startAnother() {
    setSent(false);
    setSubject("");
    setBody("");
    setFiles([]);
  }

  const project = projects.find((p) => p.id === projectId);
  const blocked = !clientEmail ? "This contact has no email address. Add one with Edit contact first." : sender?.cantSend ?? null;

  return (
    <SideDrawer open={open} onClose={onClose} title={`Email ${clientName}`} subtitle={clientEmail ?? "No email address"}>
      {projects.length === 0 ? (
        <p className="text-sm text-muted">
          Emails to a client are kept with one of their projects, so their reply comes back to the right place. {clientName} has no project yet: add one from <Link href="/admin/events" className="text-gold hover:underline">All Projects</Link> first.
        </p>
      ) : sent ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center" role="status">
          <CheckCircle2 size={32} className="text-status-approved" aria-hidden />
          <p className="text-sm">
            Sent to <strong>{clientEmail}</strong>. It&apos;s saved in {project?.title ?? "the project"}&apos;s email history, and their reply will show up there.
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={startAnother}>Write another</Button>
            <Button variant="primary" size="sm" onClick={onClose}>Done</Button>
          </div>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          data-tour="email-client-form"
        >
          <label className="block">
            <span className={labelClass}>About which project</span>
            <select className={inputClass} value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={projects.length === 1}>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                  {p.starts_at ? ` · ${new Date(p.starts_at).toLocaleDateString()}` : ""}
                </option>
              ))}
            </select>
          </label>

          <p className="rounded-[10px] border border-border px-3 py-2 text-xs text-muted" data-tour="email-client-from">
            <Mail size={12} className="mr-1 inline" aria-hidden />
            {sender === null ? "Checking who this sends from…" : sender.sendAsLabel ? <>From <strong className="text-foreground">{sender.sendAsLabel}</strong></> : "Can't send from this project yet."}
          </p>

          <label className="block">
            <span className={labelClass}>Subject</span>
            <input className={inputClass} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={project?.title ?? "Subject"} maxLength={200} />
          </label>

          <label className="block">
            <span className={labelClass}>Message</span>
            <textarea className={`${inputClass} min-h-[180px]`} value={body} onChange={(e) => setBody(e.target.value)} placeholder={`Hi ${clientName.split(" ")[0]},`} required />
          </label>
          {sender?.signature && <p className="whitespace-pre-wrap text-xs text-muted">Signed off with:{"\n"}{sender.signature}</p>}

          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => setFiles((f) => [...f, ...Array.from(e.target.files ?? [])])} />
            <Button type="button" variant="text" size="sm" onClick={() => fileRef.current?.click()}>
              <Paperclip size={13} aria-hidden /> Attach files
            </Button>
            {files.map((f, i) => (
              <span key={`${f.name}-${i}`} className="flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs">
                {f.name}
                <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}>
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>

          {(blocked || error) && (
            <p role="alert" className="rounded-[10px] border border-status-declined/40 bg-status-declined/10 px-3 py-2 text-sm text-status-declined">
              {error ?? blocked}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" size="sm" disabled={sending || !body.trim() || !!blocked || sender === null}>
              {sending ? "Sending…" : "Send email"}
            </Button>
          </div>
        </form>
      )}
    </SideDrawer>
  );
}
