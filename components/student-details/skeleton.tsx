import { Skeleton } from "@/components/ui/skeleton";

/** The list while it loads, in the shape of the real one, so nothing jumps. */
export function StudentDetailsSkeleton() {
  return (
    <div className="space-y-4">
      <div className="bg-card space-y-3 rounded-xl border p-4">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-9 w-80 max-w-full" />
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border p-2">
        <Skeleton className="h-11 min-w-0 flex-1 basis-56 md:h-9" />
        <Skeleton className="h-9 w-64 rounded-full" />
      </div>
      <div className="bg-card divide-y rounded-xl border">
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className="flex h-12 items-center gap-6 px-4">
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-4 w-48" />
          </div>
        ))}
      </div>
    </div>
  );
}
