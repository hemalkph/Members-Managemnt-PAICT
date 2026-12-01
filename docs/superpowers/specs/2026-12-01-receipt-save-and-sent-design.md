# Save receipt, sent-receipt record, and housekeeping

Date: 2026-12-01 · Branch: `feature/receipt-save-and-sent`

## Why

Salary receipts reach members on WhatsApp and open a public page with no login (see
`2026-11-26-salary-receipts-design.md`). Two gaps are left:

- **Members can't keep the slip.** The slip says "Keep this receipt for your records", but
  the only way to keep it is a screenshot. Members live in WhatsApp and their photo
  gallery, so the slip should land there as an image.
- **Admins can't see who has had a receipt.** The send queue forgets everything when it
  closes. Next month nobody knows who was missed, and some members get the same receipt twice.

Housekeeping rides along: old worktrees make `npm run lint` report 2,581 errors that
aren't ours, and 57 merged local branches clutter `git branch`. The user also asked for the
v1.0.0 GitHub release.

## Goals

1. A **Save receipt** button on a paid receipt. On a phone it opens the share sheet
   (Save Image, WhatsApp…). On a computer it downloads a PNG.
2. Each payslip remembers **when its receipt was last sent**. The Payments table shows it,
   and a **Send N remaining** button queues the paid members who haven't had one.
3. Clean up local worktrees and merged branches, make lint ignore `.claude/`, and publish
   the **v1.0.0** release after this work is merged.

## Non-goals

