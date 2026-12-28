import type { RealtimeChannel } from "@supabase/supabase-js";
import type { Tables } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/client";
import type { Here, Live, LiveHandlers } from "./api";

/** Changes wait this long so a burst (an import, eight solved together) arrives as one update. */
const FLUSH_MS = 300;
type Meta = { name: string; open: string | null };

/**
 * Live issues and who has which one open, on one private channel for the team.
 * A hidden tab skips the changes and asks for everything once when it is back.
 */
export function connectIssues(me: { id: string; name: string }, on: LiveHandlers): Live {
  const supabase = createClient();
  let channel: RealtimeChannel | null = null;
  let open: string | null = null;
  let ready = false;
  let closed = false;
  let missed = false;
  let queue: Tables<"student_issues">[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  const track = () => {
    if (channel && ready) void channel.track({ name: me.name, open } satisfies Meta);
  };
  const onVisible = () => {
    if (document.hidden || !missed) return;
    missed = false;
    on.stale();
  };
  document.addEventListener("visibilitychange", onVisible);

  void (async () => {
    // Private channels check the signed-in person's token against the channel's rules.
    await supabase.realtime.setAuth();
    if (closed) return;
    const ch = supabase
      .channel("student-issues", { config: { private: true, presence: { key: me.id } } })
      .on("postgres_changes", { event: "*", schema: "public", table: "student_issues" }, (payload) => {
        if (payload.eventType === "DELETE") return;
        if (document.hidden) {
          missed = true;
          return;
        }
        queue.push(payload.new as Tables<"student_issues">);
        timer ??= setTimeout(() => {
          timer = null;
          const rows = queue;
          queue = [];
          on.changed(rows);
        }, FLUSH_MS);
      })
      .on("presence", { event: "sync" }, () => {
        const people: Here[] = Object.entries(ch.presenceState<Meta>()).map(([id, metas]) => ({
          id,
          name: metas[0]?.name ?? "",
          open: metas.flatMap((m) => m.open ?? []),
        }));
        on.here(people);
      })
      .subscribe((status) => {
        const back = status === "SUBSCRIBED";
        // Changes made while the connection was away never arrive, so ask for everything once.
        if (back && missed) onVisible();
        if (!back) missed = true;
        ready = back;
        track();
      });
    channel = ch;
  })();

  return {
    look(issue) {
      if (open === issue) return;
      open = issue;
      track();
    },
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      if (channel) void supabase.removeChannel(channel);
    },
  };
}
