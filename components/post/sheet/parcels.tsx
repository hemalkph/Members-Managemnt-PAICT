"use client";

import { useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { Booklet, SOFT } from "@/components/paper/kit";

export type Book = { tute_id: string; code: string; name: string; qty?: number };

const FOLD = { type: "spring", stiffness: 150, damping: 20 } as const;
const TILT = { stiffness: 120, damping: 18 };
const REST = { x: -10, y: -24 };
/** How thick a parcel is, from the number of tutes in it. */
const thick = (tutes: number) => Math.min(10, tutes) * 1.7;

/**
 * One soft post parcel in 3D. It is thicker with more tutes, tips a little towards the pointer, and closes in the
 * order a person does it: the tutes go down, the flap folds over, the label goes on.
 */
export function Parcel({ books, closed, label, width = 188 }: { books: Book[]; closed?: boolean; label?: { code: string; name?: string; city?: string }; width?: number }) {
  const area = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  // The room for the open flap stays while it closes, so nothing below it moves.
  const [room] = useState(closed ? 1.24 : 1.52);
  const x = useSpring(useMotionValue(REST.x), TILT);
  const y = useSpring(useMotionValue(REST.y), TILT);
  const deep = 9 + thick(books.reduce((n, b) => n + (b.qty ?? 1), 0));
  const h = width * 1.22;
  // More than five stand in two rows, so every code can be read.
  const back = books.length > 5 ? books.slice(0, Math.ceil(books.length / 2)) : [];
  const front = books.slice(back.length);
  const stand = (list: Book[], row: number) =>
    list.map((b, i) => {
      const at = i - (list.length - 1) / 2;
      const w = width * 0.42;
      const step = Math.min(w * 0.62, (width - w - 14) / Math.max(1, list.length - 1));
      return (
        <motion.span
          key={b.tute_id}
          className="pc-book"
          initial={{ y: -h * 0.62, opacity: 0 }}
          animate={{ y: closed ? h * 0.34 : row ? (back.length ? -h * 0.1 : -h * 0.24) : -h * 0.31, opacity: closed ? 0 : 1, rotate: closed ? 0 : at * 2.6 }}
          exit={{ y: -h * 0.7, opacity: 0, transition: { duration: 0.18 } }}
          transition={{ ...SOFT, delay: closed ? 0 : i * 0.04, opacity: { duration: 0.16, delay: closed ? 0.26 : 0 } }}
          style={{ left: width / 2 - w / 2 + at * step, z: (row ? 0.3 : -0.3) * (deep - 4) + i * 0.4 }}
        >
          <Booklet code={b.code} name={b.name} width={w} />
        </motion.span>
      );
    });
  return (
    <div
      ref={area}
      className="pc-area"
      style={{ width: width * 1.7, height: h * room }}
      aria-hidden
      onPointerMove={(e) => {
        if (still || e.pointerType !== "mouse") return;
        const r = area.current!.getBoundingClientRect();
        y.set(((e.clientX - r.left) / r.width - 0.5) * 64);
        x.set(-((e.clientY - r.top) / r.height - 0.5) * 34);
      }}
      onPointerLeave={() => {
        x.set(REST.x);
        y.set(REST.y);
      }}
    >
      <motion.div className="pc" style={{ width, height: h, rotateX: x, rotateY: y, "--d": `${deep}px`, "--pw": `${width / 2}px` } as never}>
        <span className="pc-back" />
        <span className="pc-side" data-side="left" />
        <span className="pc-side" data-side="right" />
        <span className="pc-base" />
        <AnimatePresence>
          {stand(back, 0)}
          {stand(front, 1)}
        </AnimatePresence>
        <span className="pc-front">
          <svg viewBox="0 0 100 122" preserveAspectRatio="none">
            <path d="M0 30Q14 34 20 46M100 22Q88 30 82 28M0 96Q12 92 17 82M100 100Q90 94 86 84M38 122Q42 114 52 113" />
          </svg>
          <AnimatePresence initial={false}>
            {closed && label && (
              <motion.span
                className="pc-label"
                initial={{ y: -36, opacity: 0, rotate: -9, scale: 1.14 }}
                animate={{ y: 0, opacity: 1, rotate: -1.2, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ ...SOFT, delay: 0.72 }}
              >
                {label.city ? <b>{label.city}</b> : <i />}
                {label.name && <span>{label.name}</span>}
                <i />
                <i />
                <em>{label.code}</em>
              </motion.span>
            )}
          </AnimatePresence>
        </span>
        <motion.span className="pc-lid" initial={false} animate={{ rotateX: closed ? -90 : 16 }} transition={{ ...FOLD, delay: closed ? 0.22 : 0 }}>
          <motion.span className="pc-flap" initial={false} animate={{ rotateX: closed ? -90 : 6 }} transition={{ ...FOLD, delay: closed ? 0.3 : 0 }}>
            <i />
          </motion.span>
        </motion.span>
      </motion.div>
    </div>
  );
}

/** One parcel lying flat, for piles and for a line of the sheet. */
export function Flat({ width, tutes = 2, label }: { width: number; tutes?: number; label?: boolean }) {
  const t = 6 + thick(tutes);
  return (
    <svg className="pc-flat" style={{ width }} viewBox={`0 0 160 ${66 + t}`} aria-hidden>
      <path d="M4 46Q2 44 5 42L56 5Q59 3 63 3L152 14Q158 15 154 19L106 60Q103 63 98 62Z" fill="oklch(.8 .062 74)" />
      <path d={`M3 45L98 62Q103 63 106 60V${60 + t}Q103 ${63 + t} 98 ${62 + t}L6 ${46 + t}Q3 ${45 + t} 3 ${41 + t}Z`} fill="oklch(.69 .068 70)" />
      <path d={`M106 60L154 19Q156 17 156 16V${15 + t}Q156 ${18 + t} 154 ${19 + t}L106 ${60 + t}Z`} fill="oklch(.6 .064 67)" />
      <path d="M36 21L136 35" stroke="oklch(.72 .066 71)" strokeWidth="1.6" />
      {label && (
        <g>
          <path d="M62 27L108 33L92 48L43 41Z" fill="#fdfdfb" />
          <path d="M66 32L92 35.5M61 36L84 39M56 40L74 42.5" stroke="#9aa4bd" strokeWidth="1.8" />
        </g>
      )}
    </svg>
  );
}

// Each parcel lies a little crooked on the one below it.
const LEAN = [0, 3, -2, 4, -3, 1, 3, -1];

/** A pile that is taller for more parcels, in up to three stacks. */
export function Pile({ count, width = 128, label }: { count: number; width?: number; label?: boolean }) {
  const n = Math.min(14, Math.max(1, Math.ceil(count / 5)));
  const stacks = n > 9 ? 3 : n > 4 ? 2 : 1;
  const lift = width * 0.082;
  return (
    <div className="ps-pile" style={{ width: width * (1 + (stacks - 1) * 0.7), height: width * 0.5 + Math.ceil(n / stacks) * lift } as CSSProperties}>
      <AnimatePresence>
        {Array.from({ length: n }, (_, i) => {
          const s = i % stacks;
          const row = Math.floor(i / stacks);
          return (
            <motion.span
              key={i}
              style={{ left: s * width * 0.7 + LEAN[(i * 3) % 8], bottom: row * lift + s * -4, zIndex: s * 20 + row }}
              initial={{ y: -54, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ ...SOFT, delay: i * 0.03 }}
            >
              <Flat width={width} label={label} />
            </motion.span>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

/** A few covers beside a name, to know the tutes by sight. */
export const Fan = ({ books }: { books: Pick<Book, "tute_id" | "code" | "name">[] }) => (
  <span className="sp-fan">
    {books.slice(0, books.length > 3 ? 2 : 3).map((b) => (
      <Booklet key={b.tute_id} code={b.code} name={b.name} width={29} plain />
    ))}
    {books.length > 3 && <small>+{books.length - 2}</small>}
  </span>
);
