# Work review flow and liquid glass — design (draft)

Status: decisions taken 2026-12-08. Glass scope is A (floating layer). Approve with a change is in, with a log.

## Why

- Work review is the page admins spend the most time on. Every approval is someone's pay, so it has to be fast and hard to get wrong.
- Members feel the other half of the same process: work sent back, fixed and sent again.
- Hemal wants the whole app, on both the member and admin sides, to share one liquid glass look that feels modern but stays fast and readable.

## Part 1: what slows a reviewer down today

I walked through the page as a reviewer on 2026-12-08: November, 40 submissions. I opened the panel and closed it, but approved nothing.

| # | Friction | Evidence | Cost |
|---|---|---|---|
| 1 | **You can't see the work.** In the panel, attachments are just file names. Each one opens in a new tab or downloads. | `review-sheet.tsx:247-270` | The biggest cost. Every review means switching tabs, and it's easy to approve without looking. |
| 2 | **Every send-back needs a typed reason.** The reasons are mostly the same few. | `review-sheet.tsx:187` | Slow, and members get vague or uneven reasons. |
| 3 | **No undo from the panel.** "Approve and next" moves on at once. The phone cards have Undo, the panel doesn't. | `review-cards.tsx:73` vs the sheet | A misclick needs "Move back to waiting" and a hunt for the row. |
| 4 | **Too many controls above the list.** Status tabs, month arrows, a month picker, three selects, the review-time popover and the ruler, before the first row. | screenshot | The list starts halfway down the screen, and on a phone you scroll before seeing any work. |
| 5 | **No search.** You can't find "RFP 03" or a member by typing. | review-filters | Scrolling and filtering just to find one item. |
| 6 | **Repeats aren't flagged.** For example "RFP 01" and "RFP 02", or the same title twice from one member in a month. | data | A double payment only gets caught if the reviewer remembers. |
| 7 | **The panel covers the list.** You lose your place, and comparing two items means closing and reopening. | screenshot | Slower on wide screens, where there is plenty of room. |
| 8 | **No keys to decide.** J and K move between items, but approving or sending back needs the mouse. | review-sheet | Power reviewers can't stay on the keyboard. |
| 9 | **Members:** a sent-back item shows its reason on the work card, but the Dashboard only counts it ("Sent back 2"). The count doesn't link to the items. | dashboard band | Members miss what they need to fix. |

## Part 2: the new review flow

### Layout: a review inbox

- **Wide screens (1280 px and up):** a split view. The list is on the left, about 420 px wide, and the selected item stays open on the right. It works like an email inbox, so it should feel familiar. Arrow keys move through the list and the right side follows.
- **Below 1280 px:** the list as today, and the item opens in the sheet (the current behaviour, kept).
- **Phone:** cards, and the sheet opens full screen.

### The item view (right pane or sheet), top to bottom

1. **Header:** title, member, role and date, with a counter like "3 of 12 waiting" and previous/next buttons.
2. **Preview:**
   - Images show inline, and clicking one opens a full-screen lightbox.
   - PDFs show their first page inline.
   - Links show as cards with the site name.
   - Uses the existing `/files/[id]` route, so there are no storage changes.
3. **Amount line:** "8 pages × Rs 80 = Rs 640" in mono, as today.
4. **Repeat warning,** when it applies: "Same title as another item from Sinali this month (5 Dec)". This is a calm line with a link to the other item, not a red alert.
5. **History:** the earlier reason it was sent back and when it was sent again (as today).
6. **Decision bar,** pinned at the bottom:
   - **Approve** is the primary button. Pressing `A` approves and moves to the next item. A 5-second "Undo" toast appears.
   - **Send back** opens quick reasons as chips: Missing file, Wrong role, Wrong quantity, Not finished, Repeat. A chip fills the comment and can be edited. Pressing `S` focuses the reasons.
   - Small keycaps show the keys: `A` approve, `S` send back, `J` and `K` move, `Esc` close.

