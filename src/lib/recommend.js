// The recommendation engine (pure, no network). It answers, for every food the bank has:
// "which partner pantries can hand this out before it expires, and if none can, what then?"
//
// Inputs come from src/lib/exports.js (foods, partners with upcoming distributions) plus
// road travel times from the food bank (src/geo.js routesFrom). Everything is a
// RECOMMENDATION: staff confirm each route in the UI.
import { addDays, diffDays } from './exports.js';
import { fertilizerFor } from './foods.js';
import { fmtDate, fmtTime } from './format.js';

export const DEFAULTS = { dispatchHour: 9, lbsPerHousehold: 25, nearbyKm: 15, maxPartners: 6, minChunkLbs: 40, horizonDays: 14 };

const pad = (n) => String(n).padStart(2, '0');
/** Minutes since asOf midnight → { date, time } */
export function clock(asOf, minutes) {
  const days = Math.floor(minutes / 1440), m = minutes - days * 1440;
  return { date: addDays(asOf, days), time: `${pad(Math.floor(m / 60))}:${pad(Math.round(m % 60))}` };
}
const minutesAt = (asOf, date, time = '00:00') => {
  const [h, m] = time.split(':').map(Number);
  return diffDays(date, asOf) * 1440 + (h || 0) * 60 + (m || 0);
};

/** Can this partner store this food? */
export function storageOk(food, partner) {
  if (food.storage === 'Refrigerated') return partner.cooler;
  if (food.storage === 'Frozen') return partner.freezer;
  return true;
}
const storageWhy = (food) => (food.storage === 'Frozen' ? 'no freezer' : 'no cooler');

/**
 * How a food would fare at one partner.
 * status: ok | tight | expires (no distribution before it expires) | no-storage | expired
 */
export function assess(food, partner, route, asOf, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const travelMin = route?.min ?? null;
  const arriveAt = o.dispatchHour * 60 + (travelMin ?? 30);
  const arrival = clock(asOf, arriveAt);
  const base = { partnerId: partner.id, travelMin, km: route?.km ?? null, arrival, expiresOn: food.expiresOn };
  if (food.daysLeft < 0) return { ...base, status: 'expired', note: 'Past its date. Food-safety review first.' };
  if (!storageOk(food, partner)) return { ...base, status: 'no-storage', note: `Needs ${food.storage.toLowerCase()} storage (${storageWhy(food)}).` };
  if (arrival.date > food.expiresOn) return { ...base, status: 'expires', note: 'Would expire before it arrives.' };
  const dist = partner.upcoming.find((d) => minutesAt(asOf, d.date, d.start) >= arriveAt && d.date <= food.expiresOn);
  if (!dist) {
    const next = partner.upcoming.find((d) => minutesAt(asOf, d.date, d.start) >= arriveAt);
    return { ...base, status: 'expires', next: next || null, note: next ? `Next distribution ${fmtDate(next.date)} is after it expires (${fmtDate(food.expiresOn)}).` : 'No distribution scheduled in the calendar.' };
  }
  const marginDays = diffDays(food.expiresOn, dist.date);
  return {
    ...base, status: marginDays >= 1 ? 'ok' : 'tight', distribution: dist, marginDays,
    waitDays: diffDays(dist.date, asOf),
    note: marginDays >= 1 ? `Handed out ${fmtDate(dist.date)} at ${fmtTime(dist.start)}, ${marginDays} day${marginDays === 1 ? '' : 's'} before it expires.` : `Handed out on its last day (${fmtDate(dist.date)} ${fmtTime(dist.start)}).`,
  };
}

/** Higher is better. Sooner hand-out, shorter drive, more households, same-day friendly. */
export function score(a, partner) {
  let s = 100 - a.waitDays * 8 - (a.travelMin ?? 30) * 0.5 + Math.min(a.distribution.households, 120) / 8;
  if (a.status === 'tight') s -= 12;
  if (partner.sameDay === 'yes') s += 5;
  return Math.round(s);
}

/**
 * Plan every food. Urgent foods are planned first so they get first claim on partner capacity.
 * @returns {Record<string, Plan>} keyed by food id
 */
