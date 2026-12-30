import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { staffSessionMeetsMfa } from "@/lib/security/mfa";
import { accountRole } from "@/lib/roles";

/** The Monthly DJ Schedule is for the owner only (for now). Other staff and DJs can't open it. */
export async function requireScheduleOwner(what = "the Monthly DJ Schedule"): Promise<{ userId: string; label: string } | NextResponse> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || accountRole(user) !== "owner") return NextResponse.json({ error: `Only the owner can use ${what}.` }, { status: 403 });
  if (!(await staffSessionMeetsMfa(supabase))) return NextResponse.json({ error: "Two-factor verification required", mfa: true }, { status: 403 });
  return { userId: user.id, label: `crm:${user.email ?? user.id}` };
}

export function validMonth(m: unknown): m is string {
  return typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
}

/** Emails of CRM logins, for suggesting which members-area account is which DJ (staff still confirm). */
export async function authEmails(db: { auth: { admin: { listUsers: (o: { page: number; perPage: number }) => Promise<{ data: { users: { id: string; email?: string | null }[] } | null }> } } }) {
  const map = new Map<string, string>();
  for (let page = 1; page <= 10; page++) {
    const { data } = await db.auth.admin.listUsers({ page, perPage: 200 });
    const users = data?.users ?? [];
    for (const u of users) if (u.email) map.set(u.id, u.email.toLowerCase());
    if (users.length < 200) break;
  }
  return map;
}
