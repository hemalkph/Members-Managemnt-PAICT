"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PenTick } from "@/components/paper/kit";
import { FolderMark } from "@/components/paper/folder";
import { useDesk } from "@/components/post/desk/context";
import { Back, LabelToWrite, labelToSave, MonthPick, Stepper } from "@/components/post/desk/parts";
import { AskTwo, StudentBox, valuesOf } from "@/components/post/desk/questions";
import { EarlierCode, Seal } from "@/components/post/sheet/rounds";
import { removePostClassRowsAction, removePostOneOffAction, savePostDraftRowAction } from "@/lib/actions/post";
import { monthLabel } from "@/lib/core/month";
import { boxOf } from "@/lib/post/desk";
import type { PostDraftRow } from "@/lib/post/queries";
import { fillOf } from "@/lib/post/special";

type Edit = "box" | "month" | "two" | null;

/** One student on the lists: the label to write on, and everything that can be different about the parcel. */
export function Student({ row: r, onBack }: { row: PostDraftRow; onBack: () => void }) {
  const { act, busy, canEdit, cards, hues, month, open, rows, sent, tutes, withDraft } = useDesk();
  const earlier = r.removed || r.hold_reason ? undefined : sent.get(r.id);
  const start = valuesOf(r);
  const [v, setV] = useState(start);
  const [edit, setEdit] = useState<Edit>(null);
  const card = cards.find((c) => c.id === r.card_id);
  const box = boxOf(r, card, month);
  const oneOff = Boolean(r.source.one_off);
  const dirty = JSON.stringify(v) !== JSON.stringify(start);
  const twins = r.twins.flatMap((t) => rows.find((x) => x.id === t.id) ?? []);
  const nameOf = (id: string) => tutes.find((t) => t.id === id)?.name ?? [...(card?.base ?? []), ...(card?.extras ?? [])].find((t) => t.tute_id === id)?.name ?? "A tute";
  const set = (values: Parameters<typeof savePostDraftRowAction>[0]["values"], undo: typeof values, say: string) =>
    act(() => savePostDraftRowAction({ id: r.id, values }), { say, undo: () => savePostDraftRowAction({ id: r.id, values: undo }) });

  const save = () => {
    const out = labelToSave(v);
    if ("problem" in out) return void toast.error(out.problem);
    void set(
      { ...out.values, address_ok: true },
      { display_name: r.display_name, address: r.address, city: r.city, phone1: r.phone1, phone2: r.phone2, address_ok: r.address_ok },
      "Label saved",
    );
  };

  if (edit === "two" && twins.length)
    return (
      <div className="ps-b">
        <AskTwo rows={[r, ...twins]} onDone={() => setEdit(null)} />
        <Back onClick={() => setEdit(null)} />
      </div>
    );
  if (edit === "box")
    return (
      <div className="ps-b">
        <h2>{r.display_name}</h2>
        <StudentBox row={r} onDone={() => setEdit(null)} />
        <Back onClick={() => setEdit(null)} />
      </div>
    );

  return (
    <div className="ps-b">
      <div className="ps-carton dk-carton">
        <LabelToWrite value={v} onChange={setV} disabled={!canEdit || r.removed} tag={r.hold_reason ? <span>Left out</span> : null} />
      </div>
      {dirty && canEdit && (
        <div className="ps-act !mt-0">
          <button type="button" className="ps-pill" disabled={busy} onClick={save}>
            Save the label
          </button>
          <button type="button" className="ps-link" onClick={() => setV(start)}>
            Put it back
          </button>
        </div>
      )}
      {r.edited && !oneOff && (r.source.address !== r.address || r.source.city !== r.city) && (
        <p className="ps-q">The list had: {[r.source.address, r.source.city].filter(Boolean).join(", ") || "no address"}</p>
      )}
      <ul className="ps-need dk-facts">
        {earlier && (
          <li>
            <Seal no={earlier.round_no} />
            <span>
              Already in round {earlier.round_no}
              <small>{earlier.covered ? "These tutes were sent, so nothing goes again" : "Gets only the tutes that were not sent before"}</small>
            </span>
            <EarlierCode sent={earlier} month={month} />
          </li>
        )}
        <li>
          <FolderMark hue={hues.get(r.card_id) ?? 255} full />
          <span>
            {oneOff ? "Not on a list" : card?.name}
            <small>{oneOff ? `Under ${card?.name}` : r.off_list ? "Only on the special list" : r.source.description}</small>
          </span>
        </li>
        <li>
          <i className="dk-dot" />
          <span>
            {box ? box.map((t) => (t.qty > 1 ? `${nameOf(t.tute_id)} (${t.qty})` : nameOf(t.tute_id))).join(", ") || "Nothing in the parcel yet" : `Tutes of ${monthLabel(r.content_month ?? month)}`}
            {r.special && <small className="whitespace-pre-line">The special list says {r.special}</small>}
          </span>
          {canEdit && !r.removed && (
            <button type="button" className="ps-link" onClick={() => (r.special != null && fillOf(r) ? open({ kind: "special-group", rows: [r.id] }) : setEdit("box"))}>
              Change
            </button>
          )}
        </li>
        {!oneOff && (
          <li>
            <i className="dk-dot" />
            <span>
              Paid for {monthLabel(r.content_month ?? month)}
              {edit === "month" && (
                <MonthPick
                  month={month}
                  value={r.content_month ?? month}
                  onPick={(m) => {
                    setEdit(null);
                    void set({ content_month: m }, { content_month: r.content_month }, `${r.display_name} gets ${monthLabel(m).split(" ")[0]}`);
                  }}
                />
              )}
            </span>
            {canEdit && !r.removed && edit !== "month" && (
              <button type="button" className="ps-link" onClick={() => setEdit("month")}>
                Change
              </button>
            )}
          </li>
        )}
        {!oneOff && (
          <li>
            <i className="dk-dot" />
            <span>
              Sets of tutes
              <small>For somebody who paid more than once</small>
            </span>
            <Stepper value={r.sets} label="Sets of tutes" disabled={!canEdit || busy || r.removed} onChange={(sets) => void set({ sets }, { sets: r.sets }, `${r.display_name} gets ${sets}`)} />
          </li>
        )}
        {!oneOff && (
          <li>
            <i className="dk-dot" />
            <span>New student</span>
            <button
              type="button"
              role="switch"
              aria-checked={r.new_student}
              aria-label="New student"
              className="ps-check dk-box-check"
              disabled={!canEdit || busy || r.removed}
              onClick={() => void set({ new_student: !r.new_student }, { new_student: r.new_student }, r.new_student ? "Not a new student" : "Marked as a new student")}
            >
              <PenTick on={r.new_student} />
            </button>
          </li>
        )}
        {twins.length > 0 && !r.removed && (
          <li>
            <i className="dk-dot" />
            <span>Also in {twins.map((t) => cards.find((c) => c.id === t.card_id)?.name).join(" and ")}</span>
            {canEdit && (
              <button type="button" className="ps-link" onClick={() => setEdit("two")}>
                Change
              </button>
            )}
          </li>
        )}
      </ul>
      {canEdit && (
        <div className="ps-act">
          {r.removed ? (
            <button
              type="button"
              className="ps-pill"
              disabled={busy}
              onClick={() => void act(() => withDraft((draft_id) => removePostClassRowsAction({ draft_id, row_ids: [r.id], yes: false })), { say: `${r.display_name} is back in ${card?.name}` })}
            >
              Bring back to {card?.name}
            </button>
          ) : oneOff ? (
            <button
              type="button"
              className="ps-link"
              disabled={busy}
              onClick={async () => (await act(() => removePostOneOffAction({ row_id: r.id }), { say: `The parcel for ${r.display_name} is removed` })) && onBack()}
            >
              Remove this parcel
            </button>
          ) : r.hold_reason ? (
            <button type="button" className="ps-pill" disabled={busy} onClick={() => void set({ hold_reason: "" }, { hold_reason: r.hold_reason ?? "" }, `${r.display_name} is on the sheet again`)}>
              Put back on the sheet
            </button>
          ) : (
            <button type="button" className="ps-link" disabled={busy} onClick={() => void set({ hold_reason: "Left out by hand" }, { hold_reason: "" }, `${r.display_name} is left out this month`)}>
              Leave out this month
            </button>
          )}
        </div>
      )}
      <Back onClick={onBack} />
    </div>
  );
}
