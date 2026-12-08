# Tute stock rack view and glass desk

## Intent

Tute stock should be viewable as the store room really looks: booklets in rack bays, with paper stacks that grow and shrink with the copies on hand, and motion that makes counting and restocking feel physical. It is a second way to see the same stock as the list, not a new workflow.

The people using it are the tute manager, admins and members who hand out and count tutes every week. They need the page to open in the view they left it in, with no flash or jump, and to stay smooth while they filter, switch and count. The look is Apple-like liquid glass on the controls that float over the content, with the rack itself as the one rich moment.

Who looks and why: they glance to see which booklets need attention (out, low, not counted) and how much paper is actually on each shelf. So in the rack, the shelf says what needs doing, stack height says how many copies are there, and the bin tag colour says whether that is enough.

Scope: the Stock tab of Tute stock, in both its views (List and Rack), plus the Inspector they share. Print plan, Print jobs and History stay as they are.

## Unslop audit of the Stock tab today (1440px, dark)

Light slop: the page is mostly designed, so the List view gets a polish pass, not a new look.

- Top band: two small booklet icons sit in a 2/3-width card about 150px tall, mostly empty space. It shows the same booklets as the list below. (`stock-tab.tsx`, `Shelf` in the band)
- The same action four times on one screen: "Count the shelf" in the header, "Count these" on the group, and "Count shelf" on every row. (`stock-tab.tsx:319`, `ShelfRow`)
- An uncounted row says it twice: "Needs shelf count" over "Not counted". (`ShelfRow` stock column)
- Weight used for hierarchy: row titles and verdicts in `font-semibold`. (`ShelfRow`)
- Off the 4px grid: `py-3.5`, `gap-3.5`, `text-[11px]`, `min-w-[138px]`. (`ShelfRow`, column headings)
- Filter pills show every zero ("Out 0", "Low 0", "At press 0", "Ready 0") at full strength.
- Glass is only on the Inspector. The filter row scrolls away, so on a long list the filters and search are gone.
- Load: the first paint is the skeleton, then the List; a remembered Rack view stored on the device would flash List first.

## Direction

- **Product:** the class team's printroom ledger: how many copies of each tute are on the shelf, which to print and which to count.
- **Character:** steady, tactile, exact.
- **World:** the printroom store room: steel racks, paper stacks, bin labels, the press, under clear light.
- **Moments:** the rack itself (stacks, cover photos, bin tags), and one layer of liquid glass chrome floating over it (the toolbar, the Inspector, the peek card).
- **Signature:** the bin tag. The booklet code and its count in mono on a strip of shelf plank. Used under every bay, in the List's stock column, and in the Inspector header. Nowhere else.

## Goals

### Rack

- A **List | Rack** switch on the Stock tab. Rack shows the same booklets, filters and search as the list. List stays the default.
- **Shelves, three ways to group** (Status | Type | Class):
  - Status (default): Needs print or restock, Waiting for shelf count, Ready on shelf.
  - Type: Paper packs, Tutes, Short notes, Question books (`inferTuteKind`).
  - Class: one shelf per class the booklet is scheduled for this month. A "Several classes" shelf holds booklets used by two or more, so no booklet appears twice.
  - In every grouping, Not scheduled booklets sit on a last storage shelf, collapsed like in the list.
- **Stack by copy count:** up to 12 paper layers, one layer per 25 copies on hand (300 or more is a full stack).
  - 0 copies on a scheduled booklet is an empty bay footprint with an "Out" or "Short N" tag.
  - Not counted is a dashed silhouette with "?".
- **Cover on top:** the uploaded cover photo, else `BookletEmblem`, resting on the stack. It catches a soft paper glare on hover.
- **At the press:** a dashed ghost stack above the pile, one dashed layer per 25 copies at the press, up to 4.
- **Held for Speed Post:** a band around the lower part of the stack, covering the layers held (`reserved[tute_id]`).
- **Bin tag** (the signature) on the shelf lip under each bay:
  - the code, plus the count as a sliding number in mono;
  - the verdict colour (`shelfVerdict`). The colour says whether there are enough copies, so a tall stack that is still short reads as short.
