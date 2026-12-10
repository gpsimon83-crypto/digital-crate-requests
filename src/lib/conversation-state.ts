import type { SupabaseClient } from "@supabase/supabase-js";

/** Who owes the next reply in a project's conversation, from its last message. */
export interface ConversationState {
  owes: "dcdjs" | "client" | null;
  lastAt: string | null;
  lastFrom: string | null;
  label: string;
}

export function conversationOwes(last: { direction: "inbound" | "outbound"; created_at: string; from_name: string | null } | null): ConversationState {
  if (!last) return { owes: null, lastAt: null, lastFrom: null, label: "No messages yet" };
  return last.direction === "inbound"
    ? { owes: "dcdjs", lastAt: last.created_at, lastFrom: last.from_name, label: "Waiting on Digital Crate DJs to reply" }
    : { owes: "client", lastAt: last.created_at, lastFrom: last.from_name, label: "Waiting on the client to reply" };
}

export async function conversationState(db: SupabaseClient, eventId: string): Promise<ConversationState> {
  try {
    const { data } = await db.from("email_messages").select("direction, created_at, from_name").eq("event_id", eventId).order("created_at", { ascending: false }).limit(1).maybeSingle();
    return conversationOwes((data as { direction: "inbound" | "outbound"; created_at: string; from_name: string | null } | null) ?? null);
  } catch {
    return conversationOwes(null);
  }
}
