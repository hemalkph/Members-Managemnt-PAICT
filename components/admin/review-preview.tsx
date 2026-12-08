"use client";

import { useState } from "react";
import { DownloadIcon, ExternalLinkIcon, FileIcon, FileTextIcon, Link2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBytes } from "@/lib/core/format";
import { useFileLinks } from "@/lib/review/file-links";
import { previewKind } from "@/lib/review/preview";

type Attachment = { id: string; file_name: string; size_bytes: number };

const hostname = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/**
 * The work itself: images inline, PDFs on a click, other files as rows, links as cards.
 * One request signs every file of the item, and only once the reviewer stops on it.
 */
export function ReviewPreview({
  submissionId,
  attachments,
  links,
}: {
  submissionId: string;
  attachments: Attachment[];
  links: string[];
}) {
  const { files, loading } = useFileLinks(attachments.length > 0 ? submissionId : null);
  const [lightbox, setLightbox] = useState<{ url: string; name: string } | null>(null);
  const [openPdfs, setOpenPdfs] = useState<Set<string>>(new Set());
  const urlOf = (id: string) => files.find((f) => f.id === id)?.url ?? null;

  if (attachments.length === 0 && links.length === 0) return null;

  return (
    <div className="grid gap-3">
      <p className="text-sm font-medium">The work</p>

      {attachments.map((a) => {
        const kind = previewKind(a.file_name);
        const url = urlOf(a.id);
        if (kind === "image" && (loading || url)) {
          return (
            <figure key={a.id} className="grid gap-1.5">
              {url ? (
                <button
                  type="button"
                  className="bg-muted/40 overflow-hidden rounded-lg border"
                  onClick={() => setLightbox({ url, name: a.file_name })}
                  aria-label={`Show ${a.file_name} full size`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed URL, not an optimisable asset */}
                  <img
                    src={url}
                    alt={a.file_name}
                    loading="lazy"
                    decoding="async"
                    className="mx-auto max-h-[320px] w-auto object-contain"
                  />
                </button>
              ) : (
                <Skeleton className="h-48 w-full rounded-lg" />
              )}
              <FileRow attachment={a} />
            </figure>
          );
        }
        if (kind === "pdf") {
          const shown = openPdfs.has(a.id);
          return (
            <div key={a.id} className="grid gap-1.5">
              {shown && url && (
                <iframe src={`${url}#view=FitH`} title={a.file_name} className="h-[360px] w-full rounded-lg border" />
              )}
              <FileRow attachment={a}>
                {!shown && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!url}
                    onClick={() => setOpenPdfs((s) => new Set(s).add(a.id))}
                  >
                    Show PDF
                  </Button>
                )}
              </FileRow>
            </div>
          );
        }
        return <FileRow key={a.id} attachment={a} />;
      })}

      {links.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {links.map((url) => (
            <li key={url}>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:bg-muted/50 flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors"
              >
                <Link2Icon className="text-muted-foreground size-4 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{hostname(url)}</span>
                  <span className="text-muted-foreground block truncate text-xs">{url}</span>
                </span>
                <ExternalLinkIcon className="text-muted-foreground size-3.5 shrink-0" />
              </a>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={lightbox !== null} onOpenChange={(open) => !open && setLightbox(null)}>
        <DialogContent className="grid max-w-[95vw] place-items-center p-2 sm:max-w-[95vw]">
          <DialogTitle className="sr-only">{lightbox?.name}</DialogTitle>
          {lightbox && (
            // eslint-disable-next-line @next/next/no-img-element -- same signed URL as the inline image, already downloaded
            <img src={lightbox.url} alt={lightbox.name} className="max-h-[85vh] w-auto rounded-md object-contain" />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FileRow({ attachment: a, children }: { attachment: Attachment; children?: React.ReactNode }) {
  const pdf = previewKind(a.file_name) === "pdf";
  const Icon = pdf ? FileTextIcon : FileIcon;
  return (
    <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
      <Icon className="text-muted-foreground size-4 shrink-0" />
      <a
        href={`/files/${a.id}`}
        target="_blank"
        rel="noopener noreferrer"
        className="min-w-0 flex-1 truncate hover:underline"
      >
        {a.file_name}
      </a>
      <span className="text-muted-foreground text-xs tabular-nums">{formatBytes(a.size_bytes)}</span>
      {children}
      <Button asChild variant="ghost" size="icon-sm" aria-label={`Download ${a.file_name}`}>
        <a href={`/files/${a.id}?download=1`}>
          <DownloadIcon />
        </a>
      </Button>
    </div>
  );
}
