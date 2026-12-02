# Paper library labels Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins define their own Paper library labels (roles by id, a WhatsApp message, an
optional in-app notice), and pick who receives each paper's WhatsApp message.

**Architecture:**
- Two tables, `library_labels` and `library_label_roles`, are written only through
  security-definer RPCs and read by admins through RLS.
- `notify_library_paper` joins labels → roles → members instead of matching role names.
- A pure helper module renders messages and groups label members. A card on the Papers
  page edits labels. The library page's WhatsApp menu reads labels and has a
  "Someone else…" picker.

**Tech Stack:** Next.js 16.4.6 App Router (server components, server actions), Supabase
Postgres (security-definer plpgsql, RLS), React 19 client components with the repo's
shadcn UI (`MultiSelect`, `Command`, `Dialog`, `DropdownMenu`), zod, Vitest (unit and DB).

**Spec:** `docs/superpowers/specs/2026-12-02-library-labels-design.md`

## Global Constraints

- **Branch:** `feature/library-labels`, already cut from origin/main.
- **Git:**
  - Identity: Hemal Pramuditha <206418743+hemalkph@users.noreply.github.com>.
  - No AI or Co-Authored-By lines.
  - **No colons and no em dashes in commit messages.**
  - Commit locally per task. Push only after the user says "yes, push". Never merge or
    open PRs.
- **Migration:** one file, `supabase/migrations/20270106000085_library_labels.sql`.
  - Safe to run twice.
  - The user pastes it into the Supabase SQL Editor, and it is then verified read-only.
  - Every `UPDATE` and `DELETE` in a function has a `WHERE`.
- **Limits:**
  - Label name: 1–40 characters after trim, unique ignoring case.
  - Message: 1–1000.
  - Notice: null, or 1–300.
- **Placeholders:** exactly `{first_name}`, `{name}`, `{paper}`, `{files}` and `{link}`.
- **Seed wording, exact:**
  - **Print:**
    - Notice: "Download it and send it for printing."
    - Message: `Hi {first_name}, "{paper}" ({files}) is ready in the Paper library. Please download it and send it for printing: {link}`
  - **LMS:**
    - Notice: "Download it and add it to the LMS."
    - Message: `Hi {first_name}, "{paper}" ({files}) is ready in the Paper library. Please download it and add it to the LMS: {link}`
- **Notifications:**
  - Title: `'New in the paper library: ' || <paper title> || ' – ' || Sinhala|English|final PDF`. This is unchanged.
  - Kind: `library.new`.
  - Link: `/library`.
  - Dedupe key: `'library:' || label_id || ':' || paper_id || ':' || stage`.
- Labels are edited by admins with Papers edit access: `is_admin()` in SQL, and
  `getActionContext({ page: "papers", edit: true })` in actions.
- Members (non-admins) can't read labels or the member list.
- No coloured left-border accent strips on cards.
- Read `node_modules/next/dist/docs/` for server actions before writing them.
- **Commands:**
  - Unit tests: `npm test`.
  - DB tests: `PG_BIN=/opt/homebrew/bin LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npm run test:db`.
  - Also `npm run typecheck`, `npm run lint` and `npm run build`.

## Review Focus

1. **One person holding two roles of the same label** is listed once in the menu and gets
   one notice. Covered in Task 2 (DB) and Task 3 (`labelMembers`).
2. **An inactive member who holds a label role** is neither listed nor notified. Covered in
   Task 2 and Task 3.
3. **A paper title or name containing `$&`, `$1` or a `{placeholder}`** is inserted
   literally. `String.replaceAll` with a string replacement would expand `$&`, so render
   with a replacer function. Covered in Task 3.
4. **Running the migration a second time** doesn't duplicate the seeded labels or fail on
   existing policies, triggers or indexes. Covered in Task 1.
5. **Names that differ only in case or spaces** (`"Print "` against `"print"`) are rejected
   as duplicates with a friendly `P0001`, not a raw `23505`. Covered in Task 1.

---

### Task 1: Labels tables, save and delete functions, seed

