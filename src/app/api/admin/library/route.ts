import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { requireStaffOrDj } from "@/lib/require-staff-or-dj";
import { createAdminClient } from "@/lib/supabase/admin";
import { listLibraryItems, createTextTemplate, createFileItem, type LibraryCategory } from "@/lib/data/library";
import { errorMessage } from "@/lib/error-message";

const BUCKET = "library-files";
const CATEGORIES = ["email_template", "contract", "brochure", "contract_template"] as const;
const FILE_CATEGORIES = ["contract", "brochure"] as const;
const TEXT_CATEGORIES = ["email_template", "contract_template"] as const;

// Staff and DJs can read the Library (they need email templates to compose
// from); clients and school/venue logins can't. Only admin/staff can create,
// edit, or delete entries.
export async function GET(req: NextRequest) {
  const denied = await requireStaffOrDj();
  if (denied) return denied;

  const category = req.nextUrl.searchParams.get("category") as LibraryCategory | null;
  if (category && !CATEGORIES.includes(category)) {
    return NextResponse.json({ error: "Invalid category" }, { status: 400 });
  }

  try {
    const items = await listLibraryItems(category ?? undefined);
    return NextResponse.json({ items });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const contentType = req.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const category = String(form.get("category") ?? "");
      const title = String(form.get("title") ?? "").trim();
      const description = String(form.get("description") ?? "").trim();
      const file = form.get("file");

      if (!(FILE_CATEGORIES as readonly string[]).includes(category)) {
        return NextResponse.json({ error: "Invalid category for a file upload" }, { status: 400 });
      }
      if (!title) return NextResponse.json({ error: "Title is required" }, { status: 400 });
      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json({ error: "A file is required" }, { status: 400 });
      }

      const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "pdf";
      const path = `${category}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const buffer = Buffer.from(await file.arrayBuffer());

      const db = createAdminClient();
      const { error: uploadError } = await db.storage.from(BUCKET).upload(path, buffer, { contentType: file.type || "application/octet-stream" });
      if (uploadError) throw uploadError;

      const { data: pub } = db.storage.from(BUCKET).getPublicUrl(path);

      const item = await createFileItem({
        category: category as Exclude<LibraryCategory, "email_template">,
        title,
        description: description || undefined,
        fileUrl: pub.publicUrl,
        fileName: file.name
      });

      return NextResponse.json({ item });
    }

    const body = await req.json();
    const { category, title, description, subject, body: templateBody } = body as {
      category?: LibraryCategory;
      title?: string;
      description?: string;
      subject?: string;
      body?: string;
    };

    if (!category || !(TEXT_CATEGORIES as readonly string[]).includes(category)) {
      return NextResponse.json({ error: "Invalid category" }, { status: 400 });
    }
    if (!title?.trim() || !templateBody?.trim()) {
      return NextResponse.json({ error: "Title and body are required" }, { status: 400 });
    }
    if (category === "email_template" && !subject?.trim()) {
      return NextResponse.json({ error: "Subject is required for an email template" }, { status: 400 });
    }

    const item = await createTextTemplate({
      category: category as "email_template" | "contract_template",
      title: title.trim(),
      description: description?.trim(),
      subject: subject?.trim(),
      body: templateBody.trim()
    });
    return NextResponse.json({ item });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
