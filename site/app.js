const national = '全国';
const regionKey = 'chaimi.price-region';
const typeKey = 'chaimi.price-type';
const typeLabels = { wholesale: '批发价', retail: '零售价' };
const dayInChina = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
});
const today = Object.fromEntries(dayInChina.formatToParts().map(({ type, value }) => [type, value]));
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 6, useGrouping: false });
const signed = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 6, signDisplay: 'exceptZero', useGrouping: false });
const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });
const byId = id => document.getElementById(id);
const regionSelect = byId('price-region');
const categorySelect = byId('price-category');
const search = byId('price-search');
const seasonMonth = byId('season-month');
const energyRegion = byId('energy-region');
const retry = byId('retry');
let data;

function node(tag, className, ...children) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...children.filter(child => child !== null && child !== undefined));
  return element;
}

function link(source, suffix = '') {
  if (!source?.url) return source?.name || null;
  let url;
  try {
    url = new URL(source.url);
  } catch {
    return source.name || null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return source.name || null;
  const anchor = node('a', '', `${source.name || '查看来源'}${suffix}`);
  anchor.href = url.href;
  return anchor;
}

function time(period) {
  if (!period) return '—';
  if (!/^\d{4}-\d{2}(-\d{2})?$/.test(period)) return period;
  const element = node('time', '', period);
  element.dateTime = period;
  return element;
}

function metadata(entries) {
  return node('dl', 'meta', ...entries.filter(([, value]) => value !== null && value !== undefined && value !== '')
    .flatMap(([label, value]) => [node('dt', '', label), node('dd', '', value)]));
}

function tag(label, tone = '') {
  return node('span', `tag ${tone}`.trim(), label);
}

function empty(message) {
  return node('p', 'empty', message);
}

function options(select, entries, selection = select.value) {
  select.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
  if (entries.some(([value]) => value === selection)) select.value = selection;
}

function stored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch { /* Browser preferences can disable storage. */ }
}

function priceType() {
  return document.querySelector('input[name="price-type"]:checked').value;
}

function selectPriceType(type) {
  document.querySelector(`input[name="price-type"][value="${type}"]`).checked = true;
}

function categoryOf(row) {
  return row.group || row.category;
}

function categoryTone(category) {
  if (/肉|蛋|禽/.test(category)) return 'tone-rust';
  if (/粮|油|米|面|果/.test(category)) return 'tone-gold';
  if (/鱼|水产/.test(category)) return 'tone-indigo';
  return '';
}

function priceSource(row) {
  return { name: row.source_name, url: row.source_url };
}

function delta(row) {
  const previous = row.previous;
  if (!previous?.period || !Number.isFinite(previous.value)) return node('p', 'delta', '暂无可比上期');
  const change = row.value - previous.value;
  const movement = change > 0 ? '上涨' : change < 0 ? '下降' : '持平';
  const value = change === 0 ? movement : `${movement} ${number.format(Math.abs(change))} ${row.unit}`;
  const rate = change !== 0 && previous.value !== 0 ? `（${percent.format(Math.abs(change / previous.value))}）` : '';
  const tone = change > 0 ? ' delta-up' : change < 0 ? ' delta-down' : '';
  return node('p', 'delta', '较 ', time(previous.period), ' ', node('strong', tone.trim(), value, rate));
}

function trend(row) {
  const history = Array.isArray(row.history) ? row.history : [];
  const byPeriod = new Map([row.previous, ...history, row]
    .filter(point => point?.period && Number.isFinite(point.value))
    .map(point => [point.period, point]));
  const points = [...byPeriod.values()].sort((a, b) => a.period.localeCompare(b.period)).slice(-7);
  if (points.length < 2) return null;

  const values = points.map(point => point.value);
  const low = Math.min(...values);
  const range = Math.max(...values) - low;
  const coordinates = values.map((value, index) => [
    6 + index * 228 / (values.length - 1), range ? 39 - 31 * (value - low) / range : 24
  ]);
  const svg = (name, attributes) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  };
  const chart = svg('svg', { class: 'trend', viewBox: '0 0 240 45', 'aria-hidden': 'true' });
  chart.append(svg('line', { x1: 6, y1: 39, x2: 234, y2: 39 }));
  chart.append(svg('polyline', { points: coordinates.map(point => point.join(',')).join(' ') }));
  chart.append(...coordinates.map(([cx, cy]) => svg('circle', { cx, cy, r: 2.6 })));

  const header = node('thead', '', node('tr', '', node('th', '', '监测期'), node('th', '', `价格（${row.unit}）`)));
  const rows = points.map(point => node('tr', '', node('td', '', time(point.period)),
    node('td', '', link({ url: point.source_url, name: number.format(point.value) }) || number.format(point.value))));
  const table = node('table', 'trend-data', node('caption', 'visually-hidden', `${row.category}同口径价格`), header, node('tbody', '', ...rows));
  return node('details', '', node('summary', '', `近期走势 · ${points.length} 期`), chart, table);
}

