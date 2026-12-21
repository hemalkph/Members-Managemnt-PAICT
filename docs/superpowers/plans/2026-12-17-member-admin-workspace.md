# PAICT member and admin workspace implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task in this session. Do not spawn agents unless the owner asks. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the 11 member and 12 admin features in six phases inside the pages the team already uses, so members and admins never wait on a blank page and never feel lag while they work.

**Architecture:** Upgrade existing pages instead of adding new ones. Every upgraded page streams: its loading frame appears at once and each card fills in from its own boundary. Writes are optimistic and reconcile with the server. Tasks, paper stages, work submissions, stock, class counts and payroll stay authoritative. New tables exist only for business events the app cannot represent today: sessions, shifts, leave, issues, expenses, equipment and rules.

**Tech stack:** Next.js 16.4.6 App Router, React 19.3, TypeScript, Tailwind 4, motion, Zod 4, Supabase PostgreSQL with RLS, private Storage, existing bell and push notifications, Vitest. No new hosted service.

**Spec:** [Member and admin workspace](../specs/2026-12-17-member-admin-workspace.md) for feature IDs, the page-by-page map, the data flow, the design direction and the operating rules. Repository inspected at `d16b61e` (origin/main). Proposed plan only. Nothing is built until the owner approves.

## What changed in this revision

- Every feature now lands in an existing page. The planned standalone routes (`/guides`, `/duties/[id]`, `/admin/roster`, `/admin/equipment`, `/admin/automations`) became tabs or a sub-route of the owning page.
- A new foundations task, T00, makes the shell and shared patterns fast before any feature is added.
- A performance section with per-page budgets, built on the Next.js 16.4.6 docs.
- A component map per page, naming the source of each component and reusing what the repo already has first.
- The design direction from the unslop pass, plus a list of components that must stay out of new work.
- Every task gained "feel" checks: optimistic writes, streaming boundaries, phone use at 390px and budgets.
- Process rules updated: no commits until the owner says "yes, push", migrations pasted by the owner and then verified read-only, and commit messages without colons.

## Global constraints

- Run `npm ci` first. `node_modules` is absent at planning time, so the docs were read from the published `next@16.4.6` package. Re-read the relevant guide under `node_modules/next/dist/docs/` before writing route, streaming or action code, as `AGENTS.md` requires.
- The local dev server on port 3000 uses the **production** database. Never save real data through it and never stop it. Run DB tests only against disposable local PostgreSQL (`PG_BIN=/opt/homebrew/bin`, UTF-8 `LANG` and `LC_ALL`). Check UI writes with synthetic records or a temporary preview route that is deleted afterwards.
- Members are staff. Preserve student dataset separation, page delegation, two-step login, financial visibility switches and main-admin restrictions. Use signed-in queries with row-level security. Never trust an actor ID from the browser.
- Existing days off remain availability notices. Formal cover requires acceptance and approval.
- Use Asia/Colombo for local dates, store instants with timezone, and use `lib/core/month.ts` for pay periods (the 11th to the following 10th). Preserve class-month reporting.
- Drafts, badges, duty clock times and expenses never create salary entries.
- Keep existing page designs. Add sections in the style of the page they join. Ask before restyling any working page.
- Style: font weights 400 and 500 only, sentence case, no uppercase tracked labels, no coloured left-border strips, no gradients, glows, "!" or emoji. Keep the rich radar, donut and radial charts. Use 16px inputs on phones and allow no sideways scroll at 390px.
- Migrations are safe to run twice (`if not exists`, `create or replace`, guarded policies and grants). The owner pastes each one into the Supabase SQL Editor. Then verify read-only with the Supabase tools and update `lib/supabase/database.types.ts`.
- Git: branch from `origin/main`. Identity is Hemal Pramuditha `<206418743+hemalkph@users.noreply.github.com>`. Messages are plain sentences with no `:`, `;` or em dashes and no Co-Authored-By or AI lines. Never commit or push until the owner says "yes, push".
- The repo is public, so docs, fixtures and tests use invented names, emails and IDs only.

## Review focus

1. A stage also has a task. Count it once, even when it crosses midnight in Colombo. Tested in T01.
2. A user loses access while a phone page is open. Later refreshes, writes and attachment requests must respect the revocation. Tested in T03, T04 and T09.
3. Two workers or repeated taps process one action. The user sees one task, claim, shift or expense outcome. Tested in T07, T09, T12, T16 and T19.
4. A replacement accepts after a shift moves. The old proposal must not transfer the assignment. Tested in T10.
5. A shared print bill, a missing fee or an open payroll month must never look like a final class profit. Tested in T17.
6. An optimistic change the server refuses rolls back visibly, with a reason, and keeps what the user typed. Tested in T00 and in every task that writes.
7. A slow or failing source never blocks the rest of the page. Tested in T00, T03 and T08.

---

## Phase map

| Phase | Member scope | Admin scope | Pages upgraded | Pilot can finish when |
|---|---|---|---|---|
| 0. Foundations | Faster shell everywhere | Faster shell everywhere | App layout, Dashboard, Overview | Baselines recorded, layout streams, the shared patterns are in place |
| 1. Daily planning | M01 My Day, M06 calendar, M03 earnings | A01 live operations | Dashboard, My week, My work, Overview | A member and a restricted admin can plan a day from existing records, within budget |
| 2. Task coordination | M04 blockers, M05 discussions | A03 recurrence, A04 dependencies, A06 quality | Tasks, paper page, Work review, Team performance | A weekly task can wait, open, be discussed, corrected and completed |
| 3. Class operations | M07 duty mode, M10 leave and cover | A05 readiness, A10 shifts, A02 allocation | Classes, Dashboard duty view, My week, Members (days off), Team performance | A physical and an online session can be staffed, covered and closed from phones |
| 4. Work and learning | M02 smart logging, M08 portfolio, M09 guides, M11 achievements | Integrated review and publishing | My work, My performance, Work review, Tasks | A piece of work goes from suggestion through approval into its owner's history |
| 5. Resources and finance | Own expense requests, equipment acknowledgement | A07 profitability, A08 expenses, A09 equipment | Income & profit, My work, Classes, Profile | Main admins can trace costs to evidence and reconcile totals |
| 6. Automation | Ordinary task and bell updates | A11 rules, A12 briefing | Notifications, Overview, Page access | A replay produces no duplicates and a restricted admin sees only permitted facts |

**Delivery boundary.** Ship T00 to T03 before any new business table. Phase 4 can start after T05 and phase 5 after T08. Phase 6 follows the workflows it automates. Each phase can pause on its own once its prerequisites exist. Suggested branching is one branch and one PR per phase, all cut from `origin/main`. The owner confirms this before phase 1 starts.

## Performance and smoothness

### Approach, checked against the Next.js 16.4.6 docs

