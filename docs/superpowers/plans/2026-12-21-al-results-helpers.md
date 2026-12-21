# A/L Results Helpers and Live Team View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A/L Results admins add helpers to a batch from inside the page. Helpers can only claim students and add results. Admins get rebuilt Team and Analytics tabs that update live while the team works.

**Architecture:**
- A new `al_helpers` table lists helpers per batch. It sits beside `profiles.page_access`, so the Members page keeps working unchanged.
- Helpers never get the `al_results` page. Every helper read and write goes through new security-definer functions that check the helper list.
- Live updates use Supabase Realtime:
  - `postgres_changes` on `al_students`, filtered by batch. RLS decides which rows each person receives.
  - A private presence channel for who is online.
- All live numbers are computed in the browser from the student list it already holds.

**Tech Stack:** Next.js 16.4 App Router (read `node_modules/next/dist/docs` first), React 19, Supabase (Postgres, RLS, Realtime), supabase-js 2.118, Tailwind 4, motion, recharts 3, zod 4, Vitest.

**Spec:** There is no separate spec. The request is in the user's words, below.

## The request

- The user's words:
  > in al result page built can assign members in that page not in the members page one by giving access to them if giving an admin access to that page for that page I will give access on members page and give access from there
  > if I gave in page access in al result page don't show the admin accesses like team tab, analitics, submissions and these batch tools and any kind of editing things without adding results only those given access members can add results
- Design the Analytics and Team tabs so admins can see live what the team is doing. Use the best components from shadcn, React Bits, Aceternity, animate-ui, beautifului, rareui, Magic UI, 21st.dev and liquidglassdesign. The page must not lag.

**Calls made for the user** (they were asked and have not answered yet; each is easy to change before Task 1):
1. Anyone with edit on A/L Results can add or remove helpers. This follows the user's words: admin access comes from the Members page, and helpers are added from here.
2. Helpers only see students claimed by them or assigned to them. They don't see the whole list.
3. Helpers can fix a result they already saved for their own student. They can't change NIC, assignment or "verified".
4. Helpers are added per batch. Only active non-admin members can be helpers; admins get access from the Members page.
5. Helpers don't get the per-student WhatsApp button. Only results are shown to them.

## Global Constraints

- Branch `feature/al-results-helpers`, cut from `origin/main`.
  - Build after the seven workspace PRs are merged. They rewrite `app/(app)/layout.tsx`, `components/app-sidebar.tsx` and `lib/auth/navigation.ts`, and so does Task 3.
  - If they're still open, stop and ask.
- **Migration number.**
  - Speed Post has used 108 to 113 and plans 114. This plan uses `supabase/migrations/20270206000116_al_helpers.sql`.
  - Run `ls supabase/migrations` on the branch first. If 115 is taken, use the next free number and rename it everywhere in this plan.
- **Migration rules.**
  - The migration must be safe to run twice: `create ... if not exists`, `create or replace`, `drop policy if exists`.
  - Every UPDATE has a WHERE.
  - Never drop or change the signature of a function that the code on main calls today: `al_results_team`, `al_can_check`, `al_student_claim_next`, `al_students_assign`, `al_students_auto_distribute`. Live keeps running main's code until the deploy.
  - The user pastes the migration into the Supabase SQL Editor. Afterwards, verify read-only only.
- **Never redefine `public.has_page`.** It was last changed by the workspace migrations (104 to 106). Helpers don't go through it.
- **Commits.**
  - Identity: Hemal Pramuditha <206418743+hemalkph@users.noreply.github.com>.
  - Subject: short, imperative, plus a body saying why.
  - No ":", ";" or em dashes, no "phase" or task numbers, no Co-Authored-By, Claude or AI lines.
  - Commit only after the user says "yes, push" or the equivalent. Before that, stage nothing and report.
- **Data and secrets.**
  - No real student or member names, IDs, phones or emails in code, tests, fixtures or docs. Use made-up IDs from 990001 and `@example.test`.
  - Never read or print secrets.
