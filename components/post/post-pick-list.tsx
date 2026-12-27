import { rackPlace } from "@/components/post/sheet/pack";
import { monthLabel } from "@/lib/core/month";
import { trayLetter } from "@/lib/post/contents";
import type { PackingSummary } from "@/lib/post/queries";

/** The printed store-room list: how many of each tute to fetch and where they are, then what goes in each pile. */
export function PickSheet({ summary }: { summary: PackingSummary }) {
  return (
    <div className="space-y-6 bg-white p-[14mm] text-sm text-black">
      <h1 className="text-lg font-medium">
        Store-room list, {summary.round.batch}, {monthLabel(summary.round.month)}
        {summary.round.kind === "top_up" && " top-up"}
      </h1>
      <table className="w-full border-collapse tabular-nums">
        <thead>
          <tr className="border-b border-black text-left">
            <th className="py-1.5 font-medium">Tute</th>
            <th className="py-1.5 font-medium">Place</th>
            <th className="py-1.5 text-right font-medium">Whole round</th>
            <th className="py-1.5 text-right font-medium">Still to fetch</th>
          </tr>
        </thead>
        <tbody>
          {summary.pick.map((p) => (
            <tr key={p.tute_id} className="break-inside-avoid border-b border-neutral-300">
              <td className="py-1.5">{p.name}</td>
              <td className="py-1.5">{rackPlace(p.rack_shelf, p.rack_slot)}</td>
              <td className="py-1.5 text-right">{p.total}</td>
              <td className="py-1.5 text-right">{p.remaining}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="grid grid-cols-2 gap-3">
        {summary.trays.map((t) => (
          <div key={t.tray} className="break-inside-avoid rounded-lg border border-neutral-400 p-3">
            <div className="flex justify-between border-b border-neutral-300 pb-1.5 font-medium">
              <span>
                {trayLetter(t.tray - 1)}
                {t.special && ", special"}
              </span>
              <span className="tabular-nums">
                {t.total} parcel{t.total === 1 ? "" : "s"}, {t.remaining} left
              </span>
            </div>
            <ul className="mt-1.5 space-y-0.5">
              {t.items.map((it) => (
                <li key={it.tute_id} className="flex justify-between gap-2">
                  <span>{it.name}</span>
                  <span className="tabular-nums">
                    {it.qty} each, {it.qty * t.total} in all
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
