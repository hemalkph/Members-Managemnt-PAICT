// Messages between A/L Results and the doenets.lk helper userscript.
// The helper runs inside our page too, so both sides talk with window.postMessage on the
// same window; anything that doesn't match these shapes is ignored.

import { parseDoenetsText } from "@/lib/al-results/parse-doenets";

export const HELPER_VERSION = "1.0.5";
export const HELPER_SOURCE = "paict-doenets-helper";
export const APP_SOURCE = "paict-app";
export const HELPER_INSTALL_PATH = "/al-results/helper.user.js";
/** Longest result text accepted from the helper. */
export const HELPER_TEXT_MAX = 20_000;

export type HelperJob = { jobId: string; nic: string; year: number };

export type HelperMessage =
  | { type: "state"; version: string; tabOpen: boolean }
  | { type: "result"; jobId: string; text: string }
  | { type: "notice"; jobId: string; text: string };

const NIC_RE = /^(\d{12}|\d{9}[VX])$/;

/** The NIC in the form doenets.lk takes, or null when it isn't a NIC. */
export function helperNic(nic: string | null | undefined): string | null {
  const clean = (nic ?? "").replace(/\s+/g, "").toUpperCase();
  return NIC_RE.test(clean) ? clean : null;
}

/** A message from the helper, or null for anything else posted on the page. */
export function readHelperMessage(data: unknown): HelperMessage | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.source !== HELPER_SOURCE) return null;

  if (d.type === "state") {
    if (typeof d.version !== "string" || d.version.length > 20 || typeof d.tabOpen !== "boolean") return null;
    return { type: "state", version: d.version, tabOpen: d.tabOpen };
  }
  if (d.type === "result" || d.type === "notice") {
    if (typeof d.jobId !== "string" || d.jobId.length > 64 || typeof d.text !== "string") return null;
    const text = d.text.slice(0, d.type === "notice" ? 300 : HELPER_TEXT_MAX);
    return { type: d.type, jobId: d.jobId, text };
  }
  return null;
}

/** True when the installed helper is older than this app expects. */
export function helperNeedsUpdate(installed: string | null): boolean {
  if (!installed) return false;
  const parts = (v: string) => v.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const a = parts(installed);
  const b = parts(HELPER_VERSION);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  }
  return false;
}

/**
 * Why a result from the doenets.lk tab can't be used for this student, or null when it can.
 * Unlike a paste, a result whose NIC isn't the student's is refused outright, so a member
 * can't save another student's result by missing a warning.
 */
export function helperResultProblem(text: string, studentNic: string | null): string | null {
  const expected = helperNic(studentNic);
  const found = helperNic(parseDoenetsText(text).nic);
  if (!found) return "The doenets.lk result has no NIC, so it wasn't filled in. Copy and paste it instead.";
  if (found !== expected) {
    return `This doenets.lk result is for NIC ${found}, not ${expected ?? "this student"}, so nothing was filled in.`;
  }
  return null;
}