| Need | Technique | Doc |
|---|---|---|
| Something on screen the instant a link is pressed | Keep a `loading.tsx` per route, shaped like the real page. The docs note that `loading.js` is prefetched as the instant fallback, while plain `<Suspense>` is not. Every upgraded route already has one, except Profile, which gets one. | `02-guides/streaming.md`, `03-file-conventions/loading.md` |
| Cards that do not wait for each other | Inside the page, wrap each card in its own `<Suspense>` with a skeleton of the same height. Do not await data at the top of the page. Start each query in the card that needs it, or start it in the page and pass the promise to a client card that reads it with `use()`. | `streaming.md` ("Parallel streaming with sibling boundaries", "Push dynamic access down", "Streaming data to the client") |
| The shell itself not blocking | `app/(app)/layout.tsx` awaits the avatar, review count, bell and tute alerts before anything paints on a full load. Move the counts and bell into small Suspense boundaries, and keep only `requireUser` and the access map blocking. | `streaming.md` ("Push dynamic access down") |
| A failing source not breaking the page | Give each card its own error boundary with a retry. An error after streaming starts only replaces that section. | `streaming.md` ("Error handling mid-stream") |
| LCP and layout shift | Keep the page title and the moment's frame outside boundaries. Skeletons reserve exact heights. Charts stay lazy through `components/charts/lazy.tsx`. | `streaming.md` ("Streaming and Web Vitals") |
| Taps that answer at once | Use `useOptimistic` inside `startTransition` for ticks, status changes, replies and acknowledgements, following `components/class-desk/count-entry.tsx` and `components/class-ops/class-list.tsx`. Actions return `ActionResult`. On refusal, roll back, show a toast and keep the input. | `02-guides/server-actions.md` |
| Many quick taps | Next.js runs Server Actions one at a time per client. A checklist tapped ten times would queue ten round trips. Batch the ticks made within about 400 ms into one action. Never fire parallel actions with `Promise.all`. | `server-actions.md` ("Sequential dispatch on the client") |
| Refreshing after a write | Use `revalidatePath` for the affected route, or `refresh()` from `next/cache` inside the action when only the current view changed. Avoid refreshing a whole page for one row. | `04-functions/refresh.md`, `revalidatePath.md` |
| Work done after the response | Keep reminders and notification fan-out in `after()`, as `lib/work/deadlines.ts` already does. Check that nothing awaited before `after()` runs a query. | `04-functions/after.md` |
| Navigation that feels instant | Keep `HoverPrefetchLink` in the sidebar and `staleTimes.dynamic = 30`. Add a `useLinkStatus` hint to sidebar links, so a slow navigation shows a quiet pending mark on the pressed link. | `04-functions/use-link-status.md`, `02-guides/prefetching.md` |
| Live pages | Overview and the duty view refresh every 60 s only while visible, refresh on focus and stop when hidden. Freshness shows with the existing Relative Time and Sync Status components. | Existing pattern in the plan for T03 |
| Long lists | Paginate on the server (50 rows) or window lists over 200 rows. Typing in filters is deferred with `useDeferredValue`. | React |
| Reveals | Optional: React 19.3 `<ViewTransition>` for skeleton-to-content crossfades on Dashboard and Overview only, behind reduced motion. Leave it out if it costs budget. | `02-guides/view-transitions.md` |

**Cache Components stays off for this build.** `next.config.ts` turns it off on purpose because every page is per user. The docs make full instant navigation depend on `cacheComponents` plus `partialPrefetching`, and `"use cache: private"` also requires `cacheComponents`. Turning it on changes every route and is a migration of its own. This build reaches "never wait on a blank page" with prefetched loading frames, streaming cards, `staleTimes` and hover prefetch. After phase 1 measurements, a separate spike can try Cache Components on Dashboard and Overview and report whether it is worth adopting. That spike needs the owner's go-ahead.

### Budgets per page

Measure on the live site, read-only, at 390px with Chrome's Fast 4G and 4x CPU slowdown ("phone"), and on a desktop without throttling ("laptop"). Warm navigation means arriving through the sidebar after one visit.

| Page | Frame after click (warm) | First useful card (phone / laptop) | Everything (phone) | INP | CLS | Added client JS (gzip) |
|---|---|---|---|---|---|---|
| Dashboard / My Day | 100 ms | 1.2 s / 0.6 s | 2.5 s | 150 ms | 0.02 | 25 KB |
| Duty view | 100 ms | 1.0 s / 0.5 s | 1.5 s | 100 ms per tick | 0.02 | 20 KB |
| My week calendar | 100 ms | 1.2 s / 0.6 s | 2.0 s | 150 ms on view switch | 0.05 | 30 KB |
| My work, Ready to log, Portfolio | 100 ms | 1.5 s / 0.8 s | 2.5 s | 150 ms | 0.05 | 25 KB |
| Tasks, member and admin | 100 ms | 1.2 s / 0.6 s | 2.5 s | 100 ms on done, 150 ms on expand | 0.05 | 25 KB |
| Overview | 100 ms | 1.5 s / 0.8 s | 3.0 s | 150 ms | 0.02 | 20 KB, charts lazy |
| Classes, Sessions and Staff | 100 ms | 1.5 s / 0.8 s | 3.0 s | 100 ms per tick | 0.05 | 30 KB |
| Income & profit | 100 ms | 2.0 s / 1.0 s | 3.5 s | 200 ms | 0.05 | 20 KB, charts lazy |
| Team performance | 100 ms | 2.0 s / 1.0 s | 3.5 s | 200 ms | 0.05 | charts lazy |
| Notifications and Rules | 100 ms | 1.0 s / 0.5 s | 2.0 s | 150 ms | 0.02 | 20 KB |

- Every optimistic change shows within one frame (16 ms) of the tap.
- No main-thread task over 50 ms while typing in a reply, filter or quantity.
- No request waterfall deeper than two awaits on the server for any card.
- A page over budget at a phase check is fixed before that phase widens.

**Baseline, 17 December 2026 (before T00).** Measured on the live site from the owner's Chrome on a laptop, signed in as main admin, with no throttling. Phone numbers with throttling are still to be taken in Chrome DevTools. "Server" is the median of three fetches of the page's HTML: when the headers arrive (the shell is ready) and when the last byte arrives (every streamed part is done). "Nav" is a sidebar click after hovering, until the new page has no loading frame left.

| Page | Server, headers / all (ms) | HTML (KB) | Nav, frame / done (ms) |
|---|---|---|---|
| Dashboard | 239 / 406 | 133 | 31 / 378 |
| My week | 232 / 236 | 92 | 47 / 659 |
| My work | 311 / 314 | 106 | not taken |
| Tasks | 265 / 267 | 103 | 14 / 400 |
| My performance | 275 / 282 | 109 | not taken |
| Overview | 235 / 283 | 127 | 108 / 470 |
| Admin tasks | 217 / 408 | 252 | 44, no frame seen |
| Classes | 224 / 240 | 122 | not taken |
| Income & profit | 220 / 233 | 130 | 74, no frame seen |
| Team performance | 238 / 316 | 191 | 37, no frame seen |
| Work review | 211 / 284 | 149 | 14 / 344 |
| Notifications | 264 / 275 | 244 | 31 / 326 |

One long task (61 ms) appeared, on arriving at Overview. Everything else stayed under 50 ms. On a laptop the server is already quick. Most of the waiting is the shell holding for its counts on a full load, and one dependent query on Dashboard (the pay month before everything else), which T00 removes.

