# Save receipt, sent-receipt record, and housekeeping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Members can save their salary receipt as an image, admins can see who has had a
receipt and send the rest, and the repo gets its local cleanup and v1.0.0 release.

**Architecture:**
- A public route handler draws the slip as a PNG with `next/og`. A client button
  fetches it when it appears and shares or downloads it on tap.
- A `receipt_sent_at` column is set through a main-admin RPC, called from a keepalive
  `POST /api/receipts/sent`, and cleared by a trigger when a payslip goes back to unpaid.
- Housekeeping is git commands plus one lint ignore.

**Tech Stack:** Next.js 16.4.6 App Router (route handlers, `next/og` `ImageResponse`),
Supabase Postgres (security-definer SQL, triggers), React 19 client components, Vitest
(unit and DB).

**Spec:** `docs/superpowers/specs/2026-12-01-receipt-save-and-sent-design.md`

## Global Constraints

- Branch `feature/receipt-save-and-sent`, cut from origin/main.
- Git identity: Hemal Pramuditha <206418743+hemalkph@users.noreply.github.com>. No AI or
  Co-Authored-By lines.
- Commit locally per task. **Push only after the user says "yes, push".** Never merge or
  open PRs.
- The migration is safe to run twice. The user pastes it into the Supabase SQL Editor,
  then it is verified read-only. Every `UPDATE` in a function has a `WHERE`.
- Neither the image nor any new endpoint shows anything beyond the receipt page's fields:
  no bank details, NIC, phone, full name or work lines.
- The image response sends `Cache-Control: private, no-store`.
- No coloured left-border accent strips on cards.
- Read `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/image-response.md`
  and `.../03-file-conventions/route.md` before writing route handlers (already read
  during planning: use `RouteContext<"/…">` and `await ctx.params`).
- DB tests: `PG_BIN=/opt/homebrew/bin LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npm run test:db`.

## Review Focus

1. **A payslip marked not paid after the member opened the page:** the image URL must
   return 404 from then on, never a cached PNG. Covered by Task 5 "void → 404", and
   `no-store` is asserted.
2. **Paid → not paid → paid again:** the sent mark must clear, so the member is back in
   "Send N remaining". Covered by the Task 2 DB test "marking not paid clears it".
3. **A non-main admin, signed-out caller or another site posting to
   `/api/receipts/sent`:** must get 403 with nothing written. Covered by Task 3's route
   tests.
4. **Paid rows with a zero total or no receipt token:** must never count towards
   "Send N remaining". Covered by Task 4's `unsentReceiptQueue` test.
5. **Long or unusual receipt text:** a 100-character reference and a payslip number with
   characters Code 39 can't encode must still render. Covered by Task 5 "unusual text
   still renders".

---

### Task 1: Lint ignores `.claude/`

**Files:**
- Modify: `eslint.config.mjs` (the `globalIgnores([...])` list)

- [ ] **Step 1:** Run `npm run lint`. Expected: fails, with errors under `.claude/worktrees/`.
- [ ] **Step 2:** Add `".claude/**"` to `globalIgnores`, with the comment `// Claude Code worktrees and settings:`.
- [ ] **Step 3:** Run `npm run lint`. Expected: exit 0, no errors (warnings allowed).
- [ ] **Step 4:** Commit `eslint.config.mjs`: "Lint skips .claude/ (local worktrees)".

### Task 2: `receipt_sent_at` in the database

**Files:**
- Create: `supabase/migrations/20270105000084_receipt_sent.sql`
- Create: `tests/db/receipt-sent.test.ts`
- Modify: `lib/supabase/database.types.ts` (payouts Row/Insert/Update, Functions)

**Interfaces:**
- Produces:
  - Column `public.payouts.receipt_sent_at timestamptz null`.
  - RPC `public.mark_receipt_sent(p_id uuid) returns timestamptz`.
  - Types: `payouts.Row.receipt_sent_at: string | null` (optional in Insert and
    Update), and `Functions.mark_receipt_sent: { Args: { p_id: string }; Returns: string }`.