- **Testing against production.**
  - The local dev server on port 3000 talks to production. Never stop it.
  - Preview on another port, with POSTs blocked or on made-up data only.
- **Design.**
  - Keep the current A/L Results page design: the blue Desk header card, `SlidingTabs`, `TaskKpiStrip` and the students table. Only the Team and Analytics tab bodies get new designs.
  - Font weights 400 and 500 only. No gradients, glows, uppercase tracked labels, "!" or emoji, and no coloured left-border strips.
  - Rich multi-colour charts stay rich.
  - 16px inputs on phones, and no sideways scroll at 390px.
- **Components.**
  - Use the copies already in the repo first: `components/reactbits`, `components/magicui`, `components/aceternity`, `components/animate-ui`, `components/21st`, `components/rare-ui`, `components/beautiful-ui`, `components/liquid-glass`, `components/fx` and `components/charts`.
  - A new component copied from those libraries is fine. Before any new npm package, stop and explain it to the user.
- **DB tests.** Run them with `PG_BIN=/opt/homebrew/bin LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npm run test:db -- <file>`.
- **Full checks** before hand-off: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.

## Review Focus

1. **A helper who is removed while holding a claimed student.** The student goes back to the queue as pending and unassigned, and the helper's next save is refused. Test in Task 2.
2. **A helper with two-step set up who signs in without the code.** They are refused, the same as a member opening A/L Results. A helper without two-step gets in. Test in Task 1.
3. **A helper calling an admin action directly.** The database refuses each one with 42501: import, assign, auto-split, approve, reject, a direct `update al_students`, and reading another helper's student. Tests in Tasks 1 and 2.
4. **A large import or auto-split while the Team tab is open.** Thousands of change events arrive. The page must stay responsive, so it batches them and switches to one refresh past a threshold. Test in Task 5.
5. **A helper of two batches.** The batch picker lists only their batches. Claiming in one never hands out a student from the other. Test in Task 2.

---

### Task 1: Helper list, helper reads and who can add helpers

**Files:**
- Create: `supabase/migrations/20270206000116_al_helpers.sql` (part 1 of 2)
- Test: `tests/db/al-helpers.test.ts`

**Interfaces:**
- Produces, SQL:
  - Table `public.al_helpers (campaign_id uuid references al_campaigns on delete cascade, user_id uuid references profiles on delete cascade, added_by uuid references profiles, added_at timestamptz default now(), primary key (campaign_id, user_id))`.
  - `al_user_is_helper(p_campaign uuid, p_user uuid) returns boolean`. Internal, not granted to `authenticated`. It is true when:
    - the row exists, and
    - the profile is active and not an admin, and
    - the session is aal2, or the person has no verified TOTP factor. Copy this two-step rule from the al_results branch of the live `has_page`.
  - `al_is_helper(p_campaign uuid) returns boolean`: `al_user_is_helper(p_campaign, auth.uid())`. Granted to `authenticated`, so policies can call it, but nobody can ask about another person.
  - `al_can_work(p_user uuid, p_campaign uuid) returns boolean`: `al_can_check(p_user) or al_user_is_helper(p_campaign, p_user)`. Internal, not granted.
  - `al_my_helper_campaigns() returns table (id uuid, title text, exam_year int)`: the caller's helper batches, newest first.
  - `al_campaign_team(p_campaign uuid) returns table (id uuid, full_name text, is_admin boolean, is_helper boolean)`. It returns `al_results_team()` plus that batch's helpers. Only someone with `has_page('al_results')` can call it.
  - `al_helper_candidates(p_campaign uuid) returns table (id uuid, full_name text)`: active non-admin members who aren't already helpers on this batch and have no A/L Results page access at all (no `view` or `edit`). Needs `has_page('al_results', true)`.
  - `al_helper_add(p_campaign uuid, p_user uuid) returns void`.
  - `al_helper_remove(p_campaign uuid, p_user uuid) returns integer`: the number of students handed back to the queue.
  - New policy `al_students: helper reads own`: `for select using (assigned_to = (select auth.uid()) and (select public.al_is_helper(campaign_id)))`.

