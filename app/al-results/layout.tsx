import { BrandLogo } from "@/components/brand-logo";
import { PAYSLIP_ORGANISATION } from "@/lib/core/config";

/** Public A/L Results student form (no login, no app shell). */
export default function PublicAlResultsLayout({ children }: LayoutProps<"/al-results">) {
  return (
    <main className="bg-muted/40 flex min-h-svh flex-col items-center px-4 py-8 sm:py-12">
      <div className="mb-6 flex items-center gap-3">
        <BrandLogo className="h-8" priority />
        <span className="text-muted-foreground text-sm">{PAYSLIP_ORGANISATION}</span>
      </div>
      {children}
    </main>
  );
}
