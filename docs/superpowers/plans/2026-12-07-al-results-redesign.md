# A/L Results Redesign Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** make A/L Results quick and pleasant for members to work in all day, and let members use it without two-step login.

**Architecture:** the filtering and sorting logic moves out of the 1,574-line workspace into a small tested module, and the screen splits into focused components (queue card, toolbar, filter bar, table, drawer sections). Heavy parts load only when opened. One new migration narrows the database's two-step rule for this page only.

**Tech Stack:** Next.js 16.4.6 App Router, React 19.3, shadcn/Radix, `motion` 14, the app's own `components/fx` (Glass, ProgressRing, SlidingTabs, Stamp) and `components/reactbits/count-up`, Supabase Postgres, Vitest.

**Spec:** the unslop audit and direction agreed in chat on 2026-12-07 (summarised in Part 1). No separate spec file.

**Branch:** `feature/al-results-unslop`, cut from `origin/main` (A/L Results and the doenets.lk helper are already merged there).

---

## Part 1 · What members and admins will see

### Direction

| | |
|---|---|
| Product | A shared desk where members look up each student on doenets.lk and record the result, while admins follow the batch |
| Character | Steady, exact, encouraging |
| World | The official results sheet: index numbers, grade letters, ranks. Keeps the app's blue (#0868D8) and Geist |
| Moments | 1. The **My queue** card. 2. The **result slip** in the student panel |
| Signature | **Grade tiles**, small square mono letters (A B C S F). Only A uses the blue, F uses a toned red, the rest are neutral. Used in the table, the panel and the public form |

### The workspace

```
┌──────────────────────────────────────────────────────────────────────────┐
│ A/L Results                        [2026 A/L ▾]  [Batch tools ▾]          │
│ 2,418 students · 312 duplicates merged                                    │
├──────────────────────────────────────────────────────────────────────────┤
│ ┌ My queue (glass) ─────────────────────┐  Students    Collected          │
│ │ (ring 38%)  14 students left for you  │  2,418       918  ▓▓▓▓░░ 38%    │
│ │             doenets helper · Ready    │  ICT A       Waiting to check   │
│ │             [ Claim next student ]    │  204 · 41%   7 submissions      │
│ └───────────────────────────────────────┘                                 │
├──────────────────────────────────────────────────────────────────────────┤
│ ( Students 2,418 | Submissions 7 | Analytics | Team )   ← sliding tabs   │
│ ( Quality 1,902 | Strict 1,240 | Enrolled 2,100 | All 2,418 )            │
│ [Search name, NIC, index, phone]  [Status ▾] [Assigned ▾] [More filters 2]│
├──────────────────────────────────────────────────────────────────────────┤
│ ☐ Student ⌄            Shy   District        Status        ICT  Z · ranks │
│ ☐ Kamal Perera ×2       1st   Colombo         ● Checking    [A]  1.8421   │
│   200612345678                Royal College                    DR 12 · IR 341│
│ …50 rows · 1–50 of 1,902                                   ‹  1 / 39  ›  │
└──────────────────────────────────────────────────────────────────────────┘
```

- **One main action.** Claim next student lives in the My queue card. Everything else (New batch, Upload Results.xlsx, Student form link, Auto-split, WhatsApp message, Ask for results, Export CSV) moves into **Batch tools**.
- **Stats are numbers.** Three compact stats next to the queue card, weight 500, neutral colour, counting up when they change. Each still filters the table when pressed, like today.
- **Filters.** Search, Status and Assigned stay visible. Shy, NIC, ICT, District, Institute and Merged duplicates go into **More filters**, whose button shows how many are on. Reset appears only when something is set.
- **Table rows are quiet.** Status is a small dot plus its word. ICT is a grade tile. Activity becomes muted mono text `E3 · L2 · R5`. Parent NIC, No NIC and Messaged stay as small text tags, one line under the name.
- **Selecting rows** shows one bar above the table with the assign menu, Apply and Clear, like today.

### The student panel

