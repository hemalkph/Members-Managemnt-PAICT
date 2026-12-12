"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { CopyButton, CopyButtonIcon } from "@animate-ui/react/primitives/buttons/copy";
import {
  CheckIcon,
  CopyIcon,
  MailIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  UploadIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useUrlFilters } from "@/components/admin/url-filters";
import { Inspector, INSPECTOR_WIDE } from "@/components/class-desk/inspector";
import { EmptyState } from "@/components/empty-state";
import { SlidingTabs } from "@/components/fx/sliding-tabs";
import { StudentProgress } from "@/components/marks/student-progress";
import { IndexBoxes } from "@/components/marks/index-boxes";
import { PillSwitcher, type PillOption } from "@/components/rare-ui/pill-switcher";
import { CohortStrip } from "@/components/student-details/cohort-strip";
import { EmptyFolder } from "@/components/student-details/empty-folder";
import { ToCheckMatches } from "@/components/student-details/to-check-matches";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { DETAILS_PAGE_SIZE, type DetailsFilters, type DetailsShow } from "@/lib/marks/details-filters";
import type { Centre, CohortCount, DetailStudent, StudentMatch } from "@/lib/marks/details-queries";
import { cn } from "@/lib/utils";

const UploadDialog = dynamic(() => import("@/components/student-details/upload-dialog").then((m) => m.UploadDialog));
const StudentDialog = dynamic(() => import("@/components/student-details/student-dialog").then((m) => m.StudentDialog));
const MergeDialog = dynamic(() => import("@/components/student-details/merge-dialog").then((m) => m.MergeDialog));

type Open =
  | { kind: "upload"; file: File | null }
  | { kind: "student"; student: DetailStudent | null }
  | { kind: "merge"; student: DetailStudent; match: StudentMatch };

const number = (n: number) => n.toLocaleString("en-US");

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error(`The ${what.toLowerCase()} could not be copied`);
  }
}

