import type { SupabaseClient } from "@supabase/supabase-js";
import { monthKeyToDate } from "@/lib/core/month";
import { labelDocSchema, type LabelSet, type LabelSetSummary } from "@/lib/post/label-set";
import { DEFAULT_LAYOUT, sheetLayoutSchema, type SheetLayout } from "@/lib/post/sheets";
import type { Database, PostParcelStatus, PostRoundStatus } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

export type PostRoundSummary = {
  id: string;
  roundNo: number;
  status: PostRoundStatus;
  createdAt: string;
  handedOverAt: string | null;
  receiptTotal: number | null;
  parcels: number;
  packed: number;
  tracked: number;
};

export type PostParcel = {
  id: string;
  number: number;
  name: string;
  whatsapp: string | null;
  address: string;
  district: string;
  trackingNo: string | null;
  status: PostParcelStatus;
  waSentAt: string | null;
  tutes: string[];
};

/** Copies per title: all live items, and those still to pack (planned parcels only). */
export type PostRoundStock = { tuteId: string; name: string; total: number; remaining: number };

export type PostRound = PostRoundSummary & {
  batchId: string;
  month: string;
  /** Set for rounds released from Prepare post; older rounds have none. */
  draftId: string | null;
  /** Off for a round released without Tute stock: nothing held, nothing taken out or put back. */
  usesStock: boolean;
  /** Parcels that come back when the cancel is undone. Null while the round is not cancelled. */
  cancelledParcels: number | null;
  parcelList: PostParcel[];
  stock: PostRoundStock[];
};