```
┌ Kamal Perera                     3 of 50  ‹ › ┐
│ Royal College · Colombo · 1st shy · NIC ok     │
├────────────────────────────────────────────────┤
│ 1  Look up                                     │
│    [ Check on doenets.lk ]  [Copy NIC]  [WhatsApp] [Call]
│    Paste a result  (From doenets.lk | WhatsApp reply)  │
│ 2  Result slip                                 │
│    Index 1234567   Bio Systems Technology      │
│    ICT [A]   BST [B]   SFT [C]   GE S   CGT 055 │
│    Z-score 1.2345   District 5   Island 321    │
│ 3  Status and notes                            │
│    (Found | Not found | Need NIC | …)  Assigned ▾ │
├────────────────────────────────────────────────┤
│ ☐ Student agreed to share      [Save] [Save & next] │  ← stays at the bottom
└────────────────────────────────────────────────┘
```

- The three numbered steps replace the uppercase section labels. LMS activity and contact details move into a collapsed **Student details** section under step 3.
- The result slip is the panel's moment: grade tiles, Z-score and ranks in mono at 20px, on one raised surface.
- **Re-parse** keeps working but loses the sparkle icon. All messages lose their exclamation marks and em dashes.

### The public student form (`/al-results/[token]`)

- Phone first, one column, three numbered steps: **Your details**, **Your result**, **Send**.
- ICT and subject grades use the same grade tiles as big tap targets (44px).
- Title "Share your 2026 A/L result with PA ICT". The thank-you screen drops "🎉" and lands the app's **Done** stamp once.
- The link-not-found and closed screens use the same calm card, without "— Submissions Closed".

### Speed

- Typing in search never waits for the table: the table updates from a deferred copy of the filters.
- 50 rows per page by default (100 and 250 stay as choices). Rows are memoised, so only the rows that changed redraw.
- The 7 dialogs, the Submissions, Analytics and Team tabs, and the student panel load only when first opened.
- A loading screen shaped like the new page, so nothing jumps when it loads.
- No looping background effects (no React Bits or Aceternity beams, particles, aurora or sparkles). Motion is the sliding tab pill, count-up numbers, the ring drawing in once and one short fade on load.

### Two-step login

| Who | Opens A/L Results without the code? | Everything else |
|---|---|---|
| Member given A/L Results (view or edit) | Yes | Unchanged, other admin pages still need the code |
| Member who turned two-step on | Enters the code at sign-in, as today | Unchanged |
| Admin or main admin | No, still needs the code | Unchanged |

Trade-off: a member's password alone now opens students' NICs, phones and addresses in A/L Results.

---

## Part 2 · How it is built

## Global Constraints

- Read `node_modules/next/dist/docs/01-app/02-guides/lazy-loading.md` before using `next/dynamic` (AGENTS.md: this Next.js differs from training data).
- Features, data and section order stay. Nothing new is invented, no feature is removed.
- Copy: sentence case, no exclamation marks, no em dashes, no trailing periods on labels and buttons, no emoji.
- Type: weights 400 and 500, 600 only for rare emphasis. No `font-bold`, no `uppercase tracking-*` labels. Numbers `tabular-nums`, ranks and Z-scores `font-mono`.
- Colour: neutral surfaces from the theme (`bg-card`, `bg-muted`, `border-border`). `--primary` only for the main action, selection, grade A and the ring. Success, warning and destructive only where they mean something.
- Spacing on the 4px grid. Cards `p-5` or `p-6`, radius `rounded-xl` for cards and `rounded-lg` for controls. No `text-[10px]`/`text-[11px]` (use `text-xs`).
- Motion: no `transition` or `transition-all` catch-alls, name the property (`transition-colors`, `transition-[transform,opacity]`). No `hover:scale`, no looping animations except the existing spinner.
- No coloured left-border accent strips on cards.
- `Glass` only on the My queue card, never on the table, filters or dialogs.
- Migrations are safe to run twice. Every UPDATE or DELETE inside a function has a WHERE.
- Commits as Hemal Pramuditha, messages in plain sentences with no ":", ";" or em dash and no AI lines. Never push until the user says "yes, push", then `git push -u origin feature/al-results-unslop`.

## Review Focus

1. A member with two-step turned on but not entered this session is still sent to `/login/two-step` before A/L Results opens (`requireUser` must stay first in `requirePage`).
2. With j/k or arrow keys in the student panel after a filter change, the panel steps through the same rows the table shows (the deferred list), never a row the table no longer has.
3. Rows selected on page 1 stay selected after paging or narrowing filters, and Apply assignment still updates exactly those rows.
4. On a 360px phone the public form has no sideways scroll, and the grade tiles wrap instead of shrinking under 44px.
5. A campaign with no students, and a member with view access only, still see the empty state and a read-only panel with no Batch tools or Save buttons.

---