### Keeping previews light on the server

Showing files in the panel is the only part of this design that adds real server and Supabase load. Four rules keep it small:

1. **Load only for the item the reviewer stops on,** after about 250 ms. Pressing J or K quickly through the list fetches nothing.
2. **One request per item,** not one per file. A `/files/links/[submissionId]` route checks access once and signs every file of that item in one call.
3. **Reuse the links for 50 seconds,** both in the browser's memory and through `Cache-Control: private, max-age=50`. A revisit asks the server for nothing, and the browser reuses the image it already downloaded.
4. **PDFs load on click,** because a PDF preview downloads the whole file.

Rough load at today's size: about 40 items a month with roughly 2 files each comes to around 120 MB of downloads a month, even if every item is opened. Glass, search, filters and the repeat check all run in the browser and add no server load.

### Above the list: one line of controls

- Status tabs stay: Waiting, Approved, Sent back, All, with counts.
- To their right sit a **search box** for title or member, the **month** picker, and one **Filter** button. Section, role and member go inside the Filter button, and the active ones show as removable chips ("Graphic Design ×").
- The ruler and the review-time popover move into the page header line.

### Members: closing the loop

- On the Dashboard, "Sent back 2" becomes a link to `/work?status=rejected`. Each card there leads with the reason and a "Fix and send again" button. That button already exists, but it currently sits under the details.

### What stays as it is

- Bulk approve with checkboxes and the selection bar.
- Read-only access with no decisions.
- The rules for the review time limit.
- The server actions, apart from undo, which reuses "Move back to waiting", and approve with a change, described below.

### Approve with a change (decided: yes, with a log)

A reviewer can correct the quantity while approving, for example 8 pages to 6, instead of sending the work back.

**What the reviewer sees:**
- A "Change quantity" link in the decision bar opens a number field and a required reason.
- The Approve button then reads "Approve 6 pages · Rs 480".
- Bulk approve never changes quantities.

**What the database does:**
- The amount follows by itself, because `amount` is a generated column (`quantity × unit_price`).
- New migration, safe to run twice: a `submissions.claimed_quantity` column holds the member's original number.
- The review trigger allows an admin to change `quantity` only when:
  - the same update sets the status to `approved`,
  - a comment is given, and
  - they have edit access to Work review, and it isn't their own work unless they are main admin (the existing rule).
- It sets `claimed_quantity` to the old quantity (keeping the first one if it was changed before) and writes an `activity_log` row, `submission.quantity_changed`, holding the old and new numbers.
- An admin quantity change in any other situation is refused. Today nothing stops it.
- Moving the item back to waiting, including Undo, puts `claimed_quantity` back into `quantity` and clears it. Undo is honest.

**What the member sees:**
- Their notification reads "Approved with a change: 8 → 6 pages · <reason>".
- Their work card shows "You logged 8 pages, approved as 6" with the reason, next to the approved amount.

**Cost if this is wrong:** admins can lower a claim. That is what was asked for, and every change is logged and shown to the member.

## Part 3: liquid glass across the app, thought through

### What glass is good for, and where it fails

