const day = 86400000;
const stamp = date => Date.parse(date.split(' 至 ').at(-1));
const format = value => Number(value.toFixed(4)).toString();

function svg(tag, attributes, text) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  return element;
}

export function drawChart(container, lines, unit) {
  const width = Math.max(260, container.clientWidth);
  const height = 280;
  const left = 48;
  const right = width - 25;
  const chart = svg('svg', { width: '100%', viewBox: `0 0 ${width} ${height}`, tabindex: 0,
    role: 'img', 'aria-label': `价格走势（${unit}），左右方向键查看数据，下方可查历史明细` });
  const points = lines.flatMap(line => line.history.map(point => ({ ...point, label: line.label })));
  const dates = [...new Set(points.map(point => stamp(point.period)))].sort((a, b) => a - b);
  const values = points.map(point => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const pad = (high - low || high) * .12;
  const floor = Math.max(0, low - pad);
  const range = high + pad - floor;
  const x = date => dates.length === 1 ? (right + left) / 2 :
    left + (right - left) * (date - dates[0]) / (dates.at(-1) - dates[0]);
  const y = value => 242 - 207 * (value - floor) / range;
  chart.append(svg('text', { x: 2, y: 15 }, unit));
  for (let i = 0; i <= 4; i++) {
    const value = floor + range * i / 4;
    chart.append(svg('line', { x1: left, x2: right, y1: y(value), y2: y(value), stroke: '#e1e3d8' }),
      svg('text', { x: left - 7, y: y(value) + 4, 'text-anchor': 'end' }, Number(value.toFixed(2))));
  }
  let last = -100;
  for (const date of dates) {
    if (x(date) - last < 66 || date !== dates.at(-1) && right - x(date) < 66) continue;
    last = x(date);
    chart.append(svg('text', { x: last, y: 265, 'text-anchor': 'middle' }, new Date(date).toISOString().slice(5, 10)));
  }
  for (const { history, color } of lines) {
    let previous;
    let path = '';
    for (const point of history) {
      const date = stamp(point.period);
      const gap = point.period.includes(' 至 ') ? 7 : 1;
      const command = date - previous <= gap * day ? 'L' : 'M';
      path += `${command}${x(date)} ${y(point.value)} `;
      chart.append(svg('circle', { cx: x(date), cy: y(point.value), r: history.length > 40 ? 1.8 : 3, fill: color }));
      previous = date;
    }
    chart.append(svg('path', { d: path, stroke: color, 'stroke-width': 2, fill: 'none', 'stroke-linejoin': 'round' }));
  }
  const marker = svg('line', { y1: 25, y2: 242, stroke: '#52634c', 'stroke-dasharray': '4 4' });
  const readout = document.createElement('div');
  readout.className = 'readout';
  readout.setAttribute('aria-live', 'polite');
  chart.append(marker);
  container.append(chart, readout);
  let current;
  function inspect(index) {
    if (current === index) return;
    current = index;
    const date = dates[index];
    for (const key of ['x1', 'x2']) marker.setAttribute(key, x(date));
    readout.replaceChildren(...points.filter(point => stamp(point.period) === date).map(point => {
      const line = document.createElement('p');
      line.textContent = `${point.period} · ${point.label}　${format(point.value)} ${unit}`;
      return line;
    }));
  }
  chart.onpointermove = chart.onpointerdown = event => {
    const cursor = event.clientX - chart.getBoundingClientRect().left;
    inspect(dates.reduce((best, date, i) => Math.abs(x(date) - cursor) < Math.abs(x(dates[best]) - cursor) ? i : best, 0));
  };
  chart.onkeydown = event => {
    if (!['ArrowRight', 'ArrowLeft'].includes(event.key)) return;
    event.preventDefault();
    inspect(Math.max(0, Math.min(dates.length - 1, current + (event.key === 'ArrowRight' ? 1 : -1))));
  };
  inspect(dates.length - 1);
}
