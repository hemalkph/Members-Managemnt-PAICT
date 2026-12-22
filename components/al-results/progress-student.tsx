"use client";

import { useEffect, useState } from "react";
import { Loader2Icon, MessageCircleIcon, PhoneIcon } from "lucide-react";
import { ResultSlip } from "@/components/al-results/result-slip";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { getAlProgressContactAction } from "@/lib/actions/al-results";
import { contactLinks, type AlContact } from "@/lib/al-results/contact";
import { SHY_META, type AlStudent } from "@/lib/al-results/types";

/** One student on the no-login progress page: their result, class record and, when the batch allows it, their numbers. */
export function ProgressStudent({ token, student, onClose }: { token: string; student: AlStudent | null; onClose: () => void }) {
  // Keeps the last student on screen while the panel slides out.
  const [last, setLast] = useState(student);
  if (student && student !== last) setLast(student);
  const shown = student ?? last;
  return (
    <Sheet open={Boolean(student)} onOpenChange={(next) => !next && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        {shown && (
          <>
            <SheetHeader className="border-b px-5 py-4 pr-12">
              <SheetTitle className="text-lg leading-snug font-medium">{shown.fullName}</SheetTitle>
              <SheetDescription>
                {[shown.school, shown.district, SHY_META[shown.shyBucket].label].filter(Boolean).join(" · ")}
              </SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5">
              <Contact key={shown.id} token={token} studentId={shown.id} />
              <ResultSlip
                indexNumber=""
                stream={shown.stream}
                ictGrade={shown.ictGrade ?? ""}
                subjects={shown.subjects}
                generalEnglishGrade={shown.generalEnglishGrade ?? ""}
                commonGeneralTest={shown.commonGeneralTest}
                zScore={shown.zScore === null ? "" : shown.zScore.toFixed(4)}
                districtRank={shown.districtRank?.toLocaleString("en-US") ?? ""}
                islandRank={shown.islandRank?.toLocaleString("en-US") ?? ""}
              />
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                {(
                  [
                    ["Enrolments", shown.enrollments],
                    ["Live classes", shown.liveSessions],
                    ["Recordings", shown.recordingsWatched],
                    ["Study hours", shown.studyHours],
                    ["Papers", shown.papersWritten],
                    ["Institute", shown.institute || "Not given"],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Asked for one student at a time. Shows nothing when the batch keeps numbers off this link. */
function Contact({ token, studentId }: { token: string; studentId: string }) {
  const [state, setState] = useState<"loading" | "failed" | { contact: AlContact | null }>("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    getAlProgressContactAction(token, studentId)
      .then((res) => current && setState(res.ok ? { contact: res.data ?? null } : "failed"))
      .catch(() => current && setState("failed"));
    return () => {
      current = false;
    };
  }, [token, studentId, attempt]);

  if (state === "loading") {
    return (
      <p role="status" className="text-muted-foreground flex h-11 items-center gap-2 text-sm">
        <Loader2Icon aria-hidden className="size-4 animate-spin" />
        Getting contact numbers
      </p>
    );
  }
  if (state === "failed") {
    return (
      <div className="flex items-center justify-between gap-3 text-sm">
        <p className="text-muted-foreground">Contact numbers didn&apos;t load</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setState("loading");
            setAttempt(attempt + 1);
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
  if (!state.contact) return null;
  const { call, whatsapp } = contactLinks(state.contact);
  if (!call && !whatsapp) return <p className="text-muted-foreground text-sm">No contact number for this student</p>;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {call && (
        <Button variant="outline" className="h-auto min-h-11 justify-start py-2" asChild>
          <a href={call.href}>
            <PhoneIcon />
            <span className="text-left">
              <span className="block">Call</span>
              <span className="text-muted-foreground block font-mono text-xs tabular-nums">{call.text}</span>
            </span>
          </a>
        </Button>
      )}
      {whatsapp && (
        <Button variant="outline" className="h-auto min-h-11 justify-start py-2" asChild>
          <a href={whatsapp.href} target="_blank" rel="noopener noreferrer">
            <MessageCircleIcon />
            <span className="text-left">
              <span className="block">WhatsApp</span>
              <span className="text-muted-foreground block font-mono text-xs tabular-nums">{whatsapp.text}</span>
            </span>
          </a>
        </Button>
      )}
    </div>
  );
}
