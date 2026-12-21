# A/L Results Progress Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A no-login page, opened by a secret link, that shows the live progress of an A/L results batch with the same analytics and team view the admins see inside the app.

**Architecture:** A new nullable `progress_token` on `al_campaigns` is the secret link; null means the link is off. A security-definer RPC returns one batch's students (contact details blanked) and team to anyone holding the token. The page is a server component at `/al-results/progress/[token]` that maps the rows with the existing `mapStudent`, then renders the existing `AnalyticsLivePanel` and `TeamLivePanel` in a read-only mode, refreshing every minute. A/L editors turn the link on, copy it, replace it or turn it off from the batch settings dialog.

**Tech Stack:** Next.js 16.4 App Router (read `node_modules/next/dist/docs/` first), React 19, Supabase (Postgres RPC, security definer), Tailwind 4, recharts, Vitest, pgTAP-style DB tests in `tests/db`.

**Spec:** the decisions made in chat on 2026-12-21 and listed under Global Constraints. There is no separate spec file.

## Global Constraints

- Who opens it: the owner and teachers, through a private link. It is not for students or the public.
- The page shows student names, as the in-app Top results list does. It shows team members' names and their counts.
- Never sent to the page: NIC, alternate NICs, email, alternate emails, mobile, WhatsApp (and both `_norm` columns), date of birth, address, follow-up notes, raw result paste, LMS index.
- The link is a random uuid. It is off by default. Turning it on or replacing it makes a new uuid, and the old link stops working at once. Turning it off sets it to null.
- Only people who can edit A/L Results (`has_page('al_results', true)`) can turn it on, replace it or turn it off. Helpers can't. Each change goes to the activity log.
- The page is `noindex, nofollow`, needs no login, and never shows the app shell.
- It refreshes every 60 seconds, with no realtime channel for anonymous visitors.
- The migration must be safe to run twice. The user pastes it into the Supabase SQL Editor, and then it's verified read-only.
- Keep the current Analytics and Team designs as they look now. Add a read-only mode; don't restyle them.
- Design rules: weights 400 and 500 only; no gradients, glows, coloured left strips, uppercase tracked labels, "!" or emoji; no sideways scroll at 390px; keep the rich colourful charts.
- Test data uses made-up IDs from 990001 and `@example.test`. No real student data goes in tests, docs or commits.
- Commit messages have no ":", ";" or em dashes, and no AI lines. Never commit or push without "yes, push".

## Review Focus

