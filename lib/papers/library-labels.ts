// Paper library labels: who is told when a paper reaches the library, and the
// WhatsApp message they get. The limits match public.save_library_label.
import { z } from "zod";
import { uuid } from "@/lib/core/validation";

export type LibraryPlaceholder = "first_name" | "name" | "paper" | "files" | "link";

export const LIBRARY_PLACEHOLDERS: { key: LibraryPlaceholder; token: string; label: string; example: string }[] = [
  { key: "first_name", token: "{first_name}", label: "First name", example: "Nimal" },
  { key: "name", token: "{name}", label: "Full name", example: "Nimal Perera" },
  { key: "paper", token: "{paper}", label: "Paper", example: "Paper 12 – MCQ" },
  { key: "files", token: "{files}", label: "Files", example: "Sinhala, English" },
  { key: "link", token: "{link}", label: "Library link", example: "https://…/library?q=Paper%2012" },
];

export const LIBRARY_EXAMPLE_VARS = Object.fromEntries(LIBRARY_PLACEHOLDERS.map((p) => [p.key, p.example])) as Record<
  LibraryPlaceholder,
  string
>;

/** Fills the placeholders in one pass, so values (titles, names) are inserted as written. */
export function renderLibraryMessage(template: string, vars: Record<LibraryPlaceholder, string>): string {
  return template.replace(/\{(first_name|name|paper|files|link)\}/g, (_, key: LibraryPlaceholder) => vars[key]);
}

export const libraryLabelSchema = z.object({
  id: uuid.nullable(),
  name: z.string().trim().min(1, "Give the label a name (up to 40 characters).").max(40, "Give the label a name (up to 40 characters)."),
  message: z.string().trim().min(1, "Write a message (up to 1000 characters).").max(1000, "Write a message (up to 1000 characters)."),
  notice: z
    .string()
    .trim()
    .max(300, "Keep the notice to 300 characters.")
    .transform((v) => v || null),
  roles: z.array(uuid),
});

export type LibraryLabelInput = z.input<typeof libraryLabelSchema>;

export type LabelContact = { userId: string; name: string; number: string | null };
export type LabelWithMembers = { id: string; name: string; message: string; members: LabelContact[] };

/** Each label's members: active people holding any of its roles, once each, by name. */
export function labelMembers(
  labels: { id: string; name: string; message: string; roleIds: string[] }[],
  holders: { userId: string; roleId: string; name: string; number: string | null; active: boolean }[],
): LabelWithMembers[] {
  return labels.map(({ id, name, message, roleIds }) => {
    const members = new Map<string, LabelContact>();
    for (const h of holders) {
      if (h.active && roleIds.includes(h.roleId) && !members.has(h.userId)) {
        members.set(h.userId, { userId: h.userId, name: h.name, number: h.number });
      }
    }
    return { id, name, message, members: [...members.values()].sort((a, b) => a.name.localeCompare(b.name)) };
  });
}
