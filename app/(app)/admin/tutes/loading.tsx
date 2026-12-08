import { cookies } from "next/headers";
import { Skeleton } from "@/components/ui/skeleton";
import { TuteStockSkeleton } from "@/components/tutes/tute-stock-skeleton";
import { STOCK_VIEW_COOKIE, readStockView } from "@/lib/tutes/rack";

export default async function Loading() {
  const view = readStockView((await cookies()).get(STOCK_VIEW_COOKIE)?.value);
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
      <TuteStockSkeleton view={view} />
    </div>
  );
}
