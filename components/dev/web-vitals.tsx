"use client";

import { useReportWebVitals } from "next/web-vitals";

/** Development only: prints LCP, INP, CLS and the rest to the console, to check the page budgets. */
export function WebVitalsLog() {
  useReportWebVitals((metric) => {
    console.info(`[vitals] ${metric.name} ${Math.round(metric.name === "CLS" ? metric.value * 1000 : metric.value)}${metric.name === "CLS" ? "/1000" : " ms"} (${metric.rating})`);
  });
  return null;
}
