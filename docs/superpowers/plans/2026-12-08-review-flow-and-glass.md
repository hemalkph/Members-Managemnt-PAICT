# Work Review Flow and Liquid Glass Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** make reviewing work quick and hard to get wrong, and give both sides of the app one liquid glass material on everything that floats over content.

**Architecture:**
- **Part A** adds four glass utilities in `app/globals.css` and a `variant` on the existing `Glass` component, then puts them on the floating layer: header, sheets, dialogs, menus, ⌘K, toasts, tab pills, the active sidebar item and chart tooltips.
- **Part B** adds a database rule for approving with a changed quantity. It extends the review action, puts small pure helpers in `lib/review/`, and rebuilds the item view once (`ReviewBody`). That view is shown in a split pane on wide screens and in the existing sheet below 1280 px.
- Members get a direct path to their sent-back work.

**Tech Stack:** Next.js 16.4 App Router (read `node_modules/next/dist/docs/` before writing route code), React 19, Tailwind v4 `@utility`, shadcn/Radix, motion, Supabase Postgres with migrations pasted into the SQL Editor, and Vitest (unit tests, plus db tests with `PG_BIN=/opt/homebrew/bin`).

**Spec:** `docs/superpowers/specs/2026-12-08-review-flow-and-glass-design.md`

## Global Constraints

- **Glass placement:**
  - Glass goes only on the floating layer and on cards sitting on a coloured Desk band or chart.
  - Never on table rows, list cards, form fields, stat cards on the plain background, or page backgrounds.
  - No more than 4 glass surfaces on screen at once.
- **Glass fills (light / dark) and blur:**

  | Variant | Fill | Blur |
  |---|---|---|
  | `bar` | 72 % / 55 % | 16 px |
  | `panel` | 85 % / 70 % | 24 px |
  | `pill` | 70 % / 50 % | 12 px |
  | `card` | 70 % / 45 % | 24 px |

- **Glass details:**
  - Every variant has a hairline border, a bright top rim (`inset 0 1px 0`) and a soft neutral shadow.
  - The pointer sheen appears only on variants you can interact with.
  - `@supports not (backdrop-filter: blur(1px))` and `@media (prefers-reduced-transparency: reduce)` both give a solid fill.
  - `prefers-reduced-motion` turns off the sheen and the sliding pills.
- **Colour:**
  - No coloured left-border accent strips.
  - Charts keep their colour.
  - No colour wash behind pages.
- **Copy:** sentence case, no exclamation marks, and labels and buttons without full stops.
- **Database:**
  - Migrations must be safe to run twice.
  - Every UPDATE or DELETE has a WHERE.
  - Migrations are pasted by Hemal into the Supabase SQL Editor and verified read-only afterwards.
  - The local app talks to the production database, so never approve, send back or change anything while checking in the browser.
- **Commits:**
  - Author: Hemal Pramuditha <206418743+hemalkph@users.noreply.github.com>.
  - No AI or Co-Authored-By lines, and no ":", ";" or em dash in messages.
  - Never push without "yes, push".
- **Send-back reasons, exact copy:** `Missing file`, `Wrong role`, `Wrong quantity`, `Not finished`, `Repeat`.

## Review Focus

1. **Undo after approving with a change.** Moving the item back to waiting must restore the member's claimed quantity and amount, not keep the reviewer's number. (Test in Task 3.)
2. **Keys while typing.** `A`, `S`, `J`, `K` must not fire while focus is in the quantity field, the comment box or the search box. (Test in Task 5.)
3. **Repeats.** "RFP 01" and "RFP 02" from the same member must not be flagged. "RFP 01" and "rfp-01" must be. The same title in another month or from another member must not be. (Test in Task 5.)
4. **A quantity change slipped in without approving, or by someone without review edit access.** The database must refuse it, including bulk approve and members editing after approval. (Test in Task 3.)
5. **Glass with transparency turned off, and in browsers without `backdrop-filter`.** Every surface must fall back to a solid fill, with text still readable in light and dark. (Browser check in Task 2, with the class list guarded by a test.)
6. **Stepping fast through the list.** Holding J through 20 items must fetch no files until the reviewer stops on one. Coming back to an item within 50 seconds must not ask the server for its links again. (Tests in Task 6.)