**How to measure.** Record a baseline of today's pages in T00 before any change. At each phase check, record the same numbers. In development, a small `useReportWebVitals` logger (T00) prints LCP, INP and CLS to the console. Use Chrome's Performance panel for INP and long tasks, and `next build` output for route JS size. Adding Vercel Speed Insights would give field numbers, but it is a new dependency, so ask the owner first.

## UI component sources

### House rules

- **Reuse first.** The repo already holds 60+ adapted components under `components/aceternity`, `components/animate-ui`, `components/21st`, `components/beautiful-ui`, `components/rare-ui`, `components/magicui`, `components/reactbits`, `components/liquid-glass` and `components/fx`.
- **Adapting a new one.** Copy the pattern into `components/<source>/<name>.tsx` with a one-line credit header (name, URL, licence), as existing files do. Restyle it to the house tokens, weights 400 and 500, no glow, and reduced motion through `components/fx/motion-root.tsx`. Add no npm dependency for a pattern that is a few dozen lines.
- **shadcn.** The repo has no `components.json`. It already has the newest primitives (Field, Item, Empty, Spinner, Kbd, Button Group, Input Group, Native Select). To browse registries such as Rare UI through the shadcn MCP, run `npx shadcn@latest mcp init --client claude` once with the owner's OK, because it writes MCP config. Components are still hand-adapted, not installed wholesale.
- **liquidglassdesign.com/ui.** Its catalogue was not reviewed while planning. At build time, take only pieces that fit the glass rules (a segmented control or toolbar). The existing glass utilities and the Liquid Glass kit's Slide to Confirm already cover most needs.

**Kept out of new work** (glow, gradient or looping, which break the style rules): React Bits Aurora, Gradient Text, Shiny Text, Glare Hover and Spotlight Card; Magic UI Border Beam, Shimmer Button, Meteors and Sparkles; Aceternity Background Beams, Spotlight, Lamp and Glowing Effect; and animated gradient or bubble backgrounds from any source. Existing pages that use them are left alone unless the owner asks.

### Shared across pages (all reuse)

| Element | Component | Source |
|---|---|---|
| Dialogs, phone drawers, popovers, tooltips | `animate-ui/components/radix/{dialog,drawer,popover,tooltip}` | animate-ui |
| Buttons; buttons with saving and saved states | `animate-ui/components/buttons/button`; `aceternity/stateful-button` | animate-ui, Aceternity |
| Tabs inside a page; small 2 to 4 option switches | `fx/sliding-tabs`; `rare-ui/pill-switcher` | animate-ui style, Rare UI |
| Live counts; figures on load | `animate-ui/components/texts/sliding-number`; `reactbits/count-up` | animate-ui, React Bits |
| "Checked 2 min ago", source health | `21st/relative-time`, `21st/sync-status` | 21st.dev (Kibo UI) |
| Done, Ready, Covered, Approved | `fx/stamp` | House signature |
| Floating action bar on phones | `fx/dock` with `glass-bar` | Aceternity Floating Dock, house glass |
| Irreversible phone actions (finish a duty, approve leave) | `liquid-glass/slide-to-confirm` | Liquid Glass kit |
| Avatars with tooltips | `fx/people` | Aceternity Animated Tooltip |
| Empty, loading, fields, keycaps | `ui/{empty,skeleton,field,kbd,spinner,item}` | shadcn |
| Status of an item | `fx/status-dot`, `reactbits/status-mark` | House, React Bits |
| Person preview on hover (new) | `ui/hover-card` | shadcn, new add |

### Page by page

| Page | Element | Component | Source | Status |
|---|---|---|---|---|
| **Dashboard → My Day** | Hero and pay period | `fx/desk`, `fx/period-ruler` | House | Reuse |
| | Next duty card | `fx/glass` over the desk, `fx/ring` for checklist progress | House liquid glass | Reuse |
| | Today list with sections | `beautiful-ui/task-rows` pattern, `ui/item` | Beautiful UI, shadcn | Reuse |
| | Swipe to mark done on phones | `reactbits/swipe-row` | React Bits | Reuse |
| | Ready-to-log nudge | `beautiful-ui/recommendation-card` | Beautiful UI | Reuse |
| | Earnings tracker | Existing `member/pay-phone` plus a breakdown in `ui/item` rows with `sliding-number` | House, animate-ui | Reuse and extend |
| | Cover requests to answer | `beautiful-ui/approval-card` | Beautiful UI | Reuse |
| **Duty view** `/dashboard/duty/[id]` | Checklist | `rare-ui/checklist` (Task List) | Rare UI | Reuse |
| | Start, report and finish bar | `fx/dock`, `liquid-glass/slide-to-confirm` for Finish | Aceternity, Liquid Glass kit | Reuse |
| | Report an issue with a photo | `animate-ui` drawer, `aceternity/file-upload` | animate-ui, Aceternity | Reuse |
| | Handover note | `ui/field`, `ui/textarea` | shadcn | Reuse |
| **My week → calendar** | Agenda | `aceternity/timeline` | Aceternity | Reuse |
| | Week and month grid | Calendar month view adapted to `components/21st/calendar-grid.tsx` | 21st.dev (Kibo UI Calendar) | New adapt |
| | Date jump | `ui/calendar` | shadcn (react-day-picker) | Reuse |
| | Leave request in steps (dates, affected duties, cover) | `reactbits/stepper` in an animate-ui drawer or dialog | React Bits, animate-ui | Reuse |
| **My work** | Ready to log tray | `beautiful-ui/approval-card` per suggestion, `21st/suffix-number-input` for quantity | Beautiful UI, 21st.dev | Reuse |
| | Confirm several at once | `21st/selection-dock` | 21st.dev | Reuse |
| | Portfolio by month | `rare-ui/folder-component`, `aceternity/lens` for previews | Rare UI, Aceternity | Reuse |
| | Guides search | `ui/command`, `ui/accordion` | shadcn | Reuse |
| | Requests with receipts | `aceternity/file-upload`, `reactbits/status-mark` | Aceternity, React Bits | Reuse |
| **My performance** | Milestones | `magicui/circular-progress`, `reactbits/flip-card` (rule and evidence on the back) | Magic UI, React Bits | Reuse |
| | Existing charts | Radar, donut and radial kept as they are | House | Keep |
| **Tasks** | Discussion thread | `ui/item` rows, mention picker in `ui/command` inside an animate-ui popover | shadcn, animate-ui | Reuse |
| | Blocker chip and panel | `fx/status-dot`, `beautiful-ui/approval-card` for acknowledge and resolve | House, Beautiful UI | Reuse |
| | "Waits for" chain | `fx/journey-beam` style line between prerequisites | Aceternity Tracing Beam | Reuse |
| | Recurrence editor | `rare-ui/pill-switcher` (weekly or monthly), `ui/toggle-group` (weekdays), `ui/calendar` preview of the next three dates | Rare UI, shadcn | Reuse |
| **Classes → Sessions** | Readiness board (Overview moment) | `rare-ui/checklist`, `fx/ring`, `fx/people` | Rare UI, House | Reuse |
| | Session switcher | `rare-ui/pill-switcher` | Rare UI | Reuse |
| **Classes → Staff** | Week coverage grid | `rare-ui/series-matrix` pattern with role rows and day columns | Rare UI | Reuse and extend |
| | Assignee suggestions with reasons | `beautiful-ui/recommendation-card` | Beautiful UI | Reuse |
| | Cover before and after | `beautiful-ui/diff-table` | Beautiful UI | Reuse |
| **Classes → Equipment** | Register | `beautiful-ui/records-table`, `fx/people` for holders | Beautiful UI | Reuse |
| **Team performance** | Workload this week | `charts/ranked-bars` | House | Reuse |
| | Correction categories | `analytics/section-donut` style donut | House | Reuse |
| **Members → days off and leave** | Approval queue | `beautiful-ui/approval-card`, `beautiful-ui/diff-table` | Beautiful UI | Reuse |
| **Work review** | Source of a suggestion; correction tags | Existing `admin/review-desk`, `ui/multi-select`, guide link through `ui/command` | House, shadcn | Extend |
| **Income & profit** | Class margins | `charts/mirror-bars` (income against cost), `beautiful-ui/records-table` with the unallocated row pinned | House, Beautiful UI | Reuse |
| | Split a shared cost | `21st/suffix-number-input` with `%` | 21st.dev | Reuse |
| | Expense queue | `beautiful-ui/approval-card`, `aceternity/lens` on receipts, `aceternity/stateful-button` | Beautiful UI, Aceternity | Reuse |
| **Overview** | Exception groups | `beautiful-ui/insight-cards` | Beautiful UI | Reuse |
| | Freshness | `21st/sync-status`, `21st/relative-time` | 21st.dev | Reuse |
| | Today's class at risk | `aceternity/sticky-banner`, only for today and only when a class within 3 hours is not ready | Aceternity | Reuse |
| | Daily briefing | `aceternity/timeline` with yesterday, today and risks | Aceternity | Reuse |
| **Page access** | New permission rows | Existing dialog controls in `admin/member-dialogs` | House | Extend |
| **Notifications** | Automated updates | `reactbits/animated-list` | React Bits | Reuse |
| | Rules: trigger, condition, action | `reactbits/stepper`, `beautiful-ui/fine-tune-card` for options | React Bits, Beautiful UI | Reuse |
| | Rule preview | `beautiful-ui/diff-table` | Beautiful UI | Reuse |
| | Run history and health | `21st/sync-status`, `21st/relative-time` | 21st.dev | Reuse |
| **Profile** | Equipment to acknowledge | `beautiful-ui/approval-card` | Beautiful UI | Reuse |

