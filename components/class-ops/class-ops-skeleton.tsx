import { RouteLoadingSignal } from "@/components/route-loading";
import { Skeleton } from "@/components/ui/skeleton";

/** The Classes page below its header, while its data loads: chart and to-dos, tabs, then the list. */
export function ClassOpsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="bg-card rounded-xl border p-4 lg:col-span-2">
          <Skeleton className="mb-2 h-4 w-40" />
          <Skeleton className="h-[220px] w-full" />
        </div>
        <div className="bg-card space-y-2 rounded-xl border p-3">
          <Skeleton className="h-4 w-12" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-10 w-48 rounded-full" />
        <div className="flex gap-2">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="size-9" />
        </div>
      </div>
      {Array.from({ length: 2 }).map((_, g) => (
        <div key={g} className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <div className="bg-card divide-y rounded-xl border">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex min-h-16 items-center gap-4 px-4 py-3">
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-64" />
                </div>
                <Skeleton className="h-8 w-28" />
              </div>
            ))}
          </div>
        </div>
      ))}
      <RouteLoadingSignal />
    </div>
  );
}
