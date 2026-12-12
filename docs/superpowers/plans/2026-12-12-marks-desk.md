# Marks Desk and Student Details Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Excel marking workbooks (`Full paper Template.xlsx`, `2027 RFP 04 Marks.xlsx`) and manual roster matching (`RFP-student-Details-*.xlsx`) with two fast, unslopped, zero-lag pages for both Online classes and physical centres: **Student details** (`/admin/student-details`, owned by Operators) and **Marks desk** (`/admin/marks`, where markers pick the right student while the paper is in hand, work is assigned per student & per part by PA ICT system role, offline Excel sheets still import cleanly, and admins get instant results, ranks, and LMS-ready CSVs).

**Architecture:**
- **Database:** New isolated `mark_*` tables with `select`-only RLS policies. Every write goes through a `security definer` Postgres function enforcing `public.has_page()`, matching Tute stock and A/L Results.
- **Pure domain engine (`lib/marks/`):** Name normalization, deterministic & fuzzy matching, in-memory search index, scoring/grades/ranks, offline outbox queue, Excel/CSV import/export, and pay-count calculation live as pure TypeScript functions tested without a browser or database.
- **Zero-lag UI:** Server reads cookies (`marks_exam`, `marks_view`, `marks_centre`, `marks_part`) and ships the active exam hydrated on first paint (`CLS = 0`). The client holds the active exam + year roster in memory, memoises rows individually (`< 16 ms` per keystroke), batches auto-saves in the background via `localStorage`-backed outbox, and merges 15-second delta polls without ever calling `router.refresh()`.
- **Unslopped 9-library craft system:** Purpose-built, restyled components from all 9 requested libraries (**shadcn/ui**, **React Bits**, **Aceternity UI**, **Animate UI**, **Beautiful UI**, **Rare UI**, **Magic UI**, **21st.dev**, **Liquid Glass UI**), stripped of slop, bound to `lib/motion.ts`, capped at ≤ 4 floating glass surfaces, and guarded by automated Vitest checks.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind CSS v4, `motion` 14, `radix-ui`, `cmdk`, `@animate-ui/react` 2.4.1, `recharts`, `lucide-react`, `zod` 4, Supabase Postgres, Vitest. Zero heavy new runtime npm packages (all external registry components are copied/adapted as clean source; Animate UI primitives are imported directly from the already-installed `@animate-ui/react`).

**Spec:** `docs/superpowers/specs/2026-12-12-marks-desk-design.md` — holds the verified 3-file audit, approach analysis, role/assignment matrix, 9-pass Unslop direction, 9-library blueprint, and speed budgets. Read it first.

---

## Global Constraints

- **Strict isolation (new integration):** Never read, write, import from, or modify `app/(app)/admin/students`, `app/(app)/admin/student-results`, `app/(app)/admin/al-results`, `components/students/*`, `components/al-results/*`, `lib/students/*` (except importing `parseCsv` and `toCsv` from `lib/students/csv.ts`), `lib/al-results/*`, or any `concession_*` / `al_*` table or trigger (specifically: never touch `exam_parts_guard_max` / `guard_exam_part_max()`). Allowed shared tables/modules: `batches`, `exam_series`, `exams`, `exam_parts`, `centres`, `papers`, `profiles`, `sections`, `roles`, `member_roles`, `member_days_off` (read inside `mark_team()` only), `lib/supabase/all-rows.ts`, `lib/fees/xlsx.ts`, `lib/motion.ts`.
- **Zero real student data in the repository:** Repository is public. All tests, mocks, and fixtures use invented names, IDs from `990001` upward, and `@example.test` emails.
- **Next.js 16 guard:** Read the relevant guide in `node_modules/next/dist/docs/` before writing any Next.js route, server action, cookie, or `searchParams` code.
- **SQL migrations:** Idempotent (safe to paste & run twice in Supabase SQL Editor). Every `update` and `delete` has an explicit `where`. Every new function uses `security definer`, `set search_path = ''`, `revoke all … from public, anon, authenticated`, then explicit `grant execute … to authenticated`.
- **`has_page` in migration `093`:** Start strictly from the exact body in `supabase/migrations/20270110000089_al_results_without_two_step.sql` (the latest migration touching `has_page`). Only add `'student_details'` and `'marks'` to the member page array — preserve the `al_results` `aal1` exception and every existing key.
- **1,000-row Supabase cap:** Never write a custom pagination loop; reuse `allRows` from `@/lib/supabase/all-rows` for every multi-page read of `mark_students`, `mark_sheets`, and `mark_entries`.
- **Local dev hits production DB:** Test write UI flows in the browser with POSTs intercepted/mocked unless the owner explicitly approves a live test write.
- **Unslop enforcement (automated + manual):**
  - Zero `transition-all`, `hover:scale`, `animate-pulse`, `font-bold` / `font-extrabold` / `font-black` / `font-semibold` (use `400` and `500` only), `italic`, uppercase tracked labels, dash placeholders (`—`), `!` in interface copy, hue gradients, gradient text, colored glows, radial blobs, emoji icons, or colored strips on cards.
  - Strictly sentence case, 4px spacing scale, nested radii (`inner = outer − padding ≥ 4px`), `lucide-react` 16/18px stroke 1.5, `tabular-nums` mono for figures/IDs.
  - Task 4 registers all new UI folders (`components/student-details`, `components/marks`, `components/beautiful-ui`, `components/rare-ui`, `components/magicui`, `components/21st`, `components/liquid-glass`) into `tests/unit/class-desk-unslop.test.ts`, adds a `font-semibold` rule there for these new folders only (older folders still use it), registers `components/student-details` & `components/marks` into `tests/unit/action-errors.test.ts`, and adds glass/solid surface checks into `tests/unit/glass-surfaces.test.ts`.
