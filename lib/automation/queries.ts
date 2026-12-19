import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { ruleBodySchema, type RuleOptions, type RuleRun, type RuleView } from "@/lib/automation/rules";
import { friendlyDbError } from "@/lib/core/action-result";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

const RUNS_SHOWN = 5;

/** Every rule still in use with its latest runs (main admins only, by RLS), and what a rule can name. */
export async function getRules(client: Client): Promise<{ rules: RuleView[]; options: RuleOptions }> {
  const [rules, roles, members, classes] = await Promise.all([
    client.from("automations").select("id, state, version").neq("state", "archived").order("created_at"),
    client.from("roles").select("id, name").order("name"),
    client.rpc("active_member_names"),
    client.rpc("expense_class_options"),
  ]);
  const failed = rules.error ?? roles.error ?? members.error ?? classes.error;
  if (failed) throw new Error(friendlyDbError(failed));

  const views = await Promise.all(
    (rules.data ?? []).map(async (r): Promise<RuleView | null> => {
      const [version, runs] = await Promise.all([
        client
          .from("automation_versions")
          .select("name, trigger, condition, actions")
          .eq("automation_id", r.id)
          .eq("version", r.version)
          .single(),
        client
          .from("automation_runs")
          .select("id, version, step, label, state, told, error, attempts, created_at")
          .eq("automation_id", r.id)
          .order("created_at", { ascending: false })
          .order("step")
          .limit(RUNS_SHOWN),
      ]);
      const error = version.error ?? runs.error;
      if (error) throw new Error(friendlyDbError(error));
      const body = ruleBodySchema.safeParse(version.data);
      if (!body.success) throw new Error("A saved rule could not be read.");
      return {
        ...body.data,
        id: r.id,
        version: r.version,
        name: version.data!.name,
        state: r.state,
        runs: (runs.data ?? []).map(({ created_at, ...run }): RuleRun => ({ ...run, createdAt: created_at })),
      };
    }),
  );
  return {
    rules: views.filter((v) => v !== null),
    options: { roles: roles.data ?? [], members: members.data ?? [], classes: classes.data ?? [] },
  };
}
