// A small price chart built with DOM calls (createElementNS + textContent), only numbers from storage go in.

const NS = 'http://www.w3.org/2000/svg';

function node(tag, attrs, text) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text != null) n.textContent = text;
  return n;
}

const fmt = (v, cur) => {
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur || 'USD' }).format(v); } catch { return v.toFixed(2); }
};
const shortDay = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

/** series: [{day, low, high}] oldest first. Draws one point per day (the day's low), today in gold. */
export function drawSpark(box, series, currency, { width = 340, height = 64 } = {}) {
  box.replaceChildren();
  if (!series.length) return;
  const svg = node('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `Prices on ${series.length} day(s)` });
  const padL = 4;
  const padR = 64;
  const padT = 8;
  const padB = 16;
  const lows = series.map((s) => s.low);
  const highs = series.map((s) => s.high);
  const min = Math.min(...lows);
  const max = Math.max(...highs);
  const span = max - min || max * 0.1 || 1;
  const x = (i) => (series.length === 1 ? padL + (width - padL - padR) / 2 : padL + (i * (width - padL - padR)) / (series.length - 1));
  const y = (v) => padT + (1 - (v - min) / span) * (height - padT - padB);
  svg.append(node('line', { x1: padL, x2: width - padR, y1: y(min), y2: y(min), stroke: '#c7e2cf', 'stroke-dasharray': '3 3' }));
  // high-low bars per day, then the line through the lows
  series.forEach((s, i) => {
    if (s.high > s.low) svg.append(node('line', { x1: x(i), x2: x(i), y1: y(s.high), y2: y(s.low), stroke: '#e3d5bb', 'stroke-width': 3, 'stroke-linecap': 'round' }));
  });
  if (series.length > 1) {
    svg.append(node('polyline', { points: series.map((s, i) => `${x(i).toFixed(1)},${y(s.low).toFixed(1)}`).join(' '), fill: 'none', stroke: '#8a5a14', 'stroke-width': 2, 'stroke-linejoin': 'round' }));
  }
  series.forEach((s, i) => {
    const last = i === series.length - 1;
    svg.append(node('circle', { cx: x(i), cy: y(s.low), r: last ? 4.5 : 2.4, fill: last ? '#e0a445' : '#8a5a14', stroke: last ? '#8a5a14' : 'none', 'stroke-width': 1.5 }));
  });
  svg.append(node('text', { x: width - padR + 8, y: y(max) + 4, class: 'hi' }, fmt(max, currency)));
  if (max !== min) svg.append(node('text', { x: width - padR + 8, y: y(min) + 4, class: 'lo' }, fmt(min, currency)));
  svg.append(node('text', { x: padL, y: height - 2, class: 'axis' }, shortDay(series[0].day)));
  if (series.length > 1) svg.append(node('text', { x: width - padR, y: height - 2, class: 'axis', 'text-anchor': 'end' }, 'today'));
  box.append(svg);
}
