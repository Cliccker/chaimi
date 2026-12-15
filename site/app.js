const national = '全国';
const regionKey = 'chaimi.price-region';
const typeKey = 'chaimi.price-type';
import { drawChart } from './chart.js';
const typeLabels = { origin: '产地价', wholesale: '批发价', retail: '零售价' };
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

const sourceSelect = byId('price-source');
const unitSelect = byId('price-unit');
const more = byId('more');
const detail = byId('product');
const dayMs = 86400000;
const todayISO = `${today.year}-${today.month}-${today.day}`;
const endDate = period => period.split(' 至 ').at(-1);
const channelId = row => `${row.kind}/${row.channel || ''}`;
const sourceName = row => [row.source_name, row.channel].filter(Boolean).join(' · ');
const mass = unit => ['元/500克', '元/公斤', '元/斤'].includes(unit);
let limit = 12;

function converted(row, unit) {
  if (!mass(row.unit)) return row;
  const factor = (row.unit === '元/公斤' ? 1 : 2) / (unit === '元/斤' ? 2 : 1);
  const scale = point => ({ ...point, value: point.value * factor });
  return { ...scale(row), unit, previous: row.previous && scale(row.previous), history: row.history?.map(scale) };
}

function illustration(slug) {
  const image = new Image();
  image.src = `./assets/products/${data.products[slug].icon || slug}.svg`;
  image.alt = '';
  return image;
}

function productLink(slug, label) {
  const anchor = node('a', 'product-link', label);
  anchor.href = `#/product/${slug}`;
  return anchor;
}

function groupBy(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const id = key(row);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }
  return groups;
}

function quoteLine(row) {
  const display = converted(row, unitSelect.value);
  const history = productLink(row.slug, '该渠道历史');
  history.href += `?channel=${encodeURIComponent(channelId(row))}`;
  return node('div', 'quote-line', node('strong', '', `${number.format(display.value)} ${display.unit}`), ' · ', history,
    node('p', '', `${row.region} · ${typeLabels[row.price_type]} · `, link({ name: sourceName(row), url: row.source_url })),
    node('p', '', `${row.category} · ${row.spec} · ${row.value} ${row.unit} · ${row.period}${row.stale ? ' · 待更新' : ''}`),
    delta(display), node('details', '', node('summary', '', '数据依据'), node('p', '', row.evidence)));
}

function priceCard(rows) {
  const { slug, group } = rows[0];
  const title = node('h3', '', productLink(slug, data.products[slug].name));
  const card = node('article', 'card food-card', node('div', 'product-head', illustration(slug),
    node('div', '', tag(group, categoryTone(group)), title)));
  for (const type of Object.keys(typeLabels)) {
    const matches = rows.filter(row => row.price_type === type);
    if (!matches.length) continue;
    const first = matches[0];
    const comparable = matches.filter(row => row.region === first.region && row.period === first.period &&
      row.spec === first.spec && row.category === first.category && row.stale === first.stale &&
      (row.unit === first.unit || mass(row.unit) && mass(first.unit)));
    const quotes = comparable.map(row => converted(row, unitSelect.value));
    const amounts = quotes.map(row => row.value);
    const low = Math.min(...amounts);
    const high = Math.max(...amounts);
    const figure = low === high ? number.format(low) : `${number.format(low)}–${number.format(high)}`;
    const scope = comparable.length > 1 ? `${first.region} · ${comparable.length} 个渠道` : `${first.region} · ${first.channel || first.source_name}`;
    card.append(node('div', 'snapshot', node('div', '', node('b', '', typeLabels[type]),
      node('strong', '', figure, node('small', '', ` ${quotes[0].unit}`))),
      node('p', '', `${scope} · ${first.period}${first.stale ? ' · 待更新' : ''}`)));
  }
  card.append(node('details', '', node('summary', '', `展开 ${rows.length} 条报价`), ...rows.map(quoteLine)),
    productLink(slug, '查看历史价格 ↗'));
  return card;
}

