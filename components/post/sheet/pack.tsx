"use client";

import { useEffect, useRef, useState } from "react";
import { MinusIcon, PlusIcon } from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import type { StudioLabel } from "@/components/post/label-sheet";
import { Booklet, PenTick, undoToast } from "@/components/paper/kit";
import { Fan, Parcel } from "@/components/post/sheet/parcels";
import { spoken, type Row } from "@/components/post/sheet/paper";
import { claimPostTrayAction, savePostPackedAction, undoPostPackedAction } from "@/lib/actions/post";
import { attempt } from "@/lib/core/action-result";
import { trayCode } from "@/lib/post/contents";
import type { PackingTray, TrayState } from "@/lib/post/queries";
import { packLines, specialPacks } from "@/lib/post/special";

export const rackPlace = (shelf: number | null, slot: number | null) =>
  [shelf !== null && `Shelf ${shelf}`, slot !== null && `slot ${slot}`].filter(Boolean).join(", ");

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export type TrayUpdate = (tray: number, next: TrayState, opts: { undo: number | null }) => void;

/** Saving and undoing packed counts, one at a time. */
export function usePackSave({ roundId, onTray, onSync }: { roundId: string; onTray: TrayUpdate; onSync: () => void }) {
  const [busy, setBusy] = useState(false);
  // One request ID per save, kept after a failure so pressing again after a lost connection counts once.
  const requests = useRef(new Map<number, { key: string; id: string }>());

  const call = async (tray: number, key: string, send: (requestId: string) => ReturnType<typeof savePostPackedAction>, undo: number | null) => {
    if (requests.current.get(tray)?.key !== key) requests.current.set(tray, { key, id: crypto.randomUUID() });
    const requestId = requests.current.get(tray)!.id;
    setBusy(true);
    const res = await attempt(() => send(requestId));
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      onSync();
      return null;
    }
    requests.current.delete(tray);
    onTray(tray, res.data!, { undo });
    return res.data!;
  };

  return {
    busy,
    save: (t: Pick<PackingTray, "tray" | "version">, qty: number) =>
      call(
        t.tray,
        `save:${t.version}:${qty}`,
        (request_id) => savePostPackedAction({ round_id: roundId, tray: t.tray, qty, version: t.version, request_id }),
        qty,
      ),
    undo: (t: Pick<PackingTray, "tray" | "version">) =>
      call(
        t.tray,
        `undo:${t.version}`,
        (request_id) => undoPostPackedAction({ round_id: roundId, tray: t.tray, version: t.version, request_id }),
        null,
      ),
  };
}