New adaptations in the whole build: one calendar grid (Kibo UI via 21st.dev) and one shadcn Hover Card. Everything else is reused.

## File ownership and access

| Area | Existing integration point | New responsibility |
|---|---|---|
| Shell | `app/(app)/layout.tsx`, `components/app-sidebar.tsx` | Stream the badge counts and bell. Add a pending hint to links. |
| Home and schedule | `app/(app)/dashboard/page.tsx`, `app/(app)/week/page.tsx`, `app/(app)/admin/(overview)/page.tsx` | `lib/agenda/` and `lib/operations/` project existing records into links. No copied tasks and no stored dashboard totals. |
| Work and review | `lib/actions/{tasks,papers,submissions}.ts`, `lib/papers/drafts.ts`, `lib/marks/pay.ts`, `components/admin/review-desk.tsx` | Keep the task lifecycle, stage transitions and submission paths. New tables reference their source IDs. |
| Class, staffing and stock | `lib/class-ops/queries.ts`, `components/class-ops/class-ops-workspace.tsx`, `lib/team/availability.ts`, `lib/actions/days-off.ts`, `lib/actions/tutes.ts` | `fee_classes` → sessions → shifts and readiness items. Only existing stock actions change inventory. |
| Money | `lib/money/{queries,build}.ts`, `lib/payments/analytics.ts` | Expenses and allocations supplement organisation totals. Keep the old summary for reconciliation. |
| Identity and menus | `lib/auth/{page-access,navigation,index}.ts`, `lib/core/validation.ts`, `components/admin/member-dialogs.tsx` | Add matching UI and database permissions in the phase that uses them. Test both the page guard and direct database access. |
| Notifications | `lib/notifications/index.ts`, `components/notifications/notification-item.tsx`, `app/api/hooks/push/route.ts`, `app/(app)/notifications/page.tsx` | Use existing delivery. Notify once per recipient and transition. Use generic copy and protected links for sensitive changes. |

| Operation | Member | Authorised staff | Main admin |
|---|---|---|---|
| Personal calendar, suggestions, portfolio, pay | Own only | Existing role-specific review access stays separate | Existing payroll controls |
| Tasks, paper discussions and quality | Assigned work or permitted paper | Source page view reads, edit acts. Review decisions need review edit. | Same audit rules |
| Class readiness and shifts | Assigned shift and assigned checklist items only | Classes controls session details. New `roster` key controls staffing and cover, and opens Classes → Staff even without Classes access. | Can delegate separately |
| Guides and equipment | Published audience or own custody only | New `guides` and `equipment` keys control editors | Can delegate separately |
| Requests, profit and rules | Own expense requests only | New `expenses` key may view the queue. No access through Overview or class grants. | Money and automation management, no self-approval |

Main-only operations need a main-admin check in both server actions and database functions. A generic page check alone can grant ordinary admins default edit rights. Keep new grants explicit for existing non-main accounts. Update `defaultAccess`, SQL `has_page` and the page-access save validator together for each new key. Preserve the latest Marks and A/L Results exceptions. A member holding a delegated view grant may still perform narrowly scoped personal actions as an assignee.

## How to execute each task

- Paths are relative to the repository. In file lists a leading **+** means create, and braces expand to the listed files. `Client` means the signed-in Supabase client, IDs are UUID strings, days are YYYY-MM-DD and new calculations use integer cents.
- Each task's test name identifies `tests/unit/<name>.test.ts`. **DB** adds `tests/db/<name>.test.ts`. **SQL** adds `supabase/migrations/<version>_<name>.sql`, with versions reserved after the latest migration at build time.
- Each SQL change includes foreign keys, lookup indexes, safe reapplication, explicit grants, RLS, actor checks and audit events for decisions. Downloads use private storage with fresh access checks. Mutations use validated server actions with `ActionResult`, transactional functions for multi-row writes and a targeted refresh.
- Run the named tests before implementation and see the expected failure. Run `npm test -- tests/unit/<name>.test.ts` and, for DB, `npm run test:db -- tests/db/<name>.test.ts`. Repeat after implementation until everything passes.
- **Feel checks for every task that touches UI.** Open the page at 390px and on a laptop. Confirm the loading frame matches the layout, each new card streams in its own boundary, writes show at once and roll back on refusal, double taps create one record, keyboard focus is visible, empty and failed states read well, and there is no sideways scroll. Record the page's numbers against its budget.
- Each task ends ready to commit with a plain message (for example "Share the agenda between My Day and My week"). Commit and push only after the owner says "yes, push".
- At each phase run `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:db` and `npm run build`. Then test with a member, a delegated viewer, an editor and a main admin, using synthetic records only.