- [ ] **Step 1: Write the failing tests in `tests/db/al-helpers.test.ts`**

  Load migration 087, 089 and the new file, in the same way as `tests/db/al-results.test.ts`. Use `createPerson`, `actAs`, `asOwner` and `outcome` from `./helpers`.

  People:
  - `manager`: member with `{al_results:"edit"}`, aal1.
  - `viewer`: member with `{al_results:"view"}`.
  - `helper`: plain member.
  - `outsider`: plain member.
  - `adminX`: admin.

  Make one batch with four students. Two are assigned to the helper (one `in_progress`, one `pending`) and two are unassigned.

  Tests:
  - `manager adds a helper and the helper lists their batch`:
    - `al_helper_add` as manager returns ok.
    - `al_my_helper_campaigns()` as helper has 1 row.
  - `viewer, outsider and the helper cannot add helpers`: each gets `outcome(...) === "42501"`.
  - `an admin cannot be added as a helper`: `al_helper_add(batch, adminX)` raises 22023.
  - `a helper reads only their own students`: `select count(*) from al_students` as helper is 2.
  - `a helper cannot read campaigns or submissions`: both counts are 0.
  - `a helper is refused admin actions`: `al_students_assign`, `al_students_auto_distribute`, `al_campaign_import`, `al_submission_approve` and `update al_students set followup_notes='x' where campaign_id=$1` each give 42501, or 0 rows updated for the UPDATE.
  - `a helper with a verified TOTP factor needs aal2`:
    - Insert a verified totp row into `auth.mfa_factors` for the helper.
    - At aal1, `al_my_helper_campaigns()` returns 0 rows and the students count is 0.
    - At aal2 they're back.
  - `an inactive helper sees nothing`.
  - `al_campaign_team marks helpers`: as manager, the helper's row has `is_helper = true`.
  - `al_helper_candidates leaves out admins, current helpers and anyone with A/L Results page access`.
  - `a member with A/L Results page access cannot be added as a helper`: `al_helper_add(batch, manager)` raises 22023.
  - `nobody can ask whether someone else is a helper`: `al_user_is_helper` as helper gives 42501.

- [ ] **Step 2: Run it and watch it fail**
  - Run: `PG_BIN=/opt/homebrew/bin LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npm run test:db -- tests/db/al-helpers.test.ts`
  - Expected: FAIL. The migration file is missing, or `al_helper_add` does not exist.

- [ ] **Step 3: Write part 1 of the migration**
  - Write the table, the functions above and the policy.
  - `revoke all on al_helpers from public, anon, authenticated`. Helpers and managers read it only through the functions.
  - `revoke execute ... from public, anon` on every new function. Grant `authenticated` only `al_is_helper`, `al_my_helper_campaigns`, `al_campaign_team`, `al_helper_candidates`, `al_helper_add`, `al_helper_remove` and (Task 2) `al_helper_save_result`. `al_user_is_helper` and `al_can_work` are revoked from `authenticated` too.
  - `al_helper_add` / `al_helper_remove` require `has_page('al_results', true)`. Each calls `public.log_event('al_helper_added' | 'al_helper_removed', p_user, jsonb_build_object('campaign_id', p_campaign))`.
  - `al_helper_add` raises 22023 when the person is inactive, an admin, or has any A/L Results page access.
  - `al_helper_remove` does three things:
    - deletes the row;
    - runs `update al_students set assigned_to = null, assigned_at = null, check_status = 'pending', updated_at = now() where campaign_id = p_campaign and assigned_to = p_user and check_status in ('pending','in_progress')`;
    - returns the count.

