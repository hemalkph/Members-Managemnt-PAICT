"use client";

import { useRouter } from "next/navigation";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Label, Pie, PieChart, XAxis, YAxis } from "recharts";
import { useReducedMotion } from "motion/react";

import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { formatLKR, formatLKRCompact } from "@/lib/core/format";

const empty = (text: string) => (
  <div className="text-muted-foreground flex h-[260px] items-center justify-center text-sm">{text}</div>
);

/** Area chart: approved spending and waiting work over the last months. */
export function SpendTrend({
  data,
  rangeLabel,
}: {
  data: { month: string; spent: number; pending: number }[];
  rangeLabel: string;
}) {
  const reduceMotion = useReducedMotion();
  const config = {
    spent: { label: "Spent", color: "var(--chart-1)" },
    pending: { label: "Waiting for review", color: "var(--chart-4)" },
  } satisfies ChartConfig;
  const first = data.findIndex((d) => d.spent + d.pending > 0);
  const hasData = first !== -1;
  // Start one month before the first spending, so empty early months don't flatten the chart.
  const shown = hasData ? data.slice(Math.max(0, first - 1)) : data;
  const anyWaiting = shown.some((d) => d.pending > 0);

  return (
    <Card className="xl:col-span-2">
      <CardHeader>
        <CardTitle>Spending trend</CardTitle>
        <CardDescription>Salaries and approved work, with work still waiting on top · {rangeLabel}</CardDescription>
      </CardHeader>
      <CardContent>
        {!hasData ? (
          empty("Nothing spent in these months yet")
        ) : (
          <ChartContainer config={config} className="aspect-auto h-[260px] w-full">
            <AreaChart data={shown} margin={{ left: 4, right: 12, top: 8 }}>
              <defs>
                <linearGradient id="fill-spent" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-spent)" stopOpacity={0.8} />
                  <stop offset="95%" stopColor="var(--color-spent)" stopOpacity={0.08} />
                </linearGradient>
                <linearGradient id="fill-pending" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-pending)" stopOpacity={0.8} />
                  <stop offset="95%" stopColor="var(--color-pending)" stopOpacity={0.08} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis tickLine={false} axisLine={false} width={64} tickFormatter={(v: number) => formatLKRCompact(v)} />
              <ChartTooltip
                cursor={false}
                content={<ChartTooltipContent indicator="dot" valueFormatter={formatLKR} />}
              />
              <Area
                dataKey="spent"
                type="monotone"
                stackId="a"
                fill="url(#fill-spent)"
                stroke="var(--color-spent)"
                strokeWidth={2}
                isAnimationActive={!reduceMotion}
              />
              {anyWaiting && (
                <Area
                  dataKey="pending"
                  type="monotone"
                  stackId="a"
                  fill="url(#fill-pending)"
                  stroke="var(--color-pending)"
                  strokeWidth={2}
                  isAnimationActive={!reduceMotion}
                />
              )}
              <ChartLegend content={<ChartLegendContent />} />
            </AreaChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  );
}

/** Donut: where this month's money goes, fixed salaries against paid work, with what is still waiting. */
export function PayMix({
  salaries,
  work,
  waiting,
  monthLabel,
}: {
  salaries: number;
  work: number;
  waiting: number;
  monthLabel: string;
}) {
  const reduceMotion = useReducedMotion();
  const config = {
    value: { label: "Amount" },
    salaries: { label: "Fixed salaries", color: "var(--chart-2)" },
    work: { label: "Paid work", color: "var(--chart-1)" },
    waiting: { label: "Waiting for review", color: "var(--chart-4)" },
  } satisfies ChartConfig;
  const data = [
    { key: "salaries", value: salaries, fill: "var(--color-salaries)" },
    { key: "work", value: work, fill: "var(--color-work)" },
    { key: "waiting", value: waiting, fill: "var(--color-waiting)" },
  ].filter((d) => d.value > 0);
  const total = salaries + work + waiting;
  const legend = (key: string) => config[key as "salaries" | "work" | "waiting"];

  return (
    <Card className="flex flex-col">
      <CardHeader className="items-center pb-0 text-center">
        <CardTitle>Where the money goes</CardTitle>
        <CardDescription>{monthLabel}</CardDescription>
      </CardHeader>
      <CardContent className="flex-1 pb-0">
        {total === 0 ? (
          empty("No spending this month yet")
        ) : (
          <ChartContainer config={config} className="mx-auto aspect-square max-h-[240px]">
            <PieChart>
              <ChartTooltip
                cursor={false}
                content={<ChartTooltipContent hideLabel nameKey="key" valueFormatter={formatLKR} />}
              />
              <Pie
                data={data}
                dataKey="value"
                nameKey="key"
                innerRadius={58}
                paddingAngle={3}
                cornerRadius={6}
                strokeWidth={0}
                isAnimationActive={!reduceMotion}
              >
                <Label
                  content={({ viewBox }) =>
                    viewBox && "cx" in viewBox && "cy" in viewBox ? (
                      <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                        <tspan x={viewBox.cx} y={viewBox.cy} className="fill-foreground text-xl font-bold">
                          {Math.round((salaries / total) * 100)}%
                        </tspan>
                        <tspan x={viewBox.cx} y={(viewBox.cy || 0) + 20} className="fill-muted-foreground text-xs">
                          salaries
                        </tspan>
                      </text>
                    ) : null
                  }
                />
              </Pie>
            </PieChart>
          </ChartContainer>
        )}
      </CardContent>
      <CardFooter className="flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
        {data.map((d) => (
          <span key={d.key} className="text-muted-foreground inline-flex items-center gap-1.5">
            <span className="size-2 rounded-[2px]" style={{ background: legend(d.key).color }} />
            {legend(d.key).label} {formatLKRCompact(d.value)}
          </span>
        ))}
      </CardFooter>
    </Card>
  );
}

