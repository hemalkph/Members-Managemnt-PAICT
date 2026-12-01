import type { Metadata } from "next";
import { PAYSLIP_ORGANISATION } from "@/lib/core/config";
import { loadReceipt } from "./receipt-lines";
import { ReceiptPaper } from "./receipt-paper";

// Never reads the database, so the preview never shows a name or amount.
export const metadata: Metadata = {
  title: "Salary receipt",
  description: PAYSLIP_ORGANISATION,
  robots: { index: false, follow: false },
};

export default async function ReceiptPage({ params }: PageProps<"/receipt/[token]">) {
  const { token } = await params;
  return <ReceiptPaper token={token} organisation={PAYSLIP_ORGANISATION} receipt={await loadReceipt(token)} />;
}
