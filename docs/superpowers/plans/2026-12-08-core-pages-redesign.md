# Core Pages and Charts Redesign Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** make the four pages people open most (a member's Dashboard, the admin Overview, Analytics and Work review) answer "what needs me now" at a glance, open without a wait, and feel like the same product as Tasks and A/L Results. Then give every page that draws a chart one shared, calmer set of charts.

**Architecture:** each page keeps its sections and its URLs. The shared pieces (period ruler, figure strip, status dot, quiet table heads) are built once in `components/fx` and `lib`. Pure logic gets small tested helpers. The slower parts of each page stream in behind `Suspense`, so the top of the page shows at once. The member and admin homes get the brand desk band with glass panes, like Tasks and A/L Results. Analytics and Work review stay quiet working surfaces. A small chart kit in `components/charts` replaces the eight one-off chart files. Its recharts charts load after the page frame, and its ranked lists and bars are plain server HTML with no JavaScript.

**Tech Stack:** Next.js 16.4.6 App Router, React 19.3, shadcn/Radix (Sheet, ToggleGroup, Popover, Chart), `motion` 14, recharts 3, `@animate-ui/react` icons, the app's own `components/fx` (Desk, Glass, ProgressRing, SlidingTabs, Stamp), `components/reactbits/count-up`, Supabase, Vitest.

**Spec:** the unslop audit and direction below (Part 1), agreed in chat before building. No separate spec file.

**Branch:** `feature/core-pages-unslop`, cut from `origin/main` at `341fee1` (the A/L Results redesign is merged).

---

## Part 1 · What members and admins will see

### Audit

Seen in Chrome on 2026-12-08 at 1414px, dark theme, signed in as the main admin.

| Page | What is wrong |
|---|---|
| All four | Headlines animate in letter by letter (`BlurText`) on every visit. Dashboard, Analytics and Work review have a looping animated sticker beside the title. Table heads are uppercase and tracked (shared `TableHead`). Stat cards are four equal boxes, each with its own coloured icon tile and a spotlight glow |
| Dashboard | Greeting headline `Hi, Hemal!`. The pay phone mockup has a blue-to-cyan hue gradient, a pinging "Live" dot, 10px uppercase `DUE` / `DONE` labels in amber and green boxes, bold 26px figures and a gradient tip box. The 320px phone column next to an empty "This month" list leaves a tall dead band on the left. The yellow bank banner repeats the "Add your bank details" setup step. Three zero stat cards repeat what the phone shows. The deadline card says `Last day!`. `My roles` section labels are uppercase |
| Overview | `Welcome, Hemal. Figures for November 2026.` The button `Review pending work` is the loudest thing even when nothing is pending, and the real "needs me" number is one of four equal stat cards. The section chart stacks green, amber and red, truncates names (`Creative & Operat…`) and draws empty rows. Recent submissions is eight identical green `Approved` pills. Birthdays use 🎂 and 🎉 emoji, a coloured cake icon and `today!` |
| Analytics | Six months of spending drawn as a radar, which hides the trend. A four-colour donut and a full red budget ring sit in three equal boxes, so the alarm colour is the loudest thing on the page. Bold figures inside the charts. The role table repeats `Rs. 0.00` in every Pending cell |
| Work review | `Review within [48] hours` is a setting sitting at the top of the working flow. Status is buried in a dropdown although "what is waiting" is the main question. Every row has a green pill with an icon. Opening a row is a centred dialog that hides the list, so reviewing ten items means ten open and close trips |

**Grade:** heavy slop on Dashboard, Overview and Analytics. Light slop on Work review, where the job is mostly flow, not paint.

**Speed now** (warm dev server, RSC fetch): Dashboard 1,133 ms, Overview 831 ms, Analytics 606 ms, Work review 394 ms. The Dashboard waits for eleven queries before anything shows.

### Direction

| | |
|---|---|
| Product | The team's workspace where members log their paper and class work to be paid, and admins review it and pay on time |
| Character | Steady, fair, on time |
| World | The pay month that runs from the 11th to the 10th, the paper desk with its exam sheets and approval stamps, and the pay that grows through the month. Keeps the app's blue (#0868D8), Geist and Geist Mono |
| Moments | 1. **Dashboard** the pay phone, standing on the desk band. 2. **Overview** the review desk, what is waiting and for how long. 3. **Analytics** the six-month spend chart. 4. **Work review** the review panel and its approval stamp |
| Signature | **The period ruler**: a thin line under each page title marking `11 Nov → 10 Dec · day 28 of 30`, with today as a small tick. Only this team's pay month runs 11th to 10th, and people keep asking which month their work counts for |

Rules for every pass: one accent per chart and per page (the brand blue), neutral surfaces, weights 400 and 500, sentence case, `tabular-nums` and mono for figures, no emoji, no `!`, no em dash in interface copy, no coloured left-border strips, one entrance fade on load and nothing that loops.

### Components, honestly

