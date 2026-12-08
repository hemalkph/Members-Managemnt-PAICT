/** What a chart shows when it has nothing to draw: a calm sentence at the chart's own height. */
export function ChartEmpty({ height, children }: { height: number; children: React.ReactNode }) {
  return (
    <div style={{ height }} className="text-muted-foreground flex items-center justify-center px-6 text-center text-sm">
      {children}
    </div>
  );
}