**Files:**
- Create: `supabase/migrations/20270106000085_library_labels.sql`
- Modify: `lib/supabase/database.types.ts` (Tables `library_labels` and
  `library_label_roles`; Functions `save_library_label` and `delete_library_label`)
- Test: `tests/db/library-labels.test.ts`

**Interfaces:**
- Produces SQL:
  - `public.library_labels(id uuid pk, name text, message text, notice text null,
    created_at, updated_at timestamptz, updated_by uuid)`
  - `public.library_label_roles(label_id uuid, role_id uuid, pk (label_id, role_id))`,
    with both foreign keys `on delete cascade`.
  - `public.save_library_label(p_id uuid, p_name text, p_message text, p_notice text,
    p_roles uuid[]) returns uuid`
  - `public.delete_library_label(p_id uuid) returns void`

- [ ] **Step 1: Write the failing DB tests.**

  `tests/db/library-labels.test.ts` uses the helpers `session`, `actAs`, `asOwner`,
  `createPerson` and `outcome`. Setup: an admin (`{ admin: true }`), a member, a section,
  and roles A and B. Tests:
  - `"admin saves a label and gets its id"`:
    - Call `save_library_label(null, ' Marking ', 'Hi {first_name}', '', array[A])`.
    - It returns a uuid.
    - The row has name `'Marking'` and notice `null`.
    - The label has exactly role A.
  - `"editing replaces the roles"`: save the same id with `array[B]` → its roles are `[B]`.
  - `"a label may have no roles"`: save with `array[]::uuid[]` → `ok`, with 0 role rows.
  - `"only admins"`: `outcome(...)` of save and of delete is `'42501'` as the member, and
    also as `{ kind: "anon" }`.
  - `"limits"`:
    - Each of these gives `'P0001'`: an empty name, a 41-character name, an empty message,
      a 1001-character message, and a 301-character notice.
  - `"duplicate name ignoring case and spaces"`: `'  marking'` gives `'P0001'`.
  - `"unknown role"`: a random uuid in `p_roles` gives `'P0001'`.
  - `"unknown id"`: saving with a random `p_id` gives `'P0001'`.
  - `"deleting a role removes it from labels"`:
    - As owner, delete role B.
    - The label has 0 roles and still exists.
  - `"members can't read labels, admins can"`:
    - As the member, `select count(*) from public.library_labels` is 0.
    - As the admin, it is ≥ 1.
  - `"delete removes the label"`: `delete_library_label(id)` → the row is gone.
  - `"seed exists and running the migration again changes nothing"`:
    - Labels named `Print` and `LMS` exist, with the exact notices from Global
      Constraints.
    - Count all labels, then, as owner, run
      `readFileSync("supabase/migrations/20270106000085_library_labels.sql", "utf8")`
      again (the same pattern as `exam-series-move.test.ts`).
    - The count is unchanged and nothing throws.

- [ ] **Step 2: Run the tests and watch them fail.**

  Run the DB command with `tests/db/library-labels.test.ts`.
  Expected: FAIL, because the relation or function doesn't exist.

