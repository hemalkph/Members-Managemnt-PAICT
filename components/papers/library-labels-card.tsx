"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, PencilIcon, PlusIcon, TagsIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/multi-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { deleteLibraryLabelAction, saveLibraryLabelAction } from "@/lib/actions/papers";
import { LIBRARY_EXAMPLE_VARS, LIBRARY_PLACEHOLDERS, renderLibraryMessage } from "@/lib/papers/library-labels";

export type LibraryLabelRow = { id: string; name: string; message: string; notice: string | null; roleIds: string[] };
type RoleOption = { id: string; name: string; section: string };

/** Papers page: who is told when a paper reaches the Paper library, and their WhatsApp message. */
export function LibraryLabelsCard({
  labels,
  roles,
  readOnly,
}: {
  labels: LibraryLabelRow[];
  roles: RoleOption[];
  readOnly: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<LibraryLabelRow | "new" | null>(null);
  const [deleting, setDeleting] = useState<LibraryLabelRow | null>(null);
  const [pending, startTransition] = useTransition();
  const roleName = new Map(roles.map((r) => [r.id, r.name]));

  const remove = (label: LibraryLabelRow) =>
    startTransition(async () => {
      const result = await deleteLibraryLabelAction(label.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message);
      setDeleting(null);
      router.refresh();
    });

  return (
    <Card className="gap-4 lg:col-span-2">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TagsIcon className="text-primary size-5" /> Library labels
        </CardTitle>
        <CardDescription>
          Who is told when a paper reaches the Paper library, and the WhatsApp message they get.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {labels.length === 0 && (
          <p className="text-muted-foreground text-sm">No labels yet, so nobody is told about new library papers.</p>
        )}
        <ul className="divide-y rounded-lg border">
          {labels.map((label) => (
            <li key={label.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="font-medium">
                  {label.name}{" "}
                  <span className="text-muted-foreground text-xs font-normal">
                    {label.notice ? "In-app notice + WhatsApp" : "WhatsApp only"}
                  </span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {label.roleIds.length === 0 ? (
                    <span className="text-destructive text-xs">No roles – nobody is told</span>
                  ) : (
                    label.roleIds.map((id) => (
                      <Badge key={id} variant="secondary">
                        {roleName.get(id) ?? "Deleted role"}
                      </Badge>
                    ))
                  )}
                </div>
              </div>
              {!readOnly && (
                <div className="flex gap-1">
                  <Button size="icon" variant="ghost" aria-label={`Edit ${label.name}`} onClick={() => setEditing(label)}>
                    <PencilIcon />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Delete ${label.name}`}
                    onClick={() => setDeleting(label)}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {!readOnly && (
          <Button variant="outline" className="justify-self-start" onClick={() => setEditing("new")}>
            <PlusIcon /> Add label
          </Button>
        )}
      </CardContent>

      {editing && (
        <LabelDialog
          key={editing === "new" ? "new" : editing.id}
          label={editing === "new" ? null : editing}
          roles={roles}
          onClose={() => setEditing(null)}
        />
      )}

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Its people stop getting library notices.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(e) => {
                e.preventDefault();
                if (deleting) remove(deleting);
              }}
            >
              {pending && <Loader2Icon className="animate-spin" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

function LabelDialog({
  label,
  roles,
  onClose,
}: {
  label: LibraryLabelRow | null;
  roles: RoleOption[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(label?.name ?? "");
  const [roleIds, setRoleIds] = useState(label?.roleIds ?? []);
  const [message, setMessage] = useState(label?.message ?? "");
  const [notify, setNotify] = useState(Boolean(label?.notice));
  const [notice, setNotice] = useState(label?.notice ?? "");
  const [pending, startTransition] = useTransition();
  const messageRef = useRef<HTMLTextAreaElement>(null);

  const insert = (token: string) => {
    const el = messageRef.current;
    const start = el?.selectionStart ?? message.length;
    const end = el?.selectionEnd ?? message.length;
    setMessage(message.slice(0, start) + token + message.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const result = await saveLibraryLabelAction({
                id: label?.id ?? null,
                name,
                message,
                notice: notify ? notice : "",
                roles: roleIds,
              });
              if (!result.ok) {
                toast.error(result.error);
                return;
              }
              toast.success(result.message);
              onClose();
              router.refresh();
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>{label ? `Edit ${label.name}` : "Add label"}</DialogTitle>
            <DialogDescription>People with these roles are told when a paper reaches the library.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="label-name">Name</Label>
            <Input id="label-name" value={name} maxLength={40} required onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="label-roles">Roles</Label>
            <MultiSelect
              id="label-roles"
              options={roles.map((r) => ({ value: r.id, label: r.name, group: r.section }))}
              value={roleIds}
              onChange={setRoleIds}
              placeholder="Pick roles…"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="label-message">WhatsApp message</Label>
            <div className="flex flex-wrap gap-1.5">
              {LIBRARY_PLACEHOLDERS.map((p) => (
                <Button key={p.key} type="button" size="sm" variant="outline" className="h-7" onClick={() => insert(p.token)}>
                  {p.label}
                </Button>
              ))}
            </div>
            <Textarea
              id="label-message"
              ref={messageRef}
              rows={4}
              maxLength={1000}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            {message.trim() && (
              <p className="bg-muted text-muted-foreground rounded-md p-2.5 text-sm whitespace-pre-wrap">
                {renderLibraryMessage(message, LIBRARY_EXAMPLE_VARS)}
              </p>
            )}
          </div>
          <div className="grid gap-2">
            <div className="flex items-center gap-2">
              <Switch id="label-notify" checked={notify} onCheckedChange={setNotify} />
              <Label htmlFor="label-notify">Notify in the app</Label>
            </div>
            {notify && (
              <Input
                aria-label="In-app notice"
                placeholder="Download it and send it for printing."
                value={notice}
                maxLength={300}
                required
                onChange={(e) => setNotice(e.target.value)}
              />
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2Icon className="animate-spin" />}
              Save label
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
