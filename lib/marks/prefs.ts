// What a marker last used on the Marks desk, kept in cookies so the server draws the right view at once.

export const DESK_VIEWS = ["mark", "all", "results", "team"] as const;
export type DeskView = (typeof DESK_VIEWS)[number];

export type DeskPrefs = {
  view: DeskView;
  centreId: string | null;
  /** The papers being marked: one part, or null for every part. */
  partId: string | null;
};

type Jar = { get: (name: string) => { value: string } | undefined };
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const id = (value: string | undefined) => (value && UUID.test(value) ? value : null);

export const EXAM_COOKIE = "marks_exam";
export const readExam = (jar: Jar) => id(jar.get(EXAM_COOKIE)?.value);

export function readPrefs(jar: Jar): DeskPrefs {
  const view = jar.get("marks_view")?.value;
  return {
    view: DESK_VIEWS.find((v) => v === view) ?? "mark",
    centreId: id(jar.get("marks_centre")?.value),
    partId: id(jar.get("marks_part")?.value),
  };
}

/** A document.cookie line that remembers a choice for a year. An empty value forgets it. */
export const deskCookie = (name: "exam" | "view" | "centre" | "part", value: string | null) =>
  `marks_${name}=${value ?? ""}; path=/admin/marks; max-age=${value ? 31536000 : 0}; samesite=lax`;