export function planAll(foods, partners, routes, asOf, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const capacity = new Map(); // `${partnerId}|${date}` → lbs left
  const capKey = (pid, d) => `${pid}|${d.date}`;
  const capLeft = (pid, d) => capacity.get(capKey(pid, d)) ?? d.households * o.lbsPerHousehold;
  const byId = Object.fromEntries(partners.map((p) => [p.id, p]));
  const plans = {};

  for (const food of [...foods].sort((a, b) => a.daysLeft - b.daysLeft)) {
    const assessments = partners.map((p) => assess(food, p, routes[p.id], asOf, o));
    const candidates = assessments
      .filter((a) => a.status === 'ok' || a.status === 'tight')
      .filter((a) => food.daysLeft > 2 || byId[a.partnerId].sameDay !== 'no')
      .map((a) => ({ ...a, score: score(a, byId[a.partnerId]) }))
      .sort((x, y) => y.score - x.score);

    const allocations = [];
    let left = food.lbs;
    // Only near-date food is routed now; longer-life food stays on the shelf for normal partner orders.
    if (food.daysLeft >= 0 && food.daysLeft <= o.horizonDays) {
      for (const c of candidates) {
        if (left <= 0 || allocations.length >= o.maxPartners) break;
        const room = capLeft(c.partnerId, c.distribution);
        if (room < o.minChunkLbs) continue;
        const lbs = Math.min(left, room);
        allocations.push({ ...c, lbs, kind: 'distribution' });
        capacity.set(capKey(c.partnerId, c.distribution), room - lbs);
        left -= lbs;
      }
    }

    // Fallback 1: same-day offer to pantries close to the food bank.
    const nearby = [];
    if (left > 0 && food.daysLeft >= 0 && food.daysLeft <= 2) {
      const near = partners
        .filter((p) => storageOk(food, p) && (p.sameDay === 'yes' || p.sameDay === 'call first'))
        .filter((p) => (routes[p.id]?.km ?? Infinity) <= o.nearbyKm && !allocations.some((a) => a.partnerId === p.id))
        .sort((a, b) => routes[a.id].km - routes[b.id].km);
      for (const p of near) {
        if (left <= 0 || nearby.length >= o.maxPartners) break;
        const lbs = Math.min(left, Math.max(o.minChunkLbs * 5, p.familiesPerWeek * o.lbsPerHousehold / 2));
        nearby.push({ partnerId: p.id, lbs: Math.round(lbs), km: routes[p.id].km, travelMin: routes[p.id].min, callFirst: p.sameDay === 'call first', kind: 'same-day', arrival: clock(asOf, o.dispatchHour * 60 + routes[p.id].min) });
        left -= lbs;
      }
      left = Math.max(0, Math.round(left));
    }

    let action;
    if (food.daysLeft < 0) action = 'review';
    else if (left <= 0) action = nearby.length ? (allocations.length ? 'route+nearby' : 'nearby') : 'route';
    else if (food.daysLeft <= 1) action = allocations.length || nearby.length ? 'partial+fertilizer' : 'fertilizer';
    else action = allocations.length || nearby.length ? 'partial' : 'hold';

    const fertilizer = action === 'review' || action.includes('fertilizer') ? fertilizerFor(food) : null;
    plans[food.id] = {
      foodId: food.id, action, allocations, nearby, leftoverLbs: Math.max(0, Math.round(left)),
      candidates: candidates.slice(0, 8), assessments, fertilizer,
      cautions: cautions(food),
      summary: summarize(food, action, allocations, nearby, left, byId),
      source: 'rules',
    };
  }
  return plans;
}

export function cautions(food) {
  const out = [];
  if (food.tefap) out.push('TEFAP/USDA food: only to TEFAP-eligible partners, and it must be recorded under TEFAP rules.');
  if (food.estimated) out.push('Shelf life is the bank’s category estimate, not a label date. Check the product before sending.');
  if (food.daysLeft < 0) out.push('Past its date on record. A staff food-safety check decides whether it can still go out.');
  if (food.category === 'Unsorted') out.push('Unsorted pallet: sort it before routing so the contents are known.');
  return out;
}