export function StudentDetailsWorkspace({
  filters,
  students,
  total,
  cohorts,
  centres,
  canEdit,
}: {
  filters: DetailsFilters;
  students: DetailStudent[];
  total: number;
  cohorts: CohortCount[];
  centres: Centre[];
  canEdit: boolean;
}) {
  const { setParams, pending } = useUrlFilters();
  const [q, setQ] = useState(filters.q);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Apart from selectedId, so the drawer keeps its content while it slides away.
  const [panelOpen, setPanelOpen] = useState(false);
  /** Show close names for this student, asked for from the row menu. */
  const [matchesFor, setMatchesFor] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const wide = useMediaQuery(INSPECTOR_WIDE);

  useEffect(() => {
    if (q.trim() === filters.q) return;
    const t = setTimeout(() => setParams({ q: q.trim(), page: null }), 200);
    return () => clearTimeout(t);
  }, [q, filters.q, setParams]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const selected = students.find((s) => s.id === selectedId) ?? null;
  const centreName = (id: string | null) => centres.find((c) => c.id === id)?.name ?? "";
  const everyone = cohorts.reduce((n, c) => n + c.students, 0);
  const inYear = cohorts.filter((c) => !filters.year || c.year === filters.year);
  // The counts cover the chosen year only, so they are hidden while a search or a centre narrows the list.
  const counted = !filters.q && !filters.centreId;
  const sum = (key: "noId" | "toCheck") => (counted ? inYear.reduce((n, c) => n + c[key], 0) : undefined);
  const pages = Math.max(1, Math.ceil(total / DETAILS_PAGE_SIZE));
  const filtered = Boolean(filters.q || filters.year || filters.centreId || filters.show !== "all");

  const setShow = (show: DetailsShow) => setParams({ show, page: null });
  const setYear = (year: string) => setParams({ year, page: null });
  const setCentre = (centre: string) => setParams({ centre, page: null });
  const clear = () => {
    setQ("");
    setParams({ q: null, year: null, show: null, centre: null, page: null });
  };
  const goTo = (page: number) => {
    setParams({ page: page > 1 ? String(page) : null });
    listRef.current?.scrollIntoView({ block: "start" });
  };
  const select = (s: DetailStudent, matches = false) => {
    setSelectedId(s.id);
    setPanelOpen(true);
    setMatchesFor(matches ? s.id : null);
  };

  const yearOptions: PillOption[] = [
    { value: "all", label: "All years", hint: number(everyone) },
    ...cohorts.map((c) => ({ value: String(c.year), label: `${c.year} A/L`, hint: number(c.students) })),
  ];
  const centreOptions: PillOption[] = [
    { value: "all", label: "All centres" },
    ...centres.filter((c) => c.active || c.id === filters.centreId).map((c) => ({ value: c.id, label: c.name })),
  ];
  const switchers = [
    { label: "Exam year", options: yearOptions, value: String(filters.year ?? "all"), onChange: setYear },
    { label: "Centre", options: centreOptions, value: filters.centreId ?? "all", onChange: setCentre },
  ];

  const dialogs = (
    <>
      {open?.kind === "upload" && <UploadDialog initialFile={open.file} onClose={() => setOpen(null)} />}
      {open?.kind === "student" && (
        <StudentDialog student={open.student} year={filters.year} centres={centres} onClose={() => setOpen(null)} />
      )}
      {open?.kind === "merge" && (
        <MergeDialog
          student={open.student}
          match={open.match}
          onClose={() => setOpen(null)}
          onMerged={(id) => {
            setOpen(null);
            setMatchesFor(null);
            setSelectedId(id);
          }}
        />
      )}
    </>
  );

  if (everyone === 0) {
    return (
      // The dialogs keep their place in the tree, so the first upload survives the page filling up behind it.
      <>
        {canEdit ? (
          <EmptyFolder
            onFile={(file) => setOpen({ kind: "upload", file })}
            onUpload={() => setOpen({ kind: "upload", file: null })}
          />
        ) : (
          <EmptyState
            icon={UsersIcon}
            title="No students yet"
            description="The list shows here once someone uploads it."
          />
        )}
        {dialogs}
      </>
    );
  }

  return (
    <>
      <div className="space-y-4">
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setOpen({ kind: "upload", file: null })}>
              <UploadIcon /> Upload details
            </Button>
            <Button variant="outline" onClick={() => setOpen({ kind: "student", student: null })}>
              <PlusIcon /> Add student
            </Button>
          </div>
        )}

        <CohortStrip
          cohorts={cohorts}
          year={filters.year}
          checking={filters.show === "to-check"}
          onYear={(y) => setYear(y ? String(y) : "all")}
          onToCheck={() => setShow(filters.show === "to-check" ? "all" : "to-check")}
        />

        <div
          ref={listRef}
          className={cn(
            "scroll-mt-16 gap-4",
            wide && panelOpen && selected && "grid grid-cols-[minmax(0,1fr)_22rem] items-start",
          )}
        >
          <div className="min-w-0 space-y-4">
            <div className="glass-bar sticky top-14 z-10 flex flex-wrap items-center gap-2 rounded-2xl border p-2">
              <InputGroup className="h-11 w-full min-w-0 flex-1 basis-56 md:h-9">
                <InputGroupAddon>{pending ? <Spinner /> : <SearchIcon />}</InputGroupAddon>
                <InputGroupInput
                  ref={searchRef}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={canEdit ? "Search name, ID or email" : "Search name or ID"}
                  aria-label="Search students"
                  autoComplete="off"
                />
                <InputGroupAddon align="inline-end">
                  {q ? (
                    <InputGroupButton size="icon-xs" aria-label="Clear search" onClick={() => setQ("")}>
                      <XIcon />
                    </InputGroupButton>
                  ) : (
                    <Kbd className="hidden md:inline-flex">/</Kbd>
                  )}
                </InputGroupAddon>
              </InputGroup>
              <div className="grid w-full grid-cols-2 gap-2 md:hidden">
                {switchers.map((s) => (
                  <NativeSelect
                    key={s.label}
                    aria-label={s.label}
                    value={s.value}
                    onChange={(e) => s.onChange(e.target.value)}
                  >
                    {s.options.map((o) => (
                      <NativeSelectOption key={o.value} value={o.value}>
                        {o.label}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                ))}
              </div>
              <div className="hidden gap-2 md:flex">
                {switchers.map((s) => (
                  <PillSwitcher key={s.label} {...s} />
                ))}
              </div>
              <div className="max-w-full overflow-x-auto">
                <SlidingTabs
                  aria-label="Show students"
                  value={filters.show}
                  tabs={[
                    { key: "all", label: "All", onSelect: () => setShow("all") },
                    { key: "no-id", label: "No ID", count: sum("noId"), onSelect: () => setShow("no-id") },
                    { key: "to-check", label: "To check", count: sum("toCheck"), onSelect: () => setShow("to-check") },
                  ]}
                />
              </div>
            </div>

            {students.length === 0 ? (
              <EmptyState
                icon={SearchIcon}
                title={filters.show === "to-check" && counted ? "Everyone is checked" : "No students found"}
                description="Try another name or ID, or show everyone again."
                action={
                  filtered || filters.page > 1 ? (
                    <Button size="sm" variant="outline" onClick={clear}>
                      Show everyone
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="bg-card overflow-hidden rounded-xl border" aria-busy={pending}>
                <Table className="table-fixed">
                  <TableHeader className="hidden md:table-header-group">
                    <TableRow>
                      <TableHead className="w-36 pl-4">Student ID</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead className="w-28">District</TableHead>
                      <TableHead className="hidden w-44 lg:table-cell">Centre</TableHead>
                      <TableHead className="w-24">Exam year</TableHead>
                      <TableHead className="w-24 pr-4 text-right">Papers</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {students.map((s) => (
                      <ContextMenu key={s.id}>
                        <ContextMenuTrigger asChild>
                          <TableRow
                            data-state={panelOpen && s.id === selectedId ? "selected" : undefined}
                            onClick={() => select(s)}
                            className="h-12 cursor-pointer"
                          >
                            <TableCell className="w-36 pl-4">
                              <IndexBoxes no={s.no} />
                            </TableCell>
                            <TableCell className="py-1 pr-4 md:pr-2">
                              <span className="flex min-w-0 items-center gap-2">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    select(s);
                                  }}
                                  className="focus-visible:ring-ring/50 min-w-0 truncate rounded-sm text-left font-medium outline-none focus-visible:ring-[3px]"
                                >
                                  {s.name}
                                </button>
                                {s.toCheck && (
                                  <Badge variant="outline" className="border-warning/60 bg-warning/15 shrink-0">
                                    To check
                                  </Badge>
                                )}
                              </span>
                              <span className="text-muted-foreground block truncate text-xs md:hidden">
                                {[`${s.year} A/L`, s.district, centreName(s.centreId)].filter(Boolean).join(", ")}
                              </span>
                            </TableCell>
                            <TableCell className="text-muted-foreground hidden truncate md:table-cell">
                              {s.district}
                            </TableCell>
                            <TableCell className="text-muted-foreground hidden truncate lg:table-cell">
                              {centreName(s.centreId)}
                            </TableCell>
                            <TableCell className="text-muted-foreground hidden md:table-cell">{s.year} A/L</TableCell>
                            <TableCell className="text-muted-foreground hidden pr-4 text-right font-mono tabular-nums md:table-cell">
                              {s.papers}
                            </TableCell>
                          </TableRow>
                        </ContextMenuTrigger>
                        <ContextMenuContent>
                          <ContextMenuItem disabled={!s.no} onSelect={() => s.no && void copy(s.no, "Student ID")}>
                            <CopyIcon /> Copy student ID
                          </ContextMenuItem>
                          {canEdit && (
                            <>
                              <ContextMenuItem
                                disabled={!s.email}
                                onSelect={() => s.email && void copy(s.email, "Email")}
                              >
                                <MailIcon /> Copy email
                              </ContextMenuItem>
                              <ContextMenuSeparator />
                              <ContextMenuItem onSelect={() => setOpen({ kind: "student", student: s })}>
                                <PencilIcon /> Edit
                              </ContextMenuItem>
                              <ContextMenuItem onSelect={() => select(s, true)}>
                                <UsersIcon /> Find the same student
                              </ContextMenuItem>
                            </>
                          )}
                        </ContextMenuContent>
                      </ContextMenu>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {total > 0 && (
              <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-sm">
                <p aria-live="polite">
                  {students.length > 0 && (
                    <span className="font-mono tabular-nums">
                      {number((filters.page - 1) * DETAILS_PAGE_SIZE + 1)} to{" "}
                      {number((filters.page - 1) * DETAILS_PAGE_SIZE + students.length)} of {number(total)}
                    </span>
                  )}
                </p>
                {pages > 1 && (
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={filters.page <= 1}
                      onClick={() => goTo(filters.page - 1)}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={filters.page >= pages}
                      onClick={() => goTo(filters.page + 1)}
                    >
                      Next
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          <Inspector
            open={panelOpen && Boolean(selected)}
            onOpenChange={setPanelOpen}
            contentKey={selected?.id}
            title={selected?.name}
            description={selected ? `${selected.year} A/L` : undefined}
            footer={
              selected && canEdit ? (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => setOpen({ kind: "student", student: selected })}>
                    <PencilIcon /> Edit
                  </Button>
                  {!selected.toCheck && matchesFor !== selected.id && (
                    <Button size="sm" variant="outline" onClick={() => setMatchesFor(selected.id)}>
                      <UsersIcon /> Find the same student
                    </Button>
                  )}
                </div>
              ) : undefined
            }
          >
            {selected && (
              <div className="space-y-6">
                <div className="flex items-center gap-3">
                  <IndexBoxes no={selected.no} size="lg" />
                  {selected.no && <Copy text={selected.no} what="student ID" />}
                </div>
                <dl className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-y-3 text-sm">
                  {canEdit && (
                    <Detail label="Email" empty="No email yet">
                      {selected.email && (
                        <span className="flex items-center gap-2">
                          <span className="min-w-0 break-all">{selected.email}</span>
                          <Copy text={selected.email} what="email" />
                        </span>
                      )}
                    </Detail>
                  )}
                  <Detail label="District" empty="Not given">
                    {selected.district}
                  </Detail>
                  <Detail label="Centre" empty="Not set">
                    {centreName(selected.centreId)}
                  </Detail>
                  <Detail label="Papers">{number(selected.papers)} written</Detail>
                </dl>
                <StudentProgress key={`progress-${selected.id}`} studentId={selected.id} />
                {selected.toCheck && (
                  <p className="bg-warning/15 rounded-lg p-3 text-sm">
                    A marker added this student by hand. Join them to the same student below, or choose Edit and save to
                    keep them as they are.
                  </p>
                )}
                {canEdit && (selected.toCheck || matchesFor === selected.id) && (
                  <ToCheckMatches
                    key={selected.id}
                    studentId={selected.id}
                    onMerge={(match) => setOpen({ kind: "merge", student: selected, match })}
                  />
                )}
              </div>
            )}
          </Inspector>
        </div>
      </div>
      {dialogs}
    </>
  );
}

function Detail({ label, empty, children }: { label: string; empty?: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children || <span className="text-muted-foreground">{empty}</span>}</dd>
    </>
  );
}

function Copy({ text, what }: { text: string; what: string }) {
  return (
    <CopyButton
      content={text}
      aria-label={`Copy ${what}`}
      className="hover:bg-accent focus-visible:ring-ring/50 inline-grid size-8 shrink-0 place-items-center rounded-md outline-none focus-visible:ring-[3px]"
    >
      <CopyButtonIcon
        icon={<CopyIcon className="size-4" />}
        copiedIcon={<CheckIcon className="text-success size-4" />}
      />
    </CopyButton>
  );
}
