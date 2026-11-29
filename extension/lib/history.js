// The user's own price history, kept in chrome.storage.local on their computer. Pure functions over a plain object:
// items[key] = { s: store, i: id, t: title, c: currency, l: link, d: [[day, low, high], ...], r: lastRef|null, n: views }
// One row per day (lowest and highest price seen that day). Limits keep storage small and bounded.

export const MAX_DAYS_PER_ITEM = 120;
export const MAX_ITEMS = 500;

export function dayKey(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function daysBetween(a, b) {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

const cut = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
const okNum = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e7;

/** Clean an observation that came from page data (hostile) before it is stored. */
export function cleanObservation(o) {
  if (!o || typeof o !== 'object') return null;
  if (typeof o.key !== 'string' || !/^(amazon|walmart|target|bestbuy|steam|web):.{1,300}$/.test(o.key)) return null;
  if (!okNum(o.price)) return null;
  const ref = o.ref && okNum(o.ref.value) && typeof o.ref.kind === 'string' && /^[a-z]{2,10}$/.test(o.ref.kind)
    ? { k: o.ref.kind, v: Math.round(o.ref.value * 100) / 100 } : null;
  let link = null;
  try {
    const u = new URL(String(o.link || ''));
    if (u.protocol === 'https:' || u.protocol === 'http:') link = u.href.slice(0, 400);
  } catch { /* no link */ }
  return {
    key: o.key,
    store: cut(o.store, 10),
    id: cut(o.id, 300),
    title: cut(o.title, 160),
    currency: /^[A-Z]{3}$/.test(String(o.currency || '')) ? o.currency : 'USD',
    price: Math.round(o.price * 100) / 100,
    ref,
    link,
  };
}

/** Add one sighting of a price. Returns { items, item }; `items` is a new object (input is not changed). */
export function addObservation(items, obs, now) {
  const o = cleanObservation(obs);
  if (!o) return { items, item: null };
  const day = dayKey(now);
  const prev = items[o.key];
  const d = prev ? prev.d.map((r) => r.slice()) : [];
  const last = d[d.length - 1];
  if (last && last[0] === day) {
    last[1] = Math.min(last[1], o.price);
    last[2] = Math.max(last[2], o.price);
  } else {
    d.push([day, o.price, o.price]);
  }
  while (d.length > MAX_DAYS_PER_ITEM) d.shift();
  const item = {
    s: o.store, i: o.id, t: o.title || (prev && prev.t) || '', c: o.currency, l: o.link || (prev && prev.l) || null,
    d, r: o.ref ? { ...o.ref, day } : (prev && prev.r) || null, n: ((prev && prev.n) || 0) + 1, last: o.price,
  };
  const next = { ...items, [o.key]: item };
  return { items: prune(next), item };
}

export function prune(items) {
  const keys = Object.keys(items);
  if (keys.length <= MAX_ITEMS) return items;
  const lastDay = (k) => { const d = items[k].d; return d.length ? d[d.length - 1][0] : ''; };
  keys.sort((a, b) => (lastDay(a) < lastDay(b) ? -1 : 1));
  const out = { ...items };
  for (const k of keys.slice(0, keys.length - MAX_ITEMS)) delete out[k];
  return out;
}

const median = (xs) => {
  if (!xs.length) return null;
  const s = xs.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Stats for one item. `prev*` leave out today, so "lowest you've seen" compares today with earlier days only.
 */
export function stats(item, now) {
  const today = dayKey(now);
  const rows = item && Array.isArray(item.d) ? item.d : [];
  const before = rows.filter((r) => r[0] < today);
  const lows = rows.map((r) => r[1]);
  const highs = rows.map((r) => r[2]);
  const pLows = before.map((r) => r[1]);
  const pHighs = before.map((r) => r[2]);
  return {
    days: rows.length,
    firstDay: rows.length ? rows[0][0] : null,
    spanDays: rows.length ? daysBetween(rows[0][0], today) : 0,
    low: lows.length ? Math.min(...lows) : null,
    high: highs.length ? Math.max(...highs) : null,
    prevDays: before.length,
    prevSpan: before.length ? daysBetween(before[0][0], today) : 0,
    prevLow: pLows.length ? Math.min(...pLows) : null,
    prevHigh: pHighs.length ? Math.max(...pHighs) : null,
    prevTypical: before.length ? median(before.map((r) => (r[1] + r[2]) / 2)) : null,
    series: rows.map((r) => ({ day: r[0], low: r[1], high: r[2] })),
  };
}

/** Rows for the history page, most recently seen first. */
export function listItems(items) {
  return Object.entries(items || {})
    .filter(([, v]) => v && Array.isArray(v.d) && v.d.length)
    .map(([key, v]) => ({ key, ...v, lastDay: v.d[v.d.length - 1][0], low: Math.min(...v.d.map((r) => r[1])), high: Math.max(...v.d.map((r) => r[2])) }))
    .sort((a, b) => (a.lastDay < b.lastDay ? 1 : a.lastDay > b.lastDay ? -1 : 0));
}
