# CLAUDE.md

Guidance for Claude Code (and humans) working in this repo. Also read `AGENTS.md`: this is
Next.js 16, so check `node_modules/next/dist/docs/` before using a Next API you're unsure of.

## What this app is
**FastTrack** helps a food bank (built for Montgomery County Food Bank, Conroe TX) get
**near-date food** to partner pantries before it expires. It has two halves:

1. **Food bank console** (`/foodbank`, **staff login required** via `/login`): staff drop in the warehouse **CSV exports**.
   - The app reads:
     - the food received (pallet inventory with shelf life)
     - the partner pantries
     - their distribution calendar
   - It places the pantries on a **3D map**, measures the drive from the food bank, and
     **recommends** where each food should go.
   - **Food cards** list what was received. Clicking one shows:
     - the recommended route, with an AI ranking via Gemini when configured
     - if no pantry can hand it out in time, a same-day offer to pantries near the food bank
     - or, as a last resort, a **fertilizer/compost** method
   - Clicking a **pantry** on the map shows:
     - what it needs (households at its next distribution, storage)
     - how long the drive is
     - whether each near-date food would expire before it's handed out
   - **Add to Find food** (button in the food's detail panel) confirms that route and puts the food on the
     public map at those pantries. The public snapshot is re-published automatically whenever staff add
     or remove a food. **Remove** takes it off again.
2. **Community page** (`/`, public, no login): anyone enters a town/ZIP/address (or uses their
   location) and sees a warm 3D map plus a list of nearby pantries with food to pick up,
   showing the next hand-out date and time and the foods available.

The brief's constraints are product rules:
- Nothing writes back into the warehouse system (Primarius).
- Data arrives as exports, not live.
- Food-safety calls and the final "where does it go" stay with staff.

## Commands
```bash
npm install
npm run dev        # http://localhost:3000  (/foodbank?sample=1 auto-loads sample exports if present)
                   # dev without STAFF_ACCOUNTS: demo login staff@foodbank.demo / fasttrack-demo
npm test           # Vitest unit tests (jsdom)
npm run build      # production build; run before saying a change is done
npm start          # serve the production build
```
Node is a portable install at `C:\Users\houccstudent\tools\node-v26.15.0-win-x64` (on the user PATH).
If `node` isn't found in a shell, prepend that folder to `PATH`.

## Export formats (detected by their columns, see `EXPORT_KINDS` in `src/lib/exports.js`)
| Export | File | Used for |
|---|---|---|
| inventory | `p1_inventory_on_hand.csv` | foods: item, category, storage, `est_days_left`, lbs, cases on open orders, TEFAP source |
| partners | `shared_partners.csv` | pantries: ZIP/town, cooler/freezer, families/week, same-day offers yes/call first/no |
| calendar | `shared_distribution_calendar.csv` | upcoming distributions: date, start time, expected households, cancelled |
| pickups (optional) | `p1_store_pickups_week.csv` | recognised, shown as loaded; not used in routing yet |

Details that matter:
- `est_days_left` counts from the snapshot date `asOf`, inferred by `inferAsOf`: the latest
  `received_date`, or the first calendar day if that's later.
- A blank `est_days_left` means non-food, which is set aside.
- Foods are grouped by item code **and** expiry day.
- Partners only have ZIP codes, so markers sit at approximate ZIP centres
  (`ZIP_CENTERS` in `src/lib/places.js`) with a deterministic jitter.
- Unknown ZIPs fall back to Nominatim.
- Sample CSVs live in `public/sample/`. They're **git-ignored** (hackathon data); the
  "Load sample exports" button only appears when they exist.

## Architecture
- **Next.js 16 App Router, JavaScript only, no Tailwind.** Styling: `app/globals.css`
  (one palette; `.theme-warm` community, `.theme-dark` console).
- **Pages are client components:** `app/Community.jsx` and `app/foodbank/Console.jsx`, with
  shared `app/components/` (`Header`, `Map3D`, `FoodThumb`).
- **Pure domain logic in `src/lib/` (unit-tested, no DOM, no network):**
  - `exports.js`: CSV parser, export detection, normalisation, date helpers
  - `places.js`: food bank location, ZIP centres, jitter, `locatePartners`
  - `foods.js`: food → 3D model kind/emoji, and food → fertilizer method (`src/fertilizer-data.js`)
  - `recommend.js`: the engine.
    - `assess` (one food × one pantry → `ok` / `tight` / `expires` / `no-storage` / `expired`)
    - `planAll` (all foods, most urgent first, shared capacity), `partnerOutlook`,
      `communitySnapshot`
  - `ai.js`: Gemini prompt, `parseAiReply` validation, `aiRank` (→ null on any failure)
  - `pipeline.js`: CSV texts → model. Network deps are injected, so it's testable.
  - `format.js`: display helpers
- **Network:** `src/geo.js`:
  - Nominatim geocoding (1 req/s queue + cache)
  - OSRM table routing (batched)
  - haversine fallback
- **3D:** `src/three/scene.js` (Three.js map: OSM tiles on the ground, Web Mercator ~1 unit = 1 km,
  OrbitControls, pick/hover, animated route arcs) and `src/three/models.js`.
  - `models.js` holds the procedural low-poly food bank, pantry houses, foods and person, plus
    `foodThumbnail()` for card images.
  - Load both with dynamic `import()` only (browser).
  - Always `dispose()` on unmount.
  - Model geometries/materials are shared caches: never dispose them per scene.
- **Auth:** `src/server/auth.js`.
  - Staff accounts come from `STAFF_ACCOUNTS`.
  - The session is an HMAC-signed `ft_session` cookie (HttpOnly, SameSite=Lax, 12 h) signed with `AUTH_SECRET`.
  - Login is rate-limited per IP.
  - `app/foodbank/page.js` and `app/login/page.js` check the session on the **server**
    (`await cookies()`) and `redirect()`.
  - `/api/gemini` and `POST /api/snapshot` return 401 without a session.
  - The demo account only exists when `NODE_ENV !== 'production'` and `STAFF_ACCOUNTS` is empty.
  - Production refuses to sign sessions without `AUTH_SECRET`.
- **Server (`src/server/*`, never import from browser code):**
  - `gemini.js`: `proxyGemini`, `originAllowed`
  - `snapshot.js`: sanitise/read/write the community snapshot (memory, or Supabase REST if configured)
  - Routes: `app/api/gemini/route.js`, `app/api/snapshot/route.js`, `app/api/auth/{login,logout}/route.js`

## Recommendation rules (keep tests in sync when changing)
- **Food safety:**
  - Past-date food is never routed. It goes to `review` (staff check, then compost method).
  - Refrigerated food needs a cooler; Frozen needs a freezer.
- **Timing:** trucks leave at `dispatchHour` on `asOf`. A pantry qualifies if it has a non-cancelled
  distribution starting after arrival and on/before the expiry day. Last day = `tight`.
- **Who gets food first:** foods are planned most urgent first.
  - Capacity is `households × lbsPerHousehold` per distribution.
  - Each food goes to at most `maxPartners` pantries.
  - Food with ≤2 days left skips partners whose `can_take_same_day_offer` is `no`.
  - Only food within `horizonDays` (14) is routed; longer-life food is `hold`.
- **Fallbacks:**
  - Food with ≤2 days left goes as a same-day offer to pantries within `nearbyKm` of the
    food bank (`yes` / `call first`).
  - Food with ≤1 day left: compost whatever is still unplaced, using a fertilizer method.
- **Cautions:** flag TEFAP food (eligibility rules), estimated shelf life and unsorted pallets.
- **AI:** AI only re-ranks candidates the rules produced. `parseAiReply` drops IDs that weren't
  sent, and any failure falls back to the rules. Never block the UI on AI.

## Environment variables
All are documented in `.env.example`; local values go in `.env.local` (git-ignored).
- **Server-only:** `GEMINI_API_KEY`, `GEMINI_MODEL`, `ALLOWED_ORIGIN`, `STAFF_ACCOUNTS`, `AUTH_SECRET`, `SUPABASE_URL`,
  `SUPABASE_SERVICE_ROLE_KEY`. Read only in `app/api/*` / `src/server/*`.
- **Public:** `NEXT_PUBLIC_*`, read **only** through `src/config.js`. Reference
  `process.env.NEXT_PUBLIC_X` literally there, because Next inlines them at build time.
- **Never** put a secret in a `NEXT_PUBLIC_` variable. Never commit `.env.local` or `public/sample/`.

## Rules that matter
- **Staff make the final decision.** Recommendations are only shown. A food reaches the public map
  only when signed-in staff press **Add to Find food**.
- **Console layout:** a header, a toolbar (exports + KPI cards), then a grid body
  (food list | map | details). Panels never float over each other. Keep new UI inside that grid.
- **Community page shows only public, aggregated info:** pantry name/type/town, approximate location,
  next hand-out, food names and "good until" dates. No pounds, inventory or internal notes.
  `sanitizeSnapshot` enforces this server-side.
- **Privacy:** the visitor's location stays in the browser; only typed text goes to Nominatim.
- **Respect free-service limits:** keep the Nominatim throttle and caching, batch OSRM, and keep the
  OpenStreetMap attribution on the maps.
- **Accessibility:**
  - Everything on the map is also in the side lists and panels.
  - Use real buttons and links.
  - Respect `prefers-reduced-motion`.

## Testing
- Unit tests live in `tests/*.test.js` (Vitest + jsdom). Mock `fetch` (pass `fetchImpl` or use
  `vi.spyOn(globalThis, 'fetch')`); tests never hit real network services.
- `geo.js` has module state: use `localStorage.clear()`, `vi.resetModules()` and a fresh `import()`.
- Add or adjust tests with every logic change in `src/lib` or `src/server`.
- **UI smoke test:**
  1. Run `npm run build && npx next start -p 3010`.
  2. Open `/foodbank?sample=1` in headless Edge (`--enable-unsafe-swiftshader --use-angle=swiftshader`
     for WebGL).

## Known limitations (don't "fix" by accident)
- Pantry locations are ZIP-level approximations.
- The in-memory snapshot resets on server restart unless Supabase is configured.
- Which foods are on Find food is remembered in the staff browser's localStorage (`fasttrack_shared_v3`).
- Staff accounts live in an env var (fine for a pilot). Use a real identity provider for wider rollout.
- Public OSRM/Nominatim/OSM tiles are for light use only.
