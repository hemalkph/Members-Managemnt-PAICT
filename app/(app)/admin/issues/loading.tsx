import { Skeleton } from "@/components/ui/skeleton";

/** The shape of the sheet until the issues are here. */
export default function StudentIssuesLoading() {
  return (
    <div className="grid gap-3" role="status" aria-label="Opening Student issues">
      <h1 className="text-xl font-medium tracking-tight">Student issues</h1>
      <Skeleton className="h-9 w-full max-w-xl" />
      <div className="bg-card grid gap-px overflow-hidden rounded-xl border p-2">
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} className="h-8 rounded-md" />
        ))}
      </div>
    </div>
  );
}