- [ ] **Step 3: Write the migration** (the tables, RLS, functions and seed parts).
  - **Tables:** the columns and checks come from the spec. The unique index is on
    `lower(btrim(name))`, which the function's trimming makes the same as the stored
    name.
  - **RLS:**
    - Enable it on both tables.
    - Add one `select` policy each, `using ((select public.is_admin()))`, with
      `drop policy if exists` first.
    - `revoke all … from anon`.
  - **`save_library_label`:**
    - Security definer, `search_path = ''`.
    - Check `is_admin()`, else raise `42501` "Only admins can change library labels."
    - Trim the inputs and turn an empty notice into null.
    - Check the lengths and raise `P0001`, with messages like "Give the label a name (up
      to 40 characters)."
    - Check for a duplicate name, excluding `p_id`, and raise `P0001` "A label with this
      name already exists."
    - Check that every `p_roles` id exists, and raise `P0001` "One of the roles no longer
      exists." if not.
    - Insert when `p_id` is null. Otherwise `update … where id = p_id`, raising `P0001`
      "This label no longer exists." when it matches no row.
    - Set `updated_by = auth.uid()` and `updated_at = now()`.
    - Replace the roles: `delete from library_label_roles where label_id = id`, then
      insert `unnest(p_roles)` with `distinct`.
    - Call `write_activity('settings.library_label', 'settings', id::text, null,
      'Library label "<name>" saved', jsonb_build_object('roles', cardinality(p_roles)))`.
      Match the argument order used in `20261029000014_settings_update_where.sql`.
    - Return the id.
  - **`delete_library_label`:** the same admin check, `delete … where id = p_id`, and
    `write_activity` "Library label "<name>" deleted". If nothing was found, it does
    nothing.
  - **Grants:** grant `execute` to `authenticated` and revoke it from `public, anon`.
  - **Seed:** in a `do` block, run only `if not exists (select 1 from
    public.library_labels)`.
    - Insert Print and LMS with the exact wording from Global Constraints.
    - Link their roles with `insert … select id from public.roles where name ilike
      '%physical%coordinator%'` (Print) and `ilike '%lms%admin%'` (LMS).

- [ ] **Step 4: Add the types** to `lib/supabase/database.types.ts`.
  - Row, Insert and Update for both tables, with `Relationships`.
  - Under `Functions`:
    - `save_library_label: { Args: { p_id: string | null; p_name: string; p_message:
      string; p_notice: string | null; p_roles: string[] }; Returns: string }`
    - `delete_library_label: { Args: { p_id: string }; Returns: undefined }`
  - Match the neighbouring entries' style.

- [ ] **Step 5: Run the tests and watch them pass.**

  Run the same DB test file. Expected: all PASS. Then run `npm run typecheck` and
  expect it to pass.

- [ ] **Step 6: Commit.**
  ```bash
  git add supabase/migrations/20270106000085_library_labels.sql lib/supabase/database.types.ts tests/db/library-labels.test.ts
  git commit -m "Add library labels tables and save and delete functions"
  ```

### Task 2: Library notices come from labels

**Files:**
- Modify: `supabase/migrations/20270106000085_library_labels.sql`, adding
  `create or replace function public.notify_library_paper` at the end.
- Modify: `tests/db/library-notify.test.ts`

**Interfaces:**
- Consumes: the Task 1 tables and `save_library_label`.
- Produces: `notify_library_paper(p_paper uuid, p_stage text) returns void`. Its signature
  is unchanged, and the triggers that call it are untouched.

- [ ] **Step 1: Update the tests to use labels, and add cases.**

  In `beforeAll`, after the roles are created:
  - As the admin, create labels with `save_library_label`:
    - `"LMS (notify test)"`: notice "Download it and add it to the LMS.", roles
      `[lmsRole]`.
    - `"Print (notify test)"`: notice "Download it and send it for printing.", roles
      `[printRole]`.
  - Keep the existing tests' expectations.

  Add:
  - `"renaming a role still notifies"`:
    - Rename `lmsRole` to `"Learning platform"`.
    - On a second paper, finish the Sinhala review.
    - The LMS person gets the notice.
  - `"a role in no label is not told"`: the `other` person (Typist) has no `library.new`
    rows.
  - `"a label with no notice sends nothing"`:
    - Create a label `"WhatsApp only (notify test)"` with notice `''` and roles
      `[otherRole]`.
    - Finish a stage on a new paper.
    - `other` still has no rows.
  - `"two roles in one label → one notice"`:
    - Give the coordinator `otherRole` too.
    - Add `otherRole` to the Print label.
    - On a new paper, the coordinator gets exactly one notice per stage.
  - `"two labels → one notice each"`:
    - Add the coordinator to `lmsRole` too.
    - On a new paper's Sinhala review, the coordinator gets two notices, with the two
      notice bodies.
  - `"inactive member is not told"`:
    - Set a label member's `is_active` to false.
    - On a new paper, they get no rows.

- [ ] **Step 2: Run the tests and watch them fail.**

  Run the DB command with `tests/db/library-notify.test.ts`.
  Expected: FAIL. The rename case fails, because the role name no longer matches.

