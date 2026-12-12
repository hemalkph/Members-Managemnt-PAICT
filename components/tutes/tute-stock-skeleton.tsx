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
        <div className="bg-card/40 border-foreground/8 relative space-y-6 overflow-hidden rounded-xl border px-4 py-4">
          <div className="bg-muted absolute inset-y-0 left-0 w-4" />
          <div className="bg-muted absolute inset-y-0 right-0 w-4" />
          {Array.from({ length: 3 }).map((_, s) => (
            <div key={s} className="space-y-1.5">
              <Skeleton className="mx-3 h-4 w-56" />
              <div className="bg-muted/40 overflow-hidden border-y pt-4">
                <div className="flex px-2">
                  {Array.from({ length: 5 }).map((_, b) => (
                    <div key={b} className="flex w-36 shrink-0 flex-col items-center">
                      <div className="flex h-[128px] flex-col items-center justify-end pb-3">
                        <Skeleton className="h-20 w-16 rounded-md" />
                        <Skeleton className="mt-px h-8 w-[68px] rounded-sm" />
                      </div>
                      <div className="flex h-9 items-center">
                        <Skeleton className="h-6 w-20 rounded-md" />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="bg-muted -mt-16 h-16" />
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
