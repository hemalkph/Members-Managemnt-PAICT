# Classes, Tute stock and Fee reminders redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the Classes, Tute stock and Fee reminders pages on one shared pattern (header line, to-do strip, list, inspector, one number entry) with quiet motion, so they load fast and each job takes fewer steps.

**Architecture:** Pure logic moves into `lib/` (one file per page plus `lib/motion.ts`) and is unit tested. A small set of shared pieces lives in `components/class-desk/`. Each page then swaps its own components onto them, page by page, and each page task leaves the app working. Server actions and the database stay as they are.

**Tech Stack:** Next.js 16.4.6 App Router, React 19.3, Tailwind v4 with tw-animate-css, Radix via `radix-ui`, `motion` 14.6 (`motion/react`), `@animate-ui/react` 2.4.1 (installed), React Bits copies in `components/reactbits`, recharts 3, cmdk, sonner, vitest (node environment, pure logic only).

**Spec:** `docs/superpowers/specs/2026-12-08-class-desk-redesign-design.md`

## Global Constraints

- Branch `feature/class-desk-redesign` (already created from `feature/review-inbox-glass`). Never push, merge or open a PR without the words "yes, push".
- Commits as Hemal Pramuditha <206418743+hemalkph@users.noreply.github.com>. No Co-Authored-By, Claude or AI lines. Messages are plain sentences with no ":", ";" or em dash.
- Read `node_modules/next/dist/docs/01-app/01-getting-started/06-fetching-data.md` and `node_modules/next/dist/docs/01-app/02-guides/lazy-loading.md` before Task 1.
- No new npm dependencies. Animate UI comes from the installed `@animate-ui/react`. Aceternity pieces are copied in as source, and Aceternity's `react-dropzone` use is replaced by native drag events.
- Motion values come only from `lib/motion.ts`: ease `[0.16, 1, 0.3, 1]`, durations `quick` 0.12 s, `move` 0.22 s, `sheet` 0.3 s, number tween 0.6 s, chart grow 0.7 s.
- Animate only `transform` and `opacity`. No `transition-all`, no `hover:scale` on rows or cards, no `animate-pulse`, no bouncing springs (the existing `Stamp` is the one exception), no parallax, no blur animation on glass.
- `layout` animations run only on lists of 50 rows or fewer (`LAYOUT_ROW_LIMIT`). Lists over 150 rows use `content-visibility: auto` on rows.
- At most four glass surfaces on screen: the inspector, count mode, the send queue, and sticky action bars. Rows and cards are never glass.
- Copy is sentence case, with no exclamation marks, no Title Case labels, no uppercase tracked labels, and no "—" placeholders (show nothing instead). Weights are 400 and 500, and 600 only for rare emphasis. No italics.
- Strong colour goes only on the next thing to do. Status is a `StatusDot` plus text. Charts stay colourful.
- Read-only users (`canEdit === false`) see every number and list but no control that changes data.
- The local dev server talks to the production database. While checking in the browser, never save a count, hand out, mark sent, upload, or change a template. Check write flows with the network request blocked, or by reading code and tests.
- Keep every feature listed in spec section 10, including WhatsApp templates, excused and left students, labels, print jobs, history, Speed Post totals and renewal settings.
- Any in-page `<Suspense>` fallback renders `<RouteLoadingSignal />` from `components/route-loading.tsx`, like `loading.tsx` does, so the page-change duck still covers the wait.

## Review Focus

1. **Read-only users:** they must see the to-do strip as plain text with no links that edit, and no Count paid, count mode, Hand out, Mark sent or Upload controls. The tests are `classTodos` and `feeTodos` with `canEdit: false` (Tasks 5 and 10), and `TodoStrip` renders a line with no `action` as text (Task 3).
2. **A class with only one uploaded month (no previous month), or no classes at all:** the flow bar shows nothing broken, with no `NaN%` and no divide by zero. The test is `flowSegments` with `prevCount: 0` (Task 10).
3. **A save the server refuses** (validation, a stale row, or no access): the optimistic number goes back to the old value, the field shakes once and a toast says why. The test is `parseCount` for bad input (Task 3), and the revert path is checked with the request blocked in the browser (Tasks 5 and 8).
4. **A count of 0 is a real count** (an empty shelf), not "blank". The tests are `parseCount("0") === 0` and `countQueue` keeping booklets counted at 0 (Tasks 3 and 8).
5. **Long fee lists (300+ rows) on a phone:** no `layout` animation runs above 50 rows, rows use `content-visibility`, and marking sent still removes the row at once. The test is `useRowLayout` / `rowLayoutAllowed(n)` (Task 2).

---

## File map

| Path | Responsibility |
|---|---|
| `lib/motion.ts` | The curve, durations, transitions and row-layout limit |
| `lib/hooks/use-media-query.ts` | `useMediaQuery(query)`. `useWideReview` is rebuilt on it |
| `lib/class-desk/todos.ts` | `TodoItem` type and `visibleTodos` |
| `lib/class-desk/count.ts` | `parseCount` |
| `lib/class-ops/desk.ts` | `classTodos`, `paidChartRows`, `planCellState` |
| `lib/tutes/desk.ts` | `SHELF_GROUPS`, `shelfGroupCounts`, `inShelfGroup`, `fillRatio`, `countQueue`, `stockAfterHandOut`, `tuteTodos` |
| `lib/fees/buckets.ts` | `FeeBucket`, `bucketCounts`, `inBucket`, `filterFeeRows`, `flowSegments`, `feeTodos` |
| `components/class-desk/todo-strip.tsx` | The to-do strip |
| `components/class-desk/count-entry.tsx` | One number entry: Enter saves and moves on, with optimistic save, check and shake |
| `components/class-desk/number-tick.tsx` | A number that tweens to its new value |
| `components/class-desk/inspector.tsx` | A glass side panel on wide screens, and a bottom drawer on phones |
| `components/class-desk/more-menu.tsx` | The "More" dropdown for secondary actions |
| `components/animate-ui/components/radix/{dialog,popover,drawer}.tsx` | The Animate UI primitives, styled with our glass and motion |
| `components/aceternity/{stateful-button,file-upload}.tsx` | The two Aceternity pieces, restyled |
| `components/class-ops/{paid-chart,class-list,plan-board,tute-picker}.tsx` | The Classes page parts |
| `components/tutes/{shelf,count-mode,hand-out-steps}.tsx` | The Tute stock parts |
| `components/fees/{fee-header,flow-bar,fee-list,student-sheet,fee-setup-sheet}.tsx` | The Fee reminders parts, split out of `fee-workspace.tsx` |
| `tests/unit/class-desk-unslop.test.ts` | A source scan for the banned patterns, folder by folder |

---

### Task 1: Speed pass

