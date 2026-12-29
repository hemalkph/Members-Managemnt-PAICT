"use client";

import { createContext, useContext } from "react";
import type { ActionResult } from "@/lib/core/action-result";
import type { PostTute } from "@/lib/post/desk";
import type { PostCardSummary, PostDraftRow, PostSent } from "@/lib/post/queries";

export type View =
  /** A class, or SPECIAL for the special students. */
  | { kind: "card"; id: string }
  | { kind: "student"; id: string }
  | { kind: "students"; card?: string; only?: StudentGroup }
  | { kind: "special-group"; rows: string[] }
  | { kind: "lists" | "start" | "one-more" | "folders" | "new-folder" | "pick" };

export type StudentGroup = "held" | "special" | "different" | "new" | "off" | "sent" | "more";

export type Desk = {
  batchId: string;
  month: string;
  /** The number this round gets, and the month's rounds before it. */
  round: number;
  before: number[];
  /** Students of this sheet who have a parcel in an earlier round, by row ID. */
  sent: Map<string, PostSent>;
  cards: PostCardSummary[];
  /** Colour of each class by card ID. */
  hues: Map<string, number>;
  rows: PostDraftRow[];
  tutes: PostTute[];
  canEdit: boolean;
  busy: boolean;
  /** Opens this month's sheet in the database when there is none yet, so an empty one is never left behind. */
  withDraft: <T>(fn: (draftId: string) => Promise<ActionResult<T>>) => Promise<ActionResult<T>>;
  /** Save something, say so, and read the sheet again. `question` leaves the deck at once. */
  act: (
    fn: () => Promise<ActionResult<unknown>>,
    opts?: { say?: string; undo?: () => Promise<ActionResult<unknown>>; question?: string },
  ) => Promise<boolean>;
  open: (view: View | null) => void;
};

export const DeskContext = createContext<Desk | null>(null);

export function useDesk(): Desk {
  const desk = useContext(DeskContext);
  if (!desk) throw new Error("useDesk outside the desk");
  return desk;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
