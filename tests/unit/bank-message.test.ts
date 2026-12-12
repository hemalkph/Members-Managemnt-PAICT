import { describe, expect, test } from "vitest";
import { payeeBankText, payeesBankText, type PayeeBank } from "@/lib/payments/bank-message";

const minupama: PayeeBank = {
  name: "Minupama Perera",
  total: 12500,
  bank: { bank_name: "Commercial Bank", branch: "Maharagama", account_holder: "M. Perera", account_number: "0080123456" },
};
const kasun: PayeeBank = {
  name: "Kasun Silva",
  total: 8000.5,
  bank: { bank_name: "BOC", branch: "Nugegoda", account_holder: "K. Silva", account_number: "77001234" },
};
const nimal: PayeeBank = { name: "Nimal Fernando", total: 5000, bank: null };

describe("bank details message", () => {
  test("one member, with leading zeros kept", () => {
    expect(payeeBankText(minupama)).toBe(
      [
        "Minupama Perera",
        "Bank: Commercial Bank, Maharagama",
        "Account holder: M. Perera",
        "Account no: 0080123456",
        "Amount: Rs. 12,500.00",
      ].join("\n"),
    );
  });

  test("no bank details gives null", () => {
    expect(payeeBankText(nimal)).toBeNull();
  });

  test("list numbers each member, totals only those listed, names the missing", () => {
    const { text, count, missing } = payeesBankText([minupama, nimal, kasun], "December 2026");
    expect(count).toBe(2);
    expect(missing).toEqual(["Nimal Fernando"]);
    const blocks = text.split("\n\n");
    expect(blocks[0]).toBe("December 2026 · 2 to pay · Rs. 20,500.50");
    expect(blocks[1].startsWith("1. Minupama Perera\n")).toBe(true);
    expect(blocks[2].startsWith("2. Kasun Silva\n")).toBe(true);
    expect(blocks[3]).toBe("No bank details yet: Nimal Fernando");
  });
});
