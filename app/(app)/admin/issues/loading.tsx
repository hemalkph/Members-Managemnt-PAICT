import { SI } from "@/components/issues/ui";
import { cn } from "@/lib/utils";
import "@/components/issues/issues.css";

/** The shapes of the page until the students are here. */
export default function StudentIssuesLoading() {
  return (
    <div className={cn(SI, "si-left")} role="status" aria-label="Opening Student issues">
      <header className="si-head">
        <h1>Student issues</h1>
      </header>
      <div className="si-add h-[60px]" />
      <ul className="si-rows max-w-[760px] opacity-60" aria-hidden>
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="si-row" />
        ))}
      </ul>
    </div>
  );
}
