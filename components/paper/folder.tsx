"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { motion } from "motion/react";
import { Booklet, SOFT } from "@/components/paper/kit";

// Far enough apart that neighbours never look the same.
const HUES = [290, 80, 18, 200, 245, 130, 52, 342, 165, 315];

/** One colour per class, the same on every page that lists the same classes. */
export function classHues(names: string[]): Map<string, number> {
  return new Map([...new Set(names)].sort((a, b) => a.localeCompare(b)).map((name, i) => [name, HUES[i % HUES.length]]));
}

export type FolderBook = { code: string | null; name: string; cover?: string };

/**
 * A class folder with its booklets standing inside. The name on the flap is hidden from screen readers:
 * the button around the folder says it.
 */
export function Folder({ hue, name, books, over, away, children }: { hue: number; name?: string; books: FolderBook[]; over?: boolean; away?: boolean; children?: ReactNode }) {
  const [near, setNear] = useState(false);
  const shown = books.slice(0, 3);
  const y = away && !near ? "26%" : near || over ? "-78%" : "-45%";
  return (
    <span
      className="pk-fold"
      data-over={over ? "" : undefined}
      style={{ "--h": hue } as CSSProperties}
      aria-hidden
      onPointerEnter={(e) => e.pointerType === "mouse" && setNear(true)}
      onPointerLeave={() => setNear(false)}
    >
      <svg viewBox="0 0 200 150">
        <path d="M0 24Q0 10 14 10H64Q72 10 77 16L83 23Q87 28 94 28H186Q200 28 200 42V136Q200 150 186 150H14Q0 150 0 136Z" />
      </svg>
      <span className="pk-fold-in">
        {shown.map((b, i) => {
          const at = i - (shown.length - 1) / 2;
          return (
            <motion.span
              key={b.name}
              initial={false}
              animate={{ x: `calc(-50% + ${at * (shown.length < 3 ? 32 : near ? 27 : 24)}cqw)`, y, rotate: at * (near ? 9 : 3) }}
              transition={{ ...SOFT, delay: near ? i * 0.035 : 0 }}
            >
              <Booklet code={b.code ?? ""} name={b.name} cover={b.cover} width={0} />
            </motion.span>
          );
        })}
      </span>
      <motion.span className="pk-flap" initial={false} animate={{ rotateX: over ? -34 : near ? -22 : 0 }} transition={SOFT}>
        {name && <span>{name}</span>}
        {children}
      </motion.span>
    </span>
  );
}

/** The folder on a line of the sheet: full once the class has its list. */
export function FolderMark({ hue, full, over }: { hue: number; full: boolean; over?: boolean }) {
  return (
    <svg className="pk-fold-mark" data-full={full ? "" : undefined} style={{ "--h": hue } as CSSProperties} viewBox="0 0 30 25" aria-hidden>
      <path className="pk-m-back" d="M1 5Q1 2 4 2H10Q12 2 13 4L14 5.5H26Q29 5.500 29 8.500V21Q29 24 26 24H4Q1 24 1 21Z" />
      {full && <path className="pk-m-list" d="M6 5H24V16H6Z" />}
      <motion.path
        className="pk-m-flap"
        d="M1 11H29V21Q29 24 26 24H4Q1 24 1 21Z"
        initial={false}
        animate={{ y: over ? 4 : 0 }}
        transition={SOFT}
      />
    </svg>
  );
}
