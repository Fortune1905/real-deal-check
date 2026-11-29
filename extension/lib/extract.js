// Turn what collect.js read from the page into one product: title, price, reference ("was") prices, unit price.
// Pure; the input is page data, so it is hostile: everything is re-cut, numbers must be finite and sane, and the
// JSON-LD is parsed with JSON.parse inside try/catch and walked with depth and size limits.

import { parseMoney, round2 } from './money.js';
import { parseQuantity, unitPrice, parsePageUnit } from './unit.js';
import { storeOf } from './product.js';

const cut = (s, n = 200) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
// a money text from the page must look like money: a currency sign or cents ("$5", "24.97"), not any stray digit
const looksLikeMoney = (t) => /[$€£]\s?\d|\d\s?[$€£]|\d[.,]\d{2}(?!\d)/.test(t);
const pageMoney = (t, n, cur) => {
  const s = cut(t, n);
  return looksLikeMoney(s) ? parseMoney(s, cur) : null;
};

/** What a reference price label means. Order = how much we trust it (lower index = stronger). */
export const REF_KINDS = {
  typical: { rank: 0, name: 'Typical price', means: "Amazon's own figure: the middle price people paid on Amazon over the last 90 days." },
  base: { rank: 1, name: 'Base price', means: "Steam's crossed-out price is the game's normal base price on Steam." },
  was: { rank: 2, name: 'Was price', means: 'A price the store says it charged before. Stores rarely show for how long, or when.' },
  list: { rank: 3, name: 'List price', means: "The maker's or seller's suggested price. Many items are never actually sold at it." },
  compare: { rank: 4, name: 'Compare-at price', means: "A price the store compares itself to (another shop, or \"value\"). Often not a price anyone charged." },
  schema: { rank: 2, name: 'Strike-through price', means: 'The crossed-out price this shop publishes in its product data. It does not say where that price came from.' },
  struck: { rank: 3, name: 'Crossed-out price', means: 'A crossed-out price on the page, with no label saying what it is.' },
};

export function refKindOf(label = '') {
  const l = String(label).toLowerCase();
  if (/typical price/.test(l)) return 'typical';
  if (/steam base price/.test(l)) return 'base';
  if (/list price|list:|msrp|retail|suggested/.test(l)) return 'list';
  if (/compare|comp\.? value|value:/.test(l)) return 'compare';
  if (/was|reg\b|reg\.|regular|original|before|previous/.test(l)) return 'was';
  return null;
}

function* walk(node, depth = 0, budget = { n: 0 }) {
  if (!node || typeof node !== 'object' || depth > 8 || budget.n++ > 3000) return;
  yield node;
  if (Array.isArray(node)) { for (const x of node) yield* walk(x, depth + 1, budget); return; }
  for (const k of ['@graph', 'mainEntity', 'itemListElement', 'item', 'hasVariant', 'isVariantOf']) if (node[k]) yield* walk(node[k], depth + 1, budget);
}

const typeHas = (n, t) => {
  const ty = n && n['@type'];
  return Array.isArray(ty) ? ty.some((x) => String(x).toLowerCase() === t) : String(ty || '').toLowerCase() === t;
};

/** First schema.org Product in the JSON-LD blocks: { name, price, currency, refs: [{kind,label,value}] }. */
export function readProductLd(blocks = []) {
  for (const raw of blocks.slice(0, 20)) {
    let data;
    try { data = JSON.parse(String(raw).slice(0, 150000)); } catch { continue; }
    for (const n of walk(data)) {
      if (!typeHas(n, 'product') && !typeHas(n, 'productgroup')) continue;
      const offersRaw = n.offers || (n.hasVariant && n.hasVariant[0] && n.hasVariant[0].offers);
      const offers = (Array.isArray(offersRaw) ? offersRaw : [offersRaw]).filter((o) => o && typeof o === 'object').slice(0, 10);
      const out = { name: cut(n.name, 300), price: null, currency: null, refs: [] };
      for (const o of offers) {
        const cur = cut(o.priceCurrency, 5).toUpperCase() || null;
        let p = parseMoney(o.price, cur);
        if (!p && (typeHas(o, 'aggregateoffer'))) {
          const lo = parseMoney(o.lowPrice, cur);
          const hi = parseMoney(o.highPrice, cur);
          if (lo && hi && lo.value === hi.value) p = lo;
        }
        const specs = Array.isArray(o.priceSpecification) ? o.priceSpecification : o.priceSpecification ? [o.priceSpecification] : [];
        for (const s of specs.slice(0, 6)) {
          if (!s || typeof s !== 'object') continue;
          const pt = String(s.priceType || '').toLowerCase();
          const val = parseMoney(s.price, cut(s.priceCurrency, 5).toUpperCase() || cur);
          if (!val) continue;
          if (/strikethroughprice/.test(pt)) out.refs.push({ kind: 'schema', label: 'Strike-through price (product data)', value: val.value });
          else if (/listprice|msrp|suggestedretailprice/.test(pt)) out.refs.push({ kind: 'list', label: 'List price (product data)', value: val.value });
          else if (!p && !pt) p = val;
        }
        if (p && out.price == null) { out.price = p.value; out.currency = p.currency || cur; }
      }
      if (out.price != null || out.name) return out;
    }
  }
  return null;
}

