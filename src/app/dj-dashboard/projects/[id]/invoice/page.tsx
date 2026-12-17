"use client";

import { use as usePromise } from "react";
import { PrintableInvoice } from "@/components/invoices/printable-invoice";

/** The DJ's printable copy of the client's invoice. */
export default function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = usePromise(params);
  return <PrintableInvoice source={`/api/admin/events/${id}/invoice`} />;
}
