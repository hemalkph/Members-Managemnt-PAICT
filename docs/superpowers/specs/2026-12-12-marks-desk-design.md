# Marks desk and Student details — Design Specification

## Intent

Today one Excel workbook per exam holds the marks (`Full paper Template.xlsx` → `2027 RFP 04 Marks.xlsx`). Someone types each student's name, sometimes their 6-digit Student ID, MCQ and Essay marks, and puts the physical hall name in the `Remarks` column (leaving Online students blank). A second workbook (`RFP-student-Details-2026-12-12.xlsx`) holds the official student roster and emails. The two files are reconciled by eye.

This brings the entire marking workflow into PA ICT's system for both **Online classes** and **physical centres**:

- An **Operator** uploads and refreshes the official student roster, reconciles walk-in / unindexed students, opens and locks exams, assigns students to markers by system role and centre, monitors live progress, imports offline Excel workbooks when needed, and downloads clean LMS-ready CSVs.
- **Markers** (Paper Marking Admin and any member granted Marks desk edit access) pick the exact student while the paper is in hand and type marks without taking their hands off the keyboard or waiting on spinners — on desktop or mid-range phones.
- **Admins & Viewers** track live completion, grade spreads, centre comparisons, overall and centre ranks, and student progress across the RFP series without opening a spreadsheet.

**Strict isolation:** This is a **new integration** with its own pages (`/admin/student-details`, `/admin/marks`), `mark_*` database tables, and page-access keys (`student_details`, `marks`). It does **not** read, write, import from, or modify `Concession students` (`/admin/students`), `Student results` (`/admin/student-results`), `A/L Results` (`/admin/al-results`), or any `concession_*` / `al_*` table. It shares only existing core organisation tables: `batches`, `exam_series`, `exams`, `exam_parts`, `centres`, `papers`, `profiles`, `sections`, `roles`, `member_roles`, and `member_days_off`.

---

## Forensic audit of the three Excel files

Measured directly from the three workbooks on 12 December 2026. Zero real student names, IDs, or emails appear in this document because this repository is public.

| Finding | Count | Architectural implication |
| --- | --- | --- |
| Total students in `RFP-student-Details-2026-12-12.xlsx` | 4,924 | `2027 A/L`: 557 · `2026 A/L`: 2,777 · `2025 A/L`: 1,590. Must exceed Supabase's 1,000-row API cap using `allRows` (`lib/supabase/all-rows.ts`) and 500-row upload chunks. |
| Blank names, emails, or districts in details file | 0 / 0 / 0 | Every official row has all three; email has 4,924 unique values (0 duplicates) and is the canonical primary reconciliation key. |
| Non-empty Student IDs in details file | 537 (0 duplicates) | 100% are 6-digit numeric strings (`DDDDDD`). 133 of 557 `2027 A/L` students have no ID yet — so ID cannot be mandatory or the sole key. |
| Names typed in fancy Unicode letters in details file | 2 | Both fold to nothing without NFKC, so they could never be found or matched. `nameKey` and SQL `name_key` normalise with NFKC first. An empty key never matches another empty key. |
| Sinhala-script student names in details file | 2 | Postgres `name_key` regex must use `E'[^a-z\u0D80-\u0DFF ]+'` and CSV exports must include UTF-8 BOM (`toCsv`). |
| Distinct districts in details file | 23 | Useful disambiguator alongside ID and remembered centre when two students share a name (15 duplicate names in `2027 A/L`). |
| Student rows in `2027 RFP 04 Marks.xlsx` | 72 | Typical exam is 70–200 students; architecture and speed budgets target up to 400 rows per exam seamlessly. |
| Marks rows with 6-digit ID / no ID / Col K email | 56 / 16 / 39 | 56 of 56 IDs exist in details (trusted when present), but 28 of those 56 spell the name differently across files — so name-only auto-matching is unsafe. |
| Marks rows with only one part entered | 37 of 72 | 29 MCQ only, 8 Essay only, 35 both. These students wrote one paper, which is normal here. The desk must tell `wrote one paper` apart from `the other paper is not marked yet`; the Excel shows both as an empty cell. |
| Remarks column breakdown in RFP 04 | Universe: 21 · Vidula: 14 · Blank: 37 | Physical centres were crammed into `Remarks`, while Online students were left blank — breaking real remarks and centre analytics. |
| Students in RFP 04 listed under `2026 A/L` in details | 3 | Search must query the exam's batch year instantly in memory, and seamlessly fall back to other exam years when fewer than 3 matches appear. |

### Five structural defects in the Excel workflow this eliminates

1. **A blank cell has two meanings:** it can mean the student did not write that paper, or that nobody has marked it yet. The Excel gives a final result either way, so a half-marked exam looks finished and unmarked students are counted as failed.
2. **The `CSV` export sheet is broken:** `Full paper Template.xlsx` originally had `EMAIL` in Column C; `RFP 04` replaced Column C with `Student ID` and added `E-Mail Address` in Column K. The `CSV` tab formulas still read Column C, emitting Student IDs under `Student Email` and dropping the 16 students without IDs.
3. **Centres overwrite Remarks:** Writing `Universe` or `Vidula` in `Remarks` leaves no structured Online vs physical hall dimension and no space for real marking notes.
4. **No accountability or concurrency control:** No record of who marked or edited a paper, and two markers cannot work on the same exam without file-copy conflicts.
5. **Template drift:** The `Summary` sheet header in RFP 04 still says `Exam Results Summary — Paper 03`, and `exams.exam_parts` in the system defaults `SE & Essay` to `100` on new RFP exams while the marking template uses `50`.

### Full marks, settled

MCQ is out of **50** and SE & Essay is out of **50**, so every exam is out of **100** (confirmed by the owner on 12 December 2026). The system still has SE & Essay at 100 for `RFP 02, 03, 06, 07` and for new RFP exams. Opening an exam for marking therefore proposes 50 and 50, and the owner changes the RFP series default to 50 in Batches & exams before Phase 2 goes live. The **Open exam for marking** dialog displays each part's `max_marks` in an editable field alongside pass percentage and grade thresholds, and requires the Operator to check off a pre-flight confirmation checklist before marking opens. Once marks exist, a dedicated `exam_parts_guard_mark_max` trigger (separate from the existing `exam_parts_guard_max` trigger on `concession_part_marks`) prevents lowering `max_marks` below any recorded mark.

