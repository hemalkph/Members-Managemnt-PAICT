# Tute stock rack view

## Intent

Tute stock should be viewable as the store room really looks: booklets standing on rack shelves, with piles that grow and shrink with the copies on hand, and motion that makes counting and restocking feel physical. It is a second way to see the same stock as the list, not a new workflow.

Who looks and why (my call, the user left it open): the tute manager and admins, glancing to see which booklets need attention (out, low, not counted) and how full each one is. So in the rack, position says what needs doing and pile height says how covered a booklet is.

## Goals

- A **List | Rack** switch on the Stock tab. Rack shows the same booklets, filters and search as the list.
- Shelves are the list's groups, top to bottom: Needs print or restock, Waiting for shelf count, Ready on shelf, Not scheduled (the bottom "storage" shelf, collapsed like in the list).
- Each booklet stands on its shelf as its cover (the existing `BookletEmblem`) with a pile of copies behind it. Pile height has 5 steps from `fillRatio` (copies on hand against what is still needed this month and next).
- The count shows under each booklet in mono, with the verdict dot and label (`shelfVerdict`). Not counted shows a dashed cover outline and "?". Copies at the press show as a small "+N at press" line.
- Clicking a booklet selects it and opens the same Inspector as the list. ↑/↓ keep stepping through booklets in shelf order.
- Motion: shelves rise in one after the other on first show, booklets settle onto their shelf with a short stagger, and piles grow to their height. When a count is saved the pile animates to its new height and the number ticks. Hover lifts a booklet by 4px (translate, no scale).
- The choice of view is remembered on the device.

## Non-goals

- No 3D or perspective rack, no drag and drop between shelves, no new data or database changes.
- No changes to the List view, count mode, hand-out or the Inspector.

## Anti-goals

- A rack that looks empty or broken with 1 to 3 booklets, or unreadable with 40 or more.
- Decoration that hides the numbers: every booklet's count and verdict stay readable without hovering.
- Motion that janks on a phone or ignores Reduce motion.

## Constraints

- Same rules as the class desk redesign: transform and opacity only for motion, tokens from `lib/motion.ts`, Reduce motion respected (the app-wide `MotionRoot`), no `transition-all`, no `hover:scale`, no bold weights, sentence case, quiet chrome. The unslop scan test covers the new folder.
- The rack is the page's one bright moment: booklet covers and the verdict colours carry the colour, shelves are hairlines with a soft neutral shadow, no wood texture or gradients.
- Stagger caps at 12 booklets; more than 60 booklets on screen skip the settle animation.
- Works from 390px wide: each shelf scrolls sideways on its own with scroll snap, about 3 booklets visible.

## Approaches

1. **List | Rack switch on the Stock tab (picked).** The rack replaces the list below the filters when chosen. In Rack view the small shelf strip in the top band hides, so booklets are not shown twice, and the to-do strip takes the full band. Reuses the filters, search, Inspector and arrow keys. Smallest change that gives a full rack.
2. **Grow the existing shelf strip into the rack.** Keeps one view, but the strip lives in a 2/3 card next to the to-dos, too small for several shelves, and it would duplicate the list underneath.
3. **A separate Rack tab.** Clear, but splits filters and selection across two tabs and adds a fifth tab to a page that was just simplified.

## Decided

- Approach 1, shelves by the list's groups, pile height in 5 steps from `fillRatio`, view remembered in `localStorage` under `tute-stock-view`.
- Pile steps: 0 copies is an empty spot outline; above 0 to 25%, 25 to 50%, 50 to below 100% and 100% give 1 to 4 sheet layers behind the cover.

## Left to the builder

- Exact sheet layer offsets and shadow values, within the tokens.
- Shelf label styling, following the list's group headings.