- [ ] **Step 4: Run the tests again**
  - Same command.
  - Expected: PASS, and the existing `tests/db/al-results.test.ts` and `tests/db/al-results-two-step.test.ts` still pass.

### Task 2: Helpers claim and save results through the database only

**Files:**
- Modify: `supabase/migrations/20270206000116_al_helpers.sql` (part 2)
- Test: `tests/db/al-helpers.test.ts`

**Interfaces:**
- Consumes: `al_is_helper`, `al_can_work` from Task 1.
- Produces:
  - `al_student_claim_next(p_campaign_id uuid, p_preset text)`: same signature. The permission line becomes `has_page('al_results', true) or al_is_helper(p_campaign_id)`.
  - `al_students_assign` and `al_students_auto_distribute`: same signatures. Every `al_can_check(x)` becomes `al_can_work(x, p_campaign_id)`, so admins can hand students to helpers.
  - `al_helper_save_result(p_student_id uuid, p_result jsonb) returns timestamptz`: the saved `updated_at`.
    - Accepted keys: `check_status, followup_notes, result_source, exam_index_number, doe_name, stream, ict_grade, subjects, general_english_grade, common_general_test, z_score, district_rank, island_rank, result_summary, raw_result_paste, consent`.
    - Any other key raises 22023.
  - Publication: add `public.al_students` to `supabase_realtime`, guarded by `if exists` as in migration 009.
  - Realtime policies on `realtime.messages`, guarded by `if exists (select 1 from pg_tables where schemaname='realtime' and tablename='messages')`:
    - select and insert for `authenticated`;
    - only when `realtime.topic()` matches `^al-results:[0-9a-f-]{36}$`;
    - and `has_page('al_results') or al_is_helper(<uuid from the topic>)`.

- [ ] **Step 1: Add the failing tests**
  - `a helper claims only from their batch`:
    - Make a second batch where the helper is also a helper.
    - `al_student_claim_next(batch1,'all')` returns a batch1 student.
    - It never returns a student from the other batch.
  - `a non-helper member cannot claim`: 42501.
  - `a helper saves a result on their own student`:
    - Returns a timestamp.
    - The row has `checked_by = helper` and `check_status = 'found'`.
  - `a helper cannot save another student`: an unassigned student gives 42501.
  - `a result needs consent`: saving `ict_grade 'A'` without `consent` on a student with no `consent_at` raises 22023 with the message "Tick that the student agreed to share this result before saving it."
  - `a helper cannot set NIC, assignment or verified`: a payload with `nic`, `assigned_to` or `result_verified` raises 22023.
  - `a removed helper's claimed students return to the queue and their next save is refused`.
  - `admins can assign and auto-split to helpers`: as manager, `al_students_assign(batch, ids, helper)` returns 2.

- [ ] **Step 2: Run and watch them fail**
  - Same command.
  - Expected: FAIL on the claim and save tests.

- [ ] **Step 3: Write part 2 of the migration**
  - Copy the live bodies of the three changed functions:
    - `select pg_get_functiondef('public.al_student_claim_next(uuid,text)'::regprocedure)`, and the same for the others.
    - Read-only, through the Supabase MCP.
    - Change only the lines named above.
  - `al_helper_save_result` repeats the server action's rules:
    - "has a result" means status `found`, an ICT grade, subjects, a z-score or a summary;
    - consent is kept once given;
    - with a result it sets `checked_by`, `checked_at` and `result_source` (defaulting to `manual`);
    - status `called` or `no_answer` sets `last_contacted_at`.
  - It locks the row with `for update` and checks `assigned_to = auth.uid()`.

- [ ] **Step 4: Run all A/L DB tests**
  - Run the A/L DB tests: `al-helpers`, `al-results` and `al-results-two-step`.
  - Expected: all PASS.

### Task 3: Who the person is on this page, server side

