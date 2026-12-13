# Add students as their papers arrive

> Status: approved and built on 2026-12-13.
> For agentic workers: use superpowers:executing-plans. Read the spec `docs/superpowers/specs/2026-12-12-marks-desk-design.md` first.

**Goal:** An exam starts with no students. Operators and markers search the saved list by ID or name and add only the students who have a paper. Everyone marking the exam sees each student once.

**Why:** Not everyone sits every exam. Adding the whole year fills the list with empty rows.

## What exists already

| Need | Today |
|---|---|
| One saved list for every exam | `mark_students`. Exams only point to it through `mark_sheets` |
| Kept after an export | Export only reads. Locking and `mark_exam_remove` leave `mark_students` alone too |
| A student once per exam | `unique (exam_id, student_id)`, and a known ID gives back the saved student |
| Others see an added student | Every open desk looks for news every 15 seconds |
| Search by ID or name | `StudentSearch` in the Mark view, also finds other exam years |
| Add without marking first | Operators only, by pasted IDs, by hall or the whole year |

## Decisions

- Added means "a paper is here". A student who did not sit the exam is never added, so they have no row, no rank and no line in the export.
- "Did not write" stays for someone who wrote only one of the two papers.
- Markers add students only into their own halls. Operators add into any hall.
- The search shows ID, name, exam year, district and hall. It does not show emails: those stay with Operators.
- The choice that adds a whole year or hall is removed. Pasting a list of IDs stays, for Operators.
- "All students" is renamed "Students", because it no longer means everyone.

## Global constraints

- Migration is safe to run twice, pasted by the owner, and run before the merge. Old code must keep working with it.
- Inputs 16px on phones, no sideways scroll at 390px, no accent strips, sentence case, no "!".
- Made-up students only in tests (IDs from 990001).

## Task 1: Database

**Files:** create `supabase/migrations/20270120000099_marks_add_students.sql`; test `tests/db/marks-add-students.test.ts`; update `lib/supabase/database.types.ts`.

**Produces:**
- `mark_sheets_add(p_exam uuid, p_students uuid[], p_centre uuid) returns integer`, same signature. It now asks for `mark_require_entry()` instead of an Operator. Someone who is not an Operator must give one of their own halls, up to 200 students at a time.
- `mark_sheets_take_off(p_exam uuid, p_students uuid[]) returns integer`, Operators only. Deletes the sheets where every entry is `waiting`, gives how many, and writes one activity line. It holds the exam with `mark_hold_exam(p_exam, true)`, so a mark being saved is never lost.

**Tests first:**
- [ ] a marker adds two students into their hall, and the count is 2; again gives 0
- [ ] a marker is refused for another hall, for no hall, and with no halls at all
- [ ] two markers add the same student: one sheet, the first hall stays
- [ ] taking off 3 students, one with a mark and one "Did not write", removes 1
- [ ] a marker cannot take students off in bulk; a locked exam refuses both
- [ ] after taking off and after `mark_exam_remove`, `mark_students` has the same rows

## Task 2: The Add students window

**Files:** rewrite `components/marks/add-sheets-dialog.tsx`; modify `components/marks/student-search.tsx`, `components/marks/workspace.tsx`, `components/marks/top-bar.tsx`, `components/marks/marks-grid.tsx`, `lib/actions/marks.ts`.

**Consumes:** Task 1. `addSheetsAction` changes from `"operate"` to `"enter"`.

```
Add students to RFP 07                          x
[ Search | Paste IDs ]            Paste IDs: Operators only
[ 0393________________________ ]
  270393  Sample Student     2027 A/L, Kandy
  270389  Other Student      On this exam
  + Add as a new student
To add
  270393 Sample Student  x    270401 Third Student  x
Hall  [ Online v ]
                              [Cancel] [Add 2 students]
```

- [ ] Choosing a student puts them under "To add" and clears the search, ready for the next ID
- [ ] A student already on the exam says "On this exam", and choosing them opens their slip
- [ ] The hall starts on the hall of the desk, and a marker sees only their own halls
- [ ] An "Add students" button shows above the list for everyone who can enter marks
- [ ] `desk.refresh()` after adding, so the rows show at once
- [ ] Remove the whole year and hall choice, and the code only it used

## Task 3: No double students

**Files:** modify `components/marks/add-student-dialog.tsx`; pure helper `sameName(name: string, found: StudentLite[]): StudentLite[]` in `lib/marks/names.ts`; test `tests/unit/marks-names.test.ts`.

- [ ] Before saving a new student, look the name up with `findStudentsAction`. This asks the database, so it also finds someone another marker added a moment ago
- [ ] On the same name, show those students with "Use this student", and "Add as a different student" below
- [ ] The test: same words in the same order match whatever the capitals and spaces; a different name does not

## Task 4: Take off students with no marks

**Files:** modify `components/marks/marks-grid.tsx` (selection dock), `components/marks/bulk.ts`, `lib/actions/marks.ts`, `lib/core/validation.ts`; test `tests/unit/marks-actions.test.ts`.

- [ ] Operators get "Take off" for the chosen students, with a confirmation: "Take 347 students with no marks off RFP 05? They stay in Student details."
- [ ] Students with a mark or "Did not write" are kept, and the message says how many

## Task 5: Names, checks and release

- [ ] Rename "All students" to "Students" in the desk, and reword the empty list: "Add a student when their paper arrives"
- [ ] Browser check with made-up data at 390px and 1280px: search, add two, another marker's student, a new student with a known name, take off
- [ ] `npx tsc --noEmit`, `npx eslint .`, `npx vitest run`, the database tests, `npm run build`
- [ ] The owner runs migration 099, it is checked read-only, then push on their word

## Review focus

- Two people add the same student within one 15 second look: one row, no error
- A student is taken off while a marker has their slip open and types a mark: the mark saves and the student comes back
- The search list inside the window is not cut off on a phone with the keyboard open
- An exam with nobody on it: Team, Results, Share out papers and Export still open

## Not in this plan

- Live updates faster than 15 seconds
- A separate attendance list of who was absent
