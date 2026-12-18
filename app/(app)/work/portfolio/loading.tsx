import { RouteLoadingSignal } from "@/components/route-loading";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <>
      <RouteLoadingSignal />
      <div className="space-y-6" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-9 w-80 max-w-full rounded-full" />
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
      </div>
    </>
  );
}
