"use client";

import { BUILTIN_EMAIL_TEMPLATES, type BuiltinEmailTemplate } from "@/lib/builtin-email-templates";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs } from "@/components/ui/tabs";
import { StatusChip } from "@/components/ui/status-chip";
import { Field } from "@/components/ui/field";
import { Mail, FileText, FileSignature, BookOpen, FolderOpen, ListChecks, Plus, X, Download, Trash2, Pencil } from "lucide-react";
import Link from "next/link";
import { AgreementFieldPicker, insertAtCursor, useTextareaRef } from "@/components/admin/agreement-field-picker";

type Category = "email_template" | "contract" | "brochure" | "contract_template";
const TEXT_CATEGORIES: Category[] = ["email_template", "contract_template"];

interface LibraryItem {
  id: string;
  category: Category;
  title: string;
  description: string | null;
  subject: string | null;
  body: string | null;
  file_url: string | null;
  file_name: string | null;
  created_at: string;
  /** DJs can pick it from their projects (migration 0077; missing = yes). */
  dj_can_use?: boolean;
}

const CATEGORY_TABS: { key: Category | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "email_template", label: "Email Templates" },
  { key: "contract_template", label: "Contract Templates" },
  { key: "contract", label: "Uploaded Contracts" },
  { key: "brochure", label: "Brochures" }
];

const CATEGORY_ICON: Record<Category, typeof Mail> = {
  email_template: Mail,
  contract_template: FileSignature,
  contract: FileText,
  brochure: BookOpen
};

const CATEGORY_LABEL: Record<Category, string> = {
  email_template: "Email Template",
  contract_template: "Contract Template",
  contract: "Uploaded Contract",
  brochure: "Brochure"
};