---

## Workflow analysis: Details first vs. match afterwards

Testing deterministic matching rules against the real `2027 RFP 04 Marks.xlsx` (72 rows) and `RFP-student-Details-2026-12-12.xlsx` (4,924 rows) yields:

| Match outcome | Rows | Human effort required |
| --- | --- | --- |
| **Ready:** ID or email found and name agrees (`nameScore ≥ 0.60`) | 55 | None |
| **Check:** ID/email conflict, unknown ID, or name diverges | 2 | Manual verification |
| **Suggested:** No ID, exactly one batch-year student with identical `nameKey` | 6 | One-click batch approve |
| **Choose:** No ID, close fuzzy candidates or shared name | 3 | Pick right student |
| **New:** No close candidate in details sheet | 6 | Flag as new (`To check`) |

### Approaches compared

| Approach | How it works | Pros | Cons |
| --- | --- | --- | --- |
| **A. Upload finished Excel only** | Keep marking in Excel; upload + auto-match at the end | Least code to build | Leaves ~17 rows/exam to resolve away from the physical papers; no per-student role assignment; no live team progress; blank-as-0 persists in Excel. |
| **B. Extend `Concession students` & `Student results`** | Put all 4,924 students into `concession_students` | Reuses existing pages | `concession_students` requires card type, GN certificates, and guardian privacy rules; violates strict isolation requirement. |
| **C. Details-first + Marks desk + Offline Excel import (Recommended)** | Operator uploads details weekly; markers pick student by ID/name while paper is in hand; offline Excel import & auto-match stays supported | Right student picked on the first pass (0 post-hoc guesswork), per-student + per-part assignment by role, Online & physical hall tracking, live progress, zero broken CSVs | Full two-page integration — cleanly delivered across 4 independently shippable phases. |

**Recommendation: Approach C.** Details-first is the primary live workflow; smart auto-matching remains built into Phase 3 so existing filled sheets (starting with `RFP 04`) and any offline centre spreadsheets import cleanly with zero manual re-typing.

---

## Roles, permissions, and per-student assignment

### System roles and page access

Access uses the existing **Members → Edit member → Page access** flow (`lib/auth/page-access.ts` + `public.has_page()`), with two-step login (`aal2`) enforced on both pages (matching all sensitive student-data pages).

| Capability | Operator (`student_details: edit`) | Marker (`marks: edit`) | Viewer (`marks: view`) | Admin / Main Admin |
| --- | --- | --- | --- | --- |
| Upload & edit Student details, merge duplicates | Yes | No | No | Yes |
| View & copy private student emails | Yes | No | No | Yes |
| Open / configure / lock / unlock an exam | Yes | No | No | Yes |
| Assign & share students to members (per student / per part / per centre) | Yes | No | No | Yes |
| Enter & edit marks | Any student | Assigned to them, or unassigned | No | Any student |
| Add unlisted walk-in student (`To check`) during marking | Yes | Yes | No | Yes |
| Remove a student added by mistake (no marks yet) | Yes | Only one they added | No | Yes |
| Record how many papers arrived per centre | Yes | No | No | Yes |
| Second-check a sample of marks | Yes, never their own marking | No | No | Yes, never their own marking |
| Upload filled Excel marks file & resolve matches | Yes | No | No | Yes |
| View live team progress, results, ranks & student trends | Yes | Yes | Yes | Yes |
| Download LMS CSV (with emails) | Yes | No | No | Yes |
| Download Full Marks CSV (no emails) | Yes | No | No | Yes |

### Assigning members by system role to each student

1. **System roles surfaced automatically:** `mark_team()` joins `profiles`, `member_roles`, and `roles` so every eligible member carries their real PA ICT system roles (e.g., `Paper Marking Admin`, `Paper Creating Team`, `Physical Coordinator`). Members holding `Paper Marking Admin` (or any role with marking rates) sort first in assignment pickers, with their role pills displayed calmly beside their name.
2. **Per-student & per-part ownership:** Assignment is stored on `mark_entries` (`assigned_to`, `assigned_by`, `assigned_at`) per `(sheet_id, part_id)`. One member can mark a student's **MCQ** while another marks their **SE & Essay**, or one member can be assigned **both parts (Full paper)**.
3. **Three Operator assignment workflows:**
   - **Per student:** Right from a student's row menu, Inspector, or Answer Slip header — assign MCQ marker, Essay marker, or Full paper marker individually.
   - **By centre (Online vs Physical):** Filter or scope assignment to `Online` or any physical hall (`Universe - Homagama`, `Vidula - Horana`, etc.), so physical coordinators/markers get their exact hall stack.
   - **Smart "Share out" balancer (`mark_share`):** Splits waiting, unassigned papers in contiguous Student-ID-ordered blocks (`ntile`) across selected members so physical stacks divide cleanly by hand — with live **days-off awareness** (a calm `"Day off"` note beside unavailable members before assigning). `mark_team()` reads `member_days_off` itself and returns the dates to Operators only. The existing `team_days_off()` is not used, because it shows a member only their own days unless they also have Tasks, Papers, Classes or Fee reminders access and a pre-save preview (`"Member A 24 · Member B 24 · Member C 23"`). Papers are split **by student**: when both parts are shared at once, one student's MCQ and Essay always go to the same member, because it is one physical paper.
