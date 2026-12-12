// Content for the waste-to-fertilizer guide (5.7) and the "smart link"
// that suggests a method for an unsalvageable item.

export const GOOD = [
  { emoji: '🥕', name: 'Vegetable peels & scraps', note: 'Nitrogen-rich “greens”. Chop them small so they break down faster.' },
  { emoji: '🍎', name: 'Fruit scraps & cores', note: 'Break down quickly. Bury them in the pile to avoid fruit flies.' },
  { emoji: '🍌', name: 'Banana peels', note: 'Contain potassium. Compost them or make a mild soak.' },
  { emoji: '🥚', name: 'Eggshells', note: 'Slow-release calcium. Rinse, dry and crush them first.' },
  { emoji: '☕', name: 'Coffee grounds & filters', note: 'A “green” despite the colour. Mix them in; don’t lay them on thickly.' },
  { emoji: '🍵', name: 'Tea leaves', note: 'Fine to add. Check that tea bags are plastic-free.' },
  { emoji: '🥬', name: 'Spoiled vegetables', note: 'Mouldy produce is fine in compost, as long as there’s no oil or sauce on it.' },
  { emoji: '🍞', name: 'Stale bread (in moderation)', note: 'Bury small amounts in the centre of the pile. Large amounts attract pests.' },
  { emoji: '📦', name: 'Cardboard & paper', note: 'Carbon-rich “browns” that balance wet food scraps. Tear them up.' },
];

export const AVOID = [
  { emoji: '🥩', name: 'Meat, fish & bones', why: 'They smell, attract rats and flies, and can carry pathogens a home pile won’t get hot enough to kill. Use bokashi or a commercial composter.' },
  { emoji: '🧀', name: 'Dairy', why: 'Milk, cheese and yogurt go rancid and attract pests. Small amounts can go in bokashi.' },
  { emoji: '🍟', name: 'Oily or greasy food', why: 'Oil coats the other materials, blocks air and water, and slows composting right down.' },
  { emoji: '🍝', name: 'Cooked food with sauces', why: 'Salt, fat and meat in sauces cause the same problems as the items above.' },
  { emoji: '🐾', name: 'Pet waste', why: 'It can carry parasites that make people ill. Never use it on food gardens.' },
  { emoji: '🍂', name: 'Diseased plants', why: 'Home piles often don’t get hot enough to kill plant diseases, which then spread back to the garden.' },
];

