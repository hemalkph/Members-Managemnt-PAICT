import { describe, expect, test } from "vitest";
import { contactLinks } from "@/lib/al-results/contact";

describe("contactLinks", () => {
  test("a phone and a WhatsApp number each open their own app", () => {
    const l = contactLinks({ mobile: "94771234567", whatsapp: "94707654321" });
    expect(l.call).toEqual({ href: "tel:+94771234567", text: "+94 77 123 4567" });
    expect(l.whatsapp?.href).toContain("phone=94707654321");
    expect(l.whatsapp?.text).toBe("+94 70 765 4321");
  });
  test("one number serves both", () => {
    expect(contactLinks({ mobile: "0771234567", whatsapp: "" }).whatsapp?.href).toContain("phone=94771234567");
    expect(contactLinks({ mobile: "", whatsapp: "94707654321" }).call?.href).toBe("tel:+94707654321");
  });
  test("an odd number can be dialled but gets no WhatsApp link", () => {
    expect(contactLinks({ mobile: "12345", whatsapp: "" })).toEqual({ call: { href: "tel:12345", text: "12345" }, whatsapp: null });
  });
  test("no numbers, no links", () => {
    expect(contactLinks({ mobile: "", whatsapp: "" })).toEqual({ call: null, whatsapp: null });
  });
});
