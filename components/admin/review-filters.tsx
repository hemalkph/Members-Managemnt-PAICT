"use client";

import { useEffect, useState } from "react";
import { SearchIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import { MonthSelect } from "@/components/month-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { filterChips } from "@/lib/review/navigation";
import { cn } from "@/lib/utils";
import { useUrlFilters } from "./url-filters";

type SectionOption = { id: string; name: string; roles: { id: string; name: string }[] };

/** Search, month and one Filter button; the filters in use show as chips you can remove. */
export function ReviewFilters({
  month,
  sections,
  members,
}: {
  month: string;
  sections: SectionOption[];
  members: { id: string; name: string }[];
}) {
  const { searchParams, setParams, pending } = useUrlFilters();
  const urlQuery = searchParams.get("q") ?? "";
  const [q, setQ] = useState(urlQuery);
  const section = searchParams.get("section") ?? "all";
  const role = searchParams.get("role") ?? "all";
  const member = searchParams.get("member") ?? "all";
  const rolesToShow = section === "all" ? sections : sections.filter((s) => s.id === section);

  // Debounce typing into the URL.
  useEffect(() => {
    if (q === urlQuery) return;
    const t = setTimeout(() => setParams({ q }), 250);
    return () => clearTimeout(t);
  }, [q, urlQuery, setParams]);

  const names: Record<string, string> = Object.fromEntries([
    ...sections.map((s) => [s.id, s.name]),
    ...sections.flatMap((s) => s.roles.map((r) => [r.id, r.name])),
    ...members.map((m) => [m.id, m.name]),
  ]);
  const chips = filterChips(
    {
      section: searchParams.get("section") ?? undefined,
      role: searchParams.get("role") ?? undefined,
      member: searchParams.get("member") ?? undefined,
    },
    names,
  );

  return (
    <div className={cn("flex flex-1 flex-wrap items-center gap-2", pending && "opacity-70")}>
      <div className="relative w-full sm:w-56">
        <SearchIcon className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search"
          className="pl-9"
          aria-label="Search title, member or role"
        />
      </div>
      <MonthSelect value={month} />
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline">
            <SlidersHorizontalIcon /> Filter
            {chips.length > 0 && <span className="text-muted-foreground font-mono text-xs">{chips.length}</span>}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="grid w-72 gap-2">
          <Select value={section} onValueChange={(v) => setParams({ section: v, role: null })}>
            <SelectTrigger className="w-full" aria-label="Section">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sections</SelectItem>
              {sections.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={role} onValueChange={(v) => setParams({ role: v })}>
            <SelectTrigger className="w-full" aria-label="Role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All roles</SelectItem>
              {rolesToShow.map((s) => (
                <SelectGroup key={s.id}>
                  <SelectLabel>{s.name}</SelectLabel>
                  {s.roles.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          <Select value={member} onValueChange={(v) => setParams({ member: v })}>
            <SelectTrigger className="w-full" aria-label="Member">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All members</SelectItem>
              {members.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {chips.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setParams({ section: null, role: null, member: null })}>
              Clear filters
            </Button>
          )}
        </PopoverContent>
      </Popover>
      {chips.map((c) => (
        <Button
          key={c.key}
          variant="secondary"
          size="sm"
          className="h-7 rounded-full pr-2 text-xs"
          aria-label={`Remove filter ${c.label}`}
          onClick={() => setParams({ [c.key]: null })}
        >
          {c.label} <XIcon className="size-3" />
        </Button>
      ))}
    </div>
  );
}
