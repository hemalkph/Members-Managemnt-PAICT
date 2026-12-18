"use client";

import { useRouter } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { BookOpenTextIcon, ChevronDownIcon, ExternalLinkIcon, PlusIcon, SearchIcon } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  archiveGuideAction,
  discardGuideDraftAction,
  publishGuideAction,
  saveGuideDraftAction,
} from "@/lib/actions/guides";
import type { ActionResult } from "@/lib/core/action-result";
import { formatDate } from "@/lib/core/format";
import type { GuideLink } from "@/lib/guides/search";
import { cn } from "@/lib/utils";

export type GuideVersion = {
  version: number;
  title: string;
  body: string;
  tags: string[];
  roleIds: string[];
  links: GuideLink[];
  at: string;
};
export type GuideEntry = {
  guideId: string;
  published: GuideVersion | null;
  draft: GuideVersion | null;
  archived: GuideVersion | null;
};

const NETWORK: ActionResult = { ok: false, error: "Could not reach the server. Try again." };

/** Matches title, text and tags in any language, ignoring case. */
function matches(v: GuideVersion, q: string) {
  if (!q) return true;
  const t = q.toLocaleLowerCase();
  return (
    v.title.toLocaleLowerCase().includes(t) ||
    v.body.toLocaleLowerCase().includes(t) ||
    v.tags.some((tag) => tag.toLocaleLowerCase().includes(t))
  );
}