**Files:**
- Modify: `app/(app)/admin/tutes/page.tsx`, `lib/tutes/queries.ts:62-120`
- Modify: `app/(app)/admin/class-ops/page.tsx`, `app/(app)/admin/fee-reminders/page.tsx`
- Modify: `components/tutes/tute-workspace.tsx`, `components/fees/fee-workspace.tsx` (dynamic imports only)
- Modify: the three `loading.tsx` files

**Interfaces:**
- Produces: each page renders `PageHeader` outside a `<Suspense>`, and an async `*Data` server component inside it. Later tasks keep this shape.

- [ ] **Step 1: Measure.** Wrap each `await` in the three pages and in `getTuteWorkspace` with `console.time`/`console.timeEnd` labels. Load each page three times in the dev server and record the times in the ledger. Remove the timers before committing.
- [ ] **Step 2: Fix the Tute stock path.** The expected causes are the awaited `sendDueRemindersLater` (`getSession`) running before the data, and `signedTuteCoverUrls` running after the 11-query `Promise.all`. Start `sendDueRemindersLater` in the same `Promise.all` as `getTuteWorkspace`. In `getTuteWorkspace`, run the covers query and its signing as one chained promise inside the `Promise.all`. Do the same cover chaining in `lib/class-ops/queries.ts:getClassOps`. If the measurements point elsewhere, fix that instead and record a ruling.
- [ ] **Step 3: Stream the pages.** In each of the three pages, keep `requirePage` and `PageHeader` in the page. Move the data fetch and the workspace into an async component in the same file (`ClassOpsData`, `TutesData`, `FeeRemindersData`) inside `<Suspense fallback={<…Skeleton />}>`. Move the body of each `loading.tsx` (minus its header block) into a skeleton component the page and `loading.tsx` share. The fallback includes `<RouteLoadingSignal />`.
- [ ] **Step 4: Load the heavy dialogs on open.** Use `next/dynamic` with `ssr: false` for `TuteDialog` (`components/tutes/tute-dialog.tsx`), `UploadMonthDialog`, `WhatsAppQueueDialog` and `TemplateEditor`. Render each only while open, so its code loads on first open.
- [ ] **Step 5: Verify.** Run `npm run typecheck && npm test`. Expected: both pass. Run `npm run build`, then `npm start`, and measure `performance.getEntriesByType("navigation")[0].responseStart` on each page in the browser. Expected: under 500 ms each. Record the numbers in the ledger.
- [ ] **Step 6: Commit** with the message "Load the class desk pages faster".

### Task 2: Motion tokens

**Files:**
- Create: `lib/motion.ts`
- Modify: `app/globals.css` (add `--ease-desk`), `components/fees/renewals/call-list.tsx:37,96`
- Test: `tests/unit/motion.test.ts`

**Interfaces:**
- Produces:
  - `EASE: readonly [0.16, 1, 0.3, 1]`
  - `DURATION: { quick: 0.12; move: 0.22; sheet: 0.3; number: 0.6; chart: 0.7 }`
  - `tween(d: keyof typeof DURATION, delay?: number): { duration: number; ease: typeof EASE; delay: number }`
  - `enterDelay(step: number): number`, which is 0.04 × step for steps 0–2 and capped at 0.08
  - `LAYOUT_ROW_LIMIT = 50`, `WINDOW_ROW_LIMIT = 150`
  - `rowLayoutAllowed(rows: number): boolean`
  - A CSS custom property `--ease-desk: cubic-bezier(0.16, 1, 0.3, 1)` for Tailwind `ease-(--ease-desk)`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { DURATION, EASE, enterDelay, rowLayoutAllowed, tween } from "@/lib/motion";

describe("motion tokens", () => {
  it("uses one curve and three durations", () => {
    expect(EASE).toEqual([0.16, 1, 0.3, 1]);
    expect(DURATION).toEqual({ quick: 0.12, move: 0.22, sheet: 0.3, number: 0.6, chart: 0.7 });
    expect(tween("move", 0.1)).toEqual({ duration: 0.22, ease: EASE, delay: 0.1 });
  });
  it("staggers three entrance steps at most", () => {
    expect([0, 1, 2, 3, 9].map(enterDelay)).toEqual([0, 0.04, 0.08, 0.08, 0.08]);
  });
  it("only lays out short lists", () => {
    expect(rowLayoutAllowed(50)).toBe(true);
    expect(rowLayoutAllowed(51)).toBe(false);
  });
});
```

- [ ] **Step 2: Run it.** Run `npx vitest run tests/unit/motion.test.ts`. Expected: FAIL with "Cannot find module '@/lib/motion'".
- [ ] **Step 3: Implement `lib/motion.ts`.** Add `--ease-desk` under `:root` in `globals.css`. Replace `EASE_OUT` and the `0.2` in `call-list.tsx` with `EASE` and `tween("move")`.
- [ ] **Step 4: Run it.** Run `npx vitest run tests/unit/motion.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** with the message "Add one set of motion values for the class desk".

### Task 3: To-do strip, count entry and number tick

**Files:**
- Create: `lib/class-desk/todos.ts`, `lib/class-desk/count.ts`
- Create: `components/class-desk/todo-strip.tsx`, `count-entry.tsx`, `number-tick.tsx`, `more-menu.tsx`
- Create: `components/ui/empty.tsx`, `components/ui/field.tsx`, `components/ui/item.tsx`. Take them from the shadcn registry with the Shadcn UI MCP `get_component`, and change `@radix-ui/*` imports to `radix-ui`. The project has no `components.json`, so the CLI isn't used.
- Modify: `components/fx/status-dot.tsx` (add `transition-colors` with `duration-200 ease-(--ease-desk)`, so a status change crossfades)
- Test: `tests/unit/class-desk.test.ts`, `tests/unit/class-desk-unslop.test.ts`

