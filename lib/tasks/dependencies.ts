/** A task this one waits for. The title is null when the viewer can't see that task. */
export type Prerequisite = { id: string; title: string | null; done: boolean };

/**
 * "Waits for Type set Paper 2 and 1 other task": the unfinished prerequisites,
 * at most two by name, never naming a task the viewer can't see.
 */
export function waitsForLabel(list: Prerequisite[]): string | null {
  const left = list.filter((p) => !p.done);
  if (left.length === 0) return null;
  const named = left.flatMap((p) => (p.title ? [p.title] : [])).slice(0, 2);
  const others = left.length - named.length;
  const parts = [...named, ...(others > 0 ? [`${others} other task${others === 1 ? "" : "s"}`] : [])];
  return `Waits for ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]}`;
}
