# Classes, Tute stock and Fee reminders: redesign

Status: approved 2026-12-08 with approach A (three pages, one pattern). Nothing is built yet.

The three pages are one job seen from three sides. At the start of each month the team asks:

1. **Classes:** how many students paid in each class?
2. **Tute stock:** what do we print and hand out?
3. **Fee reminders:** who hasn't paid yet, and have we messaged them?

Admins use them at a desk. Members with page access often use them on a phone, for example while sending WhatsApp messages or standing at the shelf.

## 1. What I looked at

I opened each page in the browser in dark mode at 1414 px, read the components behind them and timed the loads in the dev server.

| Page | Route | Code | Server time to first byte (dev) |
|---|---|---|---|
| Classes | `/admin/class-ops` | `components/class-ops` (about 1,550 lines) | 0.35 s |
| Tute stock | `/admin/tutes` | `components/tutes` (about 4,700 lines) | **1.1 s** |
| Fee reminders | `/admin/fee-reminders` (+ `/renewals`) | `components/fees` (about 3,700 lines, one file is 1,163) | 0.34 s |

## 2. Unslop audit

**Verdict:** this is light visual slop but heavy UX friction. There are no gradients, emoji or glows. The problems are repetition, too many controls before the content, duplicate inputs and inconsistent type. So the work is a flow redesign plus a polish pass, not a new look. The palette, the app shell and the glass material from the review branch stay.

### Classes
- The same warning shows three times: the ribbon pills ("2 need update", "2 missing Jan 2027 plan"), an amber "Needs update" badge on each row, and amber "Dec 2026: 0 tutes" and "Jan 2027: 0" chips. Everything is amber, so nothing stands out.
- "No paid count yet this month" and "Dec 2026 so far: No count" say the same thing on the same row.
- Every row has its own inline "Paid today… Save" box. The progress bars sit at 0% for most of the month.
- The Tute plan tab is a grid of identical "+ Add" buttons. Nothing shows which cells matter.
- Half the screen below two classes is empty.

### Tute stock
- There are three ways to enter one number: "Count… Set" on the row, "Copies on shelf… Save" in the inspector, and the 0/50/100/150/200 quick buttons.
- Booklets that haven't been counted show a ghost tally of ten empty boxes, which looks like broken data.
- The readiness ribbon is five pills that all read 0, plus an empty progress bar.
- The page takes 1.1 s before the first byte, three times the other two pages. That needs measuring before any redesign.
- One small uppercase, tracked label in the print plan.

### Fee reminders
- **Before the first student row, there are 12 controls:**
  - Two header buttons and an upload button.
  - Four selects.
  - Three tabs.
  - A template select, Export, and Send queue.
  - A cloud of six tute chips with "Manage tutes".
  - Six filter pills, a search box, a label select and a toggle.
- Four stat cards of equal width, each with a coloured icon tile.
- Copy and type problems:
  - The page uses Title Case: "Flagged Due", "WhatsApp Sent", "Due & Comparison", "Uploaded Months".
  - The table headers are uppercase and tracked.
  - The page description says "with emojis".
  - Rows show "—" where there's no data.
- 73 rows each have a solid green WhatsApp button. With that much colour, the one action that matters doesn't stand out.
- The 1,163-line `fee-workspace.tsx` is hard to change safely.

### Across all three
- 101 arbitrary pixel values, 51 uses of `font-semibold`, and 6 italics.
- Empty states and help text are long sentences.

## 3. Direction

- **Product:** PAICT's workspace for running an A/L ICT class month by month: who paid, which tutes go out, and who to remind.
- **Character:** steady, practical, a little warm.
- **World:** a tuition office in the first week of the month. Printed tute booklets stand on a shelf, the paid list sits on the desk, and a phone is full of WhatsApp threads.
- **Moments,** one per page, in full colour (charts stay colourful):
  - **Classes:** paid so far against last month, as one paired-bar chart with a bar per class.
  - **Tute stock:** the shelf itself. Each booklet stands as its emblem, with a fill showing copies against what this month needs.
  - **Fee reminders:** the month as one flow bar. Last month's paid, then paid again, then due, then messaged, then promised.
- **Signature:** the booklet emblem (the "2023 SP" badge) that Tute stock already has. It appears wherever a tute appears: the fee page, the class plan, and the hand-out dialog.

## 4. Approaches

| | A. Three pages, one pattern (recommended) | B. One "Class month" page with three tabs | C. Polish only |
|---|---|---|---|
| **What changes** | Each page keeps its route and job. They share one layout: a class and month line, a to-do strip, a list, and an inspector panel or sheet. Each links to the others at the point you need it. | The three pages are merged behind one route and one picker. | Unslop passes only. The flows stay the same. |
| **Familiar to users** | High. Menu links and bookmarks still work. | Low. Everyone relearns where things are. | High |
| **Fixes the friction** | All of it | All of it | The look only |
| **Risk and size** | Medium. Done page by page, each shippable on its own. | High. One big switch-over. | Low |