### Task 1: A/L Results without two-step login

**Files:**
- Modify: `lib/auth/page-access.ts` (add one export)
- Modify: `lib/auth/index.ts:122-157` (`requireTwoStepForAdminWork`, `requireAnyPage`, `requirePage`) and `:196-217` (`getActionContext`)
- Create: `supabase/migrations/20270110000089_al_results_without_two_step.sql`
- Create: `tests/db/al-results-two-step.test.ts`
- Modify: `tests/unit/page-access.test.ts`
- Modify: `components/admin/member-dialogs.tsx:238` (copy)

**Interfaces:**
- Produces: `export const PAGES_WITHOUT_TWO_STEP: readonly PageKey[] = ["al_results"]` and `export function pageNeedsTwoStep(account: { is_admin: boolean }, key: PageKey): boolean` in `lib/auth/page-access.ts`. Returns `false` only for a non-admin and a key in `PAGES_WITHOUT_TWO_STEP`.

- [ ] **Step 1: Write the failing unit test** in `tests/unit/page-access.test.ts`

```ts
test("members can open A/L Results without the two-step code, admins can't", () => {
  expect(pageNeedsTwoStep(member, "al_results")).toBe(false);
  expect(pageNeedsTwoStep(member, "papers")).toBe(true);
  expect(pageNeedsTwoStep(admin, "al_results")).toBe(true);
  expect(pageNeedsTwoStep({ is_admin: true, is_main_admin: true }, "al_results")).toBe(true);
});
```

- [ ] **Step 2: Write the failing DB test** `tests/db/al-results-two-step.test.ts`, following `tests/db/al-results.test.ts` (load migrations 087 then 089 is done by global setup; it also re-runs 089 twice).

Tests, each with `actAs(db, { kind: "user", id, aal: "aal1" })`:
- `the migration runs twice`
- member with `{ al_results: "edit" }`: `has_page('al_results')` true, `has_page('al_results', true)` true, can `select` from `al_students` for the test campaign
- member with `{ al_results: "view" }`: `has_page('al_results')` true, `has_page('al_results', true)` false
- the same edit member: `has_page('papers')` false when given `{ papers: "edit" }` too
- admin and main admin at aal1: `has_page('al_results')` false
- member with no al_results access at aal1: false
- anon: `al_public_submit` behaviour unchanged (one smoke call returns a row)

- [ ] **Step 3: Run both and watch them fail**

Run: `npx vitest run tests/unit/page-access.test.ts` → FAIL, `pageNeedsTwoStep` is not exported.
Run: `PG_BIN=/opt/homebrew/bin LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npx vitest run -c vitest.db.config.ts tests/db/al-results-two-step.test.ts` (use the same config `npm run test:db` uses) → FAIL, migration file missing.

- [ ] **Step 4: Add `pageNeedsTwoStep` and wire it into `lib/auth/index.ts`**
  - `requirePage(key)`: replace the unconditional `requireTwoStepForAdminWork()` with a call only when `pageNeedsTwoStep(profile, key)`.
  - `requireAnyPage()`: for non-admins, skip the two-step redirect here, since every admin page calls `requirePage` itself (all 30 `page.tsx` files under `app/(app)/admin` do). Admins keep the redirect.
  - `getActionContext`: the final aal2 check becomes `if ((options.admin || (options.page && pageNeedsTwoStep(profile, options.page))) && !twoStepVerified) return null`.
  - `requireUser` stays unchanged and first, so a member who turned two-step on still enters the code (Review Focus 1). `getActionContext` keeps its `needsCode` check for the same reason.

- [ ] **Step 5: Write migration 089.** `create or replace function public.has_page` with the exact body from `20270108000087_al_results.sql:23-50`, changing only the first `when`:

```sql
when coalesce((select auth.jwt() ->> 'aal'), '') <> 'aal2'
     and not (p_page = 'al_results' and not p.is_admin) then false
```

Header comment says why, and that it is safe to run twice. No other function changes: every A/L RPC already calls `has_page('al_results', …)`.

- [ ] **Step 6: Update the member dialog copy** at `components/admin/member-dialogs.tsx:238` to: "Members get no admin pages by default. They need two-step login turned on before these pages open, except A/L Results."

- [ ] **Step 7: Run tests and see them pass.** Both commands from Step 3 → PASS. Then `npm test` → all pass.

- [ ] **Step 8: Commit**

