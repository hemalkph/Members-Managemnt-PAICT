import { RouteLoadingSignal } from "@/components/route-loading";
import { Skeleton } from "@/components/ui/skeleton";

/** Fee reminders while its data loads: header, class and months, the flow bar and to-dos, then the list. */
export function FeeSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-7 w-44" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-9 w-44" />
        <div className="ml-auto flex gap-2">
          <Skeleton className="h-9 w-32" />
          <Skeleton className="size-9" />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="bg-card space-y-3 rounded-xl border p-4 lg:col-span-2">
          <Skeleton className="h-4 w-72 max-w-full" />
          <Skeleton className="h-8 w-full rounded-lg" />
          <Skeleton className="h-3 w-80 max-w-full" />
        </div>
        <div className="bg-card space-y-2 rounded-xl border p-3">
          <Skeleton className="h-4 w-12" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-9 w-24" />
      </div>
      <div className="bg-card divide-y rounded-xl border">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex min-h-14 items-center gap-4 px-4 py-2.5">
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="hidden h-4 w-32 md:block" />
            <Skeleton className="hidden h-4 w-28 md:block" />
            <Skeleton className="size-9" />
          </div>
        ))}
      </div>
      <RouteLoadingSignal />
    </div>
  );
}
