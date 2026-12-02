import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";
import { labelMembers, libraryLabelSchema, renderLibraryMessage } from "@/lib/papers/library-labels";

const vars = {
  first_name: "Nimal",
  name: "Nimal Perera",
  paper: "Paper 12 – MCQ",
  files: "Sinhala, English",
  link: "https://x.test/library?q=Paper%2012",
};

describe("renderLibraryMessage", () => {
  test("fills every placeholder", () => {
    expect(renderLibraryMessage("{first_name}|{name}|{paper}|{files}|{link}", vars)).toBe(
      "Nimal|Nimal Perera|Paper 12 – MCQ|Sinhala, English|https://x.test/library?q=Paper%2012",
    );
  });

  test("a placeholder used twice is filled both times", () => {
    expect(renderLibraryMessage("{first_name} and {first_name}", vars)).toBe("Nimal and Nimal");
  });

  test("unknown placeholders stay as they are", () => {
    expect(renderLibraryMessage("Hi {class}", vars)).toBe("Hi {class}");
  });

  test("an empty value leaves nothing", () => {
    expect(renderLibraryMessage("[{files}]", { ...vars, files: "" })).toBe("[]");
  });

  test("values are inserted literally and never filled again", () => {
    expect(renderLibraryMessage('"{paper}" for {first_name}', { ...vars, paper: "Paper $& {name}" })).toBe(
      '"Paper $& {name}" for Nimal',
    );
  });
});

describe("libraryLabelSchema", () => {
  const ok = { id: null, name: " Print ", message: "Hi", notice: "", roles: [randomUUID()] };

  test("trims the name and turns an empty notice into null", () => {
    const r = libraryLabelSchema.parse(ok);
    expect(r.name).toBe("Print");
    expect(r.notice).toBeNull();
  });

  test("limits", () => {
    expect(libraryLabelSchema.safeParse({ ...ok, name: "x".repeat(41) }).success).toBe(false);
    expect(libraryLabelSchema.safeParse({ ...ok, message: "x".repeat(1001) }).success).toBe(false);
    expect(libraryLabelSchema.safeParse({ ...ok, notice: "x".repeat(301) }).success).toBe(false);
    expect(libraryLabelSchema.safeParse({ ...ok, name: "  " }).success).toBe(false);
  });

  test("roles must be ids", () => {
    expect(libraryLabelSchema.safeParse({ ...ok, roles: ["print"] }).success).toBe(false);
  });
});

describe("labelMembers", () => {
  const labels = [
    { id: "b", name: "Print", message: "m1", roleIds: ["r1", "r2"] },
    { id: "a", name: "LMS", message: "m2", roleIds: ["r3"] },
    { id: "c", name: "Empty", message: "m3", roleIds: ["r9"] },
  ];
  const holder = (userId: string, roleId: string, name: string, active = true) => ({
    userId,
    roleId,
    name,
    number: "94771234567",
    active,
  });

  const result = labelMembers(labels, [
    holder("u1", "r1", "Zara"),
    holder("u1", "r2", "Zara"),
    holder("u2", "r2", "Amal"),
    holder("u3", "r1", "Sleeper", false),
    holder("u4", "r4", "Nobody's label"),
    holder("u5", "r3", "Kasun"),
  ]);

  test("keeps the label order", () => {
    expect(result.map((l) => l.id)).toEqual(["b", "a", "c"]);
  });

  test("one person with two of a label's roles appears once, sorted by name, inactive left out", () => {
    expect(result[0].members.map((m) => m.userId)).toEqual(["u2", "u1"]);
  });

  test("roles in no label appear nowhere, and a label with no holders is empty", () => {
    expect(result.flatMap((l) => l.members.map((m) => m.userId))).not.toContain("u4");
    expect(result[2].members).toEqual([]);
    expect(result[1].members).toEqual([{ userId: "u5", name: "Kasun", number: "94771234567" }]);
  });
});
