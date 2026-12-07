import { Desk } from "@/components/fx/desk";
import { RouteLoadingSignal } from "@/components/route-loading";
import { Skeleton } from "@/components/ui/skeleton";

/** Shaped like the A/L Results desk so the page doesn't jump when it loads. */
export default function Loading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading A/L Results">
      <RouteLoadingSignal />
      <Desk className="space-y-6 px-6 py-7 sm:px-8" sheets="none">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-3">
            <Skeleton className="h-9 w-48 bg-white/20" />
            <Skeleton className="h-5 w-72 max-w-full bg-white/15" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-10 w-40 rounded-full bg-white/15" />
            <Skeleton className="h-10 w-32 rounded-full bg-white/25" />
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-12">
          <Skeleton className="h-44 rounded-2xl bg-white/10 lg:col-span-5" />
          <div className="grid grid-cols-2 gap-4 lg:col-span-7">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-20 rounded-2xl bg-white/10" />
            ))}
          </div>
        </div>
      </Desk>

      <Skeleton className="h-10 w-80 max-w-full rounded-full" />
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-10 min-w-60 flex-1 rounded-lg" />
        <Skeleton className="h-10 w-44 rounded-lg" />
        <Skeleton className="h-10 w-44 rounded-lg" />
        <Skeleton className="h-10 w-32 rounded-lg" />
      </div>
      <div className="overflow-hidden rounded-xl border">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex h-14 items-center gap-4 border-b px-4 last:border-b-0">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-12" />
            <Skeleton className="hidden h-4 w-32 sm:block" />
            <Skeleton className="ml-auto h-6 w-6 rounded-md" />
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}
