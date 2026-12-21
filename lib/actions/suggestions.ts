"use server";

import { z } from "zod";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { firstError } from "@/lib/core/validation";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import { rankCandidates, type Suggestion } from "@/lib/team/suggestions";

/** Ranked people for a window, loaded when a picker opens. Leave reasons are never part of it. */
export async function suggestAssigneesAction(input: {
  from: string;
  to: string;
  roleId: string | null;
  stage: string | null;
}): Promise<ActionResult<{ suggestions: Suggestion[] }>> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z
    .object({
      from: z.string().datetime({ offset: true }),
      to: z.string().datetime({ offset: true }),
      roleId: z.string().uuid().nullable(),
      stage: z.string().max(40).nullable(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { data, error } = await ctx.supabase.rpc("assignee_load", {
    p_from: v.from,
    // At least an hour and at most two months, whatever dates the dialog holds.
    p_to: new Date(
      Math.min(Math.max(Date.parse(v.to), Date.parse(v.from) + 3_600_000), Date.parse(v.from) + 60 * 86_400_000),
    ).toISOString(),
    p_role: v.roleId,
    p_stage: v.stage,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  const suggestions = rankCandidates(
    (data ?? []).map((r) => ({
      id: r.user_id,
      name: r.name,
      active: true,
      hasRole: r.has_role,
      dueWork: r.due_work,
      clash: r.clash,
      away: r.away,
      samples: r.samples,
      medianHours: r.median_hours === null ? null : Number(r.median_hours),
    })),
  );
  return { ok: true, data: { suggestions } };
}