- [ ] **Step 1: Write the failing DB tests** in `tests/db/receipt-sent.test.ts`. Copy
  the fixture style of `tests/db/salary-receipts.test.ts`: month `2019-07-01`, a main
  admin, a plain member, and one payout `PS-TEST-SENT-1` with salary 15000. Mark it paid
  with `set_payouts_paid(…, true, '2020-07-05', null)` as the main admin. Tests:
  - "new payouts are unsent": `receipt_sent_at` is null.
  - "unpaid payslip can't be marked sent": before paying, as main, `outcome(...)` of
    `select public.mark_receipt_sent($1)` returns `"P0001"`.
  - "main admin marks it sent": after paying, it returns a timestamp, and the column
    equals that value.
  - "marking again moves the time forward": a second call returns a value ≥ the first.
  - "only main admins": the plain member gets `"42501"` and anon gets `"42501"`
    (execute is revoked, so the error is permission denied).
  - "marking not paid clears it": `set_payouts_paid(…, false, null, null)`, then
    `receipt_sent_at` is null. Paying again leaves it null.
  - "public receipt never shows it": `payout_receipt(token)` row keys still exclude
    `receipt_sent_at`.
- [ ] **Step 2:** Run `PG_BIN=/opt/homebrew/bin LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npx vitest run --config vitest.db.config.ts tests/db/receipt-sent.test.ts`.
  Expected: FAIL (column or function does not exist).
- [ ] **Step 3: Write the migration.**
  - A header comment in the style of `20270104000083_salary_receipts.sql`.
  - `add column if not exists`.
  - `mark_receipt_sent`: `language plpgsql security definer set search_path = ''`.
    Raise `'Only main admins can record receipts.'` (42501) unless
    `public.is_main_admin()`. Then `update … set receipt_sent_at = now() where id = p_id
    and status = 'paid' and total_amount > 0 returning receipt_sent_at into …`. If null,
    raise `'This payslip isn''t paid.'` (P0001).
  - `revoke execute … from public, anon`, then `grant … to authenticated`.
  - Trigger function `public.payouts_clear_receipt_sent()`: `before update of status`.
    `if new.status = 'unpaid' and old.status is distinct from 'unpaid' then
    new.receipt_sent_at := null; end if; return new;`.
  - Create the trigger with `drop trigger if exists` first, so it is safe to run twice.
- [ ] **Step 4:** Run the same command. Expected: 7 passed. Then run the full
  `npm run test:db` (env as above). Expected: all pass, migrations applied twice without
  error.
- [ ] **Step 5:** Update `database.types.ts` as listed under Produces. Run `npm run typecheck`. Expected: exit 0.
- [ ] **Step 6:** Commit the migration, test and types: "Receipt sent record: payouts remember when their receipt was last sent".

### Task 3: `POST /api/receipts/sent`

**Files:**
- Create: `app/api/receipts/sent/route.ts`
- Create: `tests/unit/receipt-sent-route.test.ts`

**Interfaces:**
- Consumes: the RPC `mark_receipt_sent` (Task 2), `getActionContext({ mainAdmin: true })`
  from `@/lib/auth`, `friendlyDbError` from `@/lib/core/action-result`, and
  `isReceiptToken` from `@/lib/payments/receipt` as the uuid check.
- Produces: `POST /api/receipts/sent` with body `{ id: string }`.
  - 200 → `{ sentAt: string }`
  - 400 → `{ error: string }` (bad body or DB error)
  - 403 → `{ error: "Not allowed" }`