---

## Part A: liquid glass

### Task 1: Glass material

**Files:**
- Modify: `app/globals.css` (add the four `@utility` blocks and the fallbacks)
- Modify: `components/fx/glass.tsx` (add a `variant` prop and export `glassClass`)
- Test: `tests/unit/glass.test.ts`

**Interfaces:**
- Produces:
  - `type GlassVariant = "bar" | "panel" | "pill" | "card"`
  - `glassClass(variant: GlassVariant, interactive?: boolean): string`, which returns `glass-${variant}`, plus `glass-sheen` when `interactive` is set.
  - `<Glass variant?: GlassVariant interactive?: boolean>`. The default is `card` and interactive, which matches what the component does today.

- [ ] **Step 1: Write the failing test** `tests/unit/glass.test.ts`:
  ```ts
  expect(glassClass("panel")).toBe("glass-panel");
  expect(glassClass("pill", true)).toBe("glass-pill glass-sheen");
  // every variant has a utility in globals.css, and the fallbacks exist
  const css = readFileSync("app/globals.css", "utf8");
  for (const v of ["bar", "panel", "pill", "card"]) expect(css).toContain(`@utility glass-${v}`);
  expect(css).toContain("prefers-reduced-transparency: reduce");
  expect(css).toContain("@supports not (backdrop-filter");
  ```
- [ ] **Step 2: Run it.** `npx vitest run tests/unit/glass.test.ts`. Expected: FAIL, `glassClass` is not exported.
- [ ] **Step 3: Write the utilities.**
  - Fill, blur, border, rim and shadow use the Global Constraints values, as `color-mix(in oklch, var(--background) N%, transparent)` so they follow the theme.
  - `glass-sheen` keeps the radial sheen already in `Glass`, driven by `--gx` and `--gy`.
  - Inside the fallback blocks, every `glass-*` sets `background: var(--background)` (or `var(--popover)` for `panel`) and `backdrop-filter: none`.
  - `Glass` maps its `variant` to `glassClass`. Its current light and dark classes become the `card` variant, so `ReviewDesk` looks the same.
- [ ] **Step 4: Run it.** Expected: PASS. `npm test` all green.
- [ ] **Step 5: Commit** "Add one liquid glass material with four variants".

### Task 2: Glass on the floating layer

**Files:**
- Modify:
  - `app/(app)/layout.tsx:53`: the header becomes `glass-bar`.
  - `components/ui/sheet.tsx`, `dialog.tsx`, `popover.tsx`, `dropdown-menu.tsx`, `select.tsx`, `command.tsx`, `tooltip.tsx`: content surfaces use `glass-panel`.
  - `components/ui/sonner.tsx`: toasts use `glass-pill`.
  - `components/ui/chart.tsx`: `ChartTooltipContent` uses `glass-panel`.
  - `components/fx/dock.tsx`: becomes `glass-pill`, replacing its own classes.
  - `components/fx/sliding-tabs.tsx`: the indicator becomes `glass-pill`.
  - `components/app-sidebar.tsx`: the active item gets a `glass-pill` background that slides between items with motion `layoutId="sidebar-active"`.
- Test: `tests/unit/glass-surfaces.test.ts`

**Interfaces:**
- Consumes: `glassClass` and the `glass-*` utilities from Task 1.

- [ ] **Step 1: Write the failing test.** It reads each file listed above and expects it to contain its `glass-` utility. It also expects that `components/admin/review-table.tsx`, `components/admin/review-cards.tsx`, `components/ui/table.tsx` and `components/ui/card.tsx` contain no `glass-` and no `backdrop-blur`. That keeps the budget rule from the spec.
- [ ] **Step 2: Run it.** Expected: FAIL on the first listed file.
- [ ] **Step 3: Apply the utilities.**
  - Remove the solid `bg-popover` and `bg-background` fills that the glass classes replace.
  - Leave overlays (`bg-black/50`) as they are.
  - The sidebar pill is a `motion.span` behind the active `SidebarMenuButton`. With reduced motion it uses no `layoutId`.
