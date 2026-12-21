"use client";

import { memo, useCallback, useEffect, useState } from "react";
import { AtSignIcon, CornerDownRightIcon, FileIcon, Loader2Icon, RotateCwIcon, SendIcon, XIcon } from "lucide-react";
import { RelativeTime } from "@/components/21st/relative-time";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { loadTaskThreadAction, postReplyAction, type TaskThread, type ThreadComment } from "@/lib/actions/discussions";
import { cn } from "@/lib/utils";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

type Draft = { key: number; parentId: string | null; body: string; mentions: string[]; fileIds: string[]; failed: boolean };

/**
 * The conversation on an ordinary task. It loads when the row opens (the row's
 * content mounts only then). A reply shows at once as "Sending"; a failed one
 * keeps its text and offers to try again.
 */
export function TaskDiscussion({ taskId }: { taskId: string }) {
  const [thread, setThread] = useState<TaskThread | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [replyTo, setReplyTo] = useState<ThreadComment | null>(null);

  const load = useCallback(async () => {
    const result = await loadTaskThreadAction(taskId);
    if (result.ok && result.data) {
      setThread(result.data);
      setLoadError(null);
    } else if (!result.ok) setLoadError(result.error);
  }, [taskId]);

  useEffect(() => {
    let live = true;
    loadTaskThreadAction(taskId).then((result) => {
      if (!live) return;
      if (result.ok && result.data) setThread(result.data);
      else if (!result.ok) setLoadError(result.error);
    });
    return () => {
      live = false;
    };
  }, [taskId]);

  const send = useCallback(
    async (draft: Draft) => {
      setDrafts((list) => [...list.filter((d) => d.key !== draft.key), { ...draft, failed: false }]);
      const result = await postReplyAction({
        kind: "task",
        id: taskId,
        parent_id: draft.parentId,
        body: draft.body,
        mentions: draft.mentions,
        file_ids: draft.fileIds,
      });
      if (!result.ok) {
        setDrafts((list) => list.map((d) => (d.key === draft.key ? { ...d, failed: true } : d)));
        return result.error;
      }
      await load();
      setDrafts((list) => list.filter((d) => d.key !== draft.key));
      return null;
    },
    [taskId, load],
  );

  if (loadError && !thread) {
    return (
      <p className="text-muted-foreground text-sm">
        Couldn&apos;t load the conversation.{" "}
        <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={load}>
          Try again
        </button>
      </p>
    );
  }
  if (!thread) {
    return (
      <div className="space-y-2" aria-busy="true" aria-label="Loading the conversation">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  const top = thread.comments.filter((c) => !c.parentId);
  const repliesTo = (id: string) => thread.comments.filter((c) => c.parentId === id);
  const pendingFor = (parentId: string | null) => drafts.filter((d) => d.parentId === parentId);

  return (
    <div className="space-y-3">
      <p className="text-muted-foreground text-xs">Conversation</p>
      {top.length === 0 && drafts.length === 0 && (
        <p className="text-muted-foreground text-sm">No messages yet. Ask a question or leave an update here.</p>
      )}
      <ul className="space-y-3">
        {top.map((c) => (
          <li key={c.id} className="space-y-2">
            <Message comment={c} onReply={() => setReplyTo(c)} />
            {(repliesTo(c.id).length > 0 || pendingFor(c.id).length > 0) && (
              <ul className="space-y-2 pl-9">
                {repliesTo(c.id).map((r) => (
                  <li key={r.id}>
                    <Message comment={r} />
                  </li>
                ))}
                {pendingFor(c.id).map((d) => (
                  <li key={d.key}>
                    <PendingMessage draft={d} onRetry={() => send(d)} />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
        {pendingFor(null).map((d) => (
          <li key={d.key}>
            <PendingMessage draft={d} onRetry={() => send(d)} />
          </li>
        ))}
      </ul>
      <Composer
        people={thread.people}
        myFiles={thread.myFiles}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
        onSend={(draft) => {
          setReplyTo(null);
          return send(draft);
        }}
      />
    </div>
  );
}

const Message = memo(function Message({ comment, onReply }: { comment: ThreadComment; onReply?: () => void }) {
  return (
    <div className="flex gap-3">
      <Avatar className="size-6">
        <AvatarFallback className="bg-muted text-muted-foreground text-[10px]">{initials(comment.author)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-medium">{comment.author}</span>
          <span className="text-muted-foreground text-xs">
            <RelativeTime at={comment.createdAt} />
          </span>
        </p>
        <p className="text-sm break-words whitespace-pre-line">{comment.body}</p>
        {comment.files.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {comment.files.map((f) => (
              <a
                key={f.id}
                href={`/tasks/files/${f.id}`}
                target="_blank"
                rel="noreferrer"
                className="hover:bg-muted/60 inline-flex max-w-[220px] items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition-colors"
              >
                <FileIcon className="text-muted-foreground size-3.5 shrink-0" />
                <span className="truncate">{f.name}</span>
              </a>
            ))}
          </div>
        )}
        {onReply && (
          <button
            type="button"
            onClick={onReply}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs transition-colors"
          >
            <CornerDownRightIcon className="size-3.5" /> Reply
          </button>
        )}
      </div>
    </div>
  );
});

function PendingMessage({ draft, onRetry }: { draft: Draft; onRetry: () => void }) {
  return (
    <div className="flex gap-3">
      <span className="size-6 shrink-0" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className={cn("text-sm break-words whitespace-pre-line", !draft.failed && "text-muted-foreground")}>{draft.body}</p>
        {draft.failed ? (
          <p className="text-destructive flex items-center gap-2 text-xs">
            Not sent
            <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 underline-offset-4 hover:underline">
              <RotateCwIcon className="size-3" /> Try again
            </button>
          </p>
        ) : (
          <p className="text-muted-foreground flex items-center gap-1 text-xs">
            <Loader2Icon className="size-3 animate-spin" /> Sending
          </p>
        )}
      </div>
    </div>
  );
}

/** Its own state, so typing never re-renders the conversation above it. */
function Composer({
  people,
  myFiles,
  replyTo,
  onCancelReply,
  onSend,
}: {
  people: { id: string; name: string }[];
  myFiles: { id: string; name: string }[];
  replyTo: ThreadComment | null;
  onCancelReply: () => void;
  onSend: (draft: Draft) => Promise<string | null>;
}) {
  const [body, setBody] = useState("");
  const [mentions, setMentions] = useState<string[]>([]);
  const [fileIds, setFileIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = body.trim();
    if (!text) return;
    const draft: Draft = { key: Date.now(), parentId: replyTo?.id ?? null, body: text, mentions, fileIds, failed: false };
    setBody("");
    setMentions([]);
    setFileIds([]);
    setError(null);
    const failed = await onSend(draft);
    if (failed) setError(failed);
  };

  return (
    <form onSubmit={submit} className="space-y-2">
      {replyTo && (
        <p className="text-muted-foreground flex items-center gap-2 text-xs">
          <CornerDownRightIcon className="size-3.5" /> Replying to {replyTo.author}
          <button type="button" onClick={onCancelReply} aria-label="Stop replying" className="hover:text-foreground">
            <XIcon className="size-3.5" />
          </button>
        </p>
      )}
      <Textarea
        rows={2}
        maxLength={2000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={replyTo ? "Write a reply" : "Write a message"}
        aria-label="Message"
        className="text-base sm:text-sm"
      />
      {(people.length > 0 || myFiles.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {people.map((p) => (
            <Chip key={p.id} on={mentions.includes(p.id)} onClick={() => setMentions((m) => toggle(m, p.id))}>
              <AtSignIcon className="size-3" /> {p.name}
            </Chip>
          ))}
          {myFiles.map((f) => (
            <Chip key={f.id} on={fileIds.includes(f.id)} onClick={() => setFileIds((ids) => toggle(ids, f.id))}>
              <FileIcon className="size-3" /> <span className="max-w-[160px] truncate">{f.name}</span>
            </Chip>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <p className="text-destructive min-h-4 text-xs" role="status">
          {error}
        </p>
        <Button type="submit" size="sm" disabled={body.trim().length === 0}>
          <SendIcon /> Send
        </Button>
      </div>
    </form>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors",
        on ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/60",
      )}
    >
      {children}
    </button>
  );
}