## Phase 0 · Foundations

### T00 · Make the shell and shared patterns fast

**Files** `app/(app)/layout.tsx`, `components/app-sidebar.tsx`, `app/(app)/dashboard/page.tsx`, `app/(app)/admin/(overview)/page.tsx`, + `app/(app)/profile/loading.tsx`, + `components/dev/web-vitals.tsx`. **Tests** `shell-streaming`.

- [x] Record the baseline. For Dashboard, My week, My work, Tasks, Overview, Classes, Income & profit and Team performance, record frame time, first useful card, everything, INP, CLS and route JS, phone and laptop, on the live site read-only. Keep the numbers in this plan's phase check table.
- [x] Stream the shell. Keep `requireUser`, the access map and the sidebar state blocking. Move the pending review count, the bell and the tute alerts into small Suspense boundaries that show a neutral badge placeholder. Check that a full load paints the sidebar and `loading.tsx` before those queries finish.
- [x] Add a `useLinkStatus` hint inside the sidebar's `HoverPrefetchLink`: a quiet pending mark on the pressed item, with no spinner and no layout change.
- [x] Split Dashboard and Overview into sibling Suspense cards without changing how they look. Each card fetches its own data. The page awaits only the profile. Match each card's skeleton to its height.
- [x] Give each card an error boundary with a retry that does not reload the page.
- [x] Add the development-only `useReportWebVitals` logger, rendered only when `NODE_ENV` is development.
- [x] Verify that a deliberately slowed card (a test-only delay) leaves every other card visible, a thrown card shows only its own error, and the pages look identical to today when all data is present.

## Phase 1 · Daily planning

### T01 · Share the agenda between My Day and My week · M01, M06

**Files** + `lib/agenda/{build,queries}.ts`, + `components/agenda/{my-day,agenda-list,calendar-grid}.tsx`, + `components/21st/calendar-grid.tsx`, `app/(app)/{dashboard,week}/page.tsx`, `app/(app)/{dashboard,week}/loading.tsx`. **Tests** `member-agenda`.

- [ ] Write failing tests for: a stage with a matching task, an overdue task, a waiting stage, an undated task, a time crossing Colombo midnight and a returned submission.
- [ ] Extract the My week selection into `getMyAgenda(client: Client, from: string, to: string): Promise<AgendaItem[]>`. Each item carries source kind, ID, title, first and last day, optional due instant, state and permitted link. Exclude tasks that have a paper stage. Restrict marking to the member's assigned scope. Keep unavailable sections distinct from empty ones.
- [ ] Add My Day at the top of Dashboard, in its own boundary, keeping the existing cards below. Group items as overdue, today, waiting on you, returned and ready to log. Keep undated items reachable under "No date". Mark done straight from a row: optimistic, the row glides out and the stamp lands. Swipe on phones.
- [ ] Add agenda, week and month modes to `/week`, switched with `fx/sliding-tabs` and kept in the URL. Preserve the current seven-day default and existing days off. Switching views happens on the client from data already loaded for the range, with no server round trip.
- [ ] Verify each example appears once per relevant day, sorted by urgency and time, links to the right record and never shows another member's entry. Check the budgets.

### T02 · Explain the earnings estimate · M03

**Files** + `lib/work/earnings.ts`, + `components/member/earnings-breakdown.tsx`, `app/(app)/{dashboard,work}/page.tsx`. **Tests** `member-earnings`.

- [ ] Write a failing test for a fixed salary of 10,000, approved 2,000, pending 500 and rejected 300. Expect a base estimate of 12,000 and a clearly conditional 12,500 if all pending work is approved. Test the 10th, the 11th, a future salary start and both visibility switches.
- [ ] Share `estimateEarnings(fixedCents: number, approvedCents: number, pendingCents: number): {baseCents: number, possibleCents: number}`. Read existing salary, submission and payslip data. Label accrued salary separately so it is never added twice.
- [ ] Show the breakdown beside the existing pay ruler and phone on Dashboard, and on My work, in its own boundary. Link to the closed payslip when permitted. Respect `SHOW_MEMBERS_THEIR_EARNINGS` and `MEMBERS_CAN_SEE_PAYSLIPS` independently.
- [ ] Confirm parity with existing summaries, no payroll writes, and no hidden amount in the response when disabled.

### T03 · Surface live operational exceptions · A01

**Files** + `lib/operations/{summary,queries}.ts`, + `components/admin/operations-panel.tsx`, `app/(app)/admin/(overview)/page.tsx`. **Tests** `operations-overview` DB.

- [ ] Write failing tests for an overview-only user, a revoked page grant, an unavailable stock source and more than 1,000 tasks. A hidden source reveals neither a count nor a label.
- [ ] Implement `getOperations(client: Client, day: string): Promise<OperationGroup[]>`, with source, count, severity, checked time, link and availability for each group. Authorise each source before querying. Start with late tasks, paper deadlines, review backlog, marking progress and tute shortages. Use source aggregates, never full row loads.
- [ ] Add the panel at the top of Overview with insight cards, each in its own boundary, so a slow source never holds back the others. Each count opens its filtered source. Refresh every 60 s while visible and on focus, drop revoked data and label stale sources with Sync Status. Later tasks register blockers, sessions and staffing here.
- [ ] Compare each count with its filtered source under the same permissions. Verify that an unavailable source never appears as zero. Check the budgets.

## Phase 2 · Task coordination

### T04 · Add replies, mentions and private attachments · M05

**Files** + `lib/actions/discussions.ts`, + `components/tasks/discussion.tsx`, `components/tasks/task-row.tsx`, `components/papers/paper-notes.tsx`, `lib/actions/papers.ts`. **Tests** `work-discussions` DB SQL.

- [ ] Write failing tests for a reply to another task, a mention outside the audience and a former assignee requesting a file. Preserve an existing paper note that has no replies.
- [ ] Implement `postReply(target: {kind: "task" | "paper", id: string}, parentId: string | null, body: string, mentions: string[], fileIds: string[])`. Store ordinary task comments separately. Extend existing paper notes with reply metadata. Route stage tasks to their paper discussion with the stage filter.
- [ ] Show the thread in the expanded task row, loaded only when the row opens. A posted reply appears at once as "Sending" and settles when confirmed. A failed post keeps the text and offers a retry. Validate parent, mentions and private file ownership on the server. Notify each eligible mentioned user once, never alert the author, and recheck access before every download.
- [ ] Verify old notes remain readable, paper and stage links share a thread, a revoked user cannot request a fresh file, and typing in the reply box never lags.

### T05 · Track blockers and correction outcomes · M04, A06

**Files** + `lib/actions/work-issues.ts`, + `components/tasks/work-issues.tsx`, `components/tasks/task-row.tsx`, `components/papers/my-stage-panel.tsx`, `components/admin/review-decision.tsx`, `app/(app)/admin/team/page.tsx`, `lib/operations/queries.ts`, `lib/agenda/queries.ts`. **Tests** `work-issues` DB SQL.

