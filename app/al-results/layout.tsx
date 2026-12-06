/** Public A/L Results student submission portal (no login, no app shell). */
export default function PublicAlResultsLayout({ children }: LayoutProps<"/al-results">) {
  return (
    <main className="bg-muted/40 flex min-h-svh items-start justify-center px-4 py-8 sm:py-12">
      {children}
    </main>
  );
}
