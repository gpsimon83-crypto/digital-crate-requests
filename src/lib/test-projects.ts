import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Test projects (migration 0078): an event flagged is_test, with fictional
 * school, contacts and DJ. They live on the real CRM so real screens can be
 * exercised, but never send email or texts, run automations, sync to Google
 * Calendar, block a real DJ, take real payments, or count in reports.
 */

let ready: boolean | null = null;
/** Whether migration 0078 has been run (checked once per server process). */
export async function testColumnsReady(db: SupabaseClient): Promise<boolean> {
  if (ready !== null) return ready;
  const { error } = await db.from("events").select("is_test").limit(1);
  ready = !error;
  return ready;
}

/** Whether this event is a test project. Never throws (false if unknown). */
export async function isTestEvent(db: SupabaseClient, eventId: string): Promise<boolean> {
  try {
    if (!(await testColumnsReady(db))) return false;
    const { data } = await db.from("events").select("is_test").eq("id", eventId).maybeSingle();
    return !!(data as { is_test?: boolean } | null)?.is_test;
  } catch {
    return false;
  }
}

/** Add "real projects only" to an events query, once the column exists. */
export async function realOnly<Q>(db: SupabaseClient, q: Q, column = "is_test"): Promise<Q> {
  return (await testColumnsReady(db)) ? (q as unknown as { eq: (c: string, v: unknown) => Q }).eq(column, false) : q;
}

export const TEST_LABEL = "TEST";
export const TEST_NOTE = "Test project: nothing here emails, texts, charges cards, syncs to Google Calendar or counts in reports.";