function priceCard(row) {
  const labels = node('div', 'card-top', tag(categoryOf(row), categoryTone(categoryOf(row))),
    tag(row.region, 'tone-neutral'), row.stale ? tag('待更新', 'tone-gold') : null);
  return node('article', 'card', labels, node('h3', '', row.category), row.spec ? node('p', 'spec', row.spec) : null,
    node('p', 'price-figure', node('span', 'value', number.format(row.value)), node('span', 'unit', row.unit)),
    delta(row), metadata([['监测期', time(row.period)], ['发布日期', time(row.published_at)], ['来源', link(priceSource(row))]]),
    trend(row), row.evidence ? node('details', '', node('summary', '', '数据依据'), node('p', '', row.evidence)) : null);
}

function coverageGap(region, type) {
  const alternateType = type === 'retail' ? 'wholesale' : 'retail';
  const sameRegion = data.prices.find(row => row.region === region && row.price_type === alternateType);
  const sameType = data.prices.find(row => row.region === national && row.price_type === type) ||
    data.prices.find(row => row.price_type === type);
  const actions = [sameType, sameRegion].filter(Boolean).map(row => {
    const button = node('button', '', `查看${row.region}${typeLabels[row.price_type]}`);
    button.type = 'button';
    button.addEventListener('click', () => {
      regionSelect.value = row.region;
      selectPriceType(row.price_type);
      store(typeKey, row.price_type);
      regionSelect.focus();
      regionSelect.dispatchEvent(new Event('change'));
    });
    return button;
  });
  return node('div', 'empty', node('p', '', `暂无${region}${typeLabels[type]}记录。`),
    actions.length ? node('div', 'coverage-actions', ...actions) : null);
}

function renderPrices() {
  if (!data) return;
  const type = priceType();
  const region = regionSelect.value;
  const candidates = data.prices.filter(row => row.price_type === type && row.region === region);
  const groups = [...new Set(candidates.map(categoryOf))];
  options(categorySelect, [['', '全部品类'], ...groups.map(group => [group, group])]);
  const group = categorySelect.value;
  const query = search.value.trim().toLowerCase();
  const results = candidates.filter(row => (!group || categoryOf(row) === group) &&
    (!query || `${row.category} ${row.spec || ''} ${categoryOf(row)}`.toLowerCase().includes(query)));
  byId('price-status').textContent = `${region} · ${typeLabels[type]} · ${results.length} 项`;
  byId('price-list').replaceChildren(...(results.length ? results.map(priceCard) : [candidates.length
    ? empty('没有符合筛选条件的食品。')
    : coverageGap(region, type)]));
}

function renderPriceContext() {
  const rows = data.prices.filter(row => row.kind === 'cpi');
  if (!rows.length) return;
  const { period, published_at: publishedAt, spec, unit } = rows[0];
  const displayRate = value => Number.isFinite(value) ? `${signed.format(value)}%` : '—';
  const header = node('tr', '', ...['品类', '指数', '同比', '环比'].map(label => node('th', '', label)));
  const entries = rows.map(row => node('tr', '', node('th', '', row.category), node('td', '', number.format(row.value)),
    node('td', '', displayRate(row.yoy)), node('td', '', displayRate(row.mom))));
  const table = node('table', 'context-table', node('caption', 'visually-hidden', '全国居民消费价格指数'),
    node('thead', '', header), node('tbody', '', ...entries));
  byId('price-context').replaceChildren(node('details', 'context', node('summary', '', '价格背景 · 全国居民消费价格指数'),
    rows.some(row => row.stale) ? tag('待更新', 'tone-gold') : null,
    metadata([['统计期', time(period)], ['发布日期', time(publishedAt)], ['统计口径', `${spec}（${unit}）`], ['来源', link(priceSource(rows[0]))]]), table));
}