- **shadcn:** Sheet (review panel), ToggleGroup and SlidingTabs (status tabs), Popover (review time setting), Chart and recharts (the two main charts), Skeleton (loading screens).
- **Liquid glass:** the app's own `Glass` panes over the `Desk` band, on Dashboard and Overview, the same as Tasks and A/L Results.
- **reactbits:** `CountUp` on the figures that change. `BlurText`, `ShinyText`, `GradientText` and `SpotlightCard` leave these four pages.
- **animate-ui:** animated icons only on the primary button of each page (they draw in on hover), nowhere else.
- **Aceternity:** not used. Its pieces are beams, glowing borders, spotlights and 3D cards, which are exactly the signs this pass removes, and each would add weight to pages that must open fast. If you want one, name it and I will place it where it explains something.

### Dashboard (`/dashboard`, every member)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Your work                                                    [ Submit work ] │
│ ├──────────────────────────────────┼──── 11 Nov → 10 Dec · day 28 of 30      │
├──────────────────────────────────────────────────────────┬───────────────────┤
│ ░░ desk band (brand blues) ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │ ┌ pay phone ────┐ │
│ Get your November work in by 10 Dec                      │ │ Hi, Hemal  ● Live│
│ 2 days left                          [ Log work ]        │ │ ┌ blue card ─┐│ │
│ Logged 6      Waiting for review 2      Sent back 0      │ │ │Your pay    ││ │
│ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │ │ │Rs 9,333.00 ││ │
├──────────────────────────────────────────────────────────┤ │ │Day 28 of 30││ │
│ Getting started  2 of 4 done  [■■□□]                     │ │ └────────────┘│ │
├──────────────────────────────────────────────────────────┤ │ Due 2   Done 4│ │
│ Due next                                                 │ │ Due work      │ │
│ ● Typeset RFP 7 EM        due tomorrow                   │ │ Done work     │ │
│ ● Mark paper session 3    late 1 day                     │ │ Add bank →    │ │
│ This month                                  View all →   │ └───────────────┘ │
│ RFP 03 MS        12 pages   ● Approved   6 Dec           │ Notice board      │
│ Full paper 6 EM   8 pages   ● Waiting    6 Dec           │ Today's tutes     │
│ …4 rows                                                  │ My roles          │
└──────────────────────────────────────────────────────────┴───────────────────┘
```

- **The pay phone stays, and gets the craft pass.** It is the Dashboard's one rich moment, and only this team has it. Same frame, same content (pay so far, day of the period, salary so far, approved work, due and done, the two due and two done items) and the `+Rs` pop when the figure grows. What changes inside it:
  - The blue-to-cyan gradient and the white blur blob become the solid brand blue with a soft same-blue tone shift and a hairline top highlight, the way the desk band is drawn.
  - The `Live` dot stays green but stops pinging.
  - `DUE` and `DONE` become `Due` and `Done` on neutral tiles, with an amber or green status dot and `2 overdue` in toned red text. No amber and green boxes.
  - Bold figures become weight 500, money in mono with `tabular-nums`. Nothing smaller than 11px.
  - The gradient tip box becomes one muted line. When bank details are missing, that line is `Add your bank details so we can pay you` linking to `/bank`.
- **The phone stands on the desk.** On wide screens it sits in the right column, starting inside the blue band and running past its bottom edge, then the rail continues under it. That fills the column the phone used to leave empty. On phones it comes right after the band, centred, at its own 300px width.
- **The deadline joins the band** as the headline of the band, with `Log work`. The separate deadline card goes. `Last day` replaces `Last day!`. The band also counts Logged, Waiting for review and Sent back. Approved and due stay in the phone, so no number shows twice.
- **One bank reminder.** The yellow banner goes. The phone's bottom line carries it until bank details exist.
- **No dead band.** The left column is "Due next" (the open tasks) above "This month" as compact rows with a status dot. The right column is the phone, then the rail: notices, today's tutes, my roles.
- **Fast first paint.** The title, ruler and band render from the queries they need. Notices, tutes, roles and the phone alert count stream in behind `Suspense` with skeletons of the same size.

### Overview (`/admin`, admins)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Team overview                                        [ Start reviewing (3) ] │
│ ├──────────────────────────────────┼──── 11 Nov → 10 Dec · day 28 of 30      │
├──────────────────────────────────────────────────────────────────────────────┤
│ ░░ desk band ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │
│ ┌ Waiting for review (glass) ───────────┐  Members   Logged   Approved  Sent │
│ │ 3 submissions                         │  12        40       38        back │
│ │ Oldest waiting 30 h · 1 over 48 h     │                               2    │
│ │ Rs 1,280 of work                      │                                    │
│ └───────────────────────────────────────┘                                    │
├────────────────────────────────────────────────┬─────────────────────────────┤
│ Work logged this pay month                     │ Recent submissions          │
│ 40 submissions   +9 in the last 7 days         │ RFP 03 MS                   │
│ ▁▁▂▁▃▁▁▂▅▁▁▂▃▁▂▁▄▁▂▁▃▂▁▆▂▃▁▂  (daily bars,     │ Kasun D · Paper converting  │
│   running total line in blue)                  │ ● Approved · 6 Dec 20:25    │
├────────────────────────────────────────────────┤ …8 rows   Open work review →│
│ By section             approved ▬  waiting ▭   │                             │
│ Creative & Operations  ▬▬▬▬▬▬▬▬▬▬▭  31         ├─────────────────────────────┤
│ Paper Panel            ▬▬▬         9           │ Notice board  │ Birthdays   │
└────────────────────────────────────────────────┴─────────────────────────────┘
```

