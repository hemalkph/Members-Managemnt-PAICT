import { Skeleton } from "@/components/ui/skeleton";

/** The overview's frame while it loads: title, ruler, band, chart and rail in their places. */
export default function OverviewLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading the overview">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex-1 space-y-3">
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-4 w-full max-w-xl" />
        </div>
        <Skeleton className="h-10 w-full rounded-lg sm:w-52" />
      </div>
      <Skeleton className="h-52 rounded-3xl" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <Skeleton className="h-[360px] rounded-xl" />
          <Skeleton className="h-56 rounded-xl" />
        </div>
        <div className="space-y-6">
          <Skeleton className="h-96 rounded-xl" />
          <Skeleton className="h-40 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
