"use client";

import { useState } from "react";
import { SearchIcon } from "lucide-react";
import { toast } from "sonner";
import { FolderMark } from "@/components/paper/folder";
import { plural, useDesk, type StudentGroup } from "@/components/post/desk/context";
import { Back, BoxFill, LabelToWrite, labelToSave, type LabelValues } from "@/components/post/desk/parts";
import { EarlierCode } from "@/components/post/sheet/rounds";
import { addPostOneOffAction } from "@/lib/actions/post";
import { isChosen, isSpecial, whereSent, type BoxItem } from "@/lib/post/desk";
import type { PostDraftRow } from "@/lib/post/queries";

const STEP = 60;

/** Everybody on the sheet. The buttons on top appear only when there is somebody behind them. */
export function Students({ card, only, onBack }: { card?: string; only?: StudentGroup; onBack: () => void }) {
  const { cards, hues, month, open, round, rows, sent } = useDesk();
  const [find, setFind] = useState("");
  const [group, setGroup] = useState<StudentGroup | null>(only ?? null);
  const [shown, setShown] = useState(STEP);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const own = card ? rows.filter((r) => r.card_id === card) : rows;
  const inGroup: Record<StudentGroup, (r: PostDraftRow) => boolean> = {
    held: (r) => Boolean(r.hold_reason) && !r.removed,
    special: (r) => !r.removed && !r.hold_reason && isChosen(r),
    different: (r) => !r.removed && !r.hold_reason && !isChosen(r) && isSpecial(r, byId.get(r.card_id), month),
    new: (r) => r.new_student && !r.removed,
    off: (r) => r.removed,
    // In one class, everybody who has its tutes. On the whole sheet, only students who get nothing at all.
    sent: (r) => !r.removed && !r.hold_reason && Boolean(sent.get(r.id)?.covered && (card || !sent.get(r.id)!.more)),
    more: (r) => !r.removed && !r.hold_reason && Boolean(sent.has(r.id) && !sent.get(r.id)!.covered),
  };
  const covered = own.filter(inGroup.sent).map((r) => sent.get(r.id)!);
  const where = covered.length ? whereSent(covered, month) : "";
  const groups = (
    [
      ["held", "Left out"],
      ["special", "Special"],
      ["different", "Different parcel"],
      ["new", "New"],
      ["off", "Taken off a class"],
      ["sent", `Already ${where}`],
      ["more", "Something new"],
    ] as const
  )
    .map(([key, text]) => ({ key, text, n: own.filter(inGroup[key]).length }))
    .filter((g) => g.n > 0);
  const q = find.trim().toLowerCase();
  const list = own.filter(
    (r) =>
      (group ? inGroup[group](r) : !r.removed) &&
      (!q || [r.display_name, r.source.name, r.city, r.phone1, r.phone2, r.source.description, r.source.stable_key].some((f) => f?.toLowerCase().includes(q))),
  );

  return (
    <div className="ps-b">
      <h2>{group === "sent" ? `Already ${where}` : card ? byId.get(card)?.name : "Everybody on this sheet"}</h2>
      {group === "sent" && <p className="ps-q">They were sent these tutes, so round {round} leaves them out.</p>}
      <div className="dk-find">
        <label>
          <SearchIcon className="size-4 shrink-0" aria-hidden />
          <input
            value={find}
            placeholder="Name, city or phone"
            aria-label="Find a student"
            autoComplete="off"
            onChange={(e) => {
              setFind(e.target.value);
              setShown(STEP);
            }}
          />
          <span className="ps-n">{list.length}</span>
        </label>
        {groups.length > 0 && (
          <div>
            {groups.map((g) => (
              <button key={g.key} type="button" aria-pressed={group === g.key} onClick={() => setGroup(group === g.key ? null : g.key)}>
                {g.text} <span className="ps-n">{g.n}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <ul className="ps-specials dk-names">
        {list.slice(0, shown).map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => open({ kind: "student", id: r.id })}>
              <FolderMark hue={hues.get(r.card_id) ?? 255} full />
              <span>
                {r.display_name}
                <small>{[r.source.one_off ? "Not on a list" : !card && byId.get(r.card_id)?.name, r.city].filter(Boolean).join(", ")}</small>
              </span>
              {r.hold_reason ? <em>Left out</em> : r.removed ? <em>Taken off</em> : sent.has(r.id) ? <em><EarlierCode sent={sent.get(r.id)!} month={month} /></em> : null}
            </button>
          </li>
        ))}
        {!list.length && <li className="ps-q py-4 text-sm">{q ? `Nobody called “${find.trim()}”.` : "Nobody here yet."}</li>}
      </ul>
      {list.length > shown && (
        <button type="button" className="ps-link mt-3" onClick={() => setShown(shown + STEP * 2)}>
          Show more of the {plural(list.length, "student")}
        </button>
      )}
      <Back onClick={onBack} />
    </div>
  );
}

const BLANK: LabelValues = { display_name: "", address: "", city: "", phone1: "", phone2: "" };

/** A parcel for somebody who is on no list: write the label, fill the parcel. */
export function OneMore({ onBack }: { onBack: () => void }) {
  const { act, busy, cards, hues, rows, withDraft } = useDesk();
  const live = cards.filter((c) => !c.archived);
  const [v, setV] = useState(BLANK);
  const [items, setItems] = useState<BoxItem[]>([]);
  const [none] = useState<BoxItem[]>([]);
  const [cardId, setCardId] = useState(live.find((c) => rows.some((r) => r.card_id === c.id))?.id ?? live[0]?.id ?? "");
  const add = async () => {
    const out = labelToSave(v);
    if ("problem" in out) return void toast.error(out.problem);
    if (!items.length) return void toast.error("Put at least one tute in the parcel.");
    const ok = await act(() => withDraft((draft_id) => addPostOneOffAction({ draft_id, card_id: cardId, values: out.values, items })), {
      say: `One more parcel, for ${out.values.display_name}`,
    });
    if (ok) onBack();
  };
  return (
    <div className="ps-b">
      <h2>One more parcel</h2>
      <p className="ps-q">For somebody who is not on a list. Write the label and fill the parcel.</p>
      <div className="mt-5 flex w-full">
        <div className="ps-carton dk-carton">
          <LabelToWrite value={v} onChange={setV} />
        </div>
      </div>
      <BoxFill items={none} empty="The parcel is empty." onChange={setItems} />
      {live.length > 1 && (
        <fieldset className="dk-form">
          <legend>Which class is it for?</legend>
          <div className="dk-which">
            {live.map((c) => (
              <button key={c.id} type="button" aria-pressed={c.id === cardId} onClick={() => setCardId(c.id)}>
                <FolderMark hue={hues.get(c.id) ?? 255} full={c.id === cardId} />
                {c.name}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <div className="ps-act">
        <button type="button" className="ps-pill" disabled={busy} onClick={() => void add()}>
          Add this parcel
        </button>
        <button type="button" className="ps-link" onClick={onBack}>
          Back
        </button>
      </div>
    </div>
  );
}