- **What needs an admin is first.** The glass card counts what is waiting, how long the oldest has waited and how many are past the review limit (from `review_waiting_summary`). The primary button reads `Start reviewing (3)` and opens Work review on the Waiting tab. With nothing waiting it becomes a quiet `All reviewed` line and the button turns secondary.
- **Figures, not cards.** Active members, Logged this month, Approved, Sent back, in one strip, numbers only, weight 500.
- **The main chart** is work logged per day across the pay month: grey daily bars with a blue running total, the same drawing as the A/L collection chart, so admins read both the same way.
- **Sections become a ranked list** with full names and one thin bar each (blue approved, outlined waiting). Sections with no work this month are hidden behind `Show all`.
- **Recent submissions** keep their eight rows, with a status dot and word instead of a green pill. Clicking a row opens it in Work review.
- **Birthdays** lose the emoji and the coloured icon. Today's birthday gets the accent dot and the word `Today`.

### Analytics (`/admin/analytics`, main admins)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Analytics          ‹ [November 2026 ▾] ›   [ Payments ]  [ Payroll CSV ]     │
│ ├──────────────────────────────────┼──── 11 Nov → 10 Dec · day 28 of 30      │
├──────────────────────────────────────────────────────────────────────────────┤
│ Spent in Nov       Waiting for review   Last 6 months      Members paid      │
│ Rs 140,190         Rs 0                 Rs 283,580         7                 │
│ −2.2% vs Oct       at today's rates     Jun – Nov          November 2026     │
├────────────────────────────────────────────────┬─────────────────────────────┤
│ Monthly spending                               │ Budget                      │
│       ▆▆        ▇▇                     ██      │ Rs 140,190 of Rs 120,000    │
│  ▃▃   ▆▆   ▅▅   ▇▇   ▆▆   (Nov in blue,  ██      │ [■■■■■■■■■■■■■■■■■■|■■]      │
│  Jun  Jul  Aug  Sep  Oct   others grey)  Nov     │ Over by Rs 20,190           │
│  salaries and approved work, waiting stacked    │ [ Change budget ]           │
│                                                 ├─────────────────────────────┤
│                                                 │ By section                  │
│                                                 │ Creative & Ops  ▬▬▬▬ 84,590 │
├────────────────────────────────────────────────┴─────────────────────────────┤
│ Payouts for November (table, sentence-case heads, mono figures)              │
│ Spending by role (table, Pending column shows only when something waits)     │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **The trend is bars.** Six monthly totals as bars: the chosen month in blue, earlier months in grey, waiting work stacked as a lighter cap. The radar goes.
- **Budget is a progress bar,** with a tick at 100%. Over budget shows the overrun in toned red text, not a red ring.
- **Sections are a ranked list,** biggest first, one blue bar each. The donut goes.
- **One figure strip** with what each number compares to (`−2.2% vs Oct`).
- **Tables are calmer.** Sentence-case heads, mono figures, weight 500 on totals. The Pending column in Spending by role only appears when any role has pending work. Bank numbers stay masked.
- The salaries note stays, as one muted line under the figures.

### Work review (`/admin/review`, reviewers)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Work review                                       [ ⚙ Review within 48 h ]   │
│ ├──────────────────────────────────┼──── 11 Nov → 10 Dec · day 28 of 30      │
│ 1 waiting over 48 h · oldest 30 h   Show the oldest month →  (only when over)│
├──────────────────────────────────────────────────────────────────────────────┤
│ ( Waiting 3 | Approved 38 | Sent back 2 | All 43 )                           │
│ ‹ [November 2026 ▾] ›   [All sections ▾] [All roles ▾] [All members ▾]       │
├──────────────────────────────────────────────────────────────────────────────┤
│ ☐ Submission           Member        Role               Qty     Date  Status │
│ ☐ Full paper 6 EM ⧉1   Kasun D       Type setting       8 pages 6 Dec ● Wait │
│ … 3 selected · Rs 1,280      [ Approve 3 ]  [ Clear ]   (sticky bar)         │
└──────────────────────────────────────────────────────────────────────────────┘
                     ┌ review panel (right sheet, list stays visible) ┐
                     │ Full paper 6 EM part 2             ↑ ↓  2 of 3 │
                     │ Kasun D · Type setting · 6 Dec                 │
                     │ 8 pages × Rs 80 = Rs 640                       │
                     │ Attachments  [Full paper 6 em part 2.pdf ⤓]    │
                     │ Comment for the member [            ]          │
                     │ [ Send back ]          [ Approve and next ]    │
                     └────────────────────────────────────────────────┘
