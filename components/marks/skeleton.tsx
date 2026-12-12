import { Skeleton } from "@/components/ui/skeleton";

/** The desk while it loads, in the shape of the real one. */
export function MarksSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-2xl border p-2">
        <Skeleton className="h-11 w-44 rounded-full md:h-9" />
        <Skeleton className="hidden h-5 w-56 md:block" />
        <Skeleton className="ml-auto h-9 w-28 rounded-full" />
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          <Skeleton className="h-11 w-full max-w-md rounded-full md:h-9" />
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-56 w-full rounded-2xl" />
        </div>
        <Skeleton className="hidden h-72 rounded-2xl xl:block" />
      </div>
    </div>
  );
}
