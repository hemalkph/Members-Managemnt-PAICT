import {
  addIssueAction,
  addIssueMemberAction,
  blockSenderAction,
  editIssueAction,
  editIssueEntryAction,
  importIssuesAction,
  noteIssueAction,
  removeIssueAction,
  removeIssueMemberAction,
  removeReportsAction,
  setIssueCellAction,
  switchHelpFormAction,
  undoIssuesAction,
} from "@/lib/actions/student-issues";
import type { Found, HistoryEntry, Issue, IssueDetail } from "@/lib/issues/types";
import { connectIssues } from "./live";

/** Someone with the page open, and the issues they are looking at. */
export type Here = { id: string; name: string; open: string[] };
export type LiveHandlers = { changed: (rows: Issue[]) => void; stale: () => void; here: (people: Here[]) => void };
export type Live = { look: (issue: string | null) => void; close: () => void };

async function read<T>(url: string, body?: unknown, signal?: AbortSignal): Promise<T | null> {
  try {
    const res = await fetch(url, {
      signal,
      ...(body !== undefined && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Everything the page asks from outside, in one place. */
export const liveApi = {
  find: (q: string, signal: AbortSignal) => read<Found>("/api/issues/find", { q }, signal),
  load: (id: string, signal: AbortSignal) => read<IssueDetail>(`/api/issues/one/${id}`, undefined, signal),
  history: (person: string | null, skip: number) =>
    read<HistoryEntry[]>(`/api/issues/history?skip=${skip}${person ? `&person=${person}` : ""}`),
  add: addIssueAction,
  set: setIssueCellAction,
  note: noteIssueAction,
  editEntry: editIssueEntryAction,
  edit: editIssueAction,
  remove: removeIssueAction,
  undo: undoIssuesAction,
  addMember: addIssueMemberAction,
  removeMember: removeIssueMemberAction,
  importSheet: importIssuesAction,
  switchForm: switchHelpFormAction,
  removeReports: removeReportsAction,
  blockSender: blockSenderAction,
  connect: connectIssues,
};
export type IssuesApi = typeof liveApi;