- [ ] **Step 4: Run it.** Expected: PASS. `npm test` green.
- [ ] **Step 5: Check in Chrome**, at 1414 px and 390 px, in light and dark:
  - Dashboard, Overview, Work review with the panel open, Analytics with a chart tooltip open, and the ⌘K menu.
  - Read the text contrast on the header and on the open panel.
  - Turn on transparency reduction in DevTools Rendering and confirm solid fills.
  - With 4× CPU slowdown at 390 px, scrolling Work review must not stutter.
- [ ] **Step 6: Commit** "Put the floating layer on glass".

---

## Part B: Work review

### Task 3: Approve with a change, in the database

**Files:**
- Create: `supabase/migrations/20270111000090_approve_with_change.sql`
- Modify: `lib/supabase/database.types.ts` (add `claimed_quantity: number | null` to the `submissions` Row, Insert and Update types)
- Test: `tests/db/approve-with-change.test.ts`

**Interfaces:**
- Produces:
  - The column `public.submissions.claimed_quantity integer`, checked between 1 and 100000 like `quantity`, which is null unless a reviewer changed the quantity.
  - The activity action `submission.quantity_changed`, with details `{ submission_id, from, to }`.

The migration:
- `add column if not exists claimed_quantity`.
- `create or replace` for `guard_submission_changes()`, starting from the migration 048 version, with these admin-branch rules on UPDATE when `new.quantity is distinct from old.quantity`:
  - **Refuse** with `42501` and the message `Change the quantity only while approving, with a reason` unless the new status is `approved`, the old status is `pending`, and `nullif(trim(new.admin_comment), '')` is not null. The existing review-access and own-work checks already run, because the status changes.
  - **Refuse** with `22023` and the message `Quantity must be more than 0` when `new.quantity < 1` (before the column check fires, so the reviewer gets a friendly message).
  - **Set** `new.claimed_quantity := coalesce(old.claimed_quantity, old.quantity)`.
  - **Insert** an `activity_log` row, actor `acting_user`, entity type `submission`.
- On any admin UPDATE where `new.status = 'pending'`, `old.status <> 'pending'` and `old.claimed_quantity is not null`, it **sets** `new.quantity := old.claimed_quantity` and `new.claimed_quantity := null`. This is what makes Undo honest.
- The member branch refuses any change to `claimed_quantity`, with the message `Members cannot change review fields`.
- `create or replace` for `notify_submissions()`, starting from the migration 048 version, so an approval whose `claimed_quantity` is not null says `Approved with a change: <claimed> → <quantity> <unit> · <comment>`.

Steps:

- [ ] **Step 1: Write the failing db tests**, using the helpers in `tests/db/helpers.ts`, with a pending submission of quantity 8 and a unit price of 80:
  - `approving with a new quantity and a reason keeps the claim`: the update sets status `approved`, quantity 6 and comment `Two pages were blank`. Then `quantity=6`, `claimed_quantity=8`, `amount=480`, and one `submission.quantity_changed` row exists with `from 8`, `to 6`.
  - `changing quantity without approving is refused`: the outcome contains `Change the quantity only while approving`.
  - `changing quantity with no reason is refused`.
  - `a zero quantity is refused`.
  - `moving it back to waiting restores the claim`: then `quantity=8`, `claimed_quantity=null`, `amount=640` (Review Focus 1).
  - `a member cannot set claimed_quantity`.
  - `an admin without review edit access cannot change quantity` (Review Focus 4).
  - `the member's notification names the change`: the body contains `Approved with a change: 8 → 6`.
- [ ] **Step 2: Run them.**
  ```
  PG_BIN=/opt/homebrew/bin LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npm run test:db -- tests/db/approve-with-change.test.ts
  ```
  Expected: FAIL, column `claimed_quantity` does not exist.