**Files:**
- Create: `lib/al-results/access.ts`
- Modify:
  - `lib/auth/index.ts`: `requireAnyPage`
  - `app/(app)/layout.tsx`
  - `app/(app)/admin/al-results/page.tsx`
  - `lib/al-results/queries.ts`
  - `lib/al-results/types.ts`: `AlTeamMember`
  - `lib/actions/al-results.ts`
  - `lib/core/validation.ts`
  - `lib/supabase/database.types.ts`
- Test: `tests/unit/al-access.test.ts`

**Interfaces:**
- Consumes the SQL functions from Tasks 1 and 2.
- Produces:
  - `export type AlRole = "manager" | "viewer" | "helper"`
  - `export function alRoleFor(level: AccessLevel, isHelper: boolean): AlRole | null`: edit gives manager, view gives viewer, none plus helper gives helper, otherwise null. Pure.
  - `export const isAlHelper = cache(async (): Promise<boolean>)`. It uses React `cache` with one `al_my_helper_campaigns` call per request. It returns false at once for admins and for people who already have the page.
  - `export async function requireAlResults(): Promise<{ profile: Profile; role: AlRole }>`:
    - helpers also need a complete profile;
    - the two-step rule is the same as members on A/L Results.
  - `export async function alActionContext(): Promise<{ profile: Profile; supabase: SupabaseClient<Database>; role: AlRole } | null>`. It builds on `getActionContext()` with no page.
  - `AlTeamMember` gains `isHelper: boolean`.
  - `getAlTeamMembers(supabase, campaignId)` calls `al_campaign_team`.
  - `getAlHelperCampaigns(supabase): Promise<AlCampaign[]>`: only id, title and exam year are filled. The other fields use the type's empty defaults.
  - `addAlHelperAction({ campaign_id, user_id })`, `removeAlHelperAction({ campaign_id, user_id }): Promise<ActionResult<{ returned: number }>>` and `listAlHelperCandidatesAction(campaign_id)`. All are manager only.
  - `saveAlStudentResultAction`:
    - managers keep today's path;
    - helpers strip nothing silently: if `nic`, `assigned_to` or `result_verified === true` is in the input, return "Only A/L Results admins can change this.";
    - otherwise call `al_helper_save_result`.
  - `claimNextAlStudentAction` allows helpers.
  - All other A/L actions stay manager only.

