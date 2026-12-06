# doenets.lk Helper — Plan

**Goal:** members check A/L results on doenets.lk with one tab that stays open, and only do the CAPTCHA by hand.

**Branch:** `feature/al-results` (same branch as the rest of A/L Results).

---

## Part 1 — What members will see

### One-time setup (about 2 minutes, each member, on a computer)

1. Install **Tampermonkey** (free browser add-on) in Chrome, Edge or Firefox.
2. In **A/L Results**, press **doenets helper** → **Install helper**. Tampermonkey opens its own screen; press **Install**.
3. The app now shows a green **Helper ready** badge.
4. Put the app and doenets.lk **side by side** (Chrome split view, or two windows).

Members without the helper (or on a phone) keep today's **Open doenets.lk** button and copy-paste. Nobody is blocked.

### Checking students

```
┌──────────── Your app ───────────┬────────── doenets.lk ──────────┐
│ Student: Kamal Perera           │  A/L · 2025 · NIC (filled in)  │
│ [Check on doenets.lk]           │  [ ] I am human                │
│                                 │  [Submit]                      │
│ Index, Stream, ICT, Z-Score…    │                                │
│ (fill in by themselves)         │  Result box                    │
│ [x] Student agreed  [Save & Next]│                               │
└─────────────────────────────────┴────────────────────────────────┘
```

1. Open a student and press **Check on doenets.lk**.
   - The first time, doenets.lk opens in a new tab.
   - After that, **no new tab opens**. The same doenets.lk tab clears itself and fills in the next NIC.
   - If the member closed that tab, the next **Check** opens it again.
2. On doenets.lk: tick **I am human** → **Submit**. *(the only manual step)*
3. The result fills into the student panel by itself.
4. Check the name matches, tick **Student agreed to share**, press **Save & Next**.
5. With **Check next student automatically** on (default), the next student opens and the doenets.lk side refills straight away. The loop is just:
   **tick CAPTCHA → Submit → check → Save & Next**.

### Things the helper tells the member

| Situation | What they see |
|---|---|
| doenets.lk doesn't list the campaign's year | Banner on doenets.lk: "doenets.lk doesn't show {year} results yet." Nothing is filled. |
| doenets.lk shows "no result" / an error | The message is shown in the app; the member marks the student as needed. |
| The result's NIC doesn't match the student | The warning the paste box already gives: "NIC does not match — double check!" |
| A result arrives after the member moved to another student | Ignored, with a note, so it never lands on the wrong student. |
| Helper is an old version | "Update helper" button instead of "Helper ready". |

### Safety and privacy

- **The CAPTCHA is always done by a person.** The helper never touches it.
- **No NIC in any web address.** The NIC passes to the doenets.lk tab through the helper's own browser storage and is deleted as soon as the result comes back (or after 10 minutes).
- **Results never go to anyone else.** They move from the doenets.lk tab to the app tab in the same browser. They are stored only when the member presses **Save**, and the consent tick is still required.
- **Nothing saves on its own.** A member always looks at the result first.
- The helper runs only on doenets.lk's results page and on our app, and makes no internet requests of its own.

### Limits

- Computers only (Tampermonkey); phones keep copy-paste.
- doenets.lk lists only the latest exam year (2025 right now).
- If doenets.lk changes its page, the helper stops filling in and members use copy-paste until the helper is updated.

---

## Part 2 — How it works (for the build)

### What we learned from the live 2025 check

- Exam select values: `al` / `ol` / `sc`. Year select option value is junk (`"year"`), so **pick the year by its text**. Index/NIC select: `index` / `nic`. Year and search box stay disabled until the exam is picked.
- The site makes one GET with `index`, `nic` and `h-captcha-response`. The token is single-use, so the app can never fetch results itself.
- The result shows in a box on the same page: label rows (`strong` = Examination, Year, Name, Index Number, NIC Number, District Rank, Island Rank, Z-Score, Subject Stream) inside `.center-class`, then subject rows with a `.badge` grade.
- The box's text, run through the existing `parseDoenetsText`, gives all 10 fields (checked with made-up values).

