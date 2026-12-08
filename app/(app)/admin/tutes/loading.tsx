import { Skeleton } from "@/components/ui/skeleton";
import { TuteStockSkeleton } from "@/components/tutes/tute-stock-skeleton";

export default function Loading() {
  return (
    <div className="space-y-4">
      {/* PageHeader */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <Skeleton className="h-7 w-36" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-40 rounded-md" />
      </div>
      <TuteStockSkeleton />
    </div>
  );
}