**Interfaces:**
- Consumes: `tween`, `DURATION` from Task 2.
- Produces:
  - `type TodoItem = { key: string; count: number; text: string; action?: { href: string } | { onSelect: () => void } }`
  - `visibleTodos(items: TodoItem[]): TodoItem[]`, which keeps items with `count > 0`, in order, at most 3.
  - `parseCount(text: string, max?: number): number | null`, which accepts whole numbers 0 to `max` (default 100,000) and ignores spaces and commas.
  - `<TodoStrip items={TodoItem[]} />`. A line with an action is a link or button; without one it is plain text. It renders nothing when empty. When a count changes it ticks, and a finished line leaves with opacity plus a `layout` move of the lines below.
  - `<CountEntry id label initial quick?: number[] check?: (n: number) => string | null onSave: (n: number) => Promise<boolean> onNext?: () => void disabled? autoFocus? />`
    - Enter saves. If `check` returns a warning, the first Enter shows it under the field and a second Enter saves.
    - While saving, the shown value is the typed one (`useOptimistic`). On `true` it shows a check for 1 s and calls `onNext`. On `false` the value reverts and the field shakes once (x 0 → -4 → 4 → 0, `quick`).
    - Quick amounts are buttons that fill the field.
  - `<NumberTick value={number} className? />`. It is built on React Bits `components/reactbits/count-up.tsx` (`from` is the last shown value, `to` is `value`, `duration` is `DURATION.number`), keyed on `value` so it re-runs. It uses `tabular-nums` and shows `value` at once with reduced motion.
  - `CountEntry` is built from shadcn `Field` (label, field, description for the warning) and `InputGroup` (the quick amounts sit in the group's end).
  - Later tasks use shadcn `Empty` for every empty state on these pages (no classes, an empty shelf, no uploaded months, an empty filter), and `Item` for list rows in `ClassList` and `FeeList`.
  - `<MoreMenu label?="More">{DropdownMenuItem children}</MoreMenu>`

- [ ] **Step 1: Write the failing tests**

```ts
// tests/unit/class-desk.test.ts
import { describe, expect, it } from "vitest";
import { visibleTodos } from "@/lib/class-desk/todos";
import { parseCount } from "@/lib/class-desk/count";

describe("visibleTodos", () => {
  const t = (key: string, count: number) => ({ key, count, text: key });
  it("keeps open items in order, three at most", () => {
    expect(visibleTodos([t("a", 0), t("b", 2), t("c", 1), t("d", 5), t("e", 1)]).map((i) => i.key)).toEqual(["b", "c", "d"]);
  });
  it("is empty when everything is done", () => {
    expect(visibleTodos([t("a", 0)])).toEqual([]);
  });
});

describe("parseCount", () => {
  it("reads whole numbers, zero included", () => {
    expect(parseCount("0")).toBe(0);
    expect(parseCount(" 1,250 ")).toBe(1250);
  });
  it("refuses blanks, decimals, negatives and huge numbers", () => {
    for (const bad of ["", "  ", "2.5", "-3", "abc", "100001"]) expect(parseCount(bad)).toBeNull();
    expect(parseCount("500", 400)).toBeNull();
  });
});
```

```ts
// tests/unit/class-desk-unslop.test.ts
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Each page task adds its folder here.
const FOLDERS = ["components/class-desk"];
const BANNED: [string, RegExp][] = [
  ["transition-all", /transition-all/],
  ["hover scale", /hover:scale/],
  ["pulse", /animate-pulse/],
  ["uppercase tracked label", /uppercase[^"]*tracking-|tracking-[^"]*uppercase/],
  ["bold weight", /font-(bold|extrabold|black)/],
  ["italic", /\bitalic\b/],
  ["dash placeholder", /["'>]\s*—\s*["'<]/],
  ["exclamation in copy", />[^<{]*![^=]/],
];
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });

describe.each(FOLDERS)("%s stays unslopped", (folder) => {
  it.each(BANNED)("has no %s", (_name, re) => {
    const hits = files(folder).filter((f) => re.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
```

- [ ] **Step 2: Run them.** Run `npx vitest run tests/unit/class-desk.test.ts tests/unit/class-desk-unslop.test.ts`. Expected: FAIL (the modules and folder are missing).
- [ ] **Step 3: Implement** the two lib files and the four components to the interfaces above. `TodoStrip` uses `AnimatePresence` and `motion.li`, with `layout` only on its own (at most 3) lines. `NumberTick` uses `animate()` from `motion/react` on a motion value, and `useReducedMotion`. `MoreMenu` wraps the existing `components/ui/dropdown-menu.tsx` with an `EllipsisIcon` ghost button.
- [ ] **Step 4: Run them.** Run `npx vitest run tests/unit/class-desk.test.ts tests/unit/class-desk-unslop.test.ts && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** with the message "Add the to-do strip and one way to type a count".

### Task 4: Inspector, Animate UI primitives and Aceternity pieces

**Files:**
- Create: `lib/hooks/use-media-query.ts`, `components/class-desk/inspector.tsx`
- Create: `components/animate-ui/components/radix/dialog.tsx`, `popover.tsx`, `drawer.tsx`
- Create: `components/aceternity/stateful-button.tsx`, `components/aceternity/file-upload.tsx`
- Modify: `components/admin/review-inbox.tsx:17-31` (`useWideReview` calls `useMediaQuery`)
- Modify: `tests/unit/glass-surfaces.test.ts` (add the new surfaces)

**Interfaces:**
- Consumes: `tween`, `EASE` (Task 2), `glassClass` (`components/fx/glass-class.ts`).
- Produces:
  - `useMediaQuery(query: string): boolean`. It returns `false` on the server, built on `useSyncExternalStore` exactly as `useWideReview` is today.
  - `<Inspector open onOpenChange title description? footer? children />`
    - At `(min-width: 1280px)` it renders a sticky `glass-panel` aside (`top-20`, `max-h-[calc(100dvh-6rem)]`, scrolls inside). It slides in from 16 px right with `tween("sheet")` and fades. Content changes crossfade with `tween("quick")`, keyed by the caller's `key`.
    - Below that width it renders the Animate UI `drawer` from the bottom, with a handle and `glass-panel`.
    - `footer` is a `glass-bar` sticky at the bottom.
  - The `dialog`, `popover` and `drawer` wrappers re-export the `@animate-ui/react/primitives/radix-ui/*` parts, with our class names (`glass-panel`, radius 16, padding 20). They pass `transition={tween("sheet")}` (dialog and drawer) or `tween("move")` (popover), and an `exitTransition` at `quick`, so none of them springs.
  - `<StatefulButton onClick: () => Promise<boolean> idleLabel doneLabel? variant? size? disabled? />`. It shows the label, then a spinner, then a check for 1 s, then the label again. It is copied from Aceternity's Stateful Button and restyled to our `Button` variants, with `quick` transitions and no confetti or glow.
  - `<FileUpload accept: string onFile: (file: File) => void disabled? hint?: string />`
    - Copied from Aceternity's File Upload, with its grid pattern and shine removed.
    - `react-dropzone` is replaced by `onDragOver`, `onDragLeave` and `onDrop` on the zone, plus a hidden `<input type="file">`.
    - On drag over, the border and background step up (colour only, `transition-colors`).

- [ ] **Step 1: Write the failing test.** Add these rows to `surfaces` in `tests/unit/glass-surfaces.test.ts`: `["components/class-desk/inspector.tsx", "glass-panel"]`, `["components/animate-ui/components/radix/dialog.tsx", "glass-panel"]`, `["components/animate-ui/components/radix/popover.tsx", "glass-panel"]` and `["components/animate-ui/components/radix/drawer.tsx", "glass-panel"]`.
- [ ] **Step 2: Run it.** Run `npx vitest run tests/unit/glass-surfaces.test.ts`. Expected: FAIL with ENOENT for the new files.
- [ ] **Step 3: Implement** the hook, the wrappers, the inspector and the two Aceternity pieces. Check the prop names in `node_modules/@animate-ui/react/dist/primitives/radix-ui/{dialog,drawer,popover}/*.d.ts` (`transition`, `exitTransition`, `direction`, `from`).
- [ ] **Step 4: Run it.** Run `npx vitest run && npm run typecheck`. Expected: all pass, and the review inbox still works (J and K move at 1414 px).
- [ ] **Step 5: Verify in the browser.** `/admin/review` still shows the inbox at 1414 px and the sheet at 390 px, because `useWideReview` changed. Make no decisions.
- [ ] **Step 6: Commit** with the message "Add the inspector and the animated dialog, popover and drawer".

### Task 5: Classes, chart, to-dos and Count paid

**Files:**
- Create: `lib/class-ops/desk.ts`, `components/class-ops/paid-chart.tsx`, `components/class-ops/class-list.tsx`
- Modify: `components/class-ops/class-ops-workspace.tsx` (the classes tab), `app/(app)/admin/class-ops/page.tsx` (shorter description, primary and More actions)
- Delete: `components/class-ops/class-ops-ribbon.tsx` (replaced by the to-do strip)
- Test: `tests/unit/class-ops-desk.test.ts`; add `"components/class-ops"` to `FOLDERS` in `tests/unit/class-desk-unslop.test.ts`

**Interfaces:**
- Consumes: `ClassRow` (`lib/class-ops/queries.ts`), `isPaidCountStale` and `checkPaidCountWarning` (`lib/class-ops/helpers.ts`), `TodoItem`, `TodoStrip`, `CountEntry`, `NumberTick`, `MoreMenu`, `tween`.
- Produces:
  - `classTodos(input: { classes: ClassRow[]; isThisMonth: boolean; nextMonthLabel: string; canEdit: boolean; onCount: () => void; onPlan: () => void }): TodoItem[]`, which returns, in order:
    - `count`: active classes whose paid count is stale this month. The text is `Count today's paid for N class(es)`.
    - `plan`: active classes with `tutes_next === 0`. The text is `Plan ${nextMonthLabel} tutes for N class(es)`.
    - With `canEdit: false`, items have no `action`.
  - `paidChartRows(classes: ClassRow[]): { id: string; name: string; lastMonth: number; soFar: number }[]`. It covers active classes only, in the order given, with nulls as 0.
  - `<PaidChart rows month prevMonth />`
    - A recharts `BarChart` inside `ChartContainer` (`components/ui/chart.tsx`): grouped bars, last month in `var(--chart-2)` and so far in `var(--chart-1)`.
    - Bars grow on first load (`animationDuration={700}`, eased with `animationEasing="ease-out"`), with mono axis ticks.
    - It shows `ChartEmpty` when every value is 0.
  - `<ClassList groups canEdit isThisMonth onSaved />`
    - One row height. Each row shows the name, a mode icon, `"{last_month} paid in {prev} · {paid ?? 0} so far in {month}"` in mono, and the planned tutes as `BookletEmblem size="sm"` (up to 3, then `+N`).
    - The row has one action, "Count paid", which opens `CountEntry` in place of the action. `check` is `checkPaidCountWarning`.
    - The focused row has a `bg-muted` surface shared by `layoutId="class-focus"` that slides to the next class on `onNext`.
    - Stale rows show `StatusDot tone="warning" label="Needs a count"` once. The amber chips and the duplicate "No count" text are removed.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { classTodos, paidChartRows } from "@/lib/class-ops/desk";
import type { ClassRow } from "@/lib/class-ops/queries";

const row = (o: Partial<ClassRow>): ClassRow => ({
  class_id: "c", batch_id: "b", batch_name: "2027", name: "Physical", mode: "physical", is_active: true,
  paid: null, paid_at: null, paid_source: null, last_month: 103, expected: 103, tutes_this: 2, tutes_next: 0, ...o,
});
const noop = () => {};

describe("classTodos", () => {
  const classes = [row({ class_id: "a" }), row({ class_id: "b", tutes_next: 1 }), row({ class_id: "z", is_active: false })];
  it("asks for counts and plans, active classes only", () => {
    const items = classTodos({ classes, isThisMonth: true, nextMonthLabel: "January", canEdit: true, onCount: noop, onPlan: noop });
    expect(items.map((i) => [i.key, i.count, i.text])).toEqual([
      ["count", 2, "Count today's paid for 2 classes"],
      ["plan", 1, "Plan January tutes for 1 class"],
    ]);
    expect(items.every((i) => i.action)).toBe(true);
  });
  it("gives read-only users text without actions", () => {
    const items = classTodos({ classes, isThisMonth: true, nextMonthLabel: "January", canEdit: false, onCount: noop, onPlan: noop });
    expect(items.some((i) => i.action)).toBe(false);
  });
  it("asks for no counts in another month", () => {
    expect(classTodos({ classes, isThisMonth: false, nextMonthLabel: "x", canEdit: true, onCount: noop, onPlan: noop })[0].key).toBe("plan");
  });
});

describe("paidChartRows", () => {
  it("pairs last month with so far, active only", () => {
    expect(paidChartRows([row({ class_id: "a", paid: 40 }), row({ class_id: "z", is_active: false })])).toEqual([
      { id: "a", name: "Physical", lastMonth: 103, soFar: 40 },
    ]);
  });
});
```

- [ ] **Step 2: Run it.** Run `npx vitest run tests/unit/class-ops-desk.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `lib/class-ops/desk.ts`.** The `count` text uses the `isPaidCountStale` rule.
- [ ] **Step 4: Run it.** Run `npx vitest run tests/unit/class-ops-desk.test.ts`. Expected: PASS.
- [ ] **Step 5: Build the page.**
  - **Layout:** the header is the title, `MonthSelect`, "New class" (primary), and `MoreMenu` holding "Show archived (N)".
  - **Top band:** `PaidChart` (2/3 width on `lg`) next to `TodoStrip` (1/3). They stack on phones.
  - **Below:** the `SlidingTabs` "Classes" and "Tute plan", then `ClassList`.
  - **Count paid:** `onSave` calls `saveClassPaidCountAction` and returns `res.ok`, with the existing Undo toast on success.
  - **Entrance:** one entrance (header, band, list at `enterDelay(0..2)`, 8 px rise, `tween("move")`).
  - Delete `class-ops-ribbon.tsx` and `ClassCountRow`.
- [ ] **Step 6: Verify.** Run `npx vitest run && npm run typecheck`. Expected: PASS. In the browser at 1414 px and 390 px, light and dark, `/admin/class-ops` shows the chart, at most 3 to-dos and one warning per stale class. Opening Count paid and pressing Escape changes nothing. Block `saveClassPaidCountAction`'s POST in DevTools, then press Enter: the value reverts and the field shakes.
- [ ] **Step 7: Commit** with the message "Show paid so far as a chart and count paid in one place".

### Task 6: Classes, the plan board

**Files:**
- Create: `components/class-ops/plan-board.tsx`, `components/class-ops/tute-picker.tsx`
- Modify: `lib/class-ops/desk.ts`, `components/class-ops/class-ops-workspace.tsx` (the plan tab, replacing `PlanBatchRows`)
- Delete: `components/class-ops/add-tutes-dialog.tsx` once nothing imports it
- Test: `tests/unit/class-ops-desk.test.ts`

**Interfaces:**
- Consumes: `PlannedTute`, `ShelfTute`, `filterNewTutePairs`, `assignClassTutesAction`, `removeClassTuteAction`, `copyClassTutesAction`, `BookletEmblem`, `Command` (`components/ui/command.tsx`), the Animate UI `popover` (Task 4).
- Produces:
  - `planCellState(classRow: ClassRow, month: string, plan: PlannedTute[]): "planned" | "needs" | "inactive"`. It returns `inactive` for archived classes, `planned` when the cell has a tute, and `needs` otherwise.
  - `<PlanBoard classes months plan tutes coverUrls canEdit />`
    - Columns are the three months, and rows are active classes grouped by batch.
    - A `needs` cell shows a dashed outline and a muted "Needs tutes" in place of the bare "+ Add". Planned tutes show as emblems with a remove button on hover or focus.
    - "Copy from {prev month}" lives in each class's row menu.
    - Tutes enter at scale 0.96 and opacity 0 with `tween("move")`, inside `AnimatePresence`.
  - `<TutePicker classId month existing onPick />`. It is a popover holding a cmdk `Command` with search over `tutes` (name and code). Each item shows the emblem, and it hides tutes already in the cell.

- [ ] **Step 1: Write the failing test.** Add a `describe("planCellState")` with three `it` blocks: an archived class gives `"inactive"`, a class with a `PlannedTute` for `"2027-01"` gives `"planned"` for that month, and the same class gives `"needs"` for `"2027-02"`.
- [ ] **Step 2: Run it.** Run `npx vitest run tests/unit/class-ops-desk.test.ts`. Expected: FAIL (`planCellState` is not exported).
- [ ] **Step 3: Implement** `planCellState`, then the board and the picker. Picking a tute calls `assignClassTutesAction({ month, class_ids: [classId], tute_ids: [tuteId] })`. Removing keeps the existing Undo toast.
- [ ] **Step 4: Verify.** Run `npx vitest run && npm run typecheck`. Expected: PASS. In the browser, the Tute plan tab shows "Needs tutes" only on empty active cells, and the picker opens, searches and closes on Escape without picking.
- [ ] **Step 5: Commit** with the message "Turn the tute plan into a board with a quick picker".

### Task 7: Tute stock, the shelf and the status control

**Files:**
- Create: `lib/tutes/desk.ts`, `components/tutes/shelf.tsx`
- Modify: `components/tutes/tute-workspace.tsx`, `components/tutes/stock-tab.tsx` (filtering, rows), `components/tutes/booklet-emblem.tsx:150+` (`SupplyGauge`), `components/tutes/tute-inspector.tsx` (moves into `Inspector`, and `InlineCountForm` is deleted), `components/tutes/print-plan.tsx:166` (the uppercase label)
- Delete: `components/tutes/shelf-ribbon.tsx`
- Test: `tests/unit/tute-desk.test.ts`; add `"components/tutes"` to `FOLDERS`

**Interfaces:**
- Consumes: `TuteStockRow`, `leftThisMonth`, `shelfVerdict`, `SlidingTabs`, `Inspector`, `TodoStrip`.
- Produces:
  - `type ShelfGroup = "out" | "low" | "not_counted" | "at_press" | "ready"`
  - `SHELF_GROUPS: { key: ShelfGroup; label: string }[]`, with the labels `"Out"`, `"Low"`, `"Not counted"`, `"At press"` and `"Ready"`, in that order.
  - `inShelfGroup(row, group): boolean`. Out, low and not counted match `status`. At press is `in_print > 0`. Ready is `status === "ok"`. Groups may overlap.
  - `shelfGroupCounts(rows): Record<ShelfGroup, number>`. It counts active rows only.
  - `fillRatio(row): number`. It is `on_hand / (leftThisMonth(row) + need_next)`, clamped to 0..1. It is 1 when that sum is 0 and `on_hand > 0`, and 0 when both are 0.
  - `tuteTodos({ rows, canEdit, onCount, onOrder }): TodoItem[]`, which returns:
    - `count`: "Count N booklet(s) on the shelf" (not counted).
    - `order`: "Order N booklet(s) from the press" (`print_now > 0`).
  - `<Shelf rows coverUrls selected onSelect />`
    - Each active scheduled booklet is a `BookletEmblem` with a vertical fill bar behind its base.
    - The fill uses `scaleY` from the bottom at `fillRatio`, growing over `DURATION.number`, 25 ms apart, with the stagger capped at 12. It is coloured by `shelfVerdict` tone.
    - Clicking a booklet opens it in the inspector.
  - The status control is `SlidingTabs` with "All" plus `SHELF_GROUPS` and their counts. It replaces the ribbon pills and the `StockFilter` values `out`, `low`, `not_counted`, `printing` and `ok`. `StockFilter` becomes `"all" | ShelfGroup`, and its old `action` and `scheduled` values are dropped with the ribbon.
  - `SupplyGauge` shows the plain text "Not counted" for `status === "not_counted"` instead of the empty tally.

- [ ] **Step 1: Write the failing test.** Using a `row()` factory over `TuteStockRow` (defaults: `status: "ok"`, `on_hand: 50`, `need_this: 40`, `given_this: 0`, `need_next: 10`, `in_print: 0`, `print_now: 0`, `is_active: true`), assert:
  - `fillRatio(row())` is 1.
  - `fillRatio(row({ on_hand: 25 }))` is 0.5.
  - `fillRatio(row({ on_hand: 0, need_this: 0, need_next: 0 }))` is 0.
  - `fillRatio(row({ on_hand: 5, need_this: 0, need_next: 0 }))` is 1.
  - `shelfGroupCounts([row({ status: "low", in_print: 100 }), row({ status: "out" }), row({ status: "not_counted" }), row({ status: "low", is_active: false })])` equals `{ out: 1, low: 1, not_counted: 1, at_press: 1, ready: 0 }`.
  - `SHELF_GROUPS.map((g) => g.label)` equals `["Out", "Low", "Not counted", "At press", "Ready"]`.
  - `tuteTodos` with `canEdit: false` returns items without `action`.
- [ ] **Step 2: Run it.** Run `npx vitest run tests/unit/tute-desk.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `lib/tutes/desk.ts`.**
- [ ] **Step 4: Run it.** Run `npx vitest run tests/unit/tute-desk.test.ts`. Expected: PASS.
- [ ] **Step 5: Build the page.**
  - **Layout:** the header is the title, `MonthSelect`, "Count the shelf" (primary, wired in Task 8), and `MoreMenu` holding new tute, new print job, printers and export.
  - **Top band:** `Shelf` next to `TodoStrip`, then the status control. The tabs Stock, Plan, Print jobs and History stay, as `SlidingTabs`.
  - **Rows:** they drop the "Count… Set" control.
  - **Inspector:** `TuteInspector` renders inside `Inspector`. Its count form and quick buttons are removed. Counting happens in count mode, opened at that booklet.
- [ ] **Step 6: Verify.** Run `npx vitest run && npm run typecheck`. Expected: PASS. In the browser at 1414 px and 390 px, light and dark:
  - The shelf fills rise once.
  - The status counts match the rows.
  - Uncounted rows read "Not counted".
  - The inspector is a side panel at 1414 px and a bottom drawer at 390 px.
- [ ] **Step 7: Commit** with the message "Show the shelf and one status control on Tute stock".

### Task 8: Tute stock, count the shelf

**Files:**
- Create: `components/tutes/count-mode.tsx`
- Modify: `lib/tutes/desk.ts`, `components/tutes/tute-workspace.tsx`, `components/tutes/bulk-stock-dialogs.tsx` (delete `CountAllDialog`)
- Test: `tests/unit/tute-desk.test.ts`

**Interfaces:**
- Consumes: `countTuteAction({ tute_id, counted, note: "" })`, `CountEntry`, `BookletEmblem size="lg"`, `fillRatio`, the Animate UI `dialog` (`glass-panel`), `NumberTick`.
- Produces:
  - `countQueue(rows: TuteStockRow[], startId?: string): TuteStockRow[]`
    - It takes active rows only, ordered not counted, then out, then low, then the rest, keeping the input order inside each group.
    - With `startId`, the queue begins at that row and the rows before it are appended after.
  - `<CountMode open onOpenChange rows coverUrls startId? />`
    - One booklet at a time: a large emblem, its name, "On shelf now N", and `CountEntry` with `quick={[0, 50, 100, 150, 200]}`.
    - Enter saves and goes to the next booklet. Arrow keys and buttons move back and forward.
    - Cards slide on x ±24 px with opacity (`tween("sheet")`), in the direction of travel.
    - A progress line (`scaleX`) and "7 of 18" sit under the card.
    - On a phone it is a full-height drawer with the entry above the keyboard.
    - `CountEntry`'s own check replaces the spec's Stateful Button for Save count, because Enter already saves and moves on. Record this as a ruling.

- [ ] **Step 1: Write the failing test.** `countQueue` with rows `[ok a, not_counted b, low c, out d, not_counted e (counted earlier at 0 on_hand, status "out")]` returns the ids `["b", "d", "e", "c", "a"]`. With `startId "c"` it returns `["c", "a", "b", "d", "e"]`. Inactive rows are excluded.
- [ ] **Step 2: Run it.** Run `npx vitest run tests/unit/tute-desk.test.ts`. Expected: FAIL (`countQueue` is not exported).
- [ ] **Step 3: Implement** `countQueue` and `CountMode`. Wire the header's "Count the shelf", the to-do "Count N booklets", and the inspector's "Count" (`startId`). `onSave` calls `countTuteAction` and returns `res.ok`. Call `router.refresh()` once, when the mode closes, rather than after every booklet.
- [ ] **Step 4: Verify.** Run `npx vitest run && npm run typecheck`. Expected: PASS. In the browser, open count mode, step forward and back with the arrows, and close it without saving. Block the count POST in DevTools: Enter reverts and shakes.
- [ ] **Step 5: Commit** with the message "Count the shelf one booklet at a time".

### Task 9: Tute stock, hand out in three steps

**Files:**
- Create: `components/tutes/hand-out-steps.tsx`
- Modify: `lib/tutes/desk.ts`, `components/tutes/bulk-stock-dialogs.tsx` (delete `HandOutDialog` and keep `hallRemaining`), `components/tutes/tute-workspace.tsx`
- Test: `tests/unit/tute-desk.test.ts`

**Interfaces:**
- Consumes: `handOutTutesAction({ class_id, month, items })`, `hallRemaining`, `ClassOption`, the Animate UI `dialog`, `Stamp`, `NumberTick`.
- Produces:
  - `stockAfterHandOut(rows: TuteStockRow[], items: { tute_id: string; qty: number }[]): { tute_id: string; left: number; short: boolean }[]`, where `left = on_hand - qty` and `short = qty > on_hand`.
  - `<HandOutSteps open onOpenChange classes rows month />`
    - **Step 1, Class:** a list of classes.
    - **Step 2, Tutes:** the tutes scheduled for that class, each shown as its `BookletEmblem` with copies prefilled from `hallRemaining`.
    - **Step 3, Check:** shows `stockAfterHandOut`. Short rows show in destructive text, and Confirm is disabled while any row is short.
    - Steps slide like count mode. On success the copies left tick down and `Stamp` lands with "Handed out".

- [ ] **Step 1: Write the failing test.** `stockAfterHandOut([row({ tute_id: "a", on_hand: 50 }), row({ tute_id: "b", on_hand: 5 })], [{ tute_id: "a", qty: 40 }, { tute_id: "b", qty: 6 }])` equals `[{ tute_id: "a", left: 10, short: false }, { tute_id: "b", left: -1, short: true }]`.
- [ ] **Step 2: Run it.** Run `npx vitest run tests/unit/tute-desk.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the helper and `HandOutSteps`, and wire it in place of `HandOutDialog`.
- [ ] **Step 4: Verify.** Run `npx vitest run && npm run typecheck`. Expected: PASS. In the browser, walk the three steps and close without confirming.
- [ ] **Step 5: Commit** with the message "Hand out tutes in three short steps".

### Task 10: Fee reminders, pull the logic out and split the file

No visual change in this task.

**Files:**
- Create: `lib/fees/buckets.ts`, `components/fees/fee-header.tsx`, `components/fees/fee-list.tsx`, `components/fees/fee-setup-sheet.tsx`
- Modify: `components/fees/fee-workspace.tsx` (down to under 350 lines)
- Test: `tests/unit/fee-buckets.test.ts`

**Interfaces:**
- Consumes: `ComparedStudent`, `isClosedFollowup`.
- Produces:
  - `type FeeBucket = "to_message" | "new_number" | "messaged" | "promised" | "closed" | "due_all" | "paid" | "new"`
  - `bucketCounts(rows): Record<FeeBucket, number>`
    - `to_message` is due and pending.
    - `new_number` is due with `contactPhoneChanged`.
    - `messaged` is due and messaged.
    - `promised` is due and promised.
    - `closed` is due and closed.
    - `due_all` is every due row.
    - `paid` and `new` are by kind.
  - `inBucket(row, bucket): boolean`
  - `filterFeeRows(rows, f: { bucket: FeeBucket; search: string; label: string; institute: string; hideFree: boolean }): ComparedStudent[]`. It keeps the current search fields and the `"__all__"` and `"__unlabeled__"` label values.
  - `flowSegments(counts: Record<FeeBucket, number>, prevCount: number): { total: number; parts: { key: "paid" | "promised" | "messaged" | "to_message" | "closed"; count: number; pct: number }[] }`
    - `total` is `prevCount`.
    - `paid` is `prevCount - due_all`, never below 0.
    - `pct` is `count / total * 100`, rounded to one decimal, and is 0 when `total` is 0.
  - `feeTodos({ counts, canEdit, onFilter }): TodoItem[]`, which returns:
    - `to_message`: "Message N student(s)".
    - `new_number`: "Message N student(s) again on a new number".
    - `promised`: "Check N promise(s) to pay".

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { bucketCounts, feeTodos, filterFeeRows, flowSegments } from "@/lib/fees/buckets";
import type { ComparedStudent } from "@/lib/fees/compare";

const s = (o: Partial<ComparedStudent>) => ({ kind: "due", followupStatus: "pending", contactPhoneChanged: false, fullName: "A", email: "", currentEmail: null, contactPhone: null, mobileNorm: null, primaryLabel: "", district: "", note: "", institute: "", ...o }) as ComparedStudent;
const rows = [
  s({}), s({}), s({ followupStatus: "messaged", contactPhoneChanged: true }), s({ followupStatus: "promised" }),
  s({ followupStatus: "excused" }), s({ kind: "paid" }), s({ kind: "new" }),
];

describe("fee buckets", () => {
  it("counts each bucket", () => {
    expect(bucketCounts(rows)).toEqual({ to_message: 2, new_number: 1, messaged: 1, promised: 1, closed: 1, due_all: 5, paid: 1, new: 1 });
  });
  it("filters by bucket and search", () => {
    expect(filterFeeRows(rows, { bucket: "to_message", search: "", label: "__all__", institute: "__all__", hideFree: false })).toHaveLength(2);
    expect(filterFeeRows([s({ fullName: "Nimal Perera" })], { bucket: "due_all", search: "perera", label: "__all__", institute: "__all__", hideFree: false })).toHaveLength(1);
  });
});

describe("flowSegments", () => {
  it("splits last month's paid students", () => {
    const f = flowSegments({ ...bucketCounts(rows) }, 10);
    expect(f.parts.map((p) => [p.key, p.count])).toEqual([["paid", 5], ["promised", 1], ["messaged", 1], ["to_message", 2], ["closed", 1]]);
    expect(f.parts[0].pct).toBe(50);
  });
  it("never divides by zero", () => {
    const f = flowSegments(bucketCounts([]), 0);
    expect(f.parts.every((p) => p.count === 0 && p.pct === 0)).toBe(true);
  });
});

describe("feeTodos", () => {
  it("lists what to do, as text for read-only users", () => {
    const counts = bucketCounts(rows);
    expect(feeTodos({ counts, canEdit: true, onFilter: () => {} }).map((t) => t.text)).toEqual([
      "Message 2 students", "Message 1 student again on a new number", "Check 1 promise to pay",
    ]);
    expect(feeTodos({ counts, canEdit: false, onFilter: () => {} }).some((t) => t.action)).toBe(false);
  });
});
```

- [ ] **Step 2: Run it.** Run `npx vitest run tests/unit/fee-buckets.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `lib/fees/buckets.ts`.** Then move code out of `fee-workspace.tsx`, with the same JSX for now:
  - The control rows go to `FeeHeader`.
  - The table goes to `FeeList`.
  - The Templates and Uploaded months tabs go to `FeeSetupSheet`, still rendered as tabs in this task.
  - The workspace uses `bucketCounts` and `filterFeeRows` in place of its inline `counts` and `filteredRows`.
  - The old bucket names are mapped to the new ones: `due_pending` becomes `to_message`, `due_new_wa` becomes `new_number`, `due_messaged` becomes `messaged` plus `promised` (the old pill keeps showing both until Task 11), and `excused_dropped` becomes `closed`.
- [ ] **Step 4: Verify.** Run `npx vitest run && npm run typecheck`. Expected: PASS. `wc -l components/fees/fee-workspace.tsx` is under 350. In the browser, `/admin/fee-reminders` looks and filters the same as before.
- [ ] **Step 5: Commit** with the message "Split the fee reminders page into smaller parts".

### Task 11: Fee reminders, the control line, flow bar, list and student sheet

**Files:**
- Create: `components/fees/flow-bar.tsx`, `components/fees/student-sheet.tsx`
- Modify: `components/fees/fee-header.tsx`, `fee-list.tsx`, `fee-setup-sheet.tsx`, `fee-workspace.tsx`, `followup-dialog.tsx` (its form moves into `StudentSheet`, and the dialog is deleted once unused), `app/(app)/admin/fee-reminders/page.tsx` (description)
- Test: add `"components/fees"` to `FOLDERS` in `tests/unit/class-desk-unslop.test.ts`

**Interfaces:**
- Consumes: `flowSegments`, `feeTodos`, `FeeBucket`, `Inspector`, `TodoStrip`, `MoreMenu`, `StatusDot`, `BookletEmblem`, `rowLayoutAllowed`, `WINDOW_ROW_LIMIT`, `setFeeFollowupAction`.
- Produces:
  - **`FeeHeader`** is one line: a class picker (batch then class, in one `Select` with groups), then the month pair `"{prev} → {curr}"` with a swap button, then "Upload month" (primary), then a `MoreMenu` holding Setup, Export CSV and Renewals.
  - **`<FlowBar parts total active onPick />`**
    - One bar made of segments, in the colours `--chart-1` through `--chart-5` in part order.
    - Each segment's width comes from `pct` via `flex-grow`, so it grows as one `scaleX` from the left on load (`DURATION.chart`).
    - Under the bar, a legend line shows "143 paid in Oct · 70 paid again · …" in mono.
    - Clicking a segment or its legend item calls `onPick(bucket)`, and a ring slides to it (`layoutId="flow-active"`). The `paid` part maps to bucket `paid`.
    - When counts change, segments animate their `flex-grow` via a motion value. This is the one width-like change, and it's allowed because it is one element of 5 segments. Record a ruling.
    - It replaces the four stat cards and the six filter pills.
  - **`FeeList`**
    - It defaults to `to_message`. Header labels are sentence case, and a row with missing data shows nothing.
    - A row shows the name, the district (muted), the phone (mono), `StatusDot` with its status label, and one quiet `variant="ghost"` WhatsApp icon button. Only a `to_message` row's button uses the success colour.
    - Clicking a row opens `StudentSheet`.
    - Rows exit with opacity and x +8 and a `layout` close-up only when `rowLayoutAllowed(filtered.length)`. Above `WINDOW_ROW_LIMIT`, rows get `[content-visibility:auto] [contain-intrinsic-size:auto_56px]`.
    - Search, Label and Institute move into one "Filter" popover with chips, the same pattern as `components/admin/review-filters.tsx`.
  - **`<StudentSheet student classId dueMonth canEdit onSaved />`** sits in `Inspector`. It shows the message history (count, last messaged by and when), the status, the label with `QUICK_LABELS`, the note and follow-up, and "Open WhatsApp". It is read-only when `!canEdit`.
  - **`FeeSetupSheet`** is a right-hand `Sheet` holding three sections: Templates (`TemplateEditor`), Uploaded months (list with delete), and Tutes this month (the emblems, with "Manage in Classes" linking to `/admin/class-ops?tab=plan`). The tute chip cloud leaves the main page.
  - **Copy:** "Flagged Due", "WhatsApp Sent", "Due & Comparison" and "Uploaded Months" become sentence case or are removed. "with emojis" is removed from the description.

- [ ] **Step 1: Write the failing test.** Add `"components/fees"` to `FOLDERS`.
- [ ] **Step 2: Run it.** Run `npx vitest run tests/unit/class-desk-unslop.test.ts`. Expected: FAIL, listing at least the uppercase tracked header at `fee-workspace.tsx` (now `fee-list.tsx`) and the "—" placeholders.
- [ ] **Step 3: Implement** the components above.
- [ ] **Step 4: Verify.** Run `npx vitest run && npm run typecheck`. Expected: PASS. In the browser at 1414 px and 390 px, light and dark:
  - Count the controls before the first row: at most 5 (class, month pair, upload, More, Filter).
  - Clicking each flow segment filters the list.
  - The student sheet opens and closes.
  - With a class that has one uploaded month, the bar shows no `NaN`.
- [ ] **Step 5: Commit** with the message "Put the month on one flow bar and open each student in a sheet".

### Task 12: Fee reminders, the send queue and upload drop zone

**Files:**
- Modify: `components/fees/whatsapp-queue-dialog.tsx`, `components/fees/upload-month-dialog.tsx`

**Interfaces:**
- Consumes: the Animate UI `dialog` and `drawer`, `StatefulButton`, `FileUpload`, `Stamp`, `NumberTick`, `Kbd`, `tween`.
- Produces:
  - **Send queue:** the same props and logic. The layout changes:
    - The template select and the two switches fold into a "Queue settings" popover.
    - One student card shows the name, phone, label and the message preview.
    - "Open WhatsApp and mark sent" is a `StatefulButton`. Skip is a ghost button.
    - Keycaps: `Enter` opens and marks, `→` skips, `←` goes back, `Esc` closes. Keys are ignored inside fields.
    - Cards slide left on x -24 with opacity (`tween("sheet")`).
    - "12 of 70" ticks with `NumberTick`, over a thin progress line.
    - When the queue is empty, `Stamp` lands with "All messaged".
    - On a phone the queue is a full-height drawer.
  - **Upload month:**
    - Step one is a `FileUpload` (`accept=".csv,.xlsx"`).
    - After parsing, the preview shows "N students read · M left out" with `formatExcludedSummary`, and the first 8 rows as one block that fades in.
    - Save is a `StatefulButton`. All existing class-detection and month logic stays.

- [ ] **Step 1: Implement** both. The existing parse and follow-up calls stay unchanged.
- [ ] **Step 2: Verify.** Run `npx vitest run && npm run typecheck`. Expected: PASS. In the browser:
  - Open the queue, move with → and ← and close it. Never press Enter on a real student.
  - Drag a file over the upload zone and see the hover state. Drop a local CSV from `tests/` fixtures if one exists, check the preview, and close without saving.
- [ ] **Step 3: Commit** with the message "Send reminders one student at a time and drop a month to upload".

### Task 13: Renewals polish

**Files:**
- Modify: `app/(app)/admin/fee-reminders/renewals/page.tsx`, `components/fees/renewals/*.tsx`

**Interfaces:**
- Consumes: `PageHeader`, `MoreMenu`, `StatusDot`, `tween`.
- Produces: no new exports. The header line matches the other pages (title, month, one primary action, More), status shows as dot plus text, and the copy and type follow Global Constraints.

- [ ] **Step 1: Verify the scan covers it.** `"components/fees"` (Task 11) already includes `renewals/`. Run `npx vitest run tests/unit/class-desk-unslop.test.ts`. Expected: PASS, or failures only in `renewals/` that this task fixes.
- [ ] **Step 2: Implement** the header and status changes.
- [ ] **Step 3: Verify.** Run `npx vitest run && npm run typecheck`. Expected: PASS. Check `/admin/fee-reminders/renewals` at 1414 px and 390 px.
- [ ] **Step 4: Commit** with the message "Match renewals to the other class desk pages".

### Task 14: Final checks

**Files:**
- None new. Fix what the checks find, in the files they name.

- [ ] **Step 1: Run** `npm run lint && npm run typecheck && npm test && npm run build`. Expected: all pass.
- [ ] **Step 2: Production speed.** Run `npm start`. Measure `responseStart` on `/admin/class-ops`, `/admin/tutes` and `/admin/fee-reminders`. Expected: each is under 500 ms, and Layout Shift in the Performance panel is under 0.05 while loading.
- [ ] **Step 3: Motion pass.** At 390 px with 4× CPU slowdown, record a Performance trace while switching filters and stepping count mode and the queue (no saves). Expected: no long task over 50 ms caused by animation. Then turn on Reduce motion in Chrome's Rendering panel. Expected: nothing slides or tweens, and every page still works.
- [ ] **Step 4: Look pass.** Open each page in light and dark at 1414 px and 390 px. Also open them as a member with page access (read-only if available). Expected:
  - At most 4 glass surfaces at once.
  - Strong colour only on the next action.
  - The to-dos are text with no edit controls for read-only users.
- [ ] **Step 5: Final review on Opus** using `superpowers:requesting-code-review` against the branch range from `6ab33a0`, with this plan's Review Focus.
