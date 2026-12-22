"use client";

import { useState } from "react";
import { FileSpreadsheetIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { logAlExportAction } from "@/lib/actions/al-results";
import { colomboDate } from "@/lib/al-results/analytics";
import type { AlCampaign, AlStudent, AlTeamMember } from "@/lib/al-results/types";
import {
  AL_TOP_SIZES,
  buildAlWorkbook,
  DEFAULT_AL_SHEETS,
  type AlTopSize,
  type AlWorkbookSheets,
} from "@/lib/al-results/workbook";
import { writeAlWorkbook } from "@/lib/al-results/workbook-xlsx";

type Choices = { scope: "all" | "filtered"; sheets: AlWorkbookSheets; contacts: boolean };

const START: Choices = { scope: "all", sheets: DEFAULT_AL_SHEETS, contacts: false };
const SHEETS: { key: Exclude<keyof AlWorkbookSheets, "tops">; label: string }[] = [
  { key: "summary", label: "Summary" },
  { key: "ictAB", label: "ICT A and B" },
  { key: "streams", label: "Streams" },
  { key: "districts", label: "Districts" },
  { key: "team", label: "Team" },
  { key: "allResults", label: "All results" },
  { key: "notCollected", label: "Not collected yet" },
];

/** Choose the students and sheets, then download them as one Excel file made in the browser. */
export function ExportWorkbookDialog({
  open,
  onOpenChange,
  campaign,
  students,
  filteredStudents,
  team,
  exportedBy,
  canIncludeContacts,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaign: AlCampaign;
  students: AlStudent[];
  /** The Students list as it is filtered now. */
  filteredStudents: AlStudent[];
  team: AlTeamMember[];
  exportedBy: string;
  /** A/L editors only. */
  canIncludeContacts: boolean;
}) {
  const [value, setValue] = useState<Choices>(START);
  const [busy, setBusy] = useState(false);
  const { summary, ictAB, tops, streams, districts, team: teamSheet, allResults, notCollected } = value.sheets;
  const nothing =
    tops.length === 0 && ![summary, ictAB, streams, districts, teamSheet, allResults, notCollected].some(Boolean);

  function change(next: boolean) {
    if (busy) return;
    // Contact details are asked for each time, never carried over from the last export.
    if (!next) setValue((v) => ({ ...v, scope: "all", contacts: false }));
    onOpenChange(next);
  }

  async function handleExport() {
    const filtered = value.scope === "filtered" && filteredStudents.length < students.length;
    const list = filtered ? filteredStudents : students;
    const contacts = canIncludeContacts && value.contacts;
    const now = new Date();
    setBusy(true);
    try {
      const bytes = await writeAlWorkbook(
        buildAlWorkbook({
          title: campaign.title,
          examYear: campaign.examYear,
          exportedBy,
          studentsLabel: filtered
            ? `${list.length.toLocaleString("en-US")} of ${students.length.toLocaleString("en-US")}, the list as filtered on the page`
            : `all ${list.length.toLocaleString("en-US")}`,
          students: list,
          team,
          sheets: value.sheets,
          contacts,
          now,
        }),
      );
      const url = URL.createObjectURL(
        new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = `PAICT_${campaign.examYear}_AL_results_${colomboDate(now)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setBusy(false);
      toast.error("Could not make the file. Check the connection and try again");
      return;
    }
    setBusy(false);
    toast.success(`Exported ${list.length.toLocaleString()} students to Excel`);
    setValue((v) => ({ ...v, scope: "all", contacts: false }));
    onOpenChange(false);

    // The file is already saved, so the log never holds it up.
    const res = await logAlExportAction({ campaign_id: campaign.id, students: list.length, contacts }).catch(() => null);
    if (!res?.ok) toast("The file is saved, but the export wasn't added to the activity log");
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheetIcon className="text-primary size-5" />
            Export to Excel
          </DialogTitle>
          <DialogDescription>One file, one sheet for each part</DialogDescription>
        </DialogHeader>
        <ExportWorkbookForm
          totalCount={students.length}
          filteredCount={filteredStudents.length}
          canIncludeContacts={canIncludeContacts}
          value={value}
          onChange={setValue}
        />
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={() => change(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={busy || nothing} onClick={handleExport}>
            {busy ? <Loader2Icon className="animate-spin" /> : null}
            {busy ? "Making the file" : "Export"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ExportWorkbookForm({
  totalCount,
  filteredCount,
  canIncludeContacts,
  value,
  onChange,
}: {
  totalCount: number;
  filteredCount: number;
  canIncludeContacts: boolean;
  value: Choices;
  /** Takes the latest choices, so two quick changes never undo each other. */
  onChange: (change: (now: Choices) => Choices) => void;
}) {
  const setSheets = (more: Partial<AlWorkbookSheets>) => onChange((v) => ({ ...v, sheets: { ...v.sheets, ...more } }));

  return (
    <div className="space-y-5">
      {filteredCount !== totalCount && (
        <section className="space-y-2">
          <h3 className="text-sm font-medium">Students</h3>
          <ToggleGroup
            type="single"
            variant="outline"
            aria-label="Students"
            value={value.scope}
            onValueChange={(v) => v && onChange((now) => ({ ...now, scope: v as Choices["scope"] }))}
            className="w-full"
          >
            <ToggleGroupItem value="all" className="h-10 flex-1">
              All {totalCount.toLocaleString("en-US")}
            </ToggleGroupItem>
            <ToggleGroupItem value="filtered" disabled={filteredCount === 0} className="h-10 flex-1">
              {`Current list, ${filteredCount.toLocaleString("en-US")}`}
            </ToggleGroupItem>
          </ToggleGroup>
        </section>
      )}

      <section className="space-y-2">
        <h3 className="text-sm font-medium">Sheets</h3>
        <div className="grid grid-cols-2 gap-x-3">
          {SHEETS.map((s) => (
            <label key={s.key} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={value.sheets[s.key]} onCheckedChange={(on) => setSheets({ [s.key]: on === true })} />
              {s.label}
            </label>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-medium">Top students by Z-score</h3>
        <ToggleGroup
          type="multiple"
          variant="outline"
          aria-label="Top students by Z-score"
          value={value.sheets.tops.map(String)}
          onValueChange={(v) => setSheets({ tops: v.map((n) => Number(n) as AlTopSize) })}
          className="w-full"
        >
          {AL_TOP_SIZES.map((n) => (
            <ToggleGroupItem key={n} value={String(n)} className="h-10 flex-1 px-1">
              {`Top ${n}`}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </section>

      {canIncludeContacts && (
        <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm">
          <Checkbox
            className="mt-0.5"
            checked={value.contacts}
            onCheckedChange={(on) => onChange((v) => ({ ...v, contacts: on === true }))}
          />
          <span>
            Include contact details
            <span className="text-muted-foreground block text-xs">Phone numbers, email and NIC. Keep the file safe</span>
          </span>
        </label>
      )}
    </div>
  );
}