```bash
git add lib/auth supabase/migrations/20270110000089_al_results_without_two_step.sql tests components/admin/member-dialogs.tsx
git commit -m "Let members use A/L Results without two-step login"
```

- [ ] **Step 9: Hand the migration to the user** to paste into the Supabase SQL Editor (project `roolgmnzihrttuzaawje`). After they say it ran, verify read-only: `select pg_get_functiondef('public.has_page(text, boolean)'::regprocedure) like '%al_results%and not p.is_admin%'` returns true.

---

### Task 2: Filter and sort logic in its own module

**Files:**
- Create: `lib/al-results/filters.ts`
- Create: `tests/unit/al-filters.test.ts`
- Create: `tests/unit/al-fixtures.ts` (move `makeStudent` out of `tests/unit/al-analytics.test.ts` and import it there)
- Modify: `components/al-results/al-results-workspace.tsx:133-380` (state and memo blocks)

**Interfaces:**
- Produces, in `lib/al-results/filters.ts`:

```ts
export type AlStudentFilters = {
  search: string;
  shy: AlShyBucket | "all";
  status: AlCheckStatus | "all" | "recorded";
  assignee: string;            // "all" | "mine" | "unassigned" | member id
  nic: AlNicStatus | "all" | "needs_fix";
  ict: string;                 // "all" | grade
  district: string;            // "all" | name
  institute: string;           // "all" | name
  mergedOnly: boolean;
};
export const DEFAULT_AL_FILTERS: AlStudentFilters;
export type AlSortField = "name" | "shy" | "district" | "activity" | "status" | "ict" | "zscore" | "island";
export function filterAlStudents(students: AlStudent[], f: AlStudentFilters, currentUserId: string): AlStudent[];
export function sortAlStudents(list: AlStudent[], field: AlSortField, dir: 1 | -1): AlStudent[];
export function moreFiltersCount(f: AlStudentFilters): number;   // shy, nic, ict, district, institute, mergedOnly
export function hasActiveFilters(f: AlStudentFilters): boolean;
```

The bodies move unchanged from the workspace's `filteredStudents` memo (lines 215-306). `sortAlStudents` returns a new array.

- [ ] **Step 1: Write the failing tests** `tests/unit/al-filters.test.ts`:
  - `search finds a student by an alternate NIC` (student with `alternateNics: ["200511111111"]`, search `"200511111111"` → 1 result)
  - `"mine" and "unassigned" filter by assignee`
  - `needs_fix keeps every NIC that isn't valid`
  - `recorded keeps only students with a result`
  - `sorting by Z-score puts students without one last when descending`
  - `moreFiltersCount counts only the filters inside More filters` (`{...DEFAULT_AL_FILTERS, search: "x", status: "found", ict: "A", mergedOnly: true}` → 2)
  - `hasActiveFilters is false for the defaults`

- [ ] **Step 2: Run** `npx vitest run tests/unit/al-filters.test.ts` → FAIL, module not found.

- [ ] **Step 3: Create the module, then switch the workspace** to one `useState<AlStudentFilters>(DEFAULT_AL_FILTERS)` plus `const deferred = useDeferredValue(filters)`. `filteredStudents` is computed from `deferred`. `openIndex`, keyboard stepping, paging and CSV export all use that same `filteredStudents` (Review Focus 2). Any filter change sets page 0 in the same handler.

- [ ] **Step 4: Run** `npx vitest run tests/unit/al-filters.test.ts tests/unit/al-analytics.test.ts` → PASS. `npx tsc --noEmit` → clean.

- [ ] **Step 5: Commit** `git commit -m "Move A/L Results filtering into its own module and keep search responsive"`

---

### Task 3: Grade tiles and status dots

**Files:**
- Create: `components/al-results/grade-tile.tsx`
- Modify: `lib/al-results/types.ts` (add `gradeTone`)
- Test: `tests/unit/al-filters.test.ts` (add a `describe("gradeTone")`)

