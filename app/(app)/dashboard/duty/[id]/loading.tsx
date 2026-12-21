import { Skeleton } from "@/components/ui/skeleton";

export default function DutyLoading() {
  return (
    <div className="mx-auto max-w-lg space-y-4" aria-busy="true" aria-label="Loading the duty">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-64" />
      <Skeleton className="h-48 w-full rounded-xl" />
      <Skeleton className="h-12 w-full rounded-xl" />
    </div>
  );
}
