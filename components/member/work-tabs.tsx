import { SlidingTabs } from "@/components/fx/sliding-tabs";
import { ScrollFade } from "@animate-ui/react/primitives/effects/scroll-fade";

/** Submissions, Portfolio, Guides and Requests: the views of My work. */
export function WorkTabs({ value }: { value: "work" | "portfolio" | "guides" | "requests" }) {
  return (
    <ScrollFade orientation="horizontal" className="max-w-full overflow-x-auto [scrollbar-width:none]">
      <SlidingTabs
        aria-label="My work"
        value={value}
        tabs={[
          { key: "work", label: "Submissions", href: "/work" },
          { key: "portfolio", label: "Portfolio", href: "/work/portfolio" },
          { key: "guides", label: "Guides", href: "/work/guides" },
          { key: "requests", label: "Requests", href: "/work/requests" },
        ]}
      />
    </ScrollFade>
  );
}
