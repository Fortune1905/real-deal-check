import test from 'node:test';
import assert from 'node:assert/strict';
import { extractProduct, readProductLd, refKindOf } from '../extension/lib/extract.js';

const base = (over) => ({ v: 1, url: 'https://shop.example.com/products/x', host: 'shop.example.com', title: '', h1: '', ogTitle: '', meta: {}, itemprop: {}, jsonLd: [], price: [], refs: [], unit: [], struck: [], labeled: [], ...over });

test('Amazon price box with a Typical price and a page unit price', () => {
  const p = extractProduct(base({
    url: 'https://www.amazon.com/dp/B0ABCDE123', host: 'www.amazon.com', h1: 'Dark Roast Ground Coffee, 12 Ounce (Pack of 6)',
    price: ['$17.94'], refs: [{ label: 'Typical price: $24.99$24.99', value: '$24.99' }], unit: ['($0.25$0.25 / Ounce)'],
  }));
  assert.equal(p.ok, true);
  assert.equal(p.price, 17.94);
  assert.equal(p.ref.kind, 'typical');
  assert.equal(p.ref.value, 24.99);
  assert.deepEqual([p.unit.value, p.unit.unit, p.unit.source], [0.25, 'oz', 'page']);
  assert.equal(p.store, 'amazon');
});

test('Amazon List Price is "list"; a Typical price wins over a List price', () => {
  const p = extractProduct(base({
    url: 'https://www.amazon.com/dp/B0ABCDE123', host: 'www.amazon.com', h1: 'Headphones',
    price: ['$89.00'], refs: [{ label: 'List Price: $149.99', value: '$149.99' }, { label: 'Typical price: $99.00', value: '$99.00' }],
  }));
  assert.equal(p.ref.kind, 'typical');
  assert.equal(p.refs.length, 2);
  const q = extractProduct(base({ url: 'https://www.amazon.com/dp/B0ABCDE123', price: ['$89.00'], refs: [{ label: 'List Price: $149.99', value: '$149.99' }] }));
  assert.equal(q.ref.kind, 'list');
});

test('Steam: crossed-out price is the base price', () => {
  const p = extractProduct(base({
    url: 'https://store.steampowered.com/app/1145360/Hades/', host: 'store.steampowered.com', h1: 'Hades',
    price: ['$12.49'], refs: [{ label: 'Steam base price $24.99', value: '$24.99' }],
  }));
  assert.equal(p.ref.kind, 'base');
  assert.equal(p.store, 'steam');
});

test('JSON-LD Product with a StrikethroughPrice (any shop)', () => {
  const ld = JSON.stringify({
    '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage' }, {
      '@type': 'Product', name: 'Maple Blender 900W',
      offers: { '@type': 'Offer', price: '89.99', priceCurrency: 'USD', priceSpecification: [{ '@type': 'UnitPriceSpecification', priceType: 'https://schema.org/StrikethroughPrice', price: 199.99, priceCurrency: 'USD' }] },
    }],
  });
  const p = extractProduct(base({ jsonLd: [ld] }));
  assert.equal(p.title, 'Maple Blender 900W');
  assert.equal(p.price, 89.99);
  assert.equal(p.priceFrom, 'data');
  assert.equal(p.ref.kind, 'schema');
  assert.equal(p.ref.value, 199.99);
});

test('AggregateOffer: one price is used, a real range is not guessed', () => {
  const one = JSON.stringify({ '@type': 'Product', name: 'Mug', offers: { '@type': 'AggregateOffer', lowPrice: '12.00', highPrice: '12.00', priceCurrency: 'USD' } });
  assert.equal(extractProduct(base({ jsonLd: [one] })).price, 12);
  const range = JSON.stringify({ '@type': 'Product', name: 'Mug', offers: { '@type': 'AggregateOffer', lowPrice: '12.00', highPrice: '30.00', priceCurrency: 'USD' } });
  assert.equal(extractProduct(base({ jsonLd: [range] })).ok, false);
});

