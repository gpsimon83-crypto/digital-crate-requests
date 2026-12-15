import type { Metadata } from "next";
import { StudentRequests } from "@/components/student/student-requests";

export const metadata: Metadata = {
  title: "Request a song · School dance",
  robots: { index: false, follow: false }
};

/** Student song requests for a school dance. A school QR link opens /dance?code=… with the code filled in. */
export default async function DancePage({ searchParams }: { searchParams: Promise<{ code?: string | string[]; demo?: string; preview?: string }> }) {
  const sp = await searchParams;
  const raw = Array.isArray(sp.code) ? sp.code[0] : sp.code;
  const code = raw && /^[A-Za-z0-9-]{3,40}$/.test(raw) ? raw.toUpperCase() : "";
  return <StudentRequests initialCode={code} demo={sp.demo === "1"} preview={sp.preview === "1" && !!code} />;
}