- [ ] **Step 3: Rewrite `notify_library_paper` in the migration.**
  - Keep the early returns and the title from `20261121000038`.
  - Loop over:
    ```
    select distinct l.id, l.notice, mr.user_id
    from library_labels l
    join library_label_roles lr on lr.label_id = l.id
    join member_roles mr on mr.role_id = lr.role_id
    where l.notice is not null
    ```
  - Call `public.notify(user_id, 'library.new', title, l.notice, '/library', 'library:' ||
    l.id || ':' || p_paper || ':' || p_stage)`.
  - Remove the "shortcut: people are found by role name" comment.

- [ ] **Step 4: Run the tests and watch them pass.**

  Run both `library-notify.test.ts` and `library-labels.test.ts`. Expected: all PASS.

- [ ] **Step 5: Commit.**
  ```bash
  git add supabase/migrations/20270106000085_library_labels.sql tests/db/library-notify.test.ts
  git commit -m "Send library notices to label roles instead of role names"
  ```

### Task 3: Message and member helpers, and server actions

**Files:**
- Create: `lib/papers/library-labels.ts`
- Modify: `lib/actions/papers.ts`, adding two actions next to `setGroupLinksAction`.
- Test: `tests/unit/library-labels.test.ts`

**Interfaces:**
- Produces, in `lib/papers/library-labels.ts`:
  - `type LibraryPlaceholder = "first_name" | "name" | "paper" | "files" | "link"`
  - `LIBRARY_PLACEHOLDERS: { key: LibraryPlaceholder; token: string; label: string;
    example: string }[]`, in the order above. The examples are "Nimal", "Nimal Perera",
    "Paper 12 – MCQ", "Sinhala, English" and "https://…/library?q=Paper%2012".
  - `renderLibraryMessage(template: string, vars: Record<LibraryPlaceholder, string>):
    string`
  - `libraryLabelSchema`, a zod object:
    - `{ id: uuid | null, name: trimmed 1–40, message: trimmed 1–1000, notice: trimmed
      ≤300 with '' → null, roles: uuid[] }`
    - Error texts match the SQL ones.
  - `type LibraryLabelInput = z.input<typeof libraryLabelSchema>`
  - `type LabelContact = { userId: string; name: string; number: string | null }`
  - `type LabelWithMembers = { id: string; name: string; message: string; members:
    LabelContact[] }`
  - `labelMembers(labels: { id: string; name: string; message: string; roleIds:
    string[] }[], holders: { userId: string; roleId: string; name: string; number: string
    | null; active: boolean }[]): LabelWithMembers[]`
    - Keeps the label order.
    - Members are distinct by `userId`, active only, and sorted by name with
      `localeCompare`.
- Produces, in `lib/actions/papers.ts`:
  - `saveLibraryLabelAction(input: LibraryLabelInput): Promise<ActionResult>`
  - `deleteLibraryLabelAction(id: string): Promise<ActionResult>`
  - Both use `getActionContext({ page: "papers", edit: true })` and `friendlyDbError`,
    then `revalidatePath("/admin/papers")` and `revalidatePath("/library")`.
  - Messages: "Label saved" and "Label deleted".

- [ ] **Step 1: Write the failing unit tests** in `tests/unit/library-labels.test.ts`.
  - `renderLibraryMessage`:
    - It fills all five placeholders.
    - A placeholder used twice is filled both times.
    - An unknown `{class}` is left as is.
    - An empty value gives an empty string in its place.
    - A paper title of `'Paper $& {name}'` is inserted literally. The result contains
      `Paper $& {name}`, and `{name}` inside the value is **not** replaced again.
  - `libraryLabelSchema`:
    - It trims the name.
    - A notice of `''` becomes `null`.
    - A 41-character name, a 1001-character message and a 301-character notice fail.
    - A non-uuid role fails.
  - `labelMembers`:
    - One person holding two of a label's roles appears once.
    - An inactive holder is left out.
    - A holder of a role in no label appears nowhere.
    - Members are sorted by name.
    - A label with no holders has `members: []`.
    - The output follows the label order given.