- [ ] Write failing tests for double acknowledgement, an unauthorised reviewer, a reopened issue counted twice and a resolution without a note. Verify a blocker does not change a paper's stage.
- [ ] Add `work_issues` with append-only transitions. Each issue references exactly one task, stage or submission, and stores kind, category, severity, owner, evidence and state. Implement `transitionIssue(id: string, version: number, next: "acknowledged" | "resolved" | "open", note: string)`. Route new issues to the responsible editor or an unassigned queue.
- [ ] Let members raise a blocker in two taps from the row: pick a kind, then add an optional note or photo. Let reviewers tag corrections during existing review decisions, keeping the original comment and approval rules. Link corrections to fixes and optional guidance. Show recurring categories on Team performance only to readers with access to the source.
- [ ] Show open items on My Day and Overview. Verify one owner notification per transition, no payroll changes and matching counts after a reopen.

### T06 · Release ordinary tasks when prerequisites finish · A04

**Files** + `lib/tasks/dependencies.ts`, `lib/actions/tasks.ts`, `lib/tasks/queries.ts`, `components/tasks/{task-dialog,task-row}.tsx`, `lib/agenda/queries.ts`. **Tests** `task-dependencies` DB SQL.

- [ ] Write failing tests for self-links, concurrent opposite links, a three-node cycle, a premature direct completion and a child with two prerequisites where only one is done.
- [ ] Add unique `task_dependencies(task_id, requires_id)`. Implement `setPrerequisites(taskId: string, requiredIds: string[])` for ordinary tasks only. Serialise graph edits, reject cycles, exclude stage tasks and use the existing waiting and open states. Guard all status writes in the database.
- [ ] Open a waiting task exactly once, after every prerequisite is done. Cancelling a prerequisite needs an editor to remove or replace the dependency. Block deletion of referenced tasks. On undo, return unstarted children to waiting, and require explicit review if work was already submitted or finished.
- [ ] Show "Waits for" as a short chain in the row without exposing hidden task titles. Verify existing paper handoffs and reminders still work.

### T07 · Schedule recurring tasks · A03

**Files** + `lib/tasks/recurrence.ts`, + `lib/actions/recurrence.ts`, + `components/tasks/recurrence-editor.tsx`, `components/tasks/{admin-task-board,task-dialog}.tsx`, `lib/actions/tasks.ts`. **Tests** `recurring-tasks` DB SQL.

- [ ] Write failing tests for two runs on the same day, February 29, a monthly 31st, a paused series, a deactivated assignee and a changed task type with newly required fields.
- [ ] Implement `occurrenceDays(rule: RecurrenceRule, from: string, to: string): string[]` for weekly weekdays or a monthly day, with a start and an optional end. Clamp a missing day to the month end. In the task dialog, preview the next three dates and the assignee as the rule is edited, computed on the client with no round trip.
- [ ] Store task templates and unique series and day occurrences. Use the existing database scheduling pattern to create ordinary tasks seven days ahead, with a manual catch-up action. Recheck the creator's rights, fields and assignee. Log failures for correction. Apply edits only to dates not yet created, and show already-created work separately.
- [ ] Confirm the preview and the generated dates agree across month ends, retries produce one task, and pausing leaves existing work intact.

## Phase 3 · Class operations

### T08 · Schedule sessions and evaluate readiness · A05

**Files** + `lib/sessions/{readiness,queries}.ts`, + `lib/actions/sessions.ts`, + `components/class-ops/{session-board,readiness-board}.tsx`, `components/class-ops/class-ops-workspace.tsx`, `app/(app)/admin/class-ops/{page,loading}.tsx`, `lib/operations/queries.ts`. **Tests** `session-readiness` DB SQL.

- [ ] Write failing tests for a cancelled session, a missing hall, an online class without a link, unknown stock, a conflicting centre time and a paper revision after an earlier check.
- [ ] Add `class_sessions` referencing `fee_classes`, with an optional centre and exam, times, delivery mode, topic, coordinator and lifecycle (draft, published, running, closed, cancelled). Add required checklist items with owner, source, evidence and timestamps. Store readiness separately from lifecycle.
- [ ] Implement `sessionReadiness(items: ReadinessItem[]): "ready" | "needs_attention" | "unknown"`. Require at least one applicable check. A known failure takes priority, and unavailable evidence stays unknown. Use manual staffing until T09. Use explicit session links for paper version, printing and tutes, because a monthly plan alone cannot prove delivery. Require confirmation for the LMS upload and hall or online arrangements.
- [ ] Add a Sessions tab to Classes with the readiness board as its moment. Ticks are optimistic and batched. Link upcoming exceptions from Overview. Allow class editors to start with outstanding items only after recording a reason. Keep the closing checklist and outstanding actions. Verify no fee or stock mutation, and check the budgets.

### T09 · Publish shifts and run phone duties · A10, M07

**Files** + `lib/sessions/shifts.ts`, + `lib/actions/shifts.ts`, + `components/class-ops/roster.tsx`, + `app/(app)/dashboard/duty/[id]/{page,loading}.tsx`, + `components/member/duty-view.tsx`, `components/class-ops/session-board.tsx`, `lib/agenda/queries.ts`, `lib/sessions/queries.ts`, `lib/auth/{navigation,page-access}.ts`. **Tests** `class-shifts` DB SQL.

- [ ] Write failing tests for overlapping published shifts, a back-to-back shift wrongly blocked, a missing required role, two starts, a stale reassignment and an assignee trying to read fee or student records.
- [ ] Add the `roster` key. Planners who cannot open Classes see only its Staff tab. Store `staff_shifts` with an optional session, role, venue, start and end and state, plus assignment history and required staffing slots. Allow office, meeting, marking, class and invigilation duties. Reject overlaps transactionally for published assignments, and treat availability notices as warnings.
- [ ] Implement `recordDuty(shiftId: string, version: number, event: "start" | "check" | "issue" | "finish", itemId: string | null, note: string)`. Check the current assignment and session state. The duty view is one column at 390px, with the dock for Start and Report issue and Slide to Confirm for Finish. Ticks are optimistic and batched, retry after a network drop and show "Saved" or "Waiting to save" with Sync Status. Link stock editors to the existing handout action. A checklist tap never subtracts stock.
- [ ] Feed published shifts into T01, staffing into T08 and gaps into T03. Verify that rescheduling and cancelling update both sides, incomplete handovers stay visible, and a former assignee cannot write. Check the duty view budget on a throttled phone.

### T10 · Request leave and approve cover · M10

**Files** + `lib/team/cover.ts`, + `lib/actions/cover.ts`, + `components/team/leave-request.tsx`, `components/team/days-off-card.tsx`, `components/class-ops/roster.tsx`, `lib/team/days-off-queries.ts`, `app/(app)/{week,admin/members}/page.tsx`. **Tests** `leave-cover` DB SQL.

