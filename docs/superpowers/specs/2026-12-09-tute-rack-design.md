# Tute stock rack view

## Intent

Tute stock should be viewable as the store room really looks: booklets in rack bays, with paper stacks that grow and shrink with the copies on hand, and motion that makes counting and restocking feel physical. It is a second way to see the same stock as the list, not a new workflow.

Who looks and why: the tute manager and admins, glancing to see which booklets need attention (out, low, not counted) and how much paper is actually on each shelf. So in the rack, the shelf says what needs doing, stack height says how many copies are there, and the bin tag colour says whether that is enough.

## Goals

- A **List | Rack** switch on the Stock tab. Rack shows the same booklets, filters and search as the list. List stays the default; the choice is remembered on the device.
- **Shelves, three ways to group** (a Status | Type | Class switch on the rack, remembered on the device):
  - Status (default): Needs print or restock, Waiting for shelf count, Ready on shelf.
  - Type: Paper packs, Tutes, Short notes, Question books (`inferTuteKind`).
  - Class: one shelf per class the booklet is scheduled for this month, a "Several classes" shelf for booklets used by two or more, so no booklet appears twice.
  - In every grouping, Not scheduled booklets sit on a last storage shelf, collapsed like in the list.
- **Stack by copy count**: up to 12 paper layers, one layer per 25 copies on hand (300 or more is a full stack). 0 copies on a scheduled booklet is an empty bay footprint with an "Out" or "Short N" tag. Not counted is a dashed silhouette with "?".
- **Cover on top**: the uploaded cover photo, else `BookletEmblem`, resting on the stack.
- **At the press**: a dashed ghost stack above the pile, one dashed layer per 25 copies at the press, up to 4.
- **Held for Speed Post**: a band around the lower part of the stack covering the layers held (`reserved[tute_id]`).
- **Bin tag** on the shelf lip under each bay: code, the count in mono (ticks when it changes), and the verdict colour (`shelfVerdict`). The colour carries "is it enough", so a tall stack that is still short reads as short.
- **Shelf header**: status dot, shelf name, booklet count and total copies on the shelf. Count these stays on the uncounted shelf.
- **Rack frame**: rack posts with slot notches on both sides; laminate shelf planks with a faint grain in light mode, brushed steel with a thin top highlight in dark mode.
- **Keys in Rack view**: ← and → move along a shelf and carry on to the next or previous shelf at the ends; ↑ and ↓ move to the same position on the shelf above or below. List keeps ↑ and ↓ as today. The selected booklet scrolls into view.
- **Hover and keyboard focus**: the stack slides up 6px off the shelf, its shadow deepens, and a small peek card shows the full title, on hand against needed, and the verdict. Touch skips the peek card; a tap opens the Inspector as before.
- **Select**: the same Inspector as the list. The selected stack stays pulled up with a ring on its bin tag.
- **Motion**: shelves rise in one after another, bays settle with a short stagger, stack layers grow from the shelf. When a count is saved the stack grows or shrinks in place and the number ticks. Changing the grouping slides bays to their new shelves when 50 or fewer are shown.
- **Phase 2 (optional, after Phase 1 ships)**: a real place for each booklet, "Shelf B, bay 3", stored on `class_tutes`, set in the Inspector, and a fourth grouping "Shelf places" that lays the rack out as the store room is.

## Non-goals

- No 3D perspective, no drag and drop between shelves.
- No changes to the List view, count mode, hand-out or the Inspector's existing content (Phase 2 adds one field to the Inspector).
- Phase 1 has no database changes.

## Anti-goals

- A rack that looks empty or broken with 1 to 3 booklets, or unreadable with 40 or more.
- Decoration that hides the numbers: every bay's count and verdict colour stay readable without hovering.
- Motion that janks on a phone or ignores Reduce motion.
- Texture that shouts: grain and steel stay faint enough that covers and bin tags are still what the eye goes to.

## Constraints

- Same rules as the class desk redesign: transform and opacity for motion (stack layer heights animate by `scaleY` from the bottom), tokens from `lib/motion.ts`, Reduce motion respected (the app-wide `MotionRoot`), no `transition-all`, no `hover:scale`, no bold weights, sentence case, quiet chrome around the rack. The unslop scan test covers the new folder.
- Textures are CSS only (layered `repeating-linear-gradient` in neutral OKLCH tones), defined once in `app/globals.css`. No images, no colour hue shifts, no glows. The rack posts are neutral steel, not a coloured accent strip.
- Stagger caps at 12 bays; more than 60 bays on screen skip the settle animation.
- Works from 390px wide: each shelf scrolls sideways on its own with scroll snap, about 3 bays visible.

## Approaches

1. **List | Rack switch on the Stock tab (picked).** The rack replaces the list below the filters when chosen. In Rack view the small shelf strip in the top band hides, so booklets are not shown twice, and the to-do strip takes the full band. Reuses the filters, search, Inspector and selection.
2. **Grow the existing shelf strip into the rack.** Keeps one view, but the strip lives in a 2/3 card next to the to-dos, too small for several shelves.
3. **A separate Rack tab.** Clear, but splits filters and selection across two tabs.

## Decided

- Approach 1. Rack ideas merged in from the Gemini plan (`tute_rack_view_plan.md`) at the user's call: 12-layer stacks by copy count, rack posts and laminate or steel shelves, Status | Type | Class grouping, 2D arrow keys, the hover peek card, the at-press ghost stack, the Speed Post band, shelf totals and the optional Phase 2 shelf places.
- Gemini's three open questions, answered: List stays the default view (my call: the list is faster for bulk work, and the choice is remembered); grouping is automatic in Phase 1 with shelf places in Phase 2; the style is the richer rack the user picked.
- Kept from our plan: shelves rise in and bays settle; stack layers grow, the cover does not stretch.
- Storage keys: `tute-stock-view` (`"list"` or `"rack"`) and `tute-rack-group` (`"status"`, `"type"`, `"class"`, and `"place"` once Phase 2 ships).

## Left to the builder

- Exact layer offsets, grain spacing and shadow values, within the tokens.
- `COPIES_PER_LAYER` starts at 25; adjust after seeing real counts if most stacks sit at 1 or 12.
- Shelf label styling, following the list's group headings.
