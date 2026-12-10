"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmailPreviewModal } from "@/components/ui/email-preview-modal";
import { cn } from "@/lib/utils";
import { LinkedText } from "@/components/ui/linked-text";
import { BUILTIN_EMAIL_TEMPLATES, withBuiltinTemplates } from "@/lib/builtin-email-templates";
import { fillMergeFields, type MergeContext } from "@/lib/merge-fields";
import { Paperclip, X } from "lucide-react";

interface EmailMessage {
  id: string;
  direction: "outbound" | "inbound";
  from_email: string;
  from_name: string | null;
  to_email: string;
  subject: string | null;
  body: string;
  seen_at: string | null;
  created_at: string;
}

interface EmailTemplateOption {
  id: string;
  title: string;
  subject: string | null;
  body: string | null;
  source?: "builtin" | "communications" | "library";
}

const SOURCE_LABEL = { builtin: "Ready-made", communications: "Communications", library: "Library" } as const;

export function EmailThreadPanel({
  eventId,
  hasClient,
  clientDisplayName,
  clientEmail,
  mergeContext
}: {
  eventId: string;
  hasClient: boolean;
  clientDisplayName: string | null;
  clientEmail: string | null;
  mergeContext: MergeContext;
}) {
  const [messages, setMessages] = useState<EmailMessage[] | null>(null);
  const [composeSubject, setComposeSubject] = useState("");
  const [composeText, setComposeText] = useState("");
  const [sendingMessage, setSendingMessage] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);
  // The app's own templates (portal access/invite) are always there, even before the Library has any.
  const [emailTemplates, setEmailTemplates] = useState<EmailTemplateOption[]>(() => withBuiltinTemplates<EmailTemplateOption>([]));
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [attachments, setAttachments] = useState<File[]>([]);
  const [signature, setSignature] = useState<string | null>(null);
  const [officeCopy, setOfficeCopy] = useState(false);
  const [sendAsLabel, setSendAsLabel] = useState<string | null>(null);
  const [cantSend, setCantSend] = useState<string | null>(null);
  /** Who this person can send as here; an admin who is also the DJ picks the office or their mailbox. */
  const [sendOptions, setSendOptions] = useState<{ as: "dj" | "office"; label: string; signature: string }[]>([]);
  const [sendAs, setSendAs] = useState<"dj" | "office" | null>(null);
  const [officeFallback, setOfficeFallback] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkNote, setCheckNote] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function loadMessages() {
    try {
      const res = await fetch(`/api/events/${eventId}/messages`);
      const data = await res.json();
      setMessages(res.ok ? data.messages : []);
      if (res.ok) setSignature(data.signature ?? null);
      if (res.ok) setOfficeCopy(!!data.officeCopy);
      if (res.ok) setSendAsLabel(data.sendAsLabel ?? null);
      if (res.ok) setCantSend(data.cantSend ?? null);
      if (res.ok) {
        setSendOptions(data.sendOptions ?? []);
        setSendAs((cur) => cur ?? data.sendAs ?? null);
      }
      if (!res.ok) setMessageError(data.error || "Couldn't load the emails.");
    } catch {
      setMessages([]);
      setMessageError("Couldn't load the emails. Check your connection and reload.");
    }
  }

  /** Looks in the DJ's mailbox for new replies now (also runs when the thread opens). */
  async function checkReplies(manual: boolean) {
    setChecking(true);
    if (manual) setCheckNote(null);
    try {
      const res = await fetch(`/api/events/${eventId}/messages/check`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (data.found > 0) await loadMessages();
      if (manual) {
        setCheckNote(
          !res.ok
            ? data.error || "Couldn't check for replies."
            : data.reason === "no_dj"
              ? "No DJ on this project yet: replies to office emails go to the office inbox."
              : data.reason === "no_mailbox"
                ? "The DJ hasn't connected a mailbox, so there's no inbox to check."
                : data.found > 0
                  ? `${data.found} new email${data.found === 1 ? "" : "s"} added.`
                  : data.reason === "recent"
                    ? "Checked less than a minute ago. No new replies."
                    : "No new replies."
        );
      }
    } catch {
      if (manual) setCheckNote("Couldn't check for replies.");
    } finally {
      setChecking(false);
    }
  }

  async function loadEmailTemplates() {
    try {
      // Admins get every template; a DJ gets only the ones an admin allowed.
      const res = await fetch(`/api/events/${eventId}/email-templates`, { cache: "no-store" });
      const data = await res.json();
      if (res.ok) setEmailTemplates(data.templates ?? []);
    } catch {
      // template picker just won't have options — compose box still works freeform
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the thread when it opens
    loadMessages();
    loadEmailTemplates();
    void checkReplies(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  // "Email client" in the project header links here (#compose): bring the box into view, ready to type.
  const composeRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const go = () => {
      if (window.location.hash !== "#compose") return;
      document.getElementById("compose")?.scrollIntoView({ behavior: "smooth", block: "center" });
      composeRef.current?.focus({ preventScroll: true });
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);

  function applyTemplate(templateId: string) {
    setSelectedTemplateId(templateId);
    if (!templateId) return;
    const template = emailTemplates.find((t) => t.id === templateId);
    if (!template) return;
    setComposeSubject(fillMergeFields(template.subject ?? "", mergeContext));
    setComposeText(fillMergeFields(template.body ?? "", mergeContext));
  }

  const chosen = sendOptions.find((o) => o.as === sendAs) ?? null;
  const fromLabel = chosen?.label ?? sendAsLabel;
  const fromSignature = chosen?.signature ?? signature;

  async function handleSendMessage(as: "dj" | "office" | null = sendAs) {
    if (!composeText.trim()) return;
    setSendingMessage(true);
    setMessageError(null);
    setOfficeFallback(false);
    try {
      let res: Response;
      if (attachments.length > 0) {
        const form = new FormData();
        form.set("body", composeText.trim());
        if (composeSubject.trim()) form.set("subject", composeSubject.trim());
        if (as) form.set("sendAs", as);
        attachments.forEach((f) => form.append("attachments", f));
        res = await fetch(`/api/events/${eventId}/messages`, { method: "POST", body: form });
      } else {
        res = await fetch(`/api/events/${eventId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: composeText.trim(), subject: composeSubject.trim() || undefined, sendAs: as ?? undefined })
        });
      }
      const data = await res.json();
      if (!res.ok) {
        setOfficeFallback(!!data.officeFallback && sendOptions.some((o) => o.as === "office"));
        throw new Error(data.error || "Failed to send");
      }
      setComposeSubject("");
      setComposeText("");
      setSelectedTemplateId("");
      setAttachments([]);
      setShowPreview(false);
      await loadMessages();
    } catch (err) {
      setMessageError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSendingMessage(false);
    }
  }

  return (
    <section className="flex flex-col gap-3" data-tour="project-email">
      <p className="text-xs font-semibold uppercase tracking-[1.5px] text-muted">Email</p>

      {messages === null && <p className="text-sm text-muted">Loading…</p>}

      {messages !== null && messages.length === 0 && (
        <p className="text-sm text-muted">No emails yet — the first message you send here starts the thread.</p>
      )}

      {messages !== null && messages.length > 0 && (
        <div className="flex flex-col gap-3">
          {messages.map((m) => (
            <div
              key={m.id}
              className={cn(
                "flex flex-col gap-1 rounded-[10px] border p-3 text-sm",
                m.direction === "outbound" ? "border-black/10 bg-panel" : "border-gold/30 bg-gold/5"
              )}
            >
              <div className="flex items-center justify-between gap-2 text-xs text-muted">
                <span className="font-medium text-foreground">{m.direction === "outbound" ? m.from_name || m.from_email : m.from_email}</span>
                <span>{new Date(m.created_at).toLocaleString()}</span>
              </div>
              <LinkedText text={m.body} />
              {m.direction === "outbound" && (
                <span className="text-[11px] text-muted">{m.seen_at ? `Seen ${new Date(m.seen_at).toLocaleDateString()}` : "Not yet seen"}</span>
              )}
            </div>
          ))}
        </div>
      )}

      {messageError && <p className="text-xs text-status-declined">{messageError}</p>}

      <div id="compose" className="flex scroll-mt-24 flex-col gap-2" data-tour="email-compose">
        {hasClient && (
          <div className="flex flex-wrap items-center gap-2" data-tour="email-portal-templates">
            <span className="text-xs text-muted">Quick:</span>
            {[
              { id: "builtin:portal-access", label: "Portal access" },
              { id: "builtin:portal-invite", label: "Portal invite + packages" }
            ].map((q) => {
              const t = emailTemplates.find((x) => x.id === q.id) ?? emailTemplates.find((x) => x.title === BUILTIN_EMAIL_TEMPLATES.find((b) => b.id === q.id)?.title);
              return t ? (
                <button key={q.id} type="button" onClick={() => applyTemplate(t.id)} className="rounded-full border border-gold/60 px-3 py-1 text-xs font-medium text-gold hover:bg-gold/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                  {q.label}
                </button>
              ) : null;
            })}
          </div>
        )}
        {emailTemplates.length > 0 && (
          <select
            value={selectedTemplateId}
            onChange={(e) => applyTemplate(e.target.value)}
            disabled={!hasClient}
            className="rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-xs focus:border-gold focus:outline-none disabled:opacity-50"
          >
            <option value="">Use a template…</option>
            {(["builtin", "communications", "library"] as const).map((src) => {
              const list = emailTemplates.filter((t) => (t.source ?? "library") === src);
              return list.length ? (
                <optgroup key={src} label={SOURCE_LABEL[src]}>
                  {list.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </select>
        )}
        <input
          value={composeSubject}
          onChange={(e) => setComposeSubject(e.target.value)}
          placeholder="Subject (optional)"
          disabled={!hasClient}
          className="w-full rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none disabled:opacity-50"
        />
        <textarea
          ref={composeRef}
          value={composeText}
          onChange={(e) => setComposeText(e.target.value)}
          placeholder={hasClient ? `Message ${clientDisplayName ?? "your client"}...` : "This project has no client linked yet."}
          disabled={!hasClient}
          className="min-h-[90px] w-full rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none disabled:opacity-50"
          aria-describedby="compose-links-hint"
        />
        <p id="compose-links-hint" className="text-[11px] text-muted">
          Links show as a name, not the address. Write <code>[Your portal](link)</code> or <code>Open your portal: link</code>; an address on its own gets a name like &ldquo;Your event portal&rdquo;.
        </p>
        {/(https?:\/\/|\]\()/.test(composeText) && (
          <div className="rounded-[10px] border border-border bg-panel/60 px-3 py-2 text-sm" data-tour="email-compose-preview">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">How the client sees it</p>
            <LinkedText text={composeText} />
          </div>
        )}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {attachments.map((f, i) => (
              <span key={`${f.name}-${i}`} className="flex items-center gap-1.5 rounded-[10px] border border-black/10 bg-panel px-2.5 py-1 text-xs">
                {f.name}
                <button onClick={() => setAttachments((prev) => prev.filter((_, idx) => idx !== i))} className="text-muted hover:text-status-declined">
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length > 0) setAttachments((prev) => [...prev, ...files]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={!hasClient}
            className="flex items-center gap-1.5 rounded-[10px] border border-black/10 px-2.5 py-1.5 text-xs text-muted hover:border-gold hover:text-gold disabled:opacity-50"
          >
            <Paperclip size={12} /> Attach
          </button>
          <Button variant="primary" size="sm" onClick={() => { setMessageError(null); setShowPreview(true); }} disabled={sendingMessage || !composeText.trim() || !!cantSend || !hasClient} className="w-fit">
            Preview &amp; Send
          </Button>
        </div>
        {cantSend ? (
          <p className="mt-1 text-xs text-status-declined" role="status">{cantSend}</p>
        ) : (
          sendOptions.length > 1 ? (
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted" role="radiogroup" aria-label="Send from" data-tour="email-send-as">
              <span>Send from</span>
              {sendOptions.map((o) => (
                <button
                  key={o.as}
                  type="button"
                  role="radio"
                  aria-checked={sendAs === o.as}
                  onClick={() => setSendAs(o.as)}
                  className={`rounded-full border px-2.5 py-1 ${sendAs === o.as ? "border-gold bg-gold/10 font-semibold text-foreground" : "border-black/10 hover:border-gold"}`}
                >
                  {o.as === "office" ? "The office" : "My mailbox"}
                </button>
              ))}
              <span className="basis-full sm:basis-auto">Sends as {fromLabel}.</span>
            </div>
          ) : (
            fromLabel && <p className="mt-1 text-[11px] text-muted" data-tour="email-send-as">Sends as {fromLabel}.</p>
          )
        )}
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted" data-tour="email-check">
          <button type="button" onClick={() => void checkReplies(true)} disabled={checking} className="underline-offset-2 hover:text-gold hover:underline disabled:opacity-50">
            {checking ? "Checking for replies…" : "Check for replies"}
          </button>
          {checkNote && <span role="status">{checkNote}</span>}
        </div>
        {officeCopy && sendAs !== "office" && (
          <p className="mt-2 text-[11px] text-muted" data-tour="office-copy-note">
            This is a Digital Crate DJs client, so a hidden copy of your email goes to the office.
          </p>
        )}
      </div>

      <EmailPreviewModal
        eventId={eventId}
        open={showPreview}
        to={clientEmail}
        subject={composeSubject.trim()}
        body={composeText.trim()}
        signature={fromSignature}
        sending={sendingMessage}
        error={messageError}
        fromLabel={fromLabel}
        errorAction={officeFallback ? { label: "Send from the office instead", onClick: () => { setSendAs("office"); void handleSendMessage("office"); } } : null}
        onSend={() => void handleSendMessage()}
        onCancel={() => setShowPreview(false)}
      />
    </section>
  );
}
