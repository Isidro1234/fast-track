// Glue for the food bank console: raw CSV texts → foods, partners, locations, travel times, plans.
import { parseCSV, detectKind, inferAsOf, normalizeFoods, normalizePartners } from './exports.js';
import { locatePartners, FOOD_BANK } from './places.js';
import { planAll } from './recommend.js';
import { config } from '../config.js';

/** Read dropped files. Returns { kind → {name, rows} } plus a list of files that weren't recognised. */
export async function readExportFiles(files) {
  const found = {}, unknown = [];
  for (const f of files) {
    const text = typeof f.text === 'function' ? await f.text() : f.content;
    const rows = parseCSV(text);
    const kind = detectKind(rows);
    if (kind) found[kind] = { name: f.name, rows, text };
    else unknown.push(f.name);
  }
  return { found, unknown };
}

export const READY_KINDS = ['inventory', 'partners', 'calendar'];
export const isReady = (exp) => READY_KINDS.every((k) => exp[k]);

/**
 * @param exp     { inventory, partners, calendar } each {rows}
 * @param deps    { routesFrom, geocode } injected so this stays testable
 */
export async function buildModel(exp, { routesFrom, geocode, asOf: asOfOverride } = {}) {
  const asOf = asOfOverride || inferAsOf(exp.inventory.rows, exp.calendar.rows);
  const foods = normalizeFoods(exp.inventory.rows, asOf);
  const partners = normalizePartners(exp.partners.rows, exp.calendar.rows, asOf);
  const coords = await locatePartners(partners, geocode ? (zip) => geocode(`${zip}, Texas, USA`) : null);
  const dests = partners.map((p) => ({ id: p.id, ...coords[p.id] }));
  const routes = routesFrom ? await routesFrom(FOOD_BANK, dests) : {};
  const plans = planAll(foods, partners, routes, asOf, {
    dispatchHour: config.dispatchHour, lbsPerHousehold: config.lbsPerHousehold, nearbyKm: config.nearbyKm,
  });
  const nonFood = exp.inventory.rows.filter((r) => r.est_days_left === '').length;
  return { asOf, foods, partners, coords, routes, plans, nonFood };
}
