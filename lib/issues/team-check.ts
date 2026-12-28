import "server-only";

import { cache } from "react";
import type { Profile } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

/**
 * True when this person is on the Student issues list, which main admins manage on that page.
 * One small query per request, and none for main admins (they always have the page).
 */
export const onIssueTeam = cache(async (profile: Profile): Promise<boolean> => {
  if (profile.is_admin && profile.is_main_admin) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("student_issues_listed");
  return !error && data === true;
});