- [ ] **Step 3: Write the migration** as described above. Run it twice locally through the db test setup to prove it is safe to run twice.
- [ ] **Step 4: Run the tests.** Expected: PASS. The whole `test:db` suite stays green.
- [ ] **Step 5: Commit** "Let reviewers approve with a changed quantity". Then stop and ask Hemal to paste the migration into the SQL Editor, and verify it read-only with `select column_name from information_schema.columns where table_name='submissions' and column_name='claimed_quantity'`. This is the one stop in the plan.

### Task 4: The review action takes a quantity and an undo

**Files:**
- Modify: `lib/core/validation.ts:149` (`reviewSchema`)
- Modify: `lib/actions/admin.ts:291` (`reviewSubmissionsAction`)
- Test: `tests/unit/review-schema.test.ts`

**Interfaces:**
- Consumes: the database rule from Task 3.
- Produces: `reviewSchema` accepts an optional `quantity: number` (a whole number from 1 to 100000), which is only valid when there is exactly one item, the decision is `approved`, and the comment is not empty. The action adds `quantity` to the update when it is given. The return value is unchanged, so the Undo toast reuses `decision: "pending"` with the returned `items`.

- [ ] **Step 1: Write the failing test.**
  ```ts
  ok({ items:[one], decision:"approved", comment:"Two pages blank", quantity:6 });
  bad({ items:[one,two], decision:"approved", comment:"x", quantity:6 }, "Change one item at a time");
  bad({ items:[one], decision:"rejected", comment:"x", quantity:6 }, "Change the quantity only while approving");
  bad({ items:[one], decision:"approved", comment:"", quantity:6 }, "Say why the quantity changed");
  bad({ items:[one], decision:"approved", comment:"x", quantity:0 }, "Quantity must be more than 0");
  ```
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement** with `.refine` calls carrying those exact messages. In the action, spread `...(quantity !== undefined && { quantity })` into the `.update()`.
- [ ] **Step 4: Run it.** Expected: PASS. `npm test` green.
- [ ] **Step 5: Commit** "Send the changed quantity with an approval".

### Task 5: Review helpers

**Files:**
- Create: `lib/review/repeats.ts`, `lib/review/keys.ts`, `lib/review/preview.ts`, `lib/review/reasons.ts`
- Test: `tests/unit/review-helpers.test.ts`

**Interfaces:**
- Produces:
  - `SEND_BACK_REASONS: readonly ["Missing file","Wrong role","Wrong quantity","Not finished","Repeat"]`
  - `titleKey(title: string): string`, which lowercases, drops everything except letters and digits, and keeps the digits.
  - `findRepeat<T extends { id: string; userId: string; month: string; title: string }>(rows: T[], row: T): T | null`, which finds another row with the same `userId`, the same `month` and the same `titleKey`.
  - `reviewKey(e: { key: string; target: EventTarget | null; metaKey: boolean; ctrlKey: boolean; altKey: boolean }): "next" | "prev" | "approve" | "sendBack" | null`. `j` and ArrowDown give `next`, `k` and ArrowUp give `prev`, `a` gives `approve` and `s` gives `sendBack`. It returns null while typing in an input, textarea, select or contenteditable, and when a modifier is held. It replaces the private `typing` check in `review-sheet.tsx`.
  - `previewKind(fileName: string): "image" | "pdf" | "file"`. png, jpg, jpeg, webp and gif are images, case-insensitive.
  - `matchesSearch(row: { title: string; memberName: string; roleName: string }, q: string): boolean`, a case-insensitive substring match on any of the three fields. An empty `q` matches everything.

- [ ] **Step 1: Write the failing tests.**
  ```ts
  expect(findRepeat([a("RFP 01"), a("RFP 02")], a("RFP 02"))).toBeNull();           // series is not a repeat
  expect(findRepeat([a("RFP 01","x1"), a("rfp-01","x2")], a("rfp-01","x2"))?.id).toBe("x1");
  expect(findRepeat([a("RFP 01","x1",{month:"2026-10"})], a("RFP 01","x2"))).toBeNull();
  expect(findRepeat([a("RFP 01","x1",{userId:"u2"})], a("RFP 01","x2"))).toBeNull();
  expect(reviewKey(key("a", textarea))).toBeNull();                                  // Review Focus 2
  expect(reviewKey(key("s", input))).toBeNull();
  expect(reviewKey(key("a", div))).toBe("approve");
  expect(reviewKey({ ...key("a", div), metaKey: true })).toBeNull();
  expect(previewKind("Scan.PDF")).toBe("pdf"); expect(previewKind("rfp4.png")).toBe("image"); expect(previewKind("a.docx")).toBe("file");
  expect(matchesSearch(row, "sinali")).toBe(true); expect(matchesSearch(row, "")).toBe(true);
  ```
  In the node environment, build the targets as plain objects, for example `{ tagName: "TEXTAREA", isContentEditable: false }`, and have `reviewKey` read `tagName` and `isContentEditable` from them.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** the four files.
