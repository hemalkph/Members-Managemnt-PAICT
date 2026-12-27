"use client";

import type { CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SOFT } from "@/components/paper/kit";

/** A drawn cardboard box. Open, it comes in two halves so booklets can stand between them. */
export function Box({ width, label, code, open, half }: { width: number; label?: boolean; code?: string; open?: boolean; half?: "back" | "front" }) {
  return (
    <svg className="ps-box" style={{ width }} viewBox="-10 -14 176 142" aria-hidden>
      {!open && (
        <>
          <path d="M0 36 40 12H150L110 36Z" fill="oklch(.8 .075 72)" />
          <path d="M47 36 87 12H103L63 36Z" fill="oklch(.9 .045 85)" />
        </>
      )}
      {open && half === "back" && (
        <>
          <path d="M40 12H150L157-10H33Z" fill="oklch(.74 .08 70)" />
          <path d="M0 36 40 12H150L110 36Z" fill="oklch(.42 .055 62)" />
        </>
      )}
      {(!open || half === "front") && (
        <>
          <path d="M0 36H110V126H0Z" fill="oklch(.71 .085 68)" />
          <path d="M110 36 150 12V100L110 126Z" fill="oklch(.61 .08 65)" />
          {open ? (
            <>
              <path d="M0 36H110L118 56H-8Z" fill="oklch(.79 .08 71)" />
              <path d="M110 36 150 12 163 26 122 52Z" fill="oklch(.69 .08 67)" />
            </>
          ) : (
            <path d="M47 36H63V62H47Z" fill="oklch(.84 .05 82)" />
          )}
          {label && (
            <g>
              <rect x="12" y="66" width="60" height="46" rx="2.5" fill="#fdfdfb" />
              <text x="17" y="79" fontSize="10" fill="#1b2140" style={{ fontFamily: "var(--font-geist-mono)" }}>
                {code}
              </text>
              <path d="M17 86H58M17 92H64M17 98H48" stroke="#aab2c6" strokeWidth="2.2" />
            </g>
          )}
        </>
      )}
    </svg>
  );
}

// Where the boxes of a pile stand: across, then up.
const SPOTS = [[0, 0], [1, 0], [2, 0], [0.5, 1], [1.5, 1], [1, 2], [3, 0], [2.5, 1], [2, 2], [1.5, 3]];

/** A pile that is taller for more parcels. */
export function Pile({ count, label, letter = "", width = 92 }: { count: number; label?: boolean; letter?: string; width?: number }) {
  const boxes = SPOTS.slice(0, Math.min(10, Math.max(1, Math.ceil(count / 6))));
  const across = Math.max(...boxes.map(([x]) => x)) + 1;
  const up = Math.max(...boxes.map(([, y]) => y));
  return (
    <div className="ps-pile" style={{ width: width * (across * 0.76 + 0.24), height: width * (0.78 + up * 0.51) } as CSSProperties}>
      <AnimatePresence>
        {boxes.map(([x, y], i) => (
          <motion.span
            key={i}
            style={{ left: x * width * 0.76, bottom: y * width * 0.51, zIndex: 20 - Math.round(x) + y * 10 }}
            initial={{ y: -46, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ ...SOFT, delay: i * 0.03 }}
          >
            <Box width={width} label={label} code={letter && `${letter}-${String(i + 1).padStart(3, "0")}`} />
          </motion.span>
        ))}
      </AnimatePresence>
    </div>
  );
}
