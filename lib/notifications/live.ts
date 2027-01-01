import type { RealtimeChannel } from "@supabase/supabase-js";
import type { Tables } from "@/lib/supabase/database.types";
import type { createClient } from "@/lib/supabase/client";

type Notification = Tables<"notifications">;

/**
 * Listens for this person's own notifications; returns the function that stops it.
 * `name` keeps two listeners on one page apart.
 */
export function listenToNotifications(
  supabase: ReturnType<typeof createClient>,
  name: string,
  userId: string,
  on: { added: (n: Notification) => void; changed?: (n: Notification) => void },
): () => void {
  const mine = { schema: "public", table: "notifications", filter: `user_id=eq.${userId}` } as const;
  let channel: RealtimeChannel | null = null;
  let stopped = false;

  void (async () => {
    // The channel keeps the login it is opened with. Opened before the login is read,
    // it joins as nobody and Supabase refuses it.
    await supabase.realtime.setAuth();
    if (stopped) return;
    channel = supabase
      .channel(`${name}:${userId}`)
      .on<Notification>("postgres_changes", { event: "INSERT", ...mine }, (payload) => on.added(payload.new));
    const { changed } = on;
    if (changed) channel.on<Notification>("postgres_changes", { event: "UPDATE", ...mine }, (payload) => changed(payload.new));
    channel.subscribe();
  })();

  return () => {
    stopped = true;
    if (channel) void supabase.removeChannel(channel);
  };
}
