"use client";

import { useState, type ReactNode } from "react";
import { MinusIcon, PlusIcon, SearchIcon } from "lucide-react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { Booklet, SOFT, SPRING } from "@/components/paper/kit";
import { plural, useDesk } from "@/components/post/desk/context";
import { Box } from "@/components/post/sheet/parcels";
import { monthLabel, shiftMonth } from "@/lib/core/month";
import type { BoxItem } from "@/lib/post/desk";
import { localPhone } from "@/lib/post/roster";

/** − 2 + */
export function Stepper({ value, min = 1, max = 10, label, disabled, onChange }: { value: number; min?: number; max?: number; label: string; disabled?: boolean; onChange: (n: number) => void }) {
  return (
    <span className="dk-stepper" role="group" aria-label={label}>
      <button type="button" aria-label="One less" disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>
        <MinusIcon className="size-3.5" />
      </button>
      <span className="ps-n" aria-live="polite">
        {value}
      </span>
      <button type="button" aria-label="One more" disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>
        <PlusIcon className="size-3.5" />
      </button>
    </span>
  );
}

export type LabelValues = { display_name: string; address: string; city: string; phone1: string; phone2: string };

/** What the database takes, or why it would refuse. */
export function labelToSave(v: LabelValues): { values: Omit<LabelValues, "phone1" | "phone2"> & { phone1: string | null; phone2: string | null } } | { problem: string } {
  if (!v.display_name.trim()) return { problem: "Write a name on the label." };
  if (!v.address.trim()) return { problem: "Write an address on the label." };
  const [one, two] = [localPhone(v.phone1), localPhone(v.phone2)];
  if (one.issue || two.issue) return { problem: "A phone number has 10 digits, like 0771234567. Fix it or leave it empty." };
  return { values: { display_name: v.display_name.trim(), address: v.address.trim(), city: v.city.trim(), phone1: one.phone, phone2: two.phone } };
}

/** The address label itself, to write on. The part that needs a look is marked with the highlighter. */
export function LabelToWrite({ value, onChange, mark = [], disabled, tag, children }: { value: LabelValues; onChange: (v: LabelValues) => void; mark?: (keyof LabelValues)[]; disabled?: boolean; tag?: ReactNode; children?: ReactNode }) {
  const set = (key: keyof LabelValues) => (e: { target: { value: string } }) => onChange({ ...value, [key]: e.target.value });
  const field = (key: Exclude<keyof LabelValues, "address">, name: string, max: number, tel = false) => (
    <input
      value={value[key]}
      aria-label={name}
      placeholder={name}
      maxLength={max}
      inputMode={tel ? "tel" : undefined}
      autoComplete="off"
      disabled={disabled}
      data-mark={mark.includes(key) ? "" : undefined}
      onChange={set(key)}
    />
  );
  return (
    <div className="ps-label dk-label">
      <p className="ps-to">
        <span>To</span>
        {tag}
      </p>
      <span className="dk-name">{field("display_name", "Name", 150)}</span>
      <textarea
        rows={Math.min(5, Math.max(2, Math.ceil(value.address.length / 32)))}
        value={value.address}
        aria-label="Address"
        placeholder="Address"
        maxLength={500}
        disabled={disabled}
        data-mark={mark.includes("address") ? "" : undefined}
        onChange={set("address")}
      />
      {field("city", "Nearest city", 100)}
      <span className="dk-phones">
        {field("phone1", "Phone", 20, true)}
        {field("phone2", "Second phone", 20, true)}
      </span>
      {children}
    </div>
  );
}

/** A plain label, to read. */
export function LabelToRead({ name, address, city, phones, mark = [], children }: { name: string; address: string; city: string; phones?: string; /** Lines under the highlighter. */ mark?: ("name" | "address" | "phone")[]; children?: ReactNode }) {
  const line = (key: (typeof mark)[number], text: string) => (mark.includes(key) ? <mark>{text}</mark> : text);
  return (
    <div className="ps-label">
      <b>{line("name", name)}</b>
      <p>{line("address", [address, city].filter(Boolean).join("\n") || "No address")}</p>
      {phones && <p className="ps-n">{line("phone", phones)}</p>}
      {children}
    </div>
  );
}

/** Which month's tutes? The posting month, the ones before it and the next one. */
export function MonthPick({ month, value, onPick }: { month: string; value?: string | null; onPick: (month: string) => void }) {
  const { busy } = useDesk();
  return (
    <div className="dk-months">
      {[-4, -3, -2, -1, 0, 1].map((d) => {
        const m = shiftMonth(month, d);
        return (
          <button key={m} type="button" disabled={busy} aria-pressed={m === value} aria-label={monthLabel(m)} onClick={() => onPick(m)}>
            <i />
            {monthLabel(m, "short").split(" ")[0]}
          </button>
        );
      })}
    </div>
  );
}

const same = (a: BoxItem[], b: BoxItem[]) => a.length === b.length && a.every((x) => b.some((y) => y.tute_id === x.tute_id && y.qty === x.qty));

/**
 * An open box and what stands in it. Tutes fly in from the shelf below and out again with a tap.
 * Nothing is saved until the button says so, because one box here can mean 200 parcels.
 */
