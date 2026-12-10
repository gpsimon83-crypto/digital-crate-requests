import { describe, expect, it } from "vitest";
import { composeTemplatesFor } from "@/lib/compose-templates";
import { fillMergeFields } from "@/lib/merge-fields";

type Row = Record<string, unknown>;
function db(tables: Record<string, Row[]>, missingCol = false) {
  return {
    from: (t: string) => {
      const rows = tables[t] ?? [];
      let cols = "";
      const filters: ((r: Row) => boolean)[] = [];
      const self = {
        select: (c: string) => ((cols = c), self),
        eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), self),
        is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), self),
        in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), self),
        order: () => self,
        then: (res: (v: unknown) => unknown) =>
          Promise.resolve(missingCol && cols.includes("dj_can_use") ? { data: null, error: { message: "column dj_can_use does not exist" } } : { data: rows.filter((r) => filters.every((f) => f(r))), error: null }).then(res)
      };
      return self;
    }
  } as never;
}

const design = (id: string, name: string, audience: string, dj: boolean) => ({
  id, name, audience, dj_can_use: dj, archived_at: null, subject: "Hi {{first_name}}", preheader: "", theme: "dark",
  blocks: [{ id: "h", type: "heading", text: "Your event", size: "lg", align: "left" }, { id: "t", type: "text", text: "See you at {{venue_name}}", align: "left" }, { id: "b", type: "button", label: "Open portal", url: "{{portal_link}}", align: "left", style: "solid" }]
});
const tables = {
  comm_email_designs: [design("d1", "Welcome", "client", false), design("d2", "Thank you", "client", true), design("d3", "DJ news", "dj", true)],
  library_items: [
    { id: "l1", category: "email_template", title: "Follow up", subject: "Following up", body: "Hi", dj_can_use: true },
    { id: "l2", category: "email_template", title: "Office only", subject: "x", body: "y", dj_can_use: false }
  ]
};

describe("compose templates", () => {
  it("admins get ready-made, every client Communications template, and the Library", async () => {
    const t = await composeTemplatesFor(db(tables), true);
    expect(t.map((x) => x.title)).toEqual(["Portal Access: Sign In to Your Portal", "Portal Invite: Your Package Options", "Welcome", "Thank you", "Follow up", "Office only"]);
  });
  it("DJs only get what an admin allowed", async () => {
    const t = await composeTemplatesFor(db(tables), false);
    expect(t.map((x) => x.title)).toEqual(["Portal Access: Sign In to Your Portal", "Portal Invite: Your Package Options", "Thank you", "Follow up"]);
  });
  it("Communications fill-ins become the project's client details", async () => {
    const t = (await composeTemplatesFor(db(tables), true)).find((x) => x.title === "Welcome")!;
    const ctx = { clientFirstName: "Katie", venueName: "Ozaukee High School", portalLink: "https://x/portal/events/e1" };
    expect(fillMergeFields(t.subject, ctx)).toBe("Hi Katie");
    expect(fillMergeFields(t.body, ctx)).toBe("Your event\n\nSee you at Ozaukee High School\n\nOpen portal: https://x/portal/events/e1");
  });
  it("before migration 0077: admins still see them all, DJs see no Communications templates", async () => {
    expect((await composeTemplatesFor(db(tables, true), true)).length).toBe(6);
    const before = { ...tables, library_items: tables.library_items.map(({ dj_can_use: _d, ...r }) => r) };
    expect((await composeTemplatesFor(db(before, true), false)).map((x) => x.title)).toEqual(["Portal Access: Sign In to Your Portal", "Portal Invite: Your Package Options", "Follow up", "Office only"]);
  });
});
