"use client";

import type { RefObject } from "react";
import { ListFilterIcon, RotateCcwIcon, SearchIcon } from "lucide-react";
import { GradeTile } from "@/components/al-results/grade-tile";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DEFAULT_AL_FILTERS,
  hasActiveFilters,
  moreFiltersCount,
  type AlStudentFilters,
} from "@/lib/al-results/filters";
import {
  CHECK_STATUS_META,
  SHY_META,
  type AlCheckStatus,
  type AlNicStatus,
  type AlShyBucket,
  type AlTeamMember,
} from "@/lib/al-results/types";

const ICT_CHOICES = ["A", "B", "C", "S", "F"] as const;

/** Search, status and assignee in view; the rarer filters wait inside More filters. */
export function StudentFilterBar({
  filters,
  onChange,
  team,
  districts,
  institutes,
  searchRef,
  showAssignee = true,
}: {
  filters: AlStudentFilters;
  onChange: (next: AlStudentFilters) => void;
  team: AlTeamMember[];
  districts: string[];
  institutes: string[];
  searchRef: RefObject<HTMLInputElement | null>;
  /** Helpers only see their own students, so who it's assigned to says nothing. */
  showAssignee?: boolean;
}) {
  const set = <K extends keyof AlStudentFilters>(key: K, value: AlStudentFilters[K]) =>
    onChange({ ...filters, [key]: value });
  const more = moreFiltersCount(filters);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-60 flex-1">
        <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          ref={searchRef}
          value={filters.search}
          onChange={(e) => set("search", e.target.value)}
          placeholder="Search name, NIC, index or phone"
          aria-label="Search students"
          className="h-10 rounded-lg pr-10 pl-9"
        />
        <Kbd className="absolute top-1/2 right-3 -translate-y-1/2">/</Kbd>
      </div>

      <Select value={filters.status} onValueChange={(v) => set("status", v as AlStudentFilters["status"])}>
        <SelectTrigger aria-label="Status" className="h-10 w-44 rounded-lg">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Any status</SelectItem>
          <SelectItem value="recorded">Result recorded</SelectItem>
          {(Object.keys(CHECK_STATUS_META) as AlCheckStatus[]).map((k) => (
            <SelectItem key={k} value={k}>
              {CHECK_STATUS_META[k].label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {showAssignee && (
        <Select value={filters.assignee} onValueChange={(v) => set("assignee", v)}>
          <SelectTrigger aria-label="Assigned to" className="h-10 w-44 rounded-lg">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Anyone</SelectItem>
            <SelectItem value="mine">Assigned to me</SelectItem>
            <SelectItem value="unassigned">Not assigned</SelectItem>
            {team.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.fullName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" className="h-10 rounded-lg">
            <ListFilterIcon />
            More filters
            {more > 0 && <span className="text-muted-foreground font-mono text-xs tabular-nums">{more}</span>}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 space-y-4 p-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label className="text-muted-foreground text-xs">Shy</Label>
              <Select value={filters.shy} onValueChange={(v) => set("shy", v as AlShyBucket | "all")}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Any shy</SelectItem>
                  {(Object.keys(SHY_META) as AlShyBucket[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {SHY_META[k].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-muted-foreground text-xs">NIC</Label>
              <Select value={filters.nic} onValueChange={(v) => set("nic", v as AlNicStatus | "all" | "needs_fix")}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Any NIC</SelectItem>
                  <SelectItem value="valid">Valid NIC</SelectItem>
                  <SelectItem value="needs_fix">Needs NIC or index</SelectItem>
                  <SelectItem value="parent_nic">Parent NIC</SelectItem>
                  <SelectItem value="invalid">Invalid NIC</SelectItem>
                  <SelectItem value="missing">No NIC</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-muted-foreground text-xs">ICT grade</Label>
            <div className="flex flex-wrap gap-2">
              {ICT_CHOICES.map((g) => (
                <GradeTile
                  key={g}
                  grade={g}
                  size="md"
                  label={`ICT ${g}`}
                  selected={filters.ict === g}
                  onSelect={() => set("ict", filters.ict === g ? "all" : g)}
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label className="text-muted-foreground text-xs">District</Label>
              <Select value={filters.district} onValueChange={(v) => set("district", v)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Any district</SelectItem>
                  {districts.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {institutes.length > 1 && (
              <div className="space-y-2">
                <Label className="text-muted-foreground text-xs">Institute</Label>
                <Select value={filters.institute} onValueChange={(v) => set("institute", v)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any institute</SelectItem>
                    {institutes.map((inst) => (
                      <SelectItem key={inst} value={inst}>
                        {inst}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={filters.mergedOnly} onCheckedChange={(v) => set("mergedOnly", Boolean(v))} />
            Only students with merged accounts
          </label>
        </PopoverContent>
      </Popover>

      {hasActiveFilters(filters) && (
        <Button type="button" variant="ghost" className="h-10" onClick={() => onChange(DEFAULT_AL_FILTERS)}>
          <RotateCcwIcon />
          Reset
        </Button>
      )}
    </div>
  );
}
