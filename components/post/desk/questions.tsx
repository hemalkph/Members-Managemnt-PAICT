"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { Folder } from "@/components/paper/folder";
import { SOFT } from "@/components/paper/kit";
import { plural, useDesk } from "@/components/post/desk/context";
import { BoxFill, LabelToRead, LabelToWrite, labelToSave, MonthPick, type LabelValues } from "@/components/post/desk/parts";
import { AskSpecial } from "@/components/post/desk/special";
import { EarlierCode, Seal } from "@/components/post/sheet/rounds";
import {
  decidePostExtrasAction,
  postHouseholdAction,
  postSentBeforeAction,
  removePostClassRowsAction,
  samePostLearnerAction,
  savePostChoicesAction,
  savePostDraftRowAction,
  savePostSetAction,
} from "@/lib/actions/post";
import { monthLabel } from "@/lib/core/month";
import type { PostBlocker } from "@/lib/post/contents";
import { boxOf, choicesFor, labelMatch, type BoxItem, type Question } from "@/lib/post/desk";
import type { PostDraftRow, PostMaybe } from "@/lib/post/queries";

const phones = (r: Pick<PostDraftRow, "phone1" | "phone2">) => [r.phone1, r.phone2].filter(Boolean).join(" / ");
export const valuesOf = (r: PostDraftRow): LabelValues => ({
  display_name: r.display_name,
  address: r.address,
  city: r.city,
  // The file's own number, so a wrong digit can be seen and fixed.
  phone1: r.phone1 ?? r.source.mobile1,
  phone2: r.phone2 ?? r.source.mobile2,
});

/** One question at a time on a small stack of cards. Answering one uncovers the next. */
export function Questions({ list }: { list: Question[] }) {
  const q = list[0];
  return (
    <div className="ps-b">
      <div className="dk-deck">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={q.id}
            initial={{ y: 14, scale: 0.96, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ x: 220, rotate: 9, opacity: 0, transition: { duration: 0.2 } }}
            transition={SOFT}
          >
            <Ask q={q} left={list.length} />
          </motion.div>
        </AnimatePresence>
      </div>
      {list.length > 1 && q.kind !== "special" && <p className="ps-q ps-n">{plural(list.length - 1, "more question")} after this</p>}
    </div>
  );
}

function Ask({ q, left }: { q: Question; left: number }) {
  if (q.before) return <AskBefore q={q} before={q.before} />;
  if (q.kind === "address") return <AskAddress q={q} />;
  if (q.kind === "two") return <AskTwo rows={q.rows} question={q.id} />;
  if (q.kind === "home") return <AskHome q={q} />;
  if (q.kind === "special") return <AskSpecial q={q} left={left} />;
  if (q.kind === "month") return <AskMonth q={q} />;
  if (q.kind === "new") return <AskNew q={q} />;
  return <AskContents q={q} />;
}

const and = (list: string[]) => list.join(" and ");

/** A parcel of an earlier round looks like this student's, under another name or number. */
function AskBefore({ q, before }: { q: Question; before: PostMaybe }) {
  const { act, busy, month, round } = useDesk();
  const r = q.rows[0];
  const now = valuesOf(r);
  const match = labelMatch(before, { ...now, name: r.display_name });
  const lines = ["name", "address", "phone"] as const;
  const say = (list: readonly (typeof lines)[number][]) => and(list.map((k) => (k === "phone" ? "phone number" : k)));
  const same = lines.filter((k) => match[k]);
  const differs = lines.filter((k) => !match[k]);
  const answer = (yes: boolean) =>
    void act(() => postSentBeforeAction({ row_id: r.id, key: before.key, same: yes }), {
      say: yes ? `${r.display_name} stays in round ${before.round_no} only` : `${r.display_name} gets a parcel`,
      undo: () => postSentBeforeAction({ row_id: r.id, key: before.key, same: null }),
      question: q.id,
    });
  return (
    <div>
      <div className="dk-pair">
        <div>
          <p>
            <Seal no={before.round_no} />
            In round {before.round_no}
            <EarlierCode sent={before} month={month} />
          </p>
          <LabelToRead name={before.name} address={before.address} city={before.city} phones={phones(before)} mark={differs} />
        </div>
        <div>
          <p>
            <Seal no={round} />
            In the new list
          </p>
          <LabelToRead name={r.display_name} address={r.address} city={r.city} phones={phones(now)} mark={differs} />
        </div>
      </div>
      <h2>Is this the same student?</h2>
      <p className="ps-q">
        {differs.length
          ? `The ${say(same)} ${same.length === 1 ? "matches" : "match"}, but the ${say(differs)} ${differs.length === 1 ? "is" : "are"} different.`
          : "Everything on the two labels matches, but they have different Student IDs."}
      </p>
      <div className="ps-act">
        <button type="button" className="ps-pill" disabled={busy} onClick={() => answer(true)}>
          Same, don’t send again
        </button>
        <button type="button" className="ps-ghost" disabled={busy} onClick={() => answer(false)}>
          Different student
        </button>
      </div>
    </div>
  );
}

