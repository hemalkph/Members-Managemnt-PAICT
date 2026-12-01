/** "PAICT-receipt-PS-2026-10-014.png"; anything but letters, digits and "-" becomes "-". Browser-safe. */
export function receiptFileName(payslipNo: string): string {
  return `PAICT-receipt-${payslipNo.replace(/[^A-Za-z0-9-]/g, "-")}.png`;
}
