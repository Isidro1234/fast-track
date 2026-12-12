// AI second opinion for one food's route, via the server proxy /api/gemini.
// The rules engine (recommend.js) always produces a plan first; AI may re-rank the
// candidate partners and explain why. Its output is validated: only partner IDs we
// sent are accepted. On any failure the rules plan is used. Staff still confirm.

export function buildPrompt(food, plan, partnersById) {
  const cands = plan.candidates.slice(0, 8).map((c) => ({
    id: c.partnerId, name: partnersById[c.partnerId]?.name, type: partnersById[c.partnerId]?.type,
    drive_min: c.travelMin, km: c.km, hands_out: `${c.distribution.date} ${c.distribution.start}`,
    households: c.distribution.households, days_spare_before_expiry: c.marginDays,
    same_day_offers: partnersById[c.partnerId]?.sameDay || 'unknown',
  }));
  return [
    'You help a food bank decide where near-date food should go. Staff make the final decision.',
    'Choose up to 4 partner pantries from the candidates, best first. Prefer partners that hand food out soonest with spare days before expiry, short drives and more households.',
    'If no candidate is suitable, return an empty list and say whether to offer it same-day to pantries near the food bank or compost it as fertilizer.',
    'Reply only with JSON: {"partnerIds": string[], "reason": string (max 2 sentences)}.',
    `Food: ${JSON.stringify({ name: food.name, category: food.category, storage: food.storage, lbs: food.lbs, days_left: food.daysLeft, expires_on: food.expiresOn, tefap: food.tefap })}`,
    `Candidates: ${JSON.stringify(cands)}`,
  ].join('\n');
}

/** Parse and validate the model's reply. Returns null if unusable. */
export function parseAiReply(text, allowedIds) {
  let j;
  try { j = JSON.parse(String(text).replace(/^```(?:json)?|```$/gm, '').trim()); } catch { return null; }
  if (!j || !Array.isArray(j.partnerIds)) return null;
  const allowed = new Set(allowedIds);
  const ids = [...new Set(j.partnerIds.filter((id) => typeof id === 'string' && allowed.has(id)))].slice(0, 4);
  if (j.partnerIds.length && !ids.length) return null; // invented every ID
  return { partnerIds: ids, reason: typeof j.reason === 'string' ? j.reason.slice(0, 400) : '' };
}

/**
 * Ask the AI to rank candidates for one food.
 * @returns {Promise<{partnerIds:string[], reason:string, source:'ai'}|null>}
 */
export async function aiRank(food, plan, partnersById, fetchImpl = globalThis.fetch) {
  if (!plan.candidates.length) return null;
  try {
    const res = await fetchImpl('/api/gemini', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: buildPrompt(food, plan, partnersById), json: true }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const parsed = parseAiReply(data.text, plan.candidates.map((c) => c.partnerId));
    return parsed ? { ...parsed, source: 'ai' } : null;
  } catch {
    return null;
  }
}