- [ ] **Step 1: Write failing tests.** `vi.mock("@/lib/auth")` and `vi.mock("next/cache")`,
  and build `NextRequest`s with `new NextRequest("http://localhost/api/receipts/sent", { method: "POST", headers: { origin, "content-type": "application/json" }, body })`.
  Tests:
  - "rejects another site": origin `https://evil.example` → 403, and `getActionContext`
    is not called.
  - "rejects a request with no origin" → 403.
  - "rejects non-main admins": `getActionContext` resolves null → 403.
  - "rejects a bad id": `{ id: "abc" }` → 400.
  - "records it": the ctx's `supabase.rpc` resolves `{ data: "2026-12-01T10:00:00+00:00", error: null }`.
    Expect 200 with `{ sentAt: "2026-12-01T10:00:00+00:00" }`, `rpc` called with
    `("mark_receipt_sent", { p_id: TOKEN })`, and `revalidatePath("/admin/payments")`.
  - "database error": `rpc` resolves `{ data: null, error: { code: "P0001", message: "This payslip isn't paid." } }`.
    Expect 400 with that message (check what `friendlyDbError` passes through for P0001).
- [ ] **Step 2:** Run `npx vitest run tests/unit/receipt-sent-route.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `export async function POST(request: NextRequest)`.
  - Same-origin check: the `origin` header must equal `request.nextUrl.origin`.
  - Parse JSON in a try/catch (bad JSON → 400).
  - The rest is in the order the tests list.
- [ ] **Step 4:** Run the test. Expected: 6 passed. Add a test to `tests/unit/proxy.test.ts`: a signed-out `POST /api/receipts/sent` is not 200 (it redirects to login). Run it. Expected: passes.
- [ ] **Step 5:** Commit: "Receipt sent record: a keepalive-safe endpoint admins' taps report to".

### Task 4: Payments page shows sent receipts and sends the rest

**Files:**
- Modify: `lib/payments/receipt.ts` (add `unsentReceiptQueue`)
- Modify: `tests/unit/salary-receipt.test.ts`
- Create: `components/payments/record-receipt-sent.ts`
- Modify: `app/(app)/admin/payments/page.tsx` (map `receiptSentAt: p.receipt_sent_at`)
- Modify: `components/payments/payouts-table.tsx`
- Modify: `components/payments/receipt-queue-dialog.tsx`

**Interfaces:**
- Consumes: `POST /api/receipts/sent` (Task 3), and `payouts.Row.receipt_sent_at` (Task 2).
- Produces:
  - `PayoutRow.receiptSentAt: string | null`.
  - `unsentReceiptQueue<T extends { total: number; receiptToken: string; status: string; receiptSentAt: string | null }>(rows: T[]): T[]`.
  - `recordReceiptSent(id: string): Promise<boolean>`, which resolves false on any
    failure and never throws.

- [ ] **Step 1: Write failing unit tests** for `unsentReceiptQueue`:
  - Keeps paid rows with total > 0, a token, and `receiptSentAt` null, in input order.
  - Drops each of: unpaid, sent, total 0, empty token.
- [ ] **Step 2:** Run `npx vitest run tests/unit/salary-receipt.test.ts`. Expected: FAIL (not exported).
- [ ] **Step 3:** Implement it by reusing `receiptQueue`. Run again. Expected: pass.
- [ ] **Step 4: `recordReceiptSent`** in `components/payments/record-receipt-sent.ts`:
  - `fetch("/api/receipts/sent", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) })`.
  - It returns `res.ok` and catches errors, returning false.
- [ ] **Step 5: Wire it in.** In `payouts-table.tsx` and `receipt-queue-dialog.tsx`,
  every WhatsApp `<a>` keeps its `href` and `target` and gets an `onClick` that calls
  `send(row)`. `send(row)` is a small function in the table (passed to the dialog as
  `onSent(row)`):
  - It calls `recordReceiptSent(row.id)`, then `router.refresh()` if that returns true.
  - Otherwise it shows `toast.error("Couldn't record the receipt as sent")`.
  - It never calls `preventDefault`.
- [ ] **Step 6: Sent look.**
  - `ReceiptButton`: when `row.receiptSentAt`, the icon is emerald with a small check
    (builder picks the exact placement), the tooltip and aria-label read
    `Receipt sent ${formatDate(row.receiptSentAt)} · send again`, and the menu item
    reads "Send receipt again".
  - `ReceiptQueueDialog` is unchanged apart from `onSent`.
- [ ] **Step 7: "Send N remaining".**
  - In the header's button group, when `unsentReceiptQueue(rows).length > 0`, add
    `<Button variant="outline">` with `MessageCircleIcon` and
    `Send ${n} receipt${n === 1 ? "" : "s"}`.
  - It opens the queue with those rows, using the existing `setQueue((q) => ({ rows, run: q.run + 1, open: true }))` pattern.
- [ ] **Step 8:** Run `npm run typecheck && npx vitest run tests/unit`. Expected: exit 0, all pass.
- [ ] **Step 9:** Commit: "Receipt sent record: the Payments table shows sent receipts and sends the remaining ones".

### Task 5: Receipt image route

**Files:**
- Create: `app/receipt/[token]/image/route.tsx`
- Create: `app/receipt/[token]/receipt-image.tsx` (the JSX for `ImageResponse`, so the route stays small)
- Create: `tests/unit/receipt-image-route.test.ts`
- Modify: `tests/unit/proxy.test.ts`

**Interfaces:**
- Consumes: `isReceiptToken` and `receiptState` (`lib/payments/receipt.ts`), and
  `code39Bars` (`lib/payments/code39.ts`).
- Produces:
  - `GET /receipt/[token]/image`: 200 `image/png`, 404, or 503.
  - `export function receiptLines(row): ReceiptLines`, moved out of `page.tsx` into
    `app/receipt/[token]/receipt-lines.ts` and used by the page and the route.
  - `export function receiptFileName(payslipNo: string): string` →
    `PAICT-receipt-${payslipNo}.png`, with characters outside `[A-Za-z0-9-]` replaced
    by `-`.

- [ ] **Step 1: Write failing tests.** `vi.mock("@/lib/supabase/server")` so that
  `createClient()` returns `{ rpc: () => ({ maybeSingle: async () => result }) }`. Tests:
  - "bad token → 404": `rpc` is not called.
  - "void → 404".
  - "database error → 503".
  - "paid → PNG": 200, `content-type` `image/png`, `cache-control` `private, no-store`,
    `x-robots-tag` contains `noindex`, `content-disposition` is
    `inline; filename="PAICT-receipt-PS-2026-10-014.png"`, and the first 4 body bytes
    are `\x89PNG`.
  - "unusual text still renders": reference = 100 × "x", payslip `PS-2026/10#14` →
    200 PNG, filename `PAICT-receipt-PS-2026-10-14.png`.
  - Proxy test: a signed-out visitor gets 200 on `/receipt/<uuid>/image`.
