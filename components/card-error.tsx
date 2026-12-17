"use client";

import { catchError, type ErrorInfo } from "next/error";
import { RotateCcwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Wrap one streamed part of a page: if it fails, only that part shows this note and a retry.
 * The rest of the page stays as it is. `className` keeps the part's height so nothing jumps.
 */
export const CardBoundary = catchError(function CardError(
  { label, className }: { label: string; className?: string },
  { retry }: ErrorInfo,
) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-start justify-center gap-3 rounded-xl border border-dashed p-5 text-sm",
        className,
      )}
    >
      <p className="text-muted-foreground">Could not load {label}</p>
      <Button variant="outline" size="sm" onClick={retry}>
        <RotateCcwIcon /> Try again
      </Button>
    </div>
  );
});