```

- **Status tabs with counts** replace the status dropdown, using `?status=` as today. `Waiting` is the word for pending everywhere on the page. `Sent back` is the word for rejected, matching what members see.
- **The review panel is a right-hand sheet** so the list stays in view. `↑` and `↓` (and `J` / `K`) step through the rows on screen. `Approve and next` approves and moves to the next waiting row. Approving shows the `Approved` stamp for a moment. Send back still needs a comment.
- **Review time goes into a small popover** in the header, for editors only.
- **Rows are quiet.** A status dot and word, the waiting time only when it passes the limit (toned amber), attachments as a muted count.
- **Bulk approve** becomes a sticky bar at the bottom while rows are ticked, with the total value. `Select paper page counts` moves into it.
- Phones keep the card list (`review-cards.tsx`) with the same dot and wording.

### Charts across the app

One chart kit, one way of drawing, so a bar means the same thing on every page. Every chart has one blue thing, the month or line that matters, and everything else in greys from the ramp. Axis labels are 11px mono and muted on a faint grid. A chart with nothing to show draws a calm sentence at the same height, never an empty axis.

| Chart | What it shows | Pages |
|---|---|---|
| **Month bars** | One bar per month, the chosen or current month in blue, earlier months grey, waiting work as a lighter cap on top | Analytics (spending), Team performance (pages), My performance (my pages), My earnings (earned) |
| **Trend** | Grey daily bars with a blue running total | Overview (work logged this pay month), A/L Results (results collected) |
| **Mirror bars** (new) | Income rising above the line and costs hanging below it, month by month, with profit as a blue line that can dip under zero. Months whose staff pay is still an estimate are drawn lighter | Income & profit |
| **Ranked bars** | A ranked list with one thin bar per row, top 8 and `Show all` | Overview (sections), Analytics (sections), A/L Results (districts, streams) |
| **Share bar** | One bar split into parts, with a row per part underneath | A/L Results (checking status, ICT grades) |
| **Target bar** | A bar against a target tick, the overrun in toned red text | Analytics (budget), Team performance and My performance (paper stage days vs planned) |
| **Target line** | Kept as it is, moved onto the kit's axis and colours | Fee renewals card |

What goes: the radar, the donut and the budget ring on Analytics, the three-colour stacked section chart on Overview, all-blue bars on Team performance, and the empty axes on My performance and My earnings.

```
Income & profit · last 6 months
  Rs 300k ┤                         ▇▇ income
          │               ▅▅        ▇▇
        0 ┼──▁▁──▁▁──▁▁──▅▅──▇▇──▇▇──   ── profit (blue line)
          │  ▂▂  ▂▂  ▂▂  ▆▆  ▆▆  ░░ costs (░ = estimate)
          └ Jul  Aug  Sep  Oct  Nov  Dec
```

### Speed

- Dashboard and Overview get their own `loading.tsx` shaped like the new layout, so a slow network shows the page frame, not a generic block.
- Dashboard streams its rail behind `Suspense`. Overview streams Recent submissions, notices and birthdays the same way.
- Analytics drops three recharts charts for one, and the ranked list and budget bar render on the server with plain HTML.
- Every recharts chart loads through one lazy wrapper with a skeleton of the same height, so charts never hold up the page or make it jump.
- The review sheet's attachments and video list load with the panel, not with the page.
- Target after the change: the first useful paint of each page under 400 ms on the warm dev server, measured the same way as the audit.

---

## Part 2 · How it is built

## Global Constraints

- Next.js 16.4.6. Read the matching guide in `node_modules/next/dist/docs/` before writing route, `loading.tsx` or `Suspense` code.
- Brand blue `#0868D8` (`--primary`) is the only accent. Status colours use the existing `--success`, `--warning`, `--destructive` tokens, toned down where they sit in text.
- Weights 400 and 500 only, `font-semibold` at most for a page title. No `font-bold`, `uppercase`, `tracking-wide`, `animate-ping`, `animate-pulse` (except skeletons), `transition-all`, `hover:scale`, hue gradients or coloured left-border strips on these pages.
- Interface copy: sentence case, no `!`, no em dash, no trailing period on labels and buttons, no emoji, no greeting headlines.
- Figures: `tabular-nums`, `font-mono` for money and counts in tables and in the pay phone. Money keeps `formatLKR` (two decimals) inside tables and `formatLKRCompact` nowhere new.
- Spacing on the 4px grid. Cards `rounded-xl` with `p-4` or `p-5`, glass panes `rounded-2xl`.
- Motion: one `motion` fade and 8px rise on the main content per page, 200 ms, `ease-out`, off under `prefers-reduced-motion`. `CountUp` only on figures in the band and the figure strip.
- Keep every URL, search param, server action and permission check as it is (`requireCompleteProfile`, `requirePage("overview")`, `requireMainAdmin`, `requirePage("review")` with `canEdit`).
- The local app talks to the production database. Never approve, send back, change the review limit or change the budget while checking. Use the browser only to look and to open panels.
- `StatCard`, `PageHeader` and `StatusBadge` are used by other pages. Do not change how they look. New pieces live beside them.
- Commits: author Hemal Pramuditha `206418743+hemalkph@users.noreply.github.com`, plain developer messages, no `:` `;` or em dash, no AI attribution lines. Do not push until told "yes, push".

