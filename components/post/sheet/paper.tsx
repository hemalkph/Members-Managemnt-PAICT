"use client";

import { useState, type ReactNode, type Ref } from "react";
import Link from "next/link";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import { Booklet, PenTick, SOFT } from "@/components/paper/kit";
import { APP_TIME_ZONE } from "@/lib/core/month";
import type { LineStage, SheetLine } from "@/lib/post/posting-sheet";

export type Row = SheetLine & { stage: LineStage; unprinted: number | null };

/** The line inside a sentence: "Pack the special parcels". */
export const spoken = (row: Pick<Row, "special" | "name">) => (row.special ? "the special parcels" : row.name);

/** What a line still needs, in the words on the button that does it. */
export function todoText(row: Row, can: { label: boolean }): string {
  if (row.busy) return `${row.busy} is packing`;
  if (row.stage === "pack") return row.packed ? `${row.total - row.packed} left to pack` : "Pack";
  if (row.stage === "ready") return "Ready";
  if (!can.label) return "Packed, labels next";
  if (row.stage === "stick") return "Stick labels";
  return row.unprinted !== null && row.unprinted < row.total ? `Print ${row.unprinted} label${row.unprinted === 1 ? "" : "s"}` : "Print labels";
}

const shortDate = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: APP_TIME_ZONE }).format(new Date(iso));

/** Four booklets fit beside the name; a longer list shows three and counts the rest. */
const fits = (n: number) => (n > 4 ? 3 : n);

export type SheetTab = { id: string; label: string; href?: string };

/** The tabs sticking out above the paper. */
export function PaperTabs({ tabs, here }: { tabs: SheetTab[]; here: string }) {
  return (
    <nav className="ps-tabs" aria-label="Sheets this month">
      {tabs.map((t) =>
        t.id === here ? (
          <span key={t.id} aria-current="page">
            {t.label}
          </span>
        ) : (
          <Link key={t.id} href={t.href ?? `/admin/post/${t.id}`}>
            {t.label}
          </Link>
        ),
      )}
    </nav>
  );
}

