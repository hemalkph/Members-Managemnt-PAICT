import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One exam sheet drawn in code: ruled lines and a column of answer bubbles. */
export function Sheet({ className, bubbles = true }: { className?: string; bubbles?: boolean }) {
  return (
    <svg viewBox="0 0 120 160" aria-hidden className={cn("drop-shadow-[0_18px_30px_rgb(3_20_70/0.35)]", className)}>
      <rect width="120" height="160" rx="6" fill="white" fillOpacity="0.95" />
      <path d="M100 0h14a6 6 0 0 1 6 6v14z" fill="#dbe7fb" />
      <rect x="12" y="14" width="56" height="7" rx="3.5" fill="#0868D8" fillOpacity="0.85" />
      <rect x="12" y="27" width="36" height="4" rx="2" fill="#94a3b8" fillOpacity="0.6" />
      {[44, 58, 72, 86, 100, 114, 128, 142].map((y) => (
        <g key={y}>
          <rect x="12" y={y} width={bubbles ? 54 : 96} height="3" rx="1.5" fill="#cbd5e1" />
          {bubbles &&
            [76, 86, 96, 106].map((x, i) => (
              <circle
                key={x}
                cx={x}
                cy={y + 1.5}
                r="3.2"
                fill={(y / 14 + i) % 4 === 0 ? "#0868D8" : "none"}
                stroke="#94a3b8"
                strokeWidth="0.9"
              />
            ))}
        </g>
      ))}
    </svg>
  );
}

/**
 * The team's desk: the brand blues with a few exam sheets lying across it.
 * The one rich surface on a page; glass panes sit on top of it.
 */
export function Desk({ children, className, sheets = "right" }: { children: ReactNode; className?: string; sheets?: "right" | "none" }) {
  return (
    <section
      className={cn(
        "relative isolate overflow-hidden rounded-3xl text-white",
        "bg-[radial-gradient(120%_140%_at_0%_0%,#0a47c4_0%,#0838A8_38%,#062a80_100%)]",
        "dark:bg-[radial-gradient(120%_140%_at_0%_0%,#0b3a9a_0%,#072a78_45%,#041a4f_100%)]",
        className,
      )}
    >
      {/* light from the window, upper right */}
      <span
        aria-hidden
        className="absolute -top-1/3 right-[-10%] -z-10 h-[140%] w-[70%] rounded-full bg-[radial-gradient(closest-side,#08B8F8_0%,#0888F8_35%,transparent_75%)] opacity-70 dark:opacity-45"
      />
      {sheets === "right" && (
        <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 -z-10 hidden w-[52%] sm:block">
          <Sheet className="absolute top-[8%] right-[30%] w-28 -rotate-12 opacity-90" />
          <Sheet className="absolute top-[38%] right-[6%] w-32 rotate-[9deg]" bubbles={false} />
          <Sheet className="absolute -bottom-10 right-[44%] w-24 rotate-[24deg] opacity-80" />
        </span>
      )}
      {/* fine paper grain so the blue doesn't read as flat plastic */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.07] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
      {children}
    </section>
  );
}
