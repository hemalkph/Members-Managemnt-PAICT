# Paper library labels

Date: 2026-12-02 · Branch: `feature/library-labels`

## Why

When a paper reaches the Paper library, two groups of people need to act on it: the
Physical Coordinator prints it and the LMS Admin adds it to the LMS. Today the app finds
them by **searching role names** ("lms…admin", "physical…coordinator") in two places:

- `public.notify_library_paper` (migration `20261121000038`) sends the in-app notice.
- `getLibraryContacts` in `app/(app)/library/page.tsx` builds the admins' WhatsApp menu.

Renaming either role silently stops both. A role whose name happens to match gets notices
nobody meant for it. Adding a third group (marking, a centre) needs a code change. The
WhatsApp messages are hard-coded, and admins can only message people who hold those two roles.

The user wants admins to define their **own labels**, each with its roles and its own
message, and to **pick who receives** each paper's WhatsApp message.

## Goals

1. Admins create, edit and delete **library labels** (e.g. Print, LMS, Marking). A label
   has a name, one or more roles, a WhatsApp message with placeholders, and an optional
   in-app notice.
2. Roles are linked **by id**, so renaming a role changes nothing.
3. When a paper reaches the library, everyone holding a label's roles gets that label's
   in-app notice (when the label has one).
4. On each paper, the admins' WhatsApp menu is grouped by label. It lists that label's
   members, plus **Someone else…** to pick any active member, and opens WhatsApp with the
   label's message filled in.
5. **Day one looks the same**: the migration creates Print and LMS labels with today's
   roles, wording and notices.

## Non-goals

- Editing the message before each send (the saved message is used as is).
- Sending from a chosen admin's WhatsApp account (needs the WhatsApp Business API).
- Reordering labels by hand (they show in the order they were made).
- Placeholders in the in-app notice (it is plain text).
- **Which file the library shows as the correct paper.** The user wants that changed too,
  as a separate piece of work after this one.

## Anti-goals

- After the migration, someone who is told today stops being told, or someone new starts.
- A member (non-admin) can read labels or the member list behind the WhatsApp menu.
- A label edit that leaves the page and the database disagreeing about who is in a label.

## Approaches considered

| | How | Trade-off |
|---|---|---|
| **A. Labels table (picked by the user)** | `library_labels` plus `library_label_roles` (label → role). Saved through security-definer functions | The database checks every role, a deleted role drops out by cascade, and the notice query is a plain join. Slightly more migration |
| B. Settings JSON | One `library_labels jsonb` column on `app_settings` | Smaller, but role ids in JSON are unchecked (a deleted role leaves a dead id) and the notice code unpacks JSON |

## Design

### Database: `supabase/migrations/20270106000085_library_labels.sql` (safe to run twice)

- **`public.library_labels`**
  - `id uuid pk default gen_random_uuid()`
  - `name text not null`, 1–40 characters after trimming, unique ignoring case
    (unique index on `lower(name)`).
  - `message text not null`, 1–1000 characters: the WhatsApp message.
  - `notice text null`, 1–300 characters when set: the in-app notice body. Null = no
    in-app notice for this label.
  - `created_at`, `updated_at timestamptz default now()`, `updated_by uuid references
    profiles on delete set null`.
- **`public.library_label_roles`**: `label_id` → `library_labels on delete cascade`,
  `role_id` → `roles on delete cascade`, primary key `(label_id, role_id)`.
- **RLS** on both: `select` for `public.is_admin()`. There are no insert, update or delete
  policies, so writes only go through the functions. Revoke everything from `anon`.
- **`public.save_library_label(p_id uuid, p_name text, p_message text, p_notice text,
  p_roles uuid[]) returns uuid`**: security definer, `search_path = ''`.
  - Admins only: the same check as `set_group_links`, `is_admin()`, else `42501`.
  - Trims the text. An empty notice becomes null.
  - Bad lengths raise `P0001` with a friendly message. A duplicate name raises `P0001`
    "A label with this name already exists."
  - Unknown role ids raise `P0001`.
  - `p_id` null inserts. Otherwise it updates `where id = p_id`, and raises `P0001` if
    nothing was found.
  - Replaces the label's roles: delete `where label_id = …`, then insert.
  - Calls `write_activity('settings.library_label', …)`.
- **`public.delete_library_label(p_id uuid) returns void`**: the same check, `delete … where
  id = p_id`, and an activity entry.
- Execute on both is granted to `authenticated` and revoked from `public, anon`.
- **`notify_library_paper`** is rewritten. The library checks and the title stay as they
  are. It loops over:
  ```
  labels with a notice → their roles → member_roles → each distinct (label, user)
  ```
  and calls `notify(user, 'library.new', 'New in the paper library: ' || label,
  l.notice, '/library', 'library:' || l.id || ':' || paper || ':' || stage)`.
  `notify()` already skips inactive people.