- **Shelf header:** status dot, shelf name, booklet count, and total copies on the shelf (also a sliding number).
- **Rack frame:**
  - rack posts with slot notches on both sides;
  - in light mode, laminate shelf planks with a faint grain;
  - in dark mode, brushed steel with a thin top highlight.
- **Keys in Rack view:**
  - ← and → move along a shelf, and carry on to the next or previous shelf at the ends.
  - ↑ and ↓ move to the same position on the shelf above or below.
  - List keeps ↑ and ↓. The selected booklet scrolls into view.
- **Hover and keyboard focus:**
  - The stack slides up 6px off the shelf and its shadow deepens.
  - A glass peek card shows the full title, copies on hand against copies needed, copies held, copies at the press, and the verdict.
  - Touch skips the peek card; a tap opens the Inspector.
- **Select:** opens the same Inspector as the list. The selected stack stays pulled up, with a ring on its bin tag.
- **Motion:**
  - Shelves rise in one after another, and bays settle with a short stagger.
  - Stack layers grow from the shelf.
  - When a count is saved, the stack grows or shrinks in place and the number slides.
  - Changing the grouping slides bays to their new shelves when 50 or fewer are shown.
- **Phase 2 (optional, after Phase 1 ships):**
  - a real place for each booklet ("Shelf B, bay 3"), stored on `class_tutes` and set in the Inspector;
  - a fourth grouping, "Shelf places", that lays the rack out the way the store room is.

### Glass desk

- **The toolbar** (filters, search, the List | Rack switch, and in Rack view the grouping switch) becomes one liquid glass bar.
  - It sticks under the app header while the list or rack scrolls, so filters and search are always in reach.
  - Content blurs through it.
- **The two switches** (List | Rack, and Status | Type | Class) are liquid glass tab bars with a refracting rim where the browser can draw it (Chromium), and the same frosted rim elsewhere.
- **The Inspector** keeps its glass panel. Its header gets the bin tag.
- **The cover photo** in the Inspector gets a lens: hover or press to magnify, so the manager can read a printed cover without opening it.
- **At most four glass surfaces on screen at once:** the app header, the toolbar, the Inspector, and the peek card. Never on bays, shelves, rows or page backgrounds.

### List polish (unslop, light)

- **The top band** drops the shelf strip in both views. The Rack is now the visual shelf, so the to-do strip takes the full band.
- **Counting:** "Count these" goes; the header button and the row action stay.
- **An uncounted row** says "Not counted" once, with "? / left" next to it.
- **Row titles and verdicts** go to `font-medium`. Hierarchy comes from size and colour.
- **Spacing:** rows go to `py-4` and `gap-3` or `gap-4`; headings go to `text-xs`.
- **Filter pill counts of 0** are muted.

### Speed

- **The view and grouping** are remembered in cookies and read on the server. The first paint is already the right view: no List-then-Rack flash and no layout jump.
- **The loading skeleton** matches the remembered view (rack frame or list rows).
- **Cover images:**
  - fixed width and height, so nothing shifts when they load;
  - `loading="lazy"` and `decoding="async"` below the first screen.
- **Shelves below the fold** use `content-visibility: auto` with a reserved height.
- **Switching** view or grouping runs in a transition. Search uses a deferred value, so typing never waits for the rack.
- **Bays are memoised.** A count change re-renders one bay, not the rack.
- **Blur is limited:** backdrop blur only on the four glass surfaces; refraction filters only on the two small switches.
- **Budgets,** measured with 4× CPU slowdown on 70 booklets:
  - INP under 200 ms for switching and selecting;
  - no long task over 50 ms;
  - CLS 0 on load and on switching;
  - shelves scroll sideways at 60 fps.

## Non-goals

- No 3D perspective, and no drag and drop between shelves.
- No changes to count mode, hand-out, print jobs or the Inspector's content. Phase 2 adds one field.
- Phase 1 has no database changes and no server action changes.
- No redesign of the other three tabs.

## Anti-goals

- A rack that looks empty or broken with 1 to 3 booklets, or unreadable with 40 or more.
- Decoration that hides the numbers: every bay's count and verdict colour stay readable without hovering.
- Glass everywhere. Glass is for what floats; content stays solid.
- Motion that janks on a phone or ignores Reduce motion or Reduce transparency.
- Texture that shouts: grain and steel stay faint enough that covers and bin tags are still what the eye goes to.

## Constraints

