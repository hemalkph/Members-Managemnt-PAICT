// What a rule can be, and how to say it in words. The database checks and runs rules
// (automation_check and automation_effects in migration 107); nothing is evaluated here.

import { z } from "zod";
import { uuid } from "@/lib/core/validation";
import type { AutomationRunState, AutomationState, AutomationTrigger } from "@/lib/supabase/database.types";
import { BLOCKER_CATEGORIES, CATEGORY_LABEL } from "@/lib/work/issues";

export const TRIGGERS: Record<AutomationTrigger, { label: string; detail: string }> = {
  "library.final": {
    label: "A final library paper is chosen",
    detail: "Each new file counts once. People the library already tells are left out.",
  },
  "session.published": {
    label: "A class session is published",
    detail: "Publishing again counts only if its time moved. People on duty get their usual notice instead.",
  },
  "blocker.raised": {
    label: "Someone says they are blocked",
    detail: "On a task or a paper stage. Whoever has to sort it out already gets a notice.",
  },
};
export const TRIGGER_KEYS = Object.keys(TRIGGERS) as AutomationTrigger[];

const title = z.string().trim().min(2, "Write a title for each action").max(100);

const actionSchema = z.discriminatedUnion("kind", [
  z
    .strictObject({ kind: z.literal("notify"), title, role_id: uuid.optional(), user_id: uuid.optional() })
    .refine((a) => !a.role_id !== !a.user_id, "Choose one role or one member to tell"),
  z.strictObject({
    kind: z.literal("task"),
    title,
    user_id: uuid,
    due_days: z.number().int().min(0).max(30),
    note: z.string().trim().max(1000),
    priority: z.enum(["normal", "high"]),
  }),
]);

const conditionSchema = z.strictObject({
  medium: z.enum(["si", "en"]).optional(),
  class_id: uuid.optional(),
  role_id: uuid.optional(),
  category: z.enum(BLOCKER_CATEGORIES).optional(),
});

/** The part the preview and the real run both use. */
export const ruleBodySchema = z.object({
  trigger: z.enum(["library.final", "session.published", "blocker.raised"]),
  condition: conditionSchema,
  actions: z.array(actionSchema).min(1, "Add an action").max(3),
});
export type RuleBody = z.infer<typeof ruleBodySchema>;
export type RuleAction = RuleBody["actions"][number];

export type RuleRun = {
  id: string;
  version: number;
  step: number;
  label: string;
  state: AutomationRunState;
  told: number;
  error: string | null;
  attempts: number;
  createdAt: string;
};
export type RuleView = RuleBody & {
  id: string;
  version: number;
  name: string;
  state: AutomationState;
  runs: RuleRun[];
};
export type RuleOptions = {
  roles: { id: string; name: string }[];
  members: { id: string; name: string }[];
  classes: { id: string; name: string }[];
};

const nameOf = (list: { id: string; name: string }[], id: string | undefined, gone: string) =>
  list.find((x) => x.id === id)?.name ?? gone;

/** A filter in words, or null when the rule covers everything. */
export function conditionText(rule: RuleBody, o: RuleOptions): string | null {
  const c = rule.condition;
  const parts = [
    c.medium && (c.medium === "si" ? "Sinhala papers" : "English papers"),
    c.class_id && nameOf(o.classes, c.class_id, "a class that is no longer active"),
    c.role_id && `${nameOf(o.roles, c.role_id, "a role that was removed")} work`,
    c.category && CATEGORY_LABEL[c.category].toLowerCase(),
  ].filter(Boolean);
  return parts.length ? `Only ${parts.join(", ")}` : null;
}

export function dueText(days: number): string {
  return days === 0 ? "due the same day" : `due in ${days} ${days === 1 ? "day" : "days"}`;
}

export function actionText(a: RuleAction, o: RuleOptions): string {
  const who = a.user_id
    ? nameOf(o.members, a.user_id, "a member who left")
    : nameOf(o.roles, a.kind === "notify" ? a.role_id : undefined, "a role that was removed");
  return a.kind === "notify" ? `Tell ${who}: ${a.title}` : `Give ${who} a task: ${a.title}, ${dueText(a.due_days)}`;
}

export function runText(run: RuleRun): string {
  if (run.state === "failed") return run.attempts > 1 ? `Failed ${run.attempts} times` : "Failed";
  if (run.state === "skipped") return "Nobody to tell";
  return run.told > 0 ? `Told ${run.told} ${run.told === 1 ? "person" : "people"}` : "Task given";
}
