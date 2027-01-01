import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listenToNotifications } from "@/lib/notifications/live";
import type { Database } from "@/lib/supabase/database.types";

const ME = "00000000-0000-4000-8000-000000990001";
const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const expires = Math.floor(Date.now() / 1000) + 3600;
const LOGIN = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role: "authenticated", sub: ME, exp: expires })}.x`;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

type Join = { token: string | undefined; changes: { event: string; filter: string }[] };

/** The real Supabase client on a made-up connection: no network, and it notes who joins. */
function fakeSupabase(loginReadyAfter: number) {
  const joins: Join[] = [];
  const sockets: { push: (topic: string, type: string, record: object) => void }[] = [];
  class Socket {
    readyState = 0;
    onopen?: (e: object) => void;
    onmessage?: (e: { data: string }) => void;
    constructor() {
      setTimeout(() => {
        this.readyState = 1;
        this.onopen?.({});
      }, 5);
      sockets.push({
        push: (topic, type, record) =>
          this.onmessage?.({
            data: JSON.stringify([
              null, null, topic, "postgres_changes",
              { ids: [1], data: { type, schema: "public", table: "notifications", commit_timestamp: "", columns: [], record, errors: null } },
            ]),
          }),
      });
    }
    send(raw: string) {
      const [join, ref, topic, event, payload] = JSON.parse(raw);
      if (event !== "phx_join") return;
      const changes = payload.config.postgres_changes as Join["changes"];
      joins.push({ token: payload.access_token, changes });
      const response = { postgres_changes: changes.map((c, i) => ({ id: i + 1, ...c })) };
      setTimeout(() => this.onmessage?.({ data: JSON.stringify([join, ref, topic, "phx_reply", { status: "ok", response }]) }), 1);
    }
    close() {
      this.readyState = 3;
    }
  }
  const session = JSON.stringify({ access_token: LOGIN, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: expires, user: { id: ME } });
  const supabase = createClient<Database>("http://127.0.0.1:9", "public-key", {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: "login",
      storage: {
        getItem: async (key) => {
          await wait(loginReadyAfter);
          return key === "login" ? session : null;
        },
        setItem: () => {},
        removeItem: () => {},
      },
    },
    realtime: { transport: Socket as never },
  });
  return { supabase, joins, sockets };
}

describe("live notifications", () => {
  let stop = () => {};
  afterEach(() => stop());

  // The bell joined as nobody and was refused whenever the page had only just opened.
  it.each([1, 60])("joins as the signed-in person when the login takes %i ms to read", async (ms) => {
    const { supabase, joins } = fakeSupabase(ms);
    stop = listenToNotifications(supabase, "notifications", ME, { added: () => {}, changed: () => {} });
    await vi.waitFor(() => expect(joins).toHaveLength(1), 2000);
    expect(joins[0].token).toBe(LOGIN);
    expect(joins[0].changes.map((c) => c.event)).toEqual(["INSERT", "UPDATE"]);
    expect(new Set(joins[0].changes.map((c) => c.filter))).toEqual(new Set([`user_id=eq.${ME}`]));
  });

  it("hands over a new notification", async () => {
    const { supabase, joins, sockets } = fakeSupabase(1);
    const added = vi.fn();
    stop = listenToNotifications(supabase, "notifications", ME, { added });
    await vi.waitFor(() => expect(joins).toHaveLength(1), 2000);
    await wait(20);
    sockets[0].push(`realtime:notifications:${ME}`, "INSERT", { id: "n1", title: "Approved" });
    expect(added).toHaveBeenCalledTimes(1);
  });

  it("never joins when the page closes before the login is read", async () => {
    const { supabase, joins } = fakeSupabase(20);
    listenToNotifications(supabase, "notifications", ME, { added: () => {} })();
    await wait(200);
    expect(joins).toHaveLength(0);
  });
});