- [ ] **Step 4: Run them.** Expected: PASS. `npm test` green.
- [ ] **Step 5: Commit** "Add helpers for repeats, review keys and previews".

### Task 6: Preview links, loaded lightly

Today each `/files/[id]` hit runs an auth check, a query and a signing call, and returns `no-store`. Previews would multiply that. This task makes one cheap request per item, reused for 50 seconds, and only for the item the reviewer stops on.

**Files:**
- Create: `app/files/links/[submissionId]/route.ts`
- Create: `lib/review/file-links.ts` (pure cache and dwell helpers, plus the client hook `useFileLinks`)
- Test: `tests/unit/file-links-route.test.ts`, `tests/unit/file-links.test.ts`

**Interfaces:**
- Produces:
  - `GET /files/links/[submissionId]` returns JSON `{ files: { id: string; url: string; kind: "image" | "pdf" | "file" }[]; expiresAt: number }`.
    - It runs one `getActionContext()`.
    - It makes one query on `submission_attachments` (`id, storage_path, file_name`, filtered by `submission_id`), so RLS decides who can read it, as `/files/[id]` does.
    - It makes one `storage.from(ATTACHMENTS_BUCKET).createSignedUrls(paths, 60)` call.
    - It returns `Cache-Control: private, max-age=50`.
    - A bad uuid gives 404. Not signed in gives 401 JSON. No rows gives `{ files: [] }`.
  - `fresh(entry: { expiresAt: number } | undefined, now: number): boolean` is true while at least 10 000 ms remain.
  - `autoLoads(kind): boolean`. Images are true. PDFs and other files are false, so a PDF loads when clicked.
  - `useFileLinks(submissionId: string | null, dwellMs = 250): { files, loading }`.
    - It waits until `submissionId` has not changed for `dwellMs` before fetching.
    - It keeps a module-level `Map` of results and reuses an entry while `fresh()`.
    - It aborts its fetch when the id changes.
    - The same signed URL is reused, so the browser's own image cache serves a revisit too.

- [ ] **Step 1: Write the failing tests.**
  - The route test follows `tests/unit/receipt-image-route.test.ts`, mocking `@/lib/auth` and the Supabase client:
    ```ts
    expect((await get("abc")).status).toBe(404);
    // signed out
    expect((await get(ID)).status).toBe(401);
    // three files, one signing call
    const res = await get(ID);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls).toHaveBeenCalledWith(["a.png", "b.pdf", "c.docx"], 60);
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=50");
    expect((await res.json()).files.map((f) => f.kind)).toEqual(["image", "pdf", "file"]);
    ```
  - `file-links.test.ts`:
    ```ts
    expect(fresh({ expiresAt: 100_000 }, 89_000)).toBe(true);
    expect(fresh({ expiresAt: 100_000 }, 91_000)).toBe(false);
    expect(fresh(undefined, 0)).toBe(false);
    expect(autoLoads("image")).toBe(true); expect(autoLoads("pdf")).toBe(false); expect(autoLoads("file")).toBe(false);
    ```
- [ ] **Step 2: Run them.** `npx vitest run tests/unit/file-links-route.test.ts tests/unit/file-links.test.ts`. Expected: FAIL, the module is not found.
- [ ] **Step 3: Implement the route and the helpers.**
  - `kind` comes from `previewKind` (Task 5).
  - `expiresAt` is `Date.now() + 60_000`.
  - `useFileLinks` uses `setTimeout` for the dwell and `AbortController` for cancelling.
  - `/files/[id]` stays as it is, for downloads and the "Open" link.
