"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { SPRING } from "@/components/paper/kit";
import { MonthNav } from "@/components/paper/month-nav";
import type { PostSheet } from "@/lib/post/queries";
import "./desk.css";

/** Which class year and which month. */
export function SheetNav({ batches, batchId, month, sheets, studio }: { batches: { id: string; name: string }[]; batchId: string; month: string; sheets: PostSheet[]; /** For people who may make labels without a round. */ studio: boolean }) {
  const to = (batch: string, m: string) => `/admin/post?batch=${batch}&month=${m}`;
  const stateOf = (m: string) => {
    const own = sheets.filter((s) => s.month === m);
    return !own.length ? "none" : own.some((s) => s.status === "packing") ? "packing" : "posted";
  };
  return (
    <nav className="dk-nav" aria-label="Class year and month">
      {batches.length > 1 && (
        <span className="dk-batches">
          {batches.map((b) => (
            <Link key={b.id} href={to(b.id, month)} aria-current={b.id === batchId ? "true" : undefined}>
              {b.id === batchId && <motion.i layoutId="dk-batch" transition={SPRING} />}
              <span>{b.name}</span>
            </Link>
          ))}
        </span>
      )}
      <MonthNav month={month} to={(m) => to(batchId, m)} stateOf={stateOf} />
      {studio && (
        <Link href="/admin/post/studio" className="dk-studio">
          Label studio
        </Link>
      )}
    </nav>
  );
}
