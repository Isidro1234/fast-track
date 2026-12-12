// Parsing and normalising the food bank's CSV exports.
// Formats follow the warehouse exports (see README, "Export formats"):
//   inventory  p1_inventory_on_hand.csv            (pallet_id, item_description, est_days_left, …)
//   partners   shared_partners.csv                  (partner_id, label, zip, has_cooler, …)
//   calendar   shared_distribution_calendar.csv     (date, partner_id, start_time, cancelled, …)
//   pickups    p1_store_pickups_week.csv            (optional, used for context only)

export function parseCSV(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  text = String(text ?? '').replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  if (!rows.length) return [];
  const head = rows.shift().map((h) => h.trim());
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

export const EXPORT_KINDS = {
  inventory: { label: 'Pallet inventory', file: 'p1_inventory_on_hand.csv', required: ['pallet_id', 'item_description', 'est_days_left', 'storage', 'lbs'] },
  partners: { label: 'Partner pantries', file: 'shared_partners.csv', required: ['partner_id', 'label', 'zip', 'has_cooler', 'has_freezer'] },
  calendar: { label: 'Distribution calendar', file: 'shared_distribution_calendar.csv', required: ['date', 'partner_id', 'start_time', 'cancelled'] },
  pickups: { label: 'Store pickups (optional)', file: 'p1_store_pickups_week.csv', required: ['pickup_date', 'store_id', 'pounds'] },
};

/** Work out which export a parsed CSV is, from its columns. */
export function detectKind(rows) {
  const cols = new Set(Object.keys(rows?.[0] || {}));
  return Object.entries(EXPORT_KINDS).find(([, k]) => k.required.every((c) => cols.has(c)))?.[0] || null;
}

const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const yes = (v) => String(v).trim().toLowerCase() === 'yes';
const titleCase = (s) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
  .replace(/\bAsst\b/g, 'Assorted').replace(/\bFrz\b/g, 'Frozen').replace(/\bRte\b/g, 'Ready-to-eat')
  .replace(/\bTefap\b/g, 'TEFAP').replace(/\bChix\b/g, 'Chicken').replace(/\bBlk\b/g, 'Black').replace(/\bGrnd\b/g, 'Ground');
export { titleCase };

const DAY = 864e5;
export const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return toISO(d); };
export const toISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const diffDays = (a, b) => Math.round((new Date(`${a}T00:00:00`) - new Date(`${b}T00:00:00`)) / DAY);

/**
 * The date the inventory snapshot was taken. est_days_left counts from this day.
 * Uses the latest received_date, moved up to the first calendar day if the calendar starts later.
 */
export function inferAsOf(inventory = [], calendar = []) {
  const received = inventory.map((r) => r.received_date).filter(Boolean).sort();
  const cal = calendar.map((r) => r.date).filter(Boolean).sort();
  const last = received.at(-1) || cal[0] || toISO(new Date());
  return cal[0] && cal[0] > last ? cal[0] : last;
}

/**
 * Group food pallets by item into "foods" for the cards. Non-food rows (no est_days_left) are skipped.
 * Available weight subtracts cases already on open orders.
 */
export function normalizeFoods(inventory, asOf) {
  const groups = new Map();
  for (const r of inventory) {
    if (r.est_days_left === '' || r.est_days_left == null) continue;
    const cases = num(r.cases_on_hand), open = num(r.cases_on_open_orders);
    const availLbs = cases > 0 ? Math.max(0, Math.round(num(r.lbs) * (cases - open) / cases)) : 0;
    if (availLbs <= 0) continue;
    const days = Math.round(num(r.est_days_left));
    // one card per item + expiry day, so fresh and past-date pallets of the same item aren't mixed
    const key = `${r.item_code || r.item_description}@${days}`;
    const g = groups.get(key) || {
      id: key, code: r.item_code, name: titleCase(r.item_description), raw: r.item_description,
      category: r.category, storage: r.storage || 'Dry', pallets: [], lbs: 0, daysLeft: Infinity,
      tefap: false, sortedBox: false, estimated: false,
    };
    g.pallets.push({ id: r.pallet_id, location: r.location, lbs: availLbs, daysLeft: days, basis: r.est_basis, sortedOn: r.sorted_on || null, donatedOn: r.donation_date_on_record });
    g.lbs += availLbs;
    if (days < g.daysLeft) { g.daysLeft = days; g.estimated = r.est_basis !== 'label'; }
    if (/TEFAP|USDA/i.test(r.source) || /TEFAP/i.test(r.item_description)) g.tefap = true;
    if (r.sorted_on) g.sortedBox = true;
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, expiresOn: addDays(asOf, g.daysLeft), pallets: g.pallets.sort((a, b) => a.daysLeft - b.daysLeft) }))
    .sort((a, b) => a.daysLeft - b.daysLeft || b.lbs - a.lbs);
}

/** Partners with their upcoming (not cancelled) distributions from the calendar. */
export function normalizePartners(partners, calendar, asOf) {
  const byPartner = new Map();
  for (const d of calendar) {
    if (yes(d.cancelled) || d.date < asOf) continue;
    const list = byPartner.get(d.partner_id) || [];
    list.push({ date: d.date, start: d.start_time || '09:00', type: d.distribution_type || 'Distribution', households: num(d.expected_households), zip: d.zip });
    byPartner.set(d.partner_id, list);
  }
  return partners.map((p) => ({
    id: p.partner_id, name: p.label || p.partner_id, type: p.type || 'Partner', zip: p.zip, town: p.town,
    getsFoodBy: p.gets_food_by || '', familiesPerWeek: num(p.families_per_week),
    cooler: yes(p.has_cooler), freezer: yes(p.has_freezer),
    coldPallets: num(p.cold_storage_pallets), dryPallets: num(p.dry_storage_pallets),
    sameDay: (p.can_take_same_day_offer || '').toLowerCase(), // yes | call first | no | ''
    distributionDays: p.distribution_days || '',
    upcoming: (byPartner.get(p.partner_id) || []).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)),
  }));
}