- [ ] **Step 1: Write `tests/unit/al-access.test.ts`**
  - `alRoleFor("edit", false)` is `"manager"`.
  - `alRoleFor("view", true)` is `"viewer"`: page access wins over the helper list.
  - `alRoleFor("none", true)` is `"helper"`.
  - `alRoleFor("none", false)` is `null`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/al-access.test.ts`. Expected: FAIL, the module is missing.
- [ ] **Step 3: Implement the server-side changes**
  - `lib/al-results/access.ts`, and the action and query changes listed above.
  - `requireAnyPage` lets a member through when `isAlHelper()` is true.
  - `app/(app)/layout.tsx`: when `pages.al_results === "none"` and `await isAlHelper()`, pass `{ ...pages, al_results: "view" }` to `AppSidebar` and `CommandMenu` only. Check that both only test `!== "none"` for that key.
  - `page.tsx`:
    - managers and viewers keep today's queries;
    - helpers get `getAlHelperCampaigns`, their own students (RLS does the filtering) and no submissions or team;
    - pass `role` instead of `canEdit`.
  - Regenerate `lib/supabase/database.types.ts` only after the user has run the migration. Until then, add the new function types by hand in the same shape.
- [ ] **Step 4: Check**
  - The test passes.
  - `npm run typecheck` passes.

### Task 4: The helper's page

**Files:**
- Modify:
  - `components/al-results/al-results-workspace.tsx`
  - `components/al-results/batch-tools-menu.tsx`
  - `components/al-results/my-queue-card.tsx`
  - `components/al-results/student-result-drawer.tsx`
  - `components/al-results/students-table.tsx`
  - `components/al-results/student-filter-bar.tsx`
  - `lib/al-results/panel-rules.ts`
- Test: `tests/unit/al-panel-rules.test.ts`

**Interfaces:**
- Consumes `AlRole`.
- Produces `export function alVisibleParts(role: AlRole): { tabs: ("students" | "submissions" | "analytics" | "team")[]; batchTools: boolean; kpis: "all" | "mine"; assignedFilter: boolean; selection: boolean; drawer: { nic: boolean; assign: boolean; verified: boolean; whatsapp: boolean; save: boolean } }`.

- [ ] **Step 1: Add tests to `tests/unit/al-panel-rules.test.ts`**
  - `alVisibleParts("helper")`:
    - tabs is `["students"]`;
    - batchTools, assignedFilter and selection are false;
    - kpis is `"mine"`;
    - drawer is `{ nic: false, assign: false, verified: false, whatsapp: false, save: true }`.
  - `alVisibleParts("viewer").drawer.save` is false.
  - `alVisibleParts("manager").tabs` has length 4.
- [ ] **Step 2: Run** `npx vitest run tests/unit/al-panel-rules.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `alVisibleParts` and wire it through the workspace**
  - The workspace takes `role: AlRole` in place of `canEdit`. `canEdit` becomes `role === "manager"` wherever it's still needed.
  - The helper sees:
    - the same Desk header with the batch picker (their batches only);
    - `MyQueueCard` with Claim next;
    - two KPIs: "Left in my queue" and "Found by me today". The second counts rows with `checked_by` = me and `checked_at` today in Sri Lanka time, using the date helper `lib/al-results/analytics.ts` already uses;
    - the students table of their rows, with no selection checkboxes and no Assigned column filter;
    - the drawer with the parts above hidden.
  - The helper doesn't see the `ReadOnlyNotice`.
- [ ] **Step 4: Check**
  - The tests pass.
  - Preview on port 3007 with POSTs blocked, signed in as a made-up helper on a preview database, or by temporarily forcing `role="helper"` in a local-only branch of `page.tsx` (never committed).
  - Take a screenshot at 1440px and 390px.

### Task 5: Live updates without lag

**Files:**
- Create:
  - `lib/al-results/live-merge.ts`
  - `components/al-results/use-al-live.ts`
- Modify: `components/al-results/al-results-workspace.tsx`
- Test: `tests/unit/al-live-merge.test.ts`

**Interfaces:**
- Produces:
  - `mapStudent` in `lib/al-results/queries.ts` becomes exported, so live rows map the same way as loaded ones.
  - `export type AlChange = { type: "INSERT" | "UPDATE" | "DELETE"; row: Tables<"al_students"> }`. A DELETE carries only the old row's `id`.
  - `export function mergeAlChanges(students: AlStudent[], changes: AlChange[]): AlStudent[]`:
    - keeps the order of existing rows;
    - inserts go to the end;
    - a change older than the row's `updated_at` is skipped;
    - it returns the same array when nothing changed.
  - `export const LIVE_REFRESH_THRESHOLD = 200`
  - `export function useAlLive(opts: { campaignId: string; me: { id: string; name: string }; working: boolean; onChanges: (c: AlChange[]) => void; onFlood: () => void }): { online: AlPresence[]; connected: boolean }`
  - `export type AlPresence = { userId: string; name: string; working: boolean; since: string }`

