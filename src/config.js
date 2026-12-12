// Public (browser-visible) configuration, read from NEXT_PUBLIC_* environment variables.
// Next.js inlines these at build time, so they must be referenced literally (process.env.NEXT_PUBLIC_X).
// Secrets (GEMINI_API_KEY, PUBLISH_TOKEN, SUPABASE_SERVICE_ROLE_KEY) are NOT here: server only.

const num = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };

export const config = {
  appName: process.env.NEXT_PUBLIC_APP_NAME || 'FastTrack',
  foodBankName: process.env.NEXT_PUBLIC_FOODBANK_NAME || 'Montgomery County Food Bank',
  foodBankLat: num(process.env.NEXT_PUBLIC_FOODBANK_LAT, 30.207),
  foodBankLng: num(process.env.NEXT_PUBLIC_FOODBANK_LNG, -95.443),
  /** Hour trucks leave the dock on the export day (24h clock). */
  dispatchHour: num(process.env.NEXT_PUBLIC_DISPATCH_HOUR, 9),
  /** Pounds of near-date food one household can realistically take at a distribution. */
  lbsPerHousehold: num(process.env.NEXT_PUBLIC_LBS_PER_HOUSEHOLD, 25),
  /** "Close to the food bank" radius for same-day donations, in km. */
  nearbyKm: num(process.env.NEXT_PUBLIC_NEARBY_KM, 15),
  tileUrl: process.env.NEXT_PUBLIC_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  osrmUrl: process.env.NEXT_PUBLIC_OSRM_URL || 'https://router.project-osrm.org',
  nominatimUrl: process.env.NEXT_PUBLIC_NOMINATIM_URL || 'https://nominatim.openstreetmap.org',
};