const WRONG: Record<string, { text: string; mark: (keyof LabelValues)[] }> = {
  "no-address": { text: "There is no address", mark: ["address"] },
  "vague-city": { text: "The city is not clear", mark: ["city"] },
  "short-phone": { text: "A phone number is too short", mark: ["phone1", "phone2"] },
  "bad-phone": { text: "A phone number looks wrong", mark: ["phone1", "phone2"] },
  unprintable: { text: "Some letters will not print", mark: ["display_name", "address", "city"] },
};

function AskAddress({ q }: { q: Question }) {
  const { act, busy } = useDesk();
  const r = q.rows[0];
  const start = valuesOf(r);
  const [v, setV] = useState(start);
  const wrong = (r.address.trim() ? r.issues : ["no-address"]).flatMap((i) => WRONG[i] ?? []);
  const badPhone = (key: "phone1" | "phone2") => !r[key] && Boolean(start[key]);
  const mark = wrong.flatMap((w) => w.mark).filter((k) => (k === "phone1" || k === "phone2" ? badPhone(k) : true));
  const undo = () =>
    savePostDraftRowAction({ id: r.id, values: { display_name: r.display_name, address: r.address, city: r.city, phone1: r.phone1, phone2: r.phone2, address_ok: false } });

  const use = () => {
    const out = labelToSave(v);
    if ("problem" in out) return void toast.error(out.problem);
    void act(() => savePostDraftRowAction({ id: r.id, values: { ...out.values, address_ok: true } }), { say: `${out.values.display_name}: label ready`, undo, question: q.id });
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        use();
      }}
    >
      <div className="ps-carton dk-carton">
        <LabelToWrite value={v} onChange={setV} mark={mark} />
      </div>
      <h2>{wrong[0]?.text ?? "Is this label right?"}</h2>
      <p className="ps-q">Write on the label to fix it{mark[0]?.startsWith("phone") && ", or clear the number"}.</p>
      <div className="ps-act">
        <button type="submit" className="ps-pill" disabled={busy}>
          {JSON.stringify(v) === JSON.stringify(start) && !("problem" in labelToSave(v)) ? "It is right" : "Save and use it"}
        </button>
        <button
          type="button"
          className="ps-link"
          disabled={busy}
          onClick={() =>
            void act(() => savePostDraftRowAction({ id: r.id, values: { hold_reason: "Address not clear" } }), {
              say: `${r.display_name} is left out this month`,
              undo: () => savePostDraftRowAction({ id: r.id, values: { hold_reason: "" } }),
              question: q.id,
            })
          }
        >
          Leave out this month
        </button>
      </div>
    </form>
  );
}

