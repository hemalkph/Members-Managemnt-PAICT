import type { AccessLevel } from "@/lib/auth/page-access";

/**
 * Who someone is on A/L Results.
 * manager: edit access (Members page). viewer: view access. helper: added to a batch
 * from the page itself; they only claim students and add results.
 */
export type AlRole = "manager" | "viewer" | "helper";

/** Page access always wins over the helper list. */
export function alRoleFor(level: AccessLevel, isHelper: boolean): AlRole | null {
  if (level === "edit") return "manager";
  if (level === "view") return "viewer";
  return isHelper ? "helper" : null;
}
