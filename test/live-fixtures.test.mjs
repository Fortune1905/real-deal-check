// What collect.js read from real store pages on 2026-11-25 (in a normal Chrome window; the big stores show robot
// checks to headless test browsers), trimmed to the fields that matter. If a store changes its page, re-capture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractProduct } from '../extension/lib/extract.js';
import { identify } from '../extension/lib/product.js';
import { judge } from '../extension/lib/verdict.js';

const none = { prevDays: 0, prevSpan: 0 };
const base = (over) => ({ v: 1, title: '', h1: '', ogTitle: '', meta: {}, itemprop: {}, jsonLd: [], price: [], refs: [], unit: [], struck: [], labeled: [], generic: [], ...over });

test('Amazon, List Price (Soundcore Liberty 5 earbuds)', () => {
  const p = extractProduct(base({
    url: 'https://www.amazon.com/dp/B0DT4F2NM9?th=1', host: 'www.amazon.com',
    h1: 'Soundcore Liberty 5 by Anker Noise-Cancelling Earbuds with Dolby Audio', price: ['$75.99'],
    refs: [{ label: 'List Price: $129.99$129.99', value: '$129.99' }, { label: 'List Price: $129.99$129.99', value: '$129.99' }],
    labeled: ['List Price: $129.99', 'Typical price: $129.99', 'List Price: $69.99'], generic: ['$4.84', '$20.99'],
  }));
  assert.deepEqual([p.price, p.ref.kind, p.ref.value, p.refs.length], [75.99, 'list', 129.99, 1]);
  const v = judge({ price: p.price, ref: p.ref, st: none });
  assert.equal(v.level, 'maybe');
  assert.equal(v.claimed.pct, 42);
});

test('Amazon, Typical price + unit price (Lavazza 12 oz); the unit price is not taken for a "was" price', () => {
  const p = extractProduct(base({
    url: 'https://www.amazon.com/dp/B00PQKRRXC?th=1', host: 'www.amazon.com', h1: 'Lavazza Classico Ground Coffee 12-Ounce', price: ['$5.99'],
    refs: [{ label: 'Typical price: $7.97$7.97', value: '$7.97' }], unit: ['($0.50$0.50 / ounce)'],
  }));
  assert.deepEqual([p.price, p.ref.kind, p.ref.value], [5.99, 'typical', 7.97]);
  assert.deepEqual([p.unit.value, p.unit.unit, p.unit.source], [0.5, 'oz', 'page']);
  assert.equal(judge({ price: p.price, ref: p.ref, st: none }).level, 'good');
});

test('Walmart, Was price + unit price (Community Coffee 22 ct)', () => {
  const p = extractProduct(base({
    url: 'https://www.walmart.com/ip/Community-Coffee-Signature-Blend-Coffee-Single-Serve-Cups-22-ct-Box/18832700159', host: 'www.walmart.com',
    h1: 'Community® Coffee Signature Blend Coffee Single-Serve Cups 22 ct Box', itemprop: { price: 'Now $13.47', currency: 'USD' },
    price: ['Now $13.47'], refs: [{ label: 'Was $14.97', value: '$14.97' }], unit: ['$1.59/oz'],
    struck: [{ text: '$14.97', label: '$13.47$14.97$1.62/oz' }], labeled: ['was $14.97'],
  }));
  assert.deepEqual([p.price, p.ref.kind, p.ref.value, p.unit.value, p.unit.unit], [13.47, 'was', 14.97, 1.59, 'oz']);
  assert.equal(identify('https://www.walmart.com/ip/Community-Coffee-Signature-Blend-Coffee-Single-Serve-Cups-22-ct-Box/18832700159').key, 'walmart:18832700159');
});

test('Target, no sale (Fresh Roasted Coffee 12oz): unit price from the title', () => {
  const p = extractProduct(base({
    url: 'https://www.target.com/p/-/A-88066759', host: 'www.target.com',
    h1: 'Fresh Roasted Coffee, Dark Brazil, Single-Origin Dark Roast, Ground Coffee - 12oz', price: ['$16.99'],
  }));
  assert.deepEqual([p.price, p.ref, p.unit.unit, p.unit.source], [16.99, null, 'oz', 'title']);
  assert.ok(Math.abs(p.unit.value - 1.4158) < 0.001);
  assert.equal(judge({ price: p.price, ref: p.ref, st: none }).level, 'none');
});

test('Best Buy, Comp. Value (Bose QuietComfort Headphones 2nd Gen), new /product/<slug>/<id> address', () => {
  const url = 'https://www.bestbuy.com/product/bose-quietcomfort-headphones-2nd-gen-wireless-over-ear/J7C5V6W9X4';
  const ld = JSON.stringify({ '@type': 'Product', name: 'Bose QuietComfort Headphones (2nd Gen)', offers: [{ '@type': 'Offer', priceCurrency: 'USD', price: 199 }] });
  const p = extractProduct(base({
    url, host: 'www.bestbuy.com', h1: 'Bose - QuietComfort Headphones (2nd Gen) - Wireless, Over Ear', jsonLd: [ld],
    price: ['$199.00$19900'], refs: [{ label: 'Comp. Value $359.00', value: '$359.00' }],
  }));
  assert.deepEqual([p.price, p.ref.kind, p.ref.value], [199, 'compare', 359]);
  assert.equal(identify(url).key, 'bestbuy:J7C5V6W9X4');
  assert.equal(judge({ price: p.price, ref: p.ref, st: none }).level, 'maybe');
});

test('Steam store, sale (Hades)', () => {
  const p = extractProduct(base({ url: 'https://store.steampowered.com/app/1145360/Hades/', host: 'store.steampowered.com', h1: 'Hades', price: ['$6.24'], refs: [{ label: 'Steam base price $24.99', value: '$24.99' }] }));
  assert.deepEqual([p.price, p.ref.kind, p.ref.value], [6.24, 'base', 24.99]);
});
