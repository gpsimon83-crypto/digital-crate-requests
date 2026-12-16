"use client";

import { use as usePromise } from "react";
import { PrintableInvoice } from "@/components/invoices/printable-invoice";

/** Printable copy of the project's invoice (the same one the client sees). */
export default function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = usePromise(params);
  return <PrintableInvoice source={`/api/admin/events/${id}/invoice`} />;
}
