import "server-only";

import { cache } from "react";
import { pageAccess } from "@/lib/auth/page-access";
import type { Profile } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

/**
 * True when this member is an A/L Results helper on at least one batch.
 * One query per request, and none for admins or people who already have the page.
 */
export const isAlHelper = cache(async (profile: Profile): Promise<boolean> => {
  if (profile.is_admin || pageAccess(profile, "al_results") !== "none") return false;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("al_my_helper_campaigns");
  return !error && (data ?? []).length > 0;
});