/** Search as you type, read a guide in place; editors also write, publish and archive. */
export function GuidesWorkspace({
  guides,
  roles,
  canEdit,
  initialQuery,
  openId,
}: {
  guides: GuideEntry[];
  roles: { id: string; name: string }[];
  canEdit: boolean;
  initialQuery: string;
  openId: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const deferred = useDeferredValue(query.trim());
  const [open, setOpen] = useState<string | null>(openId || null);
  const [editing, setEditing] = useState<{ guideId: string | null; from: GuideVersion | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const roleName = new Map(roles.map((r) => [r.id, r.name]));

  // Members read the published version. Editors see the newest of published, draft or archived.
  const shown = guides
    .map((g) => ({ g, v: g.published ?? (canEdit ? (g.draft ?? g.archived) : null) }))
    .filter((x): x is { g: GuideEntry; v: GuideVersion } => Boolean(x.v) && matches(x.v!, deferred))
    .sort((a, b) => a.v.title.localeCompare(b.v.title));

  const act = async (fn: () => Promise<ActionResult>) => {
    setBusy(true);
    const result = await fn().catch(() => NETWORK);
    setBusy(false);
    if (!result.ok) toast.error(result.error);
    else {
      toast.success(result.message ?? "Saved");
      router.refresh();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            type="search"
            aria-label="Search guides"
            placeholder="Search guides"
            className="pl-9 text-base sm:text-sm"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {canEdit && (
          <Button type="button" onClick={() => setEditing({ guideId: null, from: null })}>
            <PlusIcon /> New guide
          </Button>
        )}
      </div>

      {shown.length === 0 ? (
        <EmptyState
          icon={BookOpenTextIcon}
          title={deferred ? "No guide matches" : "No guides yet"}
          description={
            deferred
              ? "Try another word, in Sinhala or English."
              : canEdit
                ? "Write the first one: a procedure, a training video or a template."
                : "Guides for your roles show here once they are published."
          }
        />
      ) : (
        <ul className={cn("divide-y rounded-xl border", query.trim() !== deferred && "opacity-80")}>
          {shown.map(({ g, v }) => {
            const expanded = open === g.guideId;
            return (
              <li key={g.guideId}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? null : g.guideId)}
                  className="hover:bg-muted/50 flex w-full items-start justify-between gap-3 px-4 py-3 text-left"
                >
                  <span className="min-w-0 space-y-1">
                    <span className="block text-sm font-medium">{v.title}</span>
                    <span className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
                      {v.roleIds.length === 0
                        ? "Everyone"
                        : v.roleIds.map((id) => roleName.get(id) ?? "Role").join(", ")}
                      {v.tags.map((t) => (
                        <Badge key={t} variant="secondary" className="font-normal">
                          {t}
                        </Badge>
                      ))}
                      {canEdit && <Status g={g} />}
                    </span>
                  </span>
                  <ChevronDownIcon
                    className={cn(
                      "text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform",
                      expanded && "rotate-180",
                    )}
                  />
                </button>
                {expanded && (
                  <div className="space-y-3 px-4 pb-4">
                    <GuideBody v={v} />
                    {canEdit && (
                      <div className="flex flex-wrap gap-2 border-t pt-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setEditing({ guideId: g.guideId, from: g.draft ?? g.published ?? g.archived })}
                        >
                          {g.draft ? "Edit draft" : "Revise"}
                        </Button>
                        {g.draft && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              disabled={busy}
                              onClick={() => void act(() => publishGuideAction({ guide_id: g.guideId }))}
                            >
                              {g.published ? "Publish the draft" : "Publish"}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={busy}
                              onClick={() => void act(() => discardGuideDraftAction({ guide_id: g.guideId }))}
                            >
                              Throw away the draft
                            </Button>
                          </>
                        )}
                        {g.published && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => void act(() => archiveGuideAction({ guide_id: g.guideId }))}
                          >
                            Archive
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <GuideEditor
          key={editing.guideId ?? "new"}
          guideId={editing.guideId}
          from={editing.from}
          roles={roles}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function Status({ g }: { g: GuideEntry }) {
  if (g.published && g.draft) return <span>· Published, with a draft waiting</span>;
  if (g.published) return <span>· Published {formatDate(g.published.at)}</span>;
  if (g.draft) return <span>· Draft, not published</span>;
  return <span>· Archived</span>;
}

function GuideBody({ v }: { v: GuideVersion }) {
  return (
    <div className="space-y-3">
      {v.body ? (
        <p className="text-sm leading-relaxed whitespace-pre-wrap">{v.body}</p>
      ) : (
        <p className="text-muted-foreground text-sm">No text, only the links below.</p>
      )}
      {v.links.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {v.links.map((l) => (
            <a
              key={l.url}
              href={l.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-1 text-xs hover:underline"
            >
              <ExternalLinkIcon className="size-3.5 shrink-0" />
              <span className="truncate">{l.label}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

const linesToLinks = (text: string): GuideLink[] =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const at = line.lastIndexOf("https://");
      return at > 0
        ? {
            label: line
              .slice(0, at)
              .replace(/[|\-–:]\s*$/, "")
              .trim(),
            url: line.slice(at).trim(),
          }
        : { label: line, url: line };
    });

function GuideEditor({
  guideId,
  from,
  roles,
  onClose,
  onSaved,
}: {
  guideId: string | null;
  from: GuideVersion | null;
  roles: { id: string; name: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(from?.title ?? "");
  const [body, setBody] = useState(from?.body ?? "");
  const [tags, setTags] = useState(from?.tags.join(", ") ?? "");
  const [roleIds, setRoleIds] = useState<string[]>(from?.roleIds ?? []);
  const [links, setLinks] = useState(from?.links.map((l) => `${l.label} | ${l.url}`).join("\n") ?? "");
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  const draft: GuideVersion = {
    version: 0,
    title: title.trim() || "Untitled guide",
    body,
    tags: tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean),
    roleIds,
    links: linesToLinks(links),
    at: new Date(0).toISOString(),
  };

  const save = async () => {
    setSaving(true);
    const result = await saveGuideDraftAction({
      guide_id: guideId,
      title,
      body,
      tags: draft.tags,
      role_ids: roleIds,
      links: draft.links,
    }).catch(() => NETWORK);
    setSaving(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Draft saved. Publish it when it is ready.");
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{guideId ? "Edit guide" : "New guide"}</DialogTitle>
          <DialogDescription>
            Saved as a draft. The published version stays as it is until you publish.
          </DialogDescription>
        </DialogHeader>
        {preview ? (
          <div className="space-y-2 rounded-xl border p-4">
            <p className="text-base font-medium">{draft.title}</p>
            <GuideBody v={draft} />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="guide-title">Title</Label>
              <Input
                id="guide-title"
                className="text-base sm:text-sm"
                value={title}
                maxLength={150}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="guide-body">Steps or notes</Label>
              <Textarea
                id="guide-body"
                rows={10}
                className="text-base sm:text-sm"
                value={body}
                maxLength={20000}
                onChange={(e) => setBody(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="guide-tags">Tags</Label>
              <Input
                id="guide-tags"
                className="text-base sm:text-sm"
                placeholder="Type setting, marking"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
              />
              <p className="text-muted-foreground text-xs">Separate them with commas. Search finds tags too.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="guide-links">Templates and training videos</Label>
              <Textarea
                id="guide-links"
                rows={3}
                className="text-base sm:text-sm"
                placeholder="Paper template | https://..."
                value={links}
                onChange={(e) => setLinks(e.target.value)}
              />
              <p className="text-muted-foreground text-xs">One per line: a name, then the https link.</p>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Who it is for</legend>
              <p className="text-muted-foreground text-xs">
                Choose none for everyone. Otherwise only these roles and guide editors see it.
              </p>
              <div className="grid max-h-48 gap-2 overflow-y-auto rounded-lg border p-3 sm:grid-cols-2">
                {roles.map((r) => (
                  <label key={r.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={roleIds.includes(r.id)}
                      onCheckedChange={(v) =>
                        setRoleIds((ids) => (v === true ? [...ids, r.id] : ids.filter((id) => id !== r.id)))
                      }
                    />
                    {r.name}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button type="button" variant="ghost" onClick={() => setPreview((p) => !p)}>
            {preview ? "Back to editing" : "Preview"}
          </Button>
          <Button type="button" disabled={saving || !title.trim()} onClick={() => void save()}>
            Save draft
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