/** The posting sheet. Everything else on the page follows it, and the yellow mark says what is next. */
export function Paper({
  tabs,
  roundId,
  month,
  corner,
  rows,
  marked,
  can,
  onOpen,
  posted,
  cancelled,
  receipt,
  onReceipt,
  onReceiptDone,
  stamp,
  spotRef,
}: {
  tabs: SheetTab[];
  roundId: string;
  /** "Dec 26" */
  month: string;
  corner: ReactNode;
  rows: Row[];
  /** The key of the line under the highlighter. */
  marked: string | null;
  can: { label: boolean };
  onOpen: (key: string) => void;
  /** When the round went out. */
  posted: string | null;
  cancelled: boolean;
  /** Null for people who don't see money. */
  receipt: string | null;
  onReceipt: (value: string) => void;
  onReceiptDone: () => void;
  /** Set when every parcel is ready and this person may stamp. */
  stamp: (() => Promise<boolean>) | null;
  spotRef: Ref<HTMLDivElement>;
}) {
  const total = rows.reduce((n, r) => n + r.total, 0);
  const numbers = rows.reduce((n, r) => n + r.numbers, 0);
  return (
    <LayoutGroup id="posting-sheet">
      <div className="ps-top">
        <PaperTabs tabs={tabs} here={roundId} />
        <div className="ps-corner">{corner}</div>
      </div>
      <div className="ps-paper">
        <div className="ps-holes" />
        <div className="ps-in">
          <div className="ps-head">
            <h2>Posting sheet</h2>
            <span className="ps-red">{month}</span>
          </div>
          <div className="ps-cols" aria-hidden>
            <span>Packed</span>
            <span>Label</span>
          </div>
          <ul className="ps-lines">
            {rows.map((r) => {
              const left = r.total - r.numbers;
              const adding = Boolean(posted && left && can.label);
              const todo = cancelled ? "Cancelled" : adding ? `${left} number${left === 1 ? "" : "s"} to add` : posted ? "Posted" : todoText(r, can);
              const books = [...new Map(r.trays.flatMap((t) => t.items).map((i) => [i.tute_id, i])).values()];
              return (
                <li key={r.key}>
                  <button
                    type="button"
                    className="ps-row"
                    aria-current={marked === r.key ? "step" : undefined}
                    aria-label={`${r.letter}, ${r.name}, ${r.total} parcel${r.total === 1 ? "" : "s"}, ${todo}`}
                    onClick={() => onOpen(r.key)}
                  >
                    {marked === r.key && (
                      <motion.span layoutId="mark" className="ps-mark" transition={{ type: "spring", stiffness: 260, damping: 30 }} />
                    )}
                    <span className="ps-letter">{r.letter}</span>
                    <span className="ps-who">
                      <b>{r.name}</b>
                      <span className="ps-do" data-ready={!adding && r.stage === "ready" ? "" : undefined}>
                        {todo}
                      </span>
                    </span>
                    <span className="ps-books">
                      {books.slice(0, fits(books.length)).map((b) => (
                        <Booklet key={b.tute_id} code={b.code ?? ""} name={b.name} width={29} plain />
                      ))}
                      {books.length > 4 && <small>+{books.length - 3}</small>}
                    </span>
                    <span className="ps-count ps-n">{r.total}</span>
                    <span className="ps-check">
                      <PenTick on={r.packed >= r.total} />
                    </span>
                    <span className="ps-check">
                      <PenTick on={r.labelled >= r.total} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="ps-foot">
            <dl>
              <dt>Parcels</dt>
              <dd>
                <SlidingNumber number={total} className="font-sans" />
              </dd>
              {receipt !== null && (
                <>
                  <dt>
                    <label htmlFor="ps-receipt">Receipt, Rs</label>
                  </dt>
                  <dd>
                    <input
                      id="ps-receipt"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0.00"
                      value={receipt}
                      onChange={(e) => onReceipt(e.target.value.replace(/[^\d.,]/g, "").slice(0, 14))}
                      onBlur={onReceiptDone}
                      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                    />
                  </dd>
                </>
              )}
              <dt>Numbers</dt>
              <dd>
                <SlidingNumber number={numbers} className="font-sans" />
                <span> of {total}</span>
              </dd>
            </dl>
            <div className="ps-spot" ref={spotRef}>
              {posted ? <Postmark date={shortDate(posted)} /> : !stamp && <span className="ps-dashed">{cancelled ? "Cancelled" : "Stamp when posted"}</span>}
              <AnimatePresence>{stamp && !posted && <Stamper key="stamper" onStamp={stamp} />}</AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </LayoutGroup>
  );
}

function Postmark({ date }: { date: string }) {
  return (
    <motion.svg
      className="ps-postmark"
      viewBox="0 0 120 120"
      role="img"
      aria-label={`Posted ${date}`}
      initial={{ scale: 0.96, opacity: 0, rotate: -12 }}
      animate={{ scale: 1, opacity: 0.9, rotate: -12 }}
      transition={{ duration: 0.08 }}
    >
      <defs>
        <path id="ps-arc" d="M60 60m-43 0a43 43 0 0 1 86 0" />
      </defs>
      <circle cx="60" cy="60" r="55" />
      <circle cx="60" cy="60" r="34" />
      <text>
        <textPath href="#ps-arc" startOffset="50%">
          Speed Post
        </textPath>
      </text>
      <text x="60" y="58" className="ps-date">
        {date}
      </text>
      <text x="60" y="73">
        Posted
      </text>
    </motion.svg>
  );
}

/** The rubber stamp. It stays pressed while the round is being posted and lifts again if that fails. */
function Stamper({ onStamp }: { onStamp: () => Promise<boolean> }) {
  const [down, setDown] = useState(false);
  return (
    <motion.button
      type="button"
      className="ps-stamper"
      aria-label="Stamp the sheet: the post office has the parcels"
      disabled={down}
      initial={{ y: -50, opacity: 0 }}
      animate={down ? { y: 20, scale: 0.93, opacity: 1 } : { y: 0, scale: 1, opacity: 1 }}
      exit={{ y: -70, opacity: 0 }}
      whileHover={down ? undefined : { y: -6 }}
      transition={down ? { duration: 0.11, ease: "easeIn" } : SOFT}
      onClick={async () => {
        setDown(true);
        if (!(await onStamp())) setDown(false);
      }}
    >
      <svg viewBox="0 0 84 96" aria-hidden>
        <path d="M30 30C30 40 26 50 22 58H62C58 50 54 40 54 30Z" fill="#8a4b2a" />
        <circle cx="42" cy="20" r="18" fill="#a55c35" />
        <ellipse cx="36" cy="13" rx="7" ry="4.5" fill="#c98259" />
        <rect x="12" y="57" width="60" height="16" rx="5" fill="#5e3119" />
        <rect x="8" y="72" width="68" height="13" rx="3" fill="#2d3f86" />
      </svg>
      <span>Press when the post office has them</span>
    </motion.button>
  );
}
