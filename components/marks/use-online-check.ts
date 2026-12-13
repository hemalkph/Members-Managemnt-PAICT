"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { plural } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { autoCheckOnlineAction } from "@/lib/actions/online-answers";

const EVERY_MS = 5 * 60_000 + 5_000;

/** While the desk is open, the exam's online sheets are checked every few minutes and sure students are added. */
export function useOnlineCheck(desk: Desk, allowed: boolean) {
  const { examId, open, answerSheets, reload } = desk;
  const due = allowed && open && answerSheets.some((s) => s.url);
  useEffect(() => {
    if (!due) return;
    let stopped = false;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      const res = await autoCheckOnlineAction(examId).catch(() => null);
      if (stopped || !res?.ok || !res.data?.checked) return;
      await reload();
      if (res.data.added) toast.success(`${plural(res.data.added, "student")} added from the online sheet`);
    };
    void tick();
    const timer = setInterval(tick, EVERY_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [due, examId, reload]);
}
