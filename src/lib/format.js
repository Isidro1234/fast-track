// Small display helpers shared by both pages.
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(+d) ? iso : `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
export function fmtTime(hhmm) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}
export function fmtMin(min) {
  if (min == null) return '–';
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}
export const fmtLbs = (lbs) => `${Math.round(lbs).toLocaleString('en-US')} lb`;

export function fmtDaysLeft(d) {
  if (d < 0) return `${-d} day${d === -1 ? '' : 's'} past date`;
  if (d === 0) return 'Expires today';
  if (d === 1) return '1 day left';
  return `${d} days left`;
}
/** Freshness band for colours: fresh (7+), soon (3–6), urgent (0–2), past (<0) */
export const band = (d) => (d < 0 ? 'past' : d <= 2 ? 'urgent' : d <= 6 ? 'soon' : 'fresh');

export const ACTION_LABEL = {
  route: 'Route to partners', 'route+nearby': 'Route + same-day nearby', nearby: 'Same-day nearby',
  partial: 'Partly placed', 'partial+fertilizer': 'Partly placed · compost rest', fertilizer: 'Compost / fertilizer',
  review: 'Food-safety review', hold: 'Not urgent · keep',
};
export const STATUS_LABEL = { ok: 'Arrives in time', tight: 'Last-day hand-out', expires: 'Expires first', 'no-storage': 'Can’t store it', expired: 'Past date' };
