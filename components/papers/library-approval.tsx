"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, ClockIcon, LibraryIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { approveLibraryFileAction, setLibraryFileAction } from "@/lib/actions/papers";

export type LibraryMedium = {
  medium: "si" | "en";
  label: string;
  chosen: { fileId: string; fileName: string; preApproved: boolean } | null;
  approvers: { userId: string; name: string; role: string; approved: boolean }[];
  /** The signed-in person is an approver who hasn't approved the chosen file. */
  canApprove: boolean;
  inLibrary: boolean;
};

const NONE = "none";

/** Paper page: each medium's library paper (a hand-over file) and its approvals. */
export function LibraryApproval({
  paperId,
  canChoose,
  handoverFiles,
  media,
}: {
  paperId: string;
  canChoose: boolean;
  handoverFiles: { id: string; fileName: string }[];
  media: LibraryMedium[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>) =>
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.message) toast.success(result.message);
      router.refresh();
    });

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <LibraryIcon className="text-primary size-5" /> Paper library
        </CardTitle>
        <CardDescription>
          Choose the final Sinhala and English papers from the hand-over files. Each shows in the Paper library once its
          type setter and reviewer approve it.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {media.map((m) => (
          <section key={m.medium} aria-label={`${m.label} paper`} className="grid gap-2.5 rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-medium">{m.label} paper</h3>
              {m.inLibrary ? (
                <Badge variant="success">
                  {m.chosen?.preApproved ? "In the library (approved before approvals)" : "In the library"}
                </Badge>
              ) : m.chosen ? (
                <Badge variant="secondary">Waiting for approval</Badge>
              ) : (
                <Badge variant="outline">Choose the {m.label} paper</Badge>
              )}
            </div>

            {canChoose ? (
              <Select
                value={m.chosen?.fileId ?? NONE}
                disabled={pending}
                onValueChange={(v) =>
                  run(() => setLibraryFileAction({ paper_id: paperId, medium: m.medium, file_id: v === NONE ? null : v }))
                }
              >
                <SelectTrigger className="w-full" aria-label={`${m.label} library paper`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Not chosen</SelectItem>
                  {m.chosen && !handoverFiles.some((f) => f.id === m.chosen?.fileId) && (
                    <SelectItem value={m.chosen.fileId}>{m.chosen.fileName}</SelectItem>
                  )}
                  {handoverFiles.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.fileName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p className="text-muted-foreground text-sm">{m.chosen ? m.chosen.fileName : "No file chosen yet."}</p>
            )}

            {m.chosen && !m.chosen.preApproved && (
              <ul className="grid gap-1 text-sm">
                {m.approvers.length === 0 && (
                  <li className="text-muted-foreground">No type setter or reviewer to approve – it shows once chosen.</li>
                )}
                {m.approvers.map((a) => (
                  <li key={a.userId} className="flex items-center gap-2">
                    {a.approved ? (
                      <CheckIcon className="size-4 text-emerald-600" aria-hidden />
                    ) : (
                      <ClockIcon className="text-muted-foreground size-4" aria-hidden />
                    )}
                    <span>
                      {a.name} <span className="text-muted-foreground">· {a.role}</span>
                    </span>
                    <span className="text-muted-foreground ml-auto">{a.approved ? "Approved" : "Waiting"}</span>
                  </li>
                ))}
              </ul>
            )}

            {m.canApprove && (
              <Button
                className="justify-self-start"
                disabled={pending}
                onClick={() => run(() => approveLibraryFileAction({ paper_id: paperId, medium: m.medium }))}
              >
                {pending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />}
                Approve for library
              </Button>
            )}
          </section>
        ))}
      </CardContent>
    </Card>
  );
}
