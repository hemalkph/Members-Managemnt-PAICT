"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/animate-ui/components/radix/dialog";
import { FileUpload } from "@/components/aceternity/file-upload";
import { parseXlsx } from "@/lib/fees/xlsx";
import { guessPerson, readIssueSheet, type SheetRead } from "@/lib/issues/sheet";
import type { IssuesSetup } from "@/lib/issues/types";
import { cn } from "@/lib/utils";
import type { IssuesApi } from "./api";
import { Press, SI } from "./ui";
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
  const [done, setDone] = useState<{ added: number; updated: number; same: number } | null>(null);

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
      <DialogContent className={cn(SI, "si-dialog")} data-lenis-prevent>
        <DialogTitle>{done ? "The sheet is in" : "Bring in the Excel sheet"}</DialogTitle>
        {done ? (
          <>
            <DialogDescription>
              {count(done.added, "issue")} added
              {done.updated > 0 && `, ${done.updated} brought up to date`}
              {done.same > 0 && `, ${done.same} were already here`}. Each one keeps its original row, at the bottom of the issue.
            </DialogDescription>
            <div className="si-buttons">
              <Press tone="ink" onClick={() => change(false)}>
                See the list
              </Press>
            </div>
          </>
        ) : !read ? (
          <>
            <DialogDescription>Choose the Students Issues file. You see what is in it before anything is saved.</DialogDescription>
            <FileUpload accept=".xlsx" onFile={(file) => void choose(file)} />
            {error && <p role="alert">{error}</p>}
          </>
        ) : (
          <>
            <DialogDescription>
              {count(read.rows.length, "issue")}: {waiting} waiting and {read.rows.length - waiting} solved.
              {read.empty > 0 && ` ${count(read.empty, "row")} with only an ID and no issue ${read.empty === 1 ? "is" : "are"} left out.`}
            </DialogDescription>
            {read.people.length > 0 && (
              <div className="si-match">
                <p>Who are the people in the sheet? Add them to the team first if a name is missing here.</p>
                {read.people.map((p) => (
                  <label key={p.name}>
                    <span>
                      {p.name} <small>{count(p.issues, "issue")}</small>
                    </span>
                    <select value={people[p.name] ?? ""} onChange={(e) => setPeople((m) => ({ ...m, [p.name]: e.target.value }))}>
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
              <details className="si-sheet">
                <summary>{count(read.look.length, "row")} to check after</summary>
                <ul>
                  {read.look.map((l, i) => (
                    <li key={i}>
                      {l.ref}: {l.why}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <div className="si-buttons">
              <Press tone="plain" onClick={() => setRead(null)}>
                Another file
              </Press>
              <Press tone="ink" disabled={busy} onClick={() => void bring()}>
                {busy ? "Bringing them in" : `Bring in ${read.rows.length}`}
              </Press>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
