"use client";

import { useRef, useState } from "react";
import { PlusIcon } from "lucide-react";
import { motion } from "motion/react";
import { Booklet, SPRING } from "@/components/paper/kit";
import { useTuteDesk, type Tute } from "@/components/tutes/desk/context";
import { Num } from "@/components/tutes/desk/parts";
import { countTutesAction } from "@/lib/actions/tutes";
import { parseCount } from "@/lib/class-desk/count";
import { plural } from "@/lib/class-desk/todos";
import { shelfNote } from "@/lib/tutes/folders";

/** The folder under the finger, if any. */
const under = (e: MouseEvent | TouchEvent | PointerEvent): string | null => {
  if (!("clientX" in e)) return null;
  const hit = document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest<HTMLElement>("[data-drop]"));
  return hit.find(Boolean)?.dataset.drop ?? null;
};

/** Every tute as a pile of copies on a plank. Drag one up into a folder, or tap it. */
export function Shelf({ onOver }: { onOver: (classId: string | null) => void }) {
  const { act, attach, busy, canEdit, canPlan, openTute, tutes } = useTuteDesk();
  const [counts, setCounts] = useState<Record<string, string> | null>(null);
  const [away, setAway] = useState(false);
  const all = [...tutes.values()];
  const stored = all.filter((t) => !t.is_active).length;
  const shown = all
    .filter((t) => t.is_active || away)
    .sort((a, b) => Number(b.is_active) - Number(a.is_active) || (a.place && b.place ? a.place.shelf.localeCompare(b.place.shelf, "en", { numeric: true }) || (a.place.slot ?? 0) - (b.place.slot ?? 0) : 0));
  const typed = Object.entries(counts ?? {}).filter(([, v]) => v.trim());
  const wrong = typed.some(([, v]) => parseCount(v) === null);

  return (
    <section className="tt-shelf" id="shelf" aria-label="Shelf">
      <div className="tt-shelf-head">
        <h2>Shelf</h2>
        {counts ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!typed.length) return setCounts(null);
              void act(() => countTutesAction(typed.map(([id, v]) => ({ tute_id: id, counted: parseCount(v)! })))).then((ok) => ok && setCounts(null));
            }}
            id="shelf-count"
          >
            <span className="ps-q">Type what you count. Leave out the ones you skip.</span>
            <button type="button" className="tt-link" onClick={() => setCounts(null)}>
              Stop
            </button>
            <button type="submit" className="ps-pill" disabled={busy || wrong || !typed.length}>
              Save {typed.length ? plural(typed.length, "count") : "counts"}
            </button>
          </form>
        ) : (
          <span>
            {canEdit && tutes.size > 0 && (
              <button type="button" className="tt-link" onClick={() => setCounts({})}>
                Count the shelf
              </button>
            )}
            {stored > 0 && (
              <button type="button" className="tt-link" onClick={() => setAway(!away)}>
                {away ? "Hide" : "Show"} {stored} put away
              </button>
            )}
          </span>
        )}
      </div>
      <ul className="tt-planks">
        {shown.map((t) => (
          <Pile
            key={t.tute_id}
            t={t}
            count={counts ? (counts[t.tute_id] ?? "") : null}
            onCount={(v) => setCounts({ ...counts, [t.tute_id]: v })}
            drag={canPlan && t.is_active && !counts}
            onOver={onOver}
            onDrop={(c) => attach(c, t.tute_id)}
          />
        ))}
        {canEdit && !counts && (
          <li className="tt-pile">
            <button type="button" className="tt-slot" data-at="new" aria-label="New tute" onClick={() => openTute("new", null, { page: "new" })}>
              <PlusIcon className="size-4" />
            </button>
            <i className="tt-plank" />
            <span className="tt-of">
              <small>New tute</small>
            </span>
          </li>
        )}
      </ul>
    </section>
  );
}

function Pile({ t, count, onCount, drag, onOver, onDrop }: { t: Tute; count: string | null; onCount: (v: string) => void; drag: boolean; onOver: (classId: string | null) => void; onDrop: (classId: string) => void }) {
  const { free, left, need, openTute } = useTuteDesk();
  // Letting go of a tute also counts as a click on it.
  const moved = useRef(false);
  const [held, setHeld] = useState(false);
  const copies = left(t.tute_id);
  const note = t.is_active ? shelfNote(t, free(t.tute_id), need(t.tute_id)) : null;
  const at = `on-${t.tute_id}`;
  return (
    <li className="tt-pile" data-away={t.is_active ? undefined : ""} data-held={held ? "" : undefined}>
      <motion.button
        type="button"
        className="tt-take"
        data-at={at}
        aria-label={`${t.name}, ${t.status === "not_counted" ? "not counted" : plural(copies, "copy", "copies")}${note ? `, ${note.text}` : ""}`}
        drag={drag}
        dragSnapToOrigin
        dragMomentum={false}
        dragElastic={1}
        whileDrag={{ scale: 0.92, rotate: -6 }}
        transition={SPRING}
        onDragStart={() => {
          moved.current = true;
          setHeld(true);
        }}
        onDrag={(e) => onOver(under(e))}
        onDragEnd={(e) => {
          const c = under(e);
          onOver(null);
          setHeld(false);
          setTimeout(() => (moved.current = false), 40);
          if (c) onDrop(c);
        }}
        onClick={() => !moved.current && openTute(at, t.tute_id)}
      >
        <Booklet code={t.code} name={t.name} cover={t.cover} width={62} />
      </motion.button>
      <span className="tt-paper-pile" aria-hidden>
        {Array.from({ length: Math.min(9, Math.ceil(Math.max(copies, 0) / 24)) }, (_, i) => (
          <motion.i key={i} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ marginLeft: ((i * 7) % 5) - 2 }} />
        ))}
      </span>
      <i className="tt-plank" />
      <span className="tt-of">
        {count === null ? (
          <b className="ps-n" data-tone={note?.tone}>
            {t.status === "not_counted" ? "?" : <Num value={copies} />}
          </b>
        ) : (
          <input inputMode="numeric" value={count} placeholder={t.status === "not_counted" ? "?" : String(copies)} aria-label={`${t.name}, copies on the shelf`} aria-invalid={count.trim() !== "" && parseCount(count) === null} form="shelf-count" onChange={(e) => onCount(e.target.value)} />
        )}
        <small>{t.name}</small>
        {note && count === null && <small data-tone={note.tone}>{note.text}</small>}
      </span>
    </li>
  );
}