- [ ] Write failing tests for stale acceptance, declined cover, self-approval, two planners acting at once and an existing personal day off overlapping a request.
- [ ] Store private `leave_requests` with pending, approved, declined or withdrawn states. Store per-shift proposals with the assignment version and the proposed member's response. Show affected tasks and paper stages to their authorised editors. Keep private reasons out of team availability.
- [ ] Build the request in three steps on My week: dates, then the duties it touches, then cover. The replacement answers from My Day. Planners approve from the Members page and Classes → Staff, with a before-and-after diff. Implement `decideLeave(requestId: string, version: number, approve: boolean, note: string)`. On approval, recheck acceptance, role, time and conflicts under lock. Update accepted shifts and record approved availability once. If cover is missing, a named planner must own the visible vacancy. Never reassign tasks or paper stages implicitly.
- [ ] Verify both calendars, notifications and history after a swap. A member cannot remove approved leave through the old day-off deletion. Existing informal days off stay editable.

### T11 · Explain suggested assignees · A02

**Files** + `lib/team/suggestions.ts`, `lib/team/availability.ts`, `components/tasks/task-dialog.tsx`, `components/papers/new-paper-dialog.tsx`, `components/class-ops/roster.tsx`, `app/(app)/admin/team/page.tsx`. **Tests** `staff-suggestions` DB.

- [ ] Write failing tests for a wrong role, missing history, a shift clash, approved leave and two candidates with equal workloads. Verify no private leave text or performance detail reaches an audience not allowed to see it.
- [ ] Implement `rankCandidates(input: Candidate[]): Suggestion[]`. Filter inactive and ineligible staff. Separate hard clashes from warnings. Order available candidates by due work in the relevant window, then by comparable stage completion time, but only if everyone tied has at least three samples. Otherwise order the tied group by stable member ID. Show the reasons and counts.
- [ ] Reuse the picker on tasks, papers and shifts, loading suggestions when the picker opens, not with the page. Add a "This week's load" card to Team performance. Keep the final choice with the coordinator, recheck it on save, and keep existing warnings when a history source fails.
- [ ] Compare suggestions with a hand-checked sample that includes a new member and someone on leave. Verify the system never assigns on its own.

## Phase 4 · Work and learning

### T12 · Collect ready-to-log work in one place · M02

**Files** + `lib/work/suggestions.ts`, + `components/member/ready-to-log.tsx`, `app/(app)/work/page.tsx`, `app/(app)/work/marking/page.tsx`, `lib/actions/submissions.ts`, `lib/agenda/queries.ts`, `components/admin/review-desk.tsx`. **Tests** `work-suggestions` DB SQL.

- [ ] Write failing tests for an already claimed Drive video, a partially logged marking set, a completed design with no rate, a paper listed as a generic task and two simultaneous confirmations.
- [ ] Implement `getWorkSuggestions(client: Client): Promise<WorkSuggestion[]>` using `getPaperDrafts`, existing marking counts, the Drive selection and eligible completed tasks that have a rate and quantity. Keep manual video choice. Use a stable source reference and the remaining quantity. Never guess a missing rate.
- [ ] Add the Ready to log tray above the existing list, in its own boundary. Each card shows evidence, period and an editable quantity. Confirm one or several with the selection dock. Confirmed cards leave optimistically and the stamp lands. Dismiss only the current suggestion version. Enforce source-level uniqueness or remaining quantity under lock across manual and suggested entry. Reuse existing actions, closed-period guards and rejected-work correction paths. Work review shows the suggestion's source.
- [ ] Confirm one pending submission, unchanged pay before approval and no automatic submissions. Reconcile the remaining quantity after edits and deletions.

### T13 · Build a private portfolio from approved contributions · M08

**Files** + `lib/work/portfolio.ts`, + `app/(app)/work/portfolio/{page,loading}.tsx`, `app/(app)/work/page.tsx`. **Tests** `member-portfolio` DB.

- [ ] Write failing tests for another person's submission, pending or reversed work, a private student answer, expired evidence and a second page of results.
- [ ] Implement `getMyPortfolio(client: Client, filters: PortfolioFilters): Promise<PortfolioPage>` over approved submissions, paged at 50. Filter by period, role and kind. Keep source references and fetch authorised previews only when one is opened. Exclude student answers and private financial evidence.
- [ ] Add the Portfolio tab to My work, with months as folders and a clear unavailable state for deleted or inaccessible files. Verify pagination, updated approval status and private access.

### T14 · Publish searchable internal guides · M09

**Files** + `lib/guides/search.ts`, + `lib/actions/guides.ts`, + `app/(app)/work/guides/{page,loading}.tsx`, `lib/auth/{page-access,navigation}.ts`, `components/tasks/{task-row,work-issues}.tsx`, `components/admin/review-decision.tsx`, `components/command-menu.tsx`. **Tests** `team-guides` DB SQL.

- [ ] Write failing tests where a draft, an archived version, a restricted title or a private attachment appears in search for an excluded role. Include Sinhala and English titles.
- [ ] Add the `guides` editor key and versioned articles with audience roles, tags, searchable text, private templates and training links. Implement `searchGuides(client: Client, text: string, roleId?: string): Promise<GuideHit[]>`. Apply audience checks before filtering and pagination.
- [ ] Add a Guides tab to My work, with search as you type (deferred input, results within budget) and the same search in the command menu. Editors get draft, preview, publish, revise and archive on the same tab. Show matching guides inside a task, a blocker or a correction. Verify a draft revision leaves the published version visible until it is replaced.

### T15 · Recognise personal milestones · M11

**Files** + `lib/work/achievements.ts`, + `components/member/achievements.tsx`, `app/(app)/performance/page.tsx`. **Tests** `personal-achievements`.

- [ ] Write failing tests for duplicate events, sparse history, cancelled tasks, approved leave and a reversed approval.
- [ ] Implement `personalMilestones(history: MilestoneHistory): Milestone[]`. Proposed first milestones are the first approved contribution, five eligible tasks on time and five approvals without requested corrections. Count distinct source IDs, exclude cancelled and leave-conflicted duties, and mark insufficient data as pending.
- [ ] Add milestones to My performance below the existing charts, in their own boundary. Show the rule, progress and source links privately. Confirm there is no public ranking, salary change or absence penalty.

## Phase 5 · Resources and finance

### T16 · Separate purchases, receipts and reimbursements · A08

**Files** + `lib/money/expenses.ts`, + `lib/actions/expenses.ts`, + `components/money/expense-requests.tsx`, + `app/(app)/work/requests/{page,loading}.tsx`, `app/(app)/admin/money/page.tsx`, `lib/auth/page-access.ts`. **Tests** `expense-requests` DB SQL.

- [ ] Write failing tests for self-approval, double reimbursement, a missing receipt, a stale edit after approval, an unauthorised receipt download and a cost already recorded by printing or Speed Post.
- [ ] Add `expense_requests`, private receipts and decision history. Support advance purchase requests and expenses already paid. Store category, amount, the actual expense date, an optional class or session, payer and an external reference. Keep authorised spending distinct from accepted actual cost.
- [ ] Implement `decideExpense(id: string, version: number, decision: "authorise" | "accept_receipt" | "decline" | "reimburse", note: string)`. Approval needs a different main admin. With only one main admin, their own request stays pending. Record the reimbursement reference and time without initiating transfers or touching payroll.
- [ ] Members submit and track requests in My work → Requests, with the receipt upload working from a phone camera. Main admins work through a queue in Income & profit, seeing receipts, duplicate warnings and actions. Verify one accepted cost even after reimbursement, no duplicated existing costs and a reason on every decline.

