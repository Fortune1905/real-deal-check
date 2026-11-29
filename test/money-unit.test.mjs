import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, toNumber, fmtMoney, pctOff } from '../extension/lib/money.js';
import { parseQuantity, unitPrice, parsePageUnit, fmtUnit } from '../extension/lib/unit.js';

test('parseMoney reads common US price strings', () => {
  assert.deepEqual(parseMoney('$1,299.99'), { value: 1299.99, currency: 'USD' });
  assert.deepEqual(parseMoney('$24.97'), { value: 24.97, currency: 'USD' });
  assert.deepEqual(parseMoney('Now $8.50'), { value: 8.5, currency: 'USD' });
  assert.deepEqual(parseMoney('US $12'), { value: 12, currency: 'USD' });
  assert.deepEqual(parseMoney('reg $39.99'), { value: 39.99, currency: 'USD' });
  assert.deepEqual(parseMoney('List Price: $29.99$29.99'), { value: 29.99, currency: 'USD' });
  assert.deepEqual(parseMoney('19.99', 'USD'), { value: 19.99, currency: 'USD' });
  assert.deepEqual(parseMoney(59.99, 'USD'), { value: 59.99, currency: 'USD' });
});

test('parseMoney: euro formats, ranges, free and garbage', () => {
  assert.deepEqual(parseMoney('59,99€'), { value: 59.99, currency: 'EUR' });
  assert.deepEqual(parseMoney('1.299,00 €'), { value: 1299, currency: 'EUR' });
  assert.equal(parseMoney('$10.99 - $15.99'), null);
  assert.equal(parseMoney('$10 to $15'), null);
  assert.equal(parseMoney('Free'), null);
  assert.equal(parseMoney(''), null);
  assert.equal(parseMoney(null), null);
  assert.equal(parseMoney('$0.00'), null);
  assert.equal(parseMoney(-5), null);
  assert.equal(parseMoney(Infinity), null);
  assert.equal(parseMoney('9'.repeat(5000)), null); // long hostile input is cut, not parsed as a huge number
});

test('toNumber decides thousands vs decimals', () => {
  assert.equal(toNumber('1,299'), 1299);
  assert.equal(toNumber('1.299'), 1299);
  assert.equal(toNumber('12,99'), 12.99);
  assert.equal(toNumber('1 299,99'), 1299.99);
  assert.equal(toNumber('abc'), null);
});

test('fmtMoney and pctOff', () => {
  assert.equal(fmtMoney(1299.5, 'USD'), '$1,299.50');
  assert.equal(fmtMoney(5, 'XXX1'), '5.00');
  assert.equal(pctOff(60, 100), 40);
  assert.equal(pctOff(100, 100), null);
  assert.equal(pctOff(100, 80), null);
  assert.equal(pctOff(0, 80), null);
});

test('parseQuantity: weights, volumes, packs', () => {
  assert.deepEqual(parseQuantity('Dark Roast Coffee, 12 oz Bag'), { amount: 12, unit: 'oz', from: '12 oz' });
  const six = parseQuantity('Ground Coffee 12 Ounce (Pack of 6)');
  assert.equal(six.amount, 72);
  assert.equal(six.unit, 'oz');
  const lb = parseQuantity('Organic Rice, 2 lb');
  assert.equal(lb.amount, 32);
  const fl = parseQuantity('Olive Oil 16.9 fl oz');
  assert.deepEqual([fl.amount, fl.unit], [16.9, 'fl oz']);
  const ml = parseQuantity('Shampoo 500 ml');
  assert.equal(ml.unit, 'fl oz');
  assert.ok(Math.abs(ml.amount - 16.907) < 0.01);
  const times = parseQuantity('Sparkling Water 12 x 12 fl oz cans');
  assert.deepEqual([times.amount, times.unit], [144, 'fl oz']);
  const g = parseQuantity('Chocolate bar 100g');
  assert.ok(Math.abs(g.amount - 3.527) < 0.01);
});

test('parseQuantity: counts, and things that are not sizes', () => {
  assert.deepEqual(parseQuantity('Paper Towels, 12 Count'), { amount: 12, unit: 'count', from: '12 Count' });
  assert.deepEqual(parseQuantity('AA Batteries 24-Pack'), { amount: 24, unit: 'count', from: '24-Pack' });
  assert.equal(parseQuantity('Galaxy S24 5G Smartphone 128GB')?.unit === 'oz', false); // 5G is not 5 grams
  assert.equal(parseQuantity('Wireless Headphones'), null);
  assert.equal(parseQuantity(''), null);
  assert.equal(parseQuantity(null), null);
});

test('unitPrice and the page unit price', () => {
  const u = unitPrice(17.94, { amount: 72, unit: 'oz', from: '12 oz × 6' });
  assert.ok(Math.abs(u.value - 0.24917) < 0.0001);
  assert.equal(fmtUnit(u), '$0.25 / oz');
  assert.equal(unitPrice(10, null), null);
  assert.deepEqual(parsePageUnit('($0.27$0.27 / Ounce)'), { value: 0.27, unit: 'oz' });
  assert.deepEqual(parsePageUnit('$0.27/oz'), { value: 0.27, unit: 'oz' });
  assert.deepEqual(parsePageUnit('12.5 ¢/oz'), { value: 0.125, unit: 'oz' });
  assert.deepEqual(parsePageUnit('$1.05/count'), { value: 1.05, unit: 'item' });
  assert.deepEqual(parsePageUnit('$0.31 per fl oz'), { value: 0.31, unit: 'fl oz' });
  assert.equal(parsePageUnit('Ships in 2 days / free'), null);
  assert.equal(fmtUnit({ value: 0.0412, unit: 'sheet' }), '$0.041 / sheet');
});
