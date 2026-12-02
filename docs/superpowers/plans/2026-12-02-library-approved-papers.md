# Paper library approved papers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each paper part shows only a Sinhala paper and an English paper in the library: a
hand-over file chosen for that medium, shown once its type setter and reviewer approve it.

**Architecture:**
- Two tables, `paper_library_files` (the choice) and `paper_library_approvals`.
- Definer functions choose, approve and decide visibility.
- `library_file_ok`, `paper_library()` and the two member read policies are rebuilt on top of
  them.
- Clean-up keeps chosen files.
- A Paper library card on the paper page lets people choose and approve.

**Tech Stack:** Next.js 16.4.6, Supabase Postgres (plpgsql, RLS, storage policies), React 19,
zod, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-library-approved-papers-design.md`

## Global Constraints

- **Branch:** `feature/library-labels`, on top of the labels work.
- **Migration:** `supabase/migrations/20270107000086_library_approved_papers.sql`.
  - Safe to run twice.
  - Every UPDATE and DELETE has a WHERE.
- **Old papers:** filled in once, on the first run (`app_settings.library_choices_backfilled`).
- **Medium name rules, case-insensitive:**
  - Sinhala: `(^|[^a-z])(sm|si|sin|sinhala)([^a-z]|$)`
  - English: `(^|[^a-z])(em|en|eng|english)([^a-z]|$)`
- **Notice:**
  - Kind: `library.approve`.
  - Title: `Approve the Sinhala paper of <title> for the library` (or English).
  - Link: `/papers/<id>`.
  - Dedupe key: `library-approve:<paper>:<medium>:<file>`.
- **Git:**
  - Commit messages have no colons, no em dashes and no AI lines.
  - Push only after "yes, push".
- **Commands:**
  - DB tests: `PG_BIN=/opt/homebrew/bin LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npm run test:db`.
  - Unit tests: `npm test`.

## Review Focus

1. **Owner changes:** a stage's owner changes after one approval. The new owner must
   approve, and the old one's approval no longer counts. Covered in Task 1.
2. **Hidden hand-over files:** a hand-over file that wasn't chosen stays hidden from
   members, in rows and in storage, even when the medium is approved. Covered in Task 1.
3. **Re-pasting the migration:** running it again after new papers exist doesn't approve
   them. Covered in Task 1.
4. **Notice only once:** approving twice, or a second approver finishing later, sends the
   library notice once. Covered in Task 2.
5. **Clean-up:** a chosen file in a non-library stage, or a hand-over file that isn't the
   main one, is kept. Covered in Task 3.

---

### Task 1: Migration and approval DB tests

**Files:**
- Create: the migration.
- Create: `tests/db/library-approvals.test.ts`.
- Modify: `lib/supabase/database.types.ts`.

**Produces:**
- `set_library_file(p_paper uuid, p_medium text, p_file uuid) returns void`
- `approve_library_file(p_paper uuid, p_medium text) returns void`
- `library_approvers(uuid, text) returns setof uuid`
- `library_medium_ok(uuid, text) returns boolean`
- `library_file_visible(uuid) returns boolean`
- Redefined `library_file_ok` and `paper_library()`.
- Re-created policies "paper_files: library for members" and "papers bucket: library for
  members".

- [ ] **Step 1: Write the failing tests.** They cover every case in the spec's Tests list,
  plus Review Focus 1–3.
- [ ] **Step 2: Run them.** Expected: FAIL, because the function doesn't exist.
- [ ] **Step 3: Write the migration and add the types.**
- [ ] **Step 4: Run them.** Expected: PASS. Then run `npm run typecheck`.
- [ ] **Step 5: Commit** with "Add chosen and approved library papers per medium".

### Task 2: Library and notify tests follow approvals

**Files:** `tests/db/paper-library.test.ts` and `tests/db/library-notify.test.ts`.

- [ ] **Step 1: Rewrite the expectations.**
  - A medium shows and notifies only after it is chosen and approved.
  - There is no hand-over row or "final PDF" notice.
  - Approving twice notifies once (Review Focus 4).
- [ ] **Step 2: Run them.** Expected: PASS, since the migration is already in place. A
  failure here is a finding about the migration.
- [ ] **Step 3: Run the whole DB suite.** Then commit with "Make library and notice tests
  follow approvals".

### Task 3: Clean-up keeps chosen files

**Files:** `lib/papers/cleanup.ts` and `tests/unit/paper-cleanup.test.ts`.

- **Change:** `removableFiles(files, keep: ReadonlySet<string> = new Set())` never returns a
  file whose `id` is in `keep`.
- **Query:** `cleanupPaperFiles` adds `paper_library_files(file_id)` to both selects and
  passes the set.

- [ ] **Step 1: Write the failing test** (Review Focus 5).
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Make the change.**
- [ ] **Step 4: Run it.** Expected: PASS.
- [ ] **Step 5: Commit** with "Never clean up a chosen library paper".

### Task 4: Paper library card and actions

**Files:**
- Create: `components/papers/library-approval.tsx`.
- Modify: `lib/actions/papers.ts` and `app/(app)/papers/[id]/page.tsx`.

**Produces:**
- `setLibraryFileAction({ paper_id, medium, file_id: string | null })`
- `approveLibraryFileAction({ paper_id, medium })`
- Both use `getActionContext({})`, a zod check (`medium` is `"si" | "en"`), `friendlyDbError`,
  and revalidate `/papers/<id>` and `/library`.

- [ ] **Step 1: Write a unit test for the actions' input checks.**
  - A bad medium or a bad id is rejected before any RPC call.
  - A good input calls the RPC with the right arguments.
  - Watch it fail.
- [ ] **Step 2: Add the actions.** Run the test and expect PASS.
- [ ] **Step 3: Build the card and wire it into the page.**
  - Show it when the paper has hand-over files.
  - Approver names come from `nameOf`.
  - Run typecheck and lint.
- [ ] **Step 4: Commit** with "Add the Paper library card for choosing and approving papers".

### Task 5: Library page rows and full checks

- [ ] **Step 1: Update the library page.**
  - Remove the hand-over row from `QUESTION_STAGES`.
  - Update the note and the empty-state text.
- [ ] **Step 2: Run everything.** Typecheck, lint, unit tests, DB tests and build. Then commit
  with "Show only the Sinhala and English papers in the library".
- [ ] **Step 3: Final review.** One fresh reviewer, then fix the Important findings using
  tests that fail first.
- [ ] **Step 4: Hand over to the user.** Give them the SQL to paste, then check the live
  database read-only. Check in the browser as an admin.