/** The same student in two classes. Tapping a folder keeps only that one. */
export function AskTwo({ rows, question, onDone }: { rows: PostDraftRow[]; question?: string; onDone?: () => void }) {
  const { act, busy, cards, hues, withDraft } = useDesk();
  const ids = rows.map((r) => r.id);
  const name = rows[0].display_name;
  const sameId = rows.every((r) => r.source.stable_key && r.source.stable_key === rows[0].source.stable_key);
  const go = async (fn: Parameters<typeof act>[0], opts: Parameters<typeof act>[1]) => (await act(fn, { ...opts, question })) && onDone?.();
  const keep = (row: PostDraftRow, className: string) => {
    const others = ids.filter((id) => id !== row.id);
    void go(() => withDraft((draft_id) => removePostClassRowsAction({ draft_id, row_ids: others, yes: true })), {
      say: `${name} gets only ${className}`,
      undo: () => withDraft((draft_id) => removePostClassRowsAction({ draft_id, row_ids: others, yes: false })),
    });
  };
  const together = (yes: boolean) =>
    void go(() => withDraft((draft_id) => samePostLearnerAction({ draft_id, row_ids: ids, yes })), {
      say: yes ? `${name} gets both in one parcel` : "Kept as two students",
    });
  return (
    <div>
      <div className="dk-two">
        {rows.map((r) => {
          const card = cards.find((c) => c.id === r.card_id);
          return (
            <button key={r.id} type="button" disabled={busy} aria-label={`Only ${card?.name}`} onClick={() => keep(r, card?.name ?? "one class")}>
              <Folder hue={hues.get(r.card_id) ?? 255} name={card?.name} books={card?.base ?? []} />
              <b>{r.display_name}</b>
              <span className="ps-q">{[r.address, r.city].filter(Boolean).join(", ")}</span>
            </button>
          );
        })}
      </div>
      <h2>{name} is in {rows.length === 2 ? "two classes" : `${rows.length} classes`}</h2>
      <p className="ps-q">Did they pay for both? Tap a folder to send only that one.</p>
      <div className="ps-act">
        <button type="button" className="ps-pill" disabled={busy} onClick={() => together(true)}>
          Both, in one parcel
        </button>
        {!sameId && (
          <button type="button" className="ps-link" disabled={busy} onClick={() => together(false)}>
            They are different students
          </button>
        )}
      </div>
    </div>
  );
}

function AskHome({ q }: { q: Question }) {
  const { act, busy, withDraft } = useDesk();
  const row_ids = q.rows.map((r) => r.id);
  const answer = (yes: boolean) =>
    void act(() => withDraft((draft_id) => postHouseholdAction({ draft_id, row_ids, yes })), {
      say: yes ? "They share one parcel" : "Each gets a parcel",
      question: q.id,
    });
  return (
    <div>
      <div className="dk-labels">
        {q.rows.slice(0, 3).map((r) => (
          <LabelToRead key={r.id} name={r.display_name} address={r.address} city={r.city} phones={phones(r)} />
        ))}
      </div>
      <h2>Same address on {q.rows.length} labels</h2>
      <p className="ps-q">Brothers and sisters can share one parcel.</p>
      <div className="ps-act">
        <button type="button" className="ps-pill" disabled={busy} onClick={() => answer(true)}>
          One parcel for them
        </button>
        <button type="button" className="ps-ghost" disabled={busy} onClick={() => answer(false)}>
          One parcel each
        </button>
      </div>
    </div>
  );
}

function AskMonth({ q }: { q: Question }) {
  const { act, month } = useDesk();
  const r = q.rows[0];
  return (
    <div>
      <LabelToRead name={r.display_name} address={r.address} city={r.city} phones={phones(r)}>
        <p className="dk-wrote">The list says “{r.source.description}”</p>
      </LabelToRead>
      <h2 className="mt-5">Which month did they pay for?</h2>
      <p className="ps-q">They get the tutes of that month.</p>
      <MonthPick
        month={month}
        onPick={(m) =>
          void act(() => savePostDraftRowAction({ id: r.id, values: { content_month: m } }), {
            say: `${r.display_name} gets ${monthLabel(m).split(" ")[0]}`,
            undo: () => savePostDraftRowAction({ id: r.id, values: { content_month: null } }),
            question: q.id,
          })
        }
      />
    </div>
  );
}

