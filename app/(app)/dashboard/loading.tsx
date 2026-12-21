import { Skeleton } from "@/components/ui/skeleton";

/** The dashboard's frame while it loads: title, ruler, band, phone and lists in their places. */
export default function DashboardLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading your work">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex-1 space-y-3">
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-4 w-full max-w-xl" />
        </div>
        <Skeleton className="h-10 w-full rounded-lg sm:w-36" />
      </div>
      <MyDaySkeleton />
      <DashboardGridSkeleton />
    </div>
  );
}

/** My Day while it loads: its title and a few rows. */
export function MyDaySkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-32 rounded-xl" />
    </div>
  );
}

/** The band, phone and lists in their places: the page frame and the grid's own fallback. */
export function DashboardGridSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:grid-rows-[auto_auto_1fr]" aria-hidden>
      <Skeleton className="h-48 rounded-3xl lg:col-span-2 lg:col-start-1 lg:row-start-1" />
      <Skeleton className="mx-auto h-[560px] w-full max-w-[300px] rounded-[2.5rem] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-12" />
      <div className="space-y-6 lg:col-start-1 lg:row-span-2 lg:row-start-2">
        <Skeleton className="h-12 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    </div>
  );
}