### T17 · Reconcile class margins to Income & profit · A07

**Files** + `lib/money/allocation.ts`, + `components/money/class-margin.tsx`, `lib/money/{queries,build}.ts`, `lib/actions/money.ts`, `app/(app)/admin/money/{page,loading}.tsx`. **Tests** `class-margins` DB SQL.

- [ ] Write failing tests for 10,000 cents split three ways, a missing fee, a shared print job, an open payroll period, an oversubscribed allocation and an accepted receipt already linked to another cost.
- [ ] Extend monthly cost detail with stable source IDs for staff, printing, postage and accepted expenses. Keep each source's month convention. Link direct costs first. Store explicit main-admin splits with history. Keep every unexplained remainder in an unallocated row.
- [ ] Implement `allocateCost(totalCents: number, shares: Share[]): AllocationResult`. Accept percentages up to 100%, calculate in cents, and give rounding cents by largest fractional remainder, then by stable class ID. A full equal split gives 3,334 + 3,333 + 3,333. Recheck totals when the source changes.
- [ ] Add class margins to Income & profit in their own boundary, with the charts loaded lazily. Mark incomplete income, unallocated costs and estimated salaries clearly. Verify class margins minus unallocated costs equal organisation profit on the same known-income basis, and that the old summary plus new accepted expenses matches the new report.

### T18 · Track equipment custody · A09

**Files** + `lib/equipment/custody.ts`, + `lib/actions/equipment.ts`, + `components/class-ops/equipment-register.tsx`, `components/class-ops/class-ops-workspace.tsx`, `app/(app)/profile/page.tsx`, `lib/auth/{page-access,navigation}.ts`. **Tests** `equipment-custody` DB SQL.

- [ ] Write failing tests for duplicate asset tags, concurrent checkout, acknowledgement by a different member, a damaged return and deactivation while an item is outstanding.
- [ ] Add the `equipment` key, uniquely tagged assets and custody events with condition, due date, assignee and history. Implement `moveAsset(assetId: string, version: number, event: AssetEvent)` for offer, acknowledge, decline, return, damage, loss, repair and retirement. Allow one current holder per item.
- [ ] Add an Equipment tab to Classes (visible with `equipment` access even without Classes access). Members acknowledge or report from Profile. Return reminders go through the bell. Keep unresolved custody visible to an editor after an account is deactivated. Verify an item awaiting repair cannot be issued.

## Phase 6 · Automation

### T19 · Build a restricted automation editor · A11

**Files** + `lib/automation/{rules,preview}.ts`, + `lib/actions/automation.ts`, + `components/notifications/rules.tsx`, `app/(app)/notifications/page.tsx`, `lib/auth/page-access.ts`, `components/admin/member-dialogs.tsx`. **Tests** `workspace-rules` DB SQL.

- [ ] Write failing tests for a forbidden action, an inactive rule owner, a duplicate event, a failed retry, a self-triggering action and an editor without main-admin rights.
- [ ] Add main-only `automations`, versioned rules and unique run records keyed by rule version, source event and action position. Implement `previewRule(rule: WorkspaceRule, event: SourceEvent): PlannedAction[]`. Start with final library paper selection by medium and file version, session publication and blocker creation. Filter by class, role or issue category. Allow an internal notification or a task from a validated template.
- [ ] Add a Rules tab to Notifications for main admins: build a rule in steps (trigger, condition, action), see a preview of what it would have done last week, then enable it. Use one evaluator for preview and execution. Rules are drafts until activated, with pause, run history and retry. Commit internal actions and run results together. Ignore rule-made events. Exclude existing paper handoff and printing or LMS notifications from duplicate delivery. Members see results as ordinary bell items.
- [ ] Verify the preview has no side effects, a replay creates one result and pausing blocks queued work. No arbitrary code, external sends, payments, permission changes or approvals.

### T20 · Compose the daily briefing · A12

**Files** + `lib/operations/briefing.ts`, + `components/admin/daily-briefing.tsx`, `lib/operations/queries.ts`, `app/(app)/admin/(overview)/page.tsx`. **Tests** `operations-briefing` DB.

- [ ] Write failing tests for a completion near midnight, a restricted admin receiving a full briefing, an inaccessible source and a previous day's issue counted again as new.
- [ ] Implement `getBriefing(client: Client, day: string): Promise<BriefingSection[]>` from T03 plus permitted completion events, including open quality issues from T05 and margin warnings from T17. Separate yesterday's completed work, today's deadlines and unresolved risks. Use the same local-day boundaries and page checks on every read.
- [ ] Show the briefing at the top of Overview as a dated timeline in its own boundary, with links, freshness and a manual refresh. Do not store sensitive summaries or send them outside the app. Confirm figures match source filters and change when permissions change.

## Phase checks and rollback

| Phase | Scenario to run before widening access | Budgets to record | Recovery if the pilot fails |
|---|---|---|---|
| 0 | Slow one card and throw in another on Dashboard and Overview. Full load with slow badges. | Baseline and post-T00 for all listed pages | Revert the layout and page splits. No data change. |
| 1 | A member sees one stage, one ordinary task and a correct estimate. A restricted admin sees only permitted counts. | Dashboard, My week, My work, Overview | Restore the previous dashboard and week sections. No data migration. |
| 2 | Generate a weekly task twice, resolve its dependency, discuss a correction and reopen it. | Tasks member and admin | Pause generation, keep history readable and resolve waiting tasks by hand before turning the controls off. |
| 3 | Publish physical and online sessions, change cover, test concurrent starts, close with a shortage, all on phones. | Classes, duty view, My week | Stop new publications, export the current roster for staff and finish existing sessions from the original records. |
| 4 | Suggest a partially logged job, submit once and approve. Revoke a guide role and retest links. | My work, My performance | Hide suggestions and milestones. Keep manual logging, approvals and file restrictions. |
| 5 | Trace one shared bill and one personal receipt to the report. Issue and return an asset. | Income & profit | Freeze decisions and allocations, keep receipts and custody history, and reconcile before changing reports. |
| 6 | Preview a rule, enable it for one class, retry, pause and compare briefings for two access levels. | Overview, Notifications | Turn off rule processing first. Keep run history and review created tasks one by one. |

Apply additive migrations before switching on their screens. Pilot new writes with selected accounts and one class per mode. If a phase exposes private data, stop that access path immediately, then preserve approved records and audit trails. Review the [pilot measures](../specs/2026-12-17-member-admin-workspace.md#how-to-judge-the-pilot) before widening the rollout.

## Decisions for the owner before building

1. One branch and PR per phase, or one PR for the whole build?
2. Run `npx shadcn@latest mcp init --client claude` now (it writes MCP config), or keep hand-adapting from the sites?
3. Leave Cache Components off for this build and spike it after phase 1, as proposed?
4. Add Vercel Speed Insights for field measurements, or rely on lab measurements only?
