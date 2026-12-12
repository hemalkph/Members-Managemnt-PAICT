"use client";

// Pattern from Kibo UI, Relative Time (https://www.kibo-ui.com/components/relative-time), MIT, listed on 21st.dev.
// Rewritten: plain words, renewed once a minute, empty until the browser knows the time.

import { useSyncExternalStore } from "react";

const MINUTE = 60_000;
const tick = (cb: () => void) => {
  const t = setInterval(cb, MINUTE);
  return () => clearInterval(t);
};
const minute = () => Math.floor(Date.now() / MINUTE);

export function relativeTime(minutesAgo: number): string {
  if (minutesAgo < 1) return "just now";
  if (minutesAgo < 60) return `${minutesAgo} min ago`;
  const hours = Math.floor(minutesAgo / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

export function RelativeTime({ at }: { at: string }) {
  const now = useSyncExternalStore(tick, minute, () => null);
  return <time dateTime={at}>{now === null ? "" : relativeTime(now - Math.floor(Date.parse(at) / MINUTE))}</time>;
}