function AdminLibraryPageInner() {
  const searchParams = useSearchParams();
  const activeCategory = (searchParams.get("category") as Category | "all" | null) ?? "all";

  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [addCategory, setAddCategory] = useState<Category>("email_template");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editSubject, setEditSubject] = useState("");
  const [editBody, setEditBody] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const addBodyRef = useTextareaRef();
  const editBodyRef = useTextareaRef();

  async function load() {
    try {
      const res = await fetch("/api/admin/library");
      const data = await res.json();
      setItems(res.ok ? data.items : []);
    } catch {
      setItems([]);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function resetAddForm() {
    setTitle("");
    setDescription("");
    setSubject("");
    setBody("");
    setFile(null);
  }

  async function handleAdd() {
    if (!title.trim()) {
      setError("Title is required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let res: Response;
      if (TEXT_CATEGORIES.includes(addCategory)) {
        if (addCategory === "email_template" && !subject.trim()) {
          setError("Subject is required for an email template.");
          setSaving(false);
          return;
        }
        if (!body.trim()) {
          setError("Body is required.");
          setSaving(false);
          return;
        }
        res = await fetch("/api/admin/library", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ category: addCategory, title, description, subject, body })
        });
      } else {
        if (!file) {
          setError("Choose a file to upload.");
          setSaving(false);
          return;
        }
        const form = new FormData();
        form.append("category", addCategory);
        form.append("title", title);
        form.append("description", description);
        form.append("file", file);
        res = await fetch("/api/admin/library", { method: "POST", body: form });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      resetAddForm();
      setShowAdd(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      const res = await fetch(`/api/admin/library/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete");
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  function startEdit(item: LibraryItem) {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditDescription(item.description ?? "");
    setEditSubject(item.subject ?? "");
    setEditBody(item.body ?? "");
  }

  async function handleSaveEdit() {
    if (!editingId) return;
    setSavingEdit(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/library/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: editTitle, description: editDescription, subject: editSubject, body: editBody })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      setEditingId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSavingEdit(false);
    }
  }

  const visibleItems = (items ?? []).filter((i) => activeCategory === "all" || i.category === activeCategory);

  return (
    <>
      <PageHeader
        title="Library"
        subtitle="Email templates, contracts, and brochures in one place."
        action={
          <Button variant="primary" onClick={() => setShowAdd((v) => !v)}>
            {showAdd ? <X size={15} /> : <Plus size={15} />}
            {showAdd ? "Cancel" : "Add"}
          </Button>
        }
      />
      <div className="flex flex-col gap-4 p-6">
        <Link
          href="/admin/questionnaires"
          className="flex w-fit items-center gap-1.5 text-xs font-medium text-muted hover:text-gold"
        >
          <ListChecks size={13} /> Looking for the client planning questionnaires? Manage those in the Questionnaire Builder →
        </Link>

        {showAdd && (
          <div className="border border-border p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs uppercase tracking-wide text-muted">Category</span>
                <select
                  value={addCategory}
                  onChange={(e) => setAddCategory(e.target.value as Category)}
                  className="w-full rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none"
                >
                  <option value="email_template">Email Template</option>
                  <option value="contract_template">Contract Template</option>
                  <option value="contract">Uploaded Contract (file)</option>
                  <option value="brochure">Brochure</option>
                </select>
              </label>
              <Field label="Title" value={title} onChange={setTitle} placeholder="e.g. Booking Confirmation" />
              <div className="sm:col-span-2">
                <Field label="Description (optional)" value={description} onChange={setDescription} placeholder="What this is for" />
              </div>
            </div>

            {TEXT_CATEGORIES.includes(addCategory) ? (
              <div className="mt-3 flex flex-col gap-3">
                {addCategory === "email_template" && (
                  <Field label="Subject" value={subject} onChange={setSubject} placeholder="Your event with Digital Crate DJs" />
                )}
                <label className="block">
                  <span className="mb-1.5 block text-xs uppercase tracking-wide text-muted">Body</span>
                  <textarea
                    ref={addBodyRef}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder={
                      addCategory === "contract_template"
                        ? "Write the reusable contract text here. Use {{client_full_name}}, {{event_date}}, {{total_amount}}, etc."
                        : "Write the reusable email text here..."
                    }
                    className="min-h-[140px] w-full rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none"
                  />
                  {addCategory === "contract_template" && (
                    <div className="mt-2">
                      <AgreementFieldPicker onInsert={(t) => insertAtCursor(addBodyRef, body, setBody, t)} />
                    </div>
                  )}
                  {addCategory === "email_template" && (
                    <span className="mt-1 block text-[11px] text-muted">
                      Links show as a name in the email: write <code>[Your portal]({"{{portal_link}}"})</code> or <code>Open your portal: {"{{portal_link}}"}</code>.
                    </span>
                  )}
                </label>
              </div>
            ) : (
              <div className="mt-3">
                <span className="mb-1.5 block text-xs uppercase tracking-wide text-muted">File</span>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-sm"
                />
              </div>
            )}

            {error && <p className="mt-3 text-xs text-status-declined">{error}</p>}
            <div className="mt-4">
              <Button variant="primary" onClick={handleAdd} disabled={saving}>
                {saving ? "Saving…" : "Save to Library"}
              </Button>
            </div>
          </div>
        )}

        <Tabs
          items={CATEGORY_TABS}
          active={activeCategory}
          hrefFor={(key) => (key === "all" ? "/admin/files" : `/admin/files?category=${key}`)}
        />

        {error && !showAdd && <p className="text-sm text-status-declined">{error}</p>}

        {(activeCategory === "all" || activeCategory === "email_template") && items !== null && (
          <BuiltinTemplates
            library={items}
            onCustomize={async (t) => {
              setError(null);
              const res = await fetch("/api/admin/library", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ category: "email_template", title: t.title, description: "Your copy of the built-in template", subject: t.subject, body: t.body })
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) {
                setError(data.error || "Couldn't make a copy.");
                return;
              }
              await load();
              if (data.item?.id) startEdit(data.item);
            }}
          />
        )}

        {items === null && <p className="text-sm text-muted">Loading…</p>}

        {items !== null && visibleItems.length === 0 && (
          <EmptyState icon={FolderOpen} title="Nothing here yet" body="Add an email template or upload a file to get started." />
        )}

        {visibleItems.length > 0 && (
          <div className="flex flex-col divide-y divide-border border-y border-border">
            {visibleItems.map((item) => {
              const Icon = CATEGORY_ICON[item.category];
              const isEditing = editingId === item.id;
              return (
                <div key={item.id} className="flex flex-col gap-3 py-4">
                  {isEditing ? (
                    <div className="flex flex-col gap-3">
                      <Field label="Title" value={editTitle} onChange={setEditTitle} />
                      <Field label="Description" value={editDescription} onChange={setEditDescription} />
                      {item.category === "email_template" && <Field label="Subject" value={editSubject} onChange={setEditSubject} />}
                      <label className="block">
                        <span className="mb-1.5 block text-xs uppercase tracking-wide text-muted">Body</span>
                        <textarea
                          ref={editBodyRef}
                          value={editBody}
                          onChange={(e) => setEditBody(e.target.value)}
                          className={`w-full rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none ${item.category === "contract_template" ? "min-h-[320px]" : "min-h-[120px]"}`}
                        />
                      </label>
                      {item.category === "contract_template" && <AgreementFieldPicker onInsert={(t) => insertAtCursor(editBodyRef, editBody, setEditBody, t)} />}
                      <div className="flex gap-2">
                        <Button variant="primary" size="sm" onClick={handleSaveEdit} disabled={savingEdit}>
                          {savingEdit ? "Saving…" : "Save"}
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => setEditingId(null)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <Icon size={16} className="mt-0.5 shrink-0 text-gold" />
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-medium">{item.title}</p>
                            <StatusChip tone="muted" variant="dot">{CATEGORY_LABEL[item.category]}</StatusChip>
                          </div>
                          {item.description && <p className="mt-0.5 text-sm text-muted">{item.description}</p>}
                          {item.category === "email_template" && item.subject && (
                            <p className="mt-1 text-xs text-muted">Subject: {item.subject}</p>
                          )}
                          {item.category === "email_template" && (
                            <label className="mt-2 inline-flex items-center gap-2 text-xs" data-tour="library-dj-can-use">
                              <input
                                type="checkbox"
                                checked={item.dj_can_use !== false}
                                onChange={async (e) => {
                                  const v = e.target.checked;
                                  setItems((list) => (list ?? []).map((x) => (x.id === item.id ? { ...x, dj_can_use: v } : x)));
                                  const r = await fetch(`/api/admin/library/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dj_can_use: v }) });
                                  if (!r.ok) {
                                    const j = await r.json().catch(() => ({}));
                                    setItems((list) => (list ?? []).map((x) => (x.id === item.id ? { ...x, dj_can_use: !v } : x)));
                                    setError(j.error || "Couldn't update.");
                                  }
                                }}
                                className="accent-[var(--gold)]"
                              />
                              DJs can use in project emails
                            </label>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        {item.file_url && (
                          <a href={item.file_url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-gold hover:underline">
                            <Download size={12} /> Open
                          </a>
                        )}
                        {TEXT_CATEGORIES.includes(item.category) && (
                          <button onClick={() => startEdit(item)} className="flex items-center gap-1 text-xs text-gold hover:underline">
                            <Pencil size={12} /> Edit
                          </button>
                        )}
                        <button onClick={() => handleDelete(item.id)} className="flex items-center gap-1 text-xs text-status-declined hover:underline">
                          <Trash2 size={12} /> Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

export default function AdminLibraryPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-muted">Loading...</div>}>
      <AdminLibraryPageInner />
    </Suspense>
  );
}

