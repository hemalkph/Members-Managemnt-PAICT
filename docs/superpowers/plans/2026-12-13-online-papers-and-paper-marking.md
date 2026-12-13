# Online papers and marking on the Papers pages

> Status: waiting for the owner's approval. Nothing is built yet.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Students who write a paper online are brought onto the Marks desk from the paper's Google Form sheet, online markers mark their uploaded answers next to the mark box, and every paper's own page shows how its marking is going and its results.

**Architecture:** Each paper (the MCQ paper, the SE & Essay paper) gets one "Online answers" sheet link. The app reads that sheet, matches each row to a saved student by ID, then by email, and adds sure matches to the exam in the existing **Online** hall with the answer link kept on that student's mark. The Papers list and each paper's page read the same desk data the Results tab already uses. The two Papers pages are then redesigned around this, with each section loading on its own.

**Tech stack:** Next.js 16.4 App Router (read `node_modules/next/dist/docs` before route or streaming code), React 19, Supabase, Tailwind 4, motion, shadcn charts (Recharts), the component sets already in `components/` (aceternity, animate-ui, 21st, reactbits, fx, class-desk glass).

**Spec:** the owner's request of 2026-12-13 (this plan carries it; there is no separate spec).

## What the sheets look like (checked 2026-12-13, counts only)

| Column in the Form sheet | Used for |
|---|---|
| Timestamp | when the answer was sent; the newest wins if a student sends twice |
| Email Address | second way to match a student |
| FULL NAME | shown in "Needs a look" only |
| Student Index (the long Sinhala heading) | first way to match; found by the word "Index" |
| Upload the paper | the answer file on Google Drive |
| WhatsApp, Medium, Class, District, School, difficulty rating | not used |

- MCQ sheet: 34 rows. Essay sheet: 27 rows. 23 students are in both.
- 36 of 37 IDs match a saved student once a leading `#` is removed; one ID is a digit short. 34 of 38 emails match.
- Both sheets can be read by anyone with the link, WhatsApp numbers included.
- The **Online** hall already exists and has one marker.

## Decisions (open to change before building)

1. **The link lives on the paper.** A main admin or Operator pastes the sheet link on the MCQ paper and on the SE & Essay paper. The paper's part decides which mark it fills: MCQ paper to the MCQ part, SE & Essay paper to the other part.
2. **Sure matches go in automatically.** A row is sure when its ID matches a saved student and the email does not point to someone else, or there is no ID match but the email matches exactly one student. Sure rows are added to the exam in the Online hall. Nobody is created from the sheet.
3. **The rest waits in "Needs a look"** for an Operator: unknown or mistyped IDs, an ID and an email that point to two different students, and a student who is on the exam in another hall. Each row has "This is…" (pick a saved student) and "Skip".
4. **A student already on the exam in a physical hall stays in that hall.** Their online answer is still attached, and an Operator sees them in "Needs a look" because writing twice is unusual.
5. **When it runs.** "Check the sheet" on the Marks desk (Operators, main admins, Online markers). Also, when an Online marker or an Operator opens the Online hall, at most once every 5 minutes, it runs on its own and adds only sure rows. "Last checked 2 min ago, 3 new" is shown.
6. **Answers open beside the mark.** A marker sees an "Answer" button on rows with an uploaded file. On a computer it opens in a side panel next to the mark boxes, and on a phone it opens full screen with the mark box fixed at the bottom. The file is fetched by the app's Google account, so markers do not need their own Google access. If the app cannot reach the file, it shows "Open in Google Drive" instead.
7. **Reading the sheet.** The app first reads it with its own Google account (the one used for Drive videos). If the sheet is not shared with that account, it falls back to the public link. Recommended: share the sheet and the Form's upload folder with the app's Google account, then turn the public link off, so WhatsApp numbers are not open to anyone with the link.
8. **Who sees marking on the Papers pages.** People who can open the Marks desk (markers, Operators, main admins) see the Marking section with marks and answers. Everyone else who can open the paper sees only "Marking 212 of 347".
9. **Not in this build:** filling student details from the Form (district, school), WhatsApp messages to students, marking inside the PDF, Form answer keys or auto-graded quizzes.

## Design direction (unslop)

- **Product.** The desk where the PA ICT class team writes, checks and hands over each exam paper, and then marks it.
- **Character.** Steady, exact, a little warm.
- **World.** An exam office: bundles of answer scripts, a red marking pen, the hall list on the wall.
- **Moments.** (1) The paper's Marking card: one hall-by-hall progress chart and the grade spread, in full colour, one colour per hall and per grade. (2) The answer script, shown large beside the mark boxes.
- **Signature.** The paper's route of stages as one plain line, where each finished stage gets a small stamp. The stamp appears nowhere else.