**Interfaces:**
- Produces: `export function gradeTone(grade: string): "top" | "pass" | "fail" | "none"` in `lib/al-results/types.ts`: A → top, B C S → pass, F → fail, anything else or empty → none.
- Produces: `export function GradeTile({ grade, size = "sm", selected, onSelect, label }: { grade: string; size?: "sm" | "md" | "lg"; selected?: boolean; onSelect?: () => void; label?: string })` in `components/al-results/grade-tile.tsx`. Sizes are 24, 32 and 44px squares, `rounded-md`, `font-mono font-medium`. Tone `top` is `bg-primary text-primary-foreground`, `fail` is `bg-destructive/10 text-destructive`, the others are `bg-muted`. With `onSelect` it renders a `button` with `aria-pressed`, otherwise a `span`. Empty grade renders a muted "–" tile.
- Produces: `export function StatusDot({ status }: { status: AlCheckStatus })` in the same file: a 8px dot coloured by `CHECK_STATUS_META[status].tone` (muted, primary, success, warning, destructive) followed by `shortLabel` in `text-sm`.

- [ ] **Step 1: Failing test** `expect(["A","B","S","F","AB",""].map(gradeTone)).toEqual(["top","pass","pass","fail","none","none"])`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement both files.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `git commit -m "Add grade tiles and status dots for A/L Results"`

---

### Task 4: Workspace header, My queue card, stats and tabs

**Files:**
- Create: `components/al-results/my-queue-card.tsx`
- Create: `components/al-results/batch-tools-menu.tsx`
- Modify: `components/al-results/al-results-workspace.tsx:489-716`

**Interfaces:**
- Consumes: `ProgressRing` (`components/fx/ring.tsx`), `Glass` (`components/fx/glass.tsx`), `SlidingTabs` (`components/fx/sliding-tabs.tsx`, button tabs via `onSelect`), `CountUp` (`components/reactbits/count-up.tsx`), `helperStatus` from `doenets-helper-dialog.tsx`.
- Produces: `MyQueueCard({ left, collectedPct, helper, canEdit, busy, onClaimNext, onOpenHelper, onShowMine })`, where `left` is today's `myQueueCount` and `collectedPct` is `analytics.completionPct`.
- Produces: `BatchToolsMenu({ canEdit, hasCampaign, hasStudents, onNewBatch, onUpload, onShareLink, onAutoSplit, onMessage, onAskForResults, onExportCsv })`, a `DropdownMenu` with a `Button variant="outline"` trigger labelled "Batch tools". Items are grouped with separators: Batch (New batch, Upload Results.xlsx) · Students (Auto-split, Student form link) · WhatsApp (Message, Ask for results) · Export CSV. Items hidden by the same conditions as today's buttons.

- [ ] **Step 1: Build `MyQueueCard`.** `Glass` with `p-6`, ring 72px showing `collectedPct`. Copy: "{left} students left for you" (or "Your queue is clear" at 0), a muted line with the helper badge text, and a full-width primary "Claim next student" (44px) when `canEdit`. Pressing the count runs `onShowMine`.
- [ ] **Step 2: Build `BatchToolsMenu`** and replace the seven header buttons with it. The header keeps title, the description line (no "(… duplicates merged)" parentheses, use " · "), the batch `Select` and the menu.
- [ ] **Step 3: Replace the five KPI buttons** with a 2-column layout on `lg`: queue card on the left (5 of 12 columns), three stats on the right (Students in cohort, Collected with a thin `Progress` and %, ICT A with "% of ICT results", plus "Waiting to check" for submissions). Numbers use `CountUp`, `text-3xl font-medium tabular-nums`, neutral colour. The active stat filter gets `ring-1 ring-primary` and `aria-pressed`.
- [ ] **Step 4: Replace the cohort pills and the Radix `Tabs`** with two `SlidingTabs`. The tab labels: "Students", "Submissions", "Analytics", "Team", with counts passed as `count`. Only the active panel renders.
- [ ] **Step 5: Lazy load** with `next/dynamic` (`ssr: false`): `UploadStudentsDialog`, `AutoDistributeDialog`, `MessageDialog`, `SendMessagesDialog`, `DoenetsHelperDialog`, `SubmissionsQueue`, `AlAnalyticsPanel`, `AlTeamProgressPanel`, `StudentResultDrawer`. Each dialog mounts only after it was first opened (`const [mounted, setMounted]` set when its `open` first turns true).
- [ ] **Step 6: Copy fixes** in this file: "Claimed next student" toast becomes "Next student is ready", "No pending students left in this queue!" becomes "No students left in this queue", "Create 2026 A/L Campaign" becomes "Create the 2026 batch". No em dashes anywhere.
- [ ] **Step 7: Check** `npx tsc --noEmit` and `npm run lint` → clean. In the browser (admin signed in) the page renders, every Batch tools item opens its dialog, every stat still filters. A batch with no students shows the upload empty state. View-only access shows no Batch tools and no Claim button (Review Focus 5).
- [ ] **Step 8: Commit** `git commit -m "Give A/L Results a queue card, quieter stats and a batch tools menu"`

