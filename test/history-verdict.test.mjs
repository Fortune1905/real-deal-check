import test from 'node:test';
import assert from 'node:assert/strict';
import { addObservation, stats, dayKey, daysBetween, cleanObservation, listItems, MAX_DAYS_PER_ITEM, MAX_ITEMS } from '../extension/lib/history.js';
import { judge } from '../extension/lib/verdict.js';

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
const obs = (price, over = {}) => ({ key: 'amazon:B0ABCDE123', store: 'amazon', id: 'B0ABCDE123', title: 'Headphones', currency: 'USD', price, ref: null, link: 'https://www.amazon.com/dp/B0ABCDE123', ...over });

function seed(prices, start = at(2026, 11, 1)) {
  let items = {};
  prices.forEach((p, i) => { items = addObservation(items, obs(p), start + i * 86400000).items; });
  return items;
}

test('day keys and day differences', () => {
  assert.equal(dayKey(at(2026, 11, 24, 23)), '2026-11-24');
  assert.equal(daysBetween('2026-11-24', '2026-12-01'), 7);
  assert.equal(daysBetween('2026-02-28', '2026-03-01'), 1);
});

test('one row per day keeps the low and high of that day', () => {
  let items = {};
  items = addObservation(items, obs(50), at(2026, 11, 20, 9)).items;
  items = addObservation(items, obs(45), at(2026, 11, 20, 15)).items;
  items = addObservation(items, obs(55), at(2026, 11, 20, 20)).items;
  const it = items['amazon:B0ABCDE123'];
  assert.deepEqual(it.d, [['2026-11-20', 45, 55]]);
  assert.equal(it.n, 3);
  assert.equal(it.last, 55);
});

test('addObservation does not change its input and refuses bad data', () => {
  const before = seed([10]);
  const copy = JSON.stringify(before);
  addObservation(before, obs(11), at(2026, 11, 9));
  assert.equal(JSON.stringify(before), copy);
  for (const bad of [null, { ...obs(10), key: 'evil:1' }, obs(-1), obs(NaN), obs('12'), { ...obs(10), key: 'amazon:' }]) {
    assert.equal(addObservation({}, bad, at(2026, 11, 9)).item, null);
  }
  const c = cleanObservation({ ...obs(10), link: 'javascript:alert(1)', currency: '<b>', title: 'x'.repeat(999), ref: { kind: '<img>', value: 5 } });
  assert.equal(c.link, null);
  assert.equal(c.currency, 'USD');
  assert.equal(c.title.length, 160);
  assert.equal(c.ref, null);
});

test('limits: days per item and number of items', () => {
  const many = seed(Array.from({ length: MAX_DAYS_PER_ITEM + 15 }, (_, i) => 10 + i));
  assert.equal(many['amazon:B0ABCDE123'].d.length, MAX_DAYS_PER_ITEM);
  let items = {};
  for (let i = 0; i < MAX_ITEMS + 5; i++) items = addObservation(items, obs(5, { key: `web:shop.example/p${i}` }), at(2026, 1, 1) + i * 3600000 * 30).items;
  assert.equal(Object.keys(items).length, MAX_ITEMS);
  assert.equal(items['web:shop.example/p0'], undefined); // the oldest went first
});

test('stats leave today out of the "earlier days" numbers', () => {
  const items = seed([100, 90, 95, 92, 80]); // Nov 1..5
  const st = stats(items['amazon:B0ABCDE123'], at(2026, 11, 5));
  assert.equal(st.days, 5);
  assert.equal(st.prevDays, 4);
  assert.equal(st.prevLow, 90);
  assert.equal(st.low, 80);
  assert.equal(st.prevHigh, 100);
  assert.equal(st.prevTypical, 93.5);
  assert.equal(listItems(items)[0].low, 80);
});

const none = { prevDays: 0, prevSpan: 0 };

test('verdict without history: no sale shown', () => {
  const v = judge({ price: 50, ref: null, st: none });
  assert.equal(v.level, 'none');
  assert.match(v.reasons.at(-1).text, /First time/);
});

test('verdict without history: Amazon typical price, Steam base price', () => {
  assert.equal(judge({ price: 80, ref: { kind: 'typical', value: 100 }, st: none }).level, 'good');
  assert.equal(judge({ price: 95, ref: { kind: 'typical', value: 100 }, st: none }).level, 'maybe');
  const s = judge({ price: 12.49, ref: { kind: 'base', value: 24.99 }, st: none });
  assert.equal(s.level, 'good');
  assert.equal(s.claimed.pct, 50);
});

test('verdict without history: "was"/list/compare prices are not proof', () => {
  const a = judge({ price: 60, ref: { kind: 'list', value: 100 }, st: none });
  assert.equal(a.level, 'maybe');
  assert.equal(a.headline, 'Discount not proven');
  const b = judge({ price: 30, ref: { kind: 'compare', value: 100 }, st: none });
  assert.equal(b.level, 'doubt');
  assert.ok(b.reasons.some((r) => /often inflated/.test(r.text)));
});

test('verdict with a week+ of history: lowest seen, usual, higher than usual', () => {
  const st = (prices) => stats(seed(prices)['amazon:B0ABCDE123'], at(2026, 11, 1) + (prices.length - 1) * 86400000);
  const s1 = st([100, 98, 100, 99, 101, 100, 100, 100, 90]); // today 90, earlier never below 98
  assert.equal(judge({ price: 90, st: s1 }).level, 'good');
  assert.equal(judge({ price: 90, st: s1 }).headline, "Lowest price you've seen");
  const s2 = st([100, 98, 100, 99, 101, 100, 100, 100, 100]);
  assert.equal(judge({ price: 100, st: s2 }).level, 'maybe');
  const s3 = st([80, 82, 80, 81, 80, 80, 80, 80, 95]);
  assert.equal(judge({ price: 95, st: s3 }).headline, 'Higher than usual');
});

test('a "was" price that never appeared in two weeks of history is called inflated', () => {
  const prices = Array.from({ length: 20 }, (_, i) => (i % 2 ? 84.99 : 86.99));
  prices.push(89.99);
  const it = seed(prices)['amazon:B0ABCDE123'];
  const st = stats(it, at(2026, 11, 21));
  const v = judge({ price: 89.99, ref: { kind: 'compare', value: 199.99 }, st });
  assert.equal(v.level, 'doubt');
  assert.equal(v.headline, 'The discount looks inflated');
  assert.ok(v.reasons.some((r) => /never showed up in your 20 days/.test(r.text)));
  // the same claim while the price is the lowest seen: stays good, but the warning is shown
  const low = judge({ price: 79.99, ref: { kind: 'compare', value: 199.99 }, st });
  assert.equal(low.level, 'good');
  assert.ok(low.reasons.some((r) => /never showed up/.test(r.text)));
  // Steam's base price and Amazon's typical price are store figures, not "was" claims: no inflated warning
  for (const kind of ['base', 'typical']) {
    const v2 = judge({ price: 79.99, ref: { kind, value: 199.99 }, st });
    assert.ok(!v2.reasons.some((r) => /never showed up/.test(r.text)), kind);
  }
});
