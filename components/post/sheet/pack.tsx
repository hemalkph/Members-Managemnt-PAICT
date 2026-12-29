"use client";

import { useEffect, useRef, useState } from "react";
import { MinusIcon, PlusIcon } from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import { Booklet, PenTick, SOFT, undoToast } from "@/components/paper/kit";
import { Box } from "@/components/post/sheet/parcels";
import { spoken, type Row } from "@/components/post/sheet/paper";
import { claimPostTrayAction, savePostPackedAction, undoPostPackedAction } from "@/lib/actions/post";
import { attempt } from "@/lib/core/action-result";
import { trayCode } from "@/lib/post/contents";
import type { PackingTray, TrayState } from "@/lib/post/queries";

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
  canPack,
  canTakeOver,
  onTray,
  onSync,
  onDone,
}: {
  row: Row;
  round: number;
  roundId: string;
  canPack: boolean;
  canTakeOver: boolean;
  onTray: TrayUpdate;
  onSync: () => void;
  /** The whole line is packed. */
  onDone: () => void;
}) {
  const { busy, save, undo } = usePackSave({ roundId, onTray, onSync });
  const [claiming, setClaiming] = useState(false);
  const other = row.busy;
  const open = row.trays.filter((t) => t.remaining > 0);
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

  const saveSpecials = async (list: PackingTray[]) => {
    const saved: TrayState[] = [];
    for (const t of list) {
      const next = await save(t, t.remaining);
      if (!next) break;
      saved.push(next);
    }
    if (!saved.length) return;
    undoToast(`${plural(saved.length, "special parcel")} packed`, async () => {
      for (const t of saved) await undo(t);
    });
    if (saved.length === open.length) onDone();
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

  return (
    <div className="ps-b">
      {!row.special && (
        <div className="ps-obj ps-pack">
          <Box width={250} open half="back" />
          <div className="ps-in-box">
            {(books.length > 4 ? [books.slice(0, Math.ceil(books.length / 2)), books.slice(Math.ceil(books.length / 2))] : [books]).map((list, back, all) =>
              list.map((b, i) => {
                const at = i - (list.length - 1) / 2;
                return (
                  <motion.span
                    key={b.tute_id}
                    initial={{ y: -90, opacity: 0 }}
                    // More than four stand in two rows, so every code can be read.
                    animate={{ x: at * Math.min(62, 210 / list.length), y: all.length > 1 && back === 0 ? -46 : 0, rotate: at * 5, opacity: 1 }}
                    transition={{ ...SOFT, delay: 0.05 * i }}
                  >
                    <Booklet code={b.code ?? ""} name={b.name} width={62} />
                  </motion.span>
                );
              }),
            )}
          </div>
          <Box width={250} open half="front" />
        </div>
      )}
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
      ) : row.special ? (
        <p className="ps-q">Each of these is different. Tick a parcel when its tutes are in.</p>
      ) : (
        <p className="ps-q">
          {plural(each, "tute")} in each parcel. Slide as you go, it saves by itself.
          {round > 1 && ` Labels in round ${round} start with ${round}, so they never mix with another round.`}
        </p>
      )}

      {row.special ? (
        <>
          <ul className="ps-specials">
            {row.trays.map((t) => {
              const done = t.remaining === 0;
              const what = t.items.map((i) => (i.qty > 1 ? `${i.name} × ${i.qty}` : i.name)).join(", ");
              return (
                <li key={t.tray}>
                  <button
                    type="button"
                    aria-pressed={done}
                    disabled={!usable || busy || (done && !t.undo)}
                    onClick={() => (done ? void undo(t) : void saveSpecials([t]))}
                  >
                    <span className="ps-letter">{trayCode(round, t.tray)}</span>
                    <span>
                      <span className="ps-books">
                        {t.items.map((i) => (
                          <Booklet key={i.tute_id} code={i.code ?? ""} name={i.name} width={29} plain />
                        ))}
                      </span>
                      {what}
                      {t.total > 1 && `, ${t.total} parcels`}
                    </span>
                    <span className="ps-check">
                      <PenTick on={done} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {usable && open.length > 1 && (
            <div className="ps-act">
              <button type="button" className="ps-ghost" disabled={busy} onClick={() => void saveSpecials(open)}>
                All {open.length} are packed
              </button>
            </div>
          )}
        </>
      ) : (
        usable && (
          <Slide
            key={row.trays[0].version}
            packed={row.packed}
            total={row.total}
            busy={busy}
            onSave={saveBulk}
            undo={row.trays[0].undo ? { qty: row.trays[0].undo, run: () => void undo(row.trays[0]) } : null}
          />
        )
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
