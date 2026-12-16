import { withProtectedUrls } from "@/lib/security/protected-files";
import { createAdminClient } from "@/lib/supabase/admin";
import { getLibraryItem } from "@/lib/data/library";
import { fillMergeFields, type MergeContext } from "@/lib/merge-fields";
import { maybeAdvancePipelineStage } from "@/lib/pipeline-stage";
import { createSignWellDocument, SIGNWELL_SIGNATURE_TAGS } from "@/lib/signwell";
import { invoiceMergeFields, issueInvoice, reopenInvoice, syncInvoice } from "@/lib/invoices/server";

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
  /** Terms frozen when issued (migration 0078). */
  issued_amount?: number | null;
  issued_deposit?: number | null;
  issued_package?: { name: string | null; price: number | null; pricing_type: string | null; hours: number | null } | null;
  issued_event?: { starts_at: string | null; ends_at: string | null; timezone: string | null; venue: string | null; guests: number | null } | null;
  replaced_by?: string | null;
}

/** Every quote issued on a project, newest first, with the current one marked. For the client and staff. */
export async function listIssuedQuotes(eventId: string) {
  const db = createAdminClient();
  let data: unknown[] | null = null;
  try {
    const r = await db.from("contracts").select("*").eq("event_id", eventId).not("sent_at", "is", null).order("sent_at", { ascending: false });
    if (r.error) return [];
    data = r.data;
  } catch {
    return [];
  }
  const rows = (data ?? []) as ContractRow[];
  const currentId = rows.find((r) => !r.replaced_by && (r.status === "sent" || r.status === "signed"))?.id ?? null;
  return rows.map((r, i) => ({
    id: r.id,
    number: rows.length - i,
    title: r.title,
    status: r.status,
    sentAt: r.sent_at,
    signedAt: r.signed_at,
    voidedAt: r.voided_at,
    current: r.id === currentId,
    amount: r.issued_amount ?? null,
    deposit: r.issued_deposit ?? null,
    packageName: r.issued_package?.name ?? null,
    event: r.issued_event ?? null
  }));
}

interface EventJoinRow {
  id: string;
  event_code: string;
  title: string | null;
  event_type: string | null;
  starts_at: string | null;
  ends_at: string | null;
  quoted_amount: number | null;
  final_amount: number | null;
  djs: { display_name: string } | null;
  venues: { name: string } | null;
  clients: { first_name: string | null; last_name: string | null; company_name: string | null } | null;
}

async function buildContractMergeContext(eventId: string, origin: string): Promise<MergeContext> {
  const db = createAdminClient();
  const { data: event } = await db
    .from("events")
    .select(
      "id, event_code, title, event_type, starts_at, ends_at, timezone, quoted_amount, final_amount, deposit_amount, djs(display_name), venues(name), clients(first_name, last_name, company_name)"
    )
    .eq("id", eventId)
    .single();
  if (!event) return {};
  const e = event as unknown as EventJoinRow;

  const { data: payments } = await db.from("payments").select("amount_cents, kind").eq("event_id", eventId).eq("status", "succeeded");
  const totalDueCents = Math.round((e.final_amount ?? e.quoted_amount ?? 0) * 100);
  // The deposit received, else the deposit due (so an agreement issued before payment states the amount).
  const depositPaid = (payments ?? []).filter((p) => p.kind === "deposit").reduce((s, p) => s + p.amount_cents, 0);
  const depositCents = depositPaid || Math.round(Number((e as { deposit_amount?: number | null }).deposit_amount ?? 0) * 100);
  // Dates and times in the event's own time zone, not the server's.
  const timeZone = (e as { timezone?: string | null }).timezone || "America/Chicago";
  const paidCents = (payments ?? []).reduce((s, p) => s + p.amount_cents, 0);
  const balanceCents = Math.max(0, totalDueCents - paidCents);

  const { snapshot: _snapshot, ...invoiceFields } = await invoiceMergeFields(db, eventId);
  void _snapshot;
  const client = e.clients;
  const clientName = client ? client.company_name || [client.first_name, client.last_name].filter(Boolean).join(" ") : undefined;

  return {
    clientFirstName: client?.first_name ?? clientName,
    clientFullName: clientName,
    eventType: e.event_type ?? undefined,
    eventDate: e.starts_at
      ? new Date(e.starts_at).toLocaleDateString("en-US", { timeZone, weekday: "long", month: "long", day: "numeric", year: "numeric" })
      : undefined,
    eventTime: e.starts_at ? new Date(e.starts_at).toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" }) : undefined,
    eventEndTime: e.ends_at ? new Date(e.ends_at).toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" }) : undefined,
    venueName: e.venues?.name ?? undefined,
    djName: e.djs?.display_name ?? undefined,
    totalAmount: totalDueCents ? `$${(totalDueCents / 100).toFixed(2)}` : undefined,
    depositAmount: depositCents ? `$${(depositCents / 100).toFixed(2)}` : undefined,
    balanceDue: `$${(balanceCents / 100).toFixed(2)}`,
    portalLink: `${origin}/portal/events/${eventId}`,
    eventCode: e.event_code,
    eventTitle: e.title ?? undefined,
    // Invoice: the package, add-ons and price lines, deposit and balance terms the agreement locks in.
    ...invoiceFields,
    // The invoice's total and deposit are the agreement's numbers once there is an invoice.
    ...(invoiceFields.invoiceTotal ? { totalAmount: invoiceFields.invoiceTotal } : {}),
    ...(invoiceFields.depositDue && invoiceFields.depositDue !== "No deposit" && !depositPaid ? { depositAmount: invoiceFields.depositDue.split(",")[0] } : {})
  };
}

