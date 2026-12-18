import { SlidingTabs } from "@/components/fx/sliding-tabs";

/** Submissions, Portfolio and Guides: the views of My work. */
export function WorkTabs({ value }: { value: "work" | "portfolio" | "guides" }) {
  return (
    <SlidingTabs
      aria-label="My work"
      value={value}
      tabs={[
        { key: "work", label: "Submissions", href: "/work" },
        { key: "portfolio", label: "Portfolio", href: "/work/portfolio" },
        { key: "guides", label: "Guides", href: "/work/guides" },
      ]}
    />
  );
}
