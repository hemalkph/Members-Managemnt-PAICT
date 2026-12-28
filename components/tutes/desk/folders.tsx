"use client";

import { useState, type CSSProperties } from "react";
import { PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Folder } from "@/components/paper/folder";
import { Booklet, PenTick, SOFT, SPRING, undoToast } from "@/components/paper/kit";
import { BenchTray } from "@/components/post/sheet/bench";
import { useTuteDesk } from "@/components/tutes/desk/context";
import { Num, Step, useNarrow } from "@/components/tutes/desk/parts";
import type { Giving } from "@/components/tutes/desk/use-giving";
import { giveHeadsAction, giveOwedTutesAction, takeBackTutesAction } from "@/lib/actions/tutes";
import { plural } from "@/lib/class-desk/todos";
import { formatDate } from "@/lib/core/format";
import { monthLabel } from "@/lib/core/month";
import type { GiveClass, GiveStudent, TuteSlip } from "@/lib/supabase/database.types";
import { folderLine, givingNow, isWaiting } from "@/lib/tutes/folders";

/** Every class as a folder with its tutes inside. When one is open the others stand small in a row above it. */
export function FolderRow({ openId, small, over, waiting }: { openId: string | null; small: boolean; over: string | null; waiting: (c: GiveClass) => number }) {
  const { classes, go, hues, tutes } = useTuteDesk();
  return (
    <div className="tt-folders" data-small={small ? "" : undefined}>
      {classes.map((c) => {
        const { text, done } = folderLine(c, waiting(c));
        const is = openId === c.id;
        return (
          <motion.button
            key={c.id}
            layout
            transition={SOFT}
            type="button"
            data-drop={c.id}
            aria-expanded={is}
            aria-label={`${c.name}, ${text}`}
            onClick={() => go(is ? null : { class: c.id })}
          >
            <Folder
              hue={hues.get(c.id) ?? 255}
              name={small ? undefined : c.name}
              books={is ? [] : c.tutes.map((t) => ({ code: tutes.get(t.id)?.code ?? "", name: tutes.get(t.id)?.name ?? "", cover: tutes.get(t.id)?.cover }))}
              over={over === c.id}
              away={done}
            >
              {done && !small && <i className="pk-done">Given</i>}
            </Folder>
            <span className="tt-under">
              {small && <b>{c.name}</b>}
              <span data-done={done ? "" : undefined}>{text}</span>
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}

/** An open folder: its tutes stick out of the top, the names are inside, and the slip is clipped to the side. */
export function OpenFolder({ c, giving, look, over, slip, next, onShelf }: { c: GiveClass; giving: Giving; /** A name to look for at once. */ look?: string; over: boolean; slip: TuteSlip | undefined; next: GiveClass | undefined; onShelf: () => void }) {
  const { canEdit, canPlan, free, go, hues, left, openTute, tutes } = useTuteDesk();
  const narrow = useNarrow();
  const [peek, setPeek] = useState(false);
  const waiting = giving.waiting(c);
  const paper = <Slip c={c} giving={giving} slip={slip} waiting={waiting} />;
  return (
    <motion.section
      className="tt-open"
      style={{ "--h": hues.get(c.id) ?? 255 } as CSSProperties}
      data-drop={c.id}
      data-over={over ? "" : undefined}
      aria-label={c.name}
      initial={{ opacity: 0, y: -46, scaleY: 0.72 }}
      animate={{ opacity: 1, y: 0, scaleY: 1 }}
      exit={{ opacity: 0, y: -30, scaleY: 0.86, transition: { duration: 0.13 } }}
      transition={SOFT}
    >
      <div className="tt-top">
        <h2>{c.name}</h2>
        <div className="tt-books">
          {c.tutes.map((t, i) => {
            const tute = tutes.get(t.id);
            if (!tute) return null;
            const need = t.later || !c.listed ? 0 : Math.max(c.students - t.given, 0);
            const short = Math.max(Math.min(need, waiting + t.owed) - free(t.id), 0);
            return (
              <motion.button
                key={t.id}
                type="button"
                data-at={`in-${t.id}`}
                data-later={t.later ? "" : undefined}
                initial={{ y: 90 }}
                animate={{ y: 0 }}
                whileHover={{ y: -12 }}
                transition={{ ...SOFT, delay: i * 0.05 }}
                aria-label={`${tute.name}, ${left(t.id)} left${t.later ? ", given later" : ""}`}
                onClick={() => openTute(`in-${t.id}`, t.id, { from: c.id })}
              >
                <span className="ps-n" data-short={short ? "" : undefined}>
                  {t.later ? "Later" : <Num value={left(t.id)} />}
                  {short > 0 && <small>{short} short</small>}
                </span>
                <Booklet code={tute.code} name={tute.name} cover={tute.cover} width={narrow ? 64 : 86} />
              </motion.button>
            );
          })}
          {canPlan && (
            <button type="button" className="tt-add" aria-label="Put another tute in this class" onClick={onShelf}>
              <PlusIcon className="size-4" />
            </button>
          )}
        </div>
        <button type="button" className="tt-close" aria-label="Close the folder" onClick={() => go(null)}>
          <XIcon className="size-4" />
        </button>
      </div>
      <div className="tt-body">
        <div className="min-w-0">
          <Inside c={c} giving={giving} look={look} waiting={waiting} next={next} canEdit={canEdit} canPlan={canPlan} />
        </div>
        {!narrow && paper}
      </div>
      {narrow && (
        <>
          <button type="button" className="tt-peek" onClick={() => setPeek(true)}>
            Tute slip
          </button>
          <BenchTray open={peek} title="Tute slip" onClose={() => setPeek(false)}>
            {paper}
          </BenchTray>
        </>
      )}
    </motion.section>
  );
}

function Inside({ c, giving, look, waiting, next, canEdit, canPlan }: { c: GiveClass; giving: Giving; look?: string; waiting: number; next: GiveClass | undefined; canEdit: boolean; canPlan: boolean }) {
  const { go, openTute, tutes } = useTuteDesk();
  const [find, setFind] = useState(look ?? "");
  const now = givingNow(c);
  const { students } = giving;
  const heads = Math.max(0, ...c.tutes.map((t) => t.heads));

  if (!c.tutes.length)
    return (
      <div className="tt-empty">
        <h3>Nothing in this folder yet</h3>
        <p>{canPlan ? "Drag a tute up from the shelf, or tap one and choose this class." : "The person who plans the classes puts its tutes in."}</p>
      </div>
    );
  if (!now.length)
    return (
      <div className="tt-empty">
        <h3>These tutes are given later</h3>
        <p>{canEdit ? "Tap a tute above when you start giving it." : "Nothing is given out yet."}</p>
      </div>
    );
  const uncounted = now.find((id) => tutes.get(id)?.status === "not_counted");
  if (uncounted)
    return (
      <div className="tt-empty">
        <h3>Count {tutes.get(uncounted)?.name} first</h3>
        <p>Then the page knows how many are left while you give them.</p>
        {canEdit && (
          <button type="button" className="tt-link" onClick={() => openTute(`in-${uncounted}`, uncounted, { from: c.id })}>
            Count it now
          </button>
        )}
      </div>
    );
  if (!c.listed || !c.students) return <Heads c={c} giving={giving} heads={heads} />;
  if (giving.error)
    return (
      <div className="tt-empty" role="alert">
        <h3>The names did not load</h3>
        <p>{giving.error}</p>
        <button type="button" className="tt-link" onClick={giving.retry}>
          Try again
        </button>
      </div>
    );

  const q = find.trim().toLowerCase();
  const shown = students?.filter((s) => !q || s.name.toLowerCase().includes(q) || (/^\d+$/.test(q) && s.end.endsWith(q.slice(-4))));
  // Two students with one name are told apart by the end of their phone number.
  const twice = new Set(students?.map((s) => s.name.toLowerCase()).filter((n, i, all) => all.indexOf(n) !== i));
  const code = (id: string) => tutes.get(id)?.code || tutes.get(id)?.name || "A tute";
  const firstWaiting = q ? shown?.find((s) => isWaiting(s, now)) : undefined;

  return (
    <>
      <div className="tt-bar">
        <p>
          <b className="ps-n">
            <Num value={waiting} />
          </b>{" "}
          {waiting ? (canEdit ? "waiting. Tap a name when they take their tutes." : "waiting") : "waiting. Everyone is ticked off."}
        </p>
        <label>
          <SearchIcon className="size-3.5 shrink-0" aria-hidden />
          <input
            value={find}
            placeholder="Find a name"
            aria-label="Find a name in this class"
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => setFind(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !firstWaiting || !canEdit) return;
              e.preventDefault();
              giving.give(c, firstWaiting.id);
              setFind("");
            }}
          />
        </label>
        {canEdit && waiting > 0 && !heads && (
          <button type="button" className="tt-link" disabled={!students} onClick={() => void giving.giveEveryone(c)}>
            Give everyone
          </button>
        )}
        {!waiting && next && (
          <button type="button" className="tt-link" onClick={() => go({ class: next.id })}>
            Open {next.name}
          </button>
        )}
      </div>
      {heads > 0 && <p className="tt-note">{heads} got theirs without a name. Tick only students who still need tutes.</p>}
      {c.tutes.map((t) => t.owed > 0 && <Owed key={t.id} c={c} tute={t.id} owed={t.owed} giving={giving} />)}
      <ul className="tt-names" aria-busy={!students}>
        {!students && Array.from({ length: Math.min(c.students, 18) }, (_, i) => <li key={i} className="tt-ghost" />)}
        {shown?.map((s) => (
          <Name
            key={s.id}
            s={s}
            on={!isWaiting(s, now)}
            first={s === firstWaiting}
            note={
              s.owed.length ? `${s.owed.map(code).join(", ")} later` : s.have.length && isWaiting(s, now) ? `Has ${s.have.map(code).join(", ")}` : ""
            }
            end={twice.has(s.name.toLowerCase()) ? s.end : ""}
            onTap={canEdit ? () => (isWaiting(s, now) ? giving.give(c, s.id) : giving.takeBack(c, s)) : undefined}
          />
        ))}
        {shown?.length === 0 && <li>Nobody called “{find.trim()}” in this class.</li>}
      </ul>
      {c.posted > 0 && <p className="tt-note">{plural(c.posted, "online student")} of this class get theirs by post.</p>}
    </>
  );
}

function Name({ s, on, first, note, end, onTap }: { s: GiveStudent; on: boolean; first: boolean; note: string; end: string; onTap?: () => void }) {
  return (
    <li>
      <button type="button" className="tt-name" aria-pressed={on} data-first={first ? "" : undefined} disabled={!onTap} onClick={onTap}>
        <span className="tt-dot">
          <PenTick on={on} />
        </span>
        <span>
          {s.name}
          {(note || end) && <small>{[end && `Phone ends ${end}`, note].filter(Boolean).join(", ")}</small>}
        </span>
      </button>
    </li>
  );
}

/** Students who came when the shelf was empty. */
function Owed({ c, tute, owed, giving }: { c: GiveClass; tute: string; owed: number; giving: Giving }) {
  const { canEdit, free, month, openTute, tutes } = useTuteDesk();
  const t = tutes.get(tute);
  if (!t) return null;
  const can = Math.min(Math.max(free(tute), 0), owed);
  return (
    <p className="tt-note tt-owed">
      <Booklet code={t.code} name={t.name} cover={t.cover} width={18} plain />
      <span>
        {plural(owed, "student")} still {owed === 1 ? "needs" : "need"} {t.name}
      </span>
      {canEdit &&
        (can > 0 ? (
          <button
            type="button"
            className="tt-link"
            disabled={giving.saving}
            onClick={() => giving.run(c.id, () => giveOwedTutesAction({ class_id: c.id, month, tute_id: tute }))}
          >
            Give {can} now
          </button>
        ) : (
          <button type="button" className="tt-link" onClick={() => openTute(`in-${tute}`, tute, { from: c.id })}>
            Count or order
          </button>
        ))}
    </p>
  );
}

/** No list for this month: count the room instead. */
function Heads({ c, giving, heads }: { c: GiveClass; giving: Giving; heads: number }) {
  const { canEdit, free, month, tutes } = useTuteDesk();
  const [n, setN] = useState(30);
  const now = givingNow(c);
  const short = now.find((t) => free(t) < n);
  const give = () => {
    const request_id = crypto.randomUUID();
    giving.run(
      c.id,
      () => giveHeadsAction({ class_id: c.id, month, tute_ids: now, heads: n, request_id }),
      () => undoToast(`Given to ${plural(n, "student")}`, () => giving.run(c.id, () => takeBackTutesAction({ class_id: c.id, month, request_id }))),
    );
  };
  return (
    <div className="tt-empty">
      <h3>{heads ? `${plural(heads, "student")} got theirs` : c.posted ? "Everybody here gets theirs by post" : "How many students are here?"}</h3>
      <p>
        {c.posted
          ? `The ${monthLabel(month, "short")} list has only online students.`
          : `This class has no paid list for ${monthLabel(month, "short")}, so count the room${heads ? " when more come" : ""}.`}
      </p>
      {canEdit && (
        <div className="tt-heads">
          <Step value={n} label="Students in the room" min={1} max={5000} disabled={giving.saving} onChange={setN} />
          <button type="button" className="ps-pill" disabled={!n || Boolean(short) || giving.saving} onClick={give}>
            Give to {n}
          </button>
        </div>
      )}
      {canEdit && short && (
        <p>
          Only {Math.max(free(short), 0)} of {tutes.get(short)?.name} are free.
        </p>
      )}
    </div>
  );
}

/** The slip that writes itself while names are ticked. */
function Slip({ c, giving, slip, waiting }: { c: GiveClass; giving: Giving; slip: TuteSlip | undefined; waiting: number }) {
  const { today, tutes } = useTuteDesk();
  const heads = Math.max(0, ...c.tutes.map((t) => t.heads));
  const given = c.listed && c.students ? (givingNow(c).length ? c.students - waiting : 0) : heads;
  return (
    <motion.aside className="ps-paper tt-slip" initial={{ y: -24, rotate: 2.5 }} animate={{ y: 0, rotate: 0.6 }} transition={{ ...SOFT, delay: 0.08 }} aria-label="Tute slip">
      <span className="tt-clip" aria-hidden />
      <div className="ps-holes" />
      <div className="tt-slip-in">
        <p className="ps-head">
          <b>Tute slip</b>
          {slip && <span className="ps-red">{slip.no}</span>}
        </p>
        <dl>
          <dt>Class</dt>
          <dd>{c.name}</dd>
          <dt>Date</dt>
          <dd>{formatDate(today)}</dd>
          <dt>Given to</dt>
          <dd className="ps-n">
            <Num value={given} />
            {c.listed && c.students > 0 && <span> of {c.students}</span>}
          </dd>
        </dl>
        <ul>
          {c.tutes.map((t) => (
            <li key={t.id}>
              <span>{tutes.get(t.id)?.name}</span>
              <span className="ps-n">
                <Num value={t.given + giving.movedOf(t.id, c.id)} />
              </span>
              {t.owed > 0 && <em>{t.owed} to give when copies come</em>}
              {t.later && <em>Given later</em>}
            </li>
          ))}
        </ul>
        <ol>
          <AnimatePresence initial={false} mode="popLayout">
            {giving.recent.map((s) => (
              <motion.li layout key={s.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
                <PenTick on />
                {s.name}
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
        {given > 0 && waiting === 0 && c.listed && (
          <motion.i className="tt-stamp" initial={{ scale: 2.4, opacity: 0, rotate: -22 }} animate={{ scale: 1, opacity: 1, rotate: -9 }} transition={SPRING}>
            Given
          </motion.i>
        )}
      </div>
    </motion.aside>
  );
}
