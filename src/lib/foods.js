// What a food "is", for pictures (3D model + emoji) and for the fertilizer guide.
// Based on the export's category and item description.
import { methodFor } from '../fertilizer-data.js';

/** 3D model kinds drawn by src/three/models.js */
export const KINDS = ['apple', 'banana', 'orange', 'carrot', 'cabbage', 'potato', 'bread', 'milk', 'cheese', 'egg', 'yogurt', 'meat', 'fish', 'meal', 'can', 'box', 'bottle', 'jar', 'bag'];

const RULES = [
  [/banana/i, 'banana', '🍌'], [/apple/i, 'apple', '🍎'], [/orange/i, 'orange', '🍊'], [/berr/i, 'apple', '🫐'],
  [/cabbage|salad|lettuce/i, 'cabbage', '🥬'], [/potato|onion/i, 'potato', '🥔'], [/produce|veg/i, 'carrot', '🥕'],
  [/bread|pastry|tortilla/i, 'bread', '🍞'], [/egg/i, 'egg', '🥚'], [/milk/i, 'milk', '🥛'], [/cheese/i, 'cheese', '🧀'],
  [/yogurt/i, 'yogurt', '🥣'], [/fish|tuna/i, 'fish', '🐟'], [/beef|pork|chix|chicken|turkey|protein|meat/i, 'meat', '🍗'],
  [/meal|sandwich|deli/i, 'meal', '🍱'], [/can\b|cnd|canned|soup/i, 'can', '🥫'], [/juice|water|oil/i, 'bottle', '🧃'],
  [/peanut butter/i, 'jar', '🥜'], [/rice|beans|flour|oats|pasta|spaghetti/i, 'bag', '🌾'], [/cereal|mac/i, 'box', '🥣'],
];
const BY_CATEGORY = {
  Produce: ['carrot', '🥕'], Dairy: ['milk', '🥛'], Bakery: ['bread', '🍞'], 'Meat / protein': ['meat', '🍗'],
  'Deli / prepared': ['meal', '🍱'], 'Frozen prepared': ['meal', '🍱'], 'Dry grocery': ['can', '🥫'], Beverages: ['bottle', '🧃'],
};

export function foodKind(food) {
  const text = `${food.raw || food.name || ''}`;
  if (/canned|\bcan\b/i.test(text)) return { kind: 'can', emoji: /fruit/i.test(text) ? '🍑' : '🥫' };
  for (const [re, kind, emoji] of RULES) if (re.test(text)) return { kind, emoji };
  const [kind, emoji] = BY_CATEGORY[food.category] || ['box', '📦'];
  return { kind, emoji };
}

/** Fertilizer method for a food that can't be eaten, using the guide's categories. */
export function fertilizerFor(food) {
  const t = `${food.raw || food.name || ''}`;
  let category = 'dry';
  if (/egg/i.test(t)) category = 'eggs';
  else if (food.category === 'Meat / protein') category = 'meat';
  else if (food.category === 'Dairy') category = 'dairy';
  else if (/Deli|Frozen prepared/.test(food.category)) category = 'prepared';
  else if (food.category === 'Produce') category = /apple|banana|orange|berr/i.test(t) ? 'fruit' : 'vegetables';
  else if (food.category === 'Bakery') category = 'bakery';
  else if (/can/i.test(t)) category = 'canned';
  return methodFor({ name: food.name || t, category });
}

export const STORAGE_ICON = { Dry: '📦', Refrigerated: '❄️', Frozen: '🧊' };