### Audit of the current pages (from code; the pages need a login)

Papers list (`app/(app)/admin/papers/page.tsx`)
- Four stat cards of equal size, each with an icon and its own tone colour, in a row. It reads as a template.
- The heading animates in with BlurText, and Stickers sit beside it.
- The WhatsApp groups card has a long description with a dash.
- A paper row shows stages, not where the paper actually is (writing, at the hall, marking, results out).

Paper page (`app/(app)/papers/[id]/page.tsx`, 754 lines)
- Six `font-semibold` headings. The house rule is weights 400 and 500 only.
- Gradients in `my-stage-panel` (5), the route, the desk sheets and the stamp. There is a glow in `JourneyBeam` and rotated sheets in `fx/desk`.
- A floating dock and several animated layers on one page.
- Everything is fetched before anything shows, so the page appears all at once after the slowest query.

### Component sets: what goes where

Every set is used where it does a job. Pieces that only decorate (meteors, sparkles, border beams, spotlights, background beams) are left out, because they slow the page and pull the eye from the marks.

| Set | Used for |
|---|---|
| shadcn | Chart (radial bars per hall, grade bar), Tabs, Sheet for the answer panel on phones, Table, Skeleton, Progress |
| Animate UI | Sliding numbers for counts, tab highlight that moves between tabs |
| Magic UI | Number ticker on the marked count, animated circular progress for one hall |
| Aceternity | Timeline for the paper's route (already in `components/aceternity`) |
| React Bits | Count up on the result average; BlurText is removed from headings |
| 21st.dev | Sync status and relative time for "Last checked 2 min ago" (already in `components/21st`) |
| Liquid glass | Only the floating bars: the top tab bar and the phone bottom bar (`glass-bar`, `LiquidRim`) |
| Beautiful UI, RareUI | Looked through during the build for a stats block and a table layout. RareUI needs `npx shadcn@latest mcp init --client claude`, which changes Claude's settings, so it is asked for first |

## Global Constraints

- Weights 400 and 500 only. No `transition-all`, `hover:scale`, `animate-pulse`, italic, uppercase tracked labels, dash placeholders or "!". No emoji, glows, hue gradients or coloured left-border strips. Rich multi-colour charts stay.
- Inputs 16px on phones. No sideways scroll at 390px. Light and dark both checked.
- Motion only on `transform` and `opacity`, and none with `prefers-reduced-motion`.
- Every section of the two Papers pages streams in its own `Suspense` with a skeleton of the same height, so nothing jumps.
- Migration 100 is safe to run twice. Every UPDATE has a WHERE. The owner runs it in the Supabase SQL Editor.
- No real student names, IDs or emails in code, tests or docs. Made-up IDs from 990001, `@example.test`.
- The app's Google account key is never shown or logged.

## Review Focus

1. A mistyped ID with a correct email (`#990001`, or `99000` a digit short): lands in "Needs a look", never a wrong student.
2. The same student sends twice: one mark, the newest file, "Sent 2 times" shown.
3. The sheet's columns are renamed or reordered: columns are found by heading words. If one is missing, the check stops with "This sheet has no Index column".
4. A marker without the Online hall cannot run the check or open answers from that hall.
5. The automatic check runs in two tabs at once: a student is still added once (the `unique (exam_id, student_id)` row already guards this).

---

### Task 1: Migration 100 and the sheet reader

**Files:**
- Create: `supabase/migrations/20270121000100_online_answers.sql`, `lib/marks/online-sheet.ts`, `tests/unit/marks-online-sheet.test.ts`, `tests/db/marks-online.test.ts`
- Modify: `lib/supabase/database.types.ts`, `lib/work/drive.ts` (export the token helper only)

