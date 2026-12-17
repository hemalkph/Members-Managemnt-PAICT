"use server";

import type { ActionResult } from "@/lib/core/action-result";
import { getActionContext } from "@/lib/auth";
import { todayISO } from "@/lib/core/month";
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
