"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { plural } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { assignAction, setSheetsAction, takeOffAction } from "@/lib/actions/marks";
import type { ActionResult } from "@/lib/core/action-result";
import { entryOf, type SheetRow } from "@/lib/marks/types";

const OFFLINE = { ok: false as const, error: "There is no connection. Try again." };
const UNDO_MS = 8000;

function done(text: string, undo: () => void) {
  toast.success(text, { duration: UNDO_MS, action: { label: "Undo", onClick: undo } });
}

/** Changes to many students at once. Undo leaves alone whatever someone else changed in the meantime. */
export function useBulk(desk: Desk) {
  const rows = useRef(desk.rows);
  useEffect(() => void (rows.current = desk.rows), [desk.rows]);
  const now = (id: string) => rows.current.find((r) => r.student.id === id);

  const settle = async (res: ActionResult<unknown>) => {
    if (!res.ok) toast.error(res.error);
    await desk.refresh();
    return res.ok;
  };

  const assign = (parts: string[], students: string[], userId: string | null) =>
    assignAction({ examId: desk.examId, parts, students, userId }).catch(() => OFFLINE);

  return {
    /** Waiting papers get Did not write. */
    didNotWrite(targets: SheetRow[], partIds: string[], quiet = false) {
      const changed = targets.flatMap((row) =>
        partIds.filter((p) => entryOf(row, p).status === "waiting" && desk.canMark(row, p)).map((p) => ({ row, p })),
      );
      if (!changed.length) return void toast.info("There is no waiting paper to change here");
      for (const { row, p } of changed) desk.enter(row, p, "missing", null);
      if (quiet) return;
      done(`${plural(changed.length, "paper")} set to Did not write`, () => {
        for (const { row, p } of changed) {
          const latest = now(row.student.id);
          if (latest && entryOf(latest, p).status === "missing") desk.enter(latest, p, "waiting", null);
        }
      });
    },

    /** Waiting papers only: a marked paper stays with the person who marked it. */
    async giveTo(targets: SheetRow[], partIds: string[], userId: string | null, name: string, owner?: string) {
      const before = new Map<string, { part: string; owner: string | null; students: string[] }>();
      let count = 0;
      for (const row of targets)
        for (const part of partIds) {
          const e = entryOf(row, part);
          if (e.status !== "waiting" || e.assignedTo === userId || (owner && e.assignedTo !== owner)) continue;
          const key = `${part}:${e.assignedTo}`;
          const group = before.get(key) ?? { part, owner: e.assignedTo, students: [] };
          group.students.push(row.student.id);
          before.set(key, group);
          count++;
        }
      if (!count) {
        toast.info("There is no waiting paper to give here");
        return false;
      }
      const byPart = new Map<string, string[]>();
      for (const g of before.values()) byPart.set(g.part, [...(byPart.get(g.part) ?? []), ...g.students]);
      for (const [part, students] of byPart) if (!(await settle(await assign([part], students, userId)))) return false;
      done(userId ? `${plural(count, "paper")} given to ${name}` : `${plural(count, "paper")} taken back`, async () => {
        for (const g of before.values()) {
          const still = g.students.filter((id) => {
            const row = now(id);
            return row && entryOf(row, g.part).assignedTo === userId;
          });
          if (still.length && !(await settle(await assign([g.part], still, g.owner)))) return;
        }
      });
      return true;
    },

    async setHall(targets: SheetRow[], centreId: string | null, name: string) {
      const changed = targets.filter((r) => r.centreId !== centreId);
      if (!changed.length) return;
      const set = (list: { studentId: string; centreId: string | null }[]) =>
        setSheetsAction({ examId: desk.examId, rows: list }).catch(() => OFFLINE);
      if (!(await settle(await set(changed.map((r) => ({ studentId: r.student.id, centreId })))))) return;
      done(`${plural(changed.length, "student")} set to ${name}`, async () => {
        const still = changed.filter((r) => now(r.student.id)?.centreId === centreId);
        if (still.length) await settle(await set(still.map((r) => ({ studentId: r.student.id, centreId: r.centreId }))));
      });
    },

    /** Students with no marks leave the exam. The database keeps anyone who was marked meanwhile. */
    async takeOff(students: string[]) {
      const res = await takeOffAction({ examId: desk.examId, students }).catch(() => OFFLINE);
      if (!(await settle(res))) return false;
      const off = (res.ok && res.data) || 0;
      toast.success(`${plural(off, "student")} taken off ${desk.config.label}`);
      return true;
    },

    /** Offer to take back what Share out just gave. Papers marked since then stay. */
    undoShare(text: string, partIds: string[], given: { user_id: string; students: string[] }[]) {
      done(text, async () => {
        for (const part of partIds) {
          const still = given.flatMap((g) =>
            g.students.filter((id) => {
              const row = now(id);
              return row && entryOf(row, part).assignedTo === g.user_id;
            }),
          );
          if (still.length && !(await settle(await assign([part], still, null)))) return;
        }
      });
    },
  };
}
export type Bulk = ReturnType<typeof useBulk>;
