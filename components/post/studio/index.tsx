"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { PostLabelLayout } from "@/lib/post/queries";
import { DEFAULT_LAYOUT } from "@/lib/post/sheets";

// In the browser only: both read their labels there, and the Excel library can't be built for the server.
const loading = () => <Skeleton className="h-96 w-full" />;
const LabelSets = dynamic(() => import("./sets").then((m) => m.LabelSets), { ssr: false, loading });
const Studio = dynamic(() => import("./studio").then((m) => m.Studio), { ssr: false, loading });

/** The Label studio: one saved set, or all of them. */
export function LabelStudioPage({ set, layouts }: { set: string | null; layouts: PostLabelLayout[] }) {
  return set ? <Studio key={set} id={set} layouts={layouts} /> : <LabelSets layout={layouts[0]?.layout ?? DEFAULT_LAYOUT} />;
}