**Produces:**
- Columns: `papers.answers_sheet_url text` (Google Sheets link only), `papers.answers_checked_at timestamptz`, `mark_entries.answer_url text`, `mark_entries.sent_at timestamptz`, `mark_entries.sent_count int not null default 0`.
- `mark_online_bring_in(p_paper uuid, p_rows jsonb, p_save boolean) returns jsonb` with groups `{ added, attached, look, same }`. Each look row has a `reason` of `unknown_id`, `two_students`, `other_hall` or `no_match`. On save it adds only sure rows, unless a row carries `student` (an Operator's pick). It needs an Operator or main admin, or a marker of the hall named Online.
- `parseAnswerSheet(csv: string): { rows: AnswerRow[]; missing: string[] }` where `AnswerRow = { rowNo, sentAt, email, name, studentNo, fileId }`. `studentNo` has `#` and spaces removed and is upper-cased.
- `readAnswerSheet(url: string): Promise<string>`: the app's Google account first, then the public CSV link. It throws `SheetError("not_shared" | "not_a_sheet")`.

**Tests first (made-up rows):**
- [ ] `#990001` reads as `990001`; a heading in Sinhala that contains "Index" is found
- [ ] a missing Upload column is reported in `missing`
- [ ] two rows for one ID keep the newest, `sent_count` 2
- [ ] the ID matches one student and the email another: `look`, `two_students`
- [ ] an unknown ID with a matching email: `look`, `unknown_id`
- [ ] a student in another hall: answer attached, `look`, `other_hall`, hall unchanged
- [ ] a marker without the Online hall is refused. Running the same rows twice adds nobody new

### Task 2: Check the sheet on the Marks desk

**Files:** `lib/actions/marks.ts` (`checkOnlineAnswersAction(paperId, picks?)`), `components/marks/online-check-dialog.tsx` (new), `components/marks/top-bar.tsx`, `components/marks/workspace.tsx`

- The button "Check the sheet" shows when the exam has a paper with a sheet link. With two papers it checks both, one after the other.
- The dialog has the groups "Added", "Answer attached", "Needs a look" (each with "This is…" and "Skip"), and "Already in". The button reads "Add 3 students".
- The automatic run happens when the Online hall is opened, at most every 5 minutes (from `answers_checked_at`), with sure rows only. A toast reads "3 students added from the online sheet".
- Tests: the action refuses a marker of another hall, and the five-minute gap is respected.

### Task 3: Answer beside the mark

**Files:** `app/api/marks/answer/[sheet]/[part]/route.ts` (new), `components/marks/answer-panel.tsx` (new), `components/marks/marks-grid.tsx`, `components/marks/mark-view.tsx`

- The route streams the Drive file with the app's Google account, only to someone who can see that student's mark. It sends `Cache-Control: private, max-age=600`, and returns 404 with "Open in Google Drive" for files it cannot reach.
- On a computer the panel is a resizable side panel: PDF in the browser's viewer, images with zoom (the aceternity Lens, already installed). On a phone it is a full-screen Sheet with the mark box fixed above the keyboard. The next and previous answers are one key away (the existing `j` and `k`).
- Tests: the route refuses a marker of another hall and an id that is not a Drive id.

### Task 4: Marking on the Papers pages

**Files:** `lib/papers/marking.ts` (new: `getPaperMarking(supabase, examId, part)`), `components/papers/paper-marking.tsx` (new), `components/papers/paper-row.tsx`, `app/(app)/papers/[id]/page.tsx`, `app/(app)/admin/papers/page.tsx`, the paper settings dialog for the sheet link

- `getPaperMarking` reuses `summarise` and `byHall` from the Results tab, so the numbers match the desk.
- Paper page, Marking card: marked out of total, a radial bar per hall (Online included) in hall colours, the grade spread A/B/C/S/F, average and pass rate, waiting papers per marker, the online answers list (student, sent at, mark, "Answer"), and "Open on Marks desk".
- Papers list: each row gets one quiet line, "Marking 212 of 347" or "Results ready", and a thin progress bar.
- People without Marks desk access see only the count line.
- Tests: the count line for a paper whose exam is not on the desk ("Not on the Marks desk yet"); marks hidden without access.

### Task 5: Redesign the two Papers pages

**Files:** `app/(app)/admin/papers/page.tsx`, `app/(app)/papers/[id]/page.tsx` (split into section components under `components/papers/`), `components/papers/my-stage-panel.tsx`, `components/papers/paper-route.tsx`, `components/fx/*` used only here

- Papers list: one wide "This week" strip (papers due, at the hall, being marked) above the groups, in place of four equal stat cards. Each group is a dense list with the stage route as one line. The WhatsApp groups card moves into a settings sheet.
- Paper page: the title and a one-line state ("At the hall on 14 December, marking 40%") on top. Then the route as an Aceternity timeline with stamps on finished stages, the Marking card as the moment, and files and notes in tabs.
- Remove gradients, the glow, rotated sheets, BlurText and the floating dock. Headings go to weight 500.
- Every section streams on its own. Charts load with `next/dynamic` after the numbers. Check speed before and after with a Lighthouse run on a phone profile; the goal is no section waiting on another.
- Check: 390px and 1280px, light and dark, keyboard focus, reduced motion. Screenshots with made-up data on a preview page that is deleted before commit.

### Task 6: Checks

- [ ] `npx tsc --noEmit`, `npx eslint .`, `npx vitest run`, DB tests (`PG_BIN=/opt/homebrew/bin`, UTF-8 locale), `npm run build`
- [ ] Both real sheets run through the check in a local database, counts only, then the temporary test is deleted
- [ ] The owner runs migration 100. A read-only check confirms the functions and columns, then the branch is pushed on "yes, push"