## Review Focus

1. **Charts with nothing to show.** All-zero months, a single month, and negative profit must each draw correctly: the empty sentence for all-zero, one bar for one month, and the profit line below zero with the axis following it.
2. **Earnings hidden.** With `SHOW_MEMBERS_THEIR_EARNINGS = false` the pay phone must show its work counts and no money anywhere on the Dashboard, as it does today.
3. **Empty months.** A new member with no roles, no work and no tasks, and an Overview month with zero submissions, must read as calm empty states with one next step, not zeros in a grid.
4. **Approve and next at the end of the list.** Approving the last waiting row closes the panel and shows `All reviewed`, and never jumps to an approved row.
5. **Keyboard and read-only.** `↑` `↓` `J` `K` in the review panel must not fire while typing in the comment box, and the panel must trap focus and return it to the row on close. Users without `canEdit` see no checkboxes, no review time popover and no approve buttons.

---

### Task 1: Shared pieces

**Files:**
- Create: `components/fx/period-ruler.tsx`, `components/fx/figure-strip.tsx`, `components/fx/status-dot.tsx`
- Create: `lib/core/period.ts`
- Modify: `components/ui/table.tsx` (see ruling below), `components/al-results/al-analytics-panel.tsx` (use the shared `FigureStrip`)
- Test: `tests/unit/period.test.ts`

**Interfaces:**
- Produces: `export function periodRuler(month: string, todayIso: string): { firstLabel: string; lastLabel: string; day: number; days: number; pct: number; state: "before" | "running" | "ended" }` in `lib/core/period.ts`, built on `periodDays`. Labels use `en-GB` day and short month (`11 Nov`).
- Produces: `export function PeriodRuler({ month, className }: { month: string; className?: string })`, a server component: a 2px track in `bg-border`, the elapsed part in `bg-foreground/30`, a 6px blue tick at today, and the text `11 Nov → 10 Dec · day 28 of 30` (or `starts 11 Dec`, or `ended 10 Dec`) in `text-xs text-muted-foreground tabular-nums`.
- Produces: `export function FigureStrip({ items }: { items: { label: string; value: ReactNode; note?: ReactNode; accent?: boolean }[] })`, moved from the A/L analytics `Figure` strip: one card, `grid-cols-2 lg:grid-cols-4`, hairline dividers, value `text-2xl font-medium tabular-nums`, accent value in `text-primary`.
- Produces: `export function StatusDot({ tone, label }: { tone: "success" | "warning" | "destructive" | "info" | "muted"; label: string })`: an 8px dot and the label in `text-sm`.
- Produces: `export const SUBMISSION_STATUS = { pending: { label: "Waiting", tone: "warning" }, approved: { label: "Approved", tone: "success" }, rejected: { label: "Sent back", tone: "destructive" } } as const` in `components/fx/status-dot.tsx`.
- **Ruling to confirm:** `TableHead` loses `uppercase tracking-wide` for every table in the app. One line, and every table already reads its heads in sentence case in code. If you would rather limit it to these four pages, the A/L `QUIET_HEAD` class is used instead.