test('generic struck-through and labelled prices, only when the shop box gave none', () => {
  const p = extractProduct(base({ h1: 'Desk Lamp', itemprop: { price: '39.99' }, struck: [{ text: '$59.99', label: 'Compare at $59.99 $39.99' }], labeled: ['Was $79.99'] }));
  assert.equal(p.price, 39.99);
  assert.equal(p.ref.kind, 'was');
  assert.equal(p.ref.value, 79.99);
  assert.ok(p.refs.some((r) => r.kind === 'compare' && r.value === 59.99));
  const q = extractProduct(base({ h1: 'Desk Lamp', price: ['$39.99'], refs: [{ label: 'reg $49.99', value: '$49.99' }], labeled: ['Was $500.00'] }));
  assert.equal(q.refs.length, 1);
  assert.equal(q.ref.value, 49.99);
});

test('reference prices below the price or absurdly high are ignored', () => {
  const p = extractProduct(base({ h1: 'Lamp', price: ['$40.00'], refs: [{ label: 'Was $30.00', value: '$30.00' }, { label: 'Was $999.00', value: '$999.00' }] }));
  assert.equal(p.ref, null);
  assert.equal(p.refs.length, 0);
});

test('unit price worked out from the title when the page has none', () => {
  const p = extractProduct(base({ h1: 'Paper Towels, 12 Count', price: ['$18.00'] }));
  assert.deepEqual([p.unit.value, p.unit.unit, p.unit.source], [1.5, 'item', 'title']);
});

test('hostile page data: broken JSON, odd types, huge strings, no price', () => {
  assert.equal(extractProduct(null).ok, false);
  assert.equal(extractProduct('x').ok, false);
  const p = extractProduct(base({ jsonLd: ['{not json', '[]', JSON.stringify({ '@type': 'Product', offers: 'nope' })], price: [{}, 7, '<img src=x onerror=alert(1)>'], refs: ['x', null, { label: {}, value: [] }], struck: [null], labeled: [5] }));
  assert.equal(p.ok, false);
  assert.equal(p.reason, 'no-price');
  const big = extractProduct(base({ h1: '<script>'.repeat(1000), price: ['$5.00'] }));
  assert.ok(big.title.length <= 200);
  // deep nesting does not hang
  const deep = '{"@graph":['.repeat(3000) + '{"@type":"Product","name":"deep","offers":{"price":"5"}}' + ']}'.repeat(3000);
  assert.equal(readProductLd([deep]), null);
});

test('small shops without product data: a "price" box is a marked guess; product data beats it', () => {
  const p = extractProduct(base({ h1: 'A Light in the Attic', generic: ['£51.77'] }));
  assert.equal(p.price, 51.77);
  assert.equal(p.currency, 'GBP');
  assert.equal(p.priceFrom, 'guess');
  const ld = JSON.stringify({ '@type': 'Product', name: 'Mug', offers: { price: '12.00', priceCurrency: 'USD' } });
  assert.equal(extractProduct(base({ jsonLd: [ld], generic: ['$99.00'] })).priceFrom, 'data');
  assert.equal(extractProduct(base({ generic: ['Sale', '12'] })).ok, false);
});

test('Steam titles lose the "Save 75% on ... on Steam" wrapper', () => {
  const p = extractProduct(base({ url: 'https://store.steampowered.com/app/1145360/Hades/', title: 'Save 75% on Hades on Steam', price: ['$6.24'] }));
  assert.equal(p.title, 'Hades');
});

test('refKindOf', () => {
  assert.equal(refKindOf('Typical price:'), 'typical');
  assert.equal(refKindOf('List Price:'), 'list');
  assert.equal(refKindOf('MSRP'), 'list');
  assert.equal(refKindOf('Comp. Value: $199.99'), 'compare');
  assert.equal(refKindOf('reg $39.99'), 'was');
  assert.equal(refKindOf('Was $79'), 'was');
  assert.equal(refKindOf('Save 20%'), null);
});