function renderPrices(reset = true) {
  if (!data) return;
  if (reset) limit = 12;
  const region = regionSelect.value;
  const type = priceType();
  const regional = data.prices.filter(row => typeLabels[row.price_type] && (!region || row.region === region));
  const channels = new Map(regional.map(row => [channelId(row), sourceName(row)]));
  options(sourceSelect, [['', '全部来源'], ...channels], stored('chaimi.source') || '');
  const candidates = regional.filter(row => (!sourceSelect.value || channelId(row) === sourceSelect.value) &&
    (type === 'all' || row.price_type === type));
  const groups = [...new Set(candidates.map(categoryOf))];
  options(categorySelect, [['', '全部品类'], ...groups.map(group => [group, group])]);
  const query = search.value.trim().toLowerCase();
  const results = candidates.filter(row => {
    const product = data.products[row.slug];
    return (!categorySelect.value || row.group === categorySelect.value) &&
      [product.name, ...product.aliases, row.category, row.spec, row.region, sourceName(row), row.group]
        .some(text => text.toLowerCase().includes(query));
  });
  const priority = ['tomato', 'cucumber', 'cabbage', 'potato', 'egg', 'pepper', 'carrot', 'spinach', 'radish'];
  const rank = slug => priority.includes(slug) ? priority.indexOf(slug) : slug.startsWith('item-') ? 100 : 50;
  const cards = [...groupBy(results, row => row.slug).values()].sort((a, b) => rank(a[0].slug) - rank(b[0].slug));
  byId('price-status').textContent = `${cards.length} 种食品 · ${results.length} 条报价 · 各价种优先显示最近监测期，展开查看全部来源`;
  byId('price-list').replaceChildren(...cards.slice(0, limit).map(priceCard));
  if (!cards.length) {
    const clear = node('button', '', '清除筛选');
    clear.onclick = () => {
      search.value = categorySelect.value = regionSelect.value = '';
      selectPriceType('all');
      for (const key of [regionKey, typeKey, 'chaimi.source']) store(key, '');
      renderPrices();
    };
    byId('price-list').append(node('div', 'empty', '当前筛选没有报价。', clear));
  }
  more.hidden = cards.length <= limit;
  more.textContent = `显示更多 · 还有 ${cards.length - limit} 种`;
}

