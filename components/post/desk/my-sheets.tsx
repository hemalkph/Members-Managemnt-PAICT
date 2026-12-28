import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { monthLabel } from "@/lib/core/month";
import type { MyPostRound } from "@/lib/post/queries";
import "./desk.css";

const DUTY = { pack: "Packing", label: "Labels and numbers" } as const;

/** The sheets one person was asked to work on. With a single one, Speed Post opens it without this page. */
export function MySheets({ sheets }: { sheets: MyPostRound[] }) {
  return (
    <div className="space-y-6">
      <PageHeader title={<h1 className="text-xl font-medium tracking-tight">Speed Post</h1>} description={sheets.length ? "Your sheets" : undefined} />
      {sheets.length ? (
        <ul className="dk-mine">
          {sheets.map((s) => (
            <li key={s.id}>
              <Link href={`/admin/post/${s.id}`}>
                <span className="dk-page" aria-hidden>
                  <i />
                  <i data-next={s.status === "packing" ? "" : undefined} />
                  <i />
                  <i />
                </span>
                <b>
                  {monthLabel(s.month)}
                  {s.kind === "top_up" && ", top-up"}
                </b>
                <span>{s.batch}</span>
                <span>{s.duties.map((d) => DUTY[d]).join(", ")}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="dk-none">
          <span className="dk-page" aria-hidden />
          <h2>No sheet for you right now</h2>
          <p>When somebody adds you to a posting sheet, it opens here.</p>
        </div>
      )}
    </div>
  );
}