- **Same rules as the class desk redesign:**
  - Motion uses transform and opacity; stack layers animate by `scaleY` from the bottom.
  - Tokens come from `lib/motion.ts`.
  - Reduce motion is respected through the app-wide `MotionRoot`.
  - No `transition-all`, `hover:scale`, bold weights or italic.
  - Sentence case.
  - The unslop scan test covers every new folder.
- **Glass:**
  - The existing glass utilities in `app/globals.css` (`glass-bar`, `glass-panel`, `glass-pill`) are the material.
  - The refracting rim is a progressive enhancement.
  - `prefers-reduced-transparency` and browsers without backdrop blur get solid surfaces with the same text.
- **Textures** are CSS only:
  - neutral OKLCH tones and faint `repeating-linear-gradient` lines;
  - no images, no hue gradients, no glows;
  - the rack posts are neutral steel, not a coloured accent strip.
- **New components:**
  - Each comes in as source code in the project, the way the earlier redesign added shadcn, animate-ui, Aceternity and React Bits parts.
  - Licences are checked before adding.
  - A part whose licence is unclear (liqui) is not copied in. The same rim is drawn with our own SVG filter instead.
- **Stagger:** caps at 12 bays. More than 60 bays on screen skip the settle animation.
- **Phones:** works from 390px wide. Each shelf scrolls sideways on its own with scroll snap, with about 3 bays visible.

## Approaches

1. **List | Rack switch on the Stock tab, under a sticky glass toolbar (picked).**
   - The rack replaces the list below the toolbar when chosen.
   - Reuses the filters, search, Inspector and selection.
2. **Grow the existing shelf strip into the rack.**
   - Keeps one view.
   - But the strip lives in a 2/3 card next to the to-dos, too small for several shelves.
3. **A separate Rack tab.**
   - Clear.
   - But it splits filters and selection across two tabs.

## Decided

- Approach 1.
- Rack ideas merged in from the Gemini plan (`tute_rack_view_plan.md`), at the user's call:
  - 12-layer stacks by copy count;
  - rack posts, and laminate or steel shelves;
  - Status | Type | Class grouping;
  - 2D arrow keys;
  - the hover peek card;
  - the at-press ghost stack;
  - the Speed Post band;
  - shelf totals;
  - the optional Phase 2 shelf places.
- At the user's call: Apple-like liquid glass on the floating chrome, using new parts from shadcn, animate-ui, Aceternity, React Bits and the liquid glass gallery:
  - **animate-ui:** Sliding number (bin tags, shelf totals) and Tooltip (the peek card).
  - **Aceternity:** Lens (the Inspector's cover).
  - **React Bits:** Glare hover (the cover's paper glare; already in `components/reactbits`).
  - **shadcn:** Toggle group under the glass tab bar (keyboard and screen readers), plus Skeleton for the rack skeleton.
  - **The liquid glass gallery** (liquidglassdesign.com/ui):
    - It is a gallery of designs, not code.
    - Its tab-bar look (bright rim, refraction at the edge, soft inner shadow) is what the glass tab bar copies.
    - Its linked library, liqui (liqui.design), draws that rim with one cached SVG displacement filter and has no stated licence. We use the same technique in our own code; liqui is not copied in.
- **Gemini's three open questions, answered:**
  - List stays the default view. My call: the list is faster for bulk work, and the choice is remembered.
  - Grouping is automatic in Phase 1, with shelf places in Phase 2.
  - The style is the richer rack the user picked.
- **My calls:**
  - Cookies instead of localStorage, so the server paints the right view first.
  - The band's shelf strip goes in both views.
  - "Count these" goes.
- **Kept from our plan:** shelves rise in and bays settle. Stack layers grow; the cover does not stretch.
- **Cookies:**
  - `tute-stock-view`: `"list"` or `"rack"`.
  - `tute-rack-group`: `"status"`, `"type"` or `"class"`, plus `"place"` once Phase 2 ships.
  - Both use path `/admin/tutes`, one year, `SameSite=Lax`.

## Left to the builder

- Exact layer offsets, grain spacing, rim strength and shadow values, within the tokens.
- `COPIES_PER_LAYER` starts at 25. Adjust it after seeing real counts, if most stacks sit at 1 or 12.
- Shelf label styling, following the list's group headings.
