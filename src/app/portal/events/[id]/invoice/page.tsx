"use client";

import { use as usePromise } from "react";
import { PrintableInvoice } from "@/components/invoices/printable-invoice";

/** The client's invoice, ready to print or save as a PDF. */
export default function PortalInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = usePromise(params);
  return <PrintableInvoice source={`/api/portal/events/${id}/invoice`} />;
}