export function Pack({
  row,
  round,
  roundId,
  month,
  labels,
  canPack,
  canTakeOver,
  onTray,
  onSync,
  onClosing,
  onDone,
}: {
  row: Row;
  round: number;
  roundId: string;
  /** "2026-12" */
  month: string;
  /** The labels of this line, empty for people who may not see names. */
  labels: Pick<StudioLabel, "tray" | "name" | "city">[];
  canPack: boolean;
  canTakeOver: boolean;
  onTray: TrayUpdate;
  onSync: () => void;
  /** A special parcel is closing on the screen, so the bench waits. */
  onClosing: (on: boolean) => void;
  /** The whole line is packed. */
  onDone: () => void;
}) {
  const { busy, save, undo } = usePackSave({ roundId, onTray, onSync });
  const [claiming, setClaiming] = useState(false);
  const other = row.busy;
  const books = row.trays[0].items;
  const each = books.reduce((n, b) => n + b.qty, 0);
  const usable = canPack && !other;

  const saveBulk = async (qty: number) => {
    const next = await save(row.trays[0], qty);
    if (!next) return false;
    undoToast(`${plural(qty, "parcel")} packed`, () => void undo(next));
    if (next.remaining === 0) onDone();
    return true;
  };

  const takeOver = async () => {
    setClaiming(true);
    for (const t of row.trays.filter((x) => x.owner && !x.mine && x.remaining > 0)) {
      const res = await attempt(() => claimPostTrayAction({ round_id: roundId, tray: t.tray, takeover: true }));
      if (!res.ok) toast.error(res.error);
    }
    setClaiming(false);
    onSync();
  };

  if (row.special && usable) return <PackSpecials row={row} round={round} month={month} labels={labels} busy={busy} save={save} undo={undo} onClosing={onClosing} onDone={onDone} />;

  return (
    <div className="ps-b">
      {!row.special && <Parcel books={books.map((b) => ({ ...b, code: b.code ?? "" }))} width={176} />}
      <h2>Pack {spoken(row)}</h2>
      {other ? (
        <>
          <p className="ps-q">{other} is packing this one now, so the same parcels are not counted twice.</p>
          {canTakeOver && (
            <div className="ps-act">
              <button type="button" className="ps-ghost" disabled={claiming} onClick={() => void takeOver()}>
                Take over from {other}
              </button>
            </div>
          )}
        </>
      ) : !canPack ? (
        <p className="ps-q">
          {row.packed} of {row.total} packed so far. The packing team marks this one.
        </p>
      ) : (
        <p className="ps-q">
          {plural(each, "tute")} in each parcel. Slide as you go, it saves by itself.
          {round > 1 && ` Labels in round ${round} start with ${round}, so they never mix with another round.`}
        </p>
      )}

      {usable && (
          <Slide
            key={row.trays[0].version}
            packed={row.packed}
            total={row.total}
            busy={busy}
            onSave={saveBulk}
            undo={row.trays[0].undo ? { qty: row.trays[0].undo, run: () => void undo(row.trays[0]) } : null}
          />
      )}

      {!row.special && (
        <ul className="ps-need">
          {books.map((b) => (
            <li key={b.tute_id}>
              <Booklet code={b.code ?? ""} name={b.name} width={29} plain />
              <span>
                {b.name}
                {b.qty > 1 && ` × ${b.qty}`}
                <small>{rackPlace(b.rack_shelf, b.rack_slot) || "No place on the rack yet"}</small>
              </span>
              <span className="ps-q ps-n">{b.qty * (row.total - row.packed)} to fetch</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** How long a special parcel is seen closing before the next one comes. */
const CLOSING = 2100;

/** Special parcels, one kind at a time: what goes in, what stays out, and who gets them. */
function PackSpecials({
  row,
  round,
  month,
  labels,
  busy,
  save,
  undo,
  onClosing,
  onDone,
}: Pick<Parameters<typeof Pack>[0], "row" | "round" | "month" | "labels" | "onClosing" | "onDone"> & Omit<ReturnType<typeof usePackSave>, "busy"> & { busy: boolean }) {
  const packs = specialPacks(row.trays);
  const [picked, setPicked] = useState<string | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leave = useRef(onClosing);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      leave.current(false);
    },
    [],
  );
  const now = packs.find((p) => p.key === (closing ?? picked)) ?? packs.find((p) => p.left > 0) ?? packs[0];
  const letters = (p: typeof now) => [p.trays[0], p.trays.at(-1)!].map((t) => trayCode(round, t.tray));
  const codes = (p: typeof now) => (p.trays.length > 1 ? letters(p).join(" to ") : letters(p)[0]);
  const own = labels.filter((l) => now.trays.some((t) => t.tray === l.tray));
  const lines = packLines(now.trays[0], month);
  const packed = now.left === 0;

  const pack = async () => {
    onClosing(true);
    setClosing(now.key);
    const last = packs.every((p) => p === now || p.left === 0);
    const saved: TrayState[] = [];
    for (const t of now.trays.filter((x) => x.remaining > 0)) {
      const next = await save(t, t.remaining);
      if (!next) break;
      saved.push(next);
    }
    const stop = () => {
      clearTimeout(timer.current);
      setClosing(null);
      onClosing(false);
    };
    if (!saved.length) return stop();
    undoToast(`${plural(saved.length, "special parcel")} packed`, async () => {
      stop();
      for (const t of saved) await undo(t);
    });
    if (saved.length < now.trays.filter((x) => x.remaining > 0).length) return stop();
    timer.current = setTimeout(() => {
      setPicked(null);
      stop();
      if (last) onDone();
    }, CLOSING);
  };

  return (
    <div className="sp-bench">
      <Parcel
        key={now.key}
        books={now.trays[0].items.map((b) => ({ ...b, code: b.code ?? "" }))}
        closed={packed || closing === now.key}
        label={{ code: `${letters(now)[0]}-001`, name: own[0]?.name, city: own[0]?.city }}
        width={188}
      />
      <h2 className="mt-3">{now.total > 1 ? `${now.total} parcels the same` : "One parcel"}</h2>
      <p className="ps-q mt-1">{[codes(now), ...own.map((l) => l.name)].join(", ")}</p>
      <ul className="sp-in">
        {lines.map((l) => (
          <li key={l.key} className={l.out ? "sp-off" : undefined}>
            <Fan books={l.items} />
            <div>
              <span>{l.name}</span>
              {l.note && <small className={l.out ? "sp-no" : undefined}>{l.note}</small>}
            </div>
          </li>
        ))}
      </ul>
      <div className="ps-act">
        {packed && closing !== now.key ? (
          now.trays.every((t) => t.undo) && (
            <button
              type="button"
              className="ps-link"
              disabled={busy}
              onClick={async () => {
                for (const t of now.trays) await undo(t);
              }}
            >
              {now.total > 1 ? "These are not packed yet" : "This one is not packed yet"}
            </button>
          )
        ) : (
          <button type="button" className="ps-pill" disabled={busy || closing === now.key} onClick={() => void pack()}>
            {now.total > 1 ? `All ${now.total} are packed` : "Packed"}
          </button>
        )}
      </div>
      {packs.length > 1 && (
        <ul className="ps-specials sp-packs">
          {packs.map((p) => (
            <li key={p.key}>
              <button type="button" aria-current={p === now ? "true" : undefined} disabled={closing !== null} onClick={() => setPicked(p.key)}>
                <span className="ps-letter">{codes(p)}</span>
                <span>
                  {packLines(p.trays[0], month).filter((l) => !l.out).map((l) => l.brief).join(", ")}
                  <small>{[...p.trays[0].classes.map((c) => c.name), plural(p.trays[0].items.reduce((n, i) => n + i.qty, 0), "tute")].join(", ")}</small>
                </span>
                <b className="ps-n">{p.total}</b>
                <span className="ps-check">
                  <PenTick on={p.left === 0} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const WAIT = 900;

/**
 * Slide, step or type the arrow keys to the number packed so far; it saves a moment after the last move.
 * Parcels already saved can't be slid back: Undo does that, because the database keeps every save.
 */
function Slide({
  packed,
  total,
  busy,
  onSave,
  undo,
}: {
  packed: number;
  total: number;
  busy: boolean;
  onSave: (qty: number) => Promise<boolean>;
  undo: { qty: number; run: () => void } | null;
}) {
  const [value, setValue] = useState(packed);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saving = useRef(false);

  const commit = async (n: number) => {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (n <= packed || saving.current) return;
    saving.current = true;
    const ok = await onSave(n - packed);
    saving.current = false;
    // After a refusal the slider keeps the number, so one press on "Save" is enough.
    if (!ok) setFailed(true);
  };
  const [failed, setFailed] = useState(false);
  const move = (n: number, wait = WAIT) => {
    const next = Math.min(total, Math.max(packed, n));
    setValue(next);
    setFailed(false);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void commit(next), wait);
  };

  // Leaving with a number not saved yet saves it.
  const last = useRef<() => void>(undefined);
  useEffect(() => {
    last.current = () => {
      if (timer.current) void commit(value);
    };
  });
  useEffect(() => () => last.current?.(), []);

  const at = (e: React.PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * total);
  };
  const drag = (e: React.PointerEvent<HTMLElement>) => {
    clearTimeout(timer.current);
    timer.current = undefined;
    setFailed(false);
    setValue(Math.min(total, Math.max(packed, at(e))));
  };

  return (
    <>
      <div className="ps-act ps-slide">
        <button type="button" className="ps-step" aria-label="One less" disabled={busy || value <= packed} onClick={() => move(value - 1)}>
          <MinusIcon className="size-4" />
        </button>
        <div
          className="ps-scrub"
          role="slider"
          tabIndex={0}
          aria-label="Packed so far"
          aria-valuemin={packed}
          aria-valuemax={total}
          aria-valuenow={value}
          aria-valuetext={`${value} of ${total} packed`}
          aria-disabled={busy}
          onKeyDown={(e) => {
            const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10, End: total, Home: -total }[e.key];
            if (e.key === "Enter") void commit(value);
            if (!step || busy) return;
            e.preventDefault();
            move(value + step);
          }}
          onPointerDown={(e) => {
            if (busy) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag(e);
          }}
          onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && drag(e)}
          onPointerUp={(e) => !busy && move(at(e))}
          onPointerCancel={() => move(value)}
        >
          <motion.i initial={false} animate={{ width: `${(value / total) * 100}%` }} transition={{ type: "spring", stiffness: 600, damping: 46 }} />
          <span>
            <SlidingNumber number={value} className="font-sans" /> of {total} packed
          </span>
        </div>
        <button type="button" className="ps-step" aria-label="One more" disabled={busy || value >= total} onClick={() => move(value + 1)}>
          <PlusIcon className="size-4" />
        </button>
        <button
          type="button"
          className="ps-ghost"
          disabled={busy}
          onClick={() => {
            const n = failed ? value : total;
            setValue(n);
            void commit(n);
          }}
        >
          {failed ? `Save ${value - packed}` : "All packed"}
        </button>
      </div>
      {undo && (
        <div className="ps-act">
          <button type="button" className="ps-link" disabled={busy} onClick={undo.run}>
            Take back the last {undo.qty}
          </button>
        </div>
      )}
    </>
  );
}
