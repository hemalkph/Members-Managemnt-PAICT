import { formatLKR } from "@/lib/core/format";

export type PreviewKind = "image" | "pdf" | "file";

/** How a file can be shown in the review panel, from its name. */
export function previewKind(fileName: string): PreviewKind {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) return "image";
  if (ext === "pdf") return "pdf";
  return "file";
}

/** Search box match on title, member or role; an empty search matches everything. */
export function matchesSearch(row: { title: string; memberName: string; roleName: string }, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return [row.title, row.memberName, row.roleName].some((v) => v.toLowerCase().includes(s));
}

/** The approve button's label; it names the new amount while the quantity is changed. */
export function approveLabel(quantity: number, unit: string, unitPrice: number, changed: boolean): string {
  return changed ? `Approve ${quantity} ${unit} · ${formatLKR(quantity * unitPrice)}` : "Approve";
}
