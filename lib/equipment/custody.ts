import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { AssetCondition, AssetState, Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

export type AssetEventView = {
  event: string;
  at: string;
  member: string | null;
  condition: AssetCondition | null;
  note: string;
};
export type AssetView = {
  id: string;
  version: number;
  tag: string;
  name: string;
  notes: string;
  state: AssetState;
  condition: AssetCondition;
  holderId: string | null;
  holderName: string | null;
  /** The holder's account was deactivated while the item is still out. */
  holderInactive: boolean;
  dueOn: string | null;
  overdue: boolean;
  history: AssetEventView[];
};

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });

function shape(
  rows: Database["public"]["Tables"]["equipment_assets"]["Row"][],
  events: Database["public"]["Tables"]["equipment_events"]["Row"][],
  people: Map<string, { name: string; active: boolean }>,
): AssetView[] {
  const day = today();
  const byAsset = new Map<string, AssetEventView[]>();
  for (const e of events) {
    const list = byAsset.get(e.asset_id) ?? [];
    if (list.length < 8)
      list.push({
        event: e.event,
        at: e.created_at,
        member: e.member_id ? (people.get(e.member_id)?.name ?? null) : null,
        condition: e.condition,
        note: e.note,
      });
    byAsset.set(e.asset_id, list);
  }
  return rows.map((a) => {
    const holder = a.holder_id ? people.get(a.holder_id) : undefined;
    return {
      id: a.id,
      version: a.version,
      tag: a.tag,
      name: a.name,
      notes: a.notes,
      state: a.state,
      condition: a.condition,
      holderId: a.holder_id,
      holderName: a.holder_id ? (holder?.name ?? "A member") : null,
      holderInactive: Boolean(a.holder_id && holder && !holder.active),
      dueOn: a.due_on,
      overdue: a.state === "held" && Boolean(a.due_on && a.due_on < day),
      history: byAsset.get(a.id) ?? [],
    };
  });
}

/** Every item with its holder and recent history, for equipment editors and viewers. */
export async function getEquipmentRegister(client: Client): Promise<AssetView[]> {
  const [{ data: assets, error }, { data: events }, { data: people }] = await Promise.all([
    client.from("equipment_assets").select("*").order("tag"),
    client.from("equipment_events").select("*").order("created_at", { ascending: false }).limit(1000),
    client.rpc("equipment_people"),
  ]);
  if (error) throw new Error(error.message);
  const map = new Map((people ?? []).map((p) => [p.id, { name: p.name, active: p.is_active }]));
  return shape(assets ?? [], events ?? [], map);
}

/** Items offered to or held by the member, for Profile. */
export async function getMyEquipment(client: Client, userId: string, name: string): Promise<AssetView[]> {
  const { data: assets, error } = await client
    .from("equipment_assets")
    .select("*")
    .eq("holder_id", userId)
    .in("state", ["offered", "held"])
    .order("tag");
  if (error) throw new Error(error.message);
  return shape(assets ?? [], [], new Map([[userId, { name, active: true }]]));
}