- [ ] **Step 2: Run the tests and watch them fail.**

  Run `npm test -- tests/unit/library-labels.test.ts`. Expected: FAIL, because the module
  isn't found.

- [ ] **Step 3: Write `lib/papers/library-labels.ts`.**

  `renderLibraryMessage` makes a single pass,
  `template.replace(/\{(first_name|name|paper|files|link)\}/g, (_, k) => vars[k])`. This
  inserts the values literally and never re-scans them.

- [ ] **Step 4: Add the two actions to `lib/actions/papers.ts`.**

  They call `save_library_label` (with `p_notice: notice ?? null`) and
  `delete_library_label`. The delete action checks the id with
  `z.string().uuid()` first.

- [ ] **Step 5: Run the tests and watch them pass.**

  Run `npm test -- tests/unit/library-labels.test.ts`, then `npm run typecheck`.
  Expected: PASS.

- [ ] **Step 6: Commit.**
  ```bash
  git add lib/papers/library-labels.ts lib/actions/papers.ts tests/unit/library-labels.test.ts
  git commit -m "Add library label message helpers and save and delete actions"
  ```

### Task 4: Library labels card on the Papers page

**Files:**
- Create: `components/papers/library-labels-card.tsx` (client)
- Modify: `app/(app)/admin/papers/page.tsx`. Load the labels and roles, then render the
  card between the WhatsApp group links card and `StorageCard`.

**Interfaces:**
- Consumes: `saveLibraryLabelAction`, `deleteLibraryLabelAction`,
  `LIBRARY_PLACEHOLDERS` and `renderLibraryMessage` from Task 3.
- Produces: `LibraryLabelsCard({ labels, roles, readOnly }: { labels: { id: string;
  name: string; message: string; notice: string | null; roleIds: string[] }[]; roles: {
  id: string; name: string; section: string }[]; readOnly: boolean })`

- [ ] **Step 1: Load the data in the page.**
  - Add to the page's existing `Promise.all`:
    - `supabase.from("library_labels").select("id, name, message, notice,
      library_label_roles(role_id)").order("created_at")`
    - `supabase.from("roles").select("id, name, sections(name)").order("sort_order")`
  - Map them to the props.
  - Set `readOnly={!canEdit}`, the same flag `GroupLinksForm` uses.

- [ ] **Step 2: Build the card.**
  - **Title and description:**
    - Title: "Library labels".
    - Description: "Who is told when a paper reaches the Paper library, and the WhatsApp
      message they get."
  - **Each label row:**
    - The name, with role-name badges.
    - "In-app notice", or "WhatsApp only".
    - "No roles – nobody is told" when it has no roles.
    - Edit and Delete buttons (hidden when read-only).
  - **"Add label"** opens the same dialog as Edit. The dialog holds:
    - Name.
    - Roles: a `MultiSelect`, with options grouped by section.
    - Message: a textarea, with placeholder buttons that insert the token at the cursor.
    - A preview: `renderLibraryMessage(message, examples)`.
    - A "Notify in the app" switch. When it's on, the notice input shows. When it's
      off, the notice is sent as `''`.
  - **Saving** uses `useTransition` with a toast, following `GroupLinksForm`.
  - **Delete** uses `AlertDialog` to confirm: "Delete <name>? Its people stop getting
    library notices."

- [ ] **Step 3: Verify.**
  - Run `npm run typecheck` and `npm run lint`. Expected: both pass.
  - In the browser (`npm run dev`, Papers admin page):
    - Add a label.
    - Edit its roles.
    - Delete it.
    - Check the preview fills in the example values.

- [ ] **Step 4: Commit.**
  ```bash
  git add components/papers/library-labels-card.tsx "app/(app)/admin/papers/page.tsx"
  git commit -m "Add the library labels card to the Papers page"
  ```

### Task 5: WhatsApp menu by label, with Someone else

**Files:**
- Modify: `app/(app)/library/page.tsx`. Replace `getLibraryContacts` with
  `getLibraryLabels`, and pass the new props to `PaperSet` and `LibraryWhatsApp`.