**Chosen: A.** It fixes how the pages work without moving anyone's cheese.

## 5. The redesign, page by page

### Shared pattern
- **Header line:** title, then the class or month picker, then one primary action. Secondary actions go in a "More" menu.
- **To-do strip:** at most three plain lines, each one a link that does the thing. For example: "Count today's paid for 2 classes", "Plan January tutes for 2 classes", "Message 2 students". A warning appears once, here, and nowhere else.
- **List:** rows have one height. Status is a dot plus text. Actions are quiet icon buttons, and the strong colour goes only on the next thing to do.
- **Inspector:** a right-hand panel on wide screens and a bottom sheet on phones. It's glass, because it floats; rows never are.
- **Number entry:** one way to type a count everywhere, with Enter to save and go to the next one. It saves optimistically, so typing never waits on the server.

### Classes (`/admin/class-ops`)
- **Top:** the paid-so-far against last month chart (the page's moment), with the to-do strip next to it.
- **Rows** show:
  - The class name and mode.
  - "103 paid in Nov · 0 so far in Dec", in mono.
  - The planned tutes as booklet emblems.
  - One action, "Count paid", which opens the number entry for that class. Enter moves to the next class.
- **Tute plan becomes a board:** months are columns, and the cells that need tutes are marked. "Add" opens a search of the tute catalogue (cmdk) inside a popover, instead of a full dialog.

### Tute stock (`/admin/tutes`)
- **Speed first:** find out where the 1.1 s goes. The likely causes are queries that run one after another, or the stock-alert backup in the render.
- **Top:** the shelf (the page's moment). One status control, "Out · Low · Not counted · At press · Ready", with counts and filters on click. It replaces the five zero pills.
- **Count the shelf:** a focused mode, like a stocktake.
  - It shows one booklet at a time: a big emblem, a number box, quick amounts, and "Enter to save and go to the next".
  - It replaces the three separate count inputs.
  - It works one-handed on a phone.
- **Rows:** a booklet that hasn't been counted says "Not counted" in plain text, instead of the ghost tally.
- **Hand out:** a three-step dialog: class, then tute, then copies. It shows stock left before you confirm.

### Fee reminders (`/admin/fee-reminders`)
- **One control line:** a class picker, then a month pair ("Oct → Nov" with a swap button), then Upload month. Templates, uploaded months and tute settings move into one "Setup" sheet.
- **The flow bar (the page's moment):**
  - It reads 143 paid in Oct, then 70 paid again, then 73 due, then 70 messaged, then promised.
  - Clicking a segment filters the list. This replaces the four stat cards and the six filter pills.
- **The list:**
  - The default view is "To message".
  - Each row shows the name, the district (muted), the phone (in mono), a status dot and one quiet WhatsApp button.
  - Clicking a row opens the student's history, labels and follow-up.
  - The headers are sentence case, and rows with no data show nothing instead of "—".
- **Send queue:** a focused sender that shows one student at a time, with the message preview, "Open WhatsApp", "Mark sent" and keycaps. It runs on a phone too.
- **Upload month:** a drop zone that previews the rows it read before you save.
- **Code:** split the 1,163-line workspace into header, flow bar, list, row sheet and setup.

### Renewals (`/admin/fee-reminders/renewals`)
- Same header and status style. Light polish only.

## 6. The component libraries, used where they earn it

I checked each library. These are the ones that do a job here:

- **shadcn (brand new pieces):**
  - `Empty` for empty states.
  - `Field` and `InputGroup` for the count and search boxes.
  - `Item` for list rows.
  - `ToggleGroup` for the status filters.
  - `Command` for the tute search in a popover.
  - `Kbd`, which is already in the project.
- **Animate UI:** its animated Radix primitives, added one at a time: tabs with a sliding highlight, and dialog, popover and sheet with soft entry. I'll add only the primitives these pages use, not `animate all`. That command rewrites every component in the app.
- **React Bits:**
  - `Counter` and `CountUp` for the numbers that change after a save.
  - `AnimatedList` for the send queue as students leave it.
  - Both are already in `components/reactbits`. They get the shared curve from section 8.
- **Already in the app and reused:** `SlidingTabs` for every sliding highlight, and `Stamp` for the two "done" moments ("Handed out" and "All messaged").
- **Aceternity UI:**
  - **File Upload,** for the Upload month drop zone.
  - **Stateful Button,** for Save count and Mark sent: loading, then a tick, without a toast.
  - **Not used:** most of the catalogue (Meteors, Sparkles, Beams, Aurora, Glowing Effect, Spotlight). They are landing-page decoration and exactly what unslop removes.
- **liquidglassdesign.com:** it's a gallery of design examples, not code you can install. We already have our own liquid glass material from the review branch, which follows the same look and works in Safari. The redesign puts that glass on the inspector, the count mode, the send queue and the sticky action bars. True refraction (SVG displacement) only works in Chrome, so it stays out.

## 7. Loading and smoothness

- **Measure first:** server time per query on each page, logged once.
- **Stream the page:** the header and to-do strip render first. Lists stream in behind Suspense, with `loading.tsx` skeletons shaped like the real layout, so nothing jumps.
- **Load dialogs on open:** the heavy ones load only when opened (`next/dynamic`). These are the tute dialog (917 lines), upload month (645), the WhatsApp queue (499) and the template editor (441).
- **Saves never block:** counts, labels and "Mark sent" update on screen at once (`useOptimistic`) and undo themselves if the server refuses.
- **Glass budget:** at most four glass surfaces on screen. Animation uses only transform and opacity. Lists over 150 rows render in windows.
- **Done means:** each page answers in under 500 ms in a production build, shows no layout jump while loading, and scrolls smoothly on the 390 px preset.

## 8. Motion

Motion here has one job: show what just happened, so nobody has to wonder whether a save worked or where a row went. It should feel like paper moving on a desk. It shouldn't feel like a landing page.

### Rules
- **One curve.** Every animation uses the ease-out curve `[0.16, 1, 0.3, 1]`, which the task board, papers and rings already use. It lives in one small file, `lib/motion.ts`, with three durations:

  | Name | Duration | Used for |
  |---|---|---|
  | `quick` | 120 ms | Press, a tick, a status-dot change |
  | `move` | 220 ms | Rows, popovers, tabs, list changes |
  | `sheet` | 300 ms | Sheets, the inspector, count mode |

  Number tweens get their own 600 ms. Chart bars get 700 ms, once.
- **Only transform and opacity** are animated: never width, height, top, left or shadows. Bars grow with `scaleX` or `scaleY` from their start edge, not by changing their width.
- **No springs that bounce.** The one exception is the existing `Stamp`, the "Approved" moment from the review page. Hand-out confirm and "All messaged" reuse it.
- **Nothing loops or pulses** unless it is live. The one live thing is the send-queue progress while a batch is open.
- **No hover:scale on cards or rows.** Hover is a colour step. Press is `scale: 0.98` on buttons only.
- **One entrance per page.** On first load, the header, to-do strip and list fade in and rise 8 px, 40 ms apart, three steps at most. Rows don't stagger one by one, and nothing animates again on filter changes except the rows that actually changed.
- **Reduced motion turns it all off.** The app already wraps everything in `MotionConfig reducedMotion="user"`, and `globals.css` cuts CSS transitions to 0.01 ms. Numbers then jump straight to the new value, and lists swap without sliding. Every motion task is checked with Reduce motion on.
- **The page change stays as it is.** The duck overlay (`RouteTransition`) already covers moving between pages. The redesign adds nothing on top of it.

### Shared pieces
- **Skeleton to content:** the `loading.tsx` skeleton is the same shape as the real page, so content crossfades in place (opacity, `move`) with no jump.
- **Tabs and segments:** the highlight slides to the chosen tab with a shared `layoutId`. `components/fx/sliding-tabs.tsx` already does this, so it's reused rather than adding Animate UI tabs.
- **Popovers, menus and dialogs:** fade in and rise 4 px (`move`), and fade out faster. These come from Animate UI's dialog, popover and sheet, added one at a time.
- **Inspector:** slides in from the right on wide screens and up from the bottom on phones (`sheet`). Moving from one row to the next swaps only the content inside it (a 120 ms crossfade), so the panel doesn't slide in again.
- **Number entry:** after Enter, the saved number ticks to its new value (React Bits `Counter`), the field shows a small check for 1 s, and focus moves to the next row. If the server refuses, the number slides back and the field shakes once, 4 px, `quick`. That one shake is the only one in the app, and it means "not saved".
- **Status dot:** the colour crossfades when a status changes. It doesn't pulse.
- **Toasts:** sonner as it is today.

### Classes
- **Chart:** on first load the paired bars grow from the baseline (`scaleY`, 700 ms, 30 ms apart per class). When the month changes they tween to the new heights and don't regrow from zero.
- **Count paid:** after a save, "0 so far in Dec" counts up to the new figure, and the paid-so-far bar in the chart moves with it. The user sees the chart answer their typing.
- **Count mode:** the row in focus has a light surface that slides to the next class (`layoutId`, `move`).
- **Plan board:** a tute added to a cell fades in and scales from 0.96 (`move`). The cell's "needs tutes" mark fades out at the same time. Removing a tute runs the reverse.
- **To-do strip:** when a line is done ("Count today's paid for 2 classes" becomes 1, then 0), the number ticks down. At 0 the line folds away (opacity and a `layout` move of the lines below).

### Tute stock
- **The shelf:** on first load each booklet's fill rises to its stock level (`scaleY` from the bottom, 600 ms, 25 ms apart, capped at 12 booklets so the last one isn't late). After a count or a hand-out, only that booklet's fill moves.
- **Status control:** the highlight slides between "Out · Low · Not counted · At press · Ready". The list below swaps with a `move` crossfade. Rows aren't animated in one by one.
- **Count the shelf:** a booklet card moves to the left and fades out as the next one moves in from the right (`sheet`). Going back runs it the other way, so the direction matches the user's place in the stack. A thin progress line under the card fills as the user goes ("7 of 18").
- **Hand out:** the three steps slide forward and back the same way as count mode. On confirm, the copies-left number ticks down and the `Stamp` lands with "Handed out".
- **Save buttons:** Aceternity's Stateful Button goes from the label to a spinner, then a tick (`quick` each), then back to the label after 1 s.

### Fee reminders
- **Flow bar:** on first load the segments grow left to right as one bar (`scaleX`, 700 ms). Clicking a segment slides a highlight ring onto it (`layoutId`), and the list filters with a crossfade. When a student is marked messaged, the "due" segment shrinks and "messaged" grows by the same amount, so the user sees their work move the bar.
- **"To message" list:** a row marked sent fades out and moves 8 px to the right, and the rows below close the gap (`layout`, `move`). This only runs on lists of 50 rows or fewer. Longer lists remove the row at once, because laying out hundreds of rows drops frames on phones.
- **Send queue:** one student at a time. "Mark sent" ticks, and the card slides out to the left as the next one comes in (React Bits `AnimatedList` behaviour, `sheet`). The progress count ticks ("12 of 70"). When the queue is empty, the `Stamp` lands with "All messaged".
- **Upload month:** the drop zone's border and background step up when a file is dragged over it (colour only). After reading, the preview rows fade in as one block, not row by row. Aceternity's File Upload is restyled to these rules: its default grid and shine are removed.
- **Setup sheet and row sheet:** the shared sheet motion.

### Renewals
- `call-list.tsx` already animates with its own ease (`[0.23, 1, 0.32, 1]`, 200 ms). It moves to the shared curve and durations. Nothing else changes.

### Budgets and checks
- At most one `layout` animation runs at a time on a page, and never on lists over 50 rows.
- No animation runs during scroll, and nothing is tied to scroll position (no parallax).
- Glass surfaces don't animate their blur. They only move and fade.
- Each page is checked in Chrome's Performance panel on the 390 px preset with 4× CPU slowdown. Saves and sends must hold 60 fps, with no long task over 50 ms caused by motion.
- Each page is also checked with Reduce motion on (in macOS and in Chrome's rendering panel). Everything must still work and read correctly with every animation removed.

## 9. Build order

Each step is one commit, and each page ships on its own.

1. **Branch:** create `feature/class-desk-redesign` from `feature/review-inbox-glass`, which carries the glass material. The order changes if that branch merges first.
2. **Speed pass on all three pages:** measure, fix the slow Tute stock query path, add skeletons and lazy dialogs. No visual changes yet.
3. **Shared pieces:**
   - The class or month line.
   - The to-do strip.
   - The status segments.
   - The number entry with optimistic save.
   - The inspector (panel or sheet).
   - The booklet emblem everywhere.
   - `lib/motion.ts` (the curve and durations), and the shared motion for skeletons, sheets, popovers and the number tick. Renewals' call list moves onto it.
4. **Classes:** chart, rows, Count paid, and the plan board.
5. **Tute stock:** shelf, status control, count mode, and the hand-out steps.
6. **Fee reminders:** split the file, then the control line, flow bar, list, row sheet, send queue, upload drop zone and setup sheet.
7. **Renewals:** polish.
8. **Final checks:**
   - Phone and member pass at 390 px, in light and dark.
   - Motion pass: 4× CPU slowdown at 390 px, and every page again with Reduce motion on.
   - Unslop checklist on each page.
   - Build and tests.
   - Final review on Opus.

## 10. What stays the same

- Every feature, number and rule these pages have today, including:
  - WhatsApp templates.
  - Excused and left students.
  - Labels.
  - Print jobs.
  - History.
  - Speed Post totals.
  - Renewal settings.
- The database and server actions, apart from any query that is too slow.
- Page access: read-only users see everything and change nothing.

## 11. Decisions

- Approach A, chosen by Hemal on 2026-12-08.
- The direction in section 3 stands unless Hemal changes it while reviewing the build.
