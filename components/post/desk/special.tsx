"use client";

import { useState, type ReactNode } from "react";
import { SearchIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { FolderMark } from "@/components/paper/folder";
import { Booklet, PenTick, SOFT, SPRING } from "@/components/paper/kit";
import { plural, useDesk } from "@/components/post/desk/context";
import { ChooseFiles } from "@/components/post/desk/lists";
import { Back, Shelf, Stepper } from "@/components/post/desk/parts";
import { Fan, Flat, Parcel, type Book } from "@/components/post/sheet/parcels";
import { savePostSpecialsAction } from "@/lib/actions/post";
import { SPECIAL, whereSent, type Question } from "@/lib/post/desk";
import type { PostCardSummary, PostDraftRow } from "@/lib/post/queries";
import {
  and,
  asItWas,
  bundlesOf,
  choicesOfFill,
  fillOf,
  fillText,
  markWords,
  monthName,
  monthSet,
  monthTutes,
  ofEach,
  readSpecial,
  specialGroups,
  type Fill,
  type FillItem,
  type Unclear,
} from "@/lib/post/special";

const names = (rows: PostDraftRow[], max = 4) => {
  const list = rows.map((r) => r.display_name);
  return list.length > max + 1 ? `${list.slice(0, max).join(", ")} and ${list.length - max} more` : and(list);
};

function useNames() {
  const { cards, tutes } = useDesk();
  const known = [...tutes.map((t) => ({ tute_id: t.id, name: t.name, code: t.code })), ...cards.flatMap((c) => [...c.base, ...c.extras, ...(c.months ?? []).flatMap((m) => m.items)])];
  const book = (id: string): Book => known.find((t) => t.tute_id === id) ?? { tute_id: id, name: "A tute no longer in stock", code: "" };
  return { book, nameOf: (id: string) => book(id).name };
}

/** Save the same parcel for some students. Undo puts each of them back to what they had. */
function useSaveSpecials() {
  const { act, cards, withDraft } = useDesk();
  return (rows: PostDraftRow[], fillFor: (card: PostCardSummary | undefined) => Fill, opts: { say: string; question?: string }) =>
    act(
      () =>
        withDraft((draft_id) =>
          savePostSpecialsAction({
            draft_id,
            rows: rows.map((r) => {
              const fill = fillFor(cards.find((c) => c.id === r.card_id));
              return { row_id: r.id, special: r.special ?? "", ok: true, sets: fill.sets, choices: choicesOfFill(fill) };
            }),
          }),
        ),
      { ...opts, undo: () => withDraft((draft_id) => savePostSpecialsAction({ draft_id, rows: rows.map(asItWas) })) },
    );
}

/** What goes in: the tutes of the class, on or off, and whole months or single tutes on top. */
function FillParcel({
  start,
  rows,
  unclear = [],
  always,
  save,
  onSave,
  children,
}: {
  start: Fill;
  rows: PostDraftRow[];
  /** Words a person has to answer first. */
  unclear?: Unclear[];
  /** Offer the button before anything is changed. */
  always?: boolean;
  save: string;
  onSave: (fillFor: (card: PostCardSummary | undefined) => Fill) => void;
  children?: ReactNode;
}) {
  const { busy, cards, month, sent } = useDesk();
  const { book, nameOf } = useNames();
  const classes = cards.filter((c) => rows.some((r) => r.card_id === c.id));
  const card = classes[0];
  const [begin] = useState(() => {
    const bundles = bundlesOf(start.items, card, nameOf);
    const whole = bundles.filter((b) => b.month && b.qty === 1);
    return { whole: start.whole, sets: start.sets, months: whole.map((b) => b.month!), tutes: bundles.filter((b) => !whole.includes(b)).flatMap((b) => b.items) };
  });
  const [now, setNow] = useState(begin);
  const [asking, setAsking] = useState(unclear);
  const [shelf, setShelf] = useState(unclear.length > 0);
  // A month nobody planned may need several tutes, so the shelf stays on that month until it is closed.
  const [from, setFrom] = useState<string | null>(null);
  const change = (next: Partial<typeof now>) => setNow({ ...now, ...next });

  /** The month a tute was given in, so the same one is never sent twice. */
  const planned = (c: PostCardSummary | undefined, id: string) => c?.months?.find((m) => m.month < month && m.items.some((t) => t.tute_id === id))?.month ?? month;
  const fillFor = (c: PostCardSummary | undefined): Fill => {
    const items = new Map<string, FillItem>();
    for (const m of now.months) for (const t of monthSet(c, m, month) ?? []) items.set(`${t.tute_id} ${m}`, { tute_id: t.tute_id, month: m, qty: 1 });
    for (const t of now.tutes) {
      const m = t.month ?? planned(c, t.tute_id);
      items.set(`${t.tute_id} ${m}`, { ...t, month: m });
    }
    return { whole: now.whole, sets: now.sets, items: [...items.values()] };
  };

  // The parcel as it looks for the first class; the others get their own tutes of the same months.
  const shown = fillFor(card);
  const copies = new Map<string, number>();
  if (now.whole) for (const t of card?.base ?? []) copies.set(t.tute_id, t.qty * now.sets);
  for (const t of shown.items) copies.set(t.tute_id, (copies.get(t.tute_id) ?? 0) + t.qty * (now.whole ? 1 : now.sets));
  const books = [...copies].map(([id, qty]) => ({ ...book(id), qty }));

  const answered = () => setAsking(asking.slice(1));
  const question = asking[0];
  const monthsLeft = (card?.months ?? []).map((m) => m.month).filter((m) => m !== month && !now.months.includes(m) && classes.every((c) => monthSet(c, m, month)));
  const changed = JSON.stringify(now) !== JSON.stringify(begin);
  const nothing = !now.whole && !shown.items.length;
  const same = now.whole && now.sets === 1 && !shown.items.length;
  const had = now.whole ? rows.filter((r) => sent.get(r.id)?.covered) : [];
  const fresh = rows.filter((r) => r.new_student && card?.extras.some((e) => !copies.has(e.tute_id)));
  const of = (n: number) => ofEach(n, true);

  return (
    <div className="sp-bench">
      <Parcel books={books} width={146} />
      <div className="sp-switch" role="group" aria-label={`${monthTutes(month)} of the class`}>
        {([[true, `With ${monthTutes(month)}`], [false, "Only these"]] as const).map(([whole, text]) => (
          <button key={text} type="button" aria-pressed={now.whole === whole} onClick={() => now.whole !== whole && change({ whole, sets: 1 })}>
            {now.whole === whole && <motion.i layoutId="sp-on" transition={SOFT} />}
            <span>{text}</span>
          </button>
        ))}
      </div>
      <ul className="sp-in">
        <li className={now.whole ? undefined : "sp-off"}>
          <Fan books={card?.base ?? []} />
          <div>
            <span>
              {monthTutes(month)}
              {now.whole && of(now.sets)}
            </span>
            <small>{!now.whole ? "They have these already, so not sent" : card?.base.length ? "The same as their class" : "Their class has no tutes yet"}</small>
          </div>
          {now.whole && <Stepper value={now.sets} label={`Copies of ${monthTutes(month)}`} onChange={(sets) => change({ sets })} />}
        </li>
        <AnimatePresence initial={false}>
          {[
            ...now.months.map((m) => {
              const set = monthSet(card, m, month) ?? [];
              return {
                id: m,
                name: `${monthTutes(m)}${now.whole ? "" : of(now.sets)}`,
                books: set,
                small: classes.length > 1 ? "Each class gets its own" : `${plural(set.length, "tute")} of ${card?.name}`,
                out: { months: now.months.filter((x) => x !== m) },
              };
            }),
            ...now.tutes.map((t) => ({
              id: `${t.tute_id} ${t.month}`,
              name: `${nameOf(t.tute_id)}${ofEach(t.qty * (now.whole ? 1 : now.sets), false)}`,
              books: [book(t.tute_id)],
              small: t.month && t.month !== month ? `From ${monthName(t.month)}` : "",
              out: { tutes: now.tutes.filter((x) => x !== t) },
            })),
          ].map((x) => (
            <motion.li key={x.id} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
              <Fan books={x.books} />
              <div>
                {x.name}
                {x.small && <small>{x.small}</small>}
              </div>
              <button type="button" className="ps-link" onClick={() => change(x.out)}>
                Take out
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
        {had.length > 0 && (
          <li>
            <i className="dk-dot" />
            <p>
              {names(had)} had {monthTutes(month)} {whereSent(had.map((r) => sent.get(r.id)!), month)}, so {shown.items.length ? "only the others go now" : "nothing goes now"}.
            </p>
          </li>
        )}
        {fresh.length > 0 && (
          <li>
            <i className="dk-dot" />
            <p>
              {names(fresh)} {fresh.length === 1 ? "is" : "are"} new. New students also get {and(card!.extras.map((e) => e.name))}. Add it here if it goes too.
            </p>
          </li>
        )}
      </ul>
      {shelf && (
        <>
          {question && (
            <div className="sp-which">
              <b>Which {question.month ? "tutes are" : "one is"} “{question.text}”?</b>
              <p className="ps-q">
                {question.month ? `${card?.name} has no tutes planned for ${monthName(question.month)}. Tap the ones they get.` : "Tap it, or find it by name."}{" "}
                <button type="button" className="ps-link" onClick={answered}>
                  Nothing to add
                </button>
              </p>
            </div>
          )}
          {monthsLeft.length > 0 && (
            <div className="sp-in sp-months !mt-0">
              {monthsLeft.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    change({ months: [...now.months, m].sort() });
                    answered();
                  }}
                >
                  {monthTutes(m)}
                </button>
              ))}
            </div>
          )}
          <Shelf
            taken={shown.items.map((t) => t.tute_id)}
            hint={question?.month ? undefined : question?.text}
            last={now.whole ? card?.base.map((t) => t.tute_id) : undefined}
            // What the other classes got in that month.
            likely={cards.flatMap((c) => monthSet(c, question?.month ?? from ?? "", month) ?? []).map((t) => t.tute_id)}
            onClose={() => {
              setShelf(false);
              setFrom(null);
            }}
            onAdd={(tute_id) => {
              const m = question ? (question.month ?? null) : from;
              change({ tutes: [...now.tutes, { tute_id, qty: 1, month: m }] });
              setFrom(m);
              if (question && !question.month && asking.length === 1) setShelf(false);
              answered();
            }}
          />
        </>
      )}
      <div className="ps-act">
        {!question && !nothing && (always || (changed && !same)) && (
          <motion.button type="button" className="ps-pill" disabled={busy} onClick={() => onSave(fillFor)} initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={SPRING}>
            {save}
          </motion.button>
        )}
        {!shelf && (
          <button type="button" className="ps-link" onClick={() => setShelf(true)}>
            Add a tute or a month
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

/** The words of the special list, and who they are for. */
function Words({ text, count, rows }: { text: string; count?: string; rows: PostDraftRow[] }) {
  const { open } = useDesk();
  return (
    <div className="sp-words">
      <small>
        <span>{text ? "The list says" : "Picked by hand"}</span>
        <span>{count}</span>
      </small>
      {text.split("\n").filter(Boolean).map((line) => {
        const [plain, marked] = markWords(line);
        return (
          <b key={line}>
            {plain}
            {marked && <mark>{marked}</mark>}
          </b>
        );
      })}
      <div>
        {rows.map((r) => (
          <button key={r.id} type="button" onClick={() => open({ kind: "student", id: r.id })}>
            {r.display_name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** "(NOV TUTES INCLUDE)": is this what they get? Asked once for everybody with the same words. */
export function AskSpecial({ q, left }: { q: Question; left: number }) {
  const { cards, month, tutes } = useDesk();
  const save = useSaveSpecials();
  const { rows } = q;
  const text = rows[0].special ?? "";
  const { fill, unclear } = readSpecial(text, { cards, month, tutes }, rows[0].card_id);
  return (
    <div className="sp-bench">
      <Words text={text} count={left > 1 ? `${left} to check` : "Last one"} rows={rows} />
      <FillParcel
        start={fill}
        rows={rows}
        unclear={unclear}
        always
        save={rows.length === 1 ? "Right for this student" : `Right for these ${rows.length}`}
        onSave={(fillFor) => void save(rows, fillFor, { say: rows.length === 1 ? `${rows[0].display_name} is ready` : `${rows.length} parcels are ready`, question: q.id })}
      />
    </div>
  );
}

/** The line of the special students on the posting sheet, always there under the classes. */
export function SpecialLine({ marked, over, toCheck, arrived, onOpen }: { marked: boolean; over: boolean; toCheck: number; /** Students of a list that was just saved. */ arrived: number; onOpen: () => void }) {
  const { canEdit, cards, rows, sent } = useDesk();
  const { book } = useNames();
  const groups = specialGroups(rows, cards, sent);
  const count = groups.reduce((n, g) => n + (g.sent === "all" ? 0 : g.rows.length), 0) || arrived;
  const books = [...new Set(groups.flatMap((g) => (g.sent === "all" ? [] : (g.fill?.items ?? []).map((i) => i.tute_id))))].map(book);
  const ready = groups.length > 0 && !toCheck;
  const text = toCheck ? `${toCheck} to check` : ready ? (count ? "Ready" : "Everything was sent before") : count ? "Just in" : canEdit ? "Drop their list here, or pick them" : "Nobody yet";
  return (
    <li data-drop={SPECIAL}>
      <button
        type="button"
        className="ps-row dk-row"
        aria-current={marked ? "step" : undefined}
        aria-label={`Special students, ${count ? plural(count, "student") : "nobody yet"}, ${text}`}
        data-over={over ? "" : undefined}
        onClick={onOpen}
      >
        {marked && <motion.span layoutId="mark" className="ps-mark" transition={{ type: "spring", stiffness: 260, damping: 30 }} />}
        <span className="ps-letter">
          <Flat width={30} tutes={8} />
        </span>
        <span className="ps-who">
          <b>Special students</b>
          <span className="ps-do" data-ready={ready ? "" : undefined} data-quiet={count || toCheck ? undefined : ""}>
            {text}
          </span>
        </span>
        <span className="ps-books">
          {books.slice(0, books.length > 4 ? 3 : 4).map((b) => (
            <Booklet key={b.tute_id} code={b.code} name={b.name} width={29} plain />
          ))}
          {books.length > 4 && <small>+{books.length - 3}</small>}
        </span>
        <span className="ps-count ps-n">{count || ""}</span>
        <span className="ps-check">
          <PenTick on={count > 0} />
        </span>
        <span className="ps-check">
          <PenTick on={ready && count > 0} />
        </span>
      </button>
    </li>
  );
}

/** Every special student and what they get, or the place to drop their list. */
export function Specials({ over, onFiles }: { over: boolean; onFiles: (files: File[], card: string) => void }) {
  const { canEdit, cards, month, open, rows, sent } = useDesk();
  const { nameOf } = useNames();
  const groups = over ? [] : specialGroups(rows, cards, sent);
  const people = groups.reduce((n, g) => n + (g.sent === "all" ? 0 : g.rows.length), 0);
  const several = new Set(groups.map((g) => g.rows[0].card_id)).size > 1;

  if (!groups.length)
    return (
      <div className="sp-bench">
        <Parcel books={(cards.find((c) => c.base.length)?.base ?? []).slice(0, 3)} width={172} />
        <h2 className="mt-4">{over ? "Let go to add the special list" : canEdit ? "Drop the special list here" : "No special students yet"}</h2>
        <p className="ps-q mt-1 max-w-[44ch]">
          {canEdit ? "The same Excel file you make now. The words in its Description say who gets more tutes, and who gets only some." : "Somebody who prepares Speed Post adds them."}
        </p>
        {canEdit && (
          <div className="ps-act">
            <ChooseFiles onFiles={(files) => onFiles(files, SPECIAL)}>Choose the file</ChooseFiles>
            {rows.length > 0 && (
              <button type="button" className="ps-link" onClick={() => open({ kind: "pick" })}>
                Pick students from the lists
              </button>
            )}
          </div>
        )}
      </div>
    );

  return (
    <div className="sp-bench">
      <h2>{plural(people, "special student")}</h2>
      <p className="ps-q mt-1">Each one gets one parcel, with these tutes in it.</p>
      <ul className="ps-specials sp-list">
        {groups.map((g) => {
          const card = cards.find((c) => c.id === g.rows[0].card_id);
          const own = g.fill && bundlesOf(g.fill.items, card, nameOf);
          const text = !g.fill
            ? "Chosen tute by tute"
            : g.sent === "all"
              ? "Everything was sent before"
              : fillText(g.sent === "class" ? { whole: false, sets: 1 } : g.fill, own!, month);
          const tutes = g.fill ? (g.fill.whole && !g.sent ? (card?.base.length ?? 0) * g.fill.sets : 0) + g.fill.items.length * (g.fill.whole ? 1 : g.fill.sets) : g.rows[0].choices.length;
          return (
            <li key={g.key}>
              <button type="button" onClick={() => open(g.fill && canEdit ? { kind: "special-group", rows: g.rows.map((r) => r.id) } : { kind: "student", id: g.rows[0].id })}>
                <Flat width={58} tutes={tutes} label />
                <span>
                  {text}
                  <small>
                    {several && `${card?.name}: `}
                    {names(g.rows)}
                  </small>
                </span>
                <b className="ps-n">{g.rows.length}</b>
              </button>
            </li>
          );
        })}
      </ul>
      {canEdit && (
        <div className="ps-act">
          <button type="button" className="ps-ghost" onClick={() => open({ kind: "pick" })}>
            Pick more students
          </button>
          <ChooseFiles className="ps-link" onFiles={(files) => onFiles(files, SPECIAL)}>
            Add another special list
          </ChooseFiles>
        </div>
      )}
    </div>
  );
}

/** Change what one line of special students gets. */
export function SpecialGroup({ ids, onBack }: { ids: string[]; onBack: () => void }) {
  const { act, busy, rows: all, withDraft } = useDesk();
  const save = useSaveSpecials();
  const rows = all.filter((r) => ids.includes(r.id) && !r.removed);
  const fill = rows[0] && fillOf(rows[0]);
  if (!fill) return <Back onClick={onBack} />;
  const texts = [...new Set(rows.map((r) => r.special ?? r.source.description).filter(Boolean))];
  const n = plural(rows.length, "student");
  return (
    <div className="sp-bench">
      <Words text={texts.slice(0, 3).join("\n")} rows={rows} />
      <FillParcel
        start={fill}
        rows={rows}
        save={`Save for ${n}`}
        onSave={async (fillFor) => (await save(rows, fillFor, { say: `Saved for ${n}` })) && onBack()}
      >
        <button
          type="button"
          className="ps-link"
          disabled={busy}
          onClick={async () => {
            const save = (list: ReturnType<typeof asItWas>[]) => withDraft((draft_id) => savePostSpecialsAction({ draft_id, rows: list }));
            const off = rows.map((r) => ({ row_id: r.id, special: null, ok: false, sets: 1, choices: [] }));
            if (await act(() => save(off), { say: `${n} ${rows.length === 1 ? "is" : "are"} off the special list`, undo: () => save(rows.map(asItWas)) })) onBack();
          }}
        >
          Take off the special list
        </button>
      </FillParcel>
      <Back onClick={onBack} />
    </div>
  );
}

const STEP = 40;

/** Tick everybody who gets the same tutes, then fill one parcel for all of them. */
export function PickSpecials({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const { cards, hues, rows } = useDesk();
  const save = useSaveSpecials();
  const [picked, setPicked] = useState<string[]>([]);
  const [filling, setFilling] = useState(false);
  const [find, setFind] = useState("");
  const [shown, setShown] = useState(STEP);
  const live = rows.filter((r) => !r.removed && !r.hold_reason && !r.source.one_off);
  const q = find.trim().toLowerCase();
  const list = live.filter((r) => !q || [r.display_name, r.city, r.phone1, r.phone2, r.source.description, r.source.stable_key].some((f) => f?.toLowerCase().includes(q)));
  const chosen = live.filter((r) => picked.includes(r.id));

  if (filling)
    return (
      <div className="sp-bench">
        <h2>{chosen.length === 1 ? `What does ${chosen[0].display_name} get?` : `What do these ${chosen.length} get?`}</h2>
        {chosen.length > 1 && <p className="ps-q mb-3 mt-1">{names(chosen)}</p>}
        <FillParcel
          start={{ whole: true, sets: 1, items: [] }}
          rows={chosen}
          save={`Save for ${plural(chosen.length, "student")}`}
          onSave={async (fillFor) => (await save(chosen, fillFor, { say: `${plural(chosen.length, "student")} added` })) && onDone()}
        />
        <Back onClick={() => setFilling(false)} />
      </div>
    );
  return (
    <div className="sp-bench">
      <h2>Who gets something different?</h2>
      <p className="ps-q mt-1">Tick everybody who gets the same tutes, then fill one parcel for all of them.</p>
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
      </div>
      <ul className="ps-specials dk-names">
        {list.slice(0, shown).map((r) => {
          const on = picked.includes(r.id);
          return (
            <li key={r.id}>
              <button type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((id) => id !== r.id) : [...picked, r.id])}>
                <FolderMark hue={hues.get(r.card_id) ?? 255} full />
                <span>
                  {r.display_name}
                  <small>{[cards.find((c) => c.id === r.card_id)?.name, r.city, r.special != null && "special already"].filter(Boolean).join(", ")}</small>
                </span>
                <span className="ps-check">
                  <PenTick on={on} />
                </span>
              </button>
            </li>
          );
        })}
        {!list.length && <li className="ps-q py-4 text-sm">{q ? `Nobody called “${find.trim()}”.` : "Add the class lists first."}</li>}
      </ul>
      {list.length > shown && (
        <button type="button" className="ps-link mt-3" onClick={() => setShown(shown + STEP * 2)}>
          Show more of the {plural(list.length, "student")}
        </button>
      )}
      <div className="ps-act">
        {chosen.length > 0 && (
          <motion.button type="button" className="ps-pill" initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={SPRING} onClick={() => setFilling(true)}>
            Fill the parcel for {chosen.length}
          </motion.button>
        )}
        <button type="button" className="ps-link" onClick={onBack}>
          Back
        </button>
      </div>
    </div>
  );
}