/** The app's own email templates. "Customize" saves a Library copy with the same title, which then replaces it everywhere. */
function BuiltinTemplates({ library, onCustomize }: { library: LibraryItem[]; onCustomize: (t: BuiltinEmailTemplate) => Promise<void> }) {
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const taken = new Set(library.filter((i) => i.category === "email_template").map((i) => i.title.trim().toLowerCase()));
  const list = BUILTIN_EMAIL_TEMPLATES.filter((t) => !taken.has(t.title.toLowerCase()));
  if (!list.length) return null;
  return (
    <section className="rounded-[14px] border border-border bg-panel/60 p-4" data-tour="library-builtin-templates">
      <p className="text-xs font-semibold uppercase tracking-[2px] text-muted">Ready-made email templates</p>
      <p className="mt-1 text-sm text-muted">Always available under Use a template… on every project. Customize makes your own copy to edit.</p>
      <div className="mt-3 flex flex-col divide-y divide-border">
        {list.map((t) => (
          <div key={t.id} className="py-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Mail size={16} className="mt-0.5 shrink-0 text-gold" aria-hidden />
                <div>
                  <p className="font-medium">
                    {t.title} <StatusChip tone="muted" variant="dot">Built in</StatusChip>
                  </p>
                  <p className="mt-1 text-xs text-muted">Subject: {t.subject}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <button onClick={() => setOpen(open === t.id ? null : t.id)} className="text-xs text-gold hover:underline" aria-expanded={open === t.id}>
                  {open === t.id ? "Hide" : "Preview"}
                </button>
                <button
                  onClick={async () => {
                    setBusy(t.id);
                    await onCustomize(t);
                    setBusy(null);
                  }}
                  disabled={busy === t.id}
                  className="flex items-center gap-1 text-xs text-gold hover:underline disabled:opacity-50"
                >
                  <Pencil size={12} aria-hidden /> {busy === t.id ? "Copying…" : "Customize"}
                </button>
              </div>
            </div>
            {open === t.id && <pre className="mt-3 whitespace-pre-wrap rounded-[10px] border border-border bg-panel p-3 font-sans text-sm">{t.body}</pre>}
          </div>
        ))}
      </div>
    </section>
  );
}