- [ ] **Step 1: Failing test** for `periodRuler("2026-11", "2026-12-08")` → `{ firstLabel: "11 Nov", lastLabel: "10 Dec", day: 28, days: 30, state: "running" }` and `pct` 93. Also `"2026-12"` on `2026-12-08` → `state: "before"`, `day: 0`, and `"2026-10"` → `state: "ended"`, `day: 31`, `days: 31`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/period.test.ts` → FAIL, module not found.
- [ ] **Step 3: Implement** the helper and the three components. Point the A/L panel at `FigureStrip` and delete its local `Figure`.
- [ ] **Step 4: Run** the test → PASS, then `npm test` → all pass.
- [ ] **Step 5: Commit** `Add the period ruler, figure strip and status dot`

---

### Task 2: Chart kit

**Files:**
- Create: `components/charts/theme.ts`, `components/charts/data.ts`, `components/charts/month-bars.tsx`, `components/charts/trend-chart.tsx`, `components/charts/mirror-bars.tsx`, `components/charts/ranked-bars.tsx`, `components/charts/share-bar.tsx`, `components/charts/target-bar.tsx`, `components/charts/lazy.tsx`, `components/charts/chart-empty.tsx`
- Test: `tests/unit/chart-data.test.ts`

**Interfaces:**
- Produces in `theme.ts`: `AXIS_TICK` (11px, `var(--font-mono)`, `var(--muted-foreground)`), `GRID` (`vertical={false}`, `stroke="var(--border)"`, `strokeOpacity={0.6}`), `ACCENT = "var(--primary)"`, `NEUTRAL = "color-mix(in oklch, var(--muted-foreground) 35%, transparent)"`, `CAP = "color-mix(in oklch, var(--muted-foreground) 15%, transparent)"`, `TOOLTIP_STYLE`.
- Produces in `data.ts`: `allZero(values: number[]): boolean`; `rankRows<T extends { label: string; value: number }>(rows: T[], limit = 8): { shown: T[]; rest: T[] }` (value descending, ties by label); `mirrorRows(months: MoneyMonth[]): { key: string; label: string; income: number; costs: number; profit: number; estimate: boolean }[]` (`costs` is `-(staff + printing + postage)`, `estimate` is `!staffClosed`); `yDomain(values: number[]): [number, number]` (includes 0, pads 10%).
- Produces client charts (shadcn `ChartContainer` and recharts 3): `MonthBars({ data: { key: string; label: string; value: number; cap?: number }[]; selected?: string; money?: boolean; label: string; height?: number })` with `selected` defaulting to the last key; `TrendChart({ days: { date: string; count: number; total: number }[]; label: string; height?: number })`; `MirrorBars({ data: ReturnType<typeof mirrorRows> })`. Each renders `ChartEmpty` at the same height when `allZero`.
- Produces server components: `RankedBars({ rows: { key: string; label: string; value: number; note?: ReactNode; href?: string }[]; format?: (n: number) => string; limit?: number })` with `Show all` as a native `<details>` so it needs no JavaScript; `ShareBar({ parts: { key: string; label: string; value: number; tone: "accent" | "success" | "warning" | "destructive" | "muted" }[] })`; `TargetBar({ value: number; target: number; format: (n: number) => string; label: string })` with the target as a 2px tick and the overrun as `text-destructive/80` text.
- Produces in `lazy.tsx` (`"use client"`): `LazyMonthBars`, `LazyTrendChart`, `LazyMirrorBars` through `next/dynamic` with a `Skeleton` of the chart's height as `loading`.

- [ ] **Step 1: Failing tests:** `allZero([0,0])` → true, `allZero([])` → true, `allZero([0,3])` → false. `rankRows` of values `[3,9,9,1]` labelled `c,b,a,d` with limit 2 → shown `a,b`, rest `c,d`. `mirrorRows` for a month with income 282,000, staff 140,190, printing 0, postage 0, `staffClosed` false → costs −140,190, profit 141,810, estimate true. `yDomain([-143390, 282000])` → `[-157729, 310200]`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/chart-data.test.ts` → FAIL.
- [ ] **Step 3: Implement** the kit. `ShareBar` and `RankedBars` move out of `components/al-results/al-analytics-panel.tsx` (the A/L panel switches to them in Task 9).
- [ ] **Step 4: Run** → PASS, then tsc, lint, `npm test`.
- [ ] **Step 5: Commit** `Add a shared chart kit`

---

### Task 3: Dashboard

**Files:**
- Create: `components/member/due-next.tsx`, `components/member/month-list.tsx`, `app/(app)/dashboard/loading.tsx`
- Modify: `app/(app)/dashboard/page.tsx`, `components/member/pay-phone.tsx`, `lib/work/deadlines.ts` (add `pickDeadline`), `components/onboarding/getting-started.tsx`, `components/onboarding/welcome-guide.tsx`, `components/member/roles-list.tsx`
- Test: `tests/unit/pick-deadline.test.ts`

**Interfaces:**
- Consumes: `PeriodRuler`, `StatusDot`, `SUBMISSION_STATUS` (Task 1), `Desk` from `components/fx`.
- Produces: `export function pickDeadline(args: { month: string; now: string; deadlines: Map<string, MonthDeadline>; closedMonths: string[] }): MonthDeadline | undefined` in `lib/work/deadlines.ts`, moved out of the page unchanged in behaviour: last month's deadline while `month === now`, it is set, not passed and last month is not closed, otherwise `month`'s.
- Produces: `PayPhone` keeps its props and adds `hasBank: boolean`.
- Produces: `DueNext({ tasks })` (open tasks, overdue first, max 5, each linking where `MyTasksCard` links today) and `MonthList({ submissions, showMoney })` (max 6 compact rows linking to `/work/[id]`, `StatusDot` by status).