- Glass only looks like glass when there is **colour or content behind it**. On the plain page background it is just a grey card that costs GPU time. The app's colour lives in the Desk bands, the charts, the pay phone, avatars and images.
- **Performance:** each `backdrop-filter` surface is repainted when the content behind it scrolls. Members use mid-range Android phones. Glass on table rows or list cards would make scrolling stutter.
- **Readability:** thin glass (20–40 % fill) fails contrast over busy content. Text on glass needs a 70–85 % fill to stay readable.
- **True refraction** (the bending edge in Apple's Liquid Glass) needs SVG displacement filters. These only work in Chromium, not Safari or iOS, and are expensive to run. Frosted glass with a lit rim and a pointer sheen, as the current `Glass` component does, works everywhere.
- **The unslop rules** from the earlier pass still apply: no colour washes behind every page, and chrome stays quiet. Glass is a material for the **floating layer**, not decoration for every surface.

### Approaches

| | A. Floating layer (recommended) | B. Glass everywhere | C. Hero moments only |
|---|---|---|---|
| **What gets glass** | Everything that floats over content: header bar, sheets and dialogs, popovers and menus, command menu, toasts, the selection dock, sliding tab pills, chart tooltips. Also cards that sit on a coloured Desk band. | A soft aurora backdrop behind the whole app, with every card on glass | Only the Desk band cards and the dock, as today |
| **Look** | Consistent and modern, with depth that comes from layers | The most dramatic | Barely changes |
| **Speed** | 2–4 glass surfaces on screen at once | Dozens of surfaces, with scroll stutter on phones | Fine |
| **Readability** | High fill, safe | At risk over the aurora | Safe |
| **Risk** | Low | Slow and reads as template-made | Doesn't give Hemal what was asked for |

**Decided:** A.

### Design for A

**One material, four variants.** Tokens go in `app/globals.css`, with Tailwind v4 `@utility` classes and the `Glass` component given a `variant` prop:

| Variant | Used for | Fill (light / dark) | Blur |
|---|---|---|---|
| `bar` | Sticky header, the review decision bar | 72 % / 55 % | 16 px |
| `panel` | Sheets, dialogs, popovers, menus, command menu | 85 % / 70 % | 24 px |
| `pill` | Sliding tab indicator, active sidebar item, toasts, dock | 70 % / 50 % | 12 px |
| `card` | Cards on a Desk band or over a chart | 70 % / 45 % | 24 px |

**Every variant shares:**
- A hairline border.
- A bright top rim (`inset 0 1px 0`).
- A soft neutral drop shadow.
- The pointer sheen, only on variants you can interact with.

**Fallbacks:**
- `@supports not (backdrop-filter: blur())` gives a solid fill.
- `prefers-reduced-transparency: reduce` gives a solid fill.
- `prefers-reduced-motion` turns off the sheen and morphing.

**Motion:**
- The tab pill and the active sidebar item slide using motion's `layoutId`. This is the web version of glass morphing.
- Sheets fade and scale in from 98 %.

**Where glass is applied:**
- **Both sides:**
  - Header bar.
  - Command menu (⌘K).
  - Dialogs and sheets.
  - Dropdowns, selects and popovers.
  - Toasts.
  - Sliding tabs.
  - Active sidebar item.
  - Chart tooltips.
- **Admin:**
  - Review decision bar and selection dock.
  - Overview `ReviewDesk` (already glass).
  - Analytics chart tooltips.
- **Member:**
  - Dashboard band cards.
  - The pay phone's inner cards, sitting on its blue screen.

**Where glass is NOT applied:**
- Table rows and list cards.
- Form fields.
- Stat cards on the plain background.
- Page backgrounds.

**Budget:** no more than 4 glass surfaces on screen at once. Before merge, check scrolling on the 390 px preset with 4× CPU slowdown.

## Approaches considered for the review layout

- **Keep the sheet and add preview and chips (smallest change).** Fixes friction 1, 2, 3 and 8, but not 7.
- **Split inbox on wide screens, sheet below (recommended).** Fixes all nine. It reuses `ReviewBody`, so the item view is written once and shown in both places.
- **Full-page item view (`/admin/review/[id]`).** Gives a shareable link, but every item is a page load. That's slower, and you lose the list.

## Out of scope

- Changes to pay rules.
- Automatic approval.
- AI checking of the work.
- New storage.
- Redesigning the screens behind the menus.

## Open items left to the builder

- The exact chip wording can be tuned once Hemal sees them.
- How repeats are spotted: the same member, the same month, and the same title after lowercasing and ignoring spaces and punctuation. Numbers are kept, so "RFP 01" and "RFP 02" are not flagged. A series of papers is normal work, not a repeat. It runs in the browser over the rows already loaded.
