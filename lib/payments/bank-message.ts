import { formatLKR } from "@/lib/core/format";

export type BankAccount = { bank_name: string; branch: string; account_holder: string; account_number: string };
export type PayeeBank = { name: string; total: number; bank: BankAccount | null };

/** One member's transfer details, ready to paste into WhatsApp. Null when they have no bank details. */
export function payeeBankText(p: PayeeBank): string | null {
  if (!p.bank) return null;
  return [
    p.name,
    `Bank: ${p.bank.bank_name}, ${p.bank.branch}`,
    `Account holder: ${p.bank.account_holder}`,
    `Account no: ${p.bank.account_number}`,
    `Amount: ${formatLKR(p.total)}`,
  ].join("\n");
}

/** Every payee in one numbered message, with anyone missing bank details named at the end. */
export function payeesBankText(payees: PayeeBank[], monthLabel: string): { text: string; count: number; missing: string[] } {
  const ready = payees.filter((p) => p.bank);
  const missing = payees.filter((p) => !p.bank).map((p) => p.name);
  const total = ready.reduce((sum, p) => sum + p.total, 0);
  const parts = [
    `${monthLabel} · ${ready.length} to pay · ${formatLKR(total)}`,
    ...ready.map((p, i) => `${i + 1}. ${payeeBankText(p)}`),
  ];
  if (missing.length > 0) parts.push(`No bank details yet: ${missing.join(", ")}`);
  return { text: parts.join("\n\n"), count: ready.length, missing };
}
