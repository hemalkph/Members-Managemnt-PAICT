"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import { ruleBodySchema, type RuleBody } from "@/lib/automation/rules";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { firstError, uuid } from "@/lib/core/validation";
import type { Database } from "@/lib/supabase/database.types";

export type PreviewRow = Database["public"]["Functions"]["preview_automation"]["Returns"][number];

const done = () => revalidatePath("/notifications");

/** What the rule would have done in the last seven days. Nothing is saved or sent. */
export async function previewRuleAction(input: RuleBody): Promise<ActionResult<PreviewRow[]>> {
  const ctx = await getActionContext({ mainAdmin: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = ruleBodySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data, error } = await ctx.supabase.rpc("preview_automation", {
    p_trigger: parsed.data.trigger,
    p_condition: parsed.data.condition,
    p_actions: parsed.data.actions,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, data: data ?? [] };
}

const saveSchema = ruleBodySchema.extend({
  id: uuid.nullable(),
  version: z.number().int().min(1).nullable(),
  name: z.string().trim().min(2, "Name the rule").max(100),
  activate: z.boolean(),
});

/** Save a rule as a new draft version, and turn it on when asked. */
export async function saveRuleAction(input: z.input<typeof saveSchema>): Promise<ActionResult> {
  const ctx = await getActionContext({ mainAdmin: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { data: id, error } = await ctx.supabase.rpc("save_automation", {
    p_id: v.id,
    p_version: v.version,
    p_name: v.name,
    p_trigger: v.trigger,
    p_condition: v.condition,
    p_actions: v.actions,
  });
  // Also after a refusal, which often means the screen is old.
  done();
  if (error) return { ok: false, error: friendlyDbError(error) };
  if (!v.activate) {
    return { ok: true, message: "Draft saved. It does nothing until you turn it on." };
  }
  const { error: stateError } = await ctx.supabase.rpc("set_automation_state", {
    p_id: id,
    p_version: (v.id ? (v.version ?? 0) : 0) + 1,
    p_next: "active",
  });
  // The draft is saved either way, so the dialog closes and the rule can be turned on from the list.
  return { ok: true, message: stateError ? `Saved as a draft. ${friendlyDbError(stateError)}` : "Rule is on" };
}

const stateSchema = z.object({
  id: uuid,
  version: z.number().int().min(1),
  next: z.enum(["active", "paused", "archived"]),
});

export async function setRuleStateAction(input: z.input<typeof stateSchema>): Promise<ActionResult> {
  const ctx = await getActionContext({ mainAdmin: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = stateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { error } = await ctx.supabase.rpc("set_automation_state", {
    p_id: v.id,
    p_version: v.version,
    p_next: v.next,
  });
  done();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: { active: "Rule is on", paused: "Rule paused", archived: "Rule removed" }[v.next] };
}

export async function retryRunAction(run: string): Promise<ActionResult> {
  const ctx = await getActionContext({ mainAdmin: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!uuid.safeParse(run).success) return { ok: false, error: "Unknown run." };
  const { data, error } = await ctx.supabase.rpc("retry_automation_run", { p_run: run });
  done();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return data === "failed"
    ? { ok: false, error: "It failed again. The reason is on the run." }
    : { ok: true, message: "Done" };
}