- [ ] **Step 1: Write `tests/unit/al-live-merge.test.ts`**
  - It uses `tests/unit/al-fixtures.ts`.
  - An update replaces the row in place.
  - An insert goes to the end.
  - A delete removes the row.
  - A stale update is skipped.
  - No changes returns the same reference (`toBe`).
  - 2,000 changes on a 3,000-row list finish under 50 ms.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement `mergeAlChanges` and `useAlLive`**
  - The hook makes one channel named `al-results:${campaignId}` with `{ config: { private: true, presence: { key: me.id } } }`.
  - It listens for `postgres_changes` on `al_students` with `filter: campaign_id=eq.${campaignId}`.
  - It queues changes and flushes them every 400 ms inside `startTransition`.
  - If more than `LIVE_REFRESH_THRESHOLD` changes are waiting, it drops them and calls `onFlood` once, which runs `router.refresh()`.
  - It tracks presence as `{ name, working, since }`. Here `working` means the drawer is open, and no student id is ever sent.
  - It pauses while `document.hidden`, and on return it calls `onFlood` once.
  - It removes the channel on unmount. Follow the pattern in `components/notifications/notification-bell.tsx`.
  - The workspace keeps students in state and applies the merge. Analytics and the Team tab read the same state through `useDeferredValue`.
- [ ] **Step 4: Check**
  - The tests pass.
  - In the preview, open two windows on a preview database. A save in one shows in the other within 1 second.

### Task 6: Live team and day numbers

**Files:**
- Create: `lib/al-results/live-stats.ts`
- Test: `tests/unit/al-live-stats.test.ts`

**Interfaces:**
- Consumes `AlStudent`, `AlTeamMember`, `AlPresence`.
- Produces:
  - `export type AlMemberLive = { memberId: string; name: string; isHelper: boolean; online: boolean; working: boolean; claimedNow: number; foundToday: number; foundLastHour: number; lastFoundAt: string | null; quietMinutes: number | null; assigned: number; completionPct: number }`
  - `export function alTeamLive(students: AlStudent[], team: AlTeamMember[], online: AlPresence[], now: Date): AlMemberLive[]`:
    - sort by working, then online, then foundToday descending, then name;
    - `quietMinutes` is set only when the person is online and their last result is 20 or more minutes old, or when they have none today.
  - `export type AlRecentResult = { studentId: string; studentName: string; memberId: string; ictGrade: string; at: string }`
  - `export function alRecentResults(students: AlStudent[], limit: number): AlRecentResult[]`: newest `checked_at` first.
  - `export function alResultsByHour(students: AlStudent[], now: Date): { hour: string; count: number }[]`: the last 12 hours in Sri Lanka time.

- [ ] **Step 1: Write the tests**
  - Use a fixed `now` of `2027-08-10T10:00:00+05:30`.
  - `foundToday` counts only today in Sri Lanka time. A 23:30 result from the night before is not counted.
  - `quietMinutes` is 25 for an online member whose last result was at 09:35.
  - Offline members get `quietMinutes` null.
  - `alResultsByHour` returns 12 buckets that sum to the results in that window.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement**
  - One pass over `students` per function.
  - Reuse the Sri Lanka date helper that `lib/al-results/analytics.ts` already uses for `CollectionDayStat`.
- [ ] **Step 4: Run.** Expected: PASS.

### Task 7: The Team tab, rebuilt

**Files:**
- Create:
  - `components/al-results/team-live-panel.tsx`
  - `components/al-results/helpers-dialog.tsx`
- Modify:
  - `components/al-results/al-results-workspace.tsx`: the team tab renders the new panel
  - `components/al-results/al-analytics-panel.tsx`: remove `AlTeamProgressPanel` once nothing uses it

**Interfaces:**
- Consumes: `alTeamLive`, `alRecentResults`, `useAlLive().online`, `addAlHelperAction`, `removeAlHelperAction`, `listAlHelperCandidatesAction`.

Layout, top to bottom (one bright element: the live board; everything around it quiet):
1. **"Working now" strip.**
   - Avatars of the people online, each with a `components/fx/status-dot` and the text "On a student" or "Idle".
   - A count, and a `components/21st/sync-status` showing "Live" or "Reconnecting".
   - On the right, an "Add helper" button (managers only) that opens `helpers-dialog`.
