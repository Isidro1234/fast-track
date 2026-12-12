# FastTrack 🥕
food bank login info:
<p>email:staff@mcfb.org</p>
<p>password:orchard-pantry-5066</p>
Near-date food, routed in time. Built for the Montgomery County Food Bank hackathon brief:
*"route near-date pallets to partners"*.

- **Food bank console** (`/foodbank`, staff sign-in at `/login`):
  - Drop in the warehouse CSV exports. Partner pantries appear on a 3D map.
  - Every food received gets a card with its shelf life.
  - Clicking a food shows the **recommended route**: which pantries can hand it out before it
    expires, the drive time, and spare days.
  - If no pantry can take it in time, the app suggests a same-day offer to pantries near the
    food bank, or a composting/fertilizer method.
  - Clicking a pantry shows what it needs and which foods would last the trip.
  - **Add to Find food** puts a food on the public map at the recommended pantries; **Remove** takes it off.
- **Community page** (`/`, no login): enter a town, ZIP or address and see nearby pantries
  with food to pick up, on a 3D map, with hand-out dates and times.

The brief's rules are built in:
- Nothing writes back to the warehouse system.
- Data comes from exports.
- AI only *recommends*; staff make the food-safety call and the final decision.

## Run it
```bash
npm install
cp .env.example .env.local   # add STAFF_ACCOUNTS + AUTH_SECRET; optional GEMINI_API_KEY
npm run dev                  # http://localhost:3000
npm test
npm run build
```
Without any keys the app still works in development: the demo staff login is
`staff@foodbank.demo` / `fasttrack-demo`, recommendations are rules-only, and the community
snapshot is kept in memory. In production, `STAFF_ACCOUNTS` and `AUTH_SECRET` are required.

## Export formats
The console detects each CSV by its columns:

| Export | Needed | Key columns |
|---|---|---|
| Pallet inventory (`p1_inventory_on_hand.csv`) | yes | item_code, item_description, category, storage, est_days_left, lbs, cases_on_hand, cases_on_open_orders, source |
| Partner pantries (`shared_partners.csv`) | yes | partner_id, label, type, zip, town, has_cooler, has_freezer, families_per_week, can_take_same_day_offer |
| Distribution calendar (`shared_distribution_calendar.csv`) | yes | date, partner_id, start_time, expected_households, cancelled |
| Store pickups (`p1_store_pickups_week.csv`) | optional | pickup_date, store_id, pounds |

To demo locally, put the sample CSVs in `public/sample/` (git-ignored) and open
`/foodbank?sample=1`.

## How the recommendation works
1. **Shelf life:** expiry is the export date plus `est_days_left`. Past-date food goes to a
   staff food-safety review, never to a route.
2. **Storage:** refrigerated food needs a cooler, frozen food a freezer.
3. **Timing:**
   - Trucks leave at 9:00, and the drive time comes from OSRM.
   - A pantry qualifies if its next non-cancelled distribution starts after the food arrives
     and on or before the expiry day.
4. **Capacity:** each distribution takes about 25 lb per expected household. The most urgent
   food is planned first.
5. **Fallbacks:**
   - Same-day offer to pantries within 15 km of the food bank.
   - Compost/fertilizer guidance for whatever can't be eaten in time.
6. **AI (optional):** Gemini re-ranks the rules' candidates and explains why. Its answer is
   validated and the rules are the fallback.

## Stack
- Next.js 16 (App Router, JavaScript), React 19, Three.js, Vitest.
- Free OpenStreetMap services: tiles, Nominatim and OSRM.
- Google Gemini via a server route, with the key kept server-side.
- Optional Supabase for the published snapshot.

See `CLAUDE.md` for the architecture and the rules contributors should keep.
