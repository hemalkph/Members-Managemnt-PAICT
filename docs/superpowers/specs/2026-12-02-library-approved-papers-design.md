# Paper library: one approved paper per medium

Date: 2026-12-02 · Branch: `feature/library-labels` (lands with the labels work, before it is pushed)

## Why

The Paper library shows each question paper as three rows: "Sinhala", "English" and "Final
PDF (hand-over)". Live data shows what goes wrong:

- Type setters upload **both** final PDFs at Correct & hand over (RFP 06 MCQ: "6 EM final"
  and "6 sm final"). The library shows only the hand-over file marked as the correct paper,
  so the third row repeats one medium.
- The "Sinhala" row comes from Type set (Sinhala), which can still be the **uncorrected**
  first version (RFP 05 MCQ: the corrected Sinhala final exists only at hand-over).
- Clean-up keeps one file per stage, so after the keep period the second hand-over final is
  deleted.

The user wants each part (MCQ, SE & Essay) to show **exactly a Sinhala paper and an English
paper**, and a medium's paper to appear only after **both the type setter and the reviewer of
that medium** have approved that exact file.

## Decisions made with the user

- **The file comes from Correct & hand over.** Each final PDF there is marked as the
  Sinhala or the English paper.
- **The approvers** for a medium are the owners of Type set and Review of that medium.
  - A stage that was skipped or has no owner needs no approval.
  - If one person owns both stages, their single approval covers both.
  - Admins can't approve on someone's behalf.
- **Papers already in the library stay visible**, without the duplicate. Only new papers need
  approvals.

## Goals

1. The library shows at most two question-paper rows per part: "<part> – Sinhala" and
   "<part> – English". There is no hand-over row. Marking schemes are unchanged.
2. On the paper page, the hand-over owner (or a Papers editor) picks, for each medium, which
   hand-over file is that medium's paper.
3. The medium's approvers each press **Approve for library**. Once every required approval
   for the chosen file is in, the file appears in the library and the library labels'
   notices go out.
4. Choosing a different file clears the approvals. Approvals belong to a file, not to the
   medium.
5. Clean-up never deletes a chosen library file.
6. Old papers keep a visible library file per medium, picked as described below.

## Non-goals

- Admins approving for someone else.
- Withdrawing an approval (choose another file instead).
- Choosing a library file from stages other than hand-over for new papers.
- Any change to how marking schemes reach the library.

## Anti-goals

- A member downloads a library file that isn't fully approved, through the page, the
  `paper_files` select, or storage.
- An old paper that members use today disappears from the library.
- Clean-up deletes the second hand-over final.

## Design

### Data: `supabase/migrations/20270107000086_library_approved_papers.sql` (safe to run twice)

- **`paper_library_files`**:
  - Columns: `paper_id` → papers `on delete cascade`, `medium text check (medium in ('si',
    'en'))`, `file_id` → paper_files `on delete cascade`, `chosen_by` → profiles `on delete
    set null`, `chosen_at timestamptz default now()`, and `pre_approved boolean not null
    default false`.
  - Primary key: `(paper_id, medium)`.
  - This is the medium's chosen file.
- **`paper_library_approvals`**:
  - Columns: `paper_id`, `medium`, `user_id` → profiles `on delete cascade`, `file_id` →
    paper_files `on delete cascade`, and `approved_at`.
  - Primary key: `(paper_id, medium, user_id)`.
  - An approval counts only while its `file_id` is the medium's chosen file.
- **RLS:** both tables are readable by active members and admins, the same people who can
  see the paper page. Writes go only through the functions below. Revoke everything from
  `anon`.
- **Functions** (security definer, `search_path = ''`):
  - **`library_approvers(p_paper uuid, p_medium text) returns setof uuid`**: the distinct
    owners of `typeset_<m>` and `review_<m>`, leaving out stages that are skipped or have
    no owner.
  - **`library_medium_ok(p_paper uuid, p_medium text) returns boolean`**: true when:
    - the paper isn't cancelled,
    - a choice exists,
    - and either `pre_approved` is set, or every approver has an approval whose `file_id`
      equals the chosen file.
    - With no approvers, the choice alone is enough.
  - **`set_library_file(p_paper uuid, p_medium text, p_file uuid) returns void`**:
    - **Allowed:** callers who pass `can_manage_stage_files(p_paper, 'handover')`.
      Others get `42501`.
    - **Checks** (each raises `P0001`):
      - The file belongs to the paper's `handover` stage.
      - The medium is used by the paper, so a Sinhala-only paper has no `en`.
    - **Storing the choice:**
      - A null `p_file` removes the choice.
      - Otherwise it upserts the choice.
      - When the file changes, it sets `pre_approved = false` and stamps `chosen_by` and
        `chosen_at`. Old approvals stop counting by themselves.
    - **After a change:**
      - Each approver who hasn't approved this file gets a `library.approve` notice:
        "Approve the Sinhala paper of <title> for the library", linking to
        `/papers/<id>`.
      - The change goes into the activity log.
  - **`approve_library_file(p_paper uuid, p_medium text) returns void`**:
    - **Allowed:** callers who are in `library_approvers`. Others get `42501`.
    - **Needs a choice:** with no choice yet, it raises `P0001`.
    - **What it does:**
      - Upserts the caller's approval with the current `file_id`.
      - When the medium becomes complete, it calls `notify_library_paper(p_paper,
        'typeset_si' | 'typeset_en')`.
      - Writes to the activity log.
  - **`library_file_ok(p_paper, p_stage)`** is redefined:
    - `typeset_si` → `library_medium_ok(p_paper, 'si')`
    - `typeset_en` → `library_medium_ok(p_paper, 'en')`
    - `handover` → `false`
    - The scheme stages work as before.
    - Its callers keep working unchanged: tute `paper_ready` and `notify_library_paper`.
  - **`library_file_visible(p_file uuid) returns boolean`**: true if the file is the
    chosen file of a medium whose `library_medium_ok` is true. Otherwise it is true only if
    the file is in a scheme stage and `library_file_ok(paper, stage)` holds, as today.
  - **`paper_library()`** is rewritten:
    - Question-paper rows come from the complete choices: the file's own columns, with
      `stage` reported as `typeset_si` / `typeset_en`, so the page's labels still apply.
    - Scheme rows work as before.
  - **The members' `paper_files` select policy and storage read policy**, both from
    migration 035, are re-created on `library_file_visible`. For storage, the object name
    is matched to `paper_files.storage_path`.
  - **`notify_library_paper`** (from 085) stays as it is. `library_file_ok('handover')` is
    now false, so no "final PDF" notice is sent.