1. A turned-off or replaced link must show "This link has changed", never yesterday's data. This must hold both for the RPC with an old token and for null tokens.
2. No contact column may leak. Check the RPC's JSON keys, not only what the page renders.
3. A batch with zero results must render without crashing: empty charts, 0%, and an empty team.
4. Read-only mode: no click on a student, district, grade or member may try to open the drawer or filter (those handlers don't exist on the page). Nothing in the page should look clickable.
5. At 390px wide the page must have no sideways scroll, including the district bars and the team table.

---

### Task 1: Progress link column and RPCs

**Files:**
- Create: `supabase/migrations/20270207000117_al_progress_link.sql`
- Test: `tests/db/al-progress-link.test.ts` (follow the style of the existing `tests/db` A/L helper tests; run with `PG_BIN=/opt/homebrew/bin` and a UTF-8 `LANG`/`LC_ALL`)

**Interfaces:**
- Produces:
  - `al_campaigns.progress_token uuid unique` (nullable, default null)
  - `al_progress_link_set(p_campaign uuid, p_on boolean) returns uuid`: returns the new token, or null when turned off
  - `al_progress_snapshot(p_token uuid) returns jsonb`: null when no batch has that token; otherwise `{ campaign: {id, title, exam_year}, team: [{id, full_name, is_helper}], students: [row...] }`

- [ ] **Step 1: Write the failing DB tests**, using made-up batches and students:
  - `al_progress_snapshot` with a random uuid returns null.
  - Before any link is turned on, `al_progress_snapshot(null)` returns null.
  - An editor's `al_progress_link_set(c, true)` returns a uuid, and the snapshot with it has the batch's student count.
  - Every student object in the snapshot has `nic`, `email`, `mobile`, `whatsapp` = `''`; `alternate_nics` and `alternate_emails` = `[]`; and `date_of_birth`, `mobile_norm` and `whatsapp_norm` = null. `address`, `followup_notes`, `raw_result_paste` and `lms_student_index` = `''`.
  - Calling set on again gives a different uuid, and the old one now returns null.
  - Set off returns null, and the last token now returns null.
  - A helper (in `al_helpers`, no al_results edit) calling set raises 42501.
  - The anon role can execute `al_progress_snapshot`, but can't execute `al_progress_link_set`.
  - `team` holds the editors and that batch's helpers, each with the right `is_helper`.
- [ ] **Step 2: Run them, and expect FAIL** (the function doesn't exist).
- [ ] **Step 3: Write the migration.**
  - `alter table ... add column if not exists progress_token uuid unique`.
  - Both functions are `security definer` with `set search_path = ''`.
  - `al_progress_link_set` checks `has_page('al_results', true)`, updates with `where id = p_campaign`, and calls `write_activity('al_campaign.progress_link', ...)` with "Turned on", "Replaced" or "Turned off" in the text.
  - `al_progress_snapshot`:
    - Selects the batch by `progress_token = p_token`. A null token never matches, because `=` with null is not true.
    - Builds each student as `to_jsonb(s) || jsonb_build_object(...)`, overwriting the never-sent columns with the blank values above, so `mapStudent` still works.
    - Takes the team set from the same query `al_campaign_team` uses in migration 116, without that function's caller check.
  - `revoke all ... from public`. Grant `al_progress_snapshot` to `anon, authenticated`, and `al_progress_link_set` to `authenticated` only.
- [ ] **Step 4: Run the tests, and expect PASS.**
- [ ] **Step 5: Regenerate `lib/supabase/database.types.ts`** for the new column and functions, the same way earlier A/L migrations did.
- [ ] **Step 6: Commit** with "Add a secret progress link for A/L result batches".

### Task 2: Snapshot query and editor actions

**Files:**
- Modify: `lib/al-results/queries.ts` (add `getAlProgressSnapshot`)
- Modify: `lib/actions/al-results.ts` (add `setAlProgressLinkAction`)
- Modify: `lib/al-results/types.ts` (add `progressToken: string | null` to `AlCampaign`, read in `getAlCampaigns`)
- Test: `tests/unit/al-progress-snapshot.test.ts`

**Interfaces:**
- Consumes: the Task 1 RPCs.
- Produces:
  - `getAlProgressSnapshot(supabase, token: string): Promise<{ campaign: { id: string; title: string; examYear: string }; team: AlTeamMember[]; students: AlStudent[] } | null>`. A token that isn't a uuid returns null without calling the RPC.
  - `setAlProgressLinkAction(input: { campaign_id: string; on: boolean }): Promise<ActionResult<{ progressToken: string | null }>>`, in the same shape and validation style as `rotateAlCampaignTokenAction`. It revalidates `/admin/al-results`.

- [ ] **Step 1: Write the failing unit tests**, using a fake supabase `rpc` as other unit tests in `tests/unit` do:
  - A non-uuid token gives null and `rpc` is not called.
  - An RPC null gives null.
  - A snapshot with one student (990001, "Test Student", `@example.test`) maps through `mapStudent` with `nic === ""`.
  - Team rows map to `AlTeamMember` with `isHelper`.
- [ ] **Step 2: Run, and expect FAIL.**
- [ ] **Step 3: Implement both functions.** `AlTeamMember` fields the snapshot doesn't carry get the defaults `getAlTeamMembers` uses.
- [ ] **Step 4: Run, and expect PASS.** Then run `npm run typecheck`, and expect it to exit with 0.
- [ ] **Step 5: Commit** with "Load a batch for its progress link and let editors turn the link on".

### Task 3: Read-only Analytics and Team panels

**Files:**
- Modify: `components/al-results/analytics-live-panel.tsx`
- Modify: `components/al-results/team-live-panel.tsx`
- Test: `tests/unit/al-panels-read-only.test.tsx` (render with the project's existing React testing setup. If `tests/unit` has no component tests, make this a pure test of the props logic instead, and record that as a ruling.)

**Interfaces:**
- Produces:
  - `AnalyticsLivePanel`: `onSelectStudent?` and `onShowStudents?` become optional. When they're missing, rows, bars, donut slices and findings render as plain text, with no button role, hover or pointer.
  - `TeamLivePanel`: new `readOnly?: boolean`. When it's true:
    - it hides Add helper, Auto-split, the connection/online status, and the member and student links;
    - `onAddHelper`, `onOpenDistribute`, `onFilterByMember` and `onOpenStudent` become optional;
    - `online` may be `[]` and `connected` false without showing an "offline" warning.

- [ ] **Step 1: Write the failing tests.**
  - The read-only AnalyticsLivePanel, with two made-up found students, renders "Results collected" with no `button` inside the Districts card.
  - TeamLivePanel with `readOnly` renders each member's name and no "Auto-split" text.
- [ ] **Step 2: Run, and expect FAIL.**
- [ ] **Step 3: Implement.** Keep every class and layout as it is; only branch on whether the handler or `readOnly` is there.
- [ ] **Step 4: Run, and expect PASS.** The in-app page must still pass every handler, so `npm run typecheck` must exit with 0.
- [ ] **Step 5: Commit** with "Let the A/L analytics and team panels show without actions".

### Task 4: The progress page

**Files:**
- Create: `app/al-results/progress/[token]/page.tsx`
- Create: `components/al-results/progress-refresh.tsx`
- Modify: `app/al-results/layout.tsx` (only if the page can't widen itself past the form's width. Prefer `w-full max-w-6xl` on the page.)

**Interfaces:**
- Consumes: `getAlProgressSnapshot` (Task 2), the read-only panels (Task 3), and `computeAlAnalytics` and `alTeamLive(students, team, [], now)`.
- Produces: `ProgressRefresh({ updatedAt: string })`, a client component that calls `router.refresh()` every 60 s while the tab is visible and shows "Updated 14:05" in Sri Lanka time.

- [ ] **Step 1: Read** `node_modules/next/dist/docs/01-app/01-getting-started/03-layouts-and-pages.md` and `08-caching.md`. Confirm that a page reading cookies through the Supabase server client is rendered per request, and add nothing that caches it.
- [ ] **Step 2: Build the page.**
  - `metadata`: the title is "A/L results progress", and `robots: { index: false, follow: false }`.
  - An unknown or turned-off token shows the same `Notice` style as the form page: "This link has changed". Move `Notice` into a small shared file, rather than copying it, if both pages need it.
  - A heading shows the batch title and "Updated" time, then a Tabs or SlidingTabs switch between "Analytics" (the read-only `AnalyticsLivePanel`) and "Team" (`TeamLivePanel readOnly`).
  - Use the same tab component the admin page uses.
- [ ] **Step 3: Check it in the browser.**
  - Use a preview deployment or local dev, with a made-up batch only. The local app talks to production, so don't turn a link on for a real batch without asking.
  - Check 1440px and 390px with no sideways scroll, a zero-result batch, an old token, and the 60 s refresh firing.
- [ ] **Step 4: Run** `npm run typecheck` and `npx vitest run tests/unit`, and expect both to pass.
- [ ] **Step 5: Commit** with "Add a no-login progress page for A/L result batches".

### Task 5: Turn the link on from the batch settings

**Files:**
- Modify: `components/al-results/campaign-dialogs.tsx` (next to the student form link section)
- Modify: `components/al-results/al-results-workspace.tsx` (pass `progressToken` and the handler, and only when the person can edit A/L Results, not helpers)

**Interfaces:**
- Consumes: `setAlProgressLinkAction` and `AlCampaign.progressToken`.

- [ ] **Step 1: Add a "Progress page" block** that looks like the form link block:
  - When it's off: one line, "Owner and teachers can watch progress without logging in", and a "Turn on" button.
  - When it's on: the full link, plus Copy, "New link" (with the same confirm text style as the form link rotation) and "Turn off".
  - It updates the local campaign state after each action.
- [ ] **Step 2: Check it in the browser** as an editor and as a helper. A helper must not see the block.
- [ ] **Step 3: Run** `npm run typecheck` and `npx vitest run tests/unit`, and expect both to pass.
- [ ] **Step 4: Commit** with "Let A/L editors share a progress link from the batch settings".