function seasonDate(period) {
  const [year, month, day] = period.split('-').map(Number);
  return `${year}年${month}月${day ? `${day}日` : ''}`;
}

function inMonth(row, month) {
  // Include listings spanning the selected month even when start and end cross a year boundary.
  const start = row.start.slice(0, 7);
  const end = row.end.slice(0, 7);
  for (let year = Number(start.slice(0, 4)); year <= Number(end.slice(0, 4)); year += 1) {
    const selected = `${year}-${month}`;
    if (selected >= start && selected <= end) return true;
  }
  return false;
}

function seasonMatches(season) {
  const rows = data.prices.filter(row => row.product_id === season.product && Object.hasOwn(typeLabels, row.price_type));
  const best = Object.keys(typeLabels).map(type => {
    const candidates = rows.filter(row => row.price_type === type);
    return candidates.find(row => row.region === season.area) ||
      candidates.find(row => row.region === national) || candidates[0];
  }).filter(Boolean);
  if (!best.length) return null;
  return node('div', 'matches', node('p', '', '同品价格'), ...best.map(row => {
    const scope = row.region !== national && row.region !== season.area ? `异地监测 · ${row.region}` : row.region;
    return node('div', 'match-price', node('p', '', `${scope}${typeLabels[row.price_type]} · `,
      node('strong', '', `${number.format(row.value)} ${row.unit}`),
      ' · ', time(row.period), row.stale ? ' · 待更新' : null, ' · ', link(priceSource(row))),
    row.previous ? delta(row) : null);
  }));
}

function seasonCard(row) {
  const observed = row.status === 'observed';
  const dates = row.start === row.end ? seasonDate(row.start) : `${seasonDate(row.start)}至${seasonDate(row.end)}`;
  return node('article', 'card', node('div', 'card-top', tag(observed ? '已报道上市' : '预计上市', observed ? '' : 'tone-gold'), tag(`产地 · ${row.area}`, 'tone-neutral')),
    node('h3', '', row.product), node('p', 'spec', dates),
    row.published_at ? node('p', 'spec', '报道日期 ', time(row.published_at)) : null,
    node('p', 'card-body', row.evidence), link(row.source, ' ↗'), seasonMatches(row));
}

function renderSeasons() {
  if (!data) return;
  const rows = data.seasons.filter(row => inMonth(row, seasonMonth.value))
    .sort((a, b) => Number(b.year) - Number(a.year) || b.start.localeCompare(a.start));
  byId('season-status').textContent = `${Number(seasonMonth.value)} 月 · ${rows.length} 条上市消息`;
  byId('season-list').replaceChildren(...(rows.length ? rows.map(seasonCard) : [empty('这个月暂无收录的上市消息。')]));
}

function effectiveDate(iso) {
  if (!iso) return null;
  const parts = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(iso);
  const label = parts ? `${parts[1]} ${parts[2]}（北京时间）` : iso;
  const element = node('time', '', label);
  element.dateTime = iso;
  return element;
}

function oilCard(row) {
  const adjusted = row.status === 'adjusted';
  const figures = adjusted && row.changes ? node('dl', 'oil-metrics', ...[
    ['汽油', row.changes.gasoline], ['柴油', row.changes.diesel]
  ].flatMap(([name, change]) => Number.isFinite(change) ? [node('div', '', node('dt', '', name),
    node('dd', '', `${signed.format(change)} ${row.changes.unit}`))] : [])) : null;
  const source = link(row.source, ' ↗');
  if (source instanceof HTMLElement) source.classList.add('oil-source');
  return node('article', 'card oil-card', node('div', 'card-top', tag(national), row.stale ? tag('待更新', 'tone-gold') : null),
    node('h4', '', adjusted ? '本轮成品油价格调整' : '本轮成品油价格不作调整'),
    figures, node('p', 'card-body', row.evidence), metadata([['调价窗口', time(row.period)], ['发布日期', time(row.published_at)],
      ['生效时间', effectiveDate(row.effective_at)]]), source);
}

function renderOil() {
  const [latest, ...older] = [...data.oil].sort((a, b) => b.period.localeCompare(a.period));
  if (!latest) {
    byId('oil-list').replaceChildren(empty('暂无已核实的全国成品油调价公告。'));
    return;
  }
  byId('oil-list').replaceChildren(oilCard(latest), ...(older.length
    ? [node('details', '', node('summary', '', '往期调价公告'), ...older.map(oilCard))] : []));
}