- Storing "skipped". A skipped member simply stays unsent.
- Knowing whether the admin really pressed send inside WhatsApp (the app can't see that).
  "Sent" means "the admin tapped Open WhatsApp for this member".
- A PDF of the receipt, or emailing it.
- The showcase repo and making the repo private (the user didn't pick these this round).
- Deleting remote branches on GitHub.

## Anti-goals (would make this a failure even if it works)

- The image or any new endpoint showing more than the receipt page does (no bank details,
  NIC, phone, full name, work lines).
- A saved image for a payslip that is no longer paid, or a cached image that outlives
  "Mark as not paid".
- Deleting a branch or worktree that holds unmerged or uncommitted work.

## Approaches considered

**Save receipt**

| | How | Trade-off |
|---|---|---|
| **A (picked by the user)** | A route on our server draws the slip as a PNG with `next/og` `ImageResponse`, the same tool as the link preview card. The button fetches it and shares it on phones or downloads it on computers | Same image on every phone and no new library. A simpler look than the animated page (no paper grain or torn edge) |
| B | Snapshot the page in the browser (html-to-image) | Pixel-identical, but needs a new library and is unreliable on iPhone Safari |
| C | Browser print / Save as PDF | Nothing to build, but clumsy on phones, and a PDF doesn't go into the gallery |

**Sent record**: one sensible way, a `receipt_sent_at` column on `payouts`. The other
option, reading "sent" back out of the activity log, is harder to query and puts a working
record into a log written for people to read.

## Design

### 1. Save receipt (public, no login)

- **Image route** `app/receipt/[token]/image/route.tsx` (`GET`):
  - Validates the token with `isReceiptToken`, then reads `payout_receipt` exactly as the
    page does, using `receiptState`.
  - Paid: a PNG drawn with `ImageResponse`, about 600 px wide (the builder picks the
    height). It shows the same lines as the page: organisation, "Salary receipt",
    receipt no, paid on, month, paid to (first name), salary, work ×n, TOTAL, reference,
    a "PAID" stamp, the Code 39 barcode (bars from `code39Bars`) with the payslip number
    under it, and "Thank you for your work".
  - Void or bad token: 404 with an empty body. Database error: 503.
  - Headers: `Cache-Control: private, no-store`, so the image stops working the moment
    the payslip is marked not paid. `Content-Disposition: inline;
    filename="PAICT-receipt-<payslip no>.png"`. `X-Robots-Tag: noindex`.
  - Font: `ImageResponse`'s built-in font (the repo has no font file to load). The builder
    may add letter-spacing for a till-slip feel.
  - `/receipt/…` is already public in `lib/supabase/proxy.ts` (`PUBLIC_PATHS` and the
    idle-timeout exemption both match `/receipt/` prefixes), so no proxy change is needed.
    A unit test pins that `/receipt/<token>/image` is public.
- **Button** `app/receipt/[token]/save-receipt-button.tsx` (client):
  - Sits **below the slip, outside the paper**, so the slip still looks like a slip.
    It shows on paid receipts only, and appears after the print animation.
  - **The image is fetched when the button appears, not on tap** (builder's call).
    iPhone Safari refuses `navigator.share()` when it follows a network request inside
    the tap. Until the image arrives, the button shows a spinner and is disabled.
    The stored copy goes stale no faster than the page itself, which also stays as
    loaded until a reload. The HTTP response is still `no-store`.
  - On tap, if `navigator.canShare({ files: [file] })` allows it, it calls
    `navigator.share({ files: [file], title })`. Otherwise it downloads through a
    temporary object URL and an `<a download>`. If `share()` throws `NotAllowedError`,
    it falls back to the download.
  - The member cancelling the share sheet (`AbortError`) is not an error. A failed fetch
    shows "Couldn't prepare your receipt" with a Retry button.
  - The page passes the token to `ReceiptPaper`, which renders the button for the paid
    state.

### 2. Sent-receipt record (main admins)

- **Migration** `supabase/migrations/20270105000084_receipt_sent.sql`, safe to run twice:
  - `alter table public.payouts add column if not exists receipt_sent_at timestamptz;`
  - `public.mark_receipt_sent(p_id uuid) returns timestamptz`: security definer,
    `search_path = ''`. Main admins only (same check as `set_payouts_paid`, `42501`
    otherwise). It does `update … set receipt_sent_at = now() where id = p_id and
    status = 'paid' and total_amount > 0 returning receipt_sent_at`. If nothing was
    updated it raises "This payslip isn't paid." (`P0001`). Execute is granted to
    `authenticated` only and revoked from `public` and `anon`.
  - A `before update of status` trigger on `payouts` clears `receipt_sent_at` when the
    status changes to `unpaid`. This keeps `set_payouts_paid` untouched, and the
    function's `UPDATE` has its `WHERE`.
  - `payout_receipt` is unchanged, so the public page never sees `receipt_sent_at`.
  - No activity-log entry (it would add one line per member per month to the log).
- **Types**: `receipt_sent_at` on `payouts` Row/Insert/Update and `mark_receipt_sent`
  under Functions in `lib/supabase/database.types.ts`.
- **Route handler** `app/api/receipts/sent/route.ts` (`POST`, JSON `{ id }`). It is not
  a server action (builder's call): opening WhatsApp sends the browser to the background
  on a phone, which often stops a server action mid-flight and loses the record without
  an error. The client sends it with `fetch(…, { method: "POST", keepalive: true })`,
  which the browser finishes even after the page is hidden. The route:
  - Rejects a request whose `Origin` isn't this site (403).
  - Checks for a main admin with `getActionContext({ mainAdmin: true })` (403 otherwise).
  - Validates `id` as a uuid (400) and calls the RPC (`friendlyDbError` on failure, 400).
  - Calls `revalidatePath("/admin/payments")` and returns `{ sentAt }`.
  - Lives under `/api/receipts/…`, which is **not** public in the proxy, so a signed-out
    caller is redirected to login.
- **Payments page** reads `receipt_sent_at` into a new `PayoutRow.receiptSentAt: string | null`.
- **Recording**: tapping **Open WhatsApp** in the queue, the row's WhatsApp icon, or
  "Send receipt on WhatsApp" in the row menu opens WhatsApp (the link opens straight
  away, on the tap) **and** sends the keepalive request. When the request answers, the
  page calls `router.refresh()`. A failure shows a toast ("Couldn't record the receipt
  as sent") but never blocks opening WhatsApp. One shared helper,
  `recordReceiptSent(id)` in `components/payments/`, does this for all three places.
- **Table**:
  - A sent row's WhatsApp icon turns emerald with a check. Its tooltip says
    "Receipt sent 25 Nov 2026 · send again" (`formatDate`, Asia/Colombo as elsewhere).
    The menu item says "Send receipt again".
  - A paid, unsent row keeps today's look.
- **Send N remaining** button in the table header, next to the mark-paid buttons:
  - Shows only when N > 0. N is the paid rows with total > 0, a receipt token, and no
    `receiptSentAt`, in table order (`unsentReceiptQueue(rows)` in
    `lib/payments/receipt.ts`).
  - It opens the existing `ReceiptQueueDialog` with those rows. It includes members
    without a number, so the admin sees "No number" and skips them, the same as after a
    bulk payment.
- **Queue after "Mark as paid"** stays as it is. Those rows are fresh, so none are sent yet.

### 3. Housekeeping

- **Lint**: add `".claude/**"` to `globalIgnores` in `eslint.config.mjs`. The full
  `npm run lint` must pass afterwards.
- **Worktrees** (both checked clean, with their branches merged or duplicated in main):
  - `git worktree remove` `.claude/worktrees/elegant-lewin-90376d` (feature/receipt-design, merged)
  - `git worktree remove` `../Members-Managemnt-PAICT-next-upgrade` (chore/next-16.4.6)
  - Then `git worktree prune`.
- **Local branches**:
  - Delete those merged into `origin/main` with `git branch -d` (refuses unmerged work),
    except `main` and the current branch.
  - Delete `chore/next-16.4.6` with `-D` only after checking that main already has Next
    16.4.6 (its one commit is the same upgrade).
  - Keep `feature/citypak-orders` and `feature/tute-dispatch`, which have unmerged commits.
  - The list is shown to the user, and **nothing is deleted until they say yes**.
  - Remote branches are untouched.
- **Release v1.0.0** (approved by the user for this round). It's a separate last step,
  done when the user says this branch's PR is merged. The builder never merges. `gh release create v1.0.0 --target main` with the title "v1.0.0" and
  notes summarising the main features from the README. `package.json` is already 1.0.0.

## Constraints

- Git: commit as Hemal Pramuditha <206418743+hemalkph@users.noreply.github.com>, with no
  AI or Co-Authored-By lines. Commit or push only after "yes, push". Never merge or open
  PRs.
- DB: the migration is safe to run twice, and the user pastes it into the Supabase SQL
  Editor. Verify read-only afterwards. Every `UPDATE` in a function has a `WHERE`.
- No coloured left-border accent strips on cards.
- Next.js 16.4.6: read `node_modules/next/dist/docs/` for route handlers and
  `ImageResponse` before writing them.
- Before finishing: typecheck, lint, unit tests, DB tests (`PG_BIN=/opt/homebrew/bin`,
  UTF-8 locale), build, and a browser check of the receipt page and image.

## Left to the builder

- The exact image layout and height, and the button's icon and wording ("Save receipt").
- Where exactly the "sent" check sits on the icon.
- Test names, and how the image route's reading is shared with the page.
