import test from 'node:test';
import assert from 'node:assert/strict';
import { identify, storeOf, safeLink, STORE_ORIGINS } from '../extension/lib/product.js';

test('Amazon: the ASIN is the key, whatever the link looks like', () => {
  const a = identify('https://www.amazon.com/Some-Long-Name/dp/B0ABCDE123/ref=sr_1_1?tag=x&th=1');
  assert.equal(a.key, 'amazon:B0ABCDE123');
  assert.equal(a.link, 'https://www.amazon.com/dp/B0ABCDE123');
  assert.equal(identify('https://www.amazon.com/gp/product/b0abcde123').key, 'amazon:B0ABCDE123');
  assert.equal(identify('https://www.amazon.com/s?k=coffee'), null);
  assert.equal(identify('https://www.amazon.com/'), null);
});

test('Walmart, Target, Best Buy, Steam product numbers', () => {
  assert.equal(identify('https://www.walmart.com/ip/Great-Value-Coffee-12-oz/123456789?athbdg=L1600').key, 'walmart:123456789');
  assert.equal(identify('https://www.walmart.com/ip/987654321').key, 'walmart:987654321');
  assert.equal(identify('https://www.target.com/p/some-blender/-/A-87654321#lnk=sametab').key, 'target:87654321');
  assert.equal(identify('https://www.bestbuy.com/site/sony-headphones/6505727.p?skuId=6505727').key, 'bestbuy:6505727');
  assert.equal(identify('https://www.bestbuy.com/site/x/6505727.p').key, 'bestbuy:6505727');
  assert.equal(identify('https://store.steampowered.com/app/1145360/Hades/').key, 'steam:app/1145360');
  assert.equal(identify('https://store.steampowered.com/search/?specials=1'), null);
});

test('other shops get a host + path key without the query', () => {
  const w = identify('https://shop.example.com/products/blue-mug?variant=1&utm_source=x');
  assert.equal(w.key, 'web:shop.example.com/products/blue-mug');
  assert.equal(w.link, 'https://shop.example.com/products/blue-mug');
  assert.equal(identify('https://shop.example.com/'), null);
});

test('look-alike hosts are not the real stores; bad schemes are refused', () => {
  assert.equal(storeOf('https://amazon.com.evil.test/dp/B0ABCDE123'), null);
  assert.equal(identify('https://amazon.com.evil.test/dp/B0ABCDE123').store, 'web');
  assert.equal(storeOf('https://notwalmart.com/ip/123456789'), null);
  assert.equal(identify('javascript:alert(1)'), null);
  assert.equal(identify('chrome://settings'), null);
  assert.equal(safeLink('javascript:alert(1)'), null);
  assert.equal(safeLink('https://www.target.com/p/-/A-87654321'), 'https://www.target.com/p/-/A-87654321');
});

test('the optional host list is exactly the five stores', () => {
  assert.deepEqual(STORE_ORIGINS, [
    'https://www.amazon.com/*', 'https://www.walmart.com/*', 'https://www.target.com/*', 'https://www.bestbuy.com/*', 'https://store.steampowered.com/*',
  ]);
});
