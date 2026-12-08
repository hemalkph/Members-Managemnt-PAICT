import { RouteLoadingSignal } from "@/components/route-loading";
import { Skeleton } from "@/components/ui/skeleton";
import type { StockView } from "@/lib/tutes/rack";

/**
 * The Tute stock page below its header while its data loads, in the shape of the view that will appear
 * (the remembered List or Rack), so nothing jumps when the real page lands.
 */
export function TuteStockSkeleton({ view = "list" }: { view?: StockView }) {
  return (
    <div className="space-y-4">
      {/* Tabs and the main action */}
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-9 w-72 rounded-full" />
        <Skeleton className="h-8 w-32 rounded-md" />
      </div>

      {/* To-do band */}
      <Skeleton className="h-[72px] w-full rounded-xl" />

      {/* Glass toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border px-3 py-2">
        <Skeleton className="h-9 w-96 max-w-full rounded-full" />
        <Skeleton className="h-9 w-52 rounded-md" />
        <Skeleton className="ml-auto h-9 w-32 rounded-full" />
      </div>

      {view === "rack" ? (
        <div className="relative space-y-6 px-4 sm:px-5">
          <div className="bg-muted absolute inset-y-0 left-0 w-2 rounded-sm" />
          <div className="bg-muted absolute inset-y-0 right-0 w-2 rounded-sm" />
          {Array.from({ length: 3 }).map((_, s) => (
            <div key={s} className="space-y-2">
              <Skeleton className="h-4 w-56" />
              <div className="bg-muted/40 overflow-hidden rounded-t-lg pt-3">
                <div className="flex">
                  {Array.from({ length: 5 }).map((_, b) => (
                    <div key={b} className="flex w-28 shrink-0 flex-col items-center">
                      <div className="flex h-[120px] flex-col items-center justify-end">
                        <Skeleton className="h-20 w-16 rounded-md" />
                        <Skeleton className="mt-px h-8 w-[68px] rounded-sm" />
                      </div>
                      <div className="flex h-9 items-center">
                        <Skeleton className="h-6 w-20 rounded-md" />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="bg-muted -mt-9 h-9" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          <Skeleton className="h-4 w-44" />
          <div className="bg-card divide-y rounded-xl border">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4">
                  <Skeleton className="h-14 w-11 shrink-0 rounded-md" />
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-56" />
                    <Skeleton className="h-3 w-36" />
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <Skeleton className="h-6 w-28 rounded-md" />
                  <Skeleton className="h-8 w-28 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <RouteLoadingSignal />
    </div>
  );
}
