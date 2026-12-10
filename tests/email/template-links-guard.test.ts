/**
 * Guard: no template may ever show a web address, link markup or an unfilled
 * {{fill-in}} to the person reading the email. Runs every template we ship
 * (ready-made, Library templates seeded by migrations, Communications
 * starters) through the same steps a real send uses, filled the way each
 * screen fills them (admin, DJ page, automations: some have no sign-up or
 * package link of their own). Add new templates here.
 */
import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { BUILTIN_EMAIL_TEMPLATES } from "@/lib/builtin-email-templates";
import { fillMergeFields, type MergeContext } from "@/lib/merge-fields";
import { emailHtmlFromText } from "@/lib/email-links";
import { renderEmailHtml } from "@/lib/comm/render";
import { STARTER_DESIGNS } from "@/lib/comm/starters";
import { designToText } from "@/lib/compose-templates";
import { SAMPLE_MERGE_VALUES } from "@/lib/comm/blocks";

const O = "https://www.cratesdjs.com";
const base: MergeContext = { clientFirstName: "Avery", clientFullName: "Avery Advisor", eventType: "School Dance", eventDate: "Saturday, February 6, 2027", eventTime: "7:00 PM", venueName: "Sample High School", djName: "Sample DJ", portalLink: `${O}/portal/events/e1`, reviewLink: "https://g.page/r/digital-crate-djs/review", schedulerLink: `${O}/schedule`, balanceDue: "$750" };
const CONTEXTS: Record<string, MergeContext> = {
  "admin project": { ...base, packageLink: `${O}/portal/events/e1?tab=billing`, signupLink: `${O}/portal/signup` },
  "DJ project page / contracts / automations (no sign-up or package link given)": base,
  "nothing known yet": {}
};

/** What a reader sees: link text kept, tags and their attributes (hrefs) dropped. */
const visible = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<a [^>]*>([\s\S]*?)<\/a>/g, "$1").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&");

function expectClean(text: string, where: string) {
  expect(text, `${where}: a web address is showing`).not.toMatch(/https?:\/\/|www\.[a-z]/i);
  expect(text, `${where}: link markup is showing`).not.toMatch(/\]\(/);
  expect(text, `${where}: an unfilled fill-in is showing`).not.toMatch(/\{\{\s*[a-z_]+\s*\}\}/);
}

/** Library email templates seeded by migrations (title, subject, body). */
function seededLibraryTemplates(): { title: string; subject: string; body: string }[] {
  const dir = path.join(process.cwd(), "supabase/migrations");
  const out: { title: string; subject: string; body: string }[] = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql"))) {
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    const re = /insert into library_items \(title, category, subject, body\)\s*select\s*'((?:[^']|'')*)',\s*'email_template',\s*'((?:[^']|'')*)',\s*E'((?:[^'\\]|''|\\.)*)'/g;
    for (const m of sql.matchAll(re)) {
      const un = (s: string) => s.replace(/''/g, "'");
      out.push({ title: un(m[1]), subject: un(m[2]), body: un(m[3]).replace(/\\n/g, "\n").replace(/\\"/g, '"') });
    }
  }
  return out;
}

describe("no template shows a web address, link markup or a blank fill-in", () => {
  const library = seededLibraryTemplates();
  it("finds the seeded Library templates", () => {
    expect(library.map((t) => t.title)).toEqual(expect.arrayContaining(["Post-Event Review Request", "Portal Invite: Your Package Options"]));
  });

  for (const [ctxName, ctx] of Object.entries(CONTEXTS)) {
    for (const t of [...BUILTIN_EMAIL_TEMPLATES, ...library]) {
      it(`${t.title} — ${ctxName}`, () => {
        expectClean(fillMergeFields(t.subject, ctx), `${t.title} subject`);
        expectClean(visible(emailHtmlFromText(fillMergeFields(t.body, ctx))), `${t.title} body`);
      });
    }
    // Only Client and Personal Communications templates are offered in project emails.
    for (const d of STARTER_DESIGNS.filter((x) => x.audience === "client" || x.audience === "personal")) {
      it(`Communications "${d.name}" picked in a project — ${ctxName}`, () => {
        expectClean(visible(emailHtmlFromText(fillMergeFields(designToText(d), ctx))), d.name);
      });
    }
  }

  for (const d of STARTER_DESIGNS) {
    it(`Communications "${d.name}" sent from Communications`, () => {
      const html = renderEmailHtml(d, SAMPLE_MERGE_VALUES, { baseUrl: O });
      const body = html.slice(html.indexOf("<body"));
      expectClean(visible(body), d.name);
    });
  }
});