- [ ] **Step 2:** Run `npx vitest run tests/unit/receipt-image-route.test.ts tests/unit/proxy.test.ts`.
  Expected: FAIL (module not found). The proxy test may already pass. Keep it as a pin.
- [ ] **Step 3: Implement.**
  - Move the row → `ReceiptLines` mapping out of `page.tsx` into `receipt-lines.ts`.
  - `GET(_req: NextRequest, ctx: RouteContext<"/receipt/[token]/image">)`.
  - Draw with `ImageResponse`, width 600 and a fixed height that fits the longest slip
    (builder measures it).
  - Satori supports flexbox only. Draw barcode bars as absolutely positioned `div`s on a
    100%-wide row scaled from `code39Bars` units.
  - Lines in the order of the page's `Paid` component, plus a rotated "PAID" box.
  - The logo is read with `readFile(join(process.cwd(), "public/logo.png"))` as in
    `app/receipt/opengraph-image.tsx`.
  - Pass headers through `ImageResponse`'s `headers` option.
- [ ] **Step 4:** Run the tests. Expected: all pass.
- [ ] **Step 5:** `npm run dev` is already running, or start it. Open
  `/receipt/<a real paid token>/image` in the browser pane and check by eye: every line
  is legible, the barcode decodes (browser `BarcodeDetector`) to the payslip number, and
  no name beyond the first name appears.