/** Horizontal bars: the members paid most this month, salary and work stacked. A bar opens the member. */
export function TopMembers({
  data,
  monthLabel,
}: {
  data: { userId: string; name: string; salary: number; spent: number }[];
  monthLabel: string;
}) {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const config = {
    salary: { label: "Salary", color: "var(--chart-2)" },
    spent: { label: "Paid work", color: "var(--chart-1)" },
  } satisfies ChartConfig;
  const rows = data
    .filter((d) => d.salary + d.spent > 0)
    .sort((a, b) => b.salary + b.spent - (a.salary + a.spent))
    .slice(0, 8)
    .map((d) => ({ ...d, first: d.name.split(" ")[0] }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Top paid members</CardTitle>
        <CardDescription>{monthLabel} · click a bar to open the member</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          empty("Nobody is owed anything this month yet")
        ) : (
          <ChartContainer
            config={config}
            className="aspect-auto w-full"
            style={{ height: Math.max(180, rows.length * 40) }}
          >
            <BarChart data={rows} layout="vertical" margin={{ left: 0, right: 12 }}>
              <CartesianGrid horizontal={false} />
              <YAxis dataKey="first" type="category" tickLine={false} axisLine={false} width={84} />
              <XAxis type="number" hide />
              <ChartTooltip
                cursor={false}
                content={
                  <ChartTooltipContent
                    indicator="dot"
                    valueFormatter={formatLKR}
                    labelFormatter={(_, p) => (p?.[0]?.payload as { name?: string } | undefined)?.name ?? ""}
                  />
                }
              />
              <ChartLegend content={<ChartLegendContent />} />
              {(["salary", "spent"] as const).map((key, i) => (
                <Bar
                  key={key}
                  dataKey={key}
                  stackId="a"
                  fill={`var(--color-${key})`}
                  radius={i === 1 ? [0, 6, 6, 0] : [6, 0, 0, 6]}
                  className="cursor-pointer"
                  isAnimationActive={!reduceMotion}
                  onClick={(d) => router.push(`/admin/members/${(d as unknown as { userId: string }).userId}`)}
                />
              ))}
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  );
}

/** Horizontal bars: spending by role, each in its section's colour. A bar opens that role's work in Work review. */
export function RoleBars({
  data,
  sectionColors,
  month,
  monthLabel,
}: {
  data: { roleId: string; role: string; section: string; spent: number }[];
  sectionColors: Record<string, string>;
  month: string;
  monthLabel: string;
}) {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const config = { spent: { label: "Spent", color: "var(--chart-1)" } } satisfies ChartConfig;
  const rows = data
    .filter((d) => d.spent > 0)
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 10);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Spending by role</CardTitle>
        <CardDescription>{monthLabel} · click a bar to review that role&apos;s work</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          empty("No approved work this month yet")
        ) : (
          <ChartContainer
            config={config}
            className="aspect-auto w-full"
            style={{ height: Math.max(180, rows.length * 36) }}
          >
            <BarChart data={rows} layout="vertical" margin={{ left: 0, right: 12 }}>
              <CartesianGrid horizontal={false} />
              <YAxis dataKey="role" type="category" tickLine={false} axisLine={false} width={128} />
              <XAxis type="number" hide />
              <ChartTooltip
                cursor={false}
                content={
                  <ChartTooltipContent
                    hideIndicator
                    valueFormatter={formatLKR}
                    labelFormatter={(_, p) => {
                      const r = p?.[0]?.payload as { role?: string; section?: string } | undefined;
                      return r ? `${r.role} · ${r.section}` : "";
                    }}
                  />
                }
              />
              <Bar
                dataKey="spent"
                radius={6}
                className="cursor-pointer"
                isAnimationActive={!reduceMotion}
                onClick={(d) =>
                  router.push(`/admin/review?month=${month}&role=${(d as unknown as { roleId: string }).roleId}`)
                }
              >
                {rows.map((r) => (
                  <Cell key={r.roleId} fill={sectionColors[r.section] ?? "var(--chart-1)"} />
                ))}
              </Bar>
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
      {Object.keys(sectionColors).length > 0 && (
        <CardFooter className="flex-wrap gap-x-4 gap-y-1 text-xs">
          {Object.entries(sectionColors).map(([section, color]) => (
            <span key={section} className="text-muted-foreground inline-flex items-center gap-1.5">
              <span className="size-2 rounded-[2px]" style={{ background: color }} />
              {section}
            </span>
          ))}
        </CardFooter>
      )}
    </Card>
  );
}