---

### Task 5: Filter bar and students table

**Files:**
- Create: `components/al-results/student-filter-bar.tsx`
- Create: `components/al-results/students-table.tsx`
- Modify: `components/al-results/al-results-workspace.tsx:735-1303`

**Interfaces:**
- Consumes: `AlStudentFilters`, `DEFAULT_AL_FILTERS`, `moreFiltersCount`, `hasActiveFilters`, `AlSortField` (Task 2), `GradeTile`, `StatusDot` (Task 3).
- Produces: `StudentFilterBar({ filters, onChange, team, districts, institutes, searchRef })`. `onChange(next: AlStudentFilters)`. Search, Status and Assigned inline. A `Popover` "More filters" holds Shy, NIC, ICT (grade tiles as toggles), District, Institute and the Merged duplicates checkbox. The trigger shows `moreFiltersCount` as muted mono text when above 0.
- Produces: `StudentsTable({ rows, canEdit, selectedIds, onToggle, onTogglePage, openStudentId, onOpen, sortField, sortDir, onSort, memberNameById, currentUserId })` with an inner `const StudentRow = memo(...)` compared on `student`, `selected`, `open`.

- [ ] **Step 1: Build `StudentFilterBar`** and replace the filter `Card`. Search placeholder "Search name, NIC, index or phone", with a `Kbd` "/" at the right edge.
- [ ] **Step 2: Build `StudentsTable`.** Sortable headers are buttons with `ArrowUpDownIcon`/`ArrowUpIcon`/`ArrowDownIcon` (14px) and `aria-sort`. Columns and order stay. Row height 56px. The open row gets `bg-muted`. Cells: name `font-medium` with `×{n}` muted; under it the NIC in muted mono and the tags as `text-xs` text (Parent NIC in warning, No NIC or Bad NIC in destructive, Messaged muted). Shy as plain text. Status as `StatusDot`. ICT as `GradeTile size="sm"`. Z-score in mono with "DR 12 · IR 341" under it.
- [ ] **Step 3: Default page size 50.** The selection bar moves out of the filter card to sit directly above the table. Selection is kept in `selectedIds` across paging (Review Focus 3).
- [ ] **Step 4: Check** `npx tsc --noEmit`, `npm run lint` → clean. In the browser: typing fast in search with all students loaded stays smooth (use the React profiler once, commit time under 16ms per keystroke for the input), sorting and paging work, j/k stepping matches the table.
- [ ] **Step 5: Commit** `git commit -m "Simplify the A/L Results filters and make the student table quieter"`

---

### Task 6: Student panel

**Files:**
- Create: `components/al-results/result-slip.tsx`
- Modify: `components/al-results/student-result-drawer.tsx:371-953`

**Interfaces:**
- Consumes: `GradeTile`, `StatusDot`.
- Produces: `ResultSlip({ indexNumber, stream, ictGrade, subjects, generalEnglishGrade, commonGeneralTest, zScore, districtRank, islandRank })`. It is display only, shown above the editable fields when any result value exists, and otherwise a muted line "No result yet".

- [ ] **Step 1: Header.** Name `text-lg font-medium`, one muted line "School · District · 1st shy · NIC ok|Parent NIC|No NIC", position "3 of 50" with previous and next icon buttons.
- [ ] **Step 2: Three numbered sections** (a 24px muted circle with the number, then a `text-sm font-medium` title): 1 "Look up" (Check on doenets.lk primary when the helper is installed, else Open doenets.lk; Copy NIC, WhatsApp and Call as outline buttons; the paste box below, keeping both source options), 2 "Result slip" (`ResultSlip` then the existing editable fields), 3 "Status and notes" (status buttons as a `ToggleGroup`, assignee, NIC, notes). LMS activity and contact details go into a `Collapsible` "Student details", closed by default.
- [ ] **Step 3: Sticky footer** (`border-t bg-background p-4`): consent checkbox on the left, Save (outline) and Save & next (primary) on the right. Next, Claim next keep working through the header arrows and the Save & next label ("Save & claim next" when there is no next row).
- [ ] **Step 4: Copy** "Saved!" becomes "Saved", "Pasted NIC does not match this student's NIC — double check!" becomes "The pasted NIC isn't this student's NIC. Check it before saving", "Auto-parsed:" becomes "Filled in", Re-parse loses `SparklesIcon` (use `RotateCcwIcon`). Grade pickers use `GradeTile size="md"` with `onSelect`.
- [ ] **Step 5: Check** `npx tsc --noEmit`, `npm run lint`, `npx vitest run tests/unit/al-doenets-helper.test.ts` → clean and passing. In the browser: open a student, paste a made-up result, save, Save & next moves on, the helper button still sends a job.
- [ ] **Step 6: Commit** `git commit -m "Lay out the A/L student panel as look up, result slip and status"`