/**
 * raw (from collect.js) -> { ok, title, price, currency, refs, ref, unit, qty, store, reason }.
 * `ref` = the reference price we judge against (strongest believable one above the price).
 */
export function extractProduct(raw) {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'nothing' };
  const store = storeOf(raw.url);
  const ld = readProductLd(Array.isArray(raw.jsonLd) ? raw.jsonLd : []);
  const metaCur = cut(raw.meta && raw.meta.currency, 5).toUpperCase() || cut(raw.itemprop && raw.itemprop.currency, 5).toUpperCase() || null;

  // price: the store's own price box first, then product data, then meta tags
  let price = null;
  let currency = null;
  let priceFrom = null;
  for (const t of (Array.isArray(raw.price) ? raw.price : []).slice(0, 6)) {
    const p = pageMoney(t, 60, metaCur || 'USD');
    if (p) { price = p.value; currency = p.currency; priceFrom = 'page'; break; }
  }
  if (price == null && ld && ld.price != null) { price = ld.price; currency = ld.currency; priceFrom = 'data'; }
  if (price == null) {
    const p = parseMoney(cut(raw.itemprop && raw.itemprop.price, 60), metaCur) || parseMoney(cut(raw.meta && raw.meta.amount, 60), metaCur);
    if (p) { price = p.value; currency = p.currency; priceFrom = 'meta'; }
  }
  if (price == null && !(ld && ld.name)) {
    for (const t of (Array.isArray(raw.generic) ? raw.generic : []).slice(0, 4)) {
      const p = pageMoney(t, 40, metaCur || 'USD');
      if (p) { price = p.value; currency = p.currency; priceFrom = 'guess'; break; }
    }
  }
  currency = currency || metaCur || 'USD';
  let title = cut((ld && ld.name) || raw.h1 || raw.ogTitle || raw.title, 200);
  if (store && store.id === 'steam') title = title.replace(/^Save \d+% on /, '').replace(/ on Steam$/, '');
  if (price == null) return { ok: false, reason: 'no-price', title, store: store ? store.id : 'web' };

  // reference prices
  const refs = [];
  const push = (kind, label, value) => {
    if (!kind || !(value > 0)) return;
    if (refs.some((r) => r.kind === kind && r.value === value)) return;
    refs.push({ kind, label: cut(label, 80), value: round2(value) });
  };
  for (const r of (Array.isArray(raw.refs) ? raw.refs : []).slice(0, 6)) {
    if (!r || typeof r !== 'object') continue;
    const v = pageMoney(r.value, 60, currency);
    const kind = refKindOf(r.label) || (store && store.id === 'steam' ? 'base' : 'was');
    if (v && v.value !== price) push(kind, labelText(r.label, kind), v.value);
  }
  if (ld) for (const r of ld.refs) push(r.kind, r.label, r.value);
  // Generic signals only when the shop's own boxes gave nothing (they are noisier: other items on the page)
  if (!refs.length) {
    for (const s of (Array.isArray(raw.struck) ? raw.struck : []).slice(0, 8)) {
      const v = pageMoney(s && s.text, 50, currency);
      if (!v) continue;
      push(refKindOf(s.label) || 'struck', labelText(s.label, refKindOf(s.label) || 'struck'), v.value);
    }
    for (const line of (Array.isArray(raw.labeled) ? raw.labeled : []).slice(0, 10)) {
      const l = cut(line, 140);
      const m = l.match(/(typical price|list price|was|reg\.?|regular|compare at|comp\.? value|original price|msrp|retail)\s*:?\s*(\$\s?\d[\d,]*(?:\.\d{2})?)/i);
      if (!m) continue;
      const v = parseMoney(m[2], currency);
      if (v) push(refKindOf(m[1]) || 'was', m[0], v.value);
    }
  }
  const believable = refs.filter((r) => r.value > price && r.value <= price * 10);
  believable.sort((a, b) => REF_KINDS[a.kind].rank - REF_KINDS[b.kind].rank || Math.abs(a.value - price) - Math.abs(b.value - price));
  const ref = believable[0] || null;

  // unit price: the page's own first, else worked out from the title
  let unit = null;
  for (const t of (Array.isArray(raw.unit) ? raw.unit : []).slice(0, 4)) {
    const u = parsePageUnit(t);
    if (u) { unit = { ...u, source: 'page' }; break; }
  }
  const qty = parseQuantity(title);
  if (!unit && qty) {
    const u = unitPrice(price, qty);
    if (u) unit = { ...u, source: 'title' };
  }
  return { ok: true, title, price, currency, priceFrom, refs: believable, ref, unit, qty, store: store ? store.id : 'web' };
}

function labelText(label, kind) {
  const l = cut(label, 80);
  if (!l || /^\$?\s?[\d.,]+$/.test(l)) return REF_KINDS[kind] ? REF_KINDS[kind].name : 'Reference price';
  return l;
}
