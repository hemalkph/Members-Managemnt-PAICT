"use client";

import { createContext, useContext } from "react";
import type { ActionResult } from "@/lib/core/action-result";
import type { GiveClass, TuteStockRow } from "@/lib/supabase/database.types";
import type { TutePlace, TutePrinter, TutePrintJob } from "@/lib/tutes/queries";

/** `held` are copies kept for Speed Post parcels that are not posted yet. */
export type Tute = TuteStockRow & { cover?: string; place?: TutePlace; held: number };

export type TutePage = "main" | "came" | "order" | "damaged" | "classes" | "details" | "new" | `job:${string}` | `edit:${string}`;
export type PaperName = "print" | "slips" | "changes";

/** What lies open in the middle of the desk. `find` looks for a name in the class at once. */
export type Place = { class: string; find?: string } | { paper: PaperName; tute?: string };

export type TuteDeskState = {
  month: string;
  today: string;
  canEdit: boolean;
  /** May put tutes in a class and take them out. */
  canPlan: boolean;
  busy: boolean;
  classes: GiveClass[];
  hues: Map<string, number>;
  tutes: Map<string, Tute>;
  printers: TutePrinter[];
  jobs: TutePrintJob[];
  papers: { id: string; title: string }[];
  /** Copies on the shelf now, with the names that were just ticked. */
  left: (tute: string) => number;
  /** The same without what is kept for Speed Post. */
  free: (tute: string) => number;
  /** Copies the class folders still need. */
  need: (tute: string) => number;
  /** For actions that read the page again themselves. */
  act: <T>(fn: () => Promise<ActionResult<T>>, opts?: { say?: string; /** Gets what the action answered. */ undo?: (data: T | undefined) => Promise<ActionResult<unknown>> }) => Promise<boolean>;
  /** Open one tute under the thing with this data-at. The page "new" needs no tute. */
  openTute: (at: string, tute: string | null, opts?: { from?: string; page?: TutePage }) => void;
  closeTute: () => void;
  /** Open a folder or a paper in the middle of the desk. */
  go: (to: Place | null) => void;
  attach: (classId: string, tute: string) => void;
  detach: (classId: string, tute: string) => void;
  /** Keep a tute in the folder without giving it yet, or start giving it. */
  later: (classId: string, tute: string, later: boolean) => void;
};

export const TuteDeskContext = createContext<TuteDeskState | null>(null);

export function useTuteDesk(): TuteDeskState {
  const desk = useContext(TuteDeskContext);
  if (!desk) throw new Error("useTuteDesk outside the desk");
  return desk;
}
