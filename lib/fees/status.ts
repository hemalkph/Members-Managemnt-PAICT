import type { DotTone } from "@/components/fx/status-dot";
import type { FeeFollowupStatus } from "@/lib/supabase/database.types";

/** How a due student's follow-up reads as a dot and a word, on Fee reminders and Renewals. */
export const DUE_STATUS: Record<FeeFollowupStatus, { label: string; tone: DotTone }> = {
  pending: { label: "To message", tone: "warning" },
  messaged: { label: "Messaged", tone: "info" },
  promised: { label: "Promised to pay", tone: "success" },
  excused: { label: "Excused", tone: "muted" },
  dropped: { label: "Left class", tone: "muted" },
  cant_afford: { label: "Can't afford", tone: "muted" },
  moved_class: { label: "Moved class", tone: "muted" },
};