function summarize(food, action, allocations, nearby, left, byId) {
  const names = (list) => list.map((a) => byId[a.partnerId]?.name || a.partnerId).join(', ');
  switch (action) {
    case 'review': return 'Past its date. Hold for a food-safety check; if it fails, compost it.';
    case 'route': return `Send to ${names(allocations)} before it expires.`;
    case 'route+nearby': return `Send to ${names(allocations)}, and offer the rest same-day to ${names(nearby)} near the food bank.`;
    case 'nearby': return `No partner distribution before it expires. Offer it same-day to pantries near the food bank: ${names(nearby)}.`;
    case 'partial+fertilizer': return `Only ${food.lbs - Math.round(left)} of ${food.lbs} lb can be placed in time. Compost the rest as fertilizer.`;
    case 'fertilizer': return 'No pantry can hand this out before it expires. Use it for compost/fertilizer.';
    case 'partial': return `${food.lbs - Math.round(left)} lb has a home; keep ${Math.round(left)} lb for upcoming partner orders.`;
    default: return food.daysLeft <= 7
      ? `No scheduled distribution can take it yet (${food.daysLeft} days left). Offer it to partners on the portal; if it’s still here in ${Math.max(1, food.daysLeft - 2)} days, look at same-day offers or compost.`
      : `Not urgent (${food.daysLeft} days left). Keep it on the shelf for regular partner orders.`;
  }
}

/** For the partner panel: what they need and how each food would fare there. */
export function partnerOutlook(partner, foods, plans, route, asOf, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const next = partner.upcoming[0] || null;
  const assigned = [];
  for (const f of foods) {
    const p = plans[f.id];
    const a = p?.allocations.find((x) => x.partnerId === partner.id) || p?.nearby.find((x) => x.partnerId === partner.id);
    if (a) assigned.push({ food: f, lbs: a.lbs, kind: a.kind, date: a.distribution?.date || a.arrival.date });
  }
  const outlook = foods.filter((f) => f.daysLeft >= 0).map((f) => ({ food: f, ...assess(f, partner, route, asOf, o) }));
  const needLbs = next ? next.households * o.lbsPerHousehold : partner.familiesPerWeek * o.lbsPerHousehold;
  const needs = [];
  if (next) needs.push(`${next.households} households expected on ${fmtDate(next.date)} at ${fmtTime(next.start)} (${next.type}).`);
  else needs.push('No distribution on the calendar right now.');
  needs.push(`About ${needLbs.toLocaleString()} lb of food for that distribution.`);
  const can = ['Dry'];
  if (partner.cooler) can.push('Refrigerated');
  if (partner.freezer) can.push('Frozen');
  needs.push(`Can store: ${can.join(', ')}.`);
  return { next, needLbs, needs, assigned, outlook, route };
}

/** Public, aggregated view for the community page: which pantries have food to hand out. */
export function communitySnapshot(foods, partners, plans, coords, asOf, { foodBank } = {}) {
  const byPartner = new Map();
  const foodById = Object.fromEntries(foods.map((f) => [f.id, f]));
  for (const plan of Object.values(plans)) {
    const f = foodById[plan.foodId];
    for (const a of [...plan.allocations, ...plan.nearby]) {
      const list = byPartner.get(a.partnerId) || [];
      list.push({ name: f.name, kind: undefined, category: f.category, raw: f.raw, lbs: a.lbs, until: f.expiresOn, sameDay: a.kind === 'same-day', date: a.distribution?.date || a.arrival.date, start: a.distribution?.start || null });
      byPartner.set(a.partnerId, list);
    }
  }
  const pantries = partners.filter((p) => byPartner.has(p.id) && coords[p.id]).map((p) => {
    const items = byPartner.get(p.id).sort((a, b) => a.until.localeCompare(b.until));
    const next = p.upcoming[0] || null;
    return {
      id: p.id, name: p.name, type: p.type, town: p.town, zip: p.zip, lat: +coords[p.id].lat.toFixed(4), lng: +coords[p.id].lng.toFixed(4),
      next: next ? { date: next.date, start: next.start, type: next.type } : null,
      foods: items.map(({ name, category, raw, until, sameDay, date, start }) => ({ name, category, raw, until, sameDay, date, start })),
    };
  });
  return { asOf, publishedAt: new Date().toISOString(), foodBank: foodBank || null, pantries };
}