function renderSources() {
  const cards = Object.entries(data.sources).map(([key, source]) => {
    const rows = key === 'oil' ? data.oil : data.prices.filter(row => row.kind === key);
    const latest = rows[0];
    const status = data.statuses[key];
    const state = !latest ? '暂无数据' : latest.stale ? '待更新' : status?.ok ? '正常' : '未检查';
    const url = latest?.source_url || latest?.source?.url || source.url;
    return node('article', 'card', tag(state, state === '正常' ? '' : 'tone-gold'),
      node('h3', '', link({ name: source.name, url })),
      node('p', 'spec', `${source.region} · ${source.frequency} · ${rows.length} 条记录`),
      metadata([['最新监测', latest?.period], ['最近检查', status?.checked_at],
        ['上次成功', status?.last_success || (status?.ok ? status.checked_at : null)], ['说明', status?.error],
        ['渠道', source.channels?.join('、')]]));
  });
  byId('source-list').replaceChildren(...cards);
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

function seasonIconSlug(productName) {
  const exact = Object.entries(data.products).find(([, item]) =>
    item.name === productName || item.aliases?.includes(productName));
  if (exact) return exact[1].icon || exact[0];
  const rules = [
    [/橘|橙|柑/, 'orange'], [/茄/, 'eggplant'], [/白菜/, 'cabbage'], [/番茄|西红柿/, 'tomato'],
    [/黄瓜/, 'cucumber'], [/草莓/, 'strawberry'], [/苹果/, 'apple'], [/胡萝卜/, 'carrot'],
    [/萝卜/, 'radish'], [/西瓜/, 'watermelon'], [/香蕉/, 'banana'], [/南瓜/, 'pumpkin'],
    [/土豆|马铃薯/, 'potato'], [/玉米/, 'corn'], [/椒/, 'pepper'], [/葱/, 'scallion'],
  ];
  return rules.find(([pattern]) => pattern.test(productName))?.[1] || 'generic';
}

function seasonIcon(productName) {
  const image = new Image();
  image.src = `./assets/products/${seasonIconSlug(productName)}.svg`;
  image.alt = '';
  return image;
}

function seasonCard(row) {
  const observed = row.status === 'observed';
  const dates = row.start === row.end ? seasonDate(row.start) : `${seasonDate(row.start)}至${seasonDate(row.end)}`;
  const art = seasonIcon(row.product);
  art.className = 'season-icon';
  return node('article', 'card season-detail-card', art,
    node('div', 'card-top', tag(observed ? '已报道上线' : '预计上线', observed ? '' : 'tone-gold'), tag(`产地 · ${row.area}`, 'tone-neutral')),
    node('h3', '', row.product), node('p', 'spec', dates),
    row.published_at ? node('p', 'spec', '报道日期 ', time(row.published_at)) : null,
    node('p', 'card-body', row.evidence), link(row.source, ' ↗'), seasonMatches(row));
}

function shortArea(area) {
  return area.replace(/^.*?省/, '').replace(/^.*?自治区/, '').slice(0, 6);
}

let activeSeasonId = null;

function renderSeasons() {
  if (!data) return;
  const cal = byId('season-calendar');
  const detailHost = byId('season-detail');
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
  const totalMonths = months.filter(m => data.seasons.some(row => inMonth(row, m))).length;
  byId('season-status').textContent = `已收录 ${data.seasons.length} 条时令上市记录，覆盖 ${totalMonths} 个月份 · 点击图标查看详情`;

  const cells = months.map(month => {
    const rows = data.seasons.filter(row => inMonth(row, month))
      .sort((a, b) => (a.status === 'observed' ? -1 : 1) - (b.status === 'observed' ? -1 : 1) || b.start.localeCompare(a.start));
    const isNow = month === today.month;
    const head = node('div', 'cal-month-head',
      node('strong', '', `${Number(month)} 月`),
      isNow ? node('span', 'cal-now-badge', '本月') : rows.length ? node('span', 'cal-count', `${rows.length}`) : null
    );
    const iconsWrap = node('div', 'cal-icons');
    if (!rows.length) {
      iconsWrap.append(node('span', 'cal-empty', '—'));
    } else {
      for (const row of rows) {
        const observed = row.status === 'observed';
        const key = `${month}:${row.id}`;
        const icon = seasonIcon(row.product);
        const dayHint = row.start.length === 10 && row.start.slice(5, 7) === month ? `${Number(row.start.slice(8, 10))}日` : '';
        const verb = observed ? '上线了！' : '预计上线';
        const tip = node('span', 'cal-tooltip',
          node('strong', '', `${row.product} ${verb}`),
          node('span', '', `${shortArea(row.area)}${dayHint ? ` · ${dayHint}` : ''}`)
        );
        const btn = node('button', `cal-chip ${observed ? 'is-observed' : 'is-expected'}${activeSeasonId === key ? ' is-selected' : ''}`, icon, tip);
        btn.type = 'button';
        btn.setAttribute('aria-label', `${Number(month)}月 ${row.product}${verb}，${row.area}`);
        btn.setAttribute('aria-pressed', activeSeasonId === key ? 'true' : 'false');
        btn.onclick = () => {
          activeSeasonId = activeSeasonId === key ? null : key;
          renderSeasons();
          if (activeSeasonId) detailHost.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        };
        iconsWrap.append(btn);
      }
    }
    return node('div', `cal-month${isNow ? ' is-now' : ''}${rows.length ? ' has-items' : ''}`, head, iconsWrap);
  });

  cal.replaceChildren(...cells);

  if (!activeSeasonId) {
    detailHost.replaceChildren(node('p', 'cal-hint', '点击日历上的任意像素食材图标，展开详细产地、报道日期与同品价格。'));
    return;
  }
  const [selMonth, selId] = activeSeasonId.split(':');
  const selected = data.seasons.find(row => row.id === selId);
  if (!selected) {
    detailHost.replaceChildren();
    return;
  }
  const close = node('button', 'px-btn px-btn-mini', '收起详情 ×');
  close.type = 'button';
  close.onclick = () => {
    activeSeasonId = null;
    renderSeasons();
  };
  const bar = node('div', 'cal-detail-bar',
    node('span', 'spec', `${Number(selMonth)} 月时令详情`),
    close
  );
  detailHost.replaceChildren(bar, seasonCard(selected));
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

function activeTab() {
  const [path] = location.hash.split('?');
  if (path.startsWith('#/product/')) return 'food';
  if (path === '#game') return 'game';
  if (path === '#energy') return 'energy';
  if (path === '#sources') return 'sources';
  return 'food';
}

function renderNavigation() {
  const current = activeTab();
  for (const anchor of document.querySelectorAll('header nav a')) {
    if (anchor.dataset.tab === current) anchor.setAttribute('aria-current', 'page');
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
    data.prices.sort((a, b) => endDate(b.period).localeCompare(endDate(a.period)));
    for (const row of data.prices) {
      row.stale ||= Date.parse(todayISO) - Date.parse(endDate(row.period)) > data.sources[row.kind].lag * dayMs;
    }
    const regions = [...new Set(data.prices.filter(row => typeLabels[row.price_type]).map(row => row.region))];
    options(regionSelect, [['', '全部地区'], ...regions.map(region => [region, region])], stored(regionKey) || '');
    const savedType = stored(typeKey);
    if (Object.hasOwn(typeLabels, savedType)) selectPriceType(savedType);
    unitSelect.value = stored('chaimi.unit') === '元/公斤' ? '元/公斤' : '元/斤';
    const areas = [...new Set(data.energy.map(row => row.area))];
    options(energyRegion, [['', '全部地区'], ...areas.map(area => [area, area])]);
    renderPrices();
    renderPriceContext();
    renderSeasons();
    renderOil();
    renderEnergy();
    renderSources();
    route();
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

for (const control of document.querySelectorAll('input[name="price-type"]')) {
  control.addEventListener('change', () => {
    store(typeKey, control.value);
    if (control.value !== 'all' && !data.prices.some(row => channelId(row) === sourceSelect.value && row.price_type === control.value)) {
      store('chaimi.source', '');
    }
    renderPrices();
  });
}
regionSelect.addEventListener('change', () => {
  store('chaimi.source', '');
  store(regionKey, regionSelect.value);
  renderPrices();
});
categorySelect.addEventListener('change', renderPrices);
search.addEventListener('input', renderPrices);
energyRegion.addEventListener('change', renderEnergy);
retry.addEventListener('click', load);
more.onclick = () => {
  limit += 24;
  renderPrices(false);
};
sourceSelect.onchange = () => {
  store('chaimi.source', sourceSelect.value);
  if (sourceSelect.value && !data.prices.some(row => channelId(row) === sourceSelect.value && row.price_type === priceType())) {
    selectPriceType('all');
    store(typeKey, 'all');
  }
  renderPrices();
};
unitSelect.onchange = () => {
  store('chaimi.unit', unitSelect.value);
  renderPrices();
};
window.addEventListener('hashchange', route);
renderNavigation();
load();

let routeVersion = 0;
let resizeChart;
const homeTitle = document.title;
let gameData;

async function route() {
  renderNavigation();
  const [path, query] = location.hash.split('?');
  const slug = path.match(/^#\/product\/([a-z0-9-]+)$/)?.[1];
  const tab = activeTab();
  const hero = document.querySelector('.hero');
  const sections = {
    food: [hero, byId('food'), byId('seasonal')],
    game: [byId('game')],
    energy: [byId('energy')],
    sources: [byId('sources')],
  };
  for (const el of [hero, byId('food'), byId('seasonal'), byId('game'), byId('energy'), byId('sources')]) {
    if (el) el.hidden = true;
  }
  if (!slug) {
    for (const el of sections[tab] || sections.food) {
      if (el) el.hidden = false;
    }
    detail.hidden = true;
    detail.replaceChildren();
    document.title = homeTitle;
    if (tab === 'game' && data && gameData !== data) {
      const root = byId('game-root');
      try {
        const { initGames } = await import('./games/index.js');
        if (gameData !== data && activeTab() === 'game') {
          initGames(root, data, { illustration, converted, typeLabels, stored, store });
          gameData = data;
        }
      } catch (error) {
        root.textContent = '小游戏加载失败，请刷新后重试。';
        console.error(error);
      }
    }
    if (path === '#seasonal') byId('seasonal')?.scrollIntoView({ behavior: 'smooth' });
    else if (path === '#game' || path === '#energy' || path === '#sources' || path === '#top') window.scrollTo(0, 0);
    return;
  }
  if (!data) return;
  const version = ++routeVersion;
  resizeChart?.disconnect();
  detail.hidden = false;
  document.title = homeTitle;
  window.scrollTo(0, 0);
  const back = node('a', 'back', '← 返回食品行情');
  back.href = '#food';
  detail.replaceChildren(back, node('p', 'result-line', '正在加载历史价格…'));
  if (!data.prices.some(row => row.slug === slug)) {
    detail.replaceChildren(back, empty('尚未收录该商品。'));
    return;
  }
  try {
    const response = await fetch(`./data/history/${slug}.json`, { cache: 'no-cache' });
    if (!response.ok) throw new Error(response.status);
    const rows = await response.json();
    if (version !== routeVersion) return;
    detail.replaceChildren(back);
    showProduct(slug, rows, new URLSearchParams(query).get('channel') || sourceSelect.value);
  } catch (error) {
    if (version !== routeVersion) return;
    const button = node('button', '', '重新加载');
    button.onclick = route;
    detail.replaceChildren(back, empty('历史价格暂时无法加载。'), button);
    console.error(error);
  }
}

function field(label, entries, initial) {
  const select = node('select');
  options(select, entries, initial);
  detail.querySelector('.filters').append(node('label', 'field', label, select));
  return select;
}

function showProduct(slug, rows, channel) {
  const product = data.products[slug];
  document.title = `${product.name}历史价格 · 柴米油盐`;
  const filters = node('div', 'filters');
  const legend = node('div', 'legend');
  const output = node('div', 'history-output');
  detail.append(node('div', 'detail-head', illustration(slug), node('div', '',
    node('h1', '', product.name), node('p', 'spec', [rows[0].group, ...product.aliases].join(' · ')))),
    node('h2', '', '历史价格'), filters, legend, output);
  const regions = [...new Set(rows.map(row => row.region))];
  const selectedSource = rows.find(row => channelId(row) === channel);
  const preferred = selectedSource?.region || regionSelect.value;
  const region = field('地区', [['', '全部地区'], ...regions.map(name => [name, name])],
    regions.includes(preferred) ? preferred : regions.includes('北京') ? '北京' : '');
  const types = [...new Set(rows.map(row => row.price_type))];
  const type = field('价种', [['', '全部价种'], ...types.map(key => [key, typeLabels[key]])]);
  const units = [...new Set(rows.flatMap(row => mass(row.unit) ? ['元/斤', '元/公斤'] : [row.unit]))];
  const unit = field('单位', units.map(name => [name, name]), unitSelect.value);
  const range = field('时间', [['7', '7 天'], ['30', '30 天'], ['90', '90 天'], ['365', '1 年'], ['', '全部'], ['custom', '自定义']], '90');
  const custom = node('div', 'filters');
  const dates = rows.flatMap(row => row.history.map(point => endDate(point.period))).sort();
  const inputs = ['起始日期', '结束日期'].map((label, index) => {
    const input = node('input');
    input.type = 'date';
    input.value = index ? dates.at(-1) : dates[0];
    custom.append(node('label', 'field', label, input));
    return input;
  });
  filters.after(custom);
  const palette = ['#23664f', '#bb4b31', '#4864a3', '#946414', '#824783', '#087f88', '#9e3b68'];
  rows.sort((a, b) => a.region.localeCompare(b.region, 'zh') || b.price_type.localeCompare(a.price_type));
  const choices = rows.map((row, index) => {
    const check = node('input');
    check.type = 'checkbox';
    check.checked = !selectedSource || channelId(row) === channel;
    const label = `${row.region} · ${typeLabels[row.price_type]} · ${row.channel || row.source_name} · ${row.category} ${row.spec}`;
    const color = palette[index] || `hsl(${(index * 137) % 360} 58% 34%)`;
    const control = node('label', '', check, label);
    control.style.setProperty('--series', color);
    legend.append(control);
    return { row, check, label, color, control };
  });
  function plot() {
    custom.hidden = range.value !== 'custom';
    output.replaceChildren();
    const selected = [];
    for (const choice of choices) {
      const { row, check, control } = choice;
      control.hidden = Boolean(region.value && row.region !== region.value || type.value && row.price_type !== type.value ||
        (mass(row.unit) ? !mass(unit.value) : row.unit !== unit.value));
      if (!control.hidden && check.checked) selected.push({ ...converted(row, unit.value), label: choice.label, color: choice.color });
    }
    if (!selected.length) {
      output.append(empty('请勾选报价渠道，或切换地区和价种。'));
      return;
    }
    const latest = Math.max(...selected.map(row => Date.parse(endDate(row.period))));
    const start = custom.hidden ? (range.value ? latest - (Number(range.value) - 1) * dayMs : -Infinity) : Date.parse(inputs[0].value);
    const end = custom.hidden ? latest : Date.parse(inputs[1].value);
    const lines = selected.map(row => ({ ...row, history: row.history.filter(point => {
      const day = Date.parse(endDate(point.period));
      return day >= start && day <= end;
    }) })).filter(row => row.history.length);
    if (!lines.length) {
      output.append(empty(start > end ? '起始日期应早于或等于结束日期。' : '所选期间暂无观测。'));
      return;
    }
    if (lines.length < selected.length) {
      output.append(node('p', 'result-line', `有 ${selected.length - lines.length} 个所选渠道在此期间暂无记录。`));
    }
    const chart = node('div', 'chart');
    output.append(chart);
    drawChart(chart, lines, unit.value);
    output.append(node('p', 'result-line', '日期按监测期末排列，断线表示缺报。各渠道独立统计，均价为所选期间的观测均值。'));
    const stats = node('div', 'story-grid');
    for (const row of lines) {
      const values = row.history.map(point => point.value);
      const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
      const last = row.history.at(-1);
      const records = node('details', '', node('summary', '', `历史明细 · ${values.length} 期`));
      records.ontoggle = () => {
        if (!records.open || records.children.length > 1) return;
        for (const point of [...row.history].reverse()) {
          records.append(node('div', 'record', time(point.period), link({ name: `${point.original} ${point.unit} ↗`, url: point.source_url })));
        }
      };
      const stale = row.stale || Date.parse(todayISO) - Date.parse(endDate(row.period)) > data.sources[row.kind].lag * dayMs;
      stats.append(node('article', 'card', node('b', '', row.label),
        node('p', 'spec', `期内末次 · ${last.period}${stale ? ' · 来源待更新' : ''}`),
        node('p', 'price-figure', node('span', 'value', number.format(last.value)), row.unit),
        delta({ ...last, unit: row.unit, previous: row.history.at(-2) }),
        metadata([['最低', number.format(Math.min(...values))], ['最高', number.format(Math.max(...values))],
          ['均价', number.format(Number(mean.toFixed(3)))], ['来源', link({ name: sourceName(row), url: last.source_url })]]), records));
    }
    output.append(stats);
  }
  filters.onchange = event => {
    if (event.target === region || event.target === type) {
      choices.forEach(choice => { choice.check.checked = true; });
    }
    plot();
  };
  legend.onchange = custom.onchange = plot;
  plot();
  let width = output.clientWidth;
  resizeChart = new ResizeObserver(() => {
    if (width === output.clientWidth) return;
    width = output.clientWidth;
    plot();
  });
  resizeChart.observe(output);
  const seasons = data.seasons.filter(row => row.product === product.name);
  if (seasons.length) detail.append(node('h2', '', '时令消息'), ...seasons.map(seasonCard));
  const related = [...new Set(data.prices.filter(row => row.group === rows[0].group && row.slug && row.slug !== slug)
    .map(row => row.slug))].slice(0, 6);
  if (related.length) detail.append(node('div', 'related', '同类食品', ...related.map(id => productLink(id, data.products[id].name))));
}