- **Backfill for old papers**, so they stay visible:
  - **When:** on the first run only, flagged by `app_settings.library_choices_backfilled`.
    A re-run never approves a paper whose review finished later, and never brings back a
    choice someone cleared. (This replaced an earlier date cutoff, which hid papers when
    the SQL was pasted late.)
  - **Which media:** each medium where today's rule holds, meaning `review_<m>` is done,
    or skipped with `typeset_<m>` done. This is written out in the migration, not by
    calling the function.
  - **Which file:** it inserts a `pre_approved` choice (`on conflict do nothing`), taking
    the first that exists:
    1. The newest hand-over file whose name looks like that medium. Sinhala matches
       `(^|[^a-z])(sm|si|sin|sinhala)([^a-z]|$)` and English matches
       `(^|[^a-z])(em|en|eng|english)([^a-z]|$)`, ignoring case.
    2. Otherwise, the `typeset_<m>` correct paper, else its newest file.

### Clean-up: `lib/papers/cleanup.ts`

- The query also reads each paper's `paper_library_files(file_id)`.
- `removableFiles` never returns a chosen file. Everything else works as today.

### Paper page: `app/(app)/papers/[id]/page.tsx` plus a new `components/papers/library-approval.tsx`

- **Where:** a **Paper library** card, shown once the paper has hand-over files.
- **One row per medium the paper uses:**
  - **The chosen file:** people who can manage hand-over files get a select of hand-over
    files. Everyone else sees the file's name.
  - **Each approver:** their name and "Approved" or "Waiting", with the role ("Type set",
    "Review").
  - **The approve button:** **Approve for library** shows for the signed-in person when
    they are an approver who hasn't approved the current file.
  - **Status:** "In the library", "Waiting for approval", or "Choose the <medium> paper".
    Old papers show "In the library (approved before approvals)".
- **Actions** go in `lib/actions/papers.ts`: `setLibraryFileAction` and
  `approveLibraryFileAction`. Both use `getActionContext({})` with no page gate, because
  type setters and reviewers may not have Papers access and the database decides.

### Library page: `app/(app)/library/page.tsx`

- `QUESTION_STAGES` loses the hand-over row.
- The note "English paper shows here after its review" becomes "English paper shows here
  once it's approved".
- The empty-state text says papers appear once their Sinhala or English paper is approved.

### Tests

- **New DB test `tests/db/library-approvals.test.ts`:**
  - **Choosing:**
    - Only the hand-over owner or a Papers editor can choose.
    - The file must be a hand-over file.
    - A Sinhala-only paper rejects `en`.
  - **Approvers:**
    - The type setter and the reviewer must both approve before the file is visible.
    - A skipped review means the type setter alone.
    - One person owning both stages approves once.
    - Someone who isn't an approver gets `42501`.
  - **Changing the file:** a new choice clears visibility until both approve again.
  - **Who can see it:** members can't select or download the file from `paper_files` or
    storage until it's approved. After approval they can, and a non-chosen hand-over file
    stays hidden.
  - **Notices:** they go out when the medium becomes complete, once. The approvers get the
    `library.approve` notice.
  - **Backfill:** insert an old-dated paper with a reviewed Sinhala paper and hand-over
    files "x sm final.pdf" and "x EM final.pdf", then run the migration file again. The
    paper is visible with the sm file for `si` and the EM file for `en`. A paper whose
    review finishes after the first run isn't backfilled by a re-run.
- **Updated DB tests:**
  - `paper-library.test.ts` and `library-notify.test.ts` become approval-based. The Sinhala
    paper shows and notifies only after approval, and there is no hand-over row or notice.
- **Unit test:** `removableFiles` keeps chosen files.

## Constraints

The same as the labels work:
- **Git:** identity, no AI lines, no colons or em dashes in commit messages, and push only
  after "yes, push".
- **Migration:** safe to run twice, pasted by the user, then checked read-only. Every
  UPDATE and DELETE has a WHERE.
- **Checks:** typecheck, lint, unit tests, DB tests, build, and a browser check.

## Calls I made (check these)

- **Picking is in one place.** The file is picked in a Paper library card on the paper
  page, not inside the file list, so choosing and approving sit together.
- **With no approvers, the choice is enough.** If a medium has no approvers (both stages
  skipped or with no owner), choosing the file makes it visible.
- **Old papers are matched by file name.** Their hand-over files are matched to a medium
  by name ("sm"/"em"…), and otherwise fall back to the Type set correct paper. Anyone who
  manages hand-over files can change the choice later, which then needs approvals.
- **Old papers are filled in once,** on the first run, so a re-run never approves new
  papers.