- Modify: `components/library/library-whatsapp.tsx`. Remove the `JOBS` constant and the
  `LibraryContact` type.

**Interfaces:**
- Consumes: `labelMembers`, `renderLibraryMessage`, `LabelWithMembers` and
  `LabelContact` from Task 3. `waNumber` from `components/papers/review-contacts`.
- Produces:
  - `getLibraryLabels(supabase): Promise<{ labels: LabelWithMembers[]; members:
    LabelContact[] }>`. Admins only, as the page already gates it with
    `profile.is_admin`.
  - `LibraryWhatsApp({ labels, members, paperTitle, files, url }: { labels:
    LabelWithMembers[]; members: LabelContact[]; paperTitle: string; files: string; url:
    string })`

- [ ] **Step 1: Write the loader.**
  - Query labels with `library_label_roles(role_id)`, ordered by `created_at`.
  - Query `member_roles` with `user_id, role_id, profiles(full_name, email, whatsapp,
    is_active)`.
  - `labels = labelMembers(…)`. The name is `full_name?.trim() || email`, and the number
    is `waNumber(whatsapp)`.
  - `members`: every active profile (`id, full_name, email, whatsapp`, `is_active =
    true`), sorted by name.
  - Add the comment `// shortcut: the member list is sent with every paper's menu,
    fine for tens of members; load it on open if the team grows into hundreds`.

- [ ] **Step 2: Rewrite `LibraryWhatsApp`.**
  - **No labels:** one disabled item, "No labels yet – add them on the Papers page".
  - **Otherwise, one group per label:**
    - A `DropdownMenuLabel` with the label name.
    - Each member links to `whatsAppLink(number, renderLibraryMessage(label.message, {
      first_name, name, paper: paperTitle, files, link: url }))`, where `first_name` is
      the first word of the name.
    - A member with no number shows as a disabled item, "<name> – no WhatsApp number".
    - A label with no members shows "Nobody has these roles yet".
    - The group ends with **Someone else…**.
  - **Someone else…** opens a `Dialog` titled "Send "<label>" to…":
    - It holds a `Command` with `CommandInput` ("Search members"), listing `members`.
    - Choosing someone with a number shows a preview of the rendered message and an
      **Open WhatsApp** link button with `target="_blank"`.
    - A member without a number is listed as disabled.

- [ ] **Step 3: Verify.**
  - Run `npm run typecheck`, `npm run lint` and `npm test`. Expected: all pass.
  - In the browser, on `/library` as an admin:
    - The menu shows the Print and LMS groups.
    - The member links open WhatsApp with the filled message.
    - Someone else… finds a member by name.
  - On the paper set, with a member who isn't an admin: no WhatsApp button.

- [ ] **Step 4: Commit.**
  ```bash
  git add "app/(app)/library/page.tsx" components/library/library-whatsapp.tsx
  git commit -m "Group the library WhatsApp menu by label and add Someone else"
  ```

### Task 6: Full checks, live database, final review

**Files:** none new.

- [ ] **Step 1: Run every check.**
  - `npm run typecheck`, `npm run lint`, `npm test`, the DB command and `npm run build`.
  - Expected: all pass. Write the counts into the ledger.
- [ ] **Step 2: Give the user the SQL to paste.**
  - Give them the whole of `20270106000085_library_labels.sql`, to paste into the
    Supabase SQL Editor.
  - Wait for "SQL pasted".
- [ ] **Step 3: Verify the live database, read-only.**
  - `select name, notice, (select count(*) from library_label_roles r where
    r.label_id = l.id) from library_labels l order by created_at`
  - Expected: Print and LMS, each with ≥ 1 role.
  - Check `has_function_privilege('anon', 'public.save_library_label(uuid,text,text,text,uuid[])', 'execute')`.
    Expected: false.
- [ ] **Step 4: Final whole-branch review.** Fix the Critical and Important findings with a
  test that fails first, and list the minors as deferred.
- [ ] **Step 5: Stop.** Report back, and wait for "yes, push".