export async function getPostRound(supabase: Client, id: string): Promise<PostRound | null> {
  const [{ data: round }, { data: parcels }, { data: items }] = await Promise.all([
    supabase.from("post_rounds").select("*").eq("id", id).maybeSingle(),
    supabase.from("post_parcels").select("*").eq("round_id", id).order("number"),
    supabase
      .from("post_parcel_items")
      .select("parcel_id, tute_id, qty, active, class_tutes(name), post_parcels!inner(round_id, status)")
      .eq("post_parcels.round_id", id),
  ]);
  if (!round) return null;

  const tutesByParcel = new Map<string, string[]>();
  const stock = new Map<string, PostRoundStock>();
  for (const it of items ?? []) {
    const name = it.class_tutes?.name ?? "?";
    const list = tutesByParcel.get(it.parcel_id) ?? [];
    list.push(it.qty > 1 ? `${name} ×${it.qty}` : name);
    tutesByParcel.set(it.parcel_id, list);
    if (!it.active) continue;
    const s = stock.get(it.tute_id) ?? { tuteId: it.tute_id, name, total: 0, remaining: 0 };
    s.total += it.qty;
    if (it.post_parcels.status === "planned") s.remaining += it.qty;
    stock.set(it.tute_id, s);
  }
  const parcelList = (parcels ?? []).map(
    (p): PostParcel => ({
      id: p.id,
      number: p.number,
      name: p.full_name,
      whatsapp: p.whatsapp,
      address: p.address,
      district: p.district,
      trackingNo: p.tracking_no,
      status: p.status,
      waSentAt: p.wa_sent_at,
      tutes: (tutesByParcel.get(p.id) ?? []).sort(),
    }),
  );
  const live = parcelList.filter((p) => p.status !== "void");
  return {
    id: round.id,
    batchId: round.batch_id,
    month: round.month.slice(0, 7),
    roundNo: round.round_no,
    status: round.status,
    createdAt: round.created_at,
    handedOverAt: round.handed_over_at,
    receiptTotal: round.receipt_total,
    parcels: live.length,
    packed: live.filter((p) => p.status !== "planned").length,
    tracked: live.filter((p) => p.trackingNo).length,
    draftId: round.draft_id,
    // Missing until migration 127 is run; every round was linked before it.
    usesStock: round.uses_stock ?? true,
    cancelledParcels: round.cancelled_at ? (parcels ?? []).filter((p) => p.status === "void" && p.status_at === round.cancelled_at).length : null,
    parcelList,
    stock: [...stock.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export type PostSetItem = { tute_id: string; name: string; code: string; qty: number };

export type PostCardSummary = {
  id: string;
  class_id: string | null;
  class_name: string | null;
  name: string;
  code: string | null;
  ref_pattern: string | null;
  is_default: boolean;
  archived: boolean;
  rows: number;
  new_students: number;
  new_pending: number;
  held: number;
  base_explicit: boolean;
  base: PostSetItem[];
  extras: PostSetItem[];
  /** The class's tutes of the months around this one, newest first. Missing until migration 135 is run. */
  months?: { month: string; items: PostSetItem[] }[];
  file_name: string | null;
  uploaded_at: string | null;
};

export type PostRowFilter = "all" | "issues" | "matches" | "homes" | "new" | "specials" | "holds" | "removed";

export type PostOverview = {
  pilot: boolean;
  has_main: boolean;
  draft: {
    id: string;
    month: string;
    kind: "main" | "top_up";
    state: "open" | "released";
    revision: number;
    grouping: "contents" | "card";
    round_id: string | null;
  } | null;
  cards: PostCardSummary[];
  counts: Record<"rows" | "clean" | "overlaps" | "two_classes" | "homes" | "issues" | "new" | "specials" | "holds" | "removed", number> | null;
  stock: { tute_id: string; name: string; code: string; free: number }[];
  /** Off while Speed Post works without Tute stock: no free counts, no shortages, nothing held. */
  uses_stock: boolean;
};

/** A student of this sheet who has a parcel in an earlier round. */
export type PostSent = {
  row_id: string;
  round_no: number;
  /** The month of that round, "2026-12". */
  month: string;
  tray: number | null;
  slot: number | null;
  /** The student still gets something this time. */
  more: boolean;
  /** Everything of this class is sent already, so this row adds nothing. */
  covered: boolean;
};
/** An earlier parcel that may be the same student under another name or number. */
export type PostMaybe = Pick<PostSent, "row_id" | "round_no" | "month" | "tray" | "slot"> & {
  key: string;
  name: string;
  address: string;
  city: string;
  phone1: string | null;
  phone2: string | null;
};
export type PostEarlier = { sent: PostSent[]; ask: PostMaybe[] };

export type PostChoice = { action: "only" | "add" | "exclude" | "final"; tute_id: string; month: string | null; qty: number | null };

/** One review row: the file's six columns as given, and the reviewed values beside them. */
export type PostDraftRow = {
  id: string;
  card_id: string;
  source_row: number;
  source: { name: string; address: string; city: string; mobile1: string; mobile2: string; description: string; stable_key: string | null; one_off?: boolean };
  display_name: string;
  address: string;
  city: string;
  phone1: string | null;
  phone2: string | null;
  content_month: string | null;
  sets: number;
  new_student: boolean;
  issues: string[];
  address_ok: boolean;
  edited: boolean;
  hold_reason: string | null;
  household: string | null;
  extras_decision: "apply" | "none" | null;
  stable: boolean;
  needs_fix: boolean;
  /** Rows of the same student on other cards that nobody has decided on yet. */
  matches: string[];
  /** Every live row of the same student on other cards, decided or not. */
  twins: { id: string; card_id: string }[];
  /** Taken off this class because the student stays in another one. */
  removed: boolean;
  homes: string[];
  choices: PostChoice[];
  /** The words of the special list, "" when picked by hand, null for an ordinary student. */
  special?: string | null;
  /** A person has checked what those words mean. */
  special_ok?: boolean;
  /** On the special list only, not on the list of the class. */
  off_list?: boolean;
  cursor: string;
};

export type PostRowPage = { rows: PostDraftRow[]; next: string | null };

export async function getPostOverview(supabase: Client, batchId: string, month: string): Promise<PostOverview> {
  const [{ data, error }, link] = await Promise.all([
    supabase.rpc("post_draft_overview", { p_batch: batchId, p_month: monthKeyToDate(month) }),
    supabase.rpc("post_stock_link"),
  ]);
  if (error) throw new Error(error.message);
  // Unreadable (migration 127 not run yet) means linked, as the database then still checks stock.
  return { ...(data as unknown as PostOverview), uses_stock: link.data ?? true };
}

/** Who on this sheet was sent something already, and who may have been. */
export async function getPostEarlier(supabase: Client, draftId: string): Promise<PostEarlier> {
  const { data, error } = await supabase.rpc("post_draft_earlier", { p_draft: draftId });
  if (error) throw new Error(error.message);
  return data as unknown as PostEarlier;
}

export async function getPostRows(
  supabase: Client,
  draftId: string,
  opts: {
    filter?: PostRowFilter;
    cardId?: string | null;
    search?: string | null;
    after?: string | null;
    limit?: number;
    ids?: string[] | null;
  } = {},
): Promise<PostRowPage> {
  const { data, error } = await supabase.rpc("post_draft_rows_page", {
    p_draft: draftId,
    p_filter: opts.filter ?? "all",
    p_card: opts.cardId ?? null,
    p_search: opts.search ?? null,
    p_after: opts.after ?? null,
    p_limit: opts.limit ?? 50,
    p_ids: opts.ids ?? null,
  });
  if (error) throw new Error(error.message);
  return data as unknown as PostRowPage;
}

/** Active catalogue tutes, for choosing a card's set and individual contents. */
export async function getPostTutes(supabase: Client) {
  const { data } = await supabase.from("class_tutes").select("id, name, code").eq("is_active", true).order("name");
  return (data ?? []).map((t) => ({ id: t.id, name: t.name, code: t.code }));
}

// --- Label Studio ------------------------------------------------------------------------------

/** What one printed label shows. For a draft, id is the parcel key; for a round, the parcel ID. */
export type PostLabelData = {
  id: string;
  tray: number;
  slot: number;
  special: boolean;
  name: string;
  address: string;
  city: string;
  phone1: string | null;
  phone2: string | null;
  ref: string;
  label_rev: number;
};
export type PostDraftLabel = PostLabelData & { row_id: string; learners: number };
export type PostRoundLabel = PostLabelData & {
  /** Sent to the printer as the label reads now. */
  sent: boolean;
  number: number;
  status: PostParcelStatus;
  tracking_no: string | null;
  printed_rev: number | null;
  applied_rev: number | null;
};
export type PostRoundLabels = {
  round: { id: string; batch_id: string; month: string; kind: "main" | "top_up"; status: PostRoundStatus; pilot: boolean };
  count: number;
  /** How this round's labels were last printed; null before the first print. */
  layout: SheetLayout | null;
  parcels: PostRoundLabel[];
};
export type PostSender = { name: string; address: string; city: string; phone1: string | null; phone2: string | null; layout: SheetLayout };
export type PostLabelLayout = { id: string; name: string; layout: SheetLayout };

export async function getPostDraftLabels(supabase: Client, draftId: string): Promise<PostDraftLabel[]> {
  const { data, error } = await supabase.rpc("post_draft_labels", { p_draft: draftId });
  if (error) throw new Error(error.message);
  const labels = (data as unknown as { labels: (Omit<PostDraftLabel, "id" | "label_rev"> & { key: string })[] }).labels;
  return labels.map(({ key, ...l }) => ({ ...l, id: key, label_rev: 1 }));
}

export async function getPostRoundLabels(supabase: Client, roundId: string): Promise<PostRoundLabels | null> {
  const { data, error } = await supabase.rpc("post_round_labels", { p_round: roundId });
  if (error) {
    if (error.code === "P0001") return null;
    throw new Error(error.message);
  }
  const out = data as unknown as PostRoundLabels;
  // One jsonb value has no row limit, but check the count anyway so a short list can never print.
  if (out.parcels.length !== out.count) throw new Error("Not every label loaded. Reload the page.");
  const layout = sheetLayoutSchema.safeParse({ ...DEFAULT_LAYOUT, ...out.layout });
  return { ...out, layout: out.layout && layout.success ? layout.data : null };
}

export async function getPostLabelLayouts(supabase: Client): Promise<PostLabelLayout[]> {
  const { data, error } = await supabase.rpc("post_label_layouts_list");
  if (error) throw new Error(error.message);
  // A layout saved by an older page may miss a newer key: fill it from the default.
  return (data as unknown as PostLabelLayout[]).flatMap((l) => {
    const parsed = sheetLayoutSchema.safeParse({ ...DEFAULT_LAYOUT, ...l.layout });
    return parsed.success ? [{ ...l, layout: parsed.data }] : [];
  });
}

/** The team's sender details, or null until someone saves them. */
export async function getPostSender(supabase: Client): Promise<PostSender | null> {
  const { data, error } = await supabase.rpc("post_sender_get");
  if (error) throw new Error(error.message);
  if (!data) return null;
  const sender = data as unknown as PostSender;
  const layout = sheetLayoutSchema.safeParse({ ...DEFAULT_LAYOUT, ...sender.layout });
  return { ...sender, layout: layout.success ? layout.data : DEFAULT_LAYOUT };
}

export async function getPostLabelFits(supabase: Client, batchId: string): Promise<string[]> {
  const { data, error } = await supabase.rpc("post_label_fits_list", { p_batch: batchId });
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Every saved set of the Label studio, newest first, without its students. */
export async function getPostLabelSets(supabase: Client): Promise<LabelSetSummary[]> {
  const { data, error } = await supabase.rpc("post_label_sets_list");
  if (error) throw new Error(error.message);
  return data as unknown as LabelSetSummary[];
}

export async function getPostLabelSet(supabase: Client, id: string): Promise<LabelSet | null> {
  const { data, error } = await supabase.rpc("post_label_set_get", { p_id: id });
  if (error) throw new Error(error.message);
  if (!data) return null;
  const set = data as unknown as LabelSet;
  return { ...set, doc: labelDocSchema.parse(set.doc) };
}

// --- Packing station & duty-scoped access ------------------------------------------------------

export type PostDuty = "pack" | "label";

export type PostRoundAccess = {
  view: boolean;
  edit: boolean;
  pack: boolean;
  label: boolean;
  pilot: boolean;
  status: PostRoundStatus;
  round_no: number;
  batch_id: string;
};

export type MyPostRound = {
  id: string;
  month: string;
  round_no: number;
  status: PostRoundStatus;
  batch: string;
  duties: PostDuty[];
};

export type PackingTrayItem = {
  tute_id: string;
  name: string;
  code: string;
  qty: number;
  rack_shelf: number | null;
  rack_slot: number | null;
  /** The month these tutes are of, "2026-11". Missing until migration 135 is run. */
  month?: string;
};

export type PackingTray = {
  tray: number;
  special: boolean;
  total: number;
  packed: number;
  remaining: number;
  version: number;
  owner: string | null;
  mine: boolean;
  items: PackingTrayItem[];
  undo: number | null;
  /** Parcels with their current label on, and with a tracking number. */
  labelled: number;
  numbers: number;
  /** The classes these parcels are for, most parcels first. */
  classes: { name: string; parcels: number }[];
  /** Tutes of the class that must not go in. Missing until migration 135 is run. */
  left_out?: Pick<PackingTrayItem, "tute_id" | "name" | "code">[];
};

export type PackingPickItem = {
  tute_id: string;
  name: string;
  rack_shelf: number | null;
  rack_slot: number | null;
  total: number;
  remaining: number;
};

export type PackingSummary = {
  round: {
    id: string;
    month: string;
    kind: "main" | "top_up";
    status: PostRoundStatus;
    pilot: boolean;
    batch: string;
    handed_over_at: string | null;
  };
  trays: PackingTray[];
  pick: PackingPickItem[];
};

export type TrayState = {
  tray: number;
  total: number;
  packed: number;
  remaining: number;
  version: number;
};

export type PostRoundStaff = {
  assigned: { id: string; name: string; duty: PostDuty }[];
  eligible: { id: string; name: string; duties: PostDuty[] }[];
};

export async function getPostRoundAccess(supabase: Client, roundId: string): Promise<PostRoundAccess | null> {
  const { data, error } = await supabase.rpc("post_round_access", { p_round: roundId });
  if (error) throw new Error(error.message);
  if (!data) return null;
  return data as unknown as PostRoundAccess;
}

export async function getMyPostRounds(supabase: Client): Promise<MyPostRound[]> {
  const { data, error } = await supabase.rpc("post_my_rounds");
  if (error) throw new Error(error.message);
  return (data as unknown as MyPostRound[]) ?? [];
}

export type PostSheet = { id: string; month: string; status: PostRoundStatus };

/** Every sheet of a batch, in the order of its rounds within each month. */
export async function getPostSheets(supabase: Client, batchId: string): Promise<PostSheet[]> {
  const { data, error } = await supabase
    .from("post_rounds")
    .select("id, month, status")
    .eq("batch_id", batchId)
    .neq("status", "cancelled")
    .order("month", { ascending: false })
    .order("round_no");
  if (error) throw new Error(error.message);
  return data.map((r) => ({ ...r, month: r.month.slice(0, 7) }));
}

export type PostMonthRound = {
  id: string;
  round_no: number;
  status: PostRoundStatus;
  handed_over_at: string | null;
  parcels: number;
  to_pack: number;
  to_label: number;
};
export type PostMonthRounds = {
  rounds: PostMonthRound[];
  /** The number the next round of this month gets. */
  next: number;
  /** Somebody is preparing that round now. */
  preparing: boolean;
};

/** The rounds of one month with what is left on each. Packing staff get only their own. */
export async function getPostMonthRounds(supabase: Client, batchId: string, month: string): Promise<PostMonthRounds> {
  const { data, error } = await supabase.rpc("post_month_rounds", { p_batch: batchId, p_month: monthKeyToDate(month) });
  if (error) throw new Error(error.message);
  return data as unknown as PostMonthRounds;
}

/** Safe packing view: trays, classes, books, rack locations and counts only. Never includes names, addresses or phones. */
export async function getPackingSummary(supabase: Client, roundId: string): Promise<PackingSummary | null> {
  const { data, error } = await supabase.rpc("post_packing_summary", { p_round: roundId });
  if (error) {
    if (error.code === "P0001") return null;
    throw new Error(error.message);
  }
  return data as unknown as PackingSummary;
}

export async function getPostRoundStaff(supabase: Client, roundId: string): Promise<PostRoundStaff> {
  const { data, error } = await supabase.rpc("post_round_staff", { p_round: roundId });
  if (error) throw new Error(error.message);
  return data as unknown as PostRoundStaff;
}