/** Asked once for all new students of a class. */
export function AskNew({ q, onDone }: { q: Pick<Question, "rows"> & { id?: string }; onDone?: () => void }) {
  const { act, cards, withDraft, busy } = useDesk();
  const card = cards.find((c) => c.id === q.rows[0].card_id);
  const row_ids = q.rows.map((r) => r.id);
  const names = q.rows.slice(0, 3).map((r) => r.display_name).join(", ");
  const items = card?.extras.map((t) => ({ tute_id: t.tute_id, qty: t.qty })) ?? [];
  const answer = async (fn: Parameters<typeof act>[0], say: string) => (await act(fn, { say, question: q.id })) && onDone?.();
  const give = (extras: BoxItem[]) =>
    void answer(
      () =>
        withDraft(async (draft_id) => {
          const saved = await savePostSetAction({ draft_id, card_id: q.rows[0].card_id, kind: "extra", month: null, items: extras });
          return saved.ok ? decidePostExtrasAction({ draft_id, row_ids, yes: true }) : saved;
        }),
      `${plural(q.rows.length, "new student")} will get them`,
    );
  return (
    <div>
      <h2>Something extra for {plural(q.rows.length, "new student")}?</h2>
      <p className="ps-q mx-auto max-w-[42ch]">
        {names}
        {q.rows.length > 3 && ` and ${q.rows.length - 3} more`} started {card?.name} this month.
      </p>
      <div className="mt-4 flex flex-col items-center">
        <BoxFill items={items} save={`Give it to ${plural(q.rows.length, "new student")}`} always empty="Add what a new student needs on top of the class tutes." onSave={give} />
        <button
          type="button"
          className="ps-link mt-3"
          disabled={busy}
          onClick={() => void answer(() => withDraft((draft_id) => decidePostExtrasAction({ draft_id, row_ids, yes: false })), "Nothing extra for them")}
        >
          Nothing extra
        </button>
      </div>
    </div>
  );
}

const PROBLEM: Partial<Record<PostBlocker, string>> = {
  "empty-set": "Their parcel is empty. Choose what goes in it.",
  "choice-stale": "One tute in this parcel is no longer in the class set. Check what goes in it.",
  "qty-range": "There are too many copies of one tute. A parcel takes up to 10.",
  "qty-differs": "Their classes ask for different numbers of the same tute. Choose the right number.",
  "prior-qty": "An earlier parcel already had one of these tutes. Check the number of copies.",
};

function AskContents({ q }: { q: Question }) {
  return (
    <div className="flex flex-col items-center">
      <h2>What goes to {q.rows[0].display_name}?</h2>
      <p className="ps-q max-w-[42ch]">{(q.issue && PROBLEM[q.issue]) ?? "Check what goes in this parcel."}</p>
      <StudentBox row={q.rows[0]} question={q.id} />
    </div>
  );
}

/** One student's own parcel. Put back to the class set, it is an ordinary one again. */
export function StudentBox({ row, question, onDone }: { row: PostDraftRow; question?: string; onDone?: () => void }) {
  const { act, cards, month, withDraft } = useDesk();
  const card = cards.find((c) => c.id === row.card_id);
  const box = boxOf(row, card, month);
  const items = box ?? [];
  const before = row.choices.map((c) =>
    c.action === "exclude" ? { action: c.action, tute_id: c.tute_id } : { action: c.action, tute_id: c.tute_id, qty: c.qty ?? 1, ...(c.month ? { month: c.month } : {}) },
  );
  const save = async (want: BoxItem[]) => {
    const { items: choices, dropExtras } = choicesFor(row, card, month, want);
    const ok = await act(
      async () => {
        const saved = await savePostChoicesAction({ row_id: row.id, items: choices });
        // Choices alone can't say "without the new-student tutes".
        return saved.ok && dropExtras ? withDraft((draft_id) => decidePostExtrasAction({ draft_id, row_ids: [row.id], yes: false })) : saved;
      },
      { say: `${row.display_name}'s parcel is saved`, undo: dropExtras ? undefined : () => savePostChoicesAction({ row_id: row.id, items: before }), question },
    );
    if (ok) onDone?.();
  };
  return (
    <BoxFill
      key={row.id}
      items={items}
      save="Save this parcel"
      empty={box ? "Nothing is in this parcel yet." : `They get the ${card?.name ?? "class"} tutes of ${monthLabel(row.content_month ?? month)}. Add tutes here only to choose them yourself.`}
      onSave={(want) => void save(want)}
    />
  );
}
