"use server";

import type { ActionResult } from "@/lib/core/action-result";
import { getActionContext } from "@/lib/auth";
import { todayISO } from "@/lib/core/month";
import { getBriefing, type Briefing } from "@/lib/operations/briefing";
import { getOperation } from "@/lib/operations/queries";
import { isOperationKey, type OperationGroup } from "@/lib/operations/summary";

/**
 * Overview's live refresh for one group, checked against the caller's access as it is now.
 * A null group means the access was taken away, so the page drops what it showed.
 */
export async function refreshOperationAction(key: string): Promise<ActionResult<OperationGroup | null>> {
  if (!isOperationKey(key)) return { ok: false, error: "Unknown group." };
  const ctx = await getActionContext({ page: "overview" });
  if (!ctx) return { ok: true, message: "", data: null };
  const group = await getOperation(ctx.supabase, ctx.profile, key, todayISO());
  return { ok: true, message: "", data: group };
}

/** Read the briefing again, for today and with the caller's access as it is now. */
export async function refreshBriefingAction(): Promise<ActionResult<Briefing | null>> {
  const ctx = await getActionContext({ page: "overview" });
  if (!ctx) return { ok: true, message: "", data: null };
  try {
    return { ok: true, message: "", data: await getBriefing(ctx.supabase, ctx.profile, todayISO()) };
  } catch {
    return { ok: false, error: "Could not refresh the briefing. Try again." };
  }
}
