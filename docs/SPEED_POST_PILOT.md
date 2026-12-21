# Speed Post · Supervised Pilot Playbook

Use this checklist to run the first supervised Speed Post pilot on **one batch and one class card** before enabling `post_pilot` across all batches.

## 1. Pre-flight (before turning on the pilot)

- Confirm all 8 migrations (`20270129000108_post_cards.sql` through `20270205000115_post_speed.sql`) ran cleanly in Supabase.
- Confirm automated checks pass:
  - `npm test` (including `tests/unit/post-rehearsal.test.ts` reconciling `[194, 193, 195, 18, 408, 18, 15, 13]`)
  - `npm run test:db` against an isolated database (including `tests/db/post-rehearsal.test.ts`: one item change makes a new group, a hold is left out of the round and goes in the top-up)
  - `npm run typecheck`, `npm run lint`, and `npm run build`
- On **Members**, give one coordinator Speed Post edit access, and one separate member only the **Speed Post packing** job (and, if a different person labels, another only **Speed Post labels and tracking**). These jobs are off by default, even for admins. Confirm two-step login is set up for each of them.
- Find the batch's ID, then enable the pilot flag for **that one batch only** in the SQL Editor:
  ```sql
  select id, name from public.batches order by sort_order, name;
  update public.batches set post_pilot = true where id = '<batch id>';
  ```

## 2. Printer calibration (once per printer)

1. Open `/admin/post` → **Labels** tab (or `/admin/post/[round]/print`).
2. Click **Print test sheet**.
3. Verify browser print settings match the pre-print banner:
   - **Scale:** `100%` (not *Fit to printable area*)
   - **Orientation:** `Landscape`
   - **Margins:** `None`
   - **Headers & footers:** `Off`
4. Measure the printed **50 mm calibration bar** with a physical ruler and verify cut lines align across the 4 × 4 grid. Check that Sinhala/Tamil sample lines render cleanly without clipping.

## 3. Supervised single-card rehearsal

1. **Prepare post (`/admin/post`)**:
   - Upload one real card CSV/XLSX. Verify the diff summary before replacing.
   - Review warnings/errors and use **Confirm N clean addresses**.
   - Confirm standard tutes and any new-student extras (`-N`) or specials. Try **Add one-off parcel** on the Specials tab once, then remove it again.
   - Verify the **Packing preview** tray counts, pick list, stock availability, and `shared-specials` sheet count.
   - Slide **Release to packing** and verify Tute stock reservations match the pick list exactly.
2. **Assign staff & verify privacy**:
   - Open the released round (`/admin/post/[round]`) → **Staff** → assign the packing member to **Packing**.
   - Have the packing member open `/admin/post`: verify they see **Your rounds** with only the round assigned to them, and inside it only trays, books, rack locations and bulk counts (no student names, addresses, phones or labels).
   - Unassign them, then have them refresh: the round must disappear and open no more.
3. **Bulk pack, label, track & recover**:
   - Print the **Store-room pick list** and tray slips.
   - Pack the tray using `+10`, `+25`, `All remaining` and explicit **Save N packed**.
   - Rehearse one **offline/reconnect retry** (confirm duplicate retry counts once) and one **Undo last N** before labels are applied.
   - Print matching labels (`Print Tray A`), confirm **Sheets printed**, apply in order, and confirm **Mark N applied**.
   - Rehearse one **jam/reprint** with a reason and one **address correction** (confirm old label invalidates and blocks handover until reprinted and re-applied).
   - Scan/enter tracking numbers using both sequential advance and **Tray-Slot jump** (`A-042` / `42`).
   - Complete **Hand over** via `SlideToConfirm` and verify reserved stock converts to `post_out` exactly once.

## 4. Device performance & error log (no personal data)

Already measured on made-up data (5,000 rows on one card, local test database, after migration 115):
Prepare post overview 0.09 s, draft preview 0.07 s, rows page 0.02 s, draft labels 0.09 s,
replacing a file 0.04 s, release 0.2 s, packing summary 0.01 s, round labels 0.03 s.
A 1,050-parcel round in the production build: no sideways scroll at 390, 768 or 1440 px, layout shift 0,
clicks 24 to 72 ms, 16 px inputs on phones. Supabase adds network time, so record the real figures below.

Record measurements from the production build before expanding beyond the pilot batch:

| Metric | Target | Desktop (1440 px) | Tablet (768 px) | Phone (390 px) |
|---|---|---|---|---|
| Warm summary load (5,000 rows) | ≤ 2.0 s | | | |
| Local input feedback | ≤ 100 ms | | | |
| Interaction latency (p75) | ≤ 200 ms | | | |
| Cumulative Layout Shift (CLS) | ≤ 0.1 | | | |
| Sideways page overflow | None | | | |
| Real print time (15 sheets) | Record | | | |

| Operational check | Target | Observed |
|---|---|---|
| Preparation time | Record | |
| Bulk packing time | Record | |
| Label reprints | Record | |
| Mislabelled parcels | 0 | |
| Stock vs. physical shelf discrepancy | 0 | |

## 5. Pause & rollback protocol

If a physical stack, label count, or stock count does not reconcile:

1. **Stop new releases** immediately — do not rebuild or deduct a live pilot round through the legacy builder.
2. Keep existing open rounds accessible at `/admin/post/[round]` while counting physical stacks and reconciling reservations.
3. To pause the pilot for new drafts on a batch:
   ```sql
   update public.batches set post_pilot = false where id = '<batch id>';
   ```
4. Resume expansion to additional batches only after counts match with zero unresolved discrepancies.
