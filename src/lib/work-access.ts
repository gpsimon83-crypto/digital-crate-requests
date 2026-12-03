/**
 * Work access: a DJ who also helps run the business (DJ Grand Master O)
 * can use the admin Work tabs (All Projects, Leads & Inquiries, Contacts
 * and Venue Portals) without being staff. They get full edit there but no
 * money: no invoices, payments, payouts, package prices, deposits or final
 * amounts. Deleting projects, contacts or venues stays with staff.
 *
 * The grant lives in the login's app_metadata (work_access: true), which
 * only the server can write (Admin → DJ Team → a DJ → Work access). It
 * never applies to client, venue or staff logins.
 *
 * No server-only imports here: the middleware and the sidebar use it too.
 */

export const WORK_ACCESS_FLAG = "work_access";

type Meta = { app_metadata?: Record<string, unknown> | null } | null | undefined;

/** True for a DJ login that has been given the Work tabs. */
export function hasWorkAccess(user: Meta): boolean {
  const m = user?.app_metadata;
  if (!m || m[WORK_ACCESS_FLAG] !== true) return false;
  const role = m.role;
  return role === undefined || role === null || role === "dj";
}

/** The admin pages a Work-access login may open. */
export function workPageAllowed(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/admin/security/two-factor" || p.startsWith("/admin/security/two-factor/")) return true; // two-factor setup
  if (/^\/admin\/events\/[^/]+\/invoice(\/|$)/.test(p)) return false; // money
  return ["/admin/events", "/admin/clients", "/admin/venues"].some((base) => p === base || p.startsWith(base + "/"));
}

/** Where a Work-access login lands when it opens an admin page it can't use. */
export const WORK_HOME = "/admin/events";

/** Sidebar links a Work-access login sees (matched against ADMIN_NAV_GROUPS hrefs). */
export const WORK_NAV_HREFS = ["/admin/events", "/admin/events?stage=inquiries", "/admin/clients", "/admin/venues"];