- **Seed**, only when `library_labels` is empty, so a re-run doesn't duplicate:
  - **Print**:
    - Roles: every role matching `ilike '%physical%coordinator%'`.
    - Notice: "Download it and send it for printing."
    - Message: `Hi {first_name}, "{paper}" ({files}) is ready in the Paper library.
      Please download it and send it for printing: {link}`
  - **LMS**:
    - Roles: every role matching `ilike '%lms%admin%'`.
    - Notice: "Download it and add it to the LMS."
    - Message: the same wording, ending "add it to the LMS: {link}".
  - These match today's wording and today's role rule, so nothing changes on day one.

### Messages: `lib/papers/library-labels.ts`

- `LIBRARY_PLACEHOLDERS`: `{first_name}`, `{name}`, `{paper}`, `{files}` and `{link}`,
  each with a label and an example, for the editor's chips and preview.
- `renderLibraryMessage(template: string, vars: Record<"first_name" | "name" | "paper" |
  "files" | "link", string>): string` replaces each placeholder everywhere and leaves
  unknown `{…}` text as it is.
- A zod schema for the label form, with the same limits as the database.

### Server actions: `lib/actions/papers.ts`

- `saveLibraryLabelAction` and `deleteLibraryLabelAction`.
- They follow `setGroupLinksAction`: `getActionContext({ page: "papers", edit: true })`,
  zod, the RPC, `friendlyDbError`, then `revalidatePath("/admin/papers")` and
  `revalidatePath("/library")`.

### Editing labels: Papers admin page

- A new **Library labels** card sits in the settings column, next to the WhatsApp group
  links and Storage cards.
- It lists each label: name, role chips, "In-app notice" or "WhatsApp only", and Edit and
  Delete.
- A label with no roles shows "No roles – nobody is told".
- **Add label** and **Edit** open a dialog with:
  - Name.
  - Roles, using the existing `MultiSelect`, grouped by section.
  - Message, with placeholder chips that insert at the cursor and a live preview using
    example values.
  - A "Notify in the app" switch that reveals the notice field.
- Delete asks for confirmation.
- People who can't edit papers see the card read-only, the same as `GroupLinksForm`.

### Sending: Paper library page

- `getLibraryContacts` is replaced by a loader that returns, for admins only:
  - **The labels** in creation order, each with its message and its members: the
    distinct active people holding any of its roles, with name and `waNumber(whatsapp)`.
  - **All active members** (id, name, number) for **Someone else…**.
- **`LibraryWhatsApp`**:
  - Takes the labels and the member list.
  - The menu has one group per label, listing its members. Each one opens
    `whatsAppLink(number, renderLibraryMessage(label.message, …))`.
  - A member with no number shows as unavailable.
  - Each group ends with **Someone else…**. It opens a small dialog: a member search (the
    existing `Command` component), then **Open WhatsApp** with that label's message.
  - With no labels, the menu says "No labels yet – add them on the Papers page".
- **Placeholder values:**
  - `{first_name}` is the first word of the name, as today.
  - `{paper}` is the paper title.
  - `{files}` is what's in the library, e.g. "Sinhala, English".
  - `{link}` is today's library search link.

### Tests

- **DB** `tests/db/library-labels.test.ts`:
  - Only admins can save or delete: a member gets `42501`, and so does anon.
  - Length checks and a duplicate name give `P0001`.
  - Unknown roles are rejected.
  - Editing replaces the roles.
  - Deleting a role removes it from its labels.
  - Members can't select labels; admins can.
- **DB** `tests/db/library-notify.test.ts` is updated so its roles are linked through
  labels instead of names. Added cases:
  - Renaming a role still notifies.
  - A role in no label is not told.
  - A label with no notice sends nothing.
  - A person in two labels gets one notice per label.
  - The same label, paper and stage is not told twice.
- **Unit**:
  - `renderLibraryMessage`: every placeholder, repeats, unknown tokens, and an empty value.
  - The label schema limits.

## Constraints

- Git: commit as Hemal Pramuditha <206418743+hemalkph@users.noreply.github.com>, with no
  AI or Co-Authored-By lines, and no colons or em dashes in commit messages. Commit or
  push only after "yes, push". Never merge or open PRs.
- DB: the migration is safe to run twice, and the user pastes it into the Supabase SQL
  Editor. Verify read-only afterwards. Every `UPDATE` and `DELETE` in a function has a
  `WHERE`.
- Update `lib/supabase/database.types.ts` for the new tables and functions.
- No coloured left-border accent strips on cards.
- Next.js 16.4.6: read `node_modules/next/dist/docs/` before writing server actions or pages.
- Before finishing: typecheck, lint, unit tests, DB tests (`PG_BIN=/opt/homebrew/bin`,
  UTF-8 locale), build, and a browser check of the Papers card and the library menu.

## Calls I made (check these)

- **Who edits labels.** Any admin who can edit Papers, the same as the WhatsApp group
  links, rather than main admins only.
- **The notice is plain text.** Placeholders are for WhatsApp only, because the notice
  already links to the library.
- **Someone else… lists every active member**, not only admins.
- **A small number of repeat notices is accepted.** Old notices used the keys
  `library:print:…` and `library:lms:…`. If a stage on a paper that was already notified
  is reopened and done again after the migration, its people are told once more.

## Left to the builder

- The card and dialog layout, the wording of empty states, and the icons.
- How the library loader queries members (a nested select or a small RPC), as long as
  members can't read it.
