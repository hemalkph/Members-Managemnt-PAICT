import { RouteLoadingSignal } from "@/components/route-loading";
import { Skeleton } from "@/components/ui/skeleton";

/** The profile's frame while it loads: title, details form and the photo column in their places. */
export default function ProfileLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading your profile">
      <RouteLoadingSignal />
      <div className="space-y-2">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Skeleton className="h-[480px] rounded-xl" />
        <div className="grid content-start gap-6">
          <Skeleton className="h-56 rounded-xl" />
          <Skeleton className="h-20 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