- [ ] **Step 1: Failing test** for `pickDeadline`: month and now `2026-12`, last month `2026-11` open and not passed → the `2026-11` deadline. The same with `2026-11` in `closedMonths` → `2026-12`. Month `2027-01` (a later pay start) → `2027-01`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/pick-deadline.test.ts` → FAIL.
- [ ] **Step 3: Craft pass on the pay phone and the new page layout** as drawn in Part 1. Title `Your work`, `PeriodRuler` under it, `Submit work` as the one primary button with an animate-ui icon. The band and the phone share one grid (`lg:grid-cols-[1fr_300px]`): the band spans both columns in row 1 with right padding for the phone, the phone sits in column 2 from row 1 with a top margin so it rises out of the band. The rail (`NoticeBoard`, `TuteTodayCard`, roles) goes in its own async component inside `<Suspense fallback={<RailSkeleton />}>`, and its queries move with it. Remove `BlurText`, `Sticker`, `MonthlySummary`, `DeadlineCard` and the bank banner from this page. `GettingStarted` drops its gradient and primary border and collapses to one line plus a progress bar. `WelcomeGuide` drops its gradient header. `RolesList` section labels go to sentence case.
- [ ] **Step 4: Run** the test → PASS, then `npx tsc --noEmit`, `npm run lint`, `npm test`.
- [ ] **Step 5: Commit** `Put the pay phone on the desk and tidy the member dashboard`

---

### Task 4: Overview

**Files:**
- Create: `lib/work/daily.ts`, `components/admin/review-desk.tsx`, `app/(app)/admin/loading.tsx`
- Modify: `app/(app)/admin/page.tsx`
- Delete: `components/admin/section-chart.tsx` once nothing imports it
- Test: `tests/unit/daily-logged.test.ts`

**Interfaces:**
- Consumes: Task 1 pieces, `LazyTrendChart` and `RankedBars` (Task 2), `Desk`, `Glass`, `review_waiting_summary` and `review_limit_hours` RPCs (already used by Work review).
- Produces: `export function loggedByDay(rows: { created_at: string }[], month: string, todayIso: string): { date: string; count: number; total: number }[]` in `lib/work/daily.ts`: one entry per day of the pay period up to today (Colombo dates), with a running total.
- Produces: `ReviewDesk({ waiting, oldestHours, overLimit, limitHours, value, canEdit })`. Sections use `RankedBars` with approved as the value and `12 approved · 3 waiting` as the note.

- [ ] **Step 1: Failing test** for `loggedByDay`: three rows on `2026-11-11T08:00+05:30`, `2026-11-12T23:30+05:30` and `2026-11-12T19:00Z` (which is 13 Nov in Colombo), month `2026-11`, today `2026-11-13` → `[{ 2026-11-11, 1, 1 }, { 2026-11-12, 1, 2 }, { 2026-11-13, 1, 3 }]`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/daily-logged.test.ts` → FAIL.
- [ ] **Step 3: Implement and lay out the page** as drawn. Add `created_at` to the month rows select. Add the two review RPC calls to the existing `Promise.all`. The primary button reads `Start reviewing (N)` and links to `/admin/review?status=pending`. With N = 0 it is an outline `Open work review`. Recent submissions, notices and birthdays move into an async component inside `Suspense`. Birthdays lose emoji and the cake icon.
- [ ] **Step 4: Run** the test → PASS, then tsc, lint, `npm test`.
- [ ] **Step 5: Commit** `Lead the admin overview with what is waiting for review`

---

### Task 5: Analytics

**Files:**
- Modify: `app/(app)/admin/analytics/page.tsx`, `app/(app)/admin/analytics/loading.tsx`, `lib/payments/analytics.ts` (add `budgetState`)
- Delete: `components/analytics/spend-radar.tsx`, `section-donut.tsx`, `budget-radial.tsx` once nothing imports them
- Test: `tests/unit/budget-state.test.ts`

**Interfaces:**
- Produces: `export function budgetState(spent: number, pending: number, budget: number): { pct: number; pendingPct: number; over: number; state: "none" | "under" | "near" | "over" }`. `near` when spent plus pending reaches 90% of the budget, `none` when the budget is 0, `pct` capped at 100 for drawing while `over` keeps the real overrun.
- Consumes: `LazyMonthBars` (spending, `cap` = pending, `selected` = the chosen month), `TargetBar` (budget, next to `BudgetDialog`), `RankedBars` (sections).

- [ ] **Step 1: Failing test** for `budgetState`: (140,190, 0, 120,000) → `{ pct: 100, over: 20,190, state: "over" }`. (100,000, 10,000, 120,000) → `state: "near"`, `pendingPct` 8. (5,000, 0, 0) → `state: "none"`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** and lay out the page as drawn. Keep `MonthSelect`, the Payments and Payroll CSV buttons, `BudgetDialog` as the budget action, and the salaries note. Tables lose `font-semibold`, use mono figures, and hide the Pending column when every role's pending is 0. Update `loading.tsx` to the new shape.
- [ ] **Step 4: Run** → PASS, then tsc, lint, `npm test`.
- [ ] **Step 5: Commit** `Show analytics spending as a monthly trend with a budget bar`

---

### Task 6: Work review

**Files:**
- Create: `lib/review/navigation.ts`, `components/admin/review-sheet.tsx`, `components/admin/review-status-tabs.tsx`, `components/admin/review-time-popover.tsx`
- Modify: `app/(app)/admin/review/page.tsx`, `components/admin/review-table.tsx`, `components/admin/review-cards.tsx`, `components/admin/review-filters.tsx` (drop the status select), `components/admin/review-limit-form.tsx` (reused inside the popover), `components/admin/waiting-chip.tsx`
- Delete: `components/admin/review-dialog.tsx` after its body moves into the sheet (keep the `ReviewRow` type and `SentAgainBadge` exported from the new file and update imports)
- Test: `tests/unit/review-navigation.test.ts`

