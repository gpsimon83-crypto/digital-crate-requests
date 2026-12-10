import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

let user: { id: string; app_metadata?: Record<string, unknown> } | null = null;
const djLogins = new Set(["u-dj"]);
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }) }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => {
      let id = "";
      const self = { select: () => self, eq: (_k: string, v: string) => ((id = v), self), maybeSingle: async () => ({ data: djLogins.has(id) ? { id: "dj1" } : null, error: null }) };
      return self;
    }
  })
}));
vi.mock("@/lib/data/library", () => ({ listLibraryItems: async () => [{ id: "t1", title: "Template" }], createTextTemplate: async () => ({}), createFileItem: async () => ({}) }));

const { GET } = await import("@/app/api/admin/library/route");
const get = () => GET(new NextRequest("https://www.cratesdjs.com/api/admin/library?category=email_template"));

describe("email templates are for admins and DJs only", () => {
  beforeEach(() => (user = null));
  it("admins and staff", async () => {
    user = { id: "u-admin", app_metadata: { role: "admin" } };
    expect((await get()).status).toBe(200);
  });
  it("DJs", async () => {
    user = { id: "u-dj", app_metadata: {} };
    expect((await get()).status).toBe(200);
  });
  it("not clients", async () => {
    user = { id: "u-client", app_metadata: {} };
    expect((await get()).status).toBe(403);
  });
  it("not school or venue logins", async () => {
    user = { id: "u-dj", app_metadata: { role: "venue" } };
    expect((await get()).status).toBe(403);
  });
  it("not signed out visitors", async () => {
    expect((await get()).status).toBe(401);
  });
});
