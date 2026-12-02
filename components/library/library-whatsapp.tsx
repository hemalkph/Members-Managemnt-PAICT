"use client";

import { useState } from "react";
import { MessageCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { renderLibraryMessage, type LabelContact, type LabelWithMembers } from "@/lib/papers/library-labels";
import { whatsAppLink } from "@/lib/tasks/whatsapp";

export type LibraryWhatsAppData = { labels: LabelWithMembers[]; members: LabelContact[] };

/** Admins: one menu per paper, grouped by library label, that opens WhatsApp with the label's message. */
export function LibraryWhatsApp({
  labels,
  members,
  paperTitle,
  files,
  url,
}: LibraryWhatsAppData & {
  paperTitle: string;
  /** What's in the library, e.g. "Sinhala, English". */
  files: string;
  url: string;
}) {
  const [picking, setPicking] = useState<LabelWithMembers | null>(null);
  const message = (label: LabelWithMembers, person: LabelContact) =>
    renderLibraryMessage(label.message, {
      first_name: person.name.split(" ")[0],
      name: person.name,
      paper: paperTitle,
      files,
      link: url,
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" className="h-7 bg-[#0f7a6e] px-2.5 text-white hover:bg-[#0c675d]" aria-label={`WhatsApp about ${paperTitle}`}>
            <MessageCircleIcon /> WhatsApp
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          {labels.length === 0 && <DropdownMenuItem disabled>No labels yet – add them on the Papers page</DropdownMenuItem>}
          {labels.map((label, i) => (
            <div key={label.id}>
              {i > 0 && <DropdownMenuSeparator />}
              <DropdownMenuLabel className="text-muted-foreground text-xs">{label.name}</DropdownMenuLabel>
              {label.members.length === 0 && <DropdownMenuItem disabled>Nobody has these roles yet</DropdownMenuItem>}
              {label.members.map((c) =>
                c.number ? (
                  <DropdownMenuItem key={c.userId} asChild>
                    <a href={whatsAppLink(c.number, message(label, c))} target="_blank" rel="noreferrer">
                      {c.name}
                    </a>
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem key={c.userId} disabled>
                    {c.name} – no WhatsApp number
                  </DropdownMenuItem>
                ),
              )}
              <DropdownMenuItem onSelect={() => setPicking(label)}>Someone else…</DropdownMenuItem>
            </div>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      {picking && (
        <SomeoneElseDialog
          label={picking}
          members={members}
          message={(person) => message(picking, person)}
          onClose={() => setPicking(null)}
        />
      )}
    </>
  );
}

function SomeoneElseDialog({
  label,
  members,
  message,
  onClose,
}: {
  label: LabelWithMembers;
  members: LabelContact[];
  message: (person: LabelContact) => string;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<LabelContact | null>(null);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Send &ldquo;{label.name}&rdquo; to…</DialogTitle>
          <DialogDescription>Pick any member. The label&apos;s message is filled in for them.</DialogDescription>
        </DialogHeader>
        {chosen?.number ? (
          <div className="grid gap-3">
            <p className="bg-muted text-muted-foreground rounded-md p-2.5 text-sm whitespace-pre-wrap">{message(chosen)}</p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setChosen(null)}>
                Back
              </Button>
              <Button asChild className="bg-[#0f7a6e] text-white hover:bg-[#0c675d]">
                <a href={whatsAppLink(chosen.number, message(chosen))} target="_blank" rel="noreferrer" onClick={onClose}>
                  <MessageCircleIcon /> Open WhatsApp
                </a>
              </Button>
            </div>
          </div>
        ) : (
          <Command className="rounded-lg border">
            <CommandInput placeholder="Search members" />
            <CommandList>
              <CommandEmpty>Nobody found.</CommandEmpty>
              <CommandGroup>
                {members.map((m) => (
                  <CommandItem key={m.userId} value={`${m.name} ${m.userId}`} disabled={!m.number} onSelect={() => setChosen(m)}>
                    {m.number ? m.name : `${m.name} – no WhatsApp number`}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        )}
      </DialogContent>
    </Dialog>
  );
}
