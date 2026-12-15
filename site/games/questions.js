export const ROUNDS = 5;
const recentKey = 'chaimi.recentPrices';
const cooldown = 30 * 60 * 1000;

function shuffle(rows) {
  const copy = [...rows];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

export function createDeck(data, { converted, stored, store }) {
  const units = new Set(['元/500克', '元/公斤', '元/斤']);
  const candidates = data.prices
    .filter(row => data.products[row.slug] && !row.slug.startsWith('item-') && units.has(row.unit) &&
      (row.price_type === 'retail' || row.price_type === 'wholesale'))
    .map(row => converted(row, '元/斤'))
    .filter(row => Number.isFinite(row.value) && row.value > 0.2 && row.value < 150);

  const recent = new Map();
  function refresh() {
    const now = Date.now();
    try {
      const saved = JSON.parse(stored(recentKey) || '{}');
      for (const [slug, time] of Object.entries(saved)) {
        if (Number.isFinite(time) && time > (recent.get(slug) || 0)) recent.set(slug, time);
      }
    } catch {
      store(recentKey, '{}');
    }
    for (const [slug, time] of recent) {
      if (now - time >= cooldown || time > now) recent.delete(slug);
    }
  }

  function remember(slug) {
    refresh();
    recent.set(slug, Date.now());
    store(recentKey, JSON.stringify(Object.fromEntries(recent)));
  }

  function draw() {
    refresh();
    const unique = new Map();
    for (const row of shuffle(candidates)) {
      if (!unique.has(row.slug) || row.price_type === 'retail') unique.set(row.slug, row);
    }
    const rows = [...unique.values()];
    const fresh = rows.filter(row => !recent.has(row.slug))
      .sort((left, right) => Number(right.price_type === 'retail') - Number(left.price_type === 'retail'));
    const picked = [];
    const groups = new Map();
    for (const row of fresh) {
      const count = groups.get(row.group) || 0;
      if (count >= 2) continue;
      picked.push(row);
      groups.set(row.group, count + 1);
      if (picked.length === ROUNDS) break;
    }
    const repeats = rows.filter(row => recent.has(row.slug))
      .sort((left, right) => recent.get(left.slug) - recent.get(right.slug));
    return shuffle([...new Set([...picked, ...fresh, ...repeats])].slice(0, ROUNDS));
  }

  return { draw, remember };
}