- [ ] **Step 4: Run them.** Expected: PASS. `npm test` green.
- [ ] **Step 5: Commit** "Fetch preview links once per item and reuse them".

### Task 7: The item view

**Files:**
- Create: `components/admin/review-preview.tsx` (attachment previews and lightbox), `components/admin/review-decision.tsx` (decision bar)
- Modify: `components/admin/review-sheet.tsx` (`ReviewBody` uses both, plus the repeat line and keycaps)
- Modify: `app/(app)/admin/review/page.tsx` (adds `userId` and `month` to each row if they aren't already there, for `findRepeat`)

**Interfaces:**
- Consumes: Task 5 helpers, Task 4 action, `useFileLinks` and `autoLoads` from Task 6, `glass-bar` from Task 1, and `Kbd` from `components/ui/kbd.tsx`.
- Produces:
  - `ReviewPreview({ submissionId, attachments, links })`, which calls `useFileLinks(submissionId)` once for the whole item
  - `ReviewDecision({ row, onDone, readOnly })`, where `onDone(next: string | null)` is the same callback `ReviewBody` uses today.
  - `ReviewBody` is exported for Task 8.

What it does:
- **Preview:**
  - Images: `<img src={signed url} loading="lazy" decoding="async">`, at most 320 px tall, with a skeleton while `loading`. Clicking opens a full-screen `Dialog` lightbox that reuses the same URL, so nothing downloads twice.
  - PDFs: a row with name and size and a `Show PDF` button. Only the click mounts `<iframe src={signed url + "#view=FitH"} className="h-[360px] w-full">`. An "Open" link goes to `/files/${id}`.
  - Other files: the current row with name, size and download.
  - Links: cards showing the hostname.
- **Repeat line,** when `findRepeat` finds one: `Same title as another item from {first name} this month ({date})`. The date links to that row and is muted text, not an alert.
- **Decision bar** (`glass-bar`, sticky at the bottom):
  - **Approve:** the label is `Approve`, or `Approve {n} {unit} · Rs {amount}` while the quantity is changed. On success it calls `stamp("Approved")` and shows a 5-second toast, `Approved` with an `Undo` action. Undo calls the action with `decision:"pending"` and the returned `items`.
  - **Change quantity:** a link that shows a whole-number field (min 1, max 100000) and makes the comment required. Its placeholder is `Why the quantity changed`.
  - **Send back:** shows the `SEND_BACK_REASONS` chips. A chip writes its text into the comment, which stays editable. Sending still requires a comment.
  - **Keys:** `reviewKey` handles `a` (approve) and `s` (focus the first chip). Keycaps show A, S, J, K and Esc.
- Read-only users see neither the decision bar nor the keycaps for A and S.

- [ ] **Step 1: Write the failing test.** Add to `tests/unit/review-helpers.test.ts` a test for `approveLabel(quantity, unit, unitPrice, changed)`, exported from `lib/review/preview.ts`:
  - `approveLabel(6,"pages",80,true)` returns `"Approve 6 pages · Rs 480"`.
  - `approveLabel(8,"pages",80,false)` returns `"Approve"`.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement** `approveLabel`, both components, and the `ReviewBody` changes.
- [ ] **Step 4: Check.** `npm test`, `npx tsc --noEmit` (ignore `.next/types`) and `npx eslint` on the changed files are all clean.
- [ ] **Step 5: Check in Chrome, read-only actions only.**
  - An image item shows its picture inline.
  - In the Network panel, holding J across 10 items makes no `/files/links` requests until you stop. Then there is exactly one. Going back to the previous item within 50 seconds makes none.
  - A PDF item shows its first page.
  - The keycaps show.
  - Typing `a` inside the comment box types an "a" and does not approve.
  - Do not approve or send back.
- [ ] **Step 6: Commit** "Show the work and the decision in the review panel".

### Task 8: The review inbox and one line of controls

**Files:**
- Modify: `components/admin/review-table.tsx` (split layout at `min-[1280px]`)
- Modify: `components/admin/review-filters.tsx` (search plus a Filter popover with chips)
- Modify: `app/(app)/admin/review/page.tsx` (header line, `?q=` param)
- Test: `tests/unit/review-helpers.test.ts` (`filterChips`)

**Interfaces:**
- Consumes: `ReviewBody` (Task 7), `matchesSearch` and `reviewKey` (Task 5), `focusAfterClose` (`lib/review/navigation.ts`).
- Produces: `filterChips(params: { section?: string; role?: string; member?: string }, names: Record<string, string>): { key: "section" | "role" | "member"; label: string }[]`, in `lib/review/navigation.ts`.

What it does:
- **At 1280 px and wider:**
  - The list is 420 px wide on the left and the selected row's `ReviewBody` sits on the right in a `Card`. The first row is selected on load.
  - `j`, `k` and the arrow keys move the selection while focus is in the list.
  - The sheet is not used.
- **Narrower:** today's table, cards and sheet, unchanged.
- **Controls line,** in this order:
  - `ReviewStatusTabs`
  - a search `Input` with placeholder `Search`, written to `?q=` through `useUrlFilters` with a 250 ms debounce
  - the month control
  - a `Filter` button that opens a popover holding the three selects
  - the active filters as removable chips from `filterChips`
- `PeriodRuler` and `ReviewTimePopover` move into the `PageHeader` line.
- The page applies `matchesSearch` before counting, so "40 submissions" means 40 matches.

- [ ] **Step 1: Write the failing test.**
  ```ts
  expect(filterChips({ role:"r1" }, { r1:"Graphic Design" })).toEqual([{ key:"role", label:"Graphic Design" }]);
  expect(filterChips({}, {})).toEqual([]);
  ```
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement** `filterChips`, the layout and the controls line.
- [ ] **Step 4: Run it.** Expected: PASS. tsc and eslint clean.
- [ ] **Step 5: Check in Chrome at 1414 px and 390 px.**
  - The split view shows at 1414 px. `j` and `k` move the right pane.
  - Search narrows the list. A chip removes its filter.
  - At 390 px the cards and sheet work as before. There is no horizontal overflow.
- [ ] **Step 6: Commit** "Turn Work review into an inbox with one line of controls".

### Task 9: Members get to their sent-back work

**Files:**
- Modify: `app/(app)/work/page.tsx` (supports `?status=rejected`, with a "Sent back" heading and a "Show all" link)
- Modify: `components/member/submission-card.tsx` (sent-back cards lead with the reason and a `Fix and send again` button at the top; approved cards with `claimed_quantity` show `You logged {claimed} {unit}, approved as {quantity}` with the reason)
- Modify: `app/(app)/dashboard/page.tsx` (the "Sent back" figure becomes a link to `/work?status=rejected&month=<month>` when it is above 0)
- Test: `tests/unit/review-helpers.test.ts` (`parseWorkStatus`)

**Interfaces:**
- Produces: `parseWorkStatus(v: string | string[] | undefined): "rejected" | null`, in `lib/review/navigation.ts`.

- [ ] **Step 1: Write the failing test.** `parseWorkStatus("rejected")` returns `"rejected"`. `parseWorkStatus("approved")`, `parseWorkStatus(undefined)` and `parseWorkStatus(["rejected","x"])` return `null`.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement** the helper and the three changes. The work page query selects `claimed_quantity`.
- [ ] **Step 4: Run it.** Expected: PASS. `npm test`, tsc and eslint clean.
- [ ] **Step 5: Check in Chrome** as the signed-in user: Dashboard, then the Sent back link, then the filtered list. Do not edit or send anything.
- [ ] **Step 6: Commit** "Lead members to the work that was sent back".

### Task 10: Final checks

- [ ] `npm run build` exits 0. `npm test` and `test:db` are green.
- [ ] Browser pass on Dashboard, Overview, Analytics, Work review, Income & profit and My work, at 1414 px and 390 px, in light and dark, with transparency turned off once.
- [ ] Final whole-branch review on the most capable model with this plan's Review Focus. Then one fix pass, and commit "Tidy review and glass after review".