- [ ] **Step 6:** Commit: "Save receipt: receipts can be drawn as a PNG for members to keep".

### Task 6: Save receipt button

**Files:**
- Create: `app/receipt/[token]/save-receipt-button.tsx`
- Modify: `app/receipt/[token]/receipt-paper.tsx` (accept `token`, render the button
  under the paper in the paid state)
- Modify: `app/receipt/[token]/page.tsx` (pass `token`)

**Interfaces:**
- Consumes: `GET /receipt/[token]/image` and `receiptFileName` (Task 5).
- Produces: `SaveReceiptButton({ token, payslipNo }: { token: string; payslipNo: string })`.

- [ ] **Step 1: Implement the button.**
  - On mount (after the print animation, delay `PRINT_SECONDS` unless reduced motion),
    it fetches the image into a `File` named `receiptFileName(payslipNo)`.
  - States: `loading` (spinner, disabled), `ready`, `failed` ("Couldn't prepare your
    receipt" + Retry).
  - On tap, if `navigator.canShare?.({ files: [file] })` allows it, it calls
    `navigator.share({ files: [file], title: "Salary receipt" })`.
    - `AbortError` → nothing.
    - `NotAllowedError` → download.
  - Otherwise it downloads: an object URL, a temporary `<a download>`, `click()`, then
    `revokeObjectURL`.
  - Label "Save receipt", with the `DownloadIcon` from lucide.
  - Sits outside the `<article>`, centred under the paper. Not rendered for void or error.
- [ ] **Step 2:** Run `npm run typecheck && npm run lint`. Expected: exit 0.
- [ ] **Step 3: Browser check** on `/receipt/<a real paid token>`, desktop and the
  mobile preset:
  - The button appears after the animation.
  - On desktop, tapping downloads `PAICT-receipt-….png`. Confirm through
    `read_network_requests` and the console, with no errors.
  - Void and bad-token pages show no button.
- [ ] **Step 4:** Commit: "Save receipt: a button under the slip shares or downloads it".

### Task 7: Finish

- [ ] **Step 1:** Run the full checks, each with output read:
  - `npm run lint`
  - `npm run typecheck`
  - `npx vitest run`
  - `npm run test:db` (env from Global Constraints)
  - `npm run build`

  Expected: all exit 0.
- [ ] **Step 2:** Final whole-branch review (executing-plans' Final Review), then a fix
  pass for Critical and Important findings.
- [ ] **Step 3: Hand the user the SQL** from `20270105000084_receipt_sent.sql` to paste.
  After they say "done", verify read-only on project `roolgmnzihrttuzaawje`:
  - The column exists.
  - The function is security definer, with `authenticated` able to execute it and
    `anon` unable.
  - The trigger exists.
  - All `receipt_sent_at` values are null.
- [ ] **Step 4: Housekeeping (destructive, wait for the user's yes on the shown list).**
  - `git worktree remove .claude/worktrees/elegant-lewin-90376d`
  - `git worktree remove ../Members-Managemnt-PAICT-next-upgrade`
  - `git worktree prune`
  - `git branch -d` each branch from `git branch --merged origin/main`, except `main` and
    the current branch.
  - `git branch -D chore/next-16.4.6`
  - Keep `feature/citypak-orders` and `feature/tute-dispatch`.
  - Report what was removed.
- [ ] **Step 5:** Wait for "yes, push", then push with
  `git push -u origin feature/receipt-save-and-sent:feature/receipt-save-and-sent`.
- [ ] **Step 6: Release** (after the user says the PR is merged):
  - `git fetch`, and check that origin/main contains this branch's commits.
  - `gh release create v1.0.0 --target main --title "v1.0.0" --notes-file <notes>`. The
    notes are a short feature summary taken from the README, with no member data.
  - Report the release URL.
