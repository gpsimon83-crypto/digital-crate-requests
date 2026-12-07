import { NextRequest, NextResponse } from "next/server";
import { errorMessage } from "@/lib/error-message";
import { listClients, createClientRecord } from "@/lib/data/clients";
import { requireWork } from "@/lib/require-work";
import { phoneProblem } from "@/lib/phone";

export async function GET() {
  const denied = await requireWork();
  if (denied) return denied;

  try {
    const clients = await listClients();
    return NextResponse.json({ clients });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const denied = await requireWork();
  if (denied) return denied;

  const body = await req.json();
  const { companyName, firstName, lastName } = body;

  if (!companyName && !(firstName && lastName)) {
    return NextResponse.json(
      { error: "Provide either a company name or a first and last name" },
      { status: 400 }
    );
  }

  const badPhone = phoneProblem(body.phone);
  if (badPhone) return NextResponse.json({ error: badPhone }, { status: 400 });

  try {
    const client = await createClientRecord({ ...body, phone: String(body.phone).trim() });
    return NextResponse.json({ client });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