function energyCard(row) {
  const rates = row.caps?.length ? node('dl', 'meta caps', ...row.caps.flatMap(cap => [
    node('dt', '', cap.product), node('dd', '', `${number.format(cap.value)} ${cap.unit}`)
  ])) : null;
  const laterAdjustment = row.verified_at && data.oil.some(event => event.status === 'adjusted' &&
    (event.effective_at?.slice(0, 10) || event.period) > row.verified_at);
  const unverifiedLimit = rates && (laterAdjustment || data.statuses?.oil?.ok === false);
  const dates = row.effective_at || row.verified_at ? metadata([
    ['生效时间', effectiveDate(row.effective_at)], ['核对日期', row.verified_at ? time(row.verified_at) : null]
  ]) : null;
  return node('article', 'card', node('div', 'card-top', tag(row.area, 'tone-indigo')), node('h4', '', row.product),
    row.evidence ? node('p', 'card-body', row.evidence) : null, dates,
    unverifiedLimit ? node('p', 'card-body', '地方限价待核对，请通过下方官方来源查看最新价格。') : rates,
    row.directions?.length ? node('ol', 'card-body', ...row.directions.map(step => node('li', '', step))) : null, link(row.source, ' ↗'));
}

function renderEnergy() {
  if (!data) return;
  const area = energyRegion.value;
  const rows = data.energy.filter(row => !area || row.area === area);
  byId('energy-status').textContent = `${area || '全部地区'} · ${rows.length} 条查询指引`;
  byId('energy-list').replaceChildren(...(rows.length ? rows.map(energyCard) : [empty('暂无可查的地方能源指引。')]));
}

function renderNavigation() {
  const active = location.hash || '#food';
  for (const anchor of document.querySelectorAll('header nav a')) {
    if (anchor.hash === active) anchor.setAttribute('aria-current', 'location');
    else anchor.removeAttribute('aria-current');
  }
}

async function load() {
  const messages = { 'price-status': '正在加载食品行情…', 'season-status': '正在加载时令消息…', 'energy-status': '正在加载地方指引…' };
  for (const [id, message] of Object.entries(messages)) byId(id).textContent = message;
  byId('oil-list').replaceChildren(node('p', 'result-line', '正在加载调价公告…'));
  retry.disabled = true;
  try {
    const response = await fetch('./data.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!['prices', 'seasons', 'energy', 'oil'].every(key => Array.isArray(payload[key]))) throw new Error('Invalid data');
    data = payload;
    const regions = [...new Set(data.prices.map(row => row.region))].filter(region => region && region !== national);
    options(regionSelect, [[national, national], ...regions.map(region => [region, region])], stored(regionKey) || national);
    const savedType = stored(typeKey);
    if (regionSelect.value !== national && !data.prices.some(row => row.region === regionSelect.value && row.price_type === 'wholesale')) {
      selectPriceType('retail');
    }
    if (Object.hasOwn(typeLabels, savedType)) selectPriceType(savedType);
    const areas = [...new Set(data.energy.map(row => row.area))];
    options(energyRegion, [['', '全部地区'], ...areas.map(area => [area, area])]);
    renderPrices();
    renderPriceContext();
    renderSeasons();
    renderOil();
    renderEnergy();
    byId('data-error').hidden = true;
  } catch (error) {
    data = null;
    for (const id of Object.keys(messages)) byId(id).textContent = '';
    byId('oil-list').replaceChildren();
    byId('data-error').hidden = false;
    console.error('无法读取站点数据', error);
  } finally {
    retry.disabled = false;
  }
}

options(seasonMonth, Array.from({ length: 12 }, (_, index) => [String(index + 1).padStart(2, '0'), `${index + 1} 月`]), today.month);
for (const control of document.querySelectorAll('input[name="price-type"]')) {
  control.addEventListener('change', () => {
    store(typeKey, control.value);
    renderPrices();
  });
}
regionSelect.addEventListener('change', () => {
  store(regionKey, regionSelect.value);
  renderPrices();
});
categorySelect.addEventListener('change', renderPrices);
search.addEventListener('input', renderPrices);
seasonMonth.addEventListener('change', renderSeasons);
energyRegion.addEventListener('change', renderEnergy);
retry.addEventListener('click', load);
window.addEventListener('hashchange', renderNavigation);
renderNavigation();
load();