**Interfaces:**
- Produces: `export function stepRow(ids: string[], current: string, dir: 1 | -1): string | null` and `export function nextWaiting(rows: { id: string; status: string }[], current: string): string | null` in `lib/review/navigation.ts`. `stepRow` stops at the ends (no wrap). `nextWaiting` looks forward first, then from the top, skips `current`, and returns `null` when nothing else is waiting.
- Produces: `ReviewSheet({ row, rows, open, onOpenChange, onStep, readOnly })` on shadcn `Sheet` (`side="right"`, `sm:max-w-xl`), with the same approve and send back action and comment rules as today's dialog, `Approve and next`, an `n of N` position, and `Stamp` on approve.
- Produces: `ReviewStatusTabs({ counts, active })` on `SlidingTabs`, writing `?status=` with `router.replace`, keeping the other params.

- [ ] **Step 1: Failing tests**: `stepRow(["a","b","c"], "b", 1)` → `"c"`, `("c", 1)` → `null`, `("a", -1)` → `null`. `nextWaiting` with statuses `[a waiting, b approved, c waiting]` from `"c"` → `"a"`, from `"a"` → `"c"`, and with only `a` waiting from `"a"` → `null`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/review-navigation.test.ts` → FAIL.
- [ ] **Step 3: Implement.** The page fetches the month's rows with the member, role and section filters but without the status filter, counts the statuses in memory for the tabs, then filters by status for the list. The sheet handles `ArrowUp` / `ArrowDown` / `j` / `k` only when focus is not in an input or textarea. The selection bar becomes `sticky bottom-4`. The status cell is `StatusDot` with `SUBMISSION_STATUS`, plus the waiting time only when it is over the limit. `PageHeader` is used without `leading` (no sticker).
- [ ] **Step 4: Run** → PASS, then tsc, lint, `npm test`.
- [ ] **Step 5: Commit** `Review work in a side panel with status tabs and approve and next`

---

### Task 7: Income & profit chart

**Files:**
- Modify: `app/(app)/admin/money/page.tsx`
- Test: covered by `mirrorRows` in Task 2

**Interfaces:**
- Consumes: `LazyMirrorBars`, `mirrorRows` (Task 2), `FigureStrip`, `PeriodRuler` (Task 1).

- [ ] **Step 1:** Replace the three `StatCard`s with a `FigureStrip` (Income, Costs, Profit for the chosen month, profit below zero in toned red text, the estimate note kept). Add a `Last 6 months` card with `LazyMirrorBars` above the existing table, which stays as the exact figures. Remove `BlurText` and any sticker on the page.
- [ ] **Step 2: Run** tsc, lint, `npm test`.
- [ ] **Step 3: Commit** `Chart income against costs on the income and profit page`

---

### Task 8: Team performance, My performance and My earnings

**Files:**
- Modify: `app/(app)/admin/team/page.tsx`, `app/(app)/performance/page.tsx`, `app/(app)/payslips/page.tsx`, `components/team/stage-speed.tsx`
- Delete: `components/team/month-bars.tsx` once nothing imports it

**Interfaces:**
- Consumes: `LazyMonthBars`, `TargetBar` (Task 2).

- [ ] **Step 1:** The three pages switch to `LazyMonthBars` with the current month selected, so one bar is blue and the rest grey, and an all-zero period shows the empty sentence instead of an axis. `StageSpeed` draws each stage with `TargetBar` (actual days against planned days). The `Most on time`, `Most pages` and `Quickest` cards, the stat cards and the copy stay as they are.
- [ ] **Step 2: Run** tsc, lint, `npm test`.
- [ ] **Step 3: Commit** `Move the performance and earnings charts onto the chart kit`

---

### Task 9: A/L Results and fee renewals on the chart kit

**Files:**
- Modify: `components/al-results/al-analytics-panel.tsx`, `components/fees/renewals/renewal-chart.tsx`

- [ ] **Step 1:** The A/L collection chart becomes `LazyTrendChart`. `ShareBar` and the ranked district and stream lists use the kit's `ShareBar` and `RankedBars`, with the same click-through to the filtered Students tab. The renewal chart keeps its line and target but takes `AXIS_TICK`, `GRID` and `ACCENT` from the kit. Nothing should look different apart from matching axes.
- [ ] **Step 2: Run** tsc, lint, `npm test` (the A/L analytics tests must still pass unchanged).
- [ ] **Step 3: Commit** `Draw the A/L and renewal charts with the shared kit`

---

### Task 10: Check every page and the final review

**Files:**
- Modify: whatever the check finds

- [ ] **Step 1: Browser check** in Chrome at 1414px and 390px, light and dark, for the four pages and every page with a chart (Income & profit, Team performance, My performance, My earnings, A/L Results analytics, Fee reminders renewals): no sideways scroll, nothing loops, the ruler reads right, the band and the pay phone are readable in both themes, console clean. On Work review, open a row, step with `↓`, close with Escape. Do not approve or send back.
- [ ] **Step 2: Member view.** Open the Dashboard as a member account (the user signs in) and confirm nothing admin-only shows.
- [ ] **Step 3: Speed.** Repeat the RSC fetch timing from the audit and record before and after in the final message.
- [ ] **Step 4:** `npx tsc --noEmit && npm run lint && npm test && npm run build` → all pass.
- [ ] **Step 5: Final whole-branch review** on the most capable model, fix Critical and Important findings test first, commit `Tidy the core pages after review`.