2. **Live board** (main, about 8 of 12 columns). One row per person:
   - a `components/magicui/circular-progress` ring of completion;
   - name, plus a quiet "Helper" text tag when `isHelper`;
   - claimed now;
   - found today, as an animate-ui `SlidingNumber`;
   - last hour;
   - last result as `components/21st/relative-time`;
   - "Quiet 25 min" in muted text when set.
   - Rows reorder with motion `layout`. On phones they become cards.
3. **Latest results** (about 4 of 12 columns). A `components/reactbits/animated-list` with the newest 12 results: "{member} found {student}", the ICT grade tile from `grade-tile.tsx`, and relative time.
4. **Helpers dialog.**
   - Lists this batch's helpers, each with a remove control that uses `components/rare-ui/delete-button` and confirms "Their unfinished students go back to the queue".
   - A searchable picker of candidates to add, using the shadcn Command component in `components/ui/command.tsx`.
   - Text inputs are 16px on phones.

- [ ] **Step 1: Build `team-live-panel.tsx` and `helpers-dialog.tsx` from the layout above**
  - Both load through `next/dynamic`, like the current panels.
- [ ] **Step 2: Check it in the preview**
  - Use two windows and made-up data. Rows reorder and numbers move within 1 second of a save.
  - Add and remove a made-up helper on a preview database only.
  - Take screenshots at 1440px and 390px, in light and dark.
  - The console has no errors.

### Task 8: The Analytics tab, rebuilt

**Files:**
- Create: `components/al-results/analytics-live-panel.tsx`
- Modify:
  - `components/al-results/al-results-workspace.tsx`
  - `components/al-results/al-analytics-panel.tsx`: keep the chart pieces that move across; delete the rest

**Interfaces:**
- Consumes: `computeAlAnalytics` (unchanged), `alResultsByHour`, and `components/charts/*` through `components/charts/lazy.tsx`.

Read the dataviz skill before the first chart. Layout:
1. **Main chart, full width.**
   - Results collected over the batch, using `CollectionDayStat` with `components/charts/trend-chart`.
   - Today's last 12 hours from `alResultsByHour` as a small bar strip under it.
   - A live total uses `components/reactbits/count-up`.
2. **ICT grades:** the colourful radial or donut from the current panel. Keep its colours.
3. **Grades by stream:** `components/rare-ui/series-matrix`, with streams as rows and grades A to F as columns.
4. **Districts:** `components/charts/ranked-bars`, top 10.
5. **Top performers:** the list from `topPerformers`, with z-score and ranks in tabular mono.
6. **Findings:** `components/beautiful-ui/insight-cards` with up to three sentences computed from real numbers, for example "ICT A rate is 34% in Colombo vs 21% overall". Show none when the data is thin (fewer than 30 results).

- [ ] **Step 1: Build `analytics-live-panel.tsx` from the layout above**
  - Every chart reads the deferred student state, so a live change re-renders inside a transition.
- [ ] **Step 2: Check it in the preview**
  - Charts update after a save.
  - Typing in the students search stays smooth while the Analytics tab is mounted. Measure with the React Profiler: commits under 16 ms on 3,000 made-up students.
  - Take screenshots at 1440px and 390px, in light and dark.

### Task 9: Hand-off

- [ ] **Step 1: Run the full checks**
  - Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` and the three A/L DB test files.
  - Expected: all pass.
- [ ] **Step 2: Hand the migration to the user**
  - Give the user `supabase/migrations/20270206000116_al_helpers.sql` to paste into the SQL Editor.
  - After "done", verify read-only:
    - `al_helpers` exists;
    - the functions exist with the right grants;
    - `al_students` is in `supabase_realtime`;
    - the realtime policies exist.
  - Then regenerate `lib/supabase/database.types.ts`.
- [ ] **Step 3: Review the whole branch**
  - Do one fresh review of the whole branch against this plan's Review Focus.
  - Fix Critical and Important findings with a failing test first.
- [ ] **Step 4: Report and wait for "yes, push"**
  - Report what changed, the calls made, and what was not checked: realtime on the live project, and a real helper account.
  - Commit and push only after "yes, push".