/** Keeps events.contract_status (denormalized for cheap list-page reads) in sync with the latest non-void contract. */
export async function syncEventContractStatus(eventId: string) {
  const db = createAdminClient();
  const { data } = await db
    .from("contracts")
    .select("status")
    .eq("event_id", eventId)
    .neq("status", "void")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  await db
    .from("events")
    .update({ contract_status: data?.status ?? "none" })
    .eq("id", eventId);

  if (data?.status === "signed") {
    await maybeAdvancePipelineStage(eventId, "Proposal Signed");
  }
}

/** Only one contract can be in flight per event at a time — starting a new one supersedes whatever wasn't finished. */
async function supersedePendingContracts(eventId: string) {
  const db = createAdminClient();
  await db
    .from("contracts")
    .update({ status: "void", voided_at: new Date().toISOString(), void_reason: "Superseded by a new contract" })
    .eq("event_id", eventId)
    .in("status", ["draft", "sent"]);
  await reopenInvoice(db, eventId).catch(() => {});
}

export interface InvoiceSnapshot {
  number: string;
  revision: number;
  total_cents: number;
  deposit_cents: number;
  lines: unknown[];
}

/**
 * A draft made from a template carries the invoice it was filled from. If
 * the price, deposit or lines have changed since, the text no longer matches
 * the bill: say so (null when it still matches, or it isn't from a template).
 */
export async function agreementOutOfDate(c: { event_id: string; template_id: string | null; status: string; invoice_snapshot?: InvoiceSnapshot | null }): Promise<string | null> {
  if (c.status !== "draft" || !c.template_id) return null;
  const inv = await syncInvoice(createAdminClient(), c.event_id);
  if (!inv) return null;
  const snap = c.invoice_snapshot;
  if (snap && snap.total_cents === inv.total_cents && snap.deposit_cents === inv.deposit_cents && JSON.stringify(snap.lines) === JSON.stringify(inv.lines)) return null;
  const was = snap ? `$${(snap.total_cents / 100).toFixed(2)}` : "no invoice";
  return `The price changed since this agreement was drafted (invoice ${inv.number} is now $${(inv.total_cents / 100).toFixed(2)}; the agreement says ${was}). Regenerate the agreement from its template so it matches, then send it.`;
}

export async function listContractsForEvent(eventId: string) {
  const db = createAdminClient();
  const { data, error } = await db.from("contracts").select("*").eq("event_id", eventId).order("created_at", { ascending: false });
  if (error) throw error;
  return withProtectedUrls("contract", data as ContractRow[]);
}

export interface ClientContract extends ContractRow {
  events: { title: string | null; event_code: string } | null;
}

