"use client";

import {
  ChevronDownIcon,
  DownloadIcon,
  FileSpreadsheetIcon,
  ChartColumnIcon,
  FileUpIcon,
  Link2Icon,
  MessageSquareTextIcon,
  PlusIcon,
  SendIcon,
  ShuffleIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** Every batch-level action in one menu, so the page has a single main action (Claim next student). */
export function BatchToolsMenu({
  canEdit,
  hasCampaign,
  hasStudents,
  onNewBatch,
  onUpload,
  onShareLink,
  onProgressLink,
  onAutoSplit,
  onMessage,
  onAskForResults,
  onExportCsv,
  onExportWorkbook,
}: {
  canEdit: boolean;
  hasCampaign: boolean;
  hasStudents: boolean;
  onNewBatch: () => void;
  onUpload: () => void;
  onShareLink: () => void;
  onProgressLink: () => void;
  onAutoSplit: () => void;
  onMessage: () => void;
  onAskForResults: () => void;
  onExportCsv: () => void;
  onExportWorkbook: () => void;
}) {
  const editCampaign = canEdit && hasCampaign;
  if (!canEdit && !(hasCampaign && hasStudents)) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button className="h-10 rounded-full bg-white px-5 text-[#0838A8] shadow-md hover:bg-white/90">
          Batch tools
          <ChevronDownIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {canEdit && (
          <DropdownMenuGroup>
            <DropdownMenuLabel>Batch</DropdownMenuLabel>
            <DropdownMenuItem onSelect={onNewBatch}>
              <PlusIcon />
              New batch
            </DropdownMenuItem>
            {editCampaign && (
              <DropdownMenuItem onSelect={onUpload}>
                <FileUpIcon />
                Upload Results.xlsx
              </DropdownMenuItem>
            )}
          </DropdownMenuGroup>
        )}
        {editCampaign && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Students</DropdownMenuLabel>
              <DropdownMenuItem onSelect={onAutoSplit}>
                <ShuffleIcon />
                Auto-split between the team
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onShareLink}>
                <Link2Icon />
                Student form link
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onProgressLink}>
                <ChartColumnIcon />
                Progress page link
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>WhatsApp</DropdownMenuLabel>
              <DropdownMenuItem onSelect={onMessage}>
                <MessageSquareTextIcon />
                Edit the message
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onAskForResults}>
                <SendIcon />
                Ask for results
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        )}
        {hasCampaign && hasStudents && (
          <>
            {canEdit && <DropdownMenuSeparator />}
            <DropdownMenuItem onSelect={onExportWorkbook}>
              <FileSpreadsheetIcon />
              Export to Excel
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onExportCsv}>
              <DownloadIcon />
              Export CSV
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
