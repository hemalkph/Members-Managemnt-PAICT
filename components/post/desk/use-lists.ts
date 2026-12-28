"use client";

import { useRef, useState } from "react";
import type { Desk } from "@/components/post/desk/context";
import { applyPostListAction, savePostCardAction, savePostListAction } from "@/lib/actions/post";
import { attempt } from "@/lib/core/action-result";
import { fileCode, matchCard } from "@/lib/post/desk";
import { toStageRows, type UploadDiff } from "@/lib/post/drafts";
import { readRoster } from "@/lib/post/read-roster";
import type { PostalRow } from "@/lib/post/roster";

export type FileJob = {
  id: string;
  name: string;
  state: "reading" | "ask" | "saving" | "check" | "saved" | "failed";
  cardId: string | null;
  students: number;
  error?: string;
  rows?: PostalRow[];
  /** What the new list would undo, while a person decides. */
  upload?: { id: string; diff: UploadDiff };
};

/** Lists dropped on the desk: each finds its own class and is saved, one after another. */
export function useLists({ cards, month, batchId, withDraft, onDone }: Pick<Desk, "cards" | "month" | "batchId" | "withDraft"> & { onDone: () => void }) {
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
          const card = cardId ?? matchCard({ name: file.name, descriptions: rows.map((r) => r.description) }, live)?.id;
          if (!card) return patch(job.id, { state: "ask", rows, students: rows.length });
          await save(job, rows, card);
        } catch (err) {
          patch(job.id, { state: "failed", error: err instanceof Error ? err.message : "This file could not be read." });
        }
      });
  };

  /** "Which class is this?" The answer is kept with the class, so next month's file finds it alone. */
  const choose = (job: FileJob, cardId: string) => {
    patch(job.id, { state: "saving", cardId });
    next(async () => {
      const card = cards.find((c) => c.id === cardId);
      const code = fileCode(job.rows!.map((r) => r.description));
      if (card && !card.code && code && code.length <= 20)
        await attempt(() =>
          savePostCardAction({ id: card.id, batch_id: batchId, class_id: card.class_id, name: card.name, code, ref_pattern: card.ref_pattern ?? "" }),
        );
      await save(job, job.rows!, cardId);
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

  return { jobs, add, choose, replace, drop, clear: () => setJobs([]), retry: (job: FileJob) => next(() => save(job, job.rows!, job.cardId!)) };
}
