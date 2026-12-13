"use client";

import { useEffect, useState } from "react";
import { DownloadIcon, ExternalLinkIcon } from "lucide-react";
import { Lens } from "@/components/aceternity/lens";
import { shortPart } from "@/components/marks/parts";
import { RubberSegment } from "@/components/reactbits/rubber-segment";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Answer, Part } from "@/lib/marks/types";
import { cn } from "@/lib/utils";

type Loaded =
  | { state: "loading" }
  | { state: "shown"; url: string; image: boolean; ext: string }
  | { state: "away"; drive: string | null };

const EXT: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
  "image/heif": ".heif",
};

/** "250004 Lasindu Nimsara RFP 05 MCQ.jpg", without characters a file name can't hold. */
export const fileName = (bits: (string | null)[], ext: string) =>
  bits
    .filter(Boolean)
    .join(" ")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim() + ext;

/** The answer a student sent online, read through the app, so markers need no Google access. */
export function AnswerPanel({
  answers,
  parts,
  name,
  no,
  exam,
  className,
}: {
  answers: Answer[];
  parts: Part[];
  name: string;
  no: string | null;
  exam: string;
  className?: string;
}) {
  const [partId, setPartId] = useState(answers[0]?.partId ?? "");
  const answer = answers.find((a) => a.partId === partId) ?? answers[0];
  const [loaded, setLoaded] = useState<Loaded & { key: string }>({ state: "loading", key: "" });
  const key = answer ? `${answer.sheetId}/${answer.partId}/${answer.file}` : "";

  useEffect(() => {
    if (!answer) return;
    let url: string | null = null;
    let gone = false;
    void (async () => {
      const res = await fetch(`/api/marks/answer/${answer.sheetId}/${answer.partId}`).catch(() => null);
      const type = res?.headers.get("content-type") ?? "";
      if (!res?.ok || type.includes("json")) {
        const drive =
          res && type.includes("json")
            ? (((await res.json().catch(() => null)) as { drive?: string } | null)?.drive ?? null)
            : null;
        if (!gone) setLoaded({ state: "away", drive, key });
        return;
      }
      url = URL.createObjectURL(await res.blob());
      if (gone) URL.revokeObjectURL(url);
      else
        setLoaded({
          state: "shown",
          url,
          image: type.startsWith("image/"),
          ext: EXT[type.split(";")[0].trim()] ?? "",
          key,
        });
    })();
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [answer, key]);

  if (!answer) return null;
  const now: Loaded = loaded.key === key ? loaded : { state: "loading" };
  const part = parts.find((p) => p.id === answer.partId);
  const sent = answer.sentAt
    ? new Date(answer.sentAt).toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : null;

  return (
    <section
      aria-label={`Online answer of ${name}`}
      className={cn("bg-card flex min-h-0 flex-col gap-3 rounded-2xl border p-3", className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        {answers.length > 1 ? (
          <RubberSegment
            label="Answer"
            value={answer.partId}
            onChange={setPartId}
            options={answers.map((a) => {
              const part = parts.find((p) => p.id === a.partId);
              return { value: a.partId, label: part ? shortPart(part) : "Paper" };
            })}
          />
        ) : (
          <span className="text-sm">Online answer</span>
        )}
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground text-sm">
            {sent && `Sent ${sent}`}
            {answer.sentCount > 1 && `, ${answer.sentCount} times`}
          </span>
          {now.state === "shown" && (
            <Button asChild variant="outline" size="sm" className="h-11 md:h-8">
              <a href={now.url} download={fileName([no, name, exam, part ? shortPart(part) : "answer"], now.ext)}>
                <DownloadIcon strokeWidth={1.5} /> Download
              </a>
            </Button>
          )}
        </div>
      </div>
      <div className="bg-muted/40 relative min-h-0 flex-1 overflow-hidden rounded-xl">
        {now.state === "loading" && <Skeleton className="absolute inset-0 rounded-xl" />}
        {now.state === "shown" &&
          (now.image ? (
            <div className="h-full overflow-auto">
              <Lens zoomFactor={2.5} lensSize={180}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a private blob, not an optimisable image */}
                <img src={now.url} alt={`Answer of ${name}`} className="w-full" />
              </Lens>
            </div>
          ) : (
            <iframe src={now.url} title={`Answer of ${name}`} className="size-full" />
          ))}
        {now.state === "away" && (
          <div className="grid h-full place-content-center gap-3 p-6 text-center text-sm">
            <p>
              The app can&apos;t open this answer. Share the Form&apos;s upload folder with the app&apos;s Google
              account.
            </p>
            {now.drive && (
              <a
                href={now.drive}
                target="_blank"
                rel="noreferrer"
                className="text-primary inline-flex items-center justify-center gap-1.5 underline-offset-4 hover:underline"
              >
                Open in Google Drive <ExternalLinkIcon className="size-4" strokeWidth={1.5} />
              </a>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