export function BoxFill({
  items,
  save,
  always,
  empty,
  onSave,
  onChange,
}: {
  items: BoxItem[];
  /** The words on the button, for the number of tutes in the box. */
  save?: string;
  /** Offer the button without a change too. */
  always?: boolean;
  empty: string;
  onSave?: (items: BoxItem[]) => void;
  /** For a form that saves the box with its other fields. */
  onChange?: (items: BoxItem[]) => void;
}) {
  const { tutes, cards, canEdit, busy } = useDesk();
  const [box, setBox] = useState(items);
  // Saved answers from the server replace what is here, unless someone is half way through a change.
  const [from, setFrom] = useState(items);
  if (from !== items && !same(from, items)) {
    setFrom(items);
    if (same(box, from)) setBox(items);
  }
  const [shelf, setShelf] = useState(items.length === 0 && canEdit);
  const [find, setFind] = useState("");
  const byId = new Map(tutes.map((t) => [t.id, t]));
  const nameOf = (id: string) => {
    const known = byId.get(id) ?? cards.flatMap((c) => [...c.base, ...c.extras]).find((t) => t.tute_id === id);
    return { name: known?.name ?? "A tute no longer in stock", code: known?.code ?? "" };
  };
  const put = (next: BoxItem[]) => {
    setBox(next);
    onChange?.(next);
  };
  // What other classes get this month comes first: it is most likely what is wanted here.
  const used = new Set(cards.flatMap((c) => c.base.map((t) => t.tute_id)));
  const q = find.trim().toLowerCase();
  const rest = tutes
    .filter((t) => !box.some((b) => b.tute_id === t.id) && (!q || `${t.code} ${t.name}`.toLowerCase().includes(q)))
    .sort((a, b) => Number(used.has(b.id)) - Number(used.has(a.id)));
  const changed = !same(box, items);
  const rows = box.length > 4 ? [box.slice(0, Math.ceil(box.length / 2)), box.slice(Math.ceil(box.length / 2))] : [box];

  return (
    <LayoutGroup>
      <div className="ps-obj ps-pack dk-box">
        <Box width={250} open half="back" />
        <div className="ps-in-box">
          {rows.map((list, back, all) =>
            list.map((t, i) => {
              const at = i - (list.length - 1) / 2;
              const { name, code } = nameOf(t.tute_id);
              return (
                <span
                  key={t.tute_id}
                  style={{ transform: `translate(${at * Math.min(62, 210 / list.length)}px, ${all.length > 1 && back === 0 ? -46 : 0}px) rotate(${at * 5}deg)` }}
                >
                  <motion.span className="block" layoutId={`book-${t.tute_id}`} transition={SOFT}>
                    <Booklet code={code} name={name} width={62} />
                  </motion.span>
                </span>
              );
            }),
          )}
        </div>
        <Box width={250} open half="front" />
      </div>
      {box.length > 0 ? (
        <ul className="ps-need dk-in">
          <AnimatePresence initial={false}>
            {box.map((t) => {
              const { name } = nameOf(t.tute_id);
              return (
                <motion.li key={t.tute_id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
                  <span>{name}</span>
                  {canEdit ? (
                    <>
                      <Stepper value={t.qty} label={`Copies of ${name} in each parcel`} onChange={(qty) => put(box.map((x) => (x.tute_id === t.tute_id ? { ...x, qty } : x)))} />
                      <button type="button" className="ps-link" onClick={() => put(box.filter((x) => x.tute_id !== t.tute_id))}>
                        Take out
                      </button>
                    </>
                  ) : (
                    <span className="ps-n !flex-none">{t.qty}</span>
                  )}
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      ) : (
        <p className="ps-q">{empty}</p>
      )}
      {canEdit && (
        <div className="ps-act">
          {onSave && (changed || (always && box.length > 0)) && (
            <motion.button type="button" className="ps-pill" disabled={busy} onClick={() => onSave(box)} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={SPRING}>
              {save}
            </motion.button>
          )}
          {onSave && changed && items.length > 0 && (
            <button type="button" className="ps-link" onClick={() => put(items)}>
              Put it back
            </button>
          )}
          {!shelf && (
            <button type="button" className={changed || always ? "ps-link" : "ps-ghost"} onClick={() => setShelf(true)}>
              Add a tute
            </button>
          )}
        </div>
      )}
      {shelf && canEdit && (
        <div className="dk-shelf">
          <label>
            <SearchIcon className="size-4 shrink-0" aria-hidden />
            <input value={find} placeholder="Find a tute" aria-label="Find a tute to add" autoComplete="off" onChange={(e) => setFind(e.target.value)} />
            <button type="button" className="ps-link" onClick={() => setShelf(false)}>
              Close
            </button>
          </label>
          <ul>
            {rest.slice(0, 18).map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => box.length < 50 && put([...box, { tute_id: t.id, qty: 1 }])}>
                  <motion.span className="block" layoutId={`book-${t.id}`} transition={SOFT}>
                    <Booklet code={t.code} name={t.name} width={46} />
                  </motion.span>
                  <span>{t.name}</span>
                </button>
              </li>
            ))}
          </ul>
          {rest.length > 18 && <p className="ps-q">{plural(rest.length - 18, "more tute")}. Type a name to find one.</p>}
          {!rest.length && <p className="ps-q">{q ? `No tute called “${find.trim()}”.` : "Every tute is in the box."}</p>}
        </div>
      )}
    </LayoutGroup>
  );
}
