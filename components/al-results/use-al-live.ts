"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { LIVE_REFRESH_THRESHOLD, type AlChange } from "@/lib/al-results/live-merge";
import { mapStudent, type StudentRow } from "@/lib/al-results/map-student";
import { createClient } from "@/lib/supabase/client";

/** Someone with the batch open right now. "working" means a student is open in their drawer. */
export type AlPresence = { userId: string; name: string; working: boolean; since: string };
type PresenceMeta = { name: string; working: boolean; since: string };

/** Changes wait this long so a burst arrives on screen as one update. */
const FLUSH_MS = 400;

/**
 * Live A/L Results: student changes for this batch (only rows this person may read) and
 * who else has it open. One private channel per batch; it pauses while the tab is hidden
 * and catches up with one refresh when it's back.
 */
export function useAlLive({
  campaignId,
  me,
  working,
  onChanges,
  onFlood,
}: {
  campaignId: string | null;
  me: { id: string; name: string };
  working: boolean;
  onChanges: (changes: AlChange[]) => void;
  /** Too many changes at once, or the tab was hidden: reload the page data once. */
  onFlood: () => void;
}): { online: AlPresence[]; connected: boolean } {
  const [online, setOnline] = useState<AlPresence[]>([]);
  const [connected, setConnected] = useState(false);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const sinceRef = useRef(new Date().toISOString());

  const applyChanges = useEffectEvent((changes: AlChange[]) => onChanges(changes));
  const refreshAll = useEffectEvent(() => onFlood());
  const isWorking = useEffectEvent(() => working);

  useEffect(() => {
    if (!campaignId) return;
    const supabase = createClient();
    let queue: AlChange[] = [];
    let flooded = false;
    let missed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const flush = () => {
      timer = null;
      if (flooded) {
        flooded = false;
        queue = [];
        refreshAll();
        return;
      }
      const batch = queue;
      queue = [];
      if (batch.length > 0) applyChanges(batch);
    };
    const push = (change: AlChange) => {
      if (document.hidden) {
        missed = true;
        return;
      }
      if (!flooded) {
        queue.push(change);
        if (queue.length > LIVE_REFRESH_THRESHOLD) {
          flooded = true;
          queue = [];
        }
      }
      timer ??= setTimeout(flush, FLUSH_MS);
    };
    const onVisible = () => {
      if (!document.hidden && missed) {
        missed = false;
        refreshAll();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    void (async () => {
      // Private channels check the signed-in person's token against the channel's rules.
      await supabase.realtime.setAuth();
      if (cancelled) return;
      const channel = supabase
        .channel(`al-results:${campaignId}`, { config: { private: true, presence: { key: me.id } } })
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "al_students", filter: `campaign_id=eq.${campaignId}` },
          (payload) => {
            if (payload.eventType === "DELETE") {
              const id = (payload.old as { id?: string }).id;
              if (id) push({ type: "DELETE", id });
            } else {
              push({ type: "UPSERT", student: mapStudent(payload.new as StudentRow) });
            }
          },
        )
        .on("presence", { event: "sync" }, () => {
          const state = channel.presenceState<PresenceMeta>();
          setOnline(
            Object.entries(state).map(([userId, metas]) => ({
              userId,
              name: metas[0]?.name ?? "",
              // Open in two tabs: working if either has a student open.
              working: metas.some((m) => m.working),
              since: metas.map((m) => m.since).sort()[0] ?? "",
            })),
          );
        })
        .subscribe((status) => {
          setConnected(status === "SUBSCRIBED");
          if (status === "SUBSCRIBED") {
            void channel.track({ name: me.name, working: isWorking(), since: sinceRef.current });
          }
        });
      channelRef.current = channel;
    })();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      const channel = channelRef.current;
      channelRef.current = null;
      setConnected(false);
      setOnline([]);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [campaignId, me.id, me.name]);

  // Tell the others when a student is opened or closed.
  useEffect(() => {
    const channel = channelRef.current;
    if (channel && connected) void channel.track({ name: me.name, working, since: sinceRef.current });
  }, [working, connected, me.name]);

  return { online, connected };
}
