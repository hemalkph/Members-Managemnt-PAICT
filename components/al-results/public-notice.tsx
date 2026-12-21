import { LockIcon } from "lucide-react";

/** A short message card for the no-login A/L pages (old link, paused form). */
export function PublicNotice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-card w-full max-w-xl rounded-2xl border p-5 text-center shadow-sm sm:p-6">
      <div className="bg-muted text-muted-foreground mx-auto flex size-12 items-center justify-center rounded-full">
        <LockIcon className="size-5" />
      </div>
      <h1 className="mt-4 text-lg font-medium">{title}</h1>
      <p className="text-muted-foreground mt-2 text-sm">{children}</p>
    </section>
  );
}
