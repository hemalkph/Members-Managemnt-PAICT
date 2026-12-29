"use client";

import { useRef, useState } from "react";
import type { Desk } from "@/components/post/desk/context";
import { applyPostListAction, savePostCardAction, savePostListAction, savePostSpecialsAction } from "@/lib/actions/post";
import { attempt } from "@/lib/core/action-result";
import { fileCode, matchCard, SPECIAL } from "@/lib/post/desk";
import { toStageRows, type UploadDiff } from "@/lib/post/drafts";
import { readRoster } from "@/lib/post/read-roster";
import type { PostalRow } from "@/lib/post/roster";
import { isSpecialList, toSpecials } from "@/lib/post/special";

export type FileJob = {
  id: string;
  name: string;
  state: "reading" | "ask" | "saving" | "check" | "saved" | "failed";
  /** The class, or SPECIAL for a list of special students. */
  cardId: string | null;
  students: number;
  error?: string;
  rows?: PostalRow[];
  /** On a special list: the class of each code a person was asked about, and the code asked about now. */
  picked?: Map<string, string>;
  code?: string;
  /** What the new list would undo, while a person decides. */
  upload?: { id: string; diff: UploadDiff };
};

/** Lists dropped on the desk: each finds its own class and is saved, one after another. */
export function useLists({ cards, tutes, month, batchId, withDraft, onDone }: Pick<Desk, "cards" | "tutes" | "month" | "batchId" | "withDraft"> & { onDone: () => void }) {
  const [jobs, setJobs] = useState<FileJob[]>([]);
  // The database takes one list at a time, so the next one waits here.
  const line = useRef<Promise<void>>(Promise.resolve());
  const patch = (id: string, change: Partial<FileJob>) => setJobs((all) => all.map((j) => (j.id === id ? { ...j, ...change } : j)));
  const next = (work: () => Promise<void>) => {
    line.current = line.current.then(work);
  };

  const save = async (job: FileJob, rows: PostalRow[], cardId: string) => {
    patch(job.id, { state: "saving", cardId, students: rows.length, rows, error: undefined });
    const res = await attempt(() =>
      withDraft((draft_id) => savePostListAction({ draft_id, card_id: cardId, file_name: job.name, rows: toStageRows(rows) })),
    );
    if (!res.ok) return patch(job.id, { state: "failed", error: res.error });
    const { saved, uploadId, diff } = res.data!;
    patch(job.id, saved ? { state: "saved" } : { state: "check", upload: { id: uploadId, diff } });
    if (saved) onDone();
  };

  /** `drop` is the class the file was dropped on: words that name no class are about that one. */
  const saveSpecials = async (job: FileJob, rows: PostalRow[], picked: Map<string, string>, drop?: string | null) => {
    let read = toSpecials(rows, { cards, tutes, month }, picked);
    while (read.ask && drop) read = toSpecials(rows, { cards, tutes, month }, picked.set(read.ask.code, drop));
    if (read.ask) return patch(job.id, { state: "ask", cardId: SPECIAL, rows, picked, code: read.ask.code, students: read.ask.rows.length });
    patch(job.id, { state: "saving", cardId: SPECIAL, rows, picked, students: read.ready.length, error: undefined });
    const res = await attempt(() => withDraft((draft_id) => savePostSpecialsAction({ draft_id, rows: read.ready })));
    if (!res.ok) return patch(job.id, { state: "failed", error: res.error });
    patch(job.id, { state: "saved" });
    onDone();
  };

  /** `cardId` when the file was dropped straight on a class. */
  const add = (files: File[], cardId: string | null = null) => {
    const fresh = files.map((file) => ({ file, job: { id: crypto.randomUUID(), name: file.name, state: "reading", cardId, students: 0 } as FileJob }));
    setJobs((all) => [...all.filter((j) => j.state !== "saved" && j.state !== "failed"), ...fresh.map((f) => f.job)]);
    for (const { file, job } of fresh)
      next(async () => {
        try {
          const { rows } = await readRoster(file, { postingMonth: month });
          if (!rows.length) return patch(job.id, { state: "failed", error: "There are no students in this file." });
          const live = cards.filter((c) => !c.archived);
          const about = { name: file.name, descriptions: rows.map((r) => r.description) };
          if (cardId === SPECIAL || isSpecialList(about, live)) return await saveSpecials(job, rows, new Map(), cardId === SPECIAL ? null : cardId);
          const card = cardId ?? matchCard(about, live)?.id;
          if (!card) return patch(job.id, { state: "ask", rows, students: rows.length });
          await save(job, rows, card);
        } catch (err) {
          patch(job.id, { state: "failed", error: err instanceof Error ? err.message : "This file could not be read." });
        }
      });
  };

  /** "Which class is this?" The answer is kept with the class, so next month's file finds it alone. */
  const choose = (job: FileJob, cardId: string) => {
    const special = job.cardId === SPECIAL;
    patch(job.id, { state: "saving", cardId: special ? SPECIAL : cardId });
    next(async () => {
      const card = cards.find((c) => c.id === cardId);
      const code = special ? job.code : fileCode(job.rows!.map((r) => r.description));
      if (card && !card.code && code && code.length <= 20)
        await attempt(() =>
          savePostCardAction({ id: card.id, batch_id: batchId, class_id: card.class_id, name: card.name, code, ref_pattern: card.ref_pattern ?? "" }),
        );
      if (special) await saveSpecials(job, job.rows!, new Map(job.picked).set(job.code!, cardId));
      else await save(job, job.rows!, cardId);
    });
  };

  const replace = (job: FileJob) => {
    const { id, diff } = job.upload!;
    patch(job.id, { state: "saving" });
    next(async () => {
      const res = await attempt(() => withDraft((draft_id) => applyPostListAction({ draft_id, upload_id: id, revision: diff.revision })));
      if (!res.ok) return patch(job.id, { state: "failed", error: res.error });
      patch(job.id, { state: "saved" });
      onDone();
    });
  };

  const drop = (id: string) => setJobs((all) => all.filter((j) => j.id !== id));

  return { jobs, add, choose, replace, drop, clear: () => setJobs([]), retry: (job: FileJob) => next(() => (job.cardId === SPECIAL ? saveSpecials(job, job.rows!, job.picked!) : save(job, job.rows!, job.cardId!))) };
}