---

### Task 7: Submissions, Analytics and Team tabs

**Files:**
- Modify: `components/al-results/submissions-queue.tsx`, `components/al-results/al-analytics-panel.tsx`

- [ ] **Step 1: Type and colour pass.** `font-bold` and `font-semibold` figures become `font-medium`. Emerald and primary coloured numbers become neutral, except the one figure each card is about (ICT A count uses `text-primary`). Uppercase labels become sentence case. `text-[10px]`/`text-[11px]` become `text-xs`.
- [ ] **Step 2: Grades** in the leaderboard and the submissions cards use `GradeTile size="sm"`. Ranks render as "DR 12" and "IR 341" in mono, the same as the table.
- [ ] **Step 3: Analytics hierarchy.** The top row stays numbers only (no icons inside). The biggest block on the tab is the stream or school table already there; nothing new is added.
- [ ] **Step 4: Check** `npx tsc --noEmit`, `npm run lint`, `npx vitest run tests/unit/al-analytics.test.ts` → clean. Each tab renders with the test batch.
- [ ] **Step 5: Commit** `git commit -m "Quiet the A/L submissions, analytics and team tabs"`

---

### Task 8: Public student form

**Files:**
- Modify: `app/al-results/layout.tsx`, `app/al-results/[token]/page.tsx`, `components/al-results/public-submission-form.tsx`

- [ ] **Step 1: Layout.** `main` keeps `bg-muted/40`, the card becomes `max-w-xl`, `rounded-2xl`, `shadow-sm`, `p-6` (`p-5` on phones). The org name sits above the card as quiet text with the PA ICT logo (the `BrandLogo` component).
- [ ] **Step 2: Title** "Share your {examYear} A/L result with {organisation}", one muted line under it saying what the result is used for (keep the existing consent wording). Three numbered steps replace "1. Your Details" and "2. Official A/L Result": "Your details", "Your result", "Send".
- [ ] **Step 3: Grades** use `GradeTile size="lg"` with `onSelect`, wrapping (`flex flex-wrap gap-2`).
- [ ] **Step 4: Thank-you screen.** "Thank you, {first name}" with no emoji, one line on what happens next, and the `Stamp` component (label "Sent") rendered once with `animate`.
- [ ] **Step 5: Not-found and closed screens.** Titles "This link has changed" and "{campaign.title} isn't taking results now". Same card style, no em dash.
- [ ] **Step 6: Check** `npx tsc --noEmit`, `npm run lint` → clean. Browser at 360px and 1280px, light and dark: no sideways scroll, a made-up submission goes through on a test campaign link (no real student data).
- [ ] **Step 7: Commit** `git commit -m "Redesign the public A/L result form for phones"`

---

### Task 9: Loading screen, checks and screenshots

**Files:**
- Modify: `app/(app)/admin/al-results/loading.tsx`

- [ ] **Step 1: Loading screen** shaped like the new page: header line, the queue card block (5 of 12 columns, 176px tall) next to three stat blocks, the tab pill row, the filter row, and 8 table rows of 56px. Use `Skeleton`.
- [ ] **Step 2: Full checks**

Run: `npx tsc --noEmit && npm run lint && npm test && PG_BIN=/opt/homebrew/bin LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npm run test:db && npm run build`
Expected: all pass, build succeeds.

- [ ] **Step 3: Browser check** with the user signed in. Do the workspace at desktop and the mobile preset, light and dark. Do the student panel open, the public form at mobile. Do a member account without two-step opening A/L Results after migration 089 is live. Run the unslop checklist once and fix what is left.
- [ ] **Step 4: Commit** `git commit -m "Match the A/L Results loading screen to the new layout"`
- [ ] **Step 5: Stop.** Report with before and after screenshots and wait for "yes, push".