### How the two tabs talk

The helper is one Tampermonkey script that runs on both pages and uses Tampermonkey's shared storage (`GM_setValue` / `GM_addValueChangeListener`). No `window.opener`, so doenets.lk gets no handle on our app tab.

```
App page  ──postMessage──▶  helper (app side)  ──GM storage "job"──▶  helper (doenets side)
                                                                         fills form
                                                                         member: CAPTCHA + Submit
App page  ◀──postMessage──  helper (app side)  ◀──GM storage "result"──  reads result box text
```

- **doenets side** writes a heartbeat (`tabSeen` time) every 2 s while open. The app side counts the tab as open if it was seen in the last 5 s. That decides "refill the open tab" vs "open a new tab".
- **Messages on the app page** use `window.postMessage(…, location.origin)`. Both sides check `event.source === window`, the origin, a `source` tag (`paict-app` / `paict-helper`) and the shape. Result text is capped at 20,000 characters and only ever goes into the parser.
- **Job:** `{ jobId: studentId, nic, year, at }`. **Result:** `{ jobId, kind: "result" | "message", text, at }`.
- The drawer only accepts a result whose `jobId` is the student it is showing.

### Files

| File | What it does |
|---|---|
| `lib/al-results/doenets-helper.ts` (new) | `HELPER_VERSION`, message types, `readHelperMessage(data)` (validates shape, caps size), `isTabFresh(seenAt, now)`. Pure, unit-tested. |
| `lib/al-results/doenets-helper-script.ts` (new) | `buildHelperScript(appOrigin)` returns the userscript text: header (`@match https://www.doenets.lk/examresults*`, `@include {appOrigin}/*` so it is there even when a member reaches A/L Results from another page, `@grant` only the four GM storage calls, `@version`), then the doenets-side and app-side code. |
| `app/al-results/helper.user.js/route.ts` (new) | Serves `buildHelperScript(request origin)` as `text/javascript`, no cache. Under `/al-results`, which is already public, and contains nothing secret. |
| `components/al-results/use-doenets-helper.ts` (new) | Hook: `{ installed, version, tabOpen, check(job), onResult }`. Listens for helper messages, sends jobs, opens the doenets tab (`noopener`) when it isn't open. |
| `components/al-results/doenets-helper-dialog.tsx` (new) | Setup window: status badge, install button, the 4 setup steps, side-by-side tip, **Check next student automatically** switch (saved in the browser). |
| `components/al-results/student-result-drawer.tsx` | **Check on doenets.lk** button when the helper is installed (else today's button). Result → `applyParsedText` (source `doenets_paste`). Auto-check when a new student opens and the switch is on, the tab is open, the NIC is valid and there is no result yet. |
| `components/al-results/al-results-workspace.tsx` | **doenets helper** button + badge in the header. Save & Next already moves to the next student or claims one. |

### Build steps

1. **Message rules + tests** — `doenets-helper.ts`; unit tests for good/bad messages, size cap, wrong source, tab freshness.
2. **The helper script + route** — `buildHelperScript`; unit test that the header has exactly the two `@match` lines, only the GM storage grants, no `@connect`, and the right version. The doenets side: fill (exam → wait for year → pick year by text → NIC → type, firing input/change events), banner, heartbeat, watch for the result box or a message, write the result, clear the job.
3. **App side** — hook, setup dialog, drawer button, auto-check switch, header badge.
4. **Live test with you (you do the CAPTCHAs):**
   - install the helper from the local app;
   - one student end to end in one tab, then a second student in the **same** tab;
   - a NIC with **no result**, to see the exact message doenets.lk shows and handle it;
   - close the doenets tab, press Check again → it reopens.
5. **Checks** — `npm test`, `tsc`, lint, build. Then wait for your "yes, push".

### Not in this plan

- Phones (Tampermonkey doesn't run there).
- Saving results without a member pressing Save.
- Any automatic CAPTCHA handling.