/** Every contract across every event this client has ever booked, newest first — the Client Workspace rollup. */
export async function listContractsForClient(clientId: string) {
  const db = createAdminClient();
  const { data, error } = await db
    .from("contracts")
    .select("*, events!inner(title, event_code, client_id)")
    .eq("events.client_id", clientId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return withProtectedUrls("contract", data as unknown as ClientContract[]);
}

export async function createDraftFromTemplate(eventId: string, templateId: string, origin: string) {
  const template = await getLibraryItem(templateId);
  if (!template || template.category !== "contract_template" || !template.body) {
    throw new Error("Contract template not found");
  }

  // Replace what wasn't finished first, so the invoice is back to a draft that follows the current price.
  await supersedePendingContracts(eventId);
  const ctx = await buildContractMergeContext(eventId, origin);
  const body = fillMergeFields(template.body, ctx);
  const db = createAdminClient();
  const snapshot = (await invoiceMergeFields(db, eventId)).snapshot ?? null;
  let { data, error } = await db
    .from("contracts")
    .insert({ event_id: eventId, template_id: templateId, status: "draft", title: template.title, body, invoice_snapshot: snapshot })
    .select()
    .single();
  // Before migration 0086 there's no invoice_snapshot column.
  if (error && /invoice_snapshot/.test(error.message ?? "")) ({ data, error } = await db.from("contracts").insert({ event_id: eventId, template_id: templateId, status: "draft", title: template.title, body }).select().single());
  if (error) throw error;
  await syncEventContractStatus(eventId);
  return data as ContractRow;
}

/** Uploading a file has always meant "send it" in this app (no separate draft step for an already-final document). */
export async function createFileContract(eventId: string, input: { fileUrl: string; fileName: string }) {
  await supersedePendingContracts(eventId);
  const db = createAdminClient();
  const { data, error } = await db
    .from("contracts")
    .insert({
      event_id: eventId,
      status: "sent",
      title: input.fileName,
      file_url: input.fileUrl,
      file_name: input.fileName,
      sent_at: new Date().toISOString()
    })
    .select()
    .single();
  if (error) throw error;
  await syncEventContractStatus(eventId);
  return data as ContractRow;
}

export async function updateDraftBody(id: string, body: string) {
  const db = createAdminClient();
  const { data, error } = await db
    .from("contracts")
    .update({ body, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "draft")
    .select()
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Only a draft contract's text can be edited");
  return data as ContractRow;
}

/**
 * A contract's price comes from events.quoted_amount/final_amount, typed
 * in freely at event creation — with zero connection to the Package
 * Builder. If that event has since had a package approved for payment
 * (events.package_selection_id, set by approveSelectionForPayment), those
 * two numbers should agree; if they don't, someone edited one without the
 * other and a client is about to sign a contract for the wrong amount.
 * Forced-confirmation, not a hard block — plenty of bookings never touch
 * the Package Builder at all, and that's a legitimate manual-pricing path.
 */
async function checkPriceAgainstPackageSelection(eventId: string): Promise<string | null> {
  const db = createAdminClient();
  const { data: event } = await db.from("events").select("quoted_amount, final_amount, package_selection_id").eq("id", eventId).maybeSingle();
  if (!event?.package_selection_id) return null;

  const { data: selection } = await db.from("event_package_selections").select("price_snapshot").eq("id", event.package_selection_id).maybeSingle();
  const snapshotTotalCents = (selection?.price_snapshot as { totalCents?: number } | null)?.totalCents;
  if (snapshotTotalCents == null) return null;

  const contractCents = Math.round(((event.final_amount ?? event.quoted_amount ?? 0) as number) * 100);
  if (contractCents === snapshotTotalCents) return null;

  return (
    `This event's approved package price is $${(snapshotTotalCents / 100).toFixed(2)}, but the contract is set to ` +
    `$${(contractCents / 100).toFixed(2)}.`
  );
}

/**
 * If SIGNWELL_API_KEY is configured, sending a contract creates a real
 * SignWell document (client signs via an email SignWell sends them
 * directly) instead of the portal's typed-name flow — the webhook at
 * /api/webhooks/signwell marks it signed once SignWell reports it
 * completed. Soft-unavailable (returns null) if the client has no email
 * on file or SignWell isn't configured, so the typed-name fallback still
 * works exactly as before for any event that can't use it.
 */
async function trySendViaSignWell(eventId: string, contractId: string, title: string, body: string | null) {
  const db = createAdminClient();
  const { data: event } = await db
    .from("events")
    .select("title, clients(first_name, last_name, company_name, email)")
    .eq("id", eventId)
    .maybeSingle();
  const clientsField = event?.clients as unknown;
  const client = (Array.isArray(clientsField) ? clientsField[0] : clientsField) as {
    first_name: string | null;
    last_name: string | null;
    company_name: string | null;
    email: string | null;
  } | null;
  if (!client?.email || !body) return;

  const signerName = client.company_name || [client.first_name, client.last_name].filter(Boolean).join(" ") || client.email;
  const htmlBody = `${body.replace(/\n/g, "<br>")}<br><br>${SIGNWELL_SIGNATURE_TAGS}`;

  const doc = await createSignWellDocument({
    name: title,
    subject: `Please sign: ${title}`,
    message: `Hi ${client.first_name || "there"}, please review and sign your contract for ${event?.title ?? "your event"}.`,
    htmlBody,
    signerName,
    signerEmail: client.email
  });
  if (!doc) return;

  await db.from("contracts").update({ esign_document_id: doc.id, esign_status: "sent" }).eq("id", contractId);
}

export async function sendContract(id: string, force = false) {
  const db = createAdminClient();
  const { data: existing } = await db.from("contracts").select("*").eq("id", id).maybeSingle();
  if (!existing || existing.status !== "draft") throw new Error("Only a draft contract can be sent");
  const stale = await agreementOutOfDate(existing as ContractRow & { invoice_snapshot?: InvoiceSnapshot | null });
  if (stale) throw new Error(stale);

  if (!force) {
    const mismatch = await checkPriceAgainstPackageSelection(existing.event_id);
    if (mismatch) {
      const err = new Error(mismatch) as Error & { requiresForce?: boolean };
      err.requiresForce = true;
      throw err;
    }
  }

  const { data, error } = await db
    .from("contracts")
    .update({ status: "sent", sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;

  await recordIssuedTerms(existing.event_id, id);
  // The invoice is issued with the agreement: its lines, total and deposit are now fixed.
  await issueInvoice(db, existing.event_id, id).catch((err) => console.error("issue invoice failed", existing.event_id, err));

  try {
    // Test projects sign in the portal only (SignWell would email the fictional signer).
    const { isTestEvent } = await import("@/lib/test-projects");
    if (!(await isTestEvent(db, existing.event_id))) await trySendViaSignWell(existing.event_id, id, existing.title, existing.body);
  } catch (err) {
    // A SignWell failure shouldn't block the contract from being marked
    // sent — staff still see it in Contracts and can retry/investigate;
    // logged so a misconfigured key doesn't fail silently.
    console.error("SignWell send failed for contract", id, err);
  }

  await syncEventContractStatus(existing.event_id);
  return data as ContractRow;
}

/**
 * Freezes what this quote was issued with (price, retainer, package, date and
 * venue) so a revised quote never rewrites earlier terms, and marks earlier
 * issued quotes on the project as replaced by this one. Needs migration 0078;
 * does nothing before it.
 */
export async function recordIssuedTerms(eventId: string, contractId: string) {
  const db = createAdminClient();
  try {
    const { data: ev } = await db
      .from("events")
      .select("quoted_amount, final_amount, deposit_amount, package_snapshot, starts_at, ends_at, timezone, expected_guests, venues(name)")
      .eq("id", eventId)
      .maybeSingle();
    if (!ev) return;
    const snap = ev.package_snapshot as { name?: string; price?: number | null; pricing_type?: string; hours?: number | null } | null;
    const venue = (Array.isArray(ev.venues) ? ev.venues[0] : ev.venues) as { name?: string } | null;
    const { error } = await db
      .from("contracts")
      .update({
        issued_amount: ev.final_amount ?? ev.quoted_amount ?? null,
        issued_deposit: ev.deposit_amount ?? null,
        issued_package: snap ? { name: snap.name ?? null, price: snap.price ?? null, pricing_type: snap.pricing_type ?? null, hours: snap.hours ?? null } : null,
        issued_event: { starts_at: ev.starts_at, ends_at: ev.ends_at, timezone: ev.timezone, venue: venue?.name ?? null, guests: ev.expected_guests ?? null }
      })
      .eq("id", contractId)
      .is("issued_event", null);
    if (error) return; // migration 0078 not run yet
    await db
      .from("contracts")
      .update({ replaced_by: contractId })
      .eq("event_id", eventId)
      .neq("id", contractId)
      .not("sent_at", "is", null)
      .is("replaced_by", null);
  } catch {
    // terms snapshot is best-effort
  }
}

export async function voidContract(id: string, reason?: string) {
  const db = createAdminClient();
  const { data: existing } = await db.from("contracts").select("event_id, status").eq("id", id).maybeSingle();
  if (!existing || existing.status === "signed" || existing.status === "void") {
    throw new Error("This contract can't be voided");
  }

  const { data, error } = await db
    .from("contracts")
    .update({ status: "void", voided_at: new Date().toISOString(), void_reason: reason ?? null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  await reopenInvoice(db, existing.event_id).catch(() => {});
  await syncEventContractStatus(existing.event_id);
  return data as ContractRow;
}

/**
 * Client-portal signing — no real e-signature service configured (no
 * HelloSign account), so the audit trail is typed name + capture IP/user
 * agent/timestamp rather than a drawn signature. Only the current sent,
 * unsigned contract for this event (owned by this client) can be signed.
 */
export async function signContractForClient(
  clientId: string,
  eventId: string,
  input: { fullName: string; ip: string | null; userAgent: string | null }
) {
  const db = createAdminClient();
  const { data: event } = await db.from("events").select("id").eq("id", eventId).eq("client_id", clientId).maybeSingle();
  if (!event) return null;

  const { data: pending } = await db.from("contracts").select("esign_document_id").eq("event_id", eventId).eq("status", "sent").maybeSingle();
  if (pending?.esign_document_id) return null; // this contract is signed through SignWell, not the typed-name flow

  const { data, error } = await db
    .from("contracts")
    .update({
      status: "signed",
      signed_at: new Date().toISOString(),
      signed_by_name: input.fullName,
      signed_ip: input.ip,
      signed_user_agent: input.userAgent,
      updated_at: new Date().toISOString()
    })
    .eq("event_id", eventId)
    .eq("status", "sent")
    .select()
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  await syncEventContractStatus(eventId);
  return data as ContractRow;
}
