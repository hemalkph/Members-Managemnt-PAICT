"use client";

import { useEffect, useState } from "react";
import { DownloadIcon, ExternalLinkIcon, FileCheck2Icon } from "lucide-react";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { markingSchemesAction, type SchemeGroup } from "@/lib/actions/marking-schemes";
import { formatDate } from "@/lib/core/format";

/** The exam's marking schemes, each part on its own, read when the sheet opens. */
export function SchemeSheet({ examId, exam, onClose }: { examId: string; exam: string; onClose: () => void }) {
  const [groups, setGroups] = useState<SchemeGroup[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    markingSchemesAction(examId)
      .then((res) => {
        if (gone) return;
        if (res.ok) setGroups(res.data ?? []);
        else setError(res.error);
      })
      .catch(() => !gone && setError("There is no connection. Try again."));
    return () => {
      gone = true;
    };
  }, [examId]);

  return (
    <StepSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title="Marking scheme"
      description={`The marking schemes of ${exam}`}
      className="sm:max-w-lg"
    >
      {error ? (
        <p className="text-destructive text-sm">{error}</p>
      ) : !groups ? (
        <div className="grid gap-2">
          <Skeleton className="h-14 rounded-xl" />
          <Skeleton className="h-14 rounded-xl" />
        </div>
      ) : groups.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {exam} has no marking scheme yet. It shows here once the marking scheme is finished on the Papers page.
        </p>
      ) : (
        <div className="grid gap-5">
          {groups.map((g) => (
            <section key={g.key} className="grid gap-2">
              {g.title && <h3 className="text-sm font-medium">{g.title}</h3>}
              <ul className="divide-y rounded-xl border">
                {g.files.map(({ stage, label, file }) => (
                  <li key={stage} className="flex items-center gap-3 p-3">
                    <FileCheck2Icon className="text-muted-foreground size-4 shrink-0" strokeWidth={1.5} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm">{label}</span>
                      <span className="text-muted-foreground block truncate text-xs">
                        {file.fileName} · {formatDate(file.when)}
                      </span>
                    </span>
                    <Button
                      asChild
                      size="icon"
                      variant="ghost"
                      className="size-11 md:size-9"
                      aria-label={`Open ${label}`}
                    >
                      <a href={`/papers/files/${file.id}`} target="_blank" rel="noreferrer">
                        <ExternalLinkIcon strokeWidth={1.5} />
                      </a>
                    </Button>
                    <Button
                      asChild
                      size="icon"
                      variant="ghost"
                      className="size-11 md:size-9"
                      aria-label={`Download ${label}`}
                    >
                      <a href={`/papers/files/${file.id}?download=1`}>
                        <DownloadIcon strokeWidth={1.5} />
                      </a>
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </StepSheet>
  );
}