export const RECIPES = [
  {
    id: 'compost', emoji: '♻️', title: 'Backyard compost',
    summary: 'The all-rounder for fruit, vegetable, bread and paper waste.',
    steps: [
      'Pick a shady spot or bin with drainage, at least 1 m × 1 m if you can.',
      'Start with a layer of browns (dry leaves, shredded cardboard).',
      'Add greens (fruit and vegetable scraps, coffee grounds). Aim for about 2–3 parts browns to 1 part greens by volume.',
      'Keep it as damp as a wrung-out sponge. Add browns if it smells, and water if it’s dry.',
      'Turn it every 1–2 weeks to add air.',
      'It’s ready when it’s dark and crumbly and smells like earth.',
    ],
    bestFor: 'All garden beds, vegetables, flowers, trees and lawns (as a top-dressing).',
    time: '2–6 months if turned often (hot); 6–12 months if left alone (cold).',
    safety: 'Wear gloves and wash your hands afterwards. Keep meat, dairy and oily food out.',
  },
  {
    id: 'trench', emoji: '🥬', title: 'Vegetable scrap compost (trench method)',
    summary: 'Bury fruit and vegetable scraps straight into the garden. No bin needed.',
    steps: [
      'Dig a trench or hole about 30 cm (12 in) deep where you’ll plant next season.',
      'Chop the scraps and spread them in the bottom, up to about 10 cm deep.',
      'Cover with at least 20 cm of soil so animals don’t dig them up.',
      'Wait 4–8 weeks before planting directly on top. Plant beside the trench sooner.',
    ],
    bestFor: 'Vegetable beds, especially tomatoes, squash, beans and fruit trees.',
    time: 'About 1–2 months in warm weather; longer in winter.',
    safety: 'Bury deep enough to keep pests away. Fruit and vegetables only.',
  },
  {
    id: 'banana', emoji: '🍌', title: 'Banana peel tea',
    summary: 'A gentle liquid boost of potassium for flowering and fruiting plants.',
    steps: [
      'Chop 2–3 banana peels and put them in a jar with 1 litre (about 1 quart) of water.',
      'Cover and leave for 2–3 days at room temperature.',
      'Strain out the peels (compost them).',
      'Water it onto the soil around the plants, not the leaves. Use it within a few days.',
    ],
    bestFor: 'Tomatoes, peppers, roses and flowering houseplants.',
    time: '2–3 days to make. Use about once every 1–2 weeks.',
    safety: 'Throw it out if it smells foul or grows mould. It’s a mild supplement, not a complete fertilizer; composting the peels gives more nutrients.',
  },
  {
    id: 'eggshell', emoji: '🥚', title: 'Eggshell calcium powder',
    summary: 'Turns eggshells into slow-release calcium for the soil.',
    steps: [
      'Rinse the shells to remove leftover egg.',
      'Dry them, or bake at about 120 °C (250 °F) for 10–15 minutes to dry them fully and kill bacteria.',
      'Grind to a fine powder in a blender or with a mortar and pestle. Finer powder works faster.',
      'Mix 1–2 tablespoons into the soil around each plant, or add to compost.',
    ],
    bestFor: 'Tomatoes, peppers, eggplant and brassicas (cabbage, broccoli).',
    time: 'Ready in about 30 minutes. Breaks down in the soil over several months.',
    safety: 'Always rinse raw egg off (salmonella). Blossom-end rot in tomatoes is usually caused by uneven watering, so keep watering steady as well.',
  },
  {
    id: 'liquid', emoji: '🪣', title: 'Liquid fertilizer (compost tea)',
    summary: 'A quick liquid feed made from finished compost.',
    steps: [
      'Put 1 part finished compost in a cloth bag or old pillowcase.',
      'Steep it in about 5 parts water (rainwater is best) for 1–3 days, stirring once a day.',
      'Remove the bag (put the compost back on the garden).',
      'Dilute until it looks like weak tea, then water onto the soil.',
    ],
    bestFor: 'Seedlings, container plants, leafy vegetables and lawns.',
    time: '1–3 days. Use within a day of straining.',
    safety: 'Only use finished compost, never raw food scraps. Don’t spray it on leaves you’ll eat soon.',
  },
  {
    id: 'bokashi', emoji: '🫙', title: 'Bokashi (for meat, fish and dairy)',
    summary: 'Ferments the foods a normal compost pile can’t take.',
    steps: [
      'Get an airtight bokashi bucket with a drain tap and bokashi bran (inoculated with microbes).',
      'Add chopped food waste in layers, sprinkling a handful of bran on each layer.',
      'Press it down to remove air, and close the lid tightly.',
      'Drain the liquid every 2–3 days. Dilute it about 1:100 to use as plant food.',
      'When the bucket is full, leave it closed for 2 weeks, then bury the contents at least 20 cm deep or add them to compost.',
    ],
    bestFor: 'Enriching garden beds. Wait 2–4 weeks after burying before planting.',
    time: 'About 2 weeks of fermenting, then 2–4 weeks in the soil.',
    safety: 'Keep the lid sealed. A sour, pickle-like smell is normal; a rotten smell means too much air or liquid. Use gloves.',
  },
];
export const recipeById = (id) => RECIPES.find((r) => r.id === id);

/** Smart link: suggest the best method for an item that can't be redistributed. */
export function methodFor(item) {
  const name = item.name.toLowerCase();
  let id = 'compost', reason = 'Food scraps like this compost well with plenty of browns.';
  if (['meat', 'fish', 'dairy', 'prepared'].includes(item.category)) { id = 'bokashi'; reason = 'Meat, fish, dairy and cooked meals shouldn’t go in a home compost pile. Bokashi or a commercial composter can handle them.'; }
  else if (item.category === 'eggs') { id = 'eggshell'; reason = 'Shells make calcium powder. Put liquid egg in bokashi or a commercial composter.'; }
  else if (/banana/.test(name)) { id = 'banana'; reason = 'Peels make a mild potassium tea, and the fruit itself can go in compost.'; }
  else if (['vegetables', 'fruit'].includes(item.category)) { id = 'trench'; reason = 'Fruit and vegetables can be buried straight into garden beds.'; }
  else if (item.category === 'canned' || item.category === 'dry') { reason = 'Canned and dry goods past their best-before date are often still safe to eat, so check your food-safety policy before composting. Paper packaging can be composted; cans get recycled.'; }
  const r = recipeById(id);
  return { ...r, reason };
}
