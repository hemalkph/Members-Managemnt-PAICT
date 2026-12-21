"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { FileIcon, FilmIcon, FolderOpenIcon, Link2Icon } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { openPortfolioFileAction } from "@/lib/actions/portfolio";
import { formatBytes, formatDate } from "@/lib/core/format";
import { monthLabel } from "@/lib/core/month";
import { driveViewUrl } from "@/lib/work/drive-videos";
import type { PortfolioItem, PortfolioPage } from "@/lib/work/portfolio";

/** Period, role and work type. Changing one starts again from the first page. */
export function PortfolioFilters({ data }: { data: Pick<PortfolioPage, "months" | "roles" | "kinds"> }) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const role = params.get("role") ?? "";
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    if (key === "role") next.delete("kind");
    start(() => router.push(`/work/portfolio${next.size ? `?${next}` : ""}`));
  };
  const kinds = data.kinds.filter((k) => !role || k.roleId === role);
  return (
    <div className="grid gap-2 sm:flex sm:flex-wrap" aria-busy={pending}>
      <NativeSelect
        aria-label="Month"
        className="text-base sm:w-44 sm:text-sm"
        value={params.get("month") ?? ""}
        onChange={(e) => set("month", e.target.value)}
      >
        <NativeSelectOption value="">Every month</NativeSelectOption>
        {data.months.map((m) => (
          <NativeSelectOption key={m} value={m}>
            {monthLabel(m)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <NativeSelect
        aria-label="Role"
        className="text-base sm:w-48 sm:text-sm"
        value={role}
        onChange={(e) => set("role", e.target.value)}
      >
        <NativeSelectOption value="">Every role</NativeSelectOption>
        {data.roles.map((r) => (
          <NativeSelectOption key={r.id} value={r.id}>
            {r.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <NativeSelect
        aria-label="Type of work"
        className="text-base sm:w-48 sm:text-sm"
        value={params.get("kind") ?? ""}
        onChange={(e) => set("kind", e.target.value)}
      >
        <NativeSelectOption value="">Every type of work</NativeSelectOption>
        {kinds.map((k) => (
          <NativeSelectOption key={k.id} value={k.id}>
            {k.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}

/** Approved work in month folders. Files are opened one at a time, when asked. */
export function PortfolioMonths({ items }: { items: PortfolioItem[] }) {
  const months = [...new Set(items.map((i) => i.month))];
  return (
    <div className="space-y-6">
      {months.map((m) => {
        const here = items.filter((i) => i.month === m);
        return (
          <section key={m} className="space-y-3" aria-label={monthLabel(m)}>
            <h2 className="flex items-center gap-2 text-base font-medium">
              <FolderOpenIcon className="text-muted-foreground size-4" />
              {monthLabel(m)}
              <span className="text-muted-foreground text-sm font-normal tabular-nums">{here.length}</span>
            </h2>
            <div className="grid gap-3 md:grid-cols-2">
              {here.map((item) => (
                <ItemCard key={item.id} item={item} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function ItemCard({ item }: { item: PortfolioItem }) {
  const open = async (id: string) => {
    // Opened before the await, so the browser allows the new tab.
    const tab = window.open("", "_blank");
    const result = await openPortfolioFileAction({ id }).catch(() => ({
      ok: false as const,
      error: "Could not reach the server. Try again.",
    }));
    if (result.ok && result.data) {
      if (tab) tab.location.href = result.data.url;
      else window.location.assign(result.data.url);
      return;
    }
    tab?.close();
    toast.error(result.ok ? "This file is not available." : result.error);
  };
  const amount = `${item.quantity} ${item.unit ? `${item.unit}${item.quantity === 1 ? "" : "s"}` : ""}`.trim();
  return (
    <Card className="gap-2 py-4">
      <CardContent className="space-y-2 px-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{item.title}</p>
          <p className="text-muted-foreground text-xs">
            {[item.workType ?? item.roleName, amount, `done ${formatDate(item.dateDone)}`].join(" · ")}
          </p>
        </div>
        {item.description && <p className="line-clamp-3 text-sm whitespace-pre-line">{item.description}</p>}
        {item.files.length + item.videos.length + item.links.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {item.files.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => void open(f.id)}
                className="inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-1 text-xs hover:underline"
              >
                <FileIcon className="size-3.5 shrink-0" />
                <span className="truncate">{f.name}</span>
                <span className="text-muted-foreground">({formatBytes(f.size)})</span>
              </button>
            ))}
            {item.videos.map((v) => (
              <a
                key={v.id}
                href={driveViewUrl(v.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-1 text-xs hover:underline"
              >
                <FilmIcon className="size-3.5 shrink-0" />
                <span className="truncate">{v.name}</span>
              </a>
            ))}
            {item.links.map((url) => (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-1 text-xs hover:underline"
              >
                <Link2Icon className="size-3.5 shrink-0" />
                <span className="truncate">{url.replace(/^https?:\/\//, "")}</span>
              </a>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-xs">No files or links were sent with this work.</p>
        )}
      </CardContent>
    </Card>
  );
}