4. **Auto-claim on unassigned papers:** When a Marker enters a mark on a student not yet assigned for that part, that part is automatically assigned to them so nobody else edits it underneath them.
5. **Re-assign / Unassign:** Operators can move still-Waiting papers from one marker to another (or back to the unassigned pool) at any time, firing a deduped `marks.given` notification to the new marker.
6. **Online & Physical centres first-class:** `mark_students` stores an optional remembered `centre_id` (updated by Operator or auto-learned when first marked if unset), and `mark_sheets` stores the per-exam `centre_id` (pointing to `public.centres`, covering `Online` and physical halls). In `Mark` view, a sticky **Centre pill** remembers the last hall used (`marks_centre` cookie), so a physical stack needs no repeated choosing. Typing `@` as the first character of an empty search opens the centre list. No ID or name starts with `@`, so it never gets in the way of a search. A new sheet takes the centre on the pill; if the student's remembered centre is different, the slip shows a quiet `Usually Online` note and changes nothing by itself.

---

## Core marking & data integrity rules

- **Three explicit states for each paper:** `waiting` (not marked yet, `marks = null`), `marked` (`marks` between `0` and `part.max_marks`, up to 2 decimals), and `missing` (shown as `Did not write`, `marks = null`). An empty box is never taken as a decision.
- **Final mark (owner's rule):** the marks the student really got, added up, out of 100. A student who wrote one paper keeps that paper's mark as the final mark: 30 for MCQ only is **30 out of 100**. It is never scaled up. The final mark, grade and pass show only when no paper is `waiting`. A student who wrote neither is **Absent**, and is left out of averages, pass rates and ranks.
- **What they wrote is always shown:** `Full paper`, `MCQ only` or `Essay only` sits beside the final mark in the slip, the lists, Results, the student's history and the full CSV, because the highest possible mark with one paper is 50.
- **Real marks beside every grade:** a grade never appears alone. MCQ, Essay and the final mark are shown with it.
- **Grades (A/L standard):** `A` 75 and above, `B` 65, `C` 55, `S` 35, `F` below 35. `S` and above is a pass, so the pass mark is **35**. The Excel's `A, B+, B, C, D, F` and its pass mark of 50 are no longer used. An Operator can still change the steps for one exam when opening it.
- **Closing one-paper students:** markers often finish all MCQs before the Essays, so a blank Essay stays Waiting until someone decides. `Did not write` is one key (`N`) on the slip. Before locking, the desk lists everyone with one paper marked and one waiting, and the Operator sets the rest to `Did not write` together. An exam cannot be locked while any paper is Waiting.
- **Ranking (owner's rule):** one list for everyone, whether they wrote one paper or both. Standard competition ranking (`1, 2, 2, 4`) by final mark among `complete` students, computed both **Overall** and **Within centre**.
- **Zero-loss auto-save & offline queue:** Typing never waits for a Save button or `router.refresh()`. Edits batch after 400 ms idle into a single RPC (`mark_save`), persist unsent changes in `localStorage` (`marks:{userId}:{examId}` — IDs and numbers only, zero student names/emails), retry with exponential backoff (`2s, 4s, 8s, 16s, 30s`) plus immediate flush on `online` / `visibilitychange`, and warn before tab close if unsent marks remain.
- **One refused mark never blocks the others:** `mark_save` answers for each mark separately: `saved`, `clash`, `not_yours` or `refused` with a reason (`The full marks are 50`, `RFP 07 is locked`). Refused marks leave the sending queue, stay on the device and show in a `2 need a look` list with **Try again** and **Remove**. Marks typed offline on an exam that was locked meanwhile are therefore kept, not lost.
- **Signing out with unsent marks:** signing out first tries to send them. If that fails, it says how many are unsent and asks whether to stay signed in or leave them on this device for the next sign-in. They are never dropped silently.
- **Optimistic concurrency (two markers, one mark):** Every `mark_entries` row carries an integer `version`. Identical re-sends after a dropped response succeed idempotently (`saved` without incrementing version or adding duplicate audit logs). Different values against a stale version return `clash` with the server's value and editor name so the second marker explicitly chooses **Keep mine** or **Keep theirs** — never silent overwrite. A clash never takes the cursor: it waits in the sync pill (`1 clash`) until opened, and is answered with arrow keys and Enter or a click. Number keys do nothing there, because markers are always typing numbers.
- **Live updates cover the whole exam:** the 15-second update carries changed marks, assignments, centres, remarks, paper counts and the open or locked state. If students were added, removed or merged, the desk reloads its list in the background.
- **Paper count:** Operators record how many papers arrived from each centre, per part. The desk shows `40 received, 38 marked` and names the gap. `Did not write` is not a paper, so it is not counted as marked here. A count is a check, never a limit on marking.
- **Second check:** an Operator re-enters a small random sample of each marker's papers without seeing the saved mark. Equal means agreed. Different shows both marks, and the Operator saves the right one; the history keeps both. Nobody checks their own marking. A check stops counting once its mark changes.
- **Complete audit trail:** Every status or mark mutation inserts an immutable row in `mark_entry_log` (`old_status`, `old_marks`, `new_status`, `new_marks`, `changed_by`, `changed_at`), viewable per student.
- **Locking & deletion safety:** Locking an exam makes all mark mutations read-only; locking/unlocking requires a deliberate slide-to-confirm gesture and writes to `activity_log`. This is the only place the gesture is used. A student added to the exam by mistake can be taken off it while every part is still Waiting. Students with marks cannot be deleted; duplicate students can be merged unless both have sheets on the same exam (and merging transfers all sheets cleanly).
- **Student privacy:** Emails live exclusively in `mark_student_contacts` with RLS gated to `mark_is_operator()`. Workbooks are parsed entirely client-side via `lib/fees/xlsx.ts` and `lib/students/csv.ts`; original files are never uploaded to object storage or external services.

---

## Pay integration (`Log my marking`)

Markers already log marked papers by centre on `/work/marking` (`MarkingForm`), which groups handed-over `papers` sets (`RFP 04 - MCQ` + `RFP 04 - SE & Essay` → `RFP 04`). Because `papers` already has an `exam_id` column (migration `055`), clicking **Log my marking** from the Marks desk opens `/work/marking?exam=<examId>`:

- The server matches `examId` to its `MarkingPaper` set via `paper.exam_id === examId` (falling back to `setKey(exam.name)` if a paper wasn't linked).
- Counts only `mark_entries` with `status = 'marked'` and `marked_by = me`, grouped by `mark_sheets.centre_id`.
- Follows `MarkingForm`'s existing rule: uses `Full` only when the member has a Full rate **and** marked both MCQ and Essay for every paper they touched at that centre; otherwise splits into `MCQ` and `Essay`.
- Surfaces any already-logged `submissions` for that exam side-by-side so nothing is double-submitted, and flags any marked rows with `centre_id is null` so the member assigns Online or a physical hall first. Nothing submits automatically.

---

## UI/UX redesign — Unslop audit, direction, and 9-library craft system

### Unslop audit of the incumbent pages (what we refuse to repeat)

Direct code & visual audit of `/admin/students` (`Concession students`) and `/admin/student-results` (`Student results`):

| Slop / UX failure | Where it lives | Fix in the new two pages |
| --- | --- | --- |
| Opens on a dead empty box requiring 3 dropdown clicks (Batch → Series → Exam) | `app/(app)/admin/student-results/page.tsx:52-57` | Marks desk remembers the last exam, view, centre, and part in cookies and server-renders immediately on first paint (0 layout shift). |
| Uppercase tracked table headers + `font-semibold` + arbitrary `text-[11px]` and `text-[10px]` | `components/students/results-sheet.tsx:123,154` | Strict sentence case, `font-medium` max, 4px spacing scale, type scale tokens only. |
| Dash placeholders (`—`) in empty cells | `components/students/results-sheet.tsx:229` | Quiet semantic states (`Waiting`, `Did not write`, or six empty dashed index boxes). |
| Sideways scroll (`min-w-[560px]`) on 390px phones + manual Save button calling `router.refresh()` | `components/students/results-sheet.tsx:100,122,240` | Single-column responsive Answer Slip on phones (`48px` inputs + floating bottom action bar), zero sideways scroll, background auto-save with zero `router.refresh()`. |
| Four identical equal-width `StatCard`s with decorative icons and staggered delays (`0.1–0.3s`) | `app/(app)/admin/students/page.tsx:101-127` | Asymmetric, product-specific hierarchy: Cohort Health Strip on Student details; numbers-only compact KPIs above one 2/3 dominant chart on Results. |
| Template look: swap the heading and either page could be any generic SaaS CRUD table | Both pages | Grounded in PA ICT's marking world: printed six-box index strips, tactile Answer Slip, RFP series tile matrix, grade-coloured score spread. |

### Unslop 5-line Direction

- **Product:** Where PA ICT's operators and marking panel turn student rosters and stacks of answer papers (Online and physical halls) into checked marks, ranks, and LMS sheets.
- **Character:** Quick, tactile, exact.
- **World:** The marking table: printed answer booklets, six-box index strips, a marking pen, tally sheets, and clear desk light over matte paper.
- **Moments:**
  - **Marks desk:** (1) the **Answer Slip** in Mark view (matte paper card with six-box index header, live auto-saving mark boxes, rolling total/grade stamp, and smooth slide to the Just marked pile), and (2) the **Score Spread Histogram** in Results (one dominant 2/3-width grade-coloured chart with pass & average reference lines, paired with a quiet 1/3 ranked Grades/Centres breakdown — never four competing charts).
  - **Student details:** the **Cohort Health Strip** and **Student Dossier Inspector** (interactive six-box index header, RFP series participation matrix, cross-exam progress line, and fuzzy-merge resolution cards for `To check` entries).
- **Signature:** **Six-box Index Strip (`IndexBoxes`)** — each student's 6-digit index drawn in joined hairline boxes with `tabular-nums` mono, echoing the printed index boxes on Sri Lankan A/L answer scripts (empty dashed boxes when no ID yet; interactive 6-slot entry in Add/Edit student). Used on the Answer Slip, search results, roster rows, and Inspector header — nowhere else.

### The 9 Unslop passes (enforced as build rules & automated Vitest guards)

1. **Spacing:** Strict 4px grid (`gap-2/3/4/6`, `p-4/5/6`, row height `36px` compact / `44–48px` touch). Zero arbitrary `mt-[13px]` or `py-[11px]`.
2. **Color:** App's existing OKLCH neutral ramp (`--background`, `--card`, `--muted`, `--border`) + brand accent `--primary` (`#0868D8` light / azure dark) used sparingly (primary CTA, active focus, active bar). Rich colour lives **only** inside moments: grade badges/histogram bars (`A` emerald, `B` azure, `C` teal, `S` amber, `F` crimson) and centre series. Zero hue gradients, gradient text, colored glows, radial blobs, or colored accent strips on cards.
3. **Icons:** `lucide-react` exclusively, `16px` or `18px`, `1.5` stroke, inheriting secondary/muted text color, fixed icon-box width so labels align. Zero emoji anywhere in UI copy or labels.
4. **Copy:** Sentence case everywhere, plain active verbs (`Upload details`, `Share out`, `Lock exam`), zero `!`, zero trailing periods on labels/buttons/headers, zero greeting headlines, zero dash placeholders (`—`), zero hype words. Every rate or delta names its base (`58.3% · 42 of 72 complete`).
5. **Type:** `Geist Sans` for interface + `Geist Mono` (`tabular-nums`) for index boxes, marks, totals, percentages, and ranks. Weights `400` and `500` only (`font-semibold` is not banned by `class-desk-unslop.test.ts` today, so Task 4 adds that rule for the new folders; hierarchy comes from size and contrast, zero `font-bold`, zero italic, zero uppercase tracked labels, zero negative tracking below `16px`).
6. **Layout:** Full desktop app proportions (`1440–1600px` fluid content inside existing sidebar shell), sticky floating glass command bar (`56–64px`), 1280px+ split Inspector (drawer below 1280px), zero dead empty bands, single-column phone layout at `390px` with `48px` touch targets and `16px` input font size (preventing iOS zoom).
7. **Details:** Nested radius math (`inner = outer − padding`, never `< 4px`: panels `16px`, cards `12px`, inputs/buttons `8px`, index boxes & keycaps `4–6px`). Quiet mono counts and `<Kbd>` keycaps instead of glowing pills. Table row states (default, hover, active, keyboard focus, dirty/saving, clash, assigned-elsewhere) read apart cleanly.
8. **Visuals:** Zero decorative filler, blobs, or AI orbs. Real product visuals only: the Answer Slip, six-box Index Strip, RFP participation matrix, score distribution chart, and drop-reactive Folder empty state (Rare UI).
9. **Motion:** Single ease-out curve from `lib/motion.ts` (`EASE = [0.16, 1, 0.3, 1]`, `DURATION` `120 / 220 / 300ms`), `transform` and `opacity` only. Zero `transition-all`, `hover:scale`, `animate-pulse`, bouncy springs, or layout animation above `LAYOUT_ROW_LIMIT` (50 rows). Typing never waits for motion. `prefers-reduced-motion` disables transitions cleanly.

### Liquid Glass architecture (≤ 4 glass surfaces budget)

Reuses and elevates the app's proven 4-variant glass system (`app/globals.css`: `glass-bar`, `glass-panel`, `glass-pill`, `glass-refract` + `LiquidRim` SVG edge-refraction filter) enhanced with interaction patterns from an MIT **Liquid Glass** kit:

- **Glass goes ONLY on floating chrome (at most 4 surfaces visible simultaneously):**
  1. Sticky top command bar (`glass-bar`)
  2. Optical lens view switcher inside the command bar (`glass-pill glass-refract`)
  3. Student / Member Inspector & Dialogs / Popovers / Tooltips (`glass-panel`)
  4. Contextual bulk Selection Dock or mobile keyboard Action Bar (`glass-pill` / `glass-bar`)
- **Glass NEVER goes on:** table rows, Answer Slip, form inputs, stat cards, or page backgrounds — keeping text razor-sharp and 60fps scrolling locked on mid-range Android phones.
- **No heavy WebGL2 backdrop canvases on scrolling panes:** Liquid Glass UI's visual craft (`SlideToConfirm`, optical lens tabs, specular top rim) is implemented with lightweight CSS/SVG refraction (`#liquid-rim` progressive enhancement on Chromium, clean frosted fallback elsewhere) + full `prefers-reduced-transparency` solid fallback.

---

## All 9 UI libraries — Verified, unslopped component blueprint

Checked on 12 December 2026. The source and dependencies were read for the React Bits, Aceternity, Rare UI, Magic UI and Kibo parts. The Animate UI parts are in the installed package. The Beautiful UI parts are listed on its site, but their code was not read. `FilterBar`, `SuffixNumberInput` and `SelectionDock` were not checked on 21st.dev: confirm the source and licence when they are built, or make them from our own parts. Every library requested has a real, purposeful role. Zero extra heavy runtime npm packages are added (`@animate-ui/react@2.4.1`, `motion@14.6.0`, `radix-ui@1.8.1`, `cmdk@1.1.1`, `recharts@3.10.1`, `lucide-react@1.61.0` are already installed). External registry components are copied in as clean project source (with a 2-line provenance header, gradients/glows stripped, icons unified to `lucide-react`, motion bound to `lib/motion.ts`), while Animate UI primitives are imported directly from `@animate-ui/react`.

| # | Library | Components used | Exact job on the two pages | Source / install path & unslop adaptation |
| --- | --- | --- | --- | --- |
| 1 | **shadcn/ui** (`ui.shadcn.com`) | Existing: `Command`, `Table`, `Field`, `Item`, `Kbd`, `Chart`, `InputOTP`, `Empty`, `ButtonGroup`, `InputGroup`. New: `ContextMenu`, `HoverCard`, `RadioGroup`, `Spinner`, **`Accordion`**, **`NativeSelect`** | Keyboard student picker (`Command` + `Kbd`), grid row menu (`ContextMenu`), quick student peek (`HoverCard`), conflict and import picks (`RadioGroup`), short waits (`Spinner`), Upload step 3 groups New / Updated / Needs a look / Unchanged (`Accordion`), the phone's own wheel picker for year and centre below 768px (`NativeSelect`). | `npx shadcn@latest add context-menu hover-card radio-group spinner accordion native-select` (overlays use `glass-panel`). Not used: `combobox`, `toast`, `questionnaire`, `resizable`, because each adds a package. |
| 2 | **React Bits** (`reactbits.dev`) | Existing: `Stepper`, `Counter`, `AnimatedList`. New: `StatusMark`, **`FlipCard`**, **`RubberSegment`**, **`SwipeRow`** | `StatusMark`: save state beside every mark box (ring, arc, tick, offline dot, clash). `FlipCard`: turn the Answer Slip over, like a real paper, to read its history on the back. `RubberSegment`: the `MCQ / Essay / Both` switch. `SwipeRow`: on phones, swipe a student row for Did not write and Give to, with the same actions in the row menu. `Stepper`: both wizards. `Counter`: the slip total. `AnimatedList`: Just marked. | Copied into `components/reactbits/{status-mark,flip-card,rubber-segment,swipe-row}.tsx`. All use `motion` only, once `SwipeRow`'s hugeicons become lucide. `Folder` was dropped: it is 2,461 lines and draws on canvas. |
| 3 | **Aceternity UI** (`ui.aceternity.com`) | Existing: `FileUpload`, `StatefulButton`. New: `TooltipCard`, `MultiStepLoader`, **`StickyBanner`**, **`Keyboard`**, **`Timeline`** | `FileUpload`: both uploads. `StatefulButton`: Save, Share out, Import. `TooltipCard`: why a row was matched. `StickyBanner`: one line under the top bar when the exam is locked, or after 10 seconds offline. `Keyboard`: the shortcuts sheet, with the real keys lit. `Timeline`: the mark history on the back of the slip. `MultiStepLoader`: only for the checks and saves that send several requests, and only after 400 ms. Reading the file takes about 15 ms, so it gets no loader. | Copied into `components/aceternity/{tooltip-card,multi-step-loader,sticky-banner,keyboard,timeline}.tsx`. Gradients removed, tabler icons become lucide. `Keyboard` loads only when the sheet is opened. |
| 4 | **Animate UI** (`animate-ui.com`) | Installed `@animate-ui/react@2.4.1`: existing `Dialog`, `Drawer`, `Popover`, `Tooltip`, `SlidingNumber` + new imports: `AutoHeight`, `Highlight`, `CopyButton`, `PinnedList`, **`BottomNavigation`**, **`ScrollFade`**, **`AvatarGroup`**, **`Checkbox`** | `SlidingNumber`: live counts in the top bar and Results. `AutoHeight`: match cards, slip remarks, scatter plot. `Highlight`: the gliding active row in search and Team. `CopyButton`: student ID and, for Operators, email. `PinnedList`: pin To check students and priority centres. `BottomNavigation`: the four desk views on phones, under the thumb. `ScrollFade`: soft edges on filter chips and the Series Matrix when they scroll. `AvatarGroup`: who is marking this exam. `Checkbox`: row selection and upload years. | Imported from `@animate-ui/react/primitives/*`, never copied. |
| 5 | **Beautiful UI** (`beautifului.dev`) | New: `ApprovalCard`, `DiffTable`, `TaskRows`, **`RecommendationCard`**, **`RecordsTable`**, **`InsightCards`**, **`FineTuneCard`** | `DiffTable`: Upload step 3, old value beside new. `ApprovalCard`: match rows that need a choice, and clashes. `RecommendationCard`: the best match for a To check student, with a meter showing how close the name is. `RecordsTable`: the ranked list in Results, with sortable headings and tags. `InsightCards`: up to three findings in Results, worked out by fixed rules, such as `Essay is 12 points below MCQ`. `FineTuneCard`: pass mark and grade steps in Open exam, showing how many students would pass once marks exist. `TaskRows`: each member's progress. | Copied into `components/beautiful-ui/{approval-card,diff-table,task-rows,recommendation-card,records-table,insight-cards,fine-tune-card}.tsx`. Chat chrome, sparkles and number hotkeys removed. No AI is used anywhere. |
| 6 | **Rare UI** (`rareui.com/components`, `swamimalode07/rare-ui`) | New: `ModelPicker` (as `PillSwitcher`), `TaskList` (as `Checklist`), `GitHubActivity` (as `SeriesMatrix`), `DeleteButton`, **`FolderComponent`**, **`OtpInput`** | `PillSwitcher`: exam in the top bar, centre on the slip. `Checklist`: the checks before an exam opens. `SeriesMatrix`: a student's grades across RFP exams. `DeleteButton`: asks again in place, for clearing a mark and taking an unmarked student off the exam. `FolderComponent`: the empty Student details page; it opens when a file is dragged over it. `OtpInput`: typing an ID into the six index boxes. | `npx shadcn@latest add swamimalode07/rare-ui/<name>` into `components/rare-ui/*`. All use `motion` only. **Its licence requires a visible credit link to rareui.com and its copyright notice kept in the source**, so the README Credits section links to it (no page in the app). Not used: `family-drawer`, `toast`, `duration-picker`, because each adds packages. |
| 7 | **Magic UI** (`magicui.design/docs/components`) | New: `AnimatedCircularProgressBar`, **`StripedPattern`** | `AnimatedCircularProgressBar`: each member's progress in Team. `StripedPattern`: hatching that always means `no mark yet`, in progress bars, the paper count and the Cohort strip's `No ID` share, so waiting never looks like zero. | Copied into `components/magicui/{circular-progress,striped-pattern}.tsx`. Dropped: `NumberTicker` (the app already has three rolling numbers) and `BlurFade`. **Excluded:** `BorderBeam`, `Meteors`, `SparklesText`, `ShineBorder`, `Particles`, `Confetti`. |
| 8 | **21st.dev** (Kibo UI and Origin UI parts listed there) | New: `SyncStatus` (Kibo `Status`), `FilterBar`, `SuffixNumberInput` (Origin UI), `SelectionDock`, **`Choicebox`** (Kibo), **`RelativeTime`** (Kibo) | `SyncStatus`: `Synced`, `Saving 3`, `Offline, 4 waiting`, `1 clash`, `2 need a look`. `FilterBar`: status filters in All students. `SuffixNumberInput`: the mark box with `/ 50` inside. `SelectionDock`: actions for the selected rows. `Choicebox`: large described choices, such as what a blank mark means and which marks to keep. `RelativeTime`: `Last mark 4 min ago` in Team. | Copied into `components/21st/{sync-status,filter-bar,suffix-number-input,selection-dock,choicebox,relative-time}.tsx`. Kibo is MIT (`shadcnblocks/kibo`). Read the licence of any other 21st.dev part before copying it; if it is missing, build the pattern ourselves. |
| 9 | **Liquid Glass** (looks from `liquidglassdesign.com/ui`, patterns from the MIT kit `bilalgursen/liquid-glass`) | New: `SlideToConfirm`, `LiquidLensTabs` (upgrading `GlassTabBar`), **`GlassToast`** | `SlideToConfirm`: lock or unlock an exam, only there, with Enter and Space for the keyboard. `LiquidLensTabs`: the `Mark / All / Results / Team` switch. `GlassToast`: stacked messages with Undo after Share out, Give to, Set centre and Did not write. | `liquidglassdesign.com/ui` is a picture gallery with nothing to install. The MIT kit is a different site, and its parts need a 3,576-line canvas engine, so we rebuild the behaviour on our own glass in `components/liquid-glass/{slide-to-confirm,liquid-lens-tabs}.tsx`. `GlassToast` restyles the installed Sonner. |

---

## Screen blueprints

### 1. Student details (`/admin/student-details`)

```text
Student details                                     [ Upload details ]  [ Add student ]
Cohort health: [==== 2027 A/L 557 (133 no ID) ====|========= 2026 A/L 2,777 =========|== 2025 ==]  [ 4 To check ]

+-- sticky glass-bar ------------------------------------------------------------------------+
| [ /  Search name or ID               ]  [ 2027 A/L v ]  ( All | No ID | To check ) [Hall v]|
+--------------------------------------------------------------------------------------------+

 9 9 0 0 0 1   Student name          Kalutara   Universe - Homagama   2027 A/L    7 papers   | +-- glass-panel Inspector -------+
 - - - - - -   Student name          Ratnapura  Online                2027 A/L    No ID yet  | | 9 9 0 0 0 1  [Copy]            |
 - - - - - -   Walk-in student       Gampaha    Vidula - Horana       2027 A/L    To check   | | Student name · 2027 A/L        |
 ...                                                                                         | | Email (Operator only) [Copy]   |
                                                                                             | | Centre: Universe - Homagama    |
                                                                                             | | RFP Series Matrix:             |
                                                                                             | | [A][B][C][S][.][A]             |
                                                                                             | | Progress line vs class avg     |
                                                                                             | | (If To check: Merge suggestions|
                                                                                             | |  via ApprovalCard)             |
                                                                                             | +--------------------------------+
                                                                                             | | [ Edit ]    [ Merge duplicate ]|
                                                                                             | +--------------------------------+
```

**Three-step Details Upload (`StepSheet` + `Stepper` + `FileUpload` + `MultiStepLoader` + `DiffTable`):**
1. **File:** Drop `.xlsx` or `.csv` onto `FileUpload` (or directly onto the empty-state Rare UI `FolderComponent`). Client-side parser auto-detects columns by heading (`Student name`, `Email`, `Student index`, `Exam year`, `District`, `Papers written`), ignoring any `Summary` tab.
2. **Years:** Shows counts + `No ID` totals per exam year; `2027 A/L` and `2026 A/L` pre-checked, `2025 A/L` unchecked by default.
3. **Changes:** Dry-run preview (`save: false`) in 500-row chunks with `MultiStepLoader`, grouped in an `Accordion` into **New**, **Updated** (`DiffTable`: old value beside new value), **Needs a look** (same ID on two emails, changed ID, or file duplicates — never auto-saved), and **Unchanged** (count only). Re-uploading weekly is 100% idempotent: matches by email first, then by ID (clearing `to_check = false` and attaching email when a marker-added student arrives in the official sheet), never deletes records, and never wipes non-empty fields with empty cells.

### 2. Marks desk (`/admin/marks`)

Opens immediately on the last-used exam (URL → `marks_exam` cookie → nearest open exam) with zero layout shift.

```text
+-- sticky glass-bar ------------------------------------------------------------------------------------+
| [ RFP 07 · Open v ]   MCQ 41/72 · Essay 12/72   ● Synced    (( Mark | All | Results | Team ))    [···] |
+--------------------------------------------------------------------------------------------------------+

Mode: ( MCQ | Essay | Both )   Hall: [ Universe - Homagama  @ ]                 [ Log my marking (14) ]

+-- 65% Answer Slip (solid matte surface) -------------------+  +-- 35% Just marked (AnimatedList) ------+
| [ /  Type ID ending (0001) or name                 Enter ] |  | 9 9 0 0 0 1   30    21.75   ✓          |
|                                                            |  | 9 9 0 0 0 2   21    --      ✓          |
| +--------------------------------------------------------+ |  | 9 9 0 0 0 3   36    28.5    ✓          |
| | 9 9 0 0 0 1                  [ Universe - Homagama v ] | |  | ... (last 8, click to reopen)          |
| | Student name · Kalutara      Assigned: You (Marking)   | |  +----------------------------------------+
| |                                                        | |
| | MCQ                          SE & Essay                | |
| | [  30    / 50 ]  ✓           [  21.75  / 50 ]  ✓       | |
| | ( Did not write  N )         ( Did not write  N )      | |
| |                                                        | |
| | + Add remark (optional)                                | |
| |--------------------------------------------------------| |
| | 51.75 / 100  Full paper [ S · Pass ]    Turn over  Enter | |
| +--------------------------------------------------------+ |
+------------------------------------------------------------+
```

- **Mark view:** Keyboard-only zero-mouse flow (`ID/name → Enter → mark → Enter → search refocused`). Sticky hall selector (`@` in an empty search), `?` in an empty search opens the shortcuts sheet, `↑` in empty search reopens last student, `N` in empty mark box marks `Did not write`, `Esc` clears without saving. If unlisted, `"Add as new student (To check)"` creates the row inline and keeps the marker moving. On 390px phones: full-width slip, 48px decimal inputs, floating `glass-bar` bottom action dock (`Did not write` / `Save & next`).
- **Finishing a pile:** when a marker's last waiting paper is saved, the slip gives way to a short summary: papers marked, time taken, the paper count for that centre, and one button, `Log my marking`. No confetti.
- **Resuming:** coming back opens on the same exam, part and centre, with the last eight papers still in Just marked.
- **All students view:** High-density solid spreadsheet grid (memoised rows, `content-visibility: auto` over 150 rows), Excel arrow/Enter/Tab navigation, multi-row column paste from Excel with confirmation preview, Origin UI `FilterBar` (`All | Mine | Waiting | One part left | Done | Did not write | To check` + Centre + Search), row `ContextMenu` (`Assign MCQ/Essay/Full`, `Change centre`, `Remark`, `Did not write`, `History`), and multi-select floating `glass-pill` `SelectionDock`.
- **Team view:** Operator command centre with unassigned-papers banner, Beautiful UI `TaskRows` per member showing PA ICT **System Role badges**, calm `Day off` indicators, `AvatarGroup` of who is marking, the **Paper count** strip (`Online 40 received, 38 marked`), MCQ & Essay counts, last activity time, and Magic UI 40px `AnimatedCircularProgressBar`. Clicking a member opens their Inspector to inspect/re-assign Waiting papers. **Share out** dialog splits waiting papers by part & centre (Online or physical hall) in contiguous ID-ordered blocks with even or custom counts and live preview.
- **Results filter:** `Everyone | Full paper | One paper` changes the figures and charts, never the ranks. It lets an admin see the Full paper average without the one-paper students lowering it.
- **Results view:** Four quiet numbers-only KPI cards (`Marked`, `Pass rate`, `Average`, `Highest`) → asymmetric **2/3 Grade-Coloured Score Distribution Chart** (with Pass & Average lines) beside a **1/3 Ranked Breakdown List** (toggle `Grades` | `Centres`, thin bars, zero competing second chart) → up to three `InsightCards`, shown from 10 complete students → collapsible `AutoHeight` MCQ-vs-Essay scatter disclosure → full Ranked Ledger table (`Overall rank`, `Centre rank`, `IndexBoxes`, MCQ, Essay, final mark, what they wrote, grade, pass/fail) in a sortable `RecordsTable`. Operators also see `12 of 72 second-checked, 1 corrected` and a **Check some papers** button.

---

## Non-lagging performance & speed budgets

Members mark stacks for an hour straight, often on mid-range Android phones over 4G. Every interaction is budgeted and measured on a production build with 400 invented students, 4× CPU slowdown, and Slow 4G:

| Interaction | Strict limit | Engineering guarantee |
| --- | --- | --- |
| Keystroke to painted character (400-row grid, 4× CPU throttle) | `< 50 ms` (target `< 16 ms`) | Row-level `React.memo` keyed by `(sheetId, rowVersion)`; per-cell local buffer; zero grid re-renders on keystroke. |
| In-memory student search across 3,000 students | `< 10 ms` (budget `< 50 ms`) | Pre-normalized `SearchIndex` loaded once for the exam year; zero network requests per keystroke; server fallback (`findStudentsAction`) fires only when `< 3` matches exist. |
| `Enter` on last mark → search box ready for next paper | `< 100 ms` (target `< 30 ms`) | Optimistic queue + instant state reset + synchronous focus return; 220 ms slip exit runs non-blocking after focus moves. |
| Switching view (`Mark / All / Results / Team`) | `< 100 ms` | All 4 views share one in-memory exam store; view change runs in `startTransition`; `Recharts` & Excel parser lazy-loaded via `next/dynamic` only when opened. |
| Page navigation between Student details & Marks desk | `< 1 s` first content on 4G | Server reads exam/view/centre/part cookies so SSR matches first paint; matching-shape loading skeletons give `CLS = 0`. |
| Parsing `RFP-student-Details` (4,924 rows) in browser | `< 1 s` | Zero-dependency streaming `DecompressionStream` parser (`lib/fees/xlsx.ts`, measured ~15 ms on Apple Silicon), so it shows no loader. |
| Live collaboration updates from other markers | Zero jank | 15-second delta poll (`mark_changes(exam, since)`, which looks back 5 seconds so a slow save is never missed) paused when tab is hidden; merges silently without touching any cell currently queued locally. |
| JavaScript the Mark view loads before typing can start | `≤ 120 KB` compressed on top of the app shell | Only the Mark view's parts load first. All students, Team, Results, both wizards, the shortcuts sheet, history and charts load when opened. |
| Layout shift on load & view switch | `0` (`CLS = 0`) | Cookie-backed initial state + fixed-height skeletons + `content-visibility: auto` with `contain-intrinsic-size`. |

---

## Out of scope for this build

- Automated WhatsApp/SMS/email broadcasting of marks to students or parents.
- OCR / photo scanning of paper cover sheets or OMR bubble sheets.
- Per-question sub-mark breakdowns (marks are recorded per exam part, e.g., MCQ and SE & Essay).
- `.xlsx` export generation. Exports are CSV files. The LMS file copies the owner's sample exactly (`"Index","Marks"`, every value in quotes, no BOM). The Excel file has a BOM, and its columns and filters are chosen in the export window.
- Any modification to `Concession students`, `Student results`, or `A/L Results`.

---

## Delivery phases

1. **Phase 1 — Student details (`feature/student-details`):** Migration `093`, page access & nav folder, workbook reader, `/admin/student-details` page with Cohort Health Strip, `IndexBoxes`, 3-step Upload with `DiffTable`, `To check` fuzzy-merge reconciliation, and Student Dossier Inspector. Immediately useful standalone.
2. **Phase 2 — Marks desk (`feature/marks-desk`):** Migration `094`, scoring/search/offline outbox engines, `/admin/marks` with sticky liquid-glass command bar, `Mark` Answer Slip flow, `All` spreadsheet grid with paste & selection dock, `Team` role-aware assignment & days-off-aware Share Out, paper counts, and Lock exam (`SlideToConfirm`). Live marking can move off Excel here.
3. **Phase 3 — Offline Excel in & LMS CSV out (`feature/marks-excel`):** Deterministic matcher verified against `2027 RFP 04 Marks.xlsx`, 4-step Import wizard with `ApprovalCard` & `TooltipCard`, Remark-to-Centre mapper (`Universe` / `Vidula` / blank → `Online`), and broken-CSV-fixing LMS & Full Marks exports.
4. **Phase 4 — Results, student progress & pay (`feature/marks-results`):** Unslopped `Results` view (2/3 score distribution chart + 1/3 Grades/Centres list + ranks), second check of marks, `StudentProgress` line & `SeriesMatrix` in Student details Inspector, `Log my marking` server-matched pre-fill on `/work/marking`, and final speed/unslop/security sign-off.

---

## Settled with the owner on 12 December 2026

1. **Full marks:** MCQ 50 and SE & Essay 50, total 100, for every RFP exam.
2. **One paper:** many students write only MCQ or only Essay. That paper's mark is their final mark out of 100, with no scaling. Everyone is in one rank.
3. **Grades:** the A/L standard (A 75, B 65, C 55, S 35, F), with the real marks always shown.
4. **`Online`** already exists as an active centre, next to the three physical halls, so no migration is needed for it.

With these rules, the 72 students of RFP 04 come out as 5 A, 12 B, 8 C, 17 S and 30 F, so 42 pass. Of the 37 who wrote one paper, 9 get S and 28 get F. One paper is out of 50, so S is the highest grade it can reach. The average is 43.4 for everyone and 60.4 for the 35 who wrote the full paper, which is why Results has the Full paper filter.
