# Daily student uploads

> Status: approved and built on 2026-12-13.
> For agentic workers: use superpowers:executing-plans. Build on a new branch from `origin/main`, after "Add students as their papers arrive" is merged.

**Goal:** A main admin or an Operator uploads the LMS sheet every day, small or full size. New students are added. Students who are saved already are left as they are.

## What exists already

Student details, "Upload details", does most of this today.

| Need | Today |
|---|---|
| Only main admins and Operators | Yes, checked by the page and by the database |
| Find who is saved already | Yes, by email first, then by student ID |
| Add only the new ones | Yes. The same file twice adds nobody the second time |
| Big sheets | Yes, sent 500 students at a time. A dropped connection carries on where it stopped |
| One student on many class rows | Counted once |
| Two people uploading at once | One waits for the other, so nobody is added twice |
| Leave saved students alone | **No.** A name, exam year or district that differs is replaced by the file's |
| Same person with a new email and no ID | **No.** Added again as a new student, with no warning |

Checked on 2026-12-13 by comparing the two LMS files of 2026-12-12 on this computer:

- The class file has 399 students, which is the list saved now. The full list has 4,924.
- 396 of the 399 are in the full list and would be recognised by email.
- 4,528 would be new: most are 2025 and 2026 A/L.
- 12 of those new ones have the same name and exam year as a saved student.
- None of the 396 has a different name, year or ID. All 399 have no district, and the full list has it.

## Decisions

- **Saved students are ignored.** Their name, exam year and district are never replaced by an upload.
- **Empty details are filled in.** 26 saved students have no ID and all 399 have no district. When the file has it, it is added. Nothing typed by a person is lost.
- **Papers written** follows the file quietly. It is the LMS's own count and nobody can edit it here.
- **A student waiting in "To check"** (added by a marker from a paper) takes the file's details when the ID matches, because the file is the official record. This works today and stays.
- **Differences are shown, not saved.** One tick, off at first, uses the file's details for them. Needed when a student moves to another exam year.
- **Same name, and one of the two has no ID:** not added until someone ticks the student. Two students with the same name and two different IDs are two people, so they are added without asking.
- **Nobody is removed** because they are missing from a file. A daily sheet can be only part of the list.
- The exam years are still chosen on every upload. 2026 and later are ticked at first, so the full list would add about 2,700 students of 2026 A/L unless that year is unticked.

## Global constraints

- No database file. The rules run through the existing `mark_students_import(p_rows, p_save)`.
- Nothing is saved before the last button is pressed.
- Inputs 16px on phones, no sideways scroll at 390px, no accent strips, sentence case, no "!".
- Made-up students only in tests and commits (IDs from 990001, `@example.test`).

## Task 1: Sort the file into new and saved

**Files:** modify `lib/marks/details-import.ts`; test `tests/unit/marks-details-import.test.ts`.

**Produces:**
- `keepSaved(row: DetailRow, changes: ImportOutcome["changes"]): { row: DetailRow; changes: ImportOutcome["changes"] } | null`. Puts the saved value back for every field that was not empty, except papers written. Gives null when nothing is left to save. A student to check (`changes.to_check`) comes back unchanged.
- `planImport` gives `fresh`, `filled`, `different`, `look` and `saved` (how many are left alone). `papersOnly` counts as `saved`, and its rows are still sent.
- `toSave(plan, { useFile, sameName }): DetailRow[]` plus the matching `seen` for each row, so the database still refuses a student who changed after the check.

**Tests first:**
- [ ] a saved student whose name and year differ is in `different` and is not in `toSave`
- [ ] with `useFile` the same student is sent with the file's name and year
- [ ] an empty ID and an empty district are filled, while a different name on the same row keeps the saved name
- [ ] a student to check takes the file's name
- [ ] only papers written differs: counted as saved, still sent
- [ ] the file again after saving: 0 new, 0 filled

One database test in `tests/db/student-details.test.ts`:
- [ ] a row sent with the saved name and a new ID fills the ID, keeps the name and gives "updated", not "look"

## Task 2: Same name, maybe the same person

**Files:** modify `lib/actions/student-details.ts`, `lib/marks/details-import.ts`; test `tests/unit/student-details-actions.test.ts`, `tests/unit/marks-details-import.test.ts`.

**Produces:** `getSavedStudentsAction(years: number[]): Promise<ActionResult<StudentLite[]>>`, Operators only, and the pure `sameNames(fresh, saved)` in `details-import.ts`. The names are compared on the device, because asking the database name by name would take about 90 requests for a full list.

**Tests first:**
- [ ] a marker is refused, and the database is not asked
- [ ] same name, the saved one has no ID: returned
- [ ] same name with two different IDs: not returned
- [ ] same name in another exam year: not returned

## Task 3: The upload window

**Files:** modify `components/student-details/upload-dialog.tsx`, `components/student-details/change-table.tsx`.

```
Upload details                                        x
File ---- Years ---- Changes

12 new students, 387 saved already

v New                                  12
v Same name as a saved student          1   not added unless ticked
    [ ] 990412  Nadee Example   2027 A/L
        Saved: no ID, Nadee Example, 2027 A/L
> Filled in                             5   ID or district was empty
> Different in the file                 2   not changed
    [ ] Use the file's details for these 2 students
> Needs a look                          1   not saved

Back                               [ Add 12 students ]
```

- [ ] The button says what happens: "Add 12 students", "Add 12 and fill in 5", "Fill in 5 students", or "Nothing new, close"
- [ ] After saving: "12 students added, 387 were saved already"
- [ ] "New" is first and open. "Different in the file" is closed
- [ ] The comment that calls it the weekly file is corrected

## Task 4: Check everything

- [ ] Browser check at 390 and 1280 px, light and dark, with made-up students and saving blocked
- [ ] Both real LMS files read on this computer only, printing counts and no names: 399 and 4,924 students, 396 recognised
- [ ] tsc, eslint, unit tests, database tests, build
- [ ] Push on the owner's word

## Review focus

- A name edited by an Operator today is still there after tomorrow's upload.
- The same sheet uploaded twice, and by two people at the same moment.
- A full sheet of 5,000 students on a phone, and a connection that drops in the middle.
- A student whose class rows disagree inside one file is held back, also when they are saved already.
- A Marks desk that was open during the upload: the new student is found by search there, and pasting IDs needs a page refresh.

## Not in this plan

- Getting the sheet from the LMS by itself every day. It needs a connection the LMS has not given us.
- Uploads by markers.
