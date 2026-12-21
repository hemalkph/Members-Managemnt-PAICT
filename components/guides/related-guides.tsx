"use client";

import Link from "next/link";
import { useState } from "react";
import { BookOpenTextIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { searchGuidesAction } from "@/lib/actions/guides";
import type { GuideHit } from "@/lib/guides/search";

/** Guides for a piece of work's role, loaded when opened. Only what the viewer may read. */
export function RelatedGuides({
  roleId,
  className,
  onPick,
}: {
  roleId: string | null;
  className?: string;
  /** Instead of opening a guide: hand it back (a reviewer adds it to the comment). */
  onPick?: (hit: GuideHit) => void;
}) {
  const [open, setOpen] = useState(false);
  const [hits, setHits] = useState<GuideHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (hits) return;
    const result = await searchGuidesAction({ text: "", role_id: roleId }).catch(() => ({
      ok: false as const,
      error: "Could not reach the server. Try again.",
    }));
    if (result.ok) setHits(result.data ?? []);
    else setError(result.error);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" size="sm" variant="outline" className={className ?? "h-8 text-xs"}>
          <BookOpenTextIcon className="size-3.5" /> Guides
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-2">
        <p className="text-sm font-medium">{onPick ? "Add a guide to the comment" : "Guides for this work"}</p>
        {error ? (
          <p className="text-muted-foreground text-sm">{error}</p>
        ) : !hits ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Loader2Icon className="size-4 animate-spin" /> Loading
          </p>
        ) : hits.length === 0 ? (
          <p className="text-muted-foreground text-sm">No guides for this role yet.</p>
        ) : (
          <ul className="space-y-1">
            {hits.map((h) => (
              <li key={h.guideId}>
                {onPick ? (
                  <button
                    type="button"
                    className="hover:bg-muted block w-full rounded-md px-2 py-1.5 text-left text-sm"
                    onClick={() => {
                      onPick(h);
                      setOpen(false);
                    }}
                  >
                    {h.title}
                  </button>
                ) : (
                  <Link
                    href={`/work/guides?open=${h.guideId}`}
                    className="hover:bg-muted block rounded-md px-2 py-1.5 text-sm"
                  >
                    {h.title}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
        <Link href="/work/guides" className="text-muted-foreground block text-xs underline underline-offset-2">
          All guides
        </Link>
      </PopoverContent>
    </Popover>
  );
}