- **Motion:** `opacity` and `transform` only, using `EASE`, `DURATION`, `tween`, `enterDelay`, `rowLayoutAllowed`, and `WINDOW_ROW_LIMIT` from `lib/motion.ts`. Full `prefers-reduced-motion` support.
- **Liquid glass budget (≤ 4 surfaces simultaneously):** Glass (`glass-bar`, `glass-panel`, `glass-pill`, `glass-refract`) ONLY on sticky top bar, optical lens tabs, Inspector/dialogs/popovers/tooltips, and contextual Selection Dock / mobile keyboard bar. Table rows, Answer Slip, inputs, stat cards, and page backgrounds stay solid. Zero WebGL2 canvas backdrops on scrolling panes; full `prefers-reduced-transparency` fallback.
- **External registry components (all 9 libraries):**
  - Every copied component (`shadcn/ui`, `React Bits`, `Aceternity UI`, `Beautiful UI`, `Rare UI`, `Magic UI`, `21st.dev`, `Liquid Glass UI`) receives a 2-line provenance header naming its source URL/registry and unslop edits.
  - For **Rare UI** (`swamimalode07/rare-ui`), builders may fetch via shadcn CLI (`npx shadcn@latest add swamimalode07/rare-ui/<name>`) or shadcn MCP (`npx shadcn@latest mcp init --client claude`) and then apply the unslop strip pass before committing.
  - For **Liquid Glass UI** (`https://liquidglass.onemorethink.dev/r/liquid-glass.json`, MIT), adopt the interaction primitives (`SlideToConfirm`, optical lens styling) rebuilt by us (the kit's own files need a 3,576-line canvas engine) and wired to our zero-overhead `#liquid-rim` SVG filter + CSS tokens (no WebGL2 canvas on scrollable views).
  - **Licences:** Rare UI is MIT with Commons Clause and an attribution rule: a visible link to `https://rareui.com`, and its copyright notice kept in each copied file. The link is in the README Credits section (the owner did not want a Credits page in the app). If the repo becomes private, move the link to the public showcase repo. React Bits and Animate UI are MIT with Commons Clause: fine inside this app, not to be passed on as a component kit. Read the licence of every 21st.dev part before copying it.
  - **One job each:** every part is used where the spec's table says and nowhere else. Parts opened by a click (`Keyboard`, wizards, `FlipCard` back, charts) load with `next/dynamic`.
  - For **Animate UI**, always import from the installed `@animate-ui/react` package (never vendor-copy standalone files).
- **Git workflow:** One branch per phase cut from latest `origin/main`: `feature/student-details`, `feature/marks-desk`, `feature/marks-excel`, `feature/marks-results`. Commit messages carry no `:`, `;`, em dash, or AI attribution lines. Commit and push only after the owner approves.
- **Phase handover verification gate:** `npm run typecheck`, `npx eslint .`, `npm test`, `LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 PG_BIN=/opt/homebrew/bin npm run test:db`, and `npm run build`.

---

## High-Risk Review Focus

1. **Phone loses signal mid-stack:** Marks persist in `localStorage`, flush idempotently on reconnect, and a dropped server response never produces a false clash or duplicate log entry. *(Tasks 5, 7)*
2. **Concurrent edit by two markers seconds apart:** `select … for update` + row `version` catches conflicts deterministically; the second marker sees both values in a Beautiful UI `ApprovalCard` and chooses explicitly. *(Tasks 5, 9)*
3. **Weekly roster re-upload quirks:** Changed Student IDs, blank IDs, duplicate IDs across two emails, Sinhala-script names, and previously walk-in (`to_check`) students gaining official IDs/emails never overwrite or wipe saved data silently. *(Tasks 1, 3, 4)*
4. **Shared names across cohorts:** Picker and Excel importer always display `IndexBoxes` + district + remembered centre + exam year, and never auto-accept a name-only match. *(Tasks 6, 12, 13)*
5. **Part full marks changed or deleted after marking begins:** Separate `exam_parts_guard_mark_max` trigger protects `mark_entries` while leaving migration 050's `exam_parts_guard_max` untouched for `concession_part_marks`. *(Task 5)*
6. **Online vs physical centre attribution & double-pay prevention:** `Log my marking` maps `exams` ↔ `papers` via `papers.exam_id` (with `setKey` fallback), displays already-submitted counts side-by-side, and flags any `centre_id is null` rows before submission. *(Tasks 5, 17)*
7. **One refused mark among good ones, or an exam locked while a phone was offline:** the good marks save, the refused ones stay on the device with a reason, and the queue keeps moving. *(Tasks 5, 7)*
8. **Typing continues when something arrives from the server:** a clash, a refusal or a live update never moves the cursor and never reacts to a number key. *(Tasks 7, 9)*

---

## File Structure

```text
supabase/migrations/
  20270114000093_student_details.sql       has_page, mark_students (with centre_id), mark_student_contacts,
                                           mark_students_import, mark_student_save, mark_student_merge, mark_students_search
  20270115000094_marks_desk.sql            mark_exams, mark_sheets, mark_entries (+ assigned_by/at), mark_entry_log,
                                           exam_parts_guard_mark_max, mark_team (+ role_names), mark_exam_open/lock,
                                           mark_sheets_add, mark_save, mark_student_add, mark_sheet_set,
                                           mark_assign, mark_share, mark_sheet_remove, mark_changes,
                                           mark_paper_counts + mark_count_set, updated mark_student_merge
  20270116000095_marks_second_check.sql    mark_checks, mark_check_save (Phase 4)

lib/marks/
  types.ts                                 Shared domain types (StudentLite with centreId & toCheck, Entry, SheetRow, ExamConfig, TeamMember)
  names.ts                                 nameKey (English + Sinhala parity with SQL), nameRatio, nameScore
  parse-details.ts                         Client-side .xlsx / .csv student details reader
  search.ts                                Sub-10ms in-memory student SearchIndex
  score.ts                                 Totals, percentages, grade scale, competition ranks (overall + per centre), summary
  outbox.ts                                Pure offline queue state machine (queue, take, settle, fail, resolve)
  before-sign-out.ts                       Lets the sign-out menu send waiting marks first
  mark-flow.ts                             parseMark, nextStep keyboard progression, searchCommand
  paste.ts                                 Multi-row Excel column paste parser & validator
  team.ts                                  Team progress aggregation, days-off overlay helper, bulk ID list parser
  match.ts                                 Deterministic + fuzzy row matcher for offline Excel marks
  parse-marks.ts                           Client-side filled marks workbook reader (Template & RFP 04 formats)
  import-plan.ts                           Diff & conflict planner for marks Excel import
  export.ts                                LMS upload CSV (with emails + formula-injection guard + BOM) & Full Marks CSV
  chart-data.ts                            5%-bin grade histogram, centre & grade breakdown lists, scatter points
  insights.ts                              Up to three fixed-rule findings for Results
  check.ts                                 Random sample for the second check
  pay.ts                                   Log-my-marking per-centre MCQ/Essay/Full calculator + exam↔paper matcher
  queries.ts                               Server reads using allRows() from @/lib/supabase/all-rows

lib/actions/
  student-details.ts                       importDetailsAction, saveStudentAction, mergeStudentsAction
  marks.ts                                 openExamAction, lockExamAction, saveMarksAction, setSheetAction,
                                           findStudentsAction, addStudentAction, addSheetsAction, assignAction,
                                           shareAction, removeSheetAction, setCountAction, matchFileAction,
                                           exportMarksAction, getChangesAction, checkMarkAction

components/ui/                             (shadcn/ui new) context-menu, hover-card, radio-group, spinner, accordion, native-select
components/reactbits/                      (React Bits new) status-mark, flip-card, rubber-segment, swipe-row  [+ existing stepper, counter, animated-list]
components/aceternity/                     (Aceternity new) tooltip-card, multi-step-loader, sticky-banner, keyboard, timeline  [+ existing file-upload, stateful-button]
components/beautiful-ui/                   (Beautiful UI) approval-card, diff-table, task-rows, recommendation-card, records-table, insight-cards, fine-tune-card
components/rare-ui/                        (Rare UI) pill-switcher, checklist, series-matrix, delete-button, folder-component, otp-input
components/magicui/                        (Magic UI) circular-progress, striped-pattern
components/21st/                           (21st.dev) sync-status, filter-bar, suffix-number-input, selection-dock, choicebox, relative-time
components/liquid-glass/                   (Liquid Glass UI) slide-to-confirm.tsx, liquid-lens-tabs.tsx

components/student-details/
  workspace.tsx, cohort-strip.tsx, upload-dialog.tsx, change-table.tsx,
  student-dialog.tsx, merge-dialog.tsx, to-check-matches.tsx, empty-folder.tsx

components/marks/
  workspace.tsx, top-bar.tsx, open-exam-dialog.tsx, lock-exam-dialog.tsx,
  shortcuts-sheet.tsx, needs-look-list.tsx, pile-done.tsx, slip-back.tsx,
  paper-count.tsx, check-dialog.tsx,
  mark-view.tsx, student-search.tsx, answer-slip.tsx, index-boxes.tsx,
  just-marked.tsx, clash-dialog.tsx, use-outbox.ts,
  marks-grid.tsx, grid-row.tsx, assign-dialog.tsx,
  team-view.tsx, share-dialog.tsx, add-sheets-dialog.tsx,
  import-dialog.tsx, match-list.tsx,
  results-view.tsx, score-spread-chart.tsx, student-progress.tsx

app/(app)/admin/student-details/           page.tsx, loading.tsx
app/(app)/admin/marks/                     page.tsx, loading.tsx
```

Shared `lib/marks/types.ts` contract (consumed across all four phases):

```ts
export type StudentLite = {
  id: string;
  no: string | null;
  name: string;
  district: string;
  year: number;
  centreId: string | null;
  toCheck: boolean;
};

export type EntryStatus = "waiting" | "marked" | "missing"; // missing = Did not write this paper

export type Part = {
  id: string;
  name: string;
  max: number;
  kind: "mcq" | "essay" | "other";
};

export type Entry = {
  partId: string;
  status: EntryStatus;
  marks: number | null;
  version: number;
  assignedTo: string | null;
  assignedBy: string | null;
  assignedAt: string | null;
  markedBy: string | null;
  markedAt: string | null;
};

export type SheetRow = {
  student: StudentLite;
  sheetId: string | null;
  centreId: string | null;
  remarks: string;
  entries: Record<string, Entry>;
};

export type GradeStep = { grade: string; min: number };

export type ExamConfig = {
  examId: string;
  label: string;
  year: number | null;
  parts: Part[];
  passPercent: number;
  grades: GradeStep[];
  state: "open" | "locked";
};

export type TeamMember = {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  roleNames: string[];
  markingRole: boolean;
  canEdit: boolean;
  daysOff: { from: string; to: string }[]; // empty for markers and viewers
};

export type PaperCount = { centreId: string; partId: string; received: number };

export type SaveResult = {
  studentId: string; partId: string; sheetId: string | null;
  status: EntryStatus; marks: number | null; version: number;
  result: "saved" | "clash" | "not_yours" | "refused";
  reason: string | null; // set when refused
  byName: string | null;
};
```

An entry without a database row is implicitly `{ status: "waiting", marks: null, version: 0, assignedTo: null, assignedBy: null, assignedAt: null, markedBy: null, markedAt: null }`.

---

# Phase 1: Student details (`feature/student-details`)

### Task 1: Database schema & RPCs for Student details

> Built, with these changes from the text below. Later tasks must keep them.
> - `mark_student_save` takes `p_seen`, the student's `updated_at` when the form opened, and refuses an edit from an old page.
> - An upload row can carry `seen`, the changes its check gave. A row that would now change something else is held back.
> - Uploads, edits and merges all take the advisory lock `mark_students`. When Task 5 replaces `mark_student_merge`, it must take it too and keep moving the email, centre and papers count.
> - Until Task 8 adds `marks` to the Page access form, an admin whose Student details page is off can still read names and IDs (not emails) through the API.

**Files:**
- Create: `supabase/migrations/20270114000093_student_details.sql`
- Test: `tests/db/student-details.test.ts`

**Interfaces:**
- Consumes: `public.has_page` (exact baseline from `20270110000089_al_results_without_two_step.sql`), `public.centres`, `public.profiles`, `public.write_activity`.
- Produces:
  - `has_page` updated to accept `'student_details'` and `'marks'` for members (both require `aal2`; existing `'al_results'` `aal1` rule preserved identically).
  - `mark_is_operator() returns boolean` = `public.has_page('student_details', true)`.
  - `mark_can_open() returns boolean` = `public.has_page('marks') or public.has_page('student_details')`.
  - `mark_students(id uuid primary key, student_no text null, full_name text, name_key text generated always as (...) stored, exam_year int, district text, centre_id uuid null references public.centres(id) on delete set null, papers_written int default 0, to_check boolean default false, created_by uuid, created_at timestamptz, updated_at timestamptz)`.
  - `mark_student_contacts(student_id uuid primary key references public.mark_students(id) on delete cascade, email text not null)`.
  - `mark_students_import(p_rows jsonb, p_save boolean) returns table(row_no int, outcome text, student_id uuid, changes jsonb)`.
  - `mark_student_save(p_id uuid, p_no text, p_name text, p_email text, p_year int, p_district text, p_centre uuid default null) returns uuid`.
  - `mark_student_merge(p_from uuid, p_into uuid) returns void` (extended in Task 5 to move `mark_sheets` as well).
  - `mark_students_search(p_q text, p_year int, p_limit int default 20) returns table(id uuid, student_no text, full_name text, district text, exam_year int, centre_id uuid, to_check boolean)`.

**SQL integrity rules:**
- `student_no` matches `^[0-9A-Z][0-9A-Z/-]{0,29}$`, unique where not null. `email` stored trimmed lowercase and unique. `exam_year` between `2020` and `2040`.
- `name_key` generated expression uses Postgres escape-string regex so Sinhala Unicode letters survive:
  `btrim(regexp_replace(lower(normalize(full_name, NFKC)), E'[^a-z\\u0D80-\\u0DFF ]+', ' ', 'g'))` with collapsed spaces (`regexp_replace(..., ' +', ' ', 'g')`), matching `nameKey()` in Task 3 character-for-character. `normalize` comes first, because two names in the real file are typed in mathematical letters and would otherwise become an empty key. `full_name` keeps what was typed.
- RLS: `mark_students` selectable with `mark_can_open()`; `mark_student_contacts` selectable ONLY with `mark_is_operator()`. Zero direct insert/update/delete grants to `authenticated` or `anon`.
- `mark_students_import`: set-based (`jsonb_to_recordset` + joins, max 1,000 rows per call). Matches by lowercase email first, then by `student_no` when the saved student has no email. Outcomes: `'new'`, `'updated'`, `'same'`, `'look'`. `'look'` covers: ID owned by a different email, duplicate ID/email within the same batch, or saved ID differing from incoming ID — `'look'` rows are never saved. Empty cells never overwrite non-empty saved values. When an official row matches a `to_check = true` walk-in student by ID, it attaches their email in `mark_student_contacts` and flips `to_check = false`. `p_save = false` performs the exact same classification with zero writes. Saving writes one `activity_log` row (`student_details.imported`).

- [ ] **Step 1: Write failing DB tests** in `tests/db/student-details.test.ts` with `aal2` actors `operator` (`student_details: edit`), `marker` (`marks: edit`), `viewer` (`marks: view`), `outsider` (no access):
  - Only `operator` can call `mark_students_import`, `mark_student_save`, `mark_student_merge` (others get `42501`).
  - Dry-run preview (`p_save = false`) reports `new` and writes 0 rows; save (`p_save = true`) writes once; repeat save reports `same`.
  - Empty incoming `student_no` or `district` preserves saved values; null saved ID filled in later reports `updated` with `changes.student_no = [null, "990002"]`.
  - Changed ID or ID collision across two emails returns `look` and writes nothing.
  - Walk-in student (`to_check = true`, `student_no = '990010'`, no email) matched by later official import attaches email and clears `to_check = false`.
  - A name typed in mathematical letters (`𝐍𝐚𝐝𝐞𝐞 𝐄𝐱𝐚𝐦𝐩𝐥𝐞`) gets the key `nadee example`, and is found by `mark_students_search('nadee')`.
  - Sinhala-script student name preserves Sinhala characters in `name_key` (not stripped to empty string).
  - `marker` reads `mark_students` (including `centre_id`) and reads 0 rows from `mark_student_contacts`.
  - Direct `insert`/`update`/`delete` on both tables fails with `42501` even for `operator`.
  - `aal1` session sees 0 rows even for `operator`.
  - Re-running the entire migration SQL a second time succeeds cleanly.
- [ ] **Step 2: Run** `LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 PG_BIN=/opt/homebrew/bin npm run test:db -- student-details`. Expected: FAIL.
- [ ] **Step 3: Write `supabase/migrations/20270114000093_student_details.sql`.**
- [ ] **Step 4: Run `student-details.test.ts` and the full `test:db` suite** (verifying `has_page` didn't regress any older page). Expected: PASS.
- [ ] **Step 5: Commit** `Add the student details list to the database`.

---

### Task 2: Page access, sidebar navigation, activity category, and DB types

**Files:**
- Modify: `lib/auth/page-access.ts`, `lib/auth/navigation.ts`, `lib/notifications/activity.ts`, `lib/supabase/database.types.ts`
- Test: `tests/unit/page-access.test.ts`

**Interfaces:**
- `PageKey` gains `"student_details"` with `{ key: "student_details", title: "Student details", href: "/admin/student-details", forMembers: true }` (requires two-step login; `"marks"` is added in Task 8 once `/admin/marks` exists).
- `NAV_FOLDERS` gains `Marking: ClipboardPenLineIcon` under section `"Manage"`, holding Student details (`ContactRoundIcon`, keywords `students id email upload details operator list roster`).
- `activity.ts` gains category `marking: { label: "Marking", prefixes: ["marks.", "student_details."] }`.

- [ ] **Step 1: Add failing unit tests** in `tests/unit/page-access.test.ts` verifying member `{ student_details: "edit" }` resolves `"edit"`, missing resolves `"none"`, key appears in `editablePages` for members, and `pageNeedsTwoStep` is `true`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/page-access.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement changes** across `page-access.ts`, `navigation.ts`, `activity.ts`, and `database.types.ts`.
- [ ] **Step 4: Run** `npx vitest run tests/unit/page-access.test.ts` and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `Let members be given the Student details page`.

---

### Task 3: Name matching engine and Student details workbook reader

**Files:**
- Create: `lib/marks/types.ts`, `lib/marks/names.ts`, `lib/marks/parse-details.ts`
- Test: `tests/unit/marks-names.test.ts`, `tests/unit/marks-parse-details.test.ts`

**Interfaces:**
- Consumes: `parseXlsx` (`lib/fees/xlsx.ts`), `parseCsv` (`lib/students/csv.ts`).
- Produces:
  - `nameKey(name: string): string` (`normalize("NFKC")`, lowercased, keeps `a-z` + `\u0D80-\u0DFF` + collapsed single spaces — identical to SQL `name_key`).
  - `nameRatio(a: string, b: string): number` (matching-blocks ratio `2 * matched / (a.length + b.length)` matching calibrated thresholds `0.60` / `0.75`).
  - `nameScore(a: string, b: string): number` = `max(nameRatio(a, b), 0.95 * mean_{w in words(a)} max_{v in words(b)} nameRatio(w, v))`.
  - `parseDetailsFile(fileName: string, buffer: ArrayBuffer): Promise<{ rows: DetailRow[]; years: { year: number; count: number; noId: number }[]; problems: string[] }>`.

- [ ] **Step 1: Write failing unit tests** covering:
  - `nameKey` whitespace, punctuation, initials (`"  L.Nadee   EXAMPLE "` → `"l nadee example"`), Sinhala script retention, and mathematical letters folding to plain ones (`nameKey("𝐍𝐚𝐝𝐞𝐞") === "nadee"`).
  - `nameRatio("abcd", "bcde") === 0.75`, reordered multi-word `nameScore ≥ 0.90`, unrelated names `< 0.75`.
  - Workbook parser: flexible column order/casing (`Student name, Email, Student index, Exam year, District, Papers written`), optional `Centre` column if ever added later, numeric ID (`990001.0` → `"990001"`), `"2027 A/L"` → `2027`, ignoring second `Summary` sheet, missing email/name flagged in `problems` (`"Row 14 has no email"`), missing Email header returning `"This file has no Email column"`.
- [ ] **Step 2: Run** both test files. Expected: FAIL.
- [ ] **Step 3: Implement** `types.ts`, `names.ts`, and `parse-details.ts`.
- [ ] **Step 4: Run** both test files. Expected: PASS.
- [ ] **Step 5: Commit** `Read the student details file`.

---

### Task 4: The Student details page & Phase 1 UI primitives

**Files:**
- Create:
  - `app/(app)/admin/student-details/page.tsx`, `app/(app)/admin/student-details/loading.tsx`
  - `lib/actions/student-details.ts`, `lib/marks/queries.ts`
  - `components/marks/index-boxes.tsx` (signature 6-box display; typing an ID uses Rare UI `OtpInput`)
  - `components/ui/{context-menu,hover-card,radio-group,spinner,accordion,native-select}.tsx` *(shadcn/ui)*
  - `components/rare-ui/{folder-component,otp-input}.tsx` *(Rare UI — empty page folder that opens on drag; six-box ID entry)*
  - `components/aceternity/multi-step-loader.tsx` *(Aceternity UI — stages of the multi-request check and save, shown only after 400 ms)*
  - `components/beautiful-ui/{diff-table,approval-card,recommendation-card}.tsx` *(Beautiful UI — Step 3 diff; choices; To check suggestions with a closeness meter)*
  - `components/rare-ui/pill-switcher.tsx` *(Rare UI `ModelPicker` adapted — year/centre pill switcher)*
  - `components/magicui/striped-pattern.tsx` *(Magic UI — hatching that means `no ID yet` or `no mark yet`)*
  - `components/21st/filter-bar.tsx` *(21st.dev Origin UI — segmented status filter bar with muted zero counts)*
  - `components/student-details/{workspace,cohort-strip,upload-dialog,change-table,student-dialog,merge-dialog,to-check-matches,empty-folder}.tsx`
- Modify: `lib/core/validation.ts`, `tests/unit/class-desk-unslop.test.ts`, `tests/unit/action-errors.test.ts`, `tests/unit/glass-surfaces.test.ts`
- Test: `tests/unit/student-details-actions.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3, `allRows` from `@/lib/supabase/all-rows`, `StepSheet`, `Inspector`, `FileUpload`, `StatefulButton`, `Stepper`, `@animate-ui/react` (`CopyButton`, `AutoHeight`, `Highlight`, `Checkbox`, `ScrollFade`).
- Produces:
  - `getDetailsPage(supabase, { q, year, filter, centreId, page })` (50 rows/page, plus cohort summary counts per year & `toCheckCount`).
  - `importDetailsAction({ rows, save })`, `saveStudentAction`, `mergeStudentsAction` — all require `{ page: "student_details", edit: true }` and Zod validation (max 1,000 rows per import call).
  - `IndexBoxes({ no, size, editable, onChange })` — accessible (`aria-label="Student ID 990001"` / `"No student ID"`), joined hairline squares in `Geist Mono` `tabular-nums`, 6 empty dashed boxes when `no` is null.

**UX & Unslop rules:**
- **Cohort Health Strip (`cohort-strip.tsx`):** One horizontal stacked proportion strip above the toolbar showing year counts + `No ID` totals + clickable `To check` queue count (replacing the old generic 4-card template!).
- **Sticky `glass-bar` toolbar:** Search (`/` shortcut), `PillSwitcher` for exam year and centre, `FilterBar` (`All | No ID | To check`). Solid list rows underneath (`glass-surfaces.test.ts` asserts zero glass on rows!).
- **Upload dialog (`StepSheet`):** 3 steps via React Bits `Stepper` (1. File via `FileUpload` / drag onto the empty-page `FolderComponent`; 2. Years checkboxes defaulting `2027 A/L` + `2026 A/L` on, `2025 A/L` off; 3. Changes dry-run in 500-row chunks with Aceternity `MultiStepLoader` → an `Accordion` of Beautiful UI `DiffTable` for Updated, New list, Needs-a-look list, Unchanged count, and resumable partial-chunk retry if a chunk fails).
- **Student Dossier Inspector (`glass-panel` on ≥ 1280px, drawer on mobile):** `IndexBoxes` + Animate UI `CopyButton` for ID & (Operator-only) email, district, remembered centre, papers written, slot reserved for Phase 4's `SeriesMatrix` & `StudentProgress`, and **when `to_check = true`**: `ToCheckMatches` renders the best three candidates as Beautiful UI `RecommendationCard`s with a closeness meter. Merging shows both students side by side, names which one stays, and is confirmed with a button that says `Merge into {name}`.
- **URL-backed filters & calm search:** Year, filter, centre, and page live in URL params; search debounces 200 ms and keeps existing rows visible (no flash) while fetching.

- [ ] **Step 1: Write failing tests** in `tests/unit/student-details-actions.test.ts` (mocked `getActionContext`: denied without access, > 1,000 rows rejected, DB error surfaced cleanly, success returns row outcomes). Register all new UI folders in `class-desk-unslop.test.ts`, `action-errors.test.ts`, and `glass-surfaces.test.ts`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/student-details-actions.test.ts`. Expected: FAIL.
- [ ] **Step 3: Build** queries, server actions, shared UI primitives (each verified against unslop & reduced-motion), the Student details page + shape-matched `loading.tsx`. On phones, year and centre use `NativeSelect`.
- [ ] **Step 4: Run** `npm test`, `npm run typecheck`, `npx eslint .`. Expected: PASS.
- [ ] **Step 5: Browser verification (POSTs blocked):** Light & dark modes at `1440px` and `390px`, keyboard-only navigation, `prefers-reduced-motion` and `prefers-reduced-transparency`. Dry-run parse of real `RFP-student-Details-2026-12-12.xlsx` reaches Step 3 cleanly with 557 (`2027 A/L`) and 2,777 (`2026 A/L`) rows, zero console errors, `CLS = 0`.
- [ ] **Step 6: Commit** `Add the Student details page`.
- [ ] **Step 7: Phase 1 handover:** Owner applies migration `093` in Supabase SQL Editor. Verify read-only: RLS active on both tables, `anon` has zero execute privileges, `has_page` retains all legacy pages. Run one owner-approved live roster upload.

---

# Phase 2: Marks desk (`feature/marks-desk`)

### Task 5: Database schema, concurrency, role-aware team & assignment RPCs

**Files:**
- Create: `supabase/migrations/20270115000094_marks_desk.sql`
- Test: `tests/db/marks-desk.test.ts`

**Interfaces:**
- Produces tables:
  - `mark_exams(exam_id uuid primary key references public.exams(id) on delete restrict, pass_percent numeric(5,2) default 35, grades jsonb, state text check (state in ('open','locked')), opened_by uuid, opened_at timestamptz, locked_by uuid, locked_at timestamptz, updated_at timestamptz not null default now())`.
  - `mark_sheets(id uuid primary key, exam_id uuid references public.mark_exams(exam_id) on delete cascade, student_id uuid references public.mark_students(id) on delete restrict, centre_id uuid null references public.centres(id) on delete set null, remarks text default '' check (char_length(remarks) <= 300), added_by uuid, created_at timestamptz, updated_at timestamptz, unique (exam_id, student_id))`.
  - `mark_entries(sheet_id uuid references public.mark_sheets(id) on delete cascade, part_id uuid references public.exam_parts(id) on delete restrict, status text check (status in ('waiting','marked','missing')), marks numeric(6,2), assigned_to uuid null references public.profiles(id) on delete set null, assigned_by uuid null references public.profiles(id) on delete set null, assigned_at timestamptz, marked_by uuid null references public.profiles(id) on delete set null, marked_at timestamptz, version int not null default 0, updated_at timestamptz not null default now(), primary key (sheet_id, part_id), check ((status = 'marked') = (marks is not null)))`.
  - `mark_paper_counts(exam_id uuid references public.mark_exams(exam_id) on delete cascade, centre_id uuid references public.centres(id) on delete cascade, part_id uuid references public.exam_parts(id) on delete cascade, received int not null check (received between 0 and 5000), set_by uuid, updated_at timestamptz not null default now(), primary key (exam_id, centre_id, part_id))`.
  - `mark_entry_log(id bigint generated always as identity primary key, sheet_id uuid, part_id uuid, old_status text, old_marks numeric(6,2), new_status text, new_marks numeric(6,2), changed_by uuid, changed_at timestamptz default now())`.
- Produces triggers & functions:
  - **Dedicated guard trigger (never clobbers migration 050):** `public.guard_mark_exam_part_max()` + trigger `exam_parts_guard_mark_max` (`before update of max_marks on public.exam_parts`) refusing lowering `max_marks` below any recorded `mark_entries.marks`.
  - `mark_entries_audit_log` trigger inserting into `mark_entry_log` whenever `status` or `marks` actually changes.
  - `mark_can_enter(p_user uuid) returns boolean` (internal helper).
  - `mark_team() returns table(id uuid, full_name text, avatar_url text, role_names text[], marking_role boolean, can_edit boolean, days_off jsonb)` — joins `profiles`, `member_roles`, and `roles` so every member's PA ICT system roles (`Paper Marking Admin`, etc.) are exposed cleanly without exposing unrelated admin tables. `days_off` is `[{"from","to"}]` for the next 14 days from `member_days_off`, without the private note, and `[]` unless the caller is an Operator.
  - `mark_exam_open(p_exam uuid, p_pass numeric, p_grades jsonb, p_parts jsonb) returns void` (updates confirmed `exam_parts.max_marks` inside `security definer`, firing BOTH `exam_parts_guard_max` and `exam_parts_guard_mark_max`).
  - `mark_exam_lock(p_exam uuid, p_locked boolean) returns void` (locking raises P0001 `12 papers are still waiting` while any part is Waiting; unlocking has no such check; writes `activity_log` on lock & unlock).
  - `mark_sheets_add(p_exam uuid, p_students uuid[], p_centre uuid) returns int`.
  - `mark_save(p_exam uuid, p_rows jsonb) returns table(student_id uuid, part_id uuid, sheet_id uuid, status text, marks numeric, version int, result text, reason text, by_name text)`.
  - `mark_student_add(p_exam uuid, p_name text, p_no text, p_centre uuid) returns uuid` (walk-in student: `to_check = true`, attaches `centre_id`, returns existing student if `p_no` already exists).
  - `mark_sheet_set(p_sheet uuid, p_centre uuid, p_remarks text) returns void`.
  - `mark_sheet_remove(p_sheet uuid) returns void`: allowed for an Operator, or the marker who added the student. Refused with P0001 `This student already has marks` unless every part is Waiting, and on a locked exam.
  - `mark_count_set(p_exam uuid, p_centre uuid, p_part uuid, p_received int) returns void` (Operators; `null` removes the count).
  - `mark_changes(p_exam uuid, p_since timestamptz) returns jsonb` (stable, `mark_can_open()`): `{ now, state, pass_percent, grades, sheets, entries, counts, sheets_key }`, holding every row whose `updated_at` is after `p_since - interval '5 seconds'`. `sheets_key` is `md5` over the ordered sheet ids, so added, removed or merged students are noticed.
  - `mark_assign(p_exam uuid, p_part uuid, p_students uuid[], p_user uuid) returns int` (supports assigning to `p_user`, re-assigning Waiting entries, or unassigning when `p_user is null`; sets `assigned_by`/`assigned_at`; sends deduped notification when assigning).
  - `mark_share(p_exam uuid, p_parts uuid[], p_users uuid[], p_centre uuid default null, p_counts int[] default null) returns table(user_id uuid, given int)` (takes **students** for whom every part in `p_parts` is Waiting and unassigned, a missing entry row counting as Waiting, filtered by optional `p_centre`; orders by `student_no nulls last, full_name`; splits the students into contiguous blocks via `ntile` or explicit `p_counts`; gives one member all of `p_parts` for each student in their block; notifies each member once via `public.notify`).
  - Upgraded `mark_student_merge(p_from uuid, p_into uuid)` transferring `mark_sheets` and refusing with P0001 naming the exam if both students already hold sheets on the same exam.

**SQL rules:**
- `mark_save` (max 200 rows/call): creates `mark_sheets` row if absent; if `mark_students.centre_id is null` and `centre_id` is provided, sets remembered `mark_students.centre_id`; inserts default `mark_entries` row (`on conflict do nothing`) then locks with `select … for update` before checking `assigned_to` and `version`:
  - Each row is answered by itself. A bad row returns `refused` with a `reason` and writes nothing, and the rest continue. Only a malformed call (not a JSON array, more than 200 rows, no access) raises.
  - `not_yours`: caller is a marker (not Operator) and `assigned_to` belongs to someone else.
  - Idempotent `saved`: stored `status` and `marks` already equal incoming values (no version bump, no duplicate log row).
  - `clash`: `version` differs and value differs — returns stored status/marks/version + `by_name`, writes nothing.
  - `saved`: writes values, bumps `version + 1`, sets `marked_by`/`marked_at`, auto-claims `assigned_to` if null.
- `refused` reasons, worded for the marker: `RFP 07 is locked`, `The full marks are 50`, `This part is not in RFP 07`, `A paper they did not write cannot have a mark`, `This student is no longer in the list`. `mark_assign`, `mark_share`, `mark_sheets_add`, `mark_sheet_set` and `mark_sheet_remove` still raise P0001 on a locked exam.
- `updated_at` on `mark_sheets` and `mark_entries` changes on every change, assignments, centres and remarks included, so `mark_changes` misses nothing. `mark_exams.updated_at` changes on open, lock and unlock.

- [ ] **Step 1: Write failing DB tests** in `tests/db/marks-desk.test.ts` covering these scenarios:
  - First mark creates sheet, auto-claims `assigned_to`, sets remembered `mark_students.centre_id` when null (without overwriting non-null centre).
  - Duplicate identical send is idempotent (version stays `1`, `mark_entry_log` has `1` row).
  - Marker B gets `not_yours` on Marker A's entry; Operator overrides cleanly (`version = 2`).
  - Stale version with different mark returns `clash` + `by_name` and writes nothing.
  - Mixed batch `[not_yours, refused (51 of 50), saved]` answers each row and stores only the last.
  - On a locked exam, two marks come back `refused` with `RFP 07 is locked`, and nothing raises.
  - `status = 'missing'` with a mark, over `max_marks`, and another exam's `part_id` are each `refused` with their reason.
  - Locking is refused while a paper is Waiting, and works once the rest are set to `missing`.
  - Unlocking lets the same marks save (lock and unlock are both in `activity_log`).
  - `mark_share` splits 7 Waiting entries across 3 members in contiguous ID blocks (`3, 2, 2`), honours optional `p_centre` and optional `p_counts`, leaves already-marked entries untouched, and emits `marks.given` notifications.
  - `mark_share` with MCQ and Essay together gives both parts of every student to the same member, and leaves out a student with one part already marked.
  - `mark_team()` gives a day off to an Operator who has no other page access, and `[]` to a marker. The note is never returned.
  - `mark_sheet_remove` removes an unmarked student, refuses one with a mark or a `missing` part, and refuses a marker who did not add them.
  - `mark_changes` returns a changed mark, a new centre, a new assignment, a paper count and the locked state; a removed student changes `sheets_key`; a row saved 3 seconds before `p_since` is still returned.
  - `mark_count_set` works for an Operator and gives `42501` for a marker.
  - `mark_assign` assigns, re-assigns Waiting entries, and unassigns (`p_user = null`).
  - `mark_team()` returns member `role_names` and sorts `marking_role = true` first.
  - Only Operator can open, lock, add sheets, assign, and share (`42501` for markers).
  - Lowering `exam_parts.max_marks` below recorded `mark_entries.marks` raises `P0001` via `exam_parts_guard_mark_max` (and existing `exam_parts_guard_max` still protects `concession_part_marks`).
  - Deleting an `exam_parts` row with `mark_entries` fails (`23503`).
  - `mark_student_merge` moves `mark_sheets` cleanly and refuses with exam name when both students share an exam.
  - `mark_student_add` creates `to_check = true` walk-in student and deduplicates on existing ID; viewer is read-only; outsider reads 0 rows.
- [ ] **Step 2: Run** `LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 PG_BIN=/opt/homebrew/bin npm run test:db -- marks-desk`. Expected: FAIL.
- [ ] **Step 3: Write `supabase/migrations/20270115000094_marks_desk.sql`.**
- [ ] **Step 4: Run `marks-desk.test.ts` and full `test:db`.** Expected: PASS.
- [ ] **Step 5: Commit** `Add marking to the database`.

---

### Task 6: Scoring, competition ranking, and sub-10ms in-memory search

**Files:**
- Create: `lib/marks/score.ts`, `lib/marks/search.ts`
- Test: `tests/unit/marks-score.test.ts`, `tests/unit/marks-search.test.ts`

**Interfaces:**
- `DEFAULT_GRADES: GradeStep[]` (`A: 75, B: 65, C: 55, S: 35, F: 0`), `DEFAULT_PASS = 35`, `DEFAULT_MAX = { mcq: 50, essay: 50 }`.
- `scoreRow(row: SheetRow, config: ExamConfig)` → `{ state: "waiting" | "partial" | "complete" | "absent"; wrote: "full" | "mcq" | "essay" | null; total: number | null; max: number; percent: number | null; grade: string | null; pass: boolean | null }`. `total` is the sum of the real marks. `max` is always the full marks of all parts (100), also for a student who wrote one paper. `percent = total / max * 100`, so one paper is never scaled up. `partial` means one paper marked and the other still Waiting.
- `rankRows(rows, config)` → `{ overall: Map<string, number>; byCentre: Map<string, number> }` (competition ranking `1, 2, 2, 4` among `complete` rows only).
- `summarise(rows, config)` → `{ students, complete, partial, waiting, absent, pass, fail, passRate, highest, lowest, average, median, grades }`.
- `buildIndex(students: StudentLite[]): SearchIndex`, `searchStudents(index, q: string, limit = 8): StudentLite[]` (ranked: exact ID → ID suffix → ID prefix → all words prefix-match name words → all words substring-match name).

- [ ] **Step 1: Write failing unit tests** covering MCQ 30 with Essay Waiting = `partial` (grade and pass `null`), MCQ 30 with Essay `missing` = complete, `total 30`, `max 100`, `F`, fail, `wrote "mcq"`, Essay 42 alone = `S`, pass, `wrote "essay"`, 30 + 21.75 = 51.75, `S`, pass, `wrote "full"`, all-`missing` = `absent`, a full paper and a one-paper student with the same total sharing a rank, grade boundary edges (`75` A and `74.99` B, `65` B and `64.99` C, `55` C and `54.99` S, `35` S and `34.99` F), overall + per-centre tied ranks, zero-complete summary returning `null` (zero `NaN`), ID-suffix search (`"0001"` → `990001`), duplicate names returning all matches with centre/district, and benchmark asserting 3,000-student query completes in `< 10 ms`.
- [ ] **Step 2: Run** both tests. Expected: FAIL.
- [ ] **Step 3: Implement** `score.ts` and `search.ts`.
- [ ] **Step 4: Run** both tests. Expected: PASS.
- [ ] **Step 5: Commit** `Work out totals, grades and ranks`.

---

### Task 7: Offline-resilient save queue (`outbox`)

**Files:**
- Create: `lib/marks/outbox.ts`, `lib/marks/before-sign-out.ts`, `components/marks/use-outbox.ts`
- Modify: the sign-out control in `components/app-sidebar.tsx`
- Test: `tests/unit/marks-outbox.test.ts`

**Interfaces:**
- `type Outbox = { waiting; sending; clashes; refused }`, each keyed `studentId:partId`. `refused` holds the edit and its reason.
- Pure reducers: `queue(box, edit)`, `take(box, limit = 200)`, `settle(box, results: SaveResult[])`, `fail(box)`, `resolve(box, key, keep: "mine" | "theirs")`, `retry(box, key)`, `discard(box, key)`.
- Hook `useOutbox(examId, userId, onSaved)` → `{ add, statusOf(studentId, partId): "idle" | "saving" | "saved" | "offline" | "clash" | "refused", syncState: "synced" | "saving" | "offline" | "clash" | "refused", unsent: number, clashes, refused, resolve, retry, discard, flush(): Promise<number> }`. `flush` sends now and returns how many are still unsent.

**Behaviour:**
- Coalesces rapid edits to the same `(studentId, partId)`. Edits arriving while a batch is in-flight stay queued and inherit the returned server `version` upon settle.
- Flushes 400 ms after last edit, strictly one RPC in flight at a time. Network failures back off `2s → 4s → 8s → 16s → 30s`, flushing immediately on `window.online` and `document.visibilitychange`.
- Persists unsent edits in `localStorage` under `marks:{userId}:{examId}` (IDs, part IDs, numbers, versions only — zero names/emails; key removed when empty; corrupt JSON resets safely).
- Attaches `beforeunload` warning only while `unsent > 0`.
- A `refused` edit never goes back into `waiting` by itself, so one bad mark cannot hold up the rest. It is kept in `localStorage` until **Try again** or **Remove**.
- **Signing out:** the desk registers `flush` with a small `lib/marks/before-sign-out.ts` hook that the sign-out menu awaits for at most 3 seconds. With marks still unsent it asks: `3 marks are not sent yet`, **Stay signed in** or **Sign out, keep them on this device**. Away from the desk, sign-out behaves as it does now.

- [ ] **Step 1: Write failing unit tests** for every state transition (coalesce waiting, edit-during-send version carry, failed batch rollback preserving newer edits, clash extraction, `resolve("mine")` re-queue with server version, `not_yours` drop + callback, a `refused` row leaving the other 199 to settle, `refused` surviving a reload, `retry` and `discard`, an exam locked while offline keeping every mark, malformed `localStorage` recovery).
- [ ] **Step 2: Run** test. Expected: FAIL.
- [ ] **Step 3: Implement** `outbox.ts` and `use-outbox.ts`.
- [ ] **Step 4: Run** test. Expected: PASS.
- [ ] **Step 5: Commit** `Keep marks safe when the connection drops`.

---

### Task 8: Marks desk shell, sticky liquid-glass command bar, and Open/Lock exam

**Files:**
- Create:
  - `app/(app)/admin/marks/page.tsx`, `app/(app)/admin/marks/loading.tsx`
  - `lib/actions/marks.ts`
  - `components/liquid-glass/liquid-lens-tabs.tsx` *(Liquid Glass UI optical lens view switcher built on `#liquid-rim` + `ToggleGroup`)*
  - `components/21st/sync-status.tsx` *(21st.dev Kibo UI `Status` live connectivity & queue pill)*
  - `components/rare-ui/checklist.tsx` *(Rare UI `TaskList` adapted for Open Exam pre-flight checklist)*
  - `components/liquid-glass/slide-to-confirm.tsx` *(used only to lock and unlock an exam; Enter and Space work too)*
  - `components/beautiful-ui/fine-tune-card.tsx` *(Beautiful UI — pass mark and grade steps)*
  - `components/aceternity/{sticky-banner,keyboard}.tsx` *(Aceternity UI — locked or offline line; shortcuts sheet)*
  - `components/marks/{workspace,top-bar,open-exam-dialog,lock-exam-dialog,shortcuts-sheet,needs-look-list}.tsx`
- Modify: `lib/marks/queries.ts`, `lib/core/validation.ts`, `lib/auth/page-access.ts`, `lib/auth/navigation.ts`
- Test: `tests/unit/marks-actions.test.ts`, `tests/unit/page-access.test.ts`

**Interfaces:**
- `PageKey` gains `"marks"`: `{ key: "marks", title: "Marks desk", href: "/admin/marks", forMembers: true }` (requires `aal2`, placed first inside the `Marking` sidebar folder).
- `getDesk(supabase, examId)` loads `config`, `rows` (paged via `allRows`), exam-year `students` (paged via `allRows`), `team` (`mark_team()`, days off included), `centres`, and `counts`.
- `getChangesAction(examId, since)` calls `mark_changes` every 15 seconds while the tab is visible and passes back the returned `now` as the next `since`. It merges marks, assignments, centres, remarks, counts and the open or locked state, and skips any key in the local `outbox`. When `sheets_key` changes, the desk reloads `getDesk` in the background and swaps the rows without moving the cursor.
- Actions: `openExamAction`, `lockExamAction`, `saveMarksAction`, `setSheetAction`, `findStudentsAction`, `addStudentAction`.
- Server reads `marks_exam`, `marks_view`, `marks_centre`, `marks_part` cookies so initial SSR matches user's last state (`CLS = 0`).

**Behaviour:**
- **Sticky `glass-bar` top bar:** Rare UI `PillSwitcher` for exam selection + open/locked badge, `SlidingNumber` counters (`MCQ 41 / 72 · Essay 12 / 72`), 21st.dev `SyncStatus` pill, Liquid Glass `LiquidLensTabs` (`Mark | All | Results | Team`), and Operator `MoreMenu`.
- **`StickyBanner`:** one line under the top bar: `RFP 07 is locked, marks are read only`, or after 10 seconds offline `No connection, 4 marks are waiting on this device`.
- **Needs a look:** the sync pill opens a list of clashes and refused marks. Opening it is always the person's choice.
- **Shortcuts sheet:** `?` as the first character of an empty search, or the `···` menu, opens Aceternity `Keyboard` with the working keys lit and named.
- **On phones** the four views sit in Animate UI `BottomNavigation`; `LiquidLensTabs` shows from 768px. The keyboard dock replaces it while a mark box has focus, so the two never stack.
- **Open exam dialog (`StepSheet`):** Editable `max_marks` per part, starting at 50 and 50 even when the exam still says 100, `FineTuneCard` for pass mark % and grade steps (starts on the A/L standard: A 75, B 65, C 55, S 35, F, pass 35; once marks exist it shows how many students would pass), and Rare UI `Checklist` confirming full marks before opening.
- **Before locking:** the dialog lists students with one paper marked and the other Waiting, such as `37 students have one paper marked`, and offers **Set the other paper to Did not write** for all or for the ticked ones (saved through `mark_save`). Students with both papers Waiting are listed apart, to be set to Did not write or taken off the exam. `mark_exam_lock` raises P0001 `12 papers are still waiting` while any part is Waiting, a missing entry row counting as Waiting.
- **Lock / Unlock exam dialog:** Uses Liquid Glass `SlideToConfirm` so Operators never lock/unlock an active exam by misclick.

- [ ] **Step 1: Write failing action & page-access tests** (unauthorized rejected, viewer cannot save, marker cannot open/lock, > 200 rows rejected, `{ marks: "edit" }` grants `marks` only and not `student_details`).
- [ ] **Step 2: Run** tests. Expected: FAIL.
- [ ] **Step 3: Implement** page, loading skeleton, actions, queries, and shell components.
- [ ] **Step 4: Run** `npm test` and `npm run typecheck`. Verify `CLS = 0` on load. Expected: PASS.
- [ ] **Step 5: Commit** `Open an exam on the Marks desk`.

---

### Task 9: The Mark view (fast keyboard-first Answer Slip)

**Files:**
- Create:
  - `lib/marks/mark-flow.ts`
  - `components/reactbits/status-mark.tsx` *(React Bits — morphing idle/saving/saved/offline/clash glyph)*
  - `components/21st/suffix-number-input.tsx` *(21st.dev Origin UI — decimal mark input with `/ 50` suffix & range check)*
  - `components/rare-ui/delete-button.tsx` *(Rare UI — asks again in place, for clearing a mark and taking an unmarked student off the exam)*
  - `components/reactbits/{rubber-segment,flip-card}.tsx` *(React Bits — `MCQ / Essay / Both` switch; turning the slip over)*
  - `components/aceternity/timeline.tsx` *(Aceternity UI — mark history on the back of the slip)*
  - `components/marks/{slip-back,pile-done}.tsx`
  - `components/marks/{mark-view,student-search,answer-slip,just-marked,clash-dialog}.tsx`
- Test: `tests/unit/marks-flow.test.ts`

**Interfaces:**
- `parseMark(text: string, max: number)` → `{ ok: true; marks: number } | { ok: false; reason: string }`.
- `nextStep(at: "search" | string, parts: string[], marking: string[])` → `"search" | string`.
- `searchCommand(text: string)` → `"centre" | "shortcuts" | null`: `"@"` and `"?"` alone, else `null`.

**Behaviour:**
- **Zero-mouse keyboard loop:** Search (`Command` + Animate UI `Highlight` + `Kbd` hints) shows `IndexBoxes`, name, district, remembered centre, and existing marks. `Enter` selects top result and jumps directly to the first active marking part (chosen once via `MCQ | Essay | Both`). `Enter` on the last part queues save, clears the slip, and returns focus to Search on the same frame — the 220 ms slip exit runs non-blocking into the React Bits `AnimatedList` "Just marked" pile on the right (capped at 8 items, click any to reopen).
- **Sticky Centre Pill** (`PillSwitcher`): remembers Online or physical hall (`marks_centre` cookie) across consecutive papers. `@` as the first character of an empty search opens it. The pill decides the centre of a new sheet; a different remembered centre only shows `Usually Online`.
- **Safety:** Re-opening an already-marked student clearly displays the existing mark and who marked it; parts assigned to another marker show a calm read-only `"Assigned to {name}"` notice for markers; `N` in an empty box marks `Did not write`; `↑` in empty search reopens the last student; `Esc` clears without saving; Remarks open smoothly inside Animate UI `AutoHeight`; slip total & % roll cleanly with React Bits `Counter`; a clash shows in the sync pill and never takes the cursor; opened, it uses Beautiful UI `ApprovalCard` with **Keep mine** and **Keep theirs**, chosen with arrow keys and Enter or a click. The card's number hotkeys are removed.
- **History on the back:** `Turn over` flips the slip (`FlipCard`) to a `Timeline` of every change: old mark, new mark, who, when. Esc turns it back. Under Reduce motion it swaps without turning.
- **Pile done:** when the marker's last waiting paper is saved, `PileDone` shows how many were marked, how long it took, the paper count for the centre and, from Phase 4, `Log my marking`. Typing in the search closes it.
- **Removing a mistake:** a student with no marks can be taken off the exam with `DeleteButton`, by an Operator or by the marker who added them.
- **Walk-in students:** `"Add as new student (To check)"` footer action in search creates the student inline (`addStudentAction`) without leaving the desk.
- **390px phone ergonomics:** Single-column Answer Slip, `48px` height `inputMode="decimal"` fields, floating `glass-bar` bottom dock (`Did not write` + `Save & next`).

- [ ] **Step 1: Write failing unit tests** in `tests/unit/marks-flow.test.ts` (`"30"`, `" 21.75 "`, `"21,5"` → `21.5`, `"51"` → `"The full marks are 50"`, `"21.755"` → `"Use up to two decimals"`, empty/`"-1"`/`"abc"` rejected, `nextStep` skipping inactive parts; `searchCommand("@")` is `"centre"`, `"?"` is `"shortcuts"`, and `"c"`, `"chandi"`, `"0001"` and `"a@"` are `null`).
- [ ] **Step 2: Run** test. Expected: FAIL.
- [ ] **Step 3: Implement** `mark-flow.ts` and all Mark view components.
- [ ] **Step 4: Run** tests. Expected: PASS.
- [ ] **Step 5: Browser verification (mocked POSTs):** Mark 5 papers keyboard-only; toggle offline for 3 papers then reconnect and confirm single-shot flush; trigger a clash while typing the next ID and confirm the cursor stays, the digits `1` and `2` reach the search box, then resolve it with Enter; send one mark over the maximum with two good ones and confirm only that one needs a look; verify `390px` zero sideways scroll and `aria-live="polite"` `"Saved"` announcement.
- [ ] **Step 6: Commit** `Mark a pile of papers without the mouse`.

---

### Task 10: All students view (spreadsheet grid, Excel paste, bulk selection dock)

**Files:**
- Create:
  - `lib/marks/paste.ts`
  - `components/21st/selection-dock.tsx` *(21st.dev floating `glass-pill` bulk action bar)*
  - `components/reactbits/swipe-row.tsx` *(React Bits — phone rows; hugeicons become lucide)*
  - `components/marks/{marks-grid,grid-row,assign-dialog}.tsx`
- Test: `tests/unit/marks-paste.test.ts`, `tests/unit/marks-grid.test.ts`

**Interfaces:**
- `parsePaste(text: string, max: number)` → `{ values: (number | null)[]; bad: number[] }`.
- `filterRows(rows, { filter: "all" | "mine" | "waiting" | "partial" | "done" | "missing" | "check", centreId, q, me, config })`.

**Behaviour:**
- **Solid high-speed grid (`GridRow` wrapped in `React.memo`):** Typing updates only the edited row; above `WINDOW_ROW_LIMIT` (150 rows) uses `content-visibility: auto` with `contain-intrinsic-size: auto 44px`; layout transitions disabled above `LAYOUT_ROW_LIMIT` (50 rows). Zero glass utilities on rows.
- **Excel muscle memory:** Arrow keys, `Enter`, `Tab`, `Esc` revert, and multi-row column paste showing confirmation dialog (`"Fill 24 marks starting at row 5?"` listing any invalid lines before queueing).
- **Per-student role assignment & history:** Row `ContextMenu` (right-click + touch `···` button) offers `Assign MCQ / Essay / Full`, `Change centre`, `Remark`, `Did not write`, and `Edit history` (opens Inspector showing immutable `mark_entry_log`).
- **Multi-select `SelectionDock`:** Selecting ≥ 1 rows floats a `glass-pill` dock at the bottom with `Give to`, `Set centre`, and `Did not write`. Each shows a stacked glass message with **Undo** for 8 seconds. Undo goes through the same save, so it never overwrites a newer change by someone else. Rows are picked with Animate UI `Checkbox`.
- **390px phone mode:** Grid adapts cleanly to compact tappable cards (zero horizontal table scroll); tapping opens the Answer Slip. `SwipeRow` offers Did not write and Give to; both are also in the `···` menu, so nothing needs a swipe. The filter chips scroll inside `ScrollFade`.

- [ ] **Step 1: Write failing unit tests** for `parsePaste` (`\r\n`, trailing newline, blanks, out-of-range/non-numeric row numbers) and every `filterRows` predicate (`mine` includes assigned-to-me or marked-by-me).
- [ ] **Step 2: Run** tests. Expected: FAIL.
- [ ] **Step 3: Implement** `paste.ts`, `selection-dock.tsx`, `assign-dialog.tsx`, `grid-row.tsx`, and `marks-grid.tsx`.
- [ ] **Step 4: Run** tests and profile 400 invented students under Chrome 4× CPU throttle: keystroke-to-paint `< 50 ms`. Expected: PASS.
- [ ] **Step 5: Commit** `Add the list of all students to the Marks desk`.

---

### Task 11: Team view (role-aware assignment, days-off guard, Share out)

**Files:**
- Create:
  - `lib/marks/team.ts`
  - `components/beautiful-ui/task-rows.tsx` *(Beautiful UI — member workload rows)*
  - `components/magicui/circular-progress.tsx` *(Magic UI `AnimatedCircularProgressBar` — 40px completion ring)*
  - `components/21st/relative-time.tsx` *(Kibo UI — `Last mark 4 min ago`, refreshed once a minute)*
  - `components/marks/{team-view,share-dialog,add-sheets-dialog,paper-count}.tsx`
- Modify: `lib/actions/marks.ts`, `components/notifications/notification-item.tsx` (icon & copy for `marks.given`)
- Test: `tests/unit/marks-team.test.ts`

**Interfaces:**
- `teamProgress(rows, parts)` → `{ userId: string | null; partId: string; given: number; done: number; lastAt: string | null }[]`.
- `parseIdList(text: string, students: StudentLite[])` → `{ found: string[]; unknown: string[] }`.
- `splitCounts(total: number, memberCount: number, custom?: number[])` → preview counts.
- `countGap(rows, counts, parts)` → `{ centreId, partId, received, marked, gap }[]`; `marked` counts status Marked only, and a centre without a count is left out.
- Actions: `addSheetsAction`, `removeSheetAction`, `assignAction`, `shareAction`, `setCountAction`.

**Behaviour:**
- **Member progress rows (`TaskRows` + Animate UI `Highlight` & `PinnedList` + Magic UI `AnimatedCircularProgressBar`):** Sorted with `Paper Marking Admin` / marking roles first; each row displays member name, PA ICT **system role badges**, calm **`Day off`** indicator (from `mark_team()`) if away today/this week, MCQ & Essay assigned/done counts, last mark timestamp, and 40px circular progress gauge. Clicking a member opens the Inspector listing their assigned papers with one-click **Re-assign waiting papers**.
- **Paper count (`PaperCount`):** one row per centre and part: `40 received, 38 marked`, with the missing 2 as `StripedPattern`. More marked than received is shown too (`1 more than received`). Operators type the number in place; others read it.
- **Who is marking:** an Animate UI `AvatarGroup` above the rows.
- **Add students to exam (`AddSheetsDialog`):** Paste a list of Student IDs (comma/space/newline separated — unknown IDs listed explicitly, never silently dropped) OR select by remembered centre / batch year.
- **Share out (`ShareDialog`):** Pick part (`MCQ`, `Essay`, or `Both`), centre scope (`All centres`, `Online`, or a physical hall), members (role badges + current load + `Day off` indicators visible), and split mode (`Even` or `Custom counts`). Displays live preview (`"24, 24 and 23 papers, in Student ID order"`). With `Both`, it counts students, and says how many are left out because one part is already given or marked. The preview comes before `StatefulButton` commits, and Share out can be undone for 8 seconds. Members without `marks` access are excluded, with an admin link to `/admin/members`.

- [ ] **Step 1: Write failing unit tests** in `tests/unit/marks-team.test.ts` (per-member/per-part progress, unassigned count, ID-list parsing with commas/spaces/newlines + unknown IDs, even & custom split math, `countGap` for too few, too many and no count, and the students left out of a `Both` share).
- [ ] **Step 2: Run** test. Expected: FAIL.
- [ ] **Step 3: Implement** `team.ts`, actions, notification mapping, and Team UI components.
- [ ] **Step 4: Run** full verification gate (`typecheck`, `eslint`, `test`, `test:db`, `build`). Expected: PASS.
- [ ] **Step 5: Commit** `Share papers between markers`.
- [ ] **Step 6: Phase 2 handover:** Owner runs migration `094` and sets SE & Essay to 50 as the RFP series default in Batches & exams. Check both read-only. Verify read-only. Perform one owner-approved live marking smoke test with an invented student, then clean up.

---

# Phase 3: Offline Excel in and LMS CSV out (`feature/marks-excel`)

### Task 12: Offline filled marks workbook reader and deterministic matcher

**Files:**
- Create: `lib/marks/parse-marks.ts`, `lib/marks/match.ts`
- Test: `tests/unit/marks-parse-marks.test.ts`, `tests/unit/marks-match.test.ts`, `tests/unit/marks-real-file.test.ts`

**Interfaces:**
- `parseMarksFile(name, buffer)` → `{ rows: MarkFileRow[]; maxMcq: number | null; maxEssay: number | null; passPercent: number | null; problems: string[] }` supporting both `Full paper Template.xlsx` (Col C `EMAIL`) and `2027 RFP 04 Marks.xlsx` (Col C `Student ID` + Col K `E-Mail Address`).
- `matchRow(row, students, batchYear): Match`:
  - `ready` (ID or email matches AND `nameScore ≥ 0.60`),
  - `check` (ID & email disagree, unknown ID, or `nameScore < 0.60`),
  - `suggest` (no ID, exactly one batch-year student with identical `nameKey`),
  - `choose` (no ID, fuzzy candidates `≥ 0.75` or shared name),
  - `new` (no close match).
  - **Rule:** A name alone never yields `ready`.

- [ ] **Step 1: Write failing unit tests** for every rule plus workbook edge cases (Row 1 config, multiline `MCQ\n(/50)` header, formula columns ignored, empty numbered rows skipped, blank mark preserved as `null`).
- [ ] **Step 2: Add env-gated real-file check** (`MARKS_FILE` & `DETAILS_FILE`, skipped in CI, prints aggregate counts only — zero PII): asserts `rows.length === 72`, single-part count `37`, and `{ ready: 55, check: 2, suggest: 6, choose: 3, new: 6 }`. With blanks as `missing`, `scoreRow` over the same file gives grades `{ A: 5, B: 12, C: 8, S: 17, F: 30 }`, 42 passes, average 43.4 and median 37.0.
- [ ] **Step 3: Run** tests. Expected: FAIL.
- [ ] **Step 4: Implement** `parse-marks.ts` and `match.ts`, and verify against the Downloads workbooks locally. Expected: PASS.
- [ ] **Step 5: Commit** `Match a filled marks file to the student list`.

---

### Task 13: Four-step Excel Marks Import wizard

**Files:**
- Create:
  - `lib/marks/import-plan.ts`
  - `components/aceternity/tooltip-card.tsx` *(Aceternity UI — glass hover card explaining auto-match score/reason)*
  - `components/21st/choicebox.tsx` *(Kibo UI — large described choices)*
  - `components/marks/{import-dialog,match-list}.tsx`
- Modify: `lib/actions/marks.ts` (`matchFileAction`, Operators only — runs server-side because matching uses `mark_student_contacts.email`)
- Test: `tests/unit/marks-import-plan.test.ts`

**Behaviour:**
- 4 steps via React Bits `Stepper`: **1. File** (`FileUpload`) → **2. Match** (opens directly on rows needing attention; one-click `"Accept all 6 exact names"`; each row rendered as a Beautiful UI `ApprovalCard` with Animate UI `AutoHeight`, Aceternity `TooltipCard` match explanation, candidate `IndexBoxes` + district + centre + year, and duplicate-selection guard `"Already chosen for row 12"`) → **3. Check** (choose what blank marks mean with `Choicebox`, each choice showing how many rows it changes — starts on `Did not write`, because the owner confirmed that blanks in RFP 04 are one-paper students; `Not marked yet` is the other choice, map Remark tokens like `Universe` → Universe - Homagama / `Vidula` → Vidula - Horana / blank → Online while preserving real remarks, and resolve any differences against already-entered desk marks defaulting to keep desk value; refuses Save if workbook full marks disagree with exam's `max_marks`) → **4. Save** (batches 200 rows/call through `saveMarksAction`, with `MultiStepLoader` while several requests run. A row that comes back `refused` is listed with its reason, and the rest are saved).

- [ ] **Step 1: Write failing unit tests** in `tests/unit/marks-import-plan.test.ts` (blank-as-waiting vs blank-as-missing, unchanged skipped, desk conflicts gated until chosen, duplicate student selection blocked, undecided rows disable Save).
- [ ] **Step 2: Run** test. Expected: FAIL.
- [ ] **Step 3: Implement** `import-plan.ts`, `matchFileAction`, `tooltip-card.tsx`, `match-list.tsx`, and `import-dialog.tsx`.
- [ ] **Step 4: Run** tests and browser-verify with POSTs blocked against real `2027 RFP 04 Marks.xlsx` (55 ready, 17 needing review). Expected: PASS.
- [ ] **Step 5: Commit** `Bring filled marks files into the Marks desk`.

**Changed while building:** the marks of a file go through the same queue as typed marks (`desk.enter`), so a dropped connection, a clash and a refused mark behave as they do everywhere else. `matchFileAction` only looks up the emails and Student IDs of the file. Names are compared in the browser.

---

### Task 14: Export marks (LMS file and Excel file)

The owner gave the file the LMS accepts (`marks-sample.csv`). It replaces the earlier guess of `Student Email,Student Name,Marks,Notes`.

**Files:**
- Create: `lib/marks/export.ts`, `components/marks/export-dialog.tsx`, `supabase/migrations/20270116000095_marks_exported.sql`
- Modify: `lib/actions/marks.ts`, `lib/core/validation.ts`, `components/marks/top-bar.tsx`, `components/marks/workspace.tsx`, `lib/notifications/activity.ts`
- Test: `tests/unit/marks-export.test.ts`, `tests/db/marks-exported.test.ts`

**LMS file, exactly as the sample:**
- Headings `"Index","Marks"`. Index is the Student ID, Marks is the final mark out of 100 as a real mark.
- Every value in quotes, lines end in `\n`, no BOM, no empty last line.
- Only finished students who have a Student ID. Everyone left out is listed with the reason.
- The columns, their order and their headings can be changed. One click goes back to the LMS format.

**Excel file:** CSV with a BOM, and any of these columns in any order with any heading: Student ID, name, email, exam year, district, hall, each paper, final mark, paper written, grade, pass or fail, rank, hall rank, status, remarks, marked by, marked on.

**Filters for both:** status (Excel only), full or one paper, pass or fail, grades, halls, marks from and to. Sorted by Student ID, rank, name or hall. Ranks always count everyone, also when a filter is on.

**Rules:**
- Operators only. Emails are read on the server only when their column is chosen. Every export is written to the activity log.
- Columns and headings are remembered in the browser. Filters are not, because a forgotten filter would leave students out without anyone noticing.
- Nothing can be downloaded while a mark on this device is not saved or needs a choice.
- Two columns with the same heading, or an empty heading, are refused.
- A text cell starting with `=`, `+`, `-`, `@`, tab or return gets `'` in front.

- [ ] **Step 1: Write failing unit tests** (byte for byte the sample file, one-paper mark unscaled, no ID and unfinished left out with a reason, rank unchanged by a filter, every filter, changed headings and order, `=1+1` neutralised, Sinhala and BOM, remembered columns from an exam with other papers).
- [ ] **Step 2: Run** tests. Expected: FAIL. **Step 3: Implement. Step 4: Run** all checks and test the window in a browser.

---

# Phase 4: Results, student progress, and pay (`feature/marks-results`)

### Task 15: Unslopped Results view & ranks

**Files:**
- Create:
  - `lib/marks/chart-data.ts`
  - `lib/marks/insights.ts`
  - `components/beautiful-ui/{insight-cards,records-table}.tsx` *(Beautiful UI — short findings; sortable ranked list)*
  - `components/marks/{results-view,score-spread-chart}.tsx`
- Test: `tests/unit/marks-chart-data.test.ts`, `tests/unit/marks-insights.test.ts`

**Interfaces:**
- `spread(rows, config, step = 5)` → `{ from: number; to: number; grade: string; count: number }[]`.
- `byCentre(rows, config, centres)` → `{ centreId: string | null; centre: string; students: number; complete: number; average: number | null; passRate: number | null }[]`.
- `findings(rows, config, centres)` → `{ text: string; base: string; studentIds: string[] }[]`, at most three, largest difference first.
- `mcqVsEssay(rows, config)` → `{ studentId: string; name: string; mcqPct: number; essayPct: number; grade: string }[]`.

**Unslop layout & chart hierarchy:**
- **Filter:** `Everyone | Full paper | One paper` changes the figures and charts. Ranks always stay one list for everyone.
- **Top KPI strip:** 4 compact equal-height numbers-only cards (no decorative icons, no mini sparklines) using the existing `SlidingNumber` (figures from RFP 04 under the final rules): `Marked` (`72 · 0 waiting`), `Pass rate` (`58.3% · 42 of 72 complete`), `Average` (`43.4 · Median 37.0`), `Highest` (`81.0 · Lowest 9.0`).
- **Primary asymmetric band (2/3 + 1/3):**
  - **Left (2/3 width, 320px tall, lazy-loaded via `next/dynamic`):** The single hero chart — **Score Spread Histogram** in 5% bins coloured by grade, muted grid, mono axis ticks, crisp Pass-mark and Average reference lines, `glass-panel` tooltip.
  - **Right (1/3 width — NOT a second equal chart):** Quiet **Grades | Centres** toggleable ranked breakdown list with thin horizontal bars (headcount, average %, pass rate per centre including `Online`, `Universe - Homagama`, `Vidula - Horana`).
- **Optional deep-dive disclosure:** Collapsible Animate UI `AutoHeight` panel holding the MCQ-vs-Essay scatter plot (keeps first screen calm and focused).
- **Findings (`InsightCards`):** up to three lines worked out by fixed rules, never by AI, each naming its base: `Essay is 12 points below MCQ · 35 students who wrote both`, `Centre A averages 8 points above Centre B · 18 and 12 students`, `6 students are within 5 points of passing`. Shown from 10 complete students; a centre needs at least 5.
- **Bottom Ranked Ledger (`RecordsTable`):** Sortable/filterable table showing Overall Rank, Centre Rank, `IndexBoxes`, Name, Centre, MCQ, Essay, Final mark, What they wrote, Grade, Verdict — clicking a row opens the student's Dossier Inspector. When fewer than 5 complete students exist, charts gracefully give way to the ledger.

- [ ] **Step 1: Write failing unit tests** (`100%` lands in last `95–100` bin, bin crossing grade threshold takes lower-bound grade, centre with 0 complete returns `null` averages/passRate not `0`; `findings` is empty below 10 complete students, skips centres under 5, and returns three at most).
- [ ] **Step 2: Run** test. Expected: FAIL.
- [ ] **Step 3: Implement** `chart-data.ts`, `insights.ts`, `insight-cards.tsx`, `records-table.tsx`, `score-spread-chart.tsx`, and `results-view.tsx` (with accessible hidden/toggleable data table for keyboard & screen-reader parity).
- [ ] **Step 4: Run** tests and check light/dark at `1440px` and `390px`. Expected: PASS.
- [ ] **Step 5: Commit** `Show results on the Marks desk`.

---

### Task 16: Student progress across exams & RFP Series Matrix

**Files:**
- Create:
  - `components/rare-ui/series-matrix.tsx` *(Rare UI `GitHubActivity` adapted — horizontal RFP participation & grade tile strip)*
  - `components/marks/student-progress.tsx`
- Modify: `lib/marks/queries.ts`, `components/student-details/workspace.tsx`
- Test: `tests/unit/marks-progress.test.ts`

**Interfaces:**
- `getStudentMarks(supabase, studentId)` → `{ examId: string; label: string; date: string | null; percent: number | null; classAvg: number | null; grade: string | null; state: EntryStatus | "partial" | "complete" | "absent"; rank: number | null; of: number }[]`.
- `trend(points)` → `{ change: number | null; best: number | null }`.

**Behaviour:**
- Inside the Student details Inspector: Rare UI `SeriesMatrix` displays compact grade-tinted tiles, each with the final mark under the grade, across the RFP series (`RFP 01` … `RFP 12`, missed exams as quiet neutral hollow tiles — hover shows score & rank), followed by a crisp progress line comparing the student's percentage against the class average (`connectNulls={false}` so missed exams show as gaps, never drops to `0`).

- [ ] **Step 1: Write failing unit tests** (`change` compares last two complete exams skipping missed gaps, single exam returns `null`, `best` picks highest complete percent).
- [ ] **Step 2: Run** test. Expected: FAIL.
- [ ] **Step 3: Implement** query, `series-matrix.tsx`, `student-progress.tsx`, and Inspector integration.
- [ ] **Step 4: Run** tests. Expected: PASS.
- [ ] **Step 5: Commit** `Show each student's progress across exams`.

---

### Task 17: Log my marking integration (`exams` ↔ `papers` + double-log guard)

**Files:**
- Create: `lib/marks/pay.ts`
- Modify: `app/(app)/work/marking/page.tsx`, `components/member/marking-form.tsx`, `components/marks/mark-view.tsx`
- Test: `tests/unit/marks-pay.test.ts`

**Interfaces:**
- `markingCounts(rows, me: string, can: { mcq: boolean; essay: boolean; full: boolean })` → `{ byCentre: { centreId: string; mcq: number; essay: number; full: number }[]; missingCentreCount: number }`.
- `matchExamToPaper(exam: { id: string; name: string }, papers: (MarkingPaper & { examIds: (string | null)[] })[])` → matched `MarkingPaper | null` (matches by `paper.exam_id === exam.id` first, falling back to `setKey(exam.name)`).
- `MarkingForm` accepts optional `start?: { paperId: string; counts: Record<string, Partial<Record<"mcq" | "essay" | "full", string>>>; missingCentreCount?: number; alreadyLoggedNote?: string }`.

**Behaviour:**
- Counts only `mark_entries` with `status === "marked"` and `markedBy === me`.
- Uses `Full` for a centre ONLY when `can.full` is true AND every paper the member marked at that centre has both MCQ and Essay marked by them; otherwise reports MCQ and Essay separately (matching `MarkingForm`'s mutual-exclusion rule).
- `app/(app)/work/marking/page.tsx` reads `searchParams` (`?exam=<examId>`), adds `exam_id` to its `papers` query, computes `start` server-side from `mark_entries` + compares against the member's `recent` submissions for those `paperIds` to display a calm `"Already logged …"` banner when applicable, and highlights any `missingCentreCount > 0` papers with a link back to `/admin/marks?exam=…&view=all&filter=mine` to tag Online or a physical hall first. Nothing submits automatically; existing `/work/marking` without `?exam=` behaves identically.

- [ ] **Step 1: Write failing unit tests** in `tests/unit/marks-pay.test.ts`:
  - 3 complete papers + `can.full` → `full: 3`; without `can.full` → `mcq: 3, essay: 3`.
  - 2 full + 1 MCQ-only at one centre → `mcq: 3, essay: 2` (never mixes Full with MCQ/Essay at same centre).
  - `missing` (`Did not write`) and other members' marks excluded.
  - Rows with `centreId === null` returned in `missingCentreCount`.
  - `matchExamToPaper` matches `exam_id` first, falls back to `setKey`, returns `null` cleanly if not handed over yet.
- [ ] **Step 2: Run** test. Expected: FAIL.
- [ ] **Step 3: Implement** `lib/marks/pay.ts` and update `marking/page.tsx`, `marking-form.tsx`, and `mark-view.tsx`.
- [ ] **Step 4: Run** tests and verify `/work/marking` both with and without `?exam=`. Expected: PASS.
- [ ] **Step 5: Commit** `Fill in the marking log from the Marks desk`.

---

### Task 18: Second check of marks

**Files:**
- Create: `supabase/migrations/20270116000095_marks_second_check.sql`, `lib/marks/check.ts`, `components/marks/check-dialog.tsx`
- Modify: `lib/actions/marks.ts`, `lib/marks/queries.ts`, `components/marks/results-view.tsx`
- Test: `tests/db/marks-second-check.test.ts`, `tests/unit/marks-check.test.ts`

**Interfaces:**
- `mark_checks(id bigint generated always as identity primary key, sheet_id uuid references public.mark_sheets(id) on delete cascade, part_id uuid references public.exam_parts(id) on delete restrict, entry_version int, saved_marks numeric(6,2), check_marks numeric(6,2), checked_by uuid references public.profiles(id) on delete set null, checked_at timestamptz default now())`, readable with `mark_is_operator()`, no direct writes.
- `mark_check_save(p_sheet uuid, p_part uuid, p_marks numeric) returns table(agrees boolean, saved_marks numeric, version int)`. Operators only. Raises P0001 when the entry is not Marked, when the caller marked it, or when the mark is over the full marks.
- `pickSample(rows, partId, perMarker, me, checked: Set<string>, random: () => number)` → `{ studentId: string; partId: string; markedBy: string }[]`.
- `checkStats(rows, checks)` → `{ checked: number; corrected: number; byMarker: { userId: string; checked: number; differed: number }[] }`. A check counts only while `entry_version` is still the entry's version, or while the change that followed was its own correction.

**Behaviour:**
- **Check some papers** (Operators, in Results): choose a part and how many per marker (starts at 5). It lists the papers to pull out, by ID boxes and centre, so they can be fetched from the pile.
- The Operator types the mark they read. The saved mark is not shown until they answer.
- Equal: a tick, next paper. Different: both marks side by side with **Keep 12** and **Change to 21**. A change goes through `mark_save`, so the history shows it.
- Results show `12 of 72 second-checked, 1 corrected`. Differences per marker are visible to Operators and admins only, and they do not touch pay.

- [ ] **Step 1: Write failing tests.** Database: an Operator gets `agrees = true` for an equal mark and `false` with the saved mark for another; checking one's own mark, a Waiting part, and 51 of 50 raise `P0001`; a marker gets `42501` and reads 0 rows; the migration runs twice. Unit: `pickSample` gives at most `perMarker` for each marker, never `me`, never one already checked, and the same result for the same `random`; `checkStats` ignores a check made before a later change by someone else.
- [ ] **Step 2: Run** both. Expected: FAIL.
- [ ] **Step 3: Implement** the migration, `check.ts`, `checkMarkAction` and the dialog.
- [ ] **Step 4: Run** both, then the full verification gate. Expected: PASS.
- [ ] **Step 5: Commit** `Second check a sample of marks`.

---

### Task 19: Final performance, Unslop, security, and isolation audit

- [ ] **Step 1: Speed & latency benchmarks (production build, 400 invented students, Chrome 4× CPU throttle, Slow 4G):**
  - Measure and record every row in the spec's Speed Budget table: keystroke-to-paint (`< 50 ms`), search (`< 50 ms`), Enter-to-search-ready (`< 100 ms`), view switch (`< 100 ms`), first content on 4G (`< 1 s`), 4,924-row workbook parse (`< 1 s`), Mark view JavaScript (`≤ 120 KB` compressed on top of the app shell, read from the build output), `CLS = 0`, and `≤ 4` simultaneous glass surfaces. Fix any violation before sign-off.
- [ ] **Step 2: Full Unslop 9-pass visual review (light & dark, `1440px` & `390px`):**
  - Walk every checkbox of the Unslop checklist across both pages (`Student details` and `Marks desk` in all 4 views), verifying `prefers-reduced-motion`, `prefers-reduced-transparency`, keyboard-only flow, and the **template check**: hide the PA ICT name — do both screens unmistakably belong to an exam marking desk?
- [ ] **Step 3: Access & privacy verification:**
  - Open the README on GitHub: the rareui.com link is visible, and every copied file still carries its copyright notice.
  - Verify as Operator, Marker, Viewer, and Outsider (including direct server action invocation and RLS queries): only Operators/Admins see emails, lock exams, assign/share work, set paper counts, second-check marks, or download either CSV; `aal1` sessions are blocked.
- [ ] **Step 4: Isolation diff check:**
  - Run `git diff origin/main --stat` and verify zero edits under `app/(app)/admin/students`, `app/(app)/admin/student-results`, `app/(app)/admin/al-results`, `components/students`, `components/al-results`, `lib/al-results`, or any `concession_*` / `al_*` migration.
- [ ] **Step 5: Whole-branch automated gate:**
  - Run `npm run typecheck`, `npx eslint .`, `npm test`, `LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 PG_BIN=/opt/homebrew/bin npm run test:db`, and `npm run build`. All green before requesting owner review.
