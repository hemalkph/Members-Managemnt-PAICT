"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/animate-ui/components/radix/dialog";
import { FileUpload } from "@/components/aceternity/file-upload";
import { parseXlsx } from "@/lib/fees/xlsx";
import { guessPerson, readIssueSheet, type SheetRead } from "@/lib/issues/sheet";
import type { ImportAnswer, IssuesSetup } from "@/lib/issues/types";
import type { IssuesApi } from "./api";
import { Btn, FIELD } from "./ui";
import type { Issues } from "./use-issues";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Brings the Excel sheet in. The file is read here in the browser; running it again only adds what is new. */
export function ImportDialog({
  open,
  onOpenChange,
  api,
  store,
  setup,
  today,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: IssuesApi;
  store: Issues;
  setup: IssuesSetup;
  today: string;
}) {
  const [read, setRead] = useState<SheetRead | null>(null);
  const [people, setPeople] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ImportAnswer | null>(null);

  const change = (next: boolean) => {
    if (!next) {
      setRead(null);
      setDone(null);
      setError(null);
    }
    onOpenChange(next);
  };
  const choose = async (file: File) => {
    setError(null);
    try {
      const got = readIssueSheet(await parseXlsx(await file.arrayBuffer()), setup.tutes, today);
      if (!got.rows.length) {
        setError("There are no issues in this file. It needs the columns Student Name and Category.");
        return;
      }
      setRead(got);
      setPeople(Object.fromEntries(got.people.map((p) => [p.name, guessPerson(p.name, setup.team)])));
    } catch {
      setError("This file could not be read. Save it as .xlsx and try again.");
    }
  };
  const bring = async () => {
    if (!read) return;
    setBusy(true);
    const res = await store.act({}, () =>
      api.importSheet({ rows: read.rows, people: Object.fromEntries(Object.entries(people).filter(([, id]) => id)) }),
    );
    setBusy(false);
    if (res.ok) setDone(res.data ?? null);
  };

  const waiting = read?.rows.filter((r) => !r.solved).length ?? 0;
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="text-sm" data-lenis-prevent>
        <DialogTitle className="text-base">{done ? "The sheet is in" : "Bring in the Excel sheet"}</DialogTitle>
        {done ? (
          <>
            <DialogDescription className="text-sm">
              {count(done.added, "issue")} added
              {done.updated > 0 && `, ${done.updated} brought up to date`}
              {done.same > 0 && `, ${done.same} were already here`}. Each one keeps its original row, at the bottom of the ticket
            </DialogDescription>
            {done.renumbered.length > 0 && (
              <div>
                <p>These numbers were already given on this page, so the rows of the sheet have a new one. Tell those students the new number.</p>
                <ul className="mt-1.5 max-h-48 overflow-y-auto rounded-lg border px-3 py-2 tabular-nums">
                  {done.renumbered.map((r) => (
                    <li key={r.ref}>
                      {r.ref} is now {r.ticket}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Btn tone="main" onClick={() => change(false)}>
                See the list
              </Btn>
            </div>
          </>
        ) : !read ? (
          <>
            <DialogDescription className="text-sm">Choose the Students Issues file. You see what is in it before anything is saved.</DialogDescription>
            <FileUpload accept=".xlsx" onFile={(file) => void choose(file)} />
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
          </>
        ) : (
          <>
            <DialogDescription className="text-sm">
              {count(read.rows.length, "issue")}: {waiting} open and {read.rows.length - waiting} resolved.
              {read.empty > 0 && ` ${count(read.empty, "row")} with only an ID and no issue ${read.empty === 1 ? "is" : "are"} left out.`}
            </DialogDescription>
            {read.people.length > 0 && (
              <div className="grid gap-2">
                <p>Who are the people in the sheet? Add them to the team first if a name is missing here.</p>
                {read.people.map((p) => (
                  <label key={p.name} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-center gap-2">
                    <span>
                      {p.name} <span className="text-muted-foreground text-xs">{count(p.issues, "issue")}</span>
                    </span>
                    <select className={FIELD} value={people[p.name] ?? ""} onChange={(e) => setPeople((m) => ({ ...m, [p.name]: e.target.value }))}>
                      <option value="">Not on the team, leave for anyone</option>
                      {setup.team.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            )}
            {read.look.length > 0 && (
              <details>
                <summary className="cursor-pointer">{count(read.look.length, "row")} to check after</summary>
                <ul className="text-muted-foreground mt-1.5 max-h-48 overflow-y-auto">
                  {read.look.map((l, i) => (
                    <li key={i}>
                      {l.ref}: {l.why}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <div className="flex justify-end gap-2">
              <Btn tone="plain" onClick={() => setRead(null)}>
                Another file
              </Btn>
              <Btn tone="main" disabled={busy} onClick={() => void bring()}>
                {busy ? "Bringing them in" : `Bring in ${read.rows.length}`}
              </Btn>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
