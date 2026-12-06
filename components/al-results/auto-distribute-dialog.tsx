"use client";

import { useMemo, useState, useTransition } from "react";
import { Loader2Icon, ShuffleIcon, UsersIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { autoDistributeAlStudentsAction } from "@/lib/actions/al-results";
import {
  defaultAlPreset,
  matchesQualityPreset,
  QUALITY_PRESETS,
  type AlQualityPreset,
  type AlStudent,
  type AlTeamMember,
} from "@/lib/al-results/types";

export function AutoDistributeDialog({
  open,
  onOpenChange,
  campaignId,
  students,
  team,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaignId: string;
  students: AlStudent[];
  team: AlTeamMember[];
  onDone: () => void;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>(() => team.map((m) => m.id));
  const [preset, setPreset] = useState<AlQualityPreset>(() => defaultAlPreset(students));
  const [onlyUnassigned, setOnlyUnassigned] = useState(true);
  // Asking on WhatsApp needs no NIC, so students without a valid one are included by default.
  const [onlyValidNic, setOnlyValidNic] = useState(false);
  const [pending, startTransition] = useTransition();

  const eligibleCount = useMemo(() => {
    return students.filter((s) => {
      if (s.checkStatus !== "pending") return false;
      if (onlyUnassigned && s.assignedTo !== null) return false;
      if (onlyValidNic && s.nicStatus !== "valid") return false;
      return matchesQualityPreset(s, preset);
    }).length;
  }, [students, preset, onlyUnassigned, onlyValidNic]);

  const perMember = selectedIds.length > 0 ? Math.ceil(eligibleCount / selectedIds.length) : 0;

  function toggleMember(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function handleRun() {
    if (selectedIds.length === 0) {
      toast.error("Select at least one team member.");
      return;
    }
    startTransition(async () => {
      const res = await autoDistributeAlStudentsAction({
        campaign_id: campaignId,
        member_ids: selectedIds,
        preset,
        only_unassigned: onlyUnassigned,
        only_valid_nic: onlyValidNic,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Distributed students evenly");
      onOpenChange(false);
      onDone();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShuffleIcon className="text-primary size-5" />
            Auto-Split Students Across Team
          </DialogTitle>
          <DialogDescription>
            Evenly assigns pending students round-robin across your chosen checkers, prioritizing active students with
            valid NICs first.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Student cohort to split</Label>
            <Select value={preset} onValueChange={(v) => setPreset(v as AlQualityPreset)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {QUALITY_PRESETS.map((p) => (
                  <SelectItem key={p.key} value={p.key}>
                    {p.label} — {p.description}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2.5 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">Unassigned students only</p>
                <p className="text-muted-foreground text-xs">Keep existing team member assignments untouched</p>
              </div>
              <Switch checked={onlyUnassigned} onCheckedChange={setOnlyUnassigned} />
            </div>
            <div className="border-border flex items-center justify-between gap-3 border-t pt-2.5">
              <div>
                <p className="text-sm font-medium">Valid student NICs only</p>
                <p className="text-muted-foreground text-xs">
                  Skip parent/missing NICs so checkers can work fast on doenets.lk first
                </p>
              </div>
              <Switch checked={onlyValidNic} onCheckedChange={setOnlyValidNic} />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="flex items-center gap-1.5">
                <UsersIcon className="size-3.5" />
                Team members ({selectedIds.length} of {team.length})
              </Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => setSelectedIds(selectedIds.length === team.length ? [] : team.map((m) => m.id))}
              >
                {selectedIds.length === team.length ? "Clear all" : "Select all"}
              </Button>
            </div>
            <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-lg border p-2">
              {team.length === 0 ? (
                <p className="text-muted-foreground p-2 text-xs">
                  No team members have A/L Results access yet. Grant page access in Admin → Members.
                </p>
              ) : (
                team.map((m) => (
                  <label
                    key={m.id}
                    className="hover:bg-muted/50 flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-sm"
                  >
                    <span className="flex items-center gap-2">
                      <Checkbox checked={selectedIds.includes(m.id)} onCheckedChange={() => toggleMember(m.id)} />
                      <span>{m.fullName}</span>
                    </span>
                    {m.isAdmin && <Badge variant="secondary">Admin</Badge>}
                  </label>
                ))
              )}
            </div>
          </div>

          <div className="bg-muted/50 flex items-center justify-between rounded-lg px-3 py-2.5 text-sm">
            <span>Matching pending students</span>
            <span className="font-semibold tabular-nums">
              {eligibleCount.toLocaleString()}
              {selectedIds.length > 0 && eligibleCount > 0 ? ` (~${perMember} each)` : ""}
            </span>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={pending || eligibleCount === 0 || selectedIds.length === 0} onClick={handleRun}>
            {pending ? <Loader2Icon className="mr-1.5 size-4 animate-spin" /> : null}
            Distribute {eligibleCount.toLocaleString()} students
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
